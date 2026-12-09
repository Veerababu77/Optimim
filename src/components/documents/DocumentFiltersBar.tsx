import { LayoutGrid, List, RotateCcw, Search } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { DEFAULT_FILTERS } from '@/lib/utils';
import type { Department, DocumentFilterState, ViewMode } from '@/types/portal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface DocumentFiltersBarProps {
  filters: DocumentFilterState;
  onChange: (next: DocumentFilterState) => void;
  availableVersions: number[];
  departments?: Department[];
  showDepartmentFilter?: boolean;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
}

export function DocumentFiltersBar({
  filters,
  onChange,
  availableVersions,
  departments = [],
  showDepartmentFilter = false,
  viewMode,
  onViewModeChange,
}: DocumentFiltersBarProps) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const hasActiveFilters =
    filters.search !== '' ||
    filters.fileType !== 'all' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== '' ||
    filters.version !== 'all' ||
    filters.sort !== 'newest' ||
    filters.departmentId !== 'all';

  return (
    <div className="rounded-xl border border-[#E6E4EE] bg-white p-3.5 shadow-[0_1px_3px_rgba(93,83,148,0.05)] space-y-3">
      <div className="flex flex-col lg:flex-row gap-2.5 lg:items-center">
        {/* Search */}
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8E8E95]" />
          <Input
            value={filters.search}
            onChange={(e) => onChange({ ...filters, search: e.target.value })}
            placeholder="Search by document name, number, or description..."
            className="pl-9"
          />
        </div>

        {/* File Type */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 items-center">
          <div className="sm:w-36">
            <Select
              value={filters.fileType}
              onValueChange={(v) =>
                onChange({ ...filters, fileType: v as DocumentFilterState['fileType'] })
              }
            >
              <SelectTrigger aria-label="Filter by file type">
                <SelectValue placeholder="File Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All File Types</SelectItem>
                <SelectItem value="pdf">PDF</SelectItem>
                <SelectItem value="word">Word</SelectItem>
                <SelectItem value="excel">Excel / CSV</SelectItem>
                <SelectItem value="image">Image</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Version */}
          <div className="sm:w-32">
            <Select
              value={filters.version}
              onValueChange={(v) => onChange({ ...filters, version: v })}
            >
              <SelectTrigger aria-label="Filter by version">
                <SelectValue placeholder="Version" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Versions</SelectItem>
                {availableVersions.map((ver) => (
                  <SelectItem key={ver} value={`v${ver}`}>
                    v{ver}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Department (Admin only on Levels 2-4 or global) */}
          {isAdmin && showDepartmentFilter && departments.length > 0 && (
            <div className="col-span-2 sm:w-48">
              <Select
                value={filters.departmentId}
                onValueChange={(v) => onChange({ ...filters, departmentId: v })}
              >
                <SelectTrigger aria-label="Filter by department">
                  <SelectValue placeholder="Department" />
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
          )}

          {/* Sort */}
          <div className="sm:w-36">
            <Select
              value={filters.sort}
              onValueChange={(v) =>
                onChange({ ...filters, sort: v as DocumentFilterState['sort'] })
              }
            >
              <SelectTrigger aria-label="Sort documents">
                <SelectValue placeholder="Sort" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Newest First</SelectItem>
                <SelectItem value="oldest">Oldest First</SelectItem>
                <SelectItem value="name">Name (A–Z)</SelectItem>
                <SelectItem value="order">Display Order</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Grid/List Toggle */}
          <div className="inline-flex items-center rounded-lg border border-[#DCD9E6] bg-[#F5F4F8] p-0.5 ml-auto">
            <button
              type="button"
              onClick={() => onViewModeChange('grid')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[#5D5394] text-white'
                  : 'text-[#6B6B70] hover:text-[#3A3A3C]'
              }`}
              title="Grid View"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Grid</span>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('list')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[#5D5394] text-white'
                  : 'text-[#6B6B70] hover:text-[#3A3A3C]'
              }`}
              title="List View"
            >
              <List className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">List</span>
            </button>
          </div>
        </div>
      </div>

      {/* Uploaded Date Range + Clear */}
      <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-[#F1F1F3]">
        <span className="text-xs font-medium text-[#6B6B70]">Uploaded Date:</span>
        <div className="flex items-center gap-1.5">
          <Input
            type="date"
            value={filters.dateFrom}
            onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })}
            className="h-8 w-36 text-xs"
            aria-label="Uploaded from date"
          />
          <span className="text-xs text-[#8E8E95]">to</span>
          <Input
            type="date"
            value={filters.dateTo}
            onChange={(e) => onChange({ ...filters, dateTo: e.target.value })}
            className="h-8 w-36 text-xs"
            aria-label="Uploaded to date"
          />
        </div>

        {hasActiveFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange(DEFAULT_FILTERS)}
            className="h-8 text-xs text-[#5D5394] ml-auto"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear Filters
          </Button>
        )}
      </div>
    </div>
  );
}
