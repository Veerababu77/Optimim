import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  Download,
  Edit3,
  Eye,
  FileX2,
  FolderOpen,
  History,
  MoreVertical,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { triggerFileDownload } from '@/hooks/usePortalData';
import { supabase } from '@/lib/supabase';
import { formatDate } from '@/lib/utils';
import type { DocumentRecord, ViewMode } from '@/types/portal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { DocumentPreviewDialog } from './DocumentPreviewDialog';
import { FileTypeIcon } from './FileTypeIcon';

interface DocumentGridAndListProps {
  documents: DocumentRecord[];
  loading: boolean;
  viewMode: ViewMode;
  emptyTitle?: string;
  emptyDescription?: string;
  onAdminEdit?: (doc: DocumentRecord) => void;
  onRefresh?: () => void;
}

export function DocumentGridAndList({
  documents,
  loading,
  viewMode,
  emptyTitle = 'No documents found',
  emptyDescription = 'Try adjusting your search or filter criteria.',
  onAdminEdit,
  onRefresh,
}: DocumentGridAndListProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [previewDoc, setPreviewDoc] = useState<DocumentRecord | null>(null);
  const [previewTab, setPreviewTab] = useState<'preview' | 'history'>('preview');

  const isAdmin = user?.role === 'admin';
  const isHod = user?.role === 'hod';

  const openPreview = (doc: DocumentRecord, tab: 'preview' | 'history' = 'preview') => {
    setPreviewTab(tab);
    setPreviewDoc(doc);
  };

  const handleDownload = async (doc: DocumentRecord) => {
    try {
      await triggerFileDownload(doc.file_path, doc.file_name);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const handleToggleArchive = async (doc: DocumentRecord) => {
    const nextStatus = doc.status === 'active' ? 'archived' : 'active';
    const { error } = await supabase.rpc('admin_set_document_status', {
      p_document_id: doc.id,
      p_status: nextStatus,
      p_reason: nextStatus === 'archived' ? 'Archived by Admin' : 'Restored by Admin',
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(nextStatus === 'archived' ? 'Document moved to Archive.' : 'Document restored.');
    onRefresh?.();
  };

  const renderMenu = (doc: DocumentRecord) => {
    // Employees have NO edit/delete/upload/request menu at all
    if (!isAdmin && !isHod) return null;
    // HODs cannot act on Level 1 documents
    const hodAllowed = isHod && doc.level !== 1 && doc.department_id === user?.department_id;
    if (!isAdmin && !hodAllowed) return null;

    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-[#6B6B70] hover:text-[#5D5394]"
            aria-label="Document actions"
          >
            <MoreVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => openPreview(doc, 'history')}>
            <History className="h-4 w-4" />
            Version History
          </DropdownMenuItem>

          {hodAllowed && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => navigate(`/requests/new?type=edit&docId=${doc.id}`)}
              >
                <Edit3 className="h-4 w-4" />
                Request Edit
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => navigate(`/requests/new?type=remove&docId=${doc.id}`)}
                className="text-red-600 hover:bg-red-50 hover:text-red-700"
              >
                <FileX2 className="h-4 w-4" />
                Request Removal
              </DropdownMenuItem>
            </>
          )}

          {isAdmin && (
            <>
              <DropdownMenuSeparator />
              {onAdminEdit && (
                <DropdownMenuItem onClick={() => onAdminEdit(doc)}>
                  <Edit3 className="h-4 w-4" />
                  Edit / Replace File
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => handleToggleArchive(doc)}>
                {doc.status === 'active' ? (
                  <>
                    <Archive className="h-4 w-4" />
                    Move to Archive
                  </>
                ) : (
                  <>
                    <ArchiveRestore className="h-4 w-4" />
                    Restore Document
                  </>
                )}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  if (loading) {
    return viewMode === 'grid' ? (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-44 w-full rounded-xl" />
        ))}
      </div>
    ) : (
      <div className="space-y-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full rounded-lg" />
        ))}
      </div>
    );
  }

  if (documents.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#D8D4EA] bg-white py-14 px-4 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#EDEBF5] text-[#5D5394]">
          <FolderOpen className="h-6 w-6" />
        </div>
        <h3 className="mt-3 text-sm font-semibold text-[#3A3A3C]">{emptyTitle}</h3>
        <p className="mt-1 text-xs text-[#6B6B70] max-w-sm">{emptyDescription}</p>
      </div>
    );
  }

  return (
    <>
      {viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {documents.map((doc) => (
            <div
              key={doc.id}
              className="group flex flex-col justify-between rounded-xl border border-[#E6E4EE] bg-white p-3.5 shadow-[0_1px_2px_rgba(93,83,148,0.04)] transition-all hover:border-[#5D5394]/45 hover:bg-[#FAF9FC] hover:shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <FileTypeIcon fileType={doc.file_type} fileName={doc.file_name} size="md" />
                  <div className="flex items-center gap-1">
                    <Badge variant="default" className="text-[11px] px-2 py-0.5">
                      v{doc.current_version}
                    </Badge>
                    {doc.status === 'archived' && (
                      <Badge variant="rejected" className="text-[10px] px-1.5 py-0.5">
                        Archived
                      </Badge>
                    )}
                    {renderMenu(doc)}
                  </div>
                </div>

                <h4
                  onClick={() => openPreview(doc, 'preview')}
                  className="mt-3 text-sm font-semibold text-[#3A3A3C] line-clamp-2 min-h-[2.5rem] cursor-pointer group-hover:text-[#5D5394]"
                  title={doc.name}
                >
                  {doc.name}
                </h4>

                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#6B6B70]">
                  <span className="font-mono font-medium text-[#3A3A3C] truncate">
                    {doc.doc_number}
                  </span>
                  <span className="shrink-0">{formatDate(doc.uploaded_at)}</span>
                </div>
              </div>

              <div className="mt-3 pt-2.5 border-t border-[#F1F1F3] flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  className="flex-1 h-7 text-xs"
                  onClick={() => openPreview(doc, 'preview')}
                >
                  <Eye className="h-3.5 w-3.5" />
                  Preview
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 h-7 text-xs"
                  onClick={() => handleDownload(doc)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E6E4EE] bg-white shadow-[0_1px_3px_rgba(93,83,148,0.05)]">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-[#E6E4EE] bg-[#F5F4F8] text-[#3A3A3C]">
              <tr>
                <th className="px-4 py-3 font-semibold">Document Name</th>
                <th className="px-3 py-3 font-semibold">Number</th>
                <th className="px-3 py-3 font-semibold">Level</th>
                <th className="px-3 py-3 font-semibold">Category</th>
                <th className="px-3 py-3 font-semibold">Department</th>
                <th className="px-3 py-3 font-semibold">Version</th>
                <th className="px-3 py-3 font-semibold">Uploaded Date</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F1F3]">
              {documents.map((doc) => (
                <tr key={doc.id} className="hover:bg-[#FAF9FC] transition-colors">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <FileTypeIcon fileType={doc.file_type} fileName={doc.file_name} size="sm" />
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => openPreview(doc, 'preview')}
                          className="font-semibold text-[#3A3A3C] hover:text-[#5D5394] text-left line-clamp-1 cursor-pointer"
                        >
                          {doc.name}
                        </button>
                        {doc.status === 'archived' && (
                          <Badge variant="rejected" className="mt-0.5 text-[10px]">
                            Archived
                          </Badge>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[#3A3A3C] whitespace-nowrap">
                    {doc.doc_number}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">Level {doc.level}</td>
                  <td className="px-3 py-2.5">
                    <span>{doc.category?.name || '—'}</span>
                    {doc.subcategory && (
                      <span className="text-[#6B6B70]"> › {doc.subcategory.name}</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {doc.department?.name || 'All Departments'}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <Badge variant="default">v{doc.current_version}</Badge>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-[#6B6B70]">
                    {formatDate(doc.uploaded_at)}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => openPreview(doc, 'preview')}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Preview
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => handleDownload(doc)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </Button>
                      {renderMenu(doc)}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DocumentPreviewDialog
        document={previewDoc}
        initialTab={previewTab}
        onClose={() => setPreviewDoc(null)}
        onVersionRestored={onRefresh}
      />
    </>
  );
}
