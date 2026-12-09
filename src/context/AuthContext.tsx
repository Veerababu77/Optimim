import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase, usernameToAliasEmail } from '@/lib/supabase';
import type { AppUser, NotificationItem, ViewMode } from '@/types/portal';

interface AuthContextValue {
  session: Session | null;
  user: AppUser | null;
  loading: boolean;
  authError: string | null;
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  notifications: NotificationItem[];
  unreadCount: number;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  changePassword: (newPassword: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [viewMode, setViewModeState] = useState<ViewMode>('grid');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const loadNotifications = useCallback(async (userId: string) => {
    const { data } = await supabase
      .from('notifications')
      .select('*')
      .eq('recipient_user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30);
    if (data) setNotifications(data as NotificationItem[]);
  }, []);

  const loadUserProfile = useCallback(async (userId: string): Promise<AppUser | null> => {
    const { data, error } = await supabase
      .from('app_users')
      .select('*, department:departments(*)')
      .eq('id', userId)
      .single();

    if (error || !data) {
      setUser(null);
      return null;
    }

    const profile = data as AppUser;
    if (!profile.is_active) {
      await supabase.auth.signOut();
      setSession(null);
      setUser(null);
      setAuthError('This login has been deactivated by the Administrator. Please contact Support.');
      return null;
    }

    setUser(profile);
    const localKey = `optimim_view_mode_${profile.username}`;
    const storedLocal = localStorage.getItem(localKey);
    const resolvedMode: ViewMode =
      storedLocal === 'list' || storedLocal === 'grid'
        ? storedLocal
        : profile.view_mode || 'grid';
    setViewModeState(resolvedMode);
    await loadNotifications(profile.id);
    return profile;
  }, [loadNotifications]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session?.user) {
        await loadUserProfile(data.session.user.id);
      }
      if (mounted) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession?.user) {
        loadUserProfile(nextSession.user.id);
      } else {
        setUser(null);
        setNotifications([]);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadUserProfile]);

  // Realtime notifications subscription
  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured) return;

    const channel = supabase
      .channel(`notifications:${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_user_id=eq.${user.id}`,
        },
        () => {
          loadNotifications(user.id);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, loadNotifications]);

  const signIn = async (username: string, password: string) => {
    setAuthError(null);
    const aliasEmail = usernameToAliasEmail(username);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: aliasEmail,
      password,
    });
    if (error || !data.user) {
      throw new Error('Invalid username or password.');
    }

    // Verify active status & write login audit log
    const { error: rpcErr } = await supabase.rpc('record_user_login');
    if (rpcErr) {
      await supabase.auth.signOut();
      if (rpcErr.message.toLowerCase().includes('deactivated')) {
        throw new Error('This login has been deactivated by the Administrator.');
      }
      throw new Error(rpcErr.message);
    }

    const profile = await loadUserProfile(data.user.id);
    if (!profile) {
      throw new Error('Unable to load user profile or login is deactivated.');
    }
  };

  const signOut = async () => {
    if (user) {
      await supabase.from('audit_logs').insert({
        action: 'logout',
        actor_user_id: user.id,
        actor_username: user.username,
        actor_role: user.role,
        department_id: user.department_id,
        department_name: user.department?.name ?? null,
        target_type: 'user',
        target_id: user.id,
        summary: `${user.display_label} logged out`,
      });
    }
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setNotifications([]);
  };

  const changePassword = async (newPassword: string) => {
    if (!user) throw new Error('Not authenticated');
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;

    await supabase.from('audit_logs').insert({
      action: 'password_change',
      actor_user_id: user.id,
      actor_username: user.username,
      actor_role: user.role,
      department_id: user.department_id,
      department_name: user.department?.name ?? null,
      target_type: 'user',
      target_id: user.id,
      summary: `${user.display_label} changed their password`,
    });
  };

  const setViewMode = (mode: ViewMode) => {
    setViewModeState(mode);
    if (user) {
      localStorage.setItem(`optimim_view_mode_${user.username}`, mode);
      supabase.rpc('set_my_view_mode', { p_view_mode: mode }).then(() => {});
    }
  };

  const refreshNotifications = async () => {
    if (user?.id) await loadNotifications(user.id);
  };

  const markNotificationRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
  };

  const markAllNotificationsRead = async () => {
    if (!user) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('recipient_user_id', user.id)
      .eq('is_read', false);
  };

  const refreshProfile = async () => {
    if (session?.user?.id) await loadUserProfile(session.user.id);
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        loading,
        authError,
        viewMode,
        setViewMode,
        notifications,
        unreadCount,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        signIn,
        signOut,
        changePassword,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
