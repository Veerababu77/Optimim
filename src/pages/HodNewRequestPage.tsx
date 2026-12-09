import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileEdit,
  FilePlus2,
  FileX2,
  Send,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import {
  sanitizeFileName,
  triggerFileDownload,
  useAccessibleDocuments,
  useHierarchyData,
} from '@/hooks/usePortalData';
import { supabase } from '@/lib/supabase';
import { getFileExtension } from '@/lib/utils';
import type { RequestType } from '@/types/portal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

export function HodNewRequestPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { categories, subcategories } = useHierarchyData();
  const { documents } = useAccessibleDocuments();

  const initialType = (searchParams.get('type') as RequestType) || 'edit';
  const initialDocId = searchParams.get('docId') || '';

  const [requestType, setRequestType] = useState<RequestType>(
    ['edit', 'new', 'remove'].includes(initialType) ? initialType : 'edit',
  );
  const [selectedDocId, setSelectedDocId] = useState(initialDocId);

  // New/Edit metadata fields
  const [level, setLevel] = useState<2 | 3 | 4>(2);
  const [categoryId, setCategoryId] = useState('');
  const [subcategoryId, setSubcategoryId] = useState('');
  const [docName, setDocName] = useState('');
  const [docNumber, setDocNumber] = useState('');
  const [proposedVersion, setProposedVersion] = useState('1');
  const [effectiveDate, setEffectiveDate] = useState('');
  const [revisionDate, setRevisionDate] = useState('');
  const [docDescription, setDocDescription] = useState('');

  const [file, setFile] = useState<File | null>(null);
  const [dupFileWarning, setDupFileWarning] = useState<string | null>(null);
  const [changeDescription, setChangeDescription] = useState('');
  const [reason, setReason] = useState('');
  const [requestedByName, setRequestedByName] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdRequestCode, setCreatedRequestCode] = useState<string | null>(null);

  // Only own department Levels 2-4 active documents can be edited or removed
  const ownDeptDocs = useMemo(
    () =>
      documents.filter(
        (d) => d.level !== 1 && d.department_id === user?.department_id && d.status === 'active',
      ),
    [documents, user?.department_id],
  );

  const selectedDoc = ownDeptDocs.find((d) => d.id === selectedDocId) || null;

  useEffect(() => {
    if (selectedDoc && requestType === 'edit') {
      setDocName(selectedDoc.name);
      setDocNumber(selectedDoc.doc_number);
      setEffectiveDate(selectedDoc.effective_date || '');
      setRevisionDate(selectedDoc.revision_date || '');
      setDocDescription(selectedDoc.description || '');
      setProposedVersion(String(selectedDoc.current_version + 1));
    }
  }, [selectedDoc, requestType]);

  const activeCatsForLevel = useMemo(
    () => categories.filter((c) => c.level === level && c.is_active),
    [categories, level],
  );

  const activeSubsForCat = useMemo(
    () => subcategories.filter((s) => s.category_id === categoryId && s.is_active),
    [subcategories, categoryId],
  );

  useEffect(() => {
    if (requestType === 'new' && activeCatsForLevel.length > 0 && !activeCatsForLevel.some((c) => c.id === categoryId)) {
      setCategoryId(activeCatsForLevel[0].id);
      setSubcategoryId('');
    }
  }, [requestType, activeCatsForLevel, categoryId]);

  if (!user || user.role !== 'hod') {
    return (
      <Card className="p-8 text-center text-sm text-[#6B6B70]">
        Only department HOD logins can submit document change requests.
      </Card>
    );
  }

  const handleFileChange = async (selected: File | null) => {
    setFile(selected);
    setDupFileWarning(null);
    if (!selected) return;
    const { data } = await supabase
      .from('documents')
      .select('id, doc_number')
      .ilike('file_name', selected.name)
      .limit(3);
    if (data && data.length > 0) {
      setDupFileWarning(
        `Warning: A file named "${selected.name}" already exists (${data.map((d) => d.doc_number).join(', ')}). You can still submit or rename the file.`,
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!requestedByName.trim()) {
      setError('Requested By (your full name) is required because this is a shared HOD login.');
      return;
    }
    if (!changeDescription.trim() || !reason.trim()) {
      setError('Short Description of Change and Reason are both required.');
      return;
    }
    if ((requestType === 'edit' || requestType === 'remove') && !selectedDoc) {
      setError('Please select a document from your department.');
      return;
    }
    if ((requestType === 'edit' || requestType === 'new') && !file) {
      setError('Please upload the revised or new file.');
      return;
    }
    if (requestType === 'new') {
      if (!docName.trim() || !docNumber.trim() || !categoryId) {
        setError('Document Name, Document Number, and Category are required.');
        return;
      }
      if (level === 4 && activeSubsForCat.length > 0 && !subcategoryId) {
        setError('Please select a Level 4 subcategory.');
        return;
      }
      // Check duplicate doc number within department & category
      const { data: dupDocs } = await supabase
        .from('documents')
        .select('id')
        .eq('category_id', categoryId)
        .eq('department_id', user.department_id!)
        .ilike('doc_number', docNumber.trim());
      if (dupDocs && dupDocs.length > 0) {
        setError(
          `Document number "${docNumber.trim()}" already exists in your department and selected category.`,
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      let filePath: string | null = null;
      let fileName: string | null = null;
      let fileType: string | null = null;
      let fileExt: string | null = null;
      let fileSize: number | null = null;

      if (file) {
        const storagePath = `requests/${user.department_id}/${crypto.randomUUID()}_${sanitizeFileName(file.name)}`;
        const { error: upErr } = await supabase.storage
          .from('documents')
          .upload(storagePath, file, {
            contentType: file.type || 'application/octet-stream',
            upsert: false,
          });
        if (upErr) throw upErr;

        filePath = storagePath;
        fileName = file.name;
        fileType = file.type || 'application/octet-stream';
        fileExt = getFileExtension(file.name);
        fileSize = file.size;
      }

      const { data, error: rpcErr } = await supabase.rpc('submit_change_request', {
        p_request_type: requestType,
        p_document_id: requestType === 'new' ? null : selectedDoc!.id,
        p_requested_by_name: requestedByName.trim(),
        p_change_description: changeDescription.trim(),
        p_reason: reason.trim(),
        p_proposed_name: requestType === 'remove' ? selectedDoc?.name : docName.trim(),
        p_proposed_doc_number: requestType === 'remove' ? selectedDoc?.doc_number : docNumber.trim(),
        p_proposed_level: requestType === 'new' ? level : selectedDoc?.level,
        p_proposed_category_id: requestType === 'new' ? categoryId : selectedDoc?.category_id,
        p_proposed_subcategory_id:
          requestType === 'new' ? subcategoryId || null : selectedDoc?.subcategory_id,
        p_proposed_version:
          requestType === 'new'
            ? Number(proposedVersion) || 1
            : requestType === 'edit' && selectedDoc
              ? selectedDoc.current_version + 1
              : null,
        p_proposed_effective_date: effectiveDate || null,
        p_proposed_revision_date: revisionDate || null,
        p_proposed_description: docDescription.trim() || null,
        p_proposed_file_path: filePath,
        p_proposed_file_name: fileName,
        p_proposed_file_type: fileType,
        p_proposed_file_extension: fileExt,
        p_proposed_file_size: fileSize,
      });

      if (rpcErr) throw rpcErr;
      const code = (data as { request_code: string }).request_code;
      setCreatedRequestCode(code);
      toast.success(`Request ${code} submitted for Admin approval.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit request');
    } finally {
      setSubmitting(false);
    }
  };

  if (createdRequestCode) {
    return (
      <Card className="max-w-xl mx-auto p-7 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <Badge variant="pending">Pending Admin Approval</Badge>
          <h2 className="text-xl font-bold text-[#3A3A3C] pt-1">
            Request {createdRequestCode} Submitted
          </h2>
          <p className="text-xs text-[#6B6B70]">
            The Administrator has been notified. You can track approval progress or review details anytime in My Requests.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          <Button onClick={() => navigate('/requests')}>View My Department Requests</Button>
          <Button
            variant="outline"
            onClick={() => {
              setCreatedRequestCode(null);
              setFile(null);
              setChangeDescription('');
              setReason('');
            }}
          >
            Submit Another Request
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-[#3A3A3C]">New Document Change Request</h1>
          <p className="text-xs text-[#6B6B70]">
            Department: <span className="font-semibold text-[#5D5394]">{user.department?.name}</span> · All live changes require Admin approval
          </p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link to="/requests">My Department Requests</Link>
        </Button>
      </div>

      {/* Request Type Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          {
            type: 'edit' as const,
            title: 'A. Edit Existing Document',
            desc: 'Download current file, revise offline, and upload new version',
            icon: FileEdit,
          },
          {
            type: 'new' as const,
            title: 'B. New Document',
            desc: 'Propose a new Level 2, 3, or 4 document with full metadata',
            icon: FilePlus2,
          },
          {
            type: 'remove' as const,
            title: 'C. Remove Document',
            desc: 'Request an obsolete document to be archived with reason',
            icon: FileX2,
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = requestType === item.type;
          return (
            <button
              key={item.type}
              type="button"
              onClick={() => {
                setRequestType(item.type);
                setError(null);
              }}
              className={`text-left rounded-xl border p-4 transition-all cursor-pointer ${
                active
                  ? 'border-[#5D5394] bg-[#EDEBF5]/60 shadow-xs'
                  : 'border-[#E6E4EE] bg-white hover:border-[#5D5394]/40'
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? 'text-[#5D5394]' : 'text-[#6B6B70]'}`} />
              <p className="mt-2 text-sm font-semibold text-[#3A3A3C]">{item.title}</p>
              <p className="mt-0.5 text-[11px] text-[#6B6B70]">{item.desc}</p>
            </button>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Request Details</CardTitle>
          <CardDescription>
            Fields marked required must be completed before submitting for review.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            {dupFileWarning && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{dupFileWarning}</span>
              </div>
            )}

            {/* Document picker for A and C */}
            {(requestType === 'edit' || requestType === 'remove') && (
              <div className="space-y-2">
                <Label>Target Document (Your Department · Levels 2–4)</Label>
                <Select value={selectedDocId} onValueChange={setSelectedDocId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a document..." />
                  </SelectTrigger>
                  <SelectContent>
                    {ownDeptDocs.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.doc_number} — {d.name} (v{d.current_version})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {selectedDoc && requestType === 'edit' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6E4EE] bg-[#F5F4F8] px-3 py-2 text-xs">
                    <span>
                      Current live file: <strong>{selectedDoc.file_name}</strong> (v
                      {selectedDoc.current_version})
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => triggerFileDownload(selectedDoc.file_path, selectedDoc.file_name)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Current File
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* Metadata for B (New) or editable metadata for A (Edit) */}
            {requestType === 'new' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <Label>Level (Levels 2–4)</Label>
                  <Select
                    value={String(level)}
                    onValueChange={(v) => {
                      setLevel(Number(v) as 2 | 3 | 4);
                      setCategoryId('');
                      setSubcategoryId('');
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="2">Level 2 – Document Procedure & SOP</SelectItem>
                      <SelectItem value="3">Level 3 – Work Instructions & Supporting</SelectItem>
                      <SelectItem value="4">Level 4 – Format and Records</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Category</Label>
                  <Select
                    value={categoryId}
                    onValueChange={(v) => {
                      setCategoryId(v);
                      setSubcategoryId('');
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeCatsForLevel.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {level === 4 && activeSubsForCat.length > 0 && (
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label>Subcategory</Label>
                    <Select value={subcategoryId} onValueChange={setSubcategoryId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select subcategory" />
                      </SelectTrigger>
                      <SelectContent>
                        {activeSubsForCat.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            )}

            {(requestType === 'new' || requestType === 'edit') && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="req-doc-name">Document Name</Label>
                    <Input
                      id="req-doc-name"
                      value={docName}
                      onChange={(e) => setDocName(e.target.value)}
                      placeholder="Document title"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="req-doc-num">Document Number</Label>
                    <Input
                      id="req-doc-num"
                      value={docNumber}
                      onChange={(e) => setDocNumber(e.target.value)}
                      placeholder="e.g. OG-MLD-SOP-005"
                      disabled={requestType === 'edit'}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="req-ver">Proposed Version</Label>
                    <Input
                      id="req-ver"
                      type="number"
                      min={1}
                      value={proposedVersion}
                      onChange={(e) => setProposedVersion(e.target.value)}
                      disabled={requestType === 'edit'}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="req-eff">Effective Date</Label>
                    <Input
                      id="req-eff"
                      type="date"
                      value={effectiveDate}
                      onChange={(e) => setEffectiveDate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="req-rev">Revision Date</Label>
                    <Input
                      id="req-rev"
                      type="date"
                      value={revisionDate}
                      onChange={(e) => setRevisionDate(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="req-file">
                    {requestType === 'edit' ? 'Revised File (All types accepted)' : 'New Document File (All types accepted)'}
                  </Label>
                  <Input
                    id="req-file"
                    type="file"
                    onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                    className="cursor-pointer"
                    required
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="req-change-desc">Short Description of Change</Label>
              <Textarea
                id="req-change-desc"
                value={changeDescription}
                onChange={(e) => setChangeDescription(e.target.value)}
                placeholder="Summarize what is being added, modified, or removed"
                rows={2}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="req-reason">Reason for Request</Label>
              <Textarea
                id="req-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain why this change or removal is required"
                rows={2}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="req-by-name">Requested By (Your Full Name — Required)</Label>
              <Input
                id="req-by-name"
                value={requestedByName}
                onChange={(e) => setRequestedByName(e.target.value)}
                placeholder="Type your name (e.g. Suresh Kumar)"
                required
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => navigate('/requests')}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                <Send className="h-4 w-4" />
                {submitting ? 'Submitting...' : 'Submit for Admin Approval'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
