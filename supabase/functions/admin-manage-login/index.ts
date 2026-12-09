// Supabase Edge Function: admin-manage-login
// Allows Admin to reset password or activate/deactivate any of the 19 shared logins.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Verify caller identity and ensure they are an active admin
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: authData, error: authErr } = await userClient.auth.getUser();
    if (authErr || !authData.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: callerProfile } = await adminClient
      .from('app_users')
      .select('id, username, role, is_active')
      .eq('id', authData.user.id)
      .single();

    if (!callerProfile || callerProfile.role !== 'admin' || !callerProfile.is_active) {
      return new Response(JSON.stringify({ error: 'Forbidden: Admin access required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const { action, targetUserId, newPassword, isActive } = body as {
      action: 'reset_password' | 'set_active';
      targetUserId: string;
      newPassword?: string;
      isActive?: boolean;
    };

    const { data: targetUser, error: targetErr } = await adminClient
      .from('app_users')
      .select('id, username, role, department_id, display_label')
      .eq('id', targetUserId)
      .single();

    if (targetErr || !targetUser) {
      return new Response(JSON.stringify({ error: 'Target login not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'reset_password') {
      if (!newPassword || newPassword.length < 6) {
        return new Response(JSON.stringify({ error: 'Password must be at least 6 characters' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const { error: pwErr } = await adminClient.auth.admin.updateUserById(targetUserId, {
        password: newPassword,
      });
      if (pwErr) throw pwErr;

      await adminClient.from('audit_logs').insert({
        action: 'password_reset',
        actor_user_id: callerProfile.id,
        actor_username: callerProfile.username,
        actor_role: callerProfile.role,
        department_id: targetUser.department_id,
        target_type: 'user',
        target_id: targetUser.id,
        summary: `Admin reset password for ${targetUser.username} (${targetUser.display_label})`,
        details: { target_username: targetUser.username },
      });

      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'set_active') {
      if (targetUser.username === 'admin' && isActive === false) {
        return new Response(JSON.stringify({ error: 'Cannot deactivate the Admin login' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { error: updErr } = await adminClient
        .from('app_users')
        .update({ is_active: Boolean(isActive), updated_at: new Date().toISOString() })
        .eq('id', targetUserId);
      if (updErr) throw updErr;

      const { error: banErr } = await adminClient.auth.admin.updateUserById(targetUserId, {
        ban_duration: isActive ? 'none' : '876000h',
      });
      if (banErr) throw banErr;

      await adminClient.from('audit_logs').insert({
        action: isActive ? 'login_activate' : 'login_deactivate',
        actor_user_id: callerProfile.id,
        actor_username: callerProfile.username,
        actor_role: callerProfile.role,
        department_id: targetUser.department_id,
        target_type: 'user',
        target_id: targetUser.id,
        summary: `${isActive ? 'Activated' : 'Deactivated'} login ${targetUser.username} (${targetUser.display_label})`,
        details: { target_username: targetUser.username, is_active: Boolean(isActive) },
      });

      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Unknown action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
