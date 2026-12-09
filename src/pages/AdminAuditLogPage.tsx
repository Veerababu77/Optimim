import { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { useHierarchyData } from '@/hooks/usePortalData';
import { supabase } from '@/lib/supabase';
import { formatDateTime } from '@/lib/utils';
import type { AuditLogEntry } from '@/types/portal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';

const ACTION_OPTIONS = [
  { value: 'all', label: 'All Actions' },
  { value: 'document_upload', label: 'Document Upload' },
  { value: 'document_edit', label: 'Document Edit' },
  { value: 'document_replace', label: 'File Replace' },
  { value: 'document_archive', label: 'Archive' },
  { value: 'document_restore', label: 'Restore Document' },
  { value: 'version_restore', label: 'Restore Version' },
  { value: 'request_submit', label: 'Request Submit' },
  { value: 'request_approve', label: 'Request Approve' },
  { value: 'request_reject', label: 'Request Reject' },
  { value: 'request_resubmit', label: 'Request Resubmit' },
  { value: 'login', label: 'Login' },
  { value: 'password_reset', label: 'Password Reset' },
  { value: 'password_change', label: 'Password Change' },
  { value: 'login_activate', label: 'Login Activate' },
  { value: 'login_deactivate', label: 'Login Deactivate' },
  { value: 'hierarchy_update', label: 'Hierarchy Update' },
];

export function AdminAuditLogPage() {
  const { departments } = useHierarchyData();
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    setLoading(true);
    supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(400)
      .then(({ data }) => {
        setLogs((data as AuditLogEntry[]) || []);
        setLoading(false);
      });
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (actionFilter !== 'all' && entry.action !== actionFilter) return false;
      if (deptFilter !== 'all' && entry.department_id !== deptFilter) return false;
      if (dateFrom && entry.created_at.slice(0, 10) < dateFrom) return false;
      if (dateTo && entry.created_at.slice(0, 10) > dateTo) return false;
      if (q) {
        const hay = `${entry.summary} ${entry.actor_username} ${entry.typed_name || ''} ${entry.department_name || ''} ${entry.action}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, search, actionFilter, deptFilter, dateFrom, dateTo]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#3A3A3C]">Audit Log (Read-Only)</h1>
        <p className="text-xs text-[#6B6B70]">
          Immutable record of every upload, edit, replacement, archive/restore, request lifecycle action, login, and password reset.
        </p>
      </div>

      <Card className="p-3.5 space-y-3">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8E8E95]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search summary, username, HOD typed name..."
              className="pl-9"
            />
          </div>
          <div className="w-full sm:w-48">
            <Select value={actionFilter} onValueChange={setActionFilter}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ACTION_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="w-full sm:w-52">
            <Select value={deptFilter} onValueChange={setDeptFilter}>
              <SelectTrigger>
                <SelectValue placeholder="All Departments" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Departments</SelectItem>
                {departments.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-[#F1F1F3] pt-2">
          <span className="text-xs text-[#6B6B70]">Date Range:</span>
          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-8 w-36 text-xs"
          />
          <span className="text-xs text-[#8E8E95]">to</span>
          <Input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-8 w-36 text-xs"
          />
          {(search || actionFilter !== 'all' || deptFilter !== 'all' || dateFrom || dateTo) && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-xs text-[#5D5394] ml-auto"
              onClick={() => {
                setSearch('');
                setActionFilter('all');
                setDeptFilter('all');
                setDateFrom('');
                setDateTo('');
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear Filters
            </Button>
          )}
        </div>
      </Card>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-10 text-center text-xs text-[#6B6B70]">
          No audit log entries match your filters.
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E6E4EE] bg-white">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="border-b border-[#E6E4EE] bg-[#F5F4F8] text-[#3A3A3C]">
              <tr>
                <th className="px-4 py-3 font-semibold">Timestamp</th>
                <th className="px-3 py-3 font-semibold">Action</th>
                <th className="px-3 py-3 font-semibold">Actor / Role</th>
                <th className="px-3 py-3 font-semibold">Department</th>
                <th className="px-3 py-3 font-semibold">Typed Name (HOD)</th>
                <th className="px-4 py-3 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F1F3]">
              {filtered.map((entry) => (
                <tr key={entry.id} className="hover:bg-[#FAF9FC]">
                  <td className="px-4 py-2.5 whitespace-nowrap text-[#6B6B70]">
                    {formatDateTime(entry.created_at)}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <Badge variant="default" className="text-[11px]">
                      {entry.action}
                    </Badge>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span className="font-mono font-medium text-[#3A3A3C]">
                      {entry.actor_username}
                    </span>{' '}
                    <span className="text-[#6B6B70]">({entry.actor_role})</span>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {entry.department_name || '—'}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap font-medium text-[#5D5394]">
                    {entry.typed_name || '—'}
                  </td>
                  <td className="px-4 py-2.5 text-[#3A3A3C]">{entry.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
