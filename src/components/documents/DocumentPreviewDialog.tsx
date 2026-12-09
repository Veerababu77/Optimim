import { useCallback, useEffect, useState } from 'react';
import { Download, History, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { getSignedFileUrl, triggerFileDownload } from '@/hooks/usePortalData';
import { supabase } from '@/lib/supabase';
import {
  formatDate,
  formatDateTime,
  formatFileSize,
  getFileCategory,
  isPreviewableFile,
} from '@/lib/utils';
import type { DocumentRecord, DocumentVersion } from '@/types/portal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { FileTypeIcon } from './FileTypeIcon';

interface DocumentPreviewDialogProps {
  document: DocumentRecord | null;
  initialTab?: 'preview' | 'history';
  onClose: () => void;
  onVersionRestored?: () => void;
}

export function DocumentPreviewDialog({
  document,
  initialTab = 'preview',
  onClose,
  onVersionRestored,
}: DocumentPreviewDialogProps) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [tab, setTab] = useState<'preview' | 'history'>(initialTab);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [versions, setVersions] = useState<DocumentVersion[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, document?.id]);

  const loadPreviewAndHistory = useCallback(async (doc: DocumentRecord) => {
    setLoadingUrl(true);
    setLoadingVersions(true);
    try {
      if (isPreviewableFile(doc.file_type, doc.file_name)) {
        const url = await getSignedFileUrl(doc.file_path);
        setSignedUrl(url);
      } else {
        setSignedUrl(null);
      }
    } catch {
      setSignedUrl(null);
    } finally {
      setLoadingUrl(false);
    }

    const { data } = await supabase
      .from('document_versions')
      .select('*')
      .eq('document_id', doc.id)
      .order('version_number', { ascending: false });

    setVersions((data as DocumentVersion[]) || []);
    setLoadingVersions(false);
  }, []);

  useEffect(() => {
    if (document) {
      loadPreviewAndHistory(document);
    } else {
      setSignedUrl(null);
      setVersions([]);
    }
  }, [document, loadPreviewAndHistory]);

  if (!document) return null;

  const fileCategory = getFileCategory(document.file_type, document.file_name);
  const canPreview = fileCategory === 'pdf' || fileCategory === 'image';

  const handleDownload = async (filePath: string, fileName: string) => {
    try {
      await triggerFileDownload(filePath, fileName);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const handleRestoreVersion = async (v: DocumentVersion) => {
    setRestoringId(v.id);
    try {
      const { error } = await supabase.rpc('admin_restore_version', {
        p_document_id: document.id,
        p_version_id: v.id,
        p_change_note: `Restored from v${v.version_number}`,
      });
      if (error) throw error;
      toast.success(`Restored v${v.version_number} as a new version.`);
      onVersionRestored?.();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to restore version');
    } finally {
      setRestoringId(null);
    }
  };

  const sourceLabel = (v: DocumentVersion) => {
    if (v.source_type === 'approved_request') {
      return v.request_code ? `Approved Request (${v.request_code})` : 'Approved Request';
    }
    if (v.source_type === 'admin_direct') return 'Admin Direct Edit';
    if (v.source_type === 'version_restore') return 'Restored Version';
    return 'Initial Upload';
  };

  return (
    <Dialog open={Boolean(document)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">v{document.current_version}</Badge>
            <Badge variant="outline">{document.doc_number}</Badge>
            <Badge variant="secondary">Level {document.level}</Badge>
            {document.department?.name && (
              <Badge variant="secondary">{document.department.name}</Badge>
            )}
            {document.status === 'archived' && <Badge variant="rejected">Archived</Badge>}
          </div>
          <DialogTitle className="mt-1">{document.name}</DialogTitle>
          <DialogDescription>
            {document.category?.name}
            {document.subcategory ? ` › ${document.subcategory.name}` : ''} · Uploaded{' '}
            {formatDate(document.uploaded_at)} by {document.uploaded_by} ·{' '}
            {formatFileSize(document.file_size)}
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(v) => setTab(v as 'preview' | 'history')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TabsList>
              <TabsTrigger value="preview">Document Preview</TabsTrigger>
              <TabsTrigger value="history" className="gap-1.5">
                <History className="h-3.5 w-3.5" />
                Version History ({versions.length})
              </TabsTrigger>
            </TabsList>

            <Button
              size="sm"
              onClick={() => handleDownload(document.file_path, document.file_name)}
            >
              <Download className="h-4 w-4" />
              Download Current (v{document.current_version})
            </Button>
          </div>

          <TabsContent value="preview" className="space-y-4">
            {document.description && (
              <div className="rounded-lg bg-[#F5F4F8] border border-[#E6E4EE] px-3.5 py-2.5 text-xs text-[#3A3A3C]">
                {document.description}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg border border-[#E6E4EE] bg-white p-3 text-xs">
              <div>
                <p className="text-[#8E8E95]">Effective Date</p>
                <p className="font-medium text-[#3A3A3C]">{formatDate(document.effective_date)}</p>
              </div>
              <div>
                <p className="text-[#8E8E95]">Revision Date</p>
                <p className="font-medium text-[#3A3A3C]">{formatDate(document.revision_date)}</p>
              </div>
              <div>
                <p className="text-[#8E8E95]">File Name</p>
                <p className="font-medium text-[#3A3A3C] truncate" title={document.file_name}>
                  {document.file_name}
                </p>
              </div>
              <div>
                <p className="text-[#8E8E95]">File Size</p>
                <p className="font-medium text-[#3A3A3C]">{formatFileSize(document.file_size)}</p>
              </div>
            </div>

            {loadingUrl ? (
              <Skeleton className="h-96 w-full" />
            ) : canPreview && signedUrl ? (
              fileCategory === 'pdf' ? (
                <iframe
                  src={signedUrl}
                  title={document.name}
                  className="h-[480px] w-full rounded-xl border border-[#E6E4EE] bg-[#F5F4F8]"
                />
              ) : (
                <div className="flex items-center justify-center rounded-xl border border-[#E6E4EE] bg-[#F5F4F8] p-4 max-h-[480px] overflow-auto">
                  <img
                    src={signedUrl}
                    alt={document.name}
                    className="max-h-[440px] w-auto object-contain rounded-lg"
                  />
                </div>
              )
            ) : (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#DCD6EC] bg-[#F5F4F8] py-14 px-4 text-center">
                <FileTypeIcon
                  fileType={document.file_type}
                  fileName={document.file_name}
                  size="lg"
                />
                <p className="mt-3 text-sm font-semibold text-[#3A3A3C]">{document.file_name}</p>
                <p className="mt-1 text-xs text-[#6B6B70]">
                  In-app preview is available for PDF and image files. Download this file to view it locally.
                </p>
                <Button
                  className="mt-4"
                  onClick={() => handleDownload(document.file_path, document.file_name)}
                >
                  <Download className="h-4 w-4" />
                  Download File
                </Button>
              </div>
            )}
          </TabsContent>

          <TabsContent value="history">
            {loadingVersions ? (
              <div className="space-y-2">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : versions.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#6B6B70]">No version history found.</p>
            ) : (
              <div className="divide-y divide-[#F1F1F3] rounded-xl border border-[#E6E4EE]">
                {versions.map((v) => {
                  const isCurrent = v.version_number === document.current_version;
                  return (
                    <div
                      key={v.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={isCurrent ? 'default' : 'secondary'}>
                            v{v.version_number}
                          </Badge>
                          {isCurrent && (
                            <span className="text-[11px] font-semibold text-[#5D5394]">Current</span>
                          )}
                          <Badge variant="outline" className="text-[11px]">
                            {sourceLabel(v)}
                          </Badge>
                        </div>
                        <p className="text-sm font-medium text-[#3A3A3C] truncate">{v.file_name}</p>
                        <p className="text-xs text-[#55555A]">{v.change_description}</p>
                        <p className="text-[11px] text-[#8E8E95]">
                          Changed by {v.changed_by} · {formatDateTime(v.changed_at)} ·{' '}
                          {formatFileSize(v.file_size)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDownload(v.file_path, v.file_name)}
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </Button>
                        {isAdmin && !isCurrent && (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={restoringId === v.id}
                            onClick={() => handleRestoreVersion(v)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            {restoringId === v.id ? 'Restoring...' : 'Restore'}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
