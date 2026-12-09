import { useState } from 'react';
import { AlertCircle, Eye, EyeOff, Lock, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { detectLoginHint, isSupabaseConfigured } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function LoginPage() {
  const { signIn, authError } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const detectedHint = detectLoginHint(username);
  const displayError = error || authError;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isSupabaseConfigured) {
      setError('Supabase environment variables are not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.');
      return;
    }
    setSubmitting(true);
    try {
      await signIn(username, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F5F4F8] px-4 py-8">
      <div className="w-full max-w-md space-y-5">
        <Card className="border-[#E4E2EC] shadow-md overflow-hidden">
          <div className="h-1.5 w-full bg-[#5D5394]" />
          <CardHeader className="items-center text-center pt-7 pb-4">
            <img
              src="/assets/optimim-logo.png"
              alt="Optimim Global — A Vasantha Joint Venture"
              className="h-16 w-auto object-contain mb-3"
            />
            <h1 className="text-lg font-bold text-[#3A3A3C]">
              Optimim Global Document Management Portal
            </h1>
            <p className="text-xs text-[#6B6B70]">
              Internal Controlled Document Repository · 19 Shared Department Logins
            </p>
          </CardHeader>

          <CardContent className="pb-7">
            {!isSupabaseConfigured && (
              <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  Supabase is not configured yet. Copy <code>.env.example</code> to <code>.env</code> with your Supabase URL and Anon Key.
                </span>
              </div>
            )}

            {displayError && (
              <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{displayError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="username">Username</Label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8E8E95]" />
                  <Input
                    id="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. molding.emp, molding.hod, or admin"
                    className="pl-9"
                    autoComplete="username"
                    required
                  />
                </div>
                {detectedHint && (
                  <p className="flex items-center gap-1 text-[11px] font-medium text-[#5D5394]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Detected login: {detectedHint}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8E8E95]" />
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="pl-9 pr-9"
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E8E95] hover:text-[#3A3A3C] cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button type="submit" className="w-full h-10" disabled={submitting}>
                {submitting ? 'Signing in...' : 'Sign In'}
              </Button>
            </form>

            <div className="mt-5 rounded-lg bg-[#F5F4F8] border border-[#E6E4EE] p-3 text-[11px] text-[#6B6B70] space-y-1">
              <p className="font-semibold text-[#3A3A3C]">Login Format Reference</p>
              <p>
                Department Employees: <code>molding.emp</code>, <code>sintering.emp</code>,{' '}
                <code>quality.emp</code>, <code>isp.emp</code>, <code>npd.emp</code>,{' '}
                <code>maintenance.emp</code>, <code>ppc.emp</code>, <code>purchase.emp</code>,{' '}
                <code>hr.emp</code>
              </p>
              <p>
                Department HODs: replace <code>.emp</code> with <code>.hod</code> · Admin:{' '}
                <code>admin</code>
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
