import { useEffect, useState } from 'react';
import { Clock, HelpCircle, Mail, Phone, Save, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import type { SupportSettings } from '@/types/portal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export function HelpSupportPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [settings, setSettings] = useState<SupportSettings | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [officeHours, setOfficeHours] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    supabase
      .from('support_settings')
      .select('*')
      .eq('id', 1)
      .single()
      .then(({ data }) => {
        if (data) {
          const s = data as SupportSettings;
          setSettings(s);
          setContactName(s.contact_name);
          setContactEmail(s.contact_email);
          setContactPhone(s.contact_phone);
          setOfficeHours(s.office_hours);
          setNotes(s.notes);
        }
      });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    const { data, error } = await supabase
      .from('support_settings')
      .update({
        contact_name: contactName.trim(),
        contact_email: contactEmail.trim(),
        contact_phone: contactPhone.trim(),
        office_hours: officeHours.trim(),
        notes: notes.trim(),
        updated_by: user.username,
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1)
      .select()
      .single();

    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setSettings(data as SupportSettings);
    setEditing(false);
    toast.success('Support contact settings updated.');
  };

  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#3A3A3C]">Help & Support</h1>
        <p className="text-xs text-[#6B6B70]">
          Quick usage guide for your role and Document Control contact details.
        </p>
      </div>

      {/* Role-specific instructions */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <HelpCircle className="h-4.5 w-4.5 text-[#5D5394]" />
              How to Use the Portal
            </CardTitle>
            {user && <Badge variant="default">{user.display_label}</Badge>}
          </div>
          <CardDescription>
            Reach any document in 3 clicks or fewer, or with one search.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-xs text-[#3A3A3C] leading-relaxed">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-[#E6E4EE] bg-[#F5F4F8] p-4 space-y-1.5">
              <p className="font-semibold text-[#5D5394]">1. Finding Documents</p>
              <p>
                Click any Level card on the Dashboard or left menu, select a Category (and Subcategory for Level 4). Your department is automatically applied for Employees and HODs.
              </p>
            </div>
            <div className="rounded-xl border border-[#E6E4EE] bg-[#F5F4F8] p-4 space-y-1.5">
              <p className="font-semibold text-[#5D5394]">2. Search & Filters</p>
              <p>
                Use the top header search bar for instant global search, or use the filter bar on any screen to filter by file type, version, uploaded date range, or sort order. Toggle between Grid tiles and List table anytime.
              </p>
            </div>
            <div className="rounded-xl border border-[#E6E4EE] bg-[#F5F4F8] p-4 space-y-1.5">
              <p className="font-semibold text-[#5D5394]">3. Preview, Download & Versions</p>
              <p>
                PDF and image files preview directly inside the portal. Other formats (Word, Excel, etc.) open with a one-click Download button. Every document keeps its complete Version History.
              </p>
            </div>

            {user?.role === 'hod' && (
              <div className="rounded-xl border border-[#DCD6EC] bg-[#EDEBF5]/60 p-4 space-y-1.5">
                <p className="font-semibold text-[#5D5394]">4. Submitting Change Requests (HOD)</p>
                <p>
                  For Levels 2–4 in your department, use <strong>New Request</strong> (or the three-dot menu on a document tile) to propose an Edit, New Document, or Removal. Always enter your full name in <em>Requested By</em>. Rejected requests can be edited and resubmitted under the same Request ID.
                </p>
              </div>
            )}

            {user?.role === 'admin' && (
              <div className="rounded-xl border border-[#DCD6EC] bg-[#EDEBF5]/60 p-4 space-y-1.5">
                <p className="font-semibold text-[#5D5394]">4. Administration & Approvals</p>
                <p>
                  Review side-by-side HOD proposals in <strong>Pending Requests</strong>, manage Level 1–4 documents directly in <strong>Manage Documents</strong>, configure categories in <strong>Hierarchy Settings</strong>, and monitor the 19 logins and Audit Log.
                </p>
              </div>
            )}

            {user?.role === 'employee' && (
              <div className="rounded-xl border border-[#E6E4EE] bg-[#F5F4F8] p-4 space-y-1.5">
                <p className="font-semibold text-[#5D5394]">4. Read-Only Access</p>
                <p>
                  Your login provides read-only access to company-wide Level 1 documents and your own department&apos;s Levels 2, 3, and 4 documents. Contact your department HOD if a document needs updating.
                </p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Support Contact Details */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Document Control & IT Support Contact</CardTitle>
            <CardDescription>
              Reach out for access issues, password resets, or document control assistance.
            </CardDescription>
          </div>
          {isAdmin && !editing && (
            <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
              Edit Contact Details
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {editing && isAdmin ? (
            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Contact Desk / Person</Label>
                  <Input
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label>Email</Label>
                  <Input
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label>Phone / Extension</Label>
                  <Input
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label>Support Hours</Label>
                  <Input
                    value={officeHours}
                    onChange={(e) => setOfficeHours(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label>Additional Notes</Label>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  <Save className="h-4 w-4" />
                  {saving ? 'Saving...' : 'Save Support Settings'}
                </Button>
              </div>
            </form>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="flex items-start gap-2.5">
                <UserCheck className="h-4 w-4 text-[#5D5394] mt-0.5" />
                <div>
                  <p className="text-[#8E8E95]">Support Desk</p>
                  <p className="font-semibold text-[#3A3A3C]">{settings?.contact_name || '—'}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Mail className="h-4 w-4 text-[#5D5394] mt-0.5" />
                <div>
                  <p className="text-[#8E8E95]">Email</p>
                  <p className="font-semibold text-[#3A3A3C]">{settings?.contact_email || '—'}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Phone className="h-4 w-4 text-[#5D5394] mt-0.5" />
                <div>
                  <p className="text-[#8E8E95]">Phone</p>
                  <p className="font-semibold text-[#3A3A3C]">{settings?.contact_phone || '—'}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Clock className="h-4 w-4 text-[#5D5394] mt-0.5" />
                <div>
                  <p className="text-[#8E8E95]">Support Hours</p>
                  <p className="font-semibold text-[#3A3A3C]">{settings?.office_hours || '—'}</p>
                </div>
              </div>
              {settings?.notes && (
                <div className="sm:col-span-2 rounded-lg bg-[#F5F4F8] border border-[#E6E4EE] p-3 text-[#55555A]">
                  {settings.notes}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
