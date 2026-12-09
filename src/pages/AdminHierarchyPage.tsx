import { useState } from 'react';
import { ArrowDown, ArrowUp, Edit2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { useHierarchyData } from '@/hooks/usePortalData';
import { supabase } from '@/lib/supabase';
import { LEVEL_INFO, slugify } from '@/lib/utils';
import type { DocumentCategory, DocumentSubcategory } from '@/types/portal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

export function AdminHierarchyPage() {
  const { user } = useAuth();
  const { categories, subcategories, refresh } = useHierarchyData();

  const [newCatLevel, setNewCatLevel] = useState<1 | 2 | 3 | 4 | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  const [newSubCatId, setNewSubCatId] = useState<string | null>(null);
  const [newSubName, setNewSubName] = useState('');

  const [renaming, setRenaming] = useState<{
    kind: 'category' | 'subcategory';
    id: string;
    name: string;
    description?: string;
  } | null>(null);

  const logHierarchyAudit = async (summary: string, details: Record<string, unknown>) => {
    if (!user) return;
    await supabase.from('audit_logs').insert({
      action: 'hierarchy_update',
      actor_user_id: user.id,
      actor_username: user.username,
      actor_role: user.role,
      target_type: 'hierarchy',
      summary,
      details,
    });
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatLevel || !newCatName.trim()) return;
    const sameLevel = categories.filter((c) => c.level === newCatLevel);
    const maxOrder = sameLevel.reduce((m, c) => Math.max(m, c.sort_order), 0);

    const { error } = await supabase.from('document_categories').insert({
      level: newCatLevel,
      name: newCatName.trim(),
      slug: slugify(newCatName),
      description: newCatDesc.trim() || null,
      sort_order: maxOrder + 1,
      is_active: true,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    await logHierarchyAudit(`Added Level ${newCatLevel} category "${newCatName.trim()}"`, {
      level: newCatLevel,
      name: newCatName.trim(),
    });
    toast.success('Category added.');
    setNewCatLevel(null);
    setNewCatName('');
    setNewCatDesc('');
    refresh();
  };

  const handleAddSubcategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubCatId || !newSubName.trim()) return;
    const sameCat = subcategories.filter((s) => s.category_id === newSubCatId);
    const maxOrder = sameCat.reduce((m, s) => Math.max(m, s.sort_order), 0);

    const { error } = await supabase.from('document_subcategories').insert({
      category_id: newSubCatId,
      name: newSubName.trim(),
      slug: slugify(newSubName),
      sort_order: maxOrder + 1,
      is_active: true,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    await logHierarchyAudit(`Added subcategory "${newSubName.trim()}"`, {
      category_id: newSubCatId,
      name: newSubName.trim(),
    });
    toast.success('Subcategory added.');
    setNewSubCatId(null);
    setNewSubName('');
    refresh();
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renaming || !renaming.name.trim()) return;
    if (renaming.kind === 'category') {
      const { error } = await supabase
        .from('document_categories')
        .update({
          name: renaming.name.trim(),
          slug: slugify(renaming.name),
          description: renaming.description?.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', renaming.id);
      if (error) {
        toast.error(error.message);
        return;
      }
    } else {
      const { error } = await supabase
        .from('document_subcategories')
        .update({
          name: renaming.name.trim(),
          slug: slugify(renaming.name),
          updated_at: new Date().toISOString(),
        })
        .eq('id', renaming.id);
      if (error) {
        toast.error(error.message);
        return;
      }
    }
    await logHierarchyAudit(`Renamed ${renaming.kind} to "${renaming.name.trim()}"`, renaming);
    toast.success('Updated.');
    setRenaming(null);
    refresh();
  };

  const handleToggleActive = async (
    kind: 'category' | 'subcategory',
    item: DocumentCategory | DocumentSubcategory,
  ) => {
    const table = kind === 'category' ? 'document_categories' : 'document_subcategories';
    const next = !item.is_active;
    const { error } = await supabase
      .from(table)
      .update({ is_active: next, updated_at: new Date().toISOString() })
      .eq('id', item.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await logHierarchyAudit(
      `${next ? 'Activated' : 'Deactivated'} ${kind} "${item.name}"`,
      { id: item.id, is_active: next },
    );
    toast.success(`${item.name} ${next ? 'activated' : 'deactivated'}.`);
    refresh();
  };

  const handleMove = async (
    kind: 'category' | 'subcategory',
    list: Array<DocumentCategory | DocumentSubcategory>,
    idx: number,
    dir: 'up' | 'down',
  ) => {
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= list.length) return;
    const a = list[idx];
    const b = list[swapIdx];
    const table = kind === 'category' ? 'document_categories' : 'document_subcategories';

    await Promise.all([
      supabase.from(table).update({ sort_order: b.sort_order }).eq('id', a.id),
      supabase.from(table).update({ sort_order: a.sort_order }).eq('id', b.id),
    ]);
    refresh();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#3A3A3C]">Hierarchy Settings</h1>
        <p className="text-xs text-[#6B6B70]">
          Dynamically manage categories and Level 4 subcategories stored in the database. Every heading remains independent.
        </p>
      </div>

      <div className="space-y-4">
        {([1, 2, 3, 4] as const).map((lvl) => {
          const levelCats = categories
            .filter((c) => c.level === lvl)
            .sort((a, b) => a.sort_order - b.sort_order);

          return (
            <Card key={lvl}>
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
                <div>
                  <CardTitle className="text-base">
                    Level {lvl} – {LEVEL_INFO[lvl].title}
                  </CardTitle>
                  <CardDescription>{LEVEL_INFO[lvl].subtitle}</CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setNewCatLevel(lvl);
                    setNewCatName('');
                    setNewCatDesc('');
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Category
                </Button>
              </CardHeader>

              <CardContent className="space-y-3">
                {levelCats.map((cat, idx) => {
                  const catSubs = subcategories
                    .filter((s) => s.category_id === cat.id)
                    .sort((a, b) => a.sort_order - b.sort_order);

                  return (
                    <div
                      key={cat.id}
                      className="rounded-xl border border-[#E6E4EE] bg-[#FAF9FD] p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[#3A3A3C]">{cat.name}</span>
                          {!cat.is_active && <Badge variant="rejected">Inactive</Badge>}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            disabled={idx === 0}
                            onClick={() => handleMove('category', levelCats, idx, 'up')}
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            disabled={idx === levelCats.length - 1}
                            onClick={() => handleMove('category', levelCats, idx, 'down')}
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() =>
                              setRenaming({
                                kind: 'category',
                                id: cat.id,
                                name: cat.name,
                                description: cat.description || '',
                              })
                            }
                          >
                            <Edit2 className="h-3 w-3" />
                            Rename
                          </Button>
                          {lvl === 4 && (
                            <Button
                              size="sm"
                              variant="secondary"
                              className="h-7 text-xs"
                              onClick={() => {
                                setNewSubCatId(cat.id);
                                setNewSubName('');
                              }}
                            >
                              <Plus className="h-3 w-3" />
                              Subcategory
                            </Button>
                          )}
                          <Switch
                            checked={cat.is_active}
                            onCheckedChange={() => handleToggleActive('category', cat)}
                            aria-label={`Toggle ${cat.name}`}
                          />
                        </div>
                      </div>

                      {catSubs.length > 0 && (
                        <div className="pl-3 border-l-2 border-[#DCD6EC] space-y-1.5">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6B70]">
                            Subcategories ({catSubs.length})
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            {catSubs.map((sub, sIdx) => (
                              <div
                                key={sub.id}
                                className="flex items-center justify-between gap-2 rounded-lg border border-[#E6E4EE] bg-white px-2.5 py-1.5 text-xs"
                              >
                                <span
                                  className={`font-medium truncate ${!sub.is_active ? 'line-through text-[#8E8E95]' : 'text-[#3A3A3C]'}`}
                                >
                                  {sub.name}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    disabled={sIdx === 0}
                                    onClick={() => handleMove('subcategory', catSubs, sIdx, 'up')}
                                    className="p-0.5 text-[#6B6B70] hover:text-[#5D5394] disabled:opacity-30 cursor-pointer"
                                  >
                                    <ArrowUp className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={sIdx === catSubs.length - 1}
                                    onClick={() => handleMove('subcategory', catSubs, sIdx, 'down')}
                                    className="p-0.5 text-[#6B6B70] hover:text-[#5D5394] disabled:opacity-30 cursor-pointer"
                                  >
                                    <ArrowDown className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRenaming({
                                        kind: 'subcategory',
                                        id: sub.id,
                                        name: sub.name,
                                      })
                                    }
                                    className="p-0.5 text-[#6B6B70] hover:text-[#5D5394] cursor-pointer"
                                    title="Rename"
                                  >
                                    <Edit2 className="h-3 w-3" />
                                  </button>
                                  <Switch
                                    checked={sub.is_active}
                                    onCheckedChange={() => handleToggleActive('subcategory', sub)}
                                    aria-label={`Toggle ${sub.name}`}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Add Category Dialog */}
      <Dialog open={newCatLevel !== null} onOpenChange={(o) => !o && setNewCatLevel(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Category to Level {newCatLevel}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddCategory} className="space-y-3">
            <div className="space-y-1">
              <Label>Category Name</Label>
              <Input
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Enter category heading"
                required
              />
            </div>
            <div className="space-y-1">
              <Label>Description (Optional)</Label>
              <Input
                value={newCatDesc}
                onChange={(e) => setNewCatDesc(e.target.value)}
                placeholder="Brief category description"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setNewCatLevel(null)}>
                Cancel
              </Button>
              <Button type="submit">Add Category</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Subcategory Dialog */}
      <Dialog open={Boolean(newSubCatId)} onOpenChange={(o) => !o && setNewSubCatId(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Subcategory</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddSubcategory} className="space-y-3">
            <div className="space-y-1">
              <Label>Subcategory Name</Label>
              <Input
                value={newSubName}
                onChange={(e) => setNewSubName(e.target.value)}
                placeholder="e.g. Calibration"
                required
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setNewSubCatId(null)}>
                Cancel
              </Button>
              <Button type="submit">Add Subcategory</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Rename Dialog */}
      <Dialog open={Boolean(renaming)} onOpenChange={(o) => !o && setRenaming(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Rename {renaming?.kind === 'category' ? 'Category' : 'Subcategory'}
            </DialogTitle>
          </DialogHeader>
          {renaming && (
            <form onSubmit={handleRenameSubmit} className="space-y-3">
              <div className="space-y-1">
                <Label>Name</Label>
                <Input
                  value={renaming.name}
                  onChange={(e) => setRenaming({ ...renaming, name: e.target.value })}
                  required
                />
              </div>
              {renaming.kind === 'category' && (
                <div className="space-y-1">
                  <Label>Description</Label>
                  <Input
                    value={renaming.description || ''}
                    onChange={(e) => setRenaming({ ...renaming, description: e.target.value })}
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setRenaming(null)}>
                  Cancel
                </Button>
                <Button type="submit">Save Changes</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
