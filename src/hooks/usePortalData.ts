import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type {
  Department,
  DocumentCategory,
  DocumentRecord,
  DocumentSubcategory,
} from '@/types/portal';

export function useHierarchyData() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [categories, setCategories] = useState<DocumentCategory[]>([]);
  const [subcategories, setSubcategories] = useState<DocumentSubcategory[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    const [deptRes, catRes, subRes] = await Promise.all([
      supabase.from('departments').select('*').order('sort_order', { ascending: true }),
      supabase.from('document_categories').select('*').order('sort_order', { ascending: true }),
      supabase.from('document_subcategories').select('*').order('sort_order', { ascending: true }),
    ]);
    if (deptRes.data) setDepartments(deptRes.data as Department[]);
    if (catRes.data) setCategories(catRes.data as DocumentCategory[]);
    if (subRes.data) setSubcategories(subRes.data as DocumentSubcategory[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { departments, categories, subcategories, loading, refresh };
}

export function useAccessibleDocuments(options?: { includeArchived?: boolean }) {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    let query = supabase
      .from('documents')
      .select(
        '*, category:document_categories(*), subcategory:document_subcategories(*), department:departments(*)',
      )
      .order('sort_order', { ascending: true })
      .order('uploaded_at', { ascending: false });

    if (!options?.includeArchived) {
      query = query.eq('status', 'active');
    }

    const { data } = await query;
    if (data) setDocuments(data as DocumentRecord[]);
    setLoading(false);
  }, [options?.includeArchived]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { documents, loading, refresh };
}

export async function getSignedFileUrl(filePath: string, downloadFileName?: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from('documents')
    .createSignedUrl(filePath, 60 * 15, downloadFileName ? { download: downloadFileName } : undefined);
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Unable to generate file access URL');
  }
  return data.signedUrl;
}

export async function triggerFileDownload(filePath: string, fileName: string) {
  const url = await getSignedFileUrl(filePath, fileName);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.target = '_blank';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}
