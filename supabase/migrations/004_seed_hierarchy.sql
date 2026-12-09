-- =============================================================================
-- 004_seed_hierarchy.sql: Seed 9 Departments and Full Dynamic Document Hierarchy
-- =============================================================================

-- 9 Departments
INSERT INTO public.departments (code, name, sort_order) VALUES
  ('molding', 'Molding', 1),
  ('sintering', 'Sintering', 2),
  ('quality', 'Quality', 3),
  ('isp', 'ISP', 4),
  ('npd', 'NPD', 5),
  ('maintenance', 'Maintenance', 6),
  ('ppc', 'Production Planning and Control', 7),
  ('purchase', 'Purchase and Store', 8),
  ('hr', 'HR and Administration', 9)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order;

-- Level 1 Categories (common to all departments)
INSERT INTO public.document_categories (level, name, slug, description, sort_order, is_active) VALUES
  (1, 'QM – Quality Manual', 'qm-quality-manual', 'Company-wide Quality Manual, scope, quality policy, and quality objectives', 1, true),
  (1, 'IMF', 'imf', 'Integrated Management Framework and corporate policies', 2, true)
ON CONFLICT (level, name) DO UPDATE SET
  sort_order = EXCLUDED.sort_order,
  is_active = true;

-- Level 2 Categories (all 9 departments)
INSERT INTO public.document_categories (level, name, slug, description, sort_order, is_active) VALUES
  (2, 'Document Procedure', 'document-procedure', 'Departmental documented procedures and process controls', 1, true),
  (2, 'SOP', 'sop', 'Standard Operating Procedures', 2, true)
ON CONFLICT (level, name) DO UPDATE SET
  sort_order = EXCLUDED.sort_order,
  is_active = true;

-- Level 3 Categories (all 9 departments)
INSERT INTO public.document_categories (level, name, slug, description, sort_order, is_active) VALUES
  (3, 'Work Instructions', 'work-instructions', 'Step-by-step operator and task instructions', 1, true),
  (3, 'PFD', 'pfd', 'Process Flow Diagrams', 2, true),
  (3, 'Control Plan', 'control-plan', 'Process and product control plans', 3, true),
  (3, 'Spec Sheet', 'spec-sheet', 'Technical and material specification sheets', 4, true),
  (3, 'Incoming Quality Plan', 'incoming-quality-plan', 'Incoming inspection and quality verification plans', 5, true)
ON CONFLICT (level, name) DO UPDATE SET
  sort_order = EXCLUDED.sort_order,
  is_active = true;

-- Level 4 Main Heading Category (all 9 departments)
INSERT INTO public.document_categories (level, name, slug, description, sort_order, is_active) VALUES
  (4, 'Format and Records', 'format-and-records', 'Controlled formats, checklists, logs, and operational records', 1, true)
ON CONFLICT (level, name) DO UPDATE SET
  sort_order = EXCLUDED.sort_order,
  is_active = true;

-- Level 4 Subcategories (11 subcategories under Format and Records)
WITH l4_cat AS (
  SELECT id FROM public.document_categories WHERE level = 4 AND name = 'Format and Records' LIMIT 1
)
INSERT INTO public.document_subcategories (category_id, name, slug, sort_order, is_active)
SELECT l4_cat.id, v.name, v.slug, v.sort_order, true
FROM l4_cat
CROSS JOIN (
  VALUES
    ('EMS', 'ems', 1),
    ('HR', 'hr', 2),
    ('IMF', 'imf', 3),
    ('Maintenance', 'maintenance', 4),
    ('NPD', 'npd', 5),
    ('OHS', 'ohs', 6),
    ('Production', 'production', 7),
    ('Purchase', 'purchase', 8),
    ('QMS', 'qms', 9),
    ('Quality', 'quality', 10),
    ('Store', 'store', 11)
) AS v(name, slug, sort_order)
ON CONFLICT (category_id, name) DO UPDATE SET
  sort_order = EXCLUDED.sort_order,
  is_active = true;
