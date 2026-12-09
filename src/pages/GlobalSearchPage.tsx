import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useAccessibleDocuments, useHierarchyData } from '@/hooks/usePortalData';
import { DEFAULT_FILTERS, filterAndSortDocuments } from '@/lib/utils';
import type { DocumentFilterState, DocumentRecord } from '@/types/portal';
import { AdminDocumentFormDialog } from '@/components/documents/AdminDocumentFormDialog';
import { DocumentFiltersBar } from '@/components/documents/DocumentFiltersBar';
import { DocumentGridAndList } from '@/components/documents/DocumentGridAndList';

export function GlobalSearchPage() {
  const [searchParams] = useSearchParams();
  const { user, viewMode, setViewMode } = useAuth();
  const { departments, categories, subcategories } = useHierarchyData();
  const { documents, loading, refresh } = useAccessibleDocuments();

  const [filters, setFilters] = useState<DocumentFilterState>({
    ...DEFAULT_FILTERS,
    search: searchParams.get('q') || '',
  });
  const [editingDoc, setEditingDoc] = useState<DocumentRecord | null>(null);

  useEffect(() => {
    const q = searchParams.get('q');
    if (q !== null) {
      setFilters((prev) => ({ ...prev, search: q }));
    }
  }, [searchParams]);

  const availableVersions = useMemo(() => {
    const vers = new Set<number>(documents.map((d) => d.current_version));
    return Array.from(vers).sort((a, b) => b - a);
  }, [documents]);

  const filteredDocs = useMemo(
    () => filterAndSortDocuments(documents, filters),
    [documents, filters],
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#3A3A3C]">All Accessible Documents</h1>
        <p className="text-xs text-[#6B6B70]">
          Searching across all documents you are authorized to view ({filteredDocs.length} matching)
        </p>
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
        onAdminEdit={user?.role === 'admin' ? (doc) => setEditingDoc(doc) : undefined}
        onRefresh={refresh}
      />

      {user?.role === 'admin' && (
        <AdminDocumentFormDialog
          open={Boolean(editingDoc)}
          onOpenChange={(open) => !open && setEditingDoc(null)}
          editingDoc={editingDoc}
          departments={departments}
          categories={categories}
          subcategories={subcategories}
          onSaved={refresh}
        />
      )}
    </div>
  );
}
