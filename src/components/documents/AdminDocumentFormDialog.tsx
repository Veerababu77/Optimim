import { useEffect, useState } from 'react';
import { AlertTriangle, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { sanitizeFileName } from '@/hooks/usePortalData';
import { supabase } from '@/lib/supabase';
import { getFileExtension } from '@/lib/utils';
import type {
  Department,
  DocumentCategory,
  DocumentRecord,
  DocumentSubcategory,
} from '@/types/portal';
import { Button } from '@/components/ui/button';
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
import { Textarea } from '@/components/ui/textarea';

interface AdminDocumentFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingDoc?: DocumentRecord | null;
  departments: Department[];
  categories: DocumentCategory[];
  subcategories: DocumentSubcategory[];
  onSaved: () => void;
}

export function AdminDocumentFormDialog({
  open,
  onOpenChange,
  editingDoc,
  departments,
  categories,
  subcategories,
  onSaved,
}: AdminDocumentFormDialogProps) {
  const isEdit = Boolean(editingDoc);

  const [level, setLevel] = useState<1 | 2 | 3 | 4>(1);
  const [categoryId, setCategoryId] = useState('');
  const [subcategoryId, setSubcategoryId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [name, setName] = useState('');
  const [docNumber, setDocNumber] = useState('');
  const [effectiveDate, setEffectiveDate] = useState('');
  const [revisionDate, setRevisionDate] = useState('');
  const [description, setDescription] = useState('');
  const [changeNote, setChangeNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [dupFileWarning, setDupFileWarning] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDupFileWarning(null);
    setFile(null);

    if (editingDoc) {
      setLevel(editingDoc.level);
      setCategoryId(editingDoc.category_id);
      setSubcategoryId(editingDoc.subcategory_id || '');
      setDepartmentId(editingDoc.department_id || '');
      setName(editingDoc.name);
      setDocNumber(editingDoc.doc_number);
      setEffectiveDate(editingDoc.effective_date || '');
      setRevisionDate(editingDoc.revision_date || '');
      setDescription(editingDoc.description || '');
      setChangeNote('');
    } else {
      setLevel(1);
      const firstCat = categories.find((c) => c.level === 1 && c.is_active);
      setCategoryId(firstCat?.id || '');
      setSubcategoryId('');
      setDepartmentId('');
      setName('');
      setDocNumber('');
      setEffectiveDate('');
      setRevisionDate('');
      setDescription('');
      setChangeNote('Initial controlled upload');
    }
  }, [open, editingDoc, categories]);

  const activeCatsForLevel = categories.filter((c) => c.level === level && c.is_active);
  const activeSubsForCat = subcategories.filter(
    (s) => s.category_id === categoryId && s.is_active,
  );

  const handleLevelChange = (val: string) => {
    const lvl = Number(val) as 1 | 2 | 3 | 4;
    setLevel(lvl);
    const firstCat = categories.find((c) => c.level === lvl && c.is_active);
    setCategoryId(firstCat?.id || '');
    setSubcategoryId('');
    if (lvl === 1) setDepartmentId('');
  };

  const handleFileChange = async (selected: File | null) => {
    setFile(selected);
    setDupFileWarning(null);
    if (!selected) return;
    const { data } = await supabase
      .from('documents')
      .select('id, doc_number, name')
      .ilike('file_name', selected.name)
      .limit(3);
    const others = (data || []).filter((d) => d.id !== editingDoc?.id);
    if (others.length > 0) {
      setDupFileWarning(
        `Warning: A file named "${selected.name}" already exists (${others.map((o) => o.doc_number).join(', ')}). You may still proceed or choose another file.`,
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!categoryId) {
      setError('Please select a category.');
      return;
    }
    if (level === 4 && activeSubsForCat.length > 0 && !subcategoryId) {
      setError('Please select a Level 4 subcategory.');
      return;
    }
    if (level !== 1 && !departmentId) {
      setError('Please select a department for Levels 2–4.');
      return;
    }
    if (!isEdit && !file) {
      setError('Please choose a file to upload.');
      return;
    }
    if (isEdit && !changeNote.trim()) {
      setError('Please enter a short change note (mandatory for direct edits).');
      return;
    }

    setSaving(true);
    try {
      // Check duplicate document number within same department & category
      let dupQuery = supabase
        .from('documents')
        .select('id')
        .eq('category_id', categoryId)
        .ilike('doc_number', docNumber.trim());

      dupQuery =
        level === 1
          ? dupQuery.is('department_id', null)
          : dupQuery.eq('department_id', departmentId);

      const { data: dupDocs } = await dupQuery;
      const conflicting = (dupDocs || []).filter((d) => d.id !== editingDoc?.id);
      if (conflicting.length > 0) {
        setError(
          `Duplicate document number "${docNumber.trim()}" already exists in this department and category.`,
        );
        setSaving(false);
        return;
      }

      let uploadedPath: string | null = null;
      let uploadedName: string | null = null;
      let uploadedType: string | null = null;
      let uploadedExt: string | null = null;
      let uploadedSize: number | null = null;

      if (file) {
        const scope = level === 1 ? 'common' : departmentId;
        const targetId = editingDoc ? editingDoc.id : crypto.randomUUID();
        const nextVer = editingDoc ? editingDoc.current_version + 1 : 1;
        const storagePath = `live/${level}/${scope}/${targetId}/v${nextVer}_${Date.now()}_${sanitizeFileName(file.name)}`;

        const { error: upErr } = await supabase.storage
          .from('documents')
          .upload(storagePath, file, {
            contentType: file.type || 'application/octet-stream',
            upsert: false,
          });
        if (upErr) throw upErr;

        uploadedPath = storagePath;
        uploadedName = file.name;
        uploadedType = file.type || 'application/octet-stream';
        uploadedExt = getFileExtension(file.name);
        uploadedSize = file.size;
      }

      if (isEdit && editingDoc) {
        const { error: rpcErr } = await supabase.rpc('admin_update_document', {
          p_document_id: editingDoc.id,
          p_name: name.trim(),
          p_doc_number: docNumber.trim(),
          p_category_id: categoryId,
          p_subcategory_id: subcategoryId || null,
          p_department_id: level === 1 ? null : departmentId,
          p_effective_date: effectiveDate || null,
          p_revision_date: revisionDate || null,
          p_description: description.trim() || null,
          p_change_note: changeNote.trim(),
          p_new_file_path: uploadedPath,
          p_new_file_name: uploadedName,
          p_new_file_type: uploadedType,
          p_new_file_extension: uploadedExt,
          p_new_file_size: uploadedSize,
        });
        if (rpcErr) throw rpcErr;
        toast.success(
          uploadedPath
            ? `Updated "${name.trim()}" and created v${editingDoc.current_version + 1}.`
            : `Updated metadata for "${name.trim()}".`,
        );
      } else {
        const { error: rpcErr } = await supabase.rpc('admin_create_document', {
          p_name: name.trim(),
          p_doc_number: docNumber.trim(),
          p_level: level,
          p_category_id: categoryId,
          p_subcategory_id: subcategoryId || null,
          p_department_id: level === 1 ? null : departmentId,
          p_effective_date: effectiveDate || null,
          p_revision_date: revisionDate || null,
          p_description: description.trim() || null,
          p_file_path: uploadedPath!,
          p_file_name: uploadedName!,
          p_file_type: uploadedType!,
          p_file_extension: uploadedExt!,
          p_file_size: uploadedSize!,
          p_change_note: changeNote.trim() || 'Initial upload',
        });
        if (rpcErr) throw rpcErr;
        toast.success(`Uploaded "${name.trim()}" (v1).`);
      }

      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save document');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? `Edit / Replace Document (v${editingDoc?.current_version})` : 'Upload New Document'}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? 'Replacing the file creates a new version and preserves all prior versions permanently.'
              : 'Admin direct uploads are published immediately as v1 across any Level (including Level 1).'}
          </DialogDescription>
        </DialogHeader>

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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label>Level</Label>
              <Select value={String(level)} onValueChange={handleLevelChange} disabled={isEdit}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">Level 1 – QM & IMF (Common)</SelectItem>
                  <SelectItem value="2">Level 2 – Document Procedure & SOP</SelectItem>
                  <SelectItem value="3">Level 3 – WI & Supporting</SelectItem>
                  <SelectItem value="4">Level 4 – Format & Records</SelectItem>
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
              <div className="space-y-1.5">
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

            {level !== 1 && (
              <div className="space-y-1.5">
                <Label>Department</Label>
                <Select value={departmentId} onValueChange={setDepartmentId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select department" />
                  </SelectTrigger>
                  <SelectContent>
                    {departments.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="doc-name">Document Name</Label>
              <Input
                id="doc-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Injection Molding SOP"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="doc-num">Document Number</Label>
              <Input
                id="doc-num"
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                placeholder="e.g. OG-MLD-SOP-001"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="eff-date">Effective Date</Label>
              <Input
                id="eff-date"
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rev-date">Revision Date</Label>
              <Input
                id="rev-date"
                type="date"
                value={revisionDate}
                onChange={(e) => setRevisionDate(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="doc-desc">Description (Optional)</Label>
            <Textarea
              id="doc-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief scope or summary of this document"
              rows={2}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="doc-file">
              {isEdit ? 'Replace File (Optional — leave empty to keep current file)' : 'Document File (All types accepted)'}
            </Label>
            <div className="flex items-center gap-3">
              <Input
                id="doc-file"
                type="file"
                onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                className="cursor-pointer"
                required={!isEdit}
              />
            </div>
            {isEdit && !file && editingDoc && (
              <p className="text-[11px] text-[#6B6B70]">
                Current file: <span className="font-medium">{editingDoc.file_name}</span>
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="change-note">
              Change Note {isEdit ? '(Required)' : '(Optional)'}
            </Label>
            <Input
              id="change-note"
              value={changeNote}
              onChange={(e) => setChangeNote(e.target.value)}
              placeholder={isEdit ? 'Describe what changed in this revision' : 'Initial upload'}
              required={isEdit}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              <Upload className="h-4 w-4" />
              {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Upload Document'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
