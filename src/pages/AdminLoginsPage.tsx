import { useCallback, useEffect, useState } from 'react';
import { KeyRound, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { formatDateTime } from '@/lib/utils';
import type { AppUser } from '@/types/portal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';

export function AdminLoginsPage() {
  const { user: currentUser } = useAuth();
  const [logins, setLogins] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [resetTarget, setResetTarget] = useState<AppUser | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const loadLogins = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('app_users')
      .select('*, department:departments(*)')
      .order('role', { ascending: true })
      .order('username', { ascending: true });
    setLogins((data as AppUser[]) || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadLogins();
  }, [loadLogins]);

  const handleToggleActive = async (target: AppUser) => {
    if (target.username === 'admin') {
      toast.error('The Admin login cannot be deactivated.');
      return;
    }
    const nextActive = !target.is_active;

    // Try Edge Function first (updates both auth ban + app_users), fallback to direct RLS update on app_users
    const { error: fnErr } = await supabase.functions.invoke('admin-manage-login', {
      body: {
        action: 'set_active',
        targetUserId: target.id,
        isActive: nextActive,
      },
    });

    if (fnErr) {
      const { error: updErr } = await supabase
        .from('app_users')
        .update({ is_active: nextActive, updated_at: new Date().toISOString() })
        .eq('id', target.id);
      if (updErr) {
        toast.error(updErr.message);
        return;
      }
      if (currentUser) {
        await supabase.from('audit_logs').insert({
          action: nextActive ? 'login_activate' : 'login_deactivate',
          actor_user_id: currentUser.id,
          actor_username: currentUser.username,
          actor_role: currentUser.role,
          department_id: target.department_id,
          target_type: 'user',
          target_id: target.id,
          summary: `${nextActive ? 'Activated' : 'Deactivated'} login ${target.username}`,
        });
      }
    }

    toast.success(`${target.username} ${nextActive ? 'activated' : 'deactivated'}.`);
    loadLogins();
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (newPassword.length < 6) {
      toast.error('Password must be at least 6 characters.');
      return;
    }

    setSavingPw(true);
    try {
      const { data, error } = await supabase.functions.invoke('admin-manage-login', {
        body: {
          action: 'reset_password',
          targetUserId: resetTarget.id,
          newPassword,
        },
      });
      if (error || (data && data.error)) {
        throw new Error(
          data?.error ||
            error?.message ||
            'Edge Function admin-manage-login is not deployed on your Supabase project.',
        );
      }
      toast.success(`Password reset for ${resetTarget.username}.`);
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Failed to reset password. Ensure admin-manage-login Edge Function is deployed.',
      );
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#3A3A3C]">Shared Department Logins (19 Total)</h1>
        <p className="text-xs text-[#6B6B70]">
          There are no individual accounts. Manage activation status and reset passwords for the 9 Employee, 9 HOD, and 1 Admin logins.
        </p>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-[#DCD6EC] bg-[#EDEBF5]/60 px-4 py-3 text-xs text-[#3A3A3C]">
        <ShieldAlert className="h-4 w-4 text-[#5D5394] shrink-0 mt-0.5" />
        <span>
          Deactivating a login immediately blocks data access via Row-Level Security and prevents new sign-ins. Password resets use the <code>admin-manage-login</code> Supabase Edge Function.
        </span>
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E6E4EE] bg-white">
          <table className="w-full min-w-[740px] text-left text-xs">
            <thead className="border-b border-[#E6E4EE] bg-[#F5F4F8] text-[#3A3A3C]">
              <tr>
                <th className="px-4 py-3 font-semibold">Username</th>
                <th className="px-3 py-3 font-semibold">Role</th>
                <th className="px-3 py-3 font-semibold">Department</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 font-semibold">Last Login</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F1F3]">
              {logins.map((login) => (
                <tr key={login.id} className="hover:bg-[#FAF9FC]">
                  <td className="px-4 py-3 font-mono font-semibold text-[#5D5394]">
                    {login.username}
                  </td>
                  <td className="px-3 py-3">
                    <Badge variant={login.role === 'admin' ? 'default' : 'secondary'}>
                      {login.role.toUpperCase()}
                    </Badge>
                  </td>
                  <td className="px-3 py-3">
                    {login.department?.name || 'All Departments (MR / Admin)'}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={login.is_active}
                        disabled={login.username === 'admin'}
                        onCheckedChange={() => handleToggleActive(login)}
                        aria-label={`Toggle ${login.username}`}
                      />
                      <Badge variant={login.is_active ? 'approved' : 'rejected'}>
                        {login.is_active ? 'Active' : 'Deactivated'}
                      </Badge>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-[#6B6B70]">
                    {formatDateTime(login.last_login_at)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setResetTarget(login);
                        setNewPassword('');
                      }}
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Reset Password
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={Boolean(resetTarget)} onOpenChange={(o) => !o && setResetTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reset Password for {resetTarget?.username}</DialogTitle>
            <DialogDescription>{resetTarget?.display_label}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="admin-reset-pw">New Temporary Password</Label>
              <Input
                id="admin-reset-pw"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setResetTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingPw}>
                {savingPw ? 'Resetting...' : 'Reset Password'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {logins.length === 0 && !loading && (
        <Card className="p-6 text-center text-xs text-[#6B6B70]">
          No logins seeded yet. Run <code>npm run seed</code> after setting up Supabase.
        </Card>
      )}
    </div>
  );
}
