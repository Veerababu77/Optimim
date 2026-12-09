import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { DocumentFilterState, DocumentRecord, FileCategory } from '@/types/portal';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value < 10 && idx > 0 ? value.toFixed(1) : Math.round(value)} ${units[idx]}`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getFileExtension(fileName: string): string {
  const parts = fileName.split('.');
  return parts.length > 1 ? parts.pop()!.toLowerCase() : '';
}

export function getFileCategory(fileType: string | null | undefined, fileName: string): FileCategory {
  const ext = getFileExtension(fileName);
  const mime = (fileType || '').toLowerCase();

  if (ext === 'pdf' || mime.includes('pdf')) return 'pdf';
  if (['doc', 'docx', 'rtf', 'odt'].includes(ext) || mime.includes('word') || mime.includes('document')) {
    return 'word';
  }
  if (
    ['xls', 'xlsx', 'csv', 'ods'].includes(ext) ||
    mime.includes('excel') ||
    mime.includes('spreadsheet') ||
    mime.includes('csv')
  ) {
    return 'excel';
  }
  if (
    ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'tiff'].includes(ext) ||
    mime.startsWith('image/')
  ) {
    return 'image';
  }
  return 'other';
}

export function isPreviewableFile(fileType: string | null | undefined, fileName: string): boolean {
  const cat = getFileCategory(fileType, fileName);
  return cat === 'pdf' || cat === 'image';
}

export const LEVEL_INFO: Record<1 | 2 | 3 | 4, { title: string; subtitle: string; short: string }> = {
  1: {
    title: 'QM and IMF',
    subtitle: 'Company policies, quality manual, quality objectives & scope',
    short: 'QM & IMF',
  },
  2: {
    title: 'Document Procedure and SOP',
    subtitle: 'Departmental documented procedures & standard operating procedures',
    short: 'Procedures & SOP',
  },
  3: {
    title: 'Work Instructions and Supporting Documents',
    subtitle: 'Work instructions, PFDs, control plans, spec sheets & IQPs',
    short: 'WI & Supporting',
  },
  4: {
    title: 'Format and Records',
    subtitle: 'Controlled formats, checklists, logs & department records',
    short: 'Formats & Records',
  },
};

export const DEFAULT_FILTERS: DocumentFilterState = {
  search: '',
  fileType: 'all',
  dateFrom: '',
  dateTo: '',
  version: 'all',
  sort: 'newest',
  departmentId: 'all',
};

export function filterAndSortDocuments(
  docs: DocumentRecord[],
  filters: DocumentFilterState,
): DocumentRecord[] {
  const q = filters.search.trim().toLowerCase();

  const filtered = docs.filter((doc) => {
    if (q) {
      const hay = `${doc.name} ${doc.doc_number} ${doc.description || ''} ${doc.file_name}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    if (filters.fileType !== 'all') {
      if (getFileCategory(doc.file_type, doc.file_name) !== filters.fileType) return false;
    }

    if (filters.departmentId && filters.departmentId !== 'all') {
      if (doc.department_id !== filters.departmentId) return false;
    }

    if (filters.version && filters.version !== 'all') {
      if (`v${doc.current_version}` !== filters.version && String(doc.current_version) !== filters.version) {
        return false;
      }
    }

    if (filters.dateFrom) {
      const uploadedDay = doc.uploaded_at.slice(0, 10);
      if (uploadedDay < filters.dateFrom) return false;
    }
    if (filters.dateTo) {
      const uploadedDay = doc.uploaded_at.slice(0, 10);
      if (uploadedDay > filters.dateTo) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (filters.sort === 'order') {
      if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
      return new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime();
    }
    if (filters.sort === 'name') {
      return a.name.localeCompare(b.name);
    }
    if (filters.sort === 'oldest') {
      return new Date(a.uploaded_at).getTime() - new Date(b.uploaded_at).getTime();
    }
    return new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime();
  });
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
