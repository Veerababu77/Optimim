import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  FileText,
  FolderKanban,
  Layers,
  Shield,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useAccessibleDocuments, useHierarchyData } from '@/hooks/usePortalData';
import { supabase } from '@/lib/supabase';
import { formatDate, LEVEL_INFO } from '@/lib/utils';
import type { ChangeRequest } from '@/types/portal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { DocumentGridAndList } from '@/components/documents/DocumentGridAndList';

export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { documents, loading: docsLoading, refresh: refreshDocs } = useAccessibleDocuments();
  const { departments } = useHierarchyData();

  const [requests, setRequests] = useState<ChangeRequest[]>([]);
  const [reqLoading, setReqLoading] = useState(false);

  useEffect(() => {
    if (!user || user.role === 'employee') return;
    setReqLoading(true);
    supabase
      .from('change_requests')
      .select('*, department:departments(*), document:documents(id, name, doc_number)')
      .order('updated_at', { ascending: false })
      .limit(50)
      .then(({ data }) => {
        setRequests((data as ChangeRequest[]) || []);
        setReqLoading(false);
      });
  }, [user]);

  if (!user) return null;

  const levelCounts: Record<1 | 2 | 3 | 4, number> = {
    1: documents.filter((d) => d.level === 1).length,
    2: documents.filter((d) => d.level === 2).length,
    3: documents.filter((d) => d.level === 3).length,
    4: documents.filter((d) => d.level === 4).length,
  };

  const recentDocuments = [...documents]
    .sort((a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime())
    .slice(0, 8);

  const levelCards: Array<{
    level: 1 | 2 | 3 | 4;
    icon: React.ComponentType<{ className?: string }>;
    tint: string;
  }> = [
    { level: 1, icon: Shield, tint: 'bg-[#EDEBF5]' },
    { level: 2, icon: FileText, tint: 'bg-[#F0EEF8]' },
    { level: 3, icon: Layers, tint: 'bg-[#E9E6F4]' },
    { level: 4, icon: FolderKanban, tint: 'bg-[#F3F1FA]' },
  ];

  // HOD stats
  const hodPending = requests.filter((r) => r.status === 'pending' || r.status === 'resubmitted');
  const hodApproved = requests.filter((r) => r.status === 'approved');
  const hodRejected = requests.filter((r) => r.status === 'rejected');

  // Admin stats
  const adminPending = requests.filter((r) => r.status === 'pending' || r.status === 'resubmitted');

  return (
    <div className="space-y-6">
      {/* 1. Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-[#DFDAEE] bg-gradient-to-r from-white via-[#FAF9FD] to-[#EDEBF5] p-6 sm:p-7 shadow-[0_2px_8px_rgba(93,83,148,0.07)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <Badge variant="default" className="text-[11px]">
              {user.display_label}
            </Badge>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#3A3A3C]">
              Manage Documents with Confidence
            </h1>
            <p className="text-sm text-[#55555A]">
              Access controlled Quality Manuals, SOPs, Work Instructions, and Format Records for Optimim Global in three clicks or fewer.
            </p>
            <div className="pt-2 flex flex-wrap gap-2.5">
              <Button onClick={() => navigate('/search')} size="sm">
                Browse & Search All Documents
                <ArrowRight className="h-4 w-4" />
              </Button>
              {user.role === 'hod' && (
                <Button variant="secondary" size="sm" onClick={() => navigate('/requests/new')}>
                  Submit Change Request
                </Button>
              )}
              {user.role === 'admin' && (
                <Button variant="secondary" size="sm" onClick={() => navigate('/admin/documents')}>
                  Manage Documents
                </Button>
              )}
            </div>
          </div>

          {/* Subtle purple document-themed SVG illustration */}
          <div className="hidden md:flex items-center justify-center shrink-0" aria-hidden="true">
            <svg width="180" height="120" viewBox="0 0 180 120" fill="none">
              <rect x="28" y="16" width="84" height="92" rx="10" fill="#FFFFFF" stroke="#DCD6EC" strokeWidth="2" />
              <rect x="44" y="34" width="52" height="7" rx="3.5" fill="#5D5394" fillOpacity="0.22" />
              <rect x="44" y="48" width="40" height="6" rx="3" fill="#5D5394" fillOpacity="0.14" />
              <rect x="44" y="61" width="48" height="6" rx="3" fill="#5D5394" fillOpacity="0.14" />
              <rect x="44" y="74" width="32" height="6" rx="3" fill="#5D5394" fillOpacity="0.14" />
              <rect x="78" y="28" width="76" height="80" rx="10" fill="#F5F4F8" stroke="#5D5394" strokeWidth="2" />
              <rect x="92" y="46" width="46" height="7" rx="3.5" fill="#5D5394" />
              <rect x="92" y="60" width="36" height="6" rx="3" fill="#5D5394" fillOpacity="0.35" />
              <rect x="92" y="72" width="42" height="6" rx="3" fill="#5D5394" fillOpacity="0.25" />
              <circle cx="138" cy="92" r="14" fill="#5D5394" />
              <path d="M132 92L136 96L144 88" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </div>
      </div>

      {/* 2. Four Level Cards in One Row on Desktop */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {levelCards.map(({ level, icon: Icon, tint }) => {
          const info = LEVEL_INFO[level];
          return (
            <Card
              key={level}
              className="flex flex-col justify-between border-[#E4E1EE] hover:border-[#5D5394]/50 transition-all hover:shadow-sm"
            >
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#5D5394]">
                    Level {level}
                  </span>
                  <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${tint} text-[#5D5394]`}>
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                </div>
                <CardTitle className="text-sm font-semibold leading-snug pt-1">
                  {info.title}
                </CardTitle>
              </CardHeader>
              <CardContent className="flex items-end justify-between gap-2 pt-0">
                <div>
                  {docsLoading ? (
                    <Skeleton className="h-7 w-12" />
                  ) : (
                    <p className="text-2xl font-bold text-[#3A3A3C]">{levelCounts[level]}</p>
                  )}
                  <p className="text-[11px] text-[#6B6B70]">Documents</p>
                </div>
                <Button variant="secondary" size="sm" asChild>
                  <Link to={`/level/${level}`}>
                    View Documents
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* 4. Role-Specific Widgets (HOD and Admin only; Employee stays clean) */}
      {user.role === 'hod' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card
              onClick={() => navigate('/requests?status=pending')}
              className="cursor-pointer hover:border-[#5D5394]/50 transition-all"
            >
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-[#6B6B70]">Pending Requests</p>
                  <p className="text-2xl font-bold text-[#3A3A3C] mt-1">
                    {reqLoading ? '—' : hodPending.length}
                  </p>
                </div>
                <div className="h-10 w-10 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                  <Clock className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>

            <Card
              onClick={() => navigate('/requests?status=approved')}
              className="cursor-pointer hover:border-[#5D5394]/50 transition-all"
            >
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-[#6B6B70]">Approved Requests</p>
                  <p className="text-2xl font-bold text-[#3A3A3C] mt-1">
                    {reqLoading ? '—' : hodApproved.length}
                  </p>
                </div>
                <div className="h-10 w-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>

            <Card
              onClick={() => navigate('/requests?status=rejected')}
              className="cursor-pointer hover:border-[#5D5394]/50 transition-all"
            >
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-[#6B6B70]">Rejected (Needs Attention)</p>
                  <p className="text-2xl font-bold text-[#3A3A3C] mt-1">
                    {reqLoading ? '—' : hodRejected.length}
                  </p>
                </div>
                <div className="h-10 w-10 rounded-lg bg-red-50 text-red-700 flex items-center justify-center">
                  <AlertTriangle className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          </div>

          {hodRejected.length > 0 && (
            <Card className="border-red-200 bg-red-50/40">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2 text-red-800">
                  <AlertTriangle className="h-4 w-4" />
                  Needs Your Attention — Rejected Requests
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {hodRejected.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-red-200 bg-white p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#5D5394]">
                          {req.request_code}
                        </span>
                        <Badge variant="rejected">Rejected</Badge>
                      </div>
                      <p className="text-sm font-medium text-[#3A3A3C] truncate mt-0.5">
                        {req.proposed_name || req.document?.name}
                      </p>
                      <p className="text-xs text-red-700 mt-0.5">
                        Reason: {req.rejection_reason}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => navigate(`/requests?requestId=${req.id}`)}
                      className="shrink-0"
                    >
                      Edit & Resubmit
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {user.role === 'admin' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Prominent Pending Request Card + Recent Activity */}
          <Card className="lg:col-span-2">
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Pending & Recent Requests</CardTitle>
                <p className="text-xs text-[#6B6B70] mt-0.5">
                  HOD change proposals awaiting Management Representative review
                </p>
              </div>
              <Button
                size="sm"
                onClick={() => navigate('/admin/requests?tab=pending')}
                className="shrink-0"
              >
                <ClipboardCheck className="h-4 w-4" />
                {adminPending.length} Pending
              </Button>
            </CardHeader>
            <CardContent>
              {reqLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : requests.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#6B6B70]">
                  No change requests submitted yet.
                </p>
              ) : (
                <div className="divide-y divide-[#F1F1F3]">
                  {requests.slice(0, 5).map((req) => (
                    <div
                      key={req.id}
                      onClick={() => navigate(`/admin/requests?requestId=${req.id}`)}
                      className="flex items-center justify-between gap-3 py-2.5 cursor-pointer hover:bg-[#FAF9FC] px-2 rounded-lg"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[#5D5394]">
                            {req.request_code}
                          </span>
                          <span className="text-xs text-[#6B6B70]">
                            {req.department?.name} · {req.requested_by_name}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-[#3A3A3C] truncate mt-0.5">
                          {req.proposed_name || req.document?.name}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge
                          variant={
                            req.status === 'approved'
                              ? 'approved'
                              : req.status === 'rejected'
                                ? 'rejected'
                                : 'pending'
                          }
                        >
                          {req.status === 'resubmitted' ? 'Resubmitted' : req.status}
                        </Badge>
                        <span className="text-[11px] text-[#8E8E95] hidden sm:inline">
                          {formatDate(req.updated_at)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Counts by Department */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#5D5394]" />
                Documents by Department
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {departments.map((dept) => {
                const count = documents.filter((d) => d.department_id === dept.id).length;
                return (
                  <button
                    key={dept.id}
                    type="button"
                    onClick={() => navigate(`/admin/documents?dept=${dept.id}`)}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs hover:bg-[#EDEBF5] transition-colors cursor-pointer"
                  >
                    <span className="font-medium text-[#3A3A3C] truncate">{dept.name}</span>
                    <Badge variant="secondary">{count}</Badge>
                  </button>
                );
              })}
            </CardContent>
          </Card>
        </div>
      )}

      {/* 3. Recently Added/Updated Documents */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-4.5 w-4.5 text-[#5D5394]" />
            <h2 className="text-base font-semibold text-[#3A3A3C]">
              Recently Added / Updated Documents
            </h2>
          </div>
          <Button variant="ghost" size="sm" asChild className="text-[#5D5394]">
            <Link to="/search">
              View All
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>

        <DocumentGridAndList
          documents={recentDocuments}
          loading={docsLoading}
          viewMode="grid"
          emptyTitle="No documents uploaded yet"
          emptyDescription="Documents uploaded by Admin or approved from HOD requests will appear here."
          onRefresh={refreshDocs}
        />
      </div>
    </div>
  );
}
