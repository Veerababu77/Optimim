import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, Download, Eye, Search, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import {
  getSignedFileUrl,
  triggerFileDownload,
  useHierarchyData,
} from '@/hooks/usePortalData';
import { supabase } from '@/lib/supabase';
import {
  formatDateTime,
  formatFileSize,
  getFileCategory,
  isPreviewableFile,
} from '@/lib/utils';
import type { ChangeRequest, ChangeRequestHistoryItem } from '@/types/portal';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { FileTypeIcon } from '@/components/documents/FileTypeIcon';

function SidePreviewBox({
  title,
  filePath,
  fileName,
  fileType,
  fileSize,
  subtitle,
}: {
  title: string;
  filePath: string | null | undefined;
  fileName: string | null | undefined;
  fileType: string | null | undefined;
  fileSize: number | null | undefined;
  subtitle?: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    if (filePath && fileName && isPreviewableFile(fileType, fileName)) {
      setLoading(true);
      getSignedFileUrl(filePath)
        .then((u) => {
          if (active) setUrl(u);
        })
        .catch(() => {
          if (active) setUrl(null);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      setUrl(null);
    }
    return () => {
      active = false;
    };
  }, [filePath, fileName, fileType]);

  const cat = fileName ? getFileCategory(fileType, fileName) : 'other';

  return (
    <div className="rounded-xl border border-[#E6E4EE] bg-[#F5F4F8] p-3.5 space-y-2.5 flex flex-col">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5D5394]">
            {title}
          </p>
          {subtitle && <p className="text-xs text-[#6B6B70] mt-0.5">{subtitle}</p>}
        </div>
        {filePath && fileName && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs shrink-0"
            onClick={() => triggerFileDownload(filePath, fileName)}
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </Button>
        )}
      </div>

      {!filePath || !fileName ? (
        <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-[#DCD6EC] bg-white py-12 text-xs text-[#6B6B70]">
          No file attached
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 text-xs text-[#3A3A3C] bg-white rounded-lg px-2.5 py-2 border border-[#E6E4EE]">
            <FileTypeIcon fileType={fileType} fileName={fileName} size="sm" />
            <span className="truncate font-medium flex-1">{fileName}</span>
            <span className="text-[11px] text-[#8E8E95] shrink-0">
              {formatFileSize(fileSize)}
            </span>
          </div>
          {loading ? (
            <Skeleton className="h-56 w-full" />
          ) : url && cat === 'pdf' ? (
            <iframe
              src={url}
              title={title}
              className="h-64 w-full rounded-lg border border-[#E6E4EE] bg-white"
            />
          ) : url && cat === 'image' ? (
            <div className="flex items-center justify-center rounded-lg border border-[#E6E4EE] bg-white p-2 h-64 overflow-auto">
              <img src={url} alt={fileName} className="max-h-full w-auto object-contain" />
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#DCD6EC] bg-white py-10 text-center text-xs text-[#6B6B70]">
              <p>Preview not available for this file format.</p>
              <p className="text-[11px] mt-0.5">Use the Download button above to inspect.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function AdminRequestsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { departments } = useHierarchyData();

  const tabParam = searchParams.get('tab') || 'pending';
  const [tab, setTab] = useState<'pending' | 'all' | 'approved' | 'rejected'>(
    (['pending', 'all', 'approved', 'rejected'].includes(tabParam)
      ? tabParam
      : 'pending') as 'pending' | 'all' | 'approved' | 'rejected',
  );

  const [requests, setRequests] = useState<ChangeRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');

  const [activeReq, setActiveReq] = useState<ChangeRequest | null>(null);
  const [history, setHistory] = useState<ChangeRequestHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [adminComment, setAdminComment] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && ['pending', 'all', 'approved', 'rejected'].includes(t)) {
      setTab(t as typeof tab);
    }
  }, [searchParams]);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('change_requests')
      .select(
        '*, department:departments(*), document:documents(*), proposed_category:document_categories(id, name), proposed_subcategory:document_subcategories(id, name)',
      )
      .order('updated_at', { ascending: false });
    const rows = (data as ChangeRequest[]) || [];
    setRequests(rows);
    setLoading(false);

    const openId = searchParams.get('requestId');
    if (openId) {
      const found = rows.find((r) => r.id === openId);
      if (found) openReview(found);
    }
  }, [searchParams]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const openReview = async (req: ChangeRequest) => {
    setActiveReq(req);
    setAdminComment('');
    setRejectionReason('');
    setLoadingHistory(true);
    const { data } = await supabase
      .from('change_request_history')
      .select('*')
      .eq('request_id', req.id)
      .order('created_at', { ascending: true });
    setHistory((data as ChangeRequestHistoryItem[]) || []);
    setLoadingHistory(false);
  };

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (tab === 'pending' && r.status !== 'pending' && r.status !== 'resubmitted') return false;
      if (tab === 'approved' && r.status !== 'approved') return false;
      if (tab === 'rejected' && r.status !== 'rejected') return false;
      if (deptFilter !== 'all' && r.department_id !== deptFilter) return false;
      if (q) {
        const hay = `${r.request_code} ${r.proposed_name || ''} ${r.proposed_doc_number || ''} ${r.requested_by_name} ${r.department?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [requests, tab, deptFilter, search]);

  const handleApprove = async () => {
    if (!activeReq) return;
    setProcessing(true);
    try {
      const { error } = await supabase.rpc('approve_change_request', {
        p_request_id: activeReq.id,
        p_admin_comment: adminComment.trim() || null,
      });
      if (error) throw error;
      toast.success(`Approved ${activeReq.request_code} and updated live documents.`);
      setActiveReq(null);
      setSearchParams({ tab });
      await loadRequests();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Approval failed');
    } finally {
      setProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!activeReq) return;
    if (!rejectionReason.trim()) {
      toast.error('Please enter a mandatory rejection reason.');
      return;
    }
    setProcessing(true);
    try {
      const { error } = await supabase.rpc('reject_change_request', {
        p_request_id: activeReq.id,
        p_rejection_reason: rejectionReason.trim(),
        p_admin_comment: adminComment.trim() || null,
      });
      if (error) throw error;
      toast.success(`Rejected ${activeReq.request_code} and notified HOD.`);
      setActiveReq(null);
      setSearchParams({ tab });
      await loadRequests();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Rejection failed');
    } finally {
      setProcessing(false);
    }
  };

  const pendingCount = requests.filter(
    (r) => r.status === 'pending' || r.status === 'resubmitted',
  ).length;

  const renderStatusBadge = (status: ChangeRequest['status']) => {
    if (status === 'approved') return <Badge variant="approved">Approved (Applied)</Badge>;
    if (status === 'rejected') return <Badge variant="rejected">Rejected</Badge>;
    if (status === 'resubmitted') {
      return (
        <span className="inline-flex items-center gap-1">
          <Badge variant="pending">Pending</Badge>
          <Badge variant="default" className="text-[10px]">Resubmitted</Badge>
        </span>
      );
    }
    return <Badge variant="pending">Pending Admin Approval</Badge>;
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#3A3A3C]">Change Requests Review</h1>
        <p className="text-xs text-[#6B6B70]">
          Review side-by-side proposals from department HODs, approve updates into live versions, or reject with feedback.
        </p>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <Tabs
          value={tab}
          onValueChange={(v) => {
            setTab(v as typeof tab);
            setSearchParams({ tab: v });
          }}
        >
          <TabsList>
            <TabsTrigger value="pending">Pending ({pendingCount})</TabsTrigger>
            <TabsTrigger value="all">All ({requests.length})</TabsTrigger>
            <TabsTrigger value="approved">Approved</TabsTrigger>
            <TabsTrigger value="rejected">Rejected</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8E8E95]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Request ID or doc..."
              className="pl-9"
            />
          </div>
          <div className="w-48">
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
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : filteredRequests.length === 0 ? (
        <Card className="p-10 text-center text-xs text-[#6B6B70]">
          No requests found in this view.
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E6E4EE] bg-white">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="border-b border-[#E6E4EE] bg-[#F5F4F8] text-[#3A3A3C]">
              <tr>
                <th className="px-4 py-3 font-semibold">Request ID</th>
                <th className="px-3 py-3 font-semibold">Department</th>
                <th className="px-3 py-3 font-semibold">Type</th>
                <th className="px-3 py-3 font-semibold">Document</th>
                <th className="px-3 py-3 font-semibold">Requested By</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 font-semibold">Updated</th>
                <th className="px-4 py-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F1F3]">
              {filteredRequests.map((req) => (
                <tr key={req.id} className="hover:bg-[#FAF9FC]">
                  <td className="px-4 py-3 font-mono font-semibold text-[#5D5394] whitespace-nowrap">
                    {req.request_code}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">{req.department?.name}</td>
                  <td className="px-3 py-3 uppercase text-[11px] font-medium whitespace-nowrap">
                    {req.request_type}
                  </td>
                  <td className="px-3 py-3">
                    <p className="font-medium text-[#3A3A3C] line-clamp-1">
                      {req.proposed_name || req.document?.name}
                    </p>
                    <p className="text-[11px] font-mono text-[#6B6B70]">
                      {req.proposed_doc_number || req.document?.doc_number}
                    </p>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">{req.requested_by_name}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{renderStatusBadge(req.status)}</td>
                  <td className="px-3 py-3 whitespace-nowrap text-[#6B6B70]">
                    {formatDateTime(req.updated_at)}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <Button size="sm" onClick={() => openReview(req)}>
                      <Eye className="h-3.5 w-3.5" />
                      Review
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Side-by-Side Review Dialog */}
      <Dialog
        open={Boolean(activeReq)}
        onOpenChange={(open) => {
          if (!open) {
            setActiveReq(null);
            setSearchParams({ tab });
          }
        }}
      >
        <DialogContent className="max-w-5xl">
          {activeReq && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-[#5D5394]">
                    {activeReq.request_code}
                  </span>
                  {renderStatusBadge(activeReq.status)}
                  <Badge variant="secondary">{activeReq.department?.name}</Badge>
                  <Badge variant="outline">
                    Type: {activeReq.request_type.toUpperCase()} · Round {activeReq.current_round}
                  </Badge>
                </div>
                <DialogTitle className="mt-1">
                  {activeReq.proposed_name || activeReq.document?.name}
                </DialogTitle>
                <DialogDescription>
                  Document No: {activeReq.proposed_doc_number || activeReq.document?.doc_number} ·
                  Requested by <strong>{activeReq.requested_by_name}</strong> on{' '}
                  {formatDateTime(activeReq.created_at)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {/* Request details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-[#E6E4EE] bg-white p-3.5 text-xs">
                  <div>
                    <p className="text-[#8E8E95]">Short Description of Change</p>
                    <p className="font-medium text-[#3A3A3C] mt-0.5">
                      {activeReq.change_description}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#8E8E95]">Reason</p>
                    <p className="font-medium text-[#3A3A3C] mt-0.5">{activeReq.reason}</p>
                  </div>
                </div>

                {/* Side-by-Side Comparison */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <SidePreviewBox
                    title="Current Live Document"
                    subtitle={
                      activeReq.document
                        ? `v${activeReq.document.current_version} · ${activeReq.document.doc_number}`
                        : 'New Document (No prior live version)'
                    }
                    filePath={activeReq.document?.file_path}
                    fileName={activeReq.document?.file_name}
                    fileType={activeReq.document?.file_type}
                    fileSize={activeReq.document?.file_size}
                  />

                  <SidePreviewBox
                    title={
                      activeReq.request_type === 'remove'
                        ? 'Proposed Action: Archive Document'
                        : 'Proposed File'
                    }
                    subtitle={
                      activeReq.request_type === 'remove'
                        ? 'Approving will move the live document to Archive.'
                        : `Proposed v${activeReq.proposed_version || 1} · ${activeReq.proposed_doc_number || ''}`
                    }
                    filePath={activeReq.proposed_file_path}
                    fileName={activeReq.proposed_file_name}
                    fileType={activeReq.proposed_file_type}
                    fileSize={activeReq.proposed_file_size}
                  />
                </div>

                {/* Admin Decision Controls */}
                {(activeReq.status === 'pending' || activeReq.status === 'resubmitted') && (
                  <div className="rounded-xl border border-[#DCD6EC] bg-[#F5F4F8] p-4 space-y-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#5D5394]">
                      Management Representative Decision
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="admin-comment">Internal Comment (Optional)</Label>
                        <Textarea
                          id="admin-comment"
                          value={adminComment}
                          onChange={(e) => setAdminComment(e.target.value)}
                          placeholder="Optional note recorded with decision"
                          rows={2}
                          className="bg-white"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="rej-reason">
                          Rejection Reason (Mandatory if rejecting)
                        </Label>
                        <Textarea
                          id="rej-reason"
                          value={rejectionReason}
                          onChange={(e) => setRejectionReason(e.target.value)}
                          placeholder="Required explanation if rejecting this request"
                          rows={2}
                          className="bg-white"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap justify-end gap-2 pt-1">
                      <Button
                        variant="destructive"
                        disabled={processing}
                        onClick={handleReject}
                      >
                        <XCircle className="h-4 w-4" />
                        Reject Request
                      </Button>
                      <Button disabled={processing} onClick={handleApprove}>
                        <CheckCircle2 className="h-4 w-4" />
                        Approve & Apply Live
                      </Button>
                    </div>
                  </div>
                )}

                {/* History Timeline */}
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#6B6B70]">
                    Round History
                  </h4>
                  {loadingHistory ? (
                    <Skeleton className="h-16 w-full" />
                  ) : (
                    <div className="space-y-2">
                      {history.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-lg border border-[#E6E4EE] bg-white p-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <Badge variant="secondary">Round {item.round_number}</Badge>
                              <span className="font-semibold uppercase text-[11px] text-[#5D5394]">
                                {item.event_type}
                              </span>
                              <span className="text-[#3A3A3C]">{item.actor_name}</span>
                            </div>
                            {item.note && <p className="mt-0.5 text-[#55555A]">{item.note}</p>}
                            {item.rejection_reason && (
                              <p className="mt-0.5 text-red-700">
                                Rejection Reason: {item.rejection_reason}
                              </p>
                            )}
                          </div>
                          <span className="text-[11px] text-[#8E8E95] shrink-0">
                            {formatDateTime(item.created_at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
