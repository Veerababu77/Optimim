import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { useAccessibleDocuments, useHierarchyData } from '@/hooks/usePortalData';
import { supabase } from '@/lib/supabase';
import { DEFAULT_FILTERS, filterAndSortDocuments } from '@/lib/utils';
import type { DocumentFilterState, DocumentRecord } from '@/types/portal';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AdminDocumentFormDialog } from '@/components/documents/AdminDocumentFormDialog';
import { DocumentFiltersBar } from '@/components/documents/DocumentFiltersBar';
import { DocumentGridAndList } from '@/components/documents/DocumentGridAndList';

export function AdminManageDocumentsPage() {
  const { viewMode, setViewMode } = useAuth();
  const [searchParams] = useSearchParams();
  const { departments, categories, subcategories } = useHierarchyData();
  const { documents, loading, refresh } = useAccessibleDocuments({ includeArchived: true });

  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [levelFilter, setLevelFilter] = useState<'all' | '1' | '2' | '3' | '4'>('all');
  const [filters, setFilters] = useState<DocumentFilterState>({
    ...DEFAULT_FILTERS,
    departmentId: searchParams.get('dept') || 'all',
  });

  const [formOpen, setFormOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<DocumentRecord | null>(null);

  const availableVersions = useMemo(() => {
    const vers = new Set<number>(documents.map((d) => d.current_version));
    return Array.from(vers).sort((a, b) => b - a);
  }, [documents]);

  const filteredDocs = useMemo(() => {
    const base = documents.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (levelFilter !== 'all' && String(d.level) !== levelFilter) return false;
      return true;
    });
    return filterAndSortDocuments(base, filters);
  }, [documents, statusFilter, levelFilter, filters]);

  const handleReorder = async (doc: DocumentRecord, direction: 'up' | 'down') => {
    const idx = filteredDocs.findIndex((d) => d.id === doc.id);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= filteredDocs.length) return;
    const other = filteredDocs[swapIdx];

    const orderA = doc.sort_order || idx + 1;
    const orderB = other.sort_order || swapIdx + 1;

    await Promise.all([
      supabase.from('documents').update({ sort_order: orderB }).eq('id', doc.id),
      supabase.from('documents').update({ sort_order: orderA }).eq('id', other.id),
    ]);
    toast.success('Document display order updated.');
    refresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#3A3A3C]">Manage Documents</h1>
          <p className="text-xs text-[#6B6B70]">
            Upload documents anywhere (including Level 1), edit metadata, replace files with versioning, and archive or restore records.
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingDoc(null);
            setFormOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Upload Document
        </Button>
      </div>

      {/* Admin Scope Controls */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="w-40">
          <Select
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active Only</SelectItem>
              <SelectItem value="archived">Archived Only</SelectItem>
              <SelectItem value="all">Active & Archived</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="w-44">
          <Select
            value={levelFilter}
            onValueChange={(v) => setLevelFilter(v as typeof levelFilter)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Levels (1–4)</SelectItem>
              <SelectItem value="1">Level 1 – QM & IMF</SelectItem>
              <SelectItem value="2">Level 2 – Procedures & SOP</SelectItem>
              <SelectItem value="3">Level 3 – WI & Supporting</SelectItem>
              <SelectItem value="4">Level 4 – Format & Records</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <span className="text-xs text-[#6B6B70] ml-auto">
          Showing {filteredDocs.length} of {documents.length} total documents
        </span>
      </div>

      <DocumentFiltersBar
        filters={filters}
        onChange={setFilters}
        availableVersions={availableVersions}
        departments={departments}
        showDepartmentFilter={true}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
      />

      <DocumentGridAndList
        documents={filteredDocs}
        loading={loading}
        viewMode={viewMode}
        onAdminEdit={(doc) => {
          setEditingDoc(doc);
          setFormOpen(true);
        }}
        onRefresh={refresh}
      />

      {/* Quick Order Rearrange Strip */}
      {filteredDocs.length > 1 && (
        <div className="rounded-xl border border-[#E6E4EE] bg-white p-4 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B6B70]">
            Rearrange Display Order
          </h3>
          <div className="divide-y divide-[#F1F1F3] max-h-60 overflow-y-auto">
            {filteredDocs.map((doc, idx) => (
              <div key={doc.id} className="flex items-center justify-between py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-[#8E8E95] w-6">#{idx + 1}</span>
                  <span className="font-mono font-medium text-[#5D5394]">{doc.doc_number}</span>
                  <span className="truncate text-[#3A3A3C]">{doc.name}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    disabled={idx === 0}
                    onClick={() => handleReorder(doc, 'up')}
                    title="Move Up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    disabled={idx === filteredDocs.length - 1}
                    onClick={() => handleReorder(doc, 'down')}
                    title="Move Down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <AdminDocumentFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editingDoc={editingDoc}
        departments={departments}
        categories={categories}
        subcategories={subcategories}
        onSaved={refresh}
      />
    </div>
  );
}
