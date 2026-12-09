import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('your-project-ref') &&
    !supabaseAnonKey.includes('your-anon-key'),
);

export const supabase: SupabaseClient = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  },
);

export function usernameToAliasEmail(input: string): string {
  const clean = input.trim().toLowerCase();
  if (clean.includes('@')) return clean;
  return `${clean}@optimimglobal.internal`;
}

export function detectLoginHint(username: string): string | null {
  const clean = username.trim().toLowerCase().replace(/@optimimglobal\.internal$/, '');
  if (!clean) return null;
  if (clean === 'admin') return 'Admin · Management Representative';
  const [dept, role] = clean.split('.');
  const deptNames: Record<string, string> = {
    molding: 'Molding',
    sintering: 'Sintering',
    quality: 'Quality',
    isp: 'ISP',
    npd: 'NPD',
    maintenance: 'Maintenance',
    ppc: 'Production Planning and Control',
    purchase: 'Purchase and Store',
    hr: 'HR and Administration',
  };
  if (deptNames[dept] && (role === 'emp' || role === 'hod')) {
    return `${deptNames[dept]} · ${role === 'hod' ? 'HOD' : 'Employee (Read-Only)'}`;
  }
  return null;
}
