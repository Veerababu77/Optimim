import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Building2, ChevronRight, Folder, Home } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useAccessibleDocuments, useHierarchyData } from '@/hooks/usePortalData';
import { DEFAULT_FILTERS, filterAndSortDocuments, LEVEL_INFO } from '@/lib/utils';
import type { DocumentFilterState, DocumentRecord } from '@/types/portal';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { AdminDocumentFormDialog } from '@/components/documents/AdminDocumentFormDialog';
import { DocumentFiltersBar } from '@/components/documents/DocumentFiltersBar';
import { DocumentGridAndList } from '@/components/documents/DocumentGridAndList';

export function BrowseLevelPage() {
  const { level: levelParam } = useParams<{ level: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, viewMode, setViewMode } = useAuth();

  const levelNum = (Number(levelParam) || 1) as 1 | 2 | 3 | 4;
  const isAdmin = user?.role === 'admin';
  const categoryId = searchParams.get('category') || '';
  const subcategoryId = searchParams.get('subcategory') || '';
  const departmentParam = searchParams.get('dept') || '';

  const { departments, categories, subcategories, loading: hierLoading } = useHierarchyData();
  const { documents, loading: docsLoading, refresh: refreshDocs } = useAccessibleDocuments();

  const [filters, setFilters] = useState<DocumentFilterState>(DEFAULT_FILTERS);
  const [editingDoc, setEditingDoc] = useState<DocumentRecord | null>(null);

  // Reset filters when changing level
  useEffect(() => {
    setFilters(DEFAULT_FILTERS);
  }, [levelNum]);

  const activeCategories = useMemo(
    () => categories.filter((c) => c.level === levelNum && c.is_active),
    [categories, levelNum],
  );

  const selectedCategory = activeCategories.find((c) => c.id === categoryId) || null;

  const activeSubcategories = useMemo(() => {
    if (!selectedCategory) return [];
    return subcategories.filter((s) => s.category_id === selectedCategory.id && s.is_active);
  }, [subcategories, selectedCategory]);

  const selectedSubcategory = activeSubcategories.find((s) => s.id === subcategoryId) || null;
  const requiresSubcategory = Boolean(selectedCategory && activeSubcategories.length > 0);

  // Employee/HOD: department applied automatically and step skipped
  const effectiveDepartmentId =
    levelNum === 1
      ? ''
      : isAdmin
        ? departmentParam
        : user?.department_id || '';

  const selectedDepartment =
    departments.find((d) => d.id === effectiveDepartmentId) || null;

  const levelDocs = useMemo(
    () => documents.filter((d) => d.level === levelNum),
    [documents, levelNum],
  );

  const availableVersions = useMemo(() => {
    const vers = new Set<number>(levelDocs.map((d) => d.current_version));
    return Array.from(vers).sort((a, b) => b - a);
  }, [levelDocs]);

  const hasActiveFilter =
    filters.search !== '' ||
    filters.fileType !== 'all' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== '' ||
    filters.version !== 'all' ||
    filters.departmentId !== 'all';

  // Determine current step in navigation path:
  // Level -> Category (-> Subcategory if applicable, e.g. Level 4) -> Department (Admin only for L2-4) -> Documents
  const step: 'category' | 'subcategory' | 'department' | 'documents' = useMemo(() => {
    if (!selectedCategory) return 'category';
    if (requiresSubcategory && !selectedSubcategory) return 'subcategory';
    if (levelNum !== 1 && isAdmin && !effectiveDepartmentId) return 'department';
    return 'documents';
  }, [
    selectedCategory,
    requiresSubcategory,
    selectedSubcategory,
    levelNum,
    isAdmin,
    effectiveDepartmentId,
  ]);

  const scopedDocs = useMemo(() => {
    let list = levelDocs;
    if (selectedCategory) {
      list = list.filter((d) => d.category_id === selectedCategory.id);
    }
    if (selectedSubcategory) {
      list = list.filter((d) => d.subcategory_id === selectedSubcategory.id);
    }
    if (levelNum !== 1 && effectiveDepartmentId) {
      list = list.filter((d) => d.department_id === effectiveDepartmentId);
    }
    return filterAndSortDocuments(list, filters);
  }, [
    levelDocs,
    selectedCategory,
    selectedSubcategory,
    levelNum,
    effectiveDepartmentId,
    filters,
  ]);

  const updateParams = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(updates)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setSearchParams(next);
  };

  const levelMeta = LEVEL_INFO[levelNum] || LEVEL_INFO[1];

  return (
    <div className="space-y-5">
      {/* Breadcrumb & Header */}
      <div className="space-y-2">
        <nav className="flex flex-wrap items-center gap-1.5 text-xs text-[#6B6B70]">
          <Link to="/" className="inline-flex items-center gap-1 hover:text-[#5D5394]">
            <Home className="h-3.5 w-3.5" />
            Dashboard
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className={`hover:text-[#5D5394] cursor-pointer ${!selectedCategory ? 'font-semibold text-[#5D5394]' : ''}`}
          >
            Level {levelNum} – {levelMeta.title}
          </button>

          {selectedCategory && (
            <>
              <ChevronRight className="h-3.5 w-3.5" />
              <button
                type="button"
                onClick={() => updateParams({ subcategory: null, dept: null })}
                className={`hover:text-[#5D5394] cursor-pointer ${step === 'subcategory' || (step === 'documents' && !selectedSubcategory && !selectedDepartment) ? 'font-semibold text-[#5D5394]' : ''}`}
              >
                {selectedCategory.name}
              </button>
            </>
          )}

          {selectedSubcategory && (
            <>
              <ChevronRight className="h-3.5 w-3.5" />
              <button
                type="button"
                onClick={() => updateParams({ dept: null })}
                className={`hover:text-[#5D5394] cursor-pointer ${step === 'department' || (step === 'documents' && !selectedDepartment) ? 'font-semibold text-[#5D5394]' : ''}`}
              >
                {selectedSubcategory.name}
              </button>
            </>
          )}

          {levelNum !== 1 && selectedDepartment && (
            <>
              <ChevronRight className="h-3.5 w-3.5" />
              <span className="font-semibold text-[#5D5394]">{selectedDepartment.name}</span>
            </>
          )}
        </nav>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-[#3A3A3C]">
              Level {levelNum} – {levelMeta.title}
            </h1>
            <p className="text-xs text-[#6B6B70]">{levelMeta.subtitle}</p>
          </div>
          {levelNum !== 1 && !isAdmin && user?.department?.name && (
            <Badge variant="default">Department: {user.department.name}</Badge>
          )}
        </div>
      </div>

      {/* Search & Filters on EVERY screen */}
      <DocumentFiltersBar
        filters={filters}
        onChange={setFilters}
        availableVersions={availableVersions}
        departments={departments}
        showDepartmentFilter={levelNum !== 1}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
      />

      {/* If user typed a search or selected a filter while on a folder step, show matching docs immediately */}
      {step !== 'documents' && hasActiveFilter && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#3A3A3C]">
              Matching Documents in Level {levelNum} ({scopedDocs.length})
            </h2>
          </div>
          <DocumentGridAndList
            documents={scopedDocs}
            loading={docsLoading}
            viewMode={viewMode}
            onAdminEdit={(doc) => setEditingDoc(doc)}
            onRefresh={refreshDocs}
          />
        </div>
      )}

      {/* Step 1: Category Folder Tiles */}
      {step === 'category' && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-[#3A3A3C]">Select a Category</h2>
          {hierLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-28 rounded-xl" />
              ))}
            </div>
          ) : activeCategories.length === 0 ? (
            <Card className="p-8 text-center text-xs text-[#6B6B70]">
              No active categories configured for Level {levelNum}.
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeCategories.map((cat) => {
                const count = levelDocs.filter((d) => d.category_id === cat.id).length;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => updateParams({ category: cat.id, subcategory: null, dept: null })}
                    className="group text-left rounded-xl border border-[#E6E4EE] bg-white p-5 shadow-[0_1px_3px_rgba(93,83,148,0.05)] transition-all hover:border-[#5D5394] hover:bg-[#FAF9FC] cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EDEBF5] text-[#5D5394] group-hover:bg-[#5D5394] group-hover:text-white transition-colors">
                        <Folder className="h-5 w-5" />
                      </div>
                      <Badge variant="secondary">{count} docs</Badge>
                    </div>
                    <h3 className="mt-3.5 text-base font-semibold text-[#3A3A3C] group-hover:text-[#5D5394]">
                      {cat.name}
                    </h3>
                    {cat.description && (
                      <p className="mt-1 text-xs text-[#6B6B70] line-clamp-2">{cat.description}</p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Step 2: Subcategory Folder Tiles (Level 4: Format and Records -> 11 Subcategories) */}
      {step === 'subcategory' && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-[#3A3A3C]">
            {selectedCategory?.name} — Select Subcategory
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {activeSubcategories.map((sub) => {
              const count = levelDocs.filter(
                (d) => d.category_id === selectedCategory?.id && d.subcategory_id === sub.id,
              ).length;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => updateParams({ subcategory: sub.id, dept: null })}
                  className="group text-left rounded-xl border border-[#E6E4EE] bg-white p-4 shadow-[0_1px_2px_rgba(93,83,148,0.04)] transition-all hover:border-[#5D5394] hover:bg-[#FAF9FC] cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#EDEBF5] text-[#5D5394] group-hover:bg-[#5D5394] group-hover:text-white transition-colors">
                      <Folder className="h-4.5 w-4.5" />
                    </div>
                    <Badge variant="secondary">{count}</Badge>
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-[#3A3A3C] group-hover:text-[#5D5394]">
                    {sub.name}
                  </h3>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Step 3: Department Tile Selector (Admin only for Levels 2, 3, 4) */}
      {step === 'department' && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-[#3A3A3C]">Select Department</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {departments.map((dept) => {
              const count = levelDocs.filter(
                (d) =>
                  d.category_id === selectedCategory?.id &&
                  (!selectedSubcategory || d.subcategory_id === selectedSubcategory.id) &&
                  d.department_id === dept.id,
              ).length;
              return (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => updateParams({ dept: dept.id })}
                  className="group text-left rounded-xl border border-[#E6E4EE] bg-white p-4 shadow-[0_1px_2px_rgba(93,83,148,0.04)] transition-all hover:border-[#5D5394] hover:bg-[#FAF9FC] cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EDEBF5] text-[#5D5394] group-hover:bg-[#5D5394] group-hover:text-white transition-colors">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <Badge variant="secondary">{count} docs</Badge>
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-[#3A3A3C] group-hover:text-[#5D5394]">
                    {dept.name}
                  </h3>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Step 4: Documents Grid / List */}
      {step === 'documents' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#6B6B70]">
              Showing {scopedDocs.length} document{scopedDocs.length === 1 ? '' : 's'}
            </p>
          </div>
          <DocumentGridAndList
            documents={scopedDocs}
            loading={docsLoading}
            viewMode={viewMode}
            emptyTitle="No documents in this folder"
            emptyDescription={
              user?.role === 'hod'
                ? 'You can submit a New Document request to add controlled documents here.'
                : user?.role === 'admin'
                  ? 'Use Manage Documents to upload documents directly into this category.'
                  : 'No active documents have been published in this category yet.'
            }
            onAdminEdit={(doc) => setEditingDoc(doc)}
            onRefresh={refreshDocs}
          />
        </div>
      )}

      {isAdmin && (
        <AdminDocumentFormDialog
          open={Boolean(editingDoc)}
          onOpenChange={(open) => !open && setEditingDoc(null)}
          editingDoc={editingDoc}
          departments={departments}
          categories={categories}
          subcategories={subcategories}
          onSaved={() => {
            refreshDocs();
            navigate(0);
          }}
        />
      )}
    </div>
  );
}
