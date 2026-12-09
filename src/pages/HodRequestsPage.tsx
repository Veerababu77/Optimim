import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Download,
  Eye,
  FilePlus2,
  RotateCcw,
  Search,
  Send,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { sanitizeFileName, triggerFileDownload } from '@/hooks/usePortalData';
import { supabase } from '@/lib/supabase';
import { formatDate, formatDateTime, formatFileSize, getFileExtension } from '@/lib/utils';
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
import { Textarea } from '@/components/ui/textarea';

export function HodRequestsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [requests, setRequests] = useState<ChangeRequest[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || 'all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Selected Request for Details + Resubmit
  const [activeReq, setActiveReq] = useState<ChangeRequest | null>(null);
  const [history, setHistory] = useState<ChangeRequestHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Resubmit form state
  const [resubMode, setResubMode] = useState(false);
  const [resubName, setResubName] = useState('');
  const [resubDocNumber, setResubDocNumber] = useState('');
  const [resubChangeDesc, setResubChangeDesc] = useState('');
  const [resubReason, setResubReason] = useState('');
  const [resubRequestedBy, setResubRequestedBy] = useState('');
  const [resubFile, setResubFile] = useState<File | null>(null);
  const [resubmitting, setResubmitting] = useState(false);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('change_requests')
      .select(
        '*, department:departments(*), document:documents(id, name, doc_number), proposed_category:document_categories(id, name), proposed_subcategory:document_subcategories(id, name)',
      )
      .order('updated_at', { ascending: false });
    const rows = (data as ChangeRequest[]) || [];
    setRequests(rows);
    setLoading(false);

    const openId = searchParams.get('requestId');
    if (openId) {
      const found = rows.find((r) => r.id === openId);
      if (found) openDetails(found);
    }
  }, [searchParams]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const openDetails = async (req: ChangeRequest) => {
    setActiveReq(req);
    setResubMode(false);
    setResubName(req.proposed_name || '');
    setResubDocNumber(req.proposed_doc_number || '');
    setResubChangeDesc(req.change_description);
    setResubReason(req.reason);
    setResubRequestedBy(req.requested_by_name);
    setResubFile(null);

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
      if (q) {
        const hay = `${r.request_code} ${r.proposed_name || ''} ${r.proposed_doc_number || ''} ${r.requested_by_name} ${r.document?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter !== 'all') {
        if (statusFilter === 'pending') {
          if (r.status !== 'pending' && r.status !== 'resubmitted') return false;
        } else if (r.status !== statusFilter) {
          return false;
        }
      }
      if (typeFilter !== 'all' && r.request_type !== typeFilter) return false;
      if (dateFrom && r.created_at.slice(0, 10) < dateFrom) return false;
      if (dateTo && r.created_at.slice(0, 10) > dateTo) return false;
      return true;
    });
  }, [requests, search, statusFilter, typeFilter, dateFrom, dateTo]);

  const handleResubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReq || !user) return;
    if (!resubRequestedBy.trim() || !resubChangeDesc.trim() || !resubReason.trim()) {
      toast.error('Requested By, Description, and Reason are required.');
      return;
    }

    setResubmitting(true);
    try {
      let filePath: string | null = null;
      let fileName: string | null = null;
      let fileType: string | null = null;
      let fileExt: string | null = null;
      let fileSize: number | null = null;

      if (resubFile) {
        const storagePath = `requests/${user.department_id}/${crypto.randomUUID()}_${sanitizeFileName(resubFile.name)}`;
        const { error: upErr } = await supabase.storage
          .from('documents')
          .upload(storagePath, resubFile, {
            contentType: resubFile.type || 'application/octet-stream',
          });
        if (upErr) throw upErr;
        filePath = storagePath;
        fileName = resubFile.name;
        fileType = resubFile.type || 'application/octet-stream';
        fileExt = getFileExtension(resubFile.name);
        fileSize = resubFile.size;
      }

      const { error: rpcErr } = await supabase.rpc('resubmit_change_request', {
        p_request_id: activeReq.id,
        p_requested_by_name: resubRequestedBy.trim(),
        p_change_description: resubChangeDesc.trim(),
        p_reason: resubReason.trim(),
        p_proposed_name: resubName.trim() || activeReq.proposed_name,
        p_proposed_doc_number:
          activeReq.request_type === 'new'
            ? resubDocNumber.trim() || activeReq.proposed_doc_number
            : activeReq.proposed_doc_number,
        p_proposed_file_path: filePath,
        p_proposed_file_name: fileName,
        p_proposed_file_type: fileType,
        p_proposed_file_extension: fileExt,
        p_proposed_file_size: fileSize,
      });

      if (rpcErr) throw rpcErr;
      toast.success(`Request ${activeReq.request_code} resubmitted for Admin approval.`);
      setActiveReq(null);
      setSearchParams({});
      await loadRequests();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Resubmission failed');
    } finally {
      setResubmitting(false);
    }
  };

  const renderStatusBadge = (status: ChangeRequest['status']) => {
    if (status === 'approved') return <Badge variant="approved">Approved (Applied)</Badge>;
    if (status === 'rejected') return <Badge variant="rejected">Rejected</Badge>;
    if (status === 'resubmitted') {
      return (
        <span className="inline-flex items-center gap-1">
          <Badge variant="pending">Pending Admin Approval</Badge>
          <Badge variant="default" className="text-[10px]">Resubmitted</Badge>
        </span>
      );
    }
    return <Badge variant="pending">Pending Admin Approval</Badge>;
  };

  const typeLabel = (t: ChangeRequest['request_type']) =>
    t === 'edit' ? 'Edit Existing' : t === 'new' ? 'New Document' : 'Remove Document';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#3A3A3C]">My Department Requests</h1>
          <p className="text-xs text-[#6B6B70]">
            Department: <span className="font-semibold text-[#5D5394]">{user?.department?.name}</span> · Track submissions, review feedback, and resubmit rejected requests
          </p>
        </div>
        <Button asChild>
          <Link to="/requests/new">
            <FilePlus2 className="h-4 w-4" />
            New Request
          </Link>
        </Button>
      </div>

      {/* Filters */}
      <Card className="p-3.5 space-y-3">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8E8E95]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Request ID, document name, number, or requester..."
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="w-40">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger>
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="pending">Pending / Resubmitted</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="w-40">
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger>
                  <SelectValue placeholder="Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="edit">Edit Existing</SelectItem>
                  <SelectItem value="new">New Document</SelectItem>
                  <SelectItem value="remove">Remove Document</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-[#F1F1F3] pt-2">
          <span className="text-xs text-[#6B6B70]">Submitted Date:</span>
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
          {(search || statusFilter !== 'all' || typeFilter !== 'all' || dateFrom || dateTo) && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-xs text-[#5D5394] ml-auto"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
                setTypeFilter('all');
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

      {/* Table */}
      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : filteredRequests.length === 0 ? (
        <Card className="p-10 text-center text-xs text-[#6B6B70]">
          No requests match your current filters.
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E6E4EE] bg-white">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-[#E6E4EE] bg-[#F5F4F8] text-[#3A3A3C]">
              <tr>
                <th className="px-4 py-3 font-semibold">Request ID</th>
                <th className="px-3 py-3 font-semibold">Type</th>
                <th className="px-3 py-3 font-semibold">Document</th>
                <th className="px-3 py-3 font-semibold">Requested By</th>
                <th className="px-3 py-3 font-semibold">Submitted Date</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 font-semibold">Last Updated</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F1F3]">
              {filteredRequests.map((req) => (
                <tr key={req.id} className="hover:bg-[#FAF9FC]">
                  <td className="px-4 py-3 font-mono font-semibold text-[#5D5394] whitespace-nowrap">
                    {req.request_code}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">{typeLabel(req.request_type)}</td>
                  <td className="px-3 py-3">
                    <p className="font-medium text-[#3A3A3C] line-clamp-1">
                      {req.proposed_name || req.document?.name}
                    </p>
                    <p className="text-[11px] font-mono text-[#6B6B70]">
                      {req.proposed_doc_number || req.document?.doc_number}
                    </p>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">{req.requested_by_name}</td>
                  <td className="px-3 py-3 whitespace-nowrap text-[#6B6B70]">
                    {formatDate(req.created_at)}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">{renderStatusBadge(req.status)}</td>
                  <td className="px-3 py-3 whitespace-nowrap text-[#6B6B70]">
                    {formatDateTime(req.updated_at)}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <Button size="sm" variant="outline" onClick={() => openDetails(req)}>
                      <Eye className="h-3.5 w-3.5" />
                      {req.status === 'rejected' ? 'View / Resubmit' : 'View Details'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Details & Resubmit Dialog */}
      <Dialog
        open={Boolean(activeReq)}
        onOpenChange={(open) => {
          if (!open) {
            setActiveReq(null);
            setSearchParams({});
          }
        }}
      >
        <DialogContent className="max-w-3xl">
          {activeReq && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-[#5D5394]">
                    {activeReq.request_code}
                  </span>
                  {renderStatusBadge(activeReq.status)}
                  <Badge variant="outline">{typeLabel(activeReq.request_type)}</Badge>
                </div>
                <DialogTitle className="mt-1">
                  {activeReq.proposed_name || activeReq.document?.name}
                </DialogTitle>
                <DialogDescription>
                  Document No: {activeReq.proposed_doc_number || activeReq.document?.doc_number} ·
                  Requested by {activeReq.requested_by_name}
                </DialogDescription>
              </DialogHeader>

              {activeReq.status === 'rejected' && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 space-y-2">
                  <div className="flex items-start gap-2 text-xs text-red-800">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Rejected by Admin</p>
                      <p className="mt-0.5">{activeReq.rejection_reason}</p>
                      {activeReq.admin_comment && (
                        <p className="mt-1 text-red-700">Admin Note: {activeReq.admin_comment}</p>
                      )}
                    </div>
                  </div>
                  {!resubMode && (
                    <Button size="sm" onClick={() => setResubMode(true)}>
                      Edit & Resubmit ({activeReq.request_code})
                    </Button>
                  )}
                </div>
              )}

              {resubMode && activeReq.status === 'rejected' ? (
                <form onSubmit={handleResubmit} className="space-y-3.5 rounded-xl border border-[#DCD6EC] bg-[#F5F4F8] p-4">
                  <p className="text-xs font-semibold text-[#5D5394]">
                    Resubmit Under Same Request ID ({activeReq.request_code}) — Round {activeReq.current_round + 1}
                  </p>
                  {activeReq.request_type !== 'remove' && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label>Document Name</Label>
                          <Input
                            value={resubName}
                            onChange={(e) => setResubName(e.target.value)}
                            required
                          />
                        </div>
                        {activeReq.request_type === 'new' && (
                          <div className="space-y-1">
                            <Label>Document Number</Label>
                            <Input
                              value={resubDocNumber}
                              onChange={(e) => setResubDocNumber(e.target.value)}
                              required
                            />
                          </div>
                        )}
                      </div>
                      <div className="space-y-1">
                        <Label>Upload Revised File (Optional — leave empty to keep previous file)</Label>
                        <Input
                          type="file"
                          onChange={(e) => setResubFile(e.target.files?.[0] || null)}
                          className="bg-white cursor-pointer"
                        />
                      </div>
                    </>
                  )}
                  <div className="space-y-1">
                    <Label>Updated Change Description</Label>
                    <Textarea
                      value={resubChangeDesc}
                      onChange={(e) => setResubChangeDesc(e.target.value)}
                      rows={2}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Reason / Response to Rejection</Label>
                    <Textarea
                      value={resubReason}
                      onChange={(e) => setResubReason(e.target.value)}
                      rows={2}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Requested By (Your Full Name)</Label>
                    <Input
                      value={resubRequestedBy}
                      onChange={(e) => setResubRequestedBy(e.target.value)}
                      required
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => setResubMode(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" disabled={resubmitting}>
                      <Send className="h-4 w-4" />
                      {resubmitting ? 'Resubmitting...' : 'Resubmit Request'}
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-[#E6E4EE] bg-[#F5F4F8] p-3.5 text-xs">
                    <div>
                      <p className="text-[#8E8E95]">Change Description</p>
                      <p className="font-medium text-[#3A3A3C] mt-0.5">{activeReq.change_description}</p>
                    </div>
                    <div>
                      <p className="text-[#8E8E95]">Reason</p>
                      <p className="font-medium text-[#3A3A3C] mt-0.5">{activeReq.reason}</p>
                    </div>
                    {activeReq.proposed_file_path && activeReq.proposed_file_name && (
                      <div className="sm:col-span-2 flex items-center justify-between pt-2 border-t border-[#E6E4EE]">
                        <span>
                          Proposed File: <strong>{activeReq.proposed_file_name}</strong> (
                          {formatFileSize(activeReq.proposed_file_size)})
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            triggerFileDownload(
                              activeReq.proposed_file_path!,
                              activeReq.proposed_file_name!,
                            )
                          }
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Full History Timeline */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#6B6B70]">
                      Request History Timeline
                    </h4>
                    {loadingHistory ? (
                      <Skeleton className="h-24 w-full" />
                    ) : (
                      <div className="space-y-2">
                        {history.map((item) => (
                          <div
                            key={item.id}
                            className="rounded-lg border border-[#E6E4EE] bg-white p-3 text-xs space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Badge variant="secondary">Round {item.round_number}</Badge>
                                <Badge
                                  variant={
                                    item.event_type === 'approved'
                                      ? 'approved'
                                      : item.event_type === 'rejected'
                                        ? 'rejected'
                                        : 'pending'
                                  }
                                >
                                  {item.event_type}
                                </Badge>
                                <span className="font-semibold text-[#3A3A3C]">
                                  {item.actor_name}
                                </span>
                              </div>
                              <span className="text-[11px] text-[#8E8E95]">
                                {formatDateTime(item.created_at)}
                              </span>
                            </div>
                            {item.note && <p className="text-[#3A3A3C]">{item.note}</p>}
                            {item.rejection_reason && (
                              <p className="text-red-700 font-medium">
                                Rejection Reason: {item.rejection_reason}
                              </p>
                            )}
                            {item.admin_comment && (
                              <p className="text-[#5D5394]">Comment: {item.admin_comment}</p>
                            )}
                            {item.file_path && item.file_name && (
                              <div className="pt-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    triggerFileDownload(item.file_path!, item.file_name!)
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5D5394] hover:underline cursor-pointer"
                                >
                                  <Download className="h-3 w-3" />
                                  {item.file_name}
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
