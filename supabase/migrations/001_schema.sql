-- =============================================================================
-- 001_schema.sql: Optimim Global Document Management Portal
-- Core tables, indexes, sequences, and constraints
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Departments (exactly 9)
CREATE TABLE IF NOT EXISTS public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Application Users (19 shared logins mapped 1:1 to auth.users)
CREATE TABLE IF NOT EXISTS public.app_users (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE,
  alias_email text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('employee', 'hod', 'admin')),
  department_id uuid REFERENCES public.departments(id) ON DELETE RESTRICT,
  display_label text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  view_mode text NOT NULL DEFAULT 'grid' CHECK (view_mode IN ('grid', 'list')),
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT app_users_dept_role_chk CHECK (
    (role = 'admin' AND department_id IS NULL) OR
    (role IN ('employee', 'hod') AND department_id IS NOT NULL)
  )
);

-- 3. Dynamic Document Hierarchy: Categories (Levels 1-4)
CREATE TABLE IF NOT EXISTS public.document_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  level int NOT NULL CHECK (level BETWEEN 1 AND 4),
  name text NOT NULL,
  slug text NOT NULL,
  description text,
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (level, name)
);

-- 4. Dynamic Document Hierarchy: Subcategories (primarily Level 4)
CREATE TABLE IF NOT EXISTS public.document_subcategories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.document_categories(id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (category_id, name)
);

-- 5. Documents (Live & Archived)
CREATE TABLE IF NOT EXISTS public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  doc_number text NOT NULL,
  level int NOT NULL CHECK (level BETWEEN 1 AND 4),
  category_id uuid NOT NULL REFERENCES public.document_categories(id) ON DELETE RESTRICT,
  subcategory_id uuid REFERENCES public.document_subcategories(id) ON DELETE RESTRICT,
  department_id uuid REFERENCES public.departments(id) ON DELETE RESTRICT,
  current_version int NOT NULL DEFAULT 1 CHECK (current_version >= 1),
  effective_date date,
  revision_date date,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  uploaded_by text NOT NULL,
  file_path text NOT NULL,
  file_name text NOT NULL,
  file_type text NOT NULL DEFAULT 'application/octet-stream',
  file_extension text NOT NULL DEFAULT '',
  file_size bigint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  description text,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT documents_level_dept_chk CHECK (
    (level = 1 AND department_id IS NULL) OR
    (level IN (2, 3, 4) AND department_id IS NOT NULL)
  )
);

-- Prevent duplicate document numbers within the same department & category (case-insensitive)
CREATE UNIQUE INDEX IF NOT EXISTS idx_documents_unique_doc_number
  ON public.documents (
    category_id,
    COALESCE(department_id, '00000000-0000-0000-0000-000000000000'::uuid),
    lower(trim(doc_number))
  );

CREATE INDEX IF NOT EXISTS idx_documents_level_dept_status
  ON public.documents (level, department_id, status);

CREATE INDEX IF NOT EXISTS idx_documents_category_sub
  ON public.documents (category_id, subcategory_id);

CREATE INDEX IF NOT EXISTS idx_documents_uploaded_at
  ON public.documents (uploaded_at DESC);

CREATE INDEX IF NOT EXISTS idx_documents_subcategory_id
  ON public.documents (subcategory_id);

CREATE INDEX IF NOT EXISTS idx_app_users_department_id
  ON public.app_users (department_id);

-- 6. Change Requests (HOD -> Admin approval workflow)
CREATE SEQUENCE IF NOT EXISTS public.change_request_seq START 1;

CREATE TABLE IF NOT EXISTS public.change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_code text NOT NULL UNIQUE,
  request_type text NOT NULL CHECK (request_type IN ('edit', 'new', 'remove')),
  department_id uuid NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  document_id uuid REFERENCES public.documents(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'resubmitted')),
  requested_by_name text NOT NULL,
  submitted_by_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,

  -- Proposed document fields (for 'new' and 'edit')
  proposed_name text,
  proposed_doc_number text,
  proposed_level int CHECK (proposed_level IS NULL OR proposed_level BETWEEN 2 AND 4),
  proposed_category_id uuid REFERENCES public.document_categories(id) ON DELETE RESTRICT,
  proposed_subcategory_id uuid REFERENCES public.document_subcategories(id) ON DELETE RESTRICT,
  proposed_version int,
  proposed_effective_date date,
  proposed_revision_date date,
  proposed_description text,

  -- Proposed file (for 'new' and 'edit')
  proposed_file_path text,
  proposed_file_name text,
  proposed_file_type text,
  proposed_file_extension text,
  proposed_file_size bigint,

  change_description text NOT NULL,
  reason text NOT NULL,
  rejection_reason text,
  admin_comment text,
  reviewed_by text,
  reviewed_at timestamptz,
  current_round int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_change_requests_dept_status
  ON public.change_requests (department_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_change_requests_fks
  ON public.change_requests (document_id, submitted_by_user_id, proposed_category_id, proposed_subcategory_id);

-- 7. Document Versions (immutable version history)
CREATE TABLE IF NOT EXISTS public.document_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  version_number int NOT NULL CHECK (version_number >= 1),
  file_path text NOT NULL,
  file_name text NOT NULL,
  file_type text NOT NULL DEFAULT 'application/octet-stream',
  file_extension text NOT NULL DEFAULT '',
  file_size bigint NOT NULL DEFAULT 0,
  changed_by text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  change_description text NOT NULL,
  source_type text NOT NULL CHECK (source_type IN ('initial_upload', 'admin_direct', 'approved_request', 'version_restore')),
  source_request_id uuid REFERENCES public.change_requests(id) ON DELETE SET NULL,
  request_code text,
  UNIQUE (document_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_document_versions_doc_id
  ON public.document_versions (document_id, version_number DESC);

CREATE INDEX IF NOT EXISTS idx_document_versions_source_req
  ON public.document_versions (source_request_id);

-- 8. Change Request History (every round: Submission 1, Rejection 1, Submission 2, ...)
CREATE TABLE IF NOT EXISTS public.change_request_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.change_requests(id) ON DELETE CASCADE,
  round_number int NOT NULL DEFAULT 1,
  event_type text NOT NULL CHECK (event_type IN ('submitted', 'rejected', 'resubmitted', 'approved')),
  actor_role text NOT NULL,
  actor_name text NOT NULL,
  note text,
  rejection_reason text,
  admin_comment text,
  file_path text,
  file_name text,
  file_size bigint,
  metadata_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_change_request_history_req
  ON public.change_request_history (request_id, created_at ASC);

-- 9. Notifications (In-App Only)
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  request_id uuid REFERENCES public.change_requests(id) ON DELETE CASCADE,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient
  ON public.notifications (recipient_user_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_request_id
  ON public.notifications (request_id);

-- 10. Audit Log (Read-only trail of all significant actions)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL,
  actor_user_id uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  actor_username text NOT NULL,
  actor_role text NOT NULL,
  department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  department_name text,
  typed_name text,
  target_type text,
  target_id text,
  summary text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
  ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_dept
  ON public.audit_logs (action, department_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor
  ON public.audit_logs (actor_user_id);

-- 11. Support Contact Settings (singleton row id = 1)
CREATE TABLE IF NOT EXISTS public.support_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  contact_name text NOT NULL DEFAULT 'Quality & Document Control Desk',
  contact_email text NOT NULL DEFAULT 'doccontrol@optimimglobal.internal',
  contact_phone text NOT NULL DEFAULT '+91 44 0000 0000',
  office_hours text NOT NULL DEFAULT 'Monday - Saturday, 9:00 AM - 5:30 PM IST',
  notes text NOT NULL DEFAULT 'For urgent document access issues or password resets, contact the Management Representative / Portal Administrator.',
  updated_by text DEFAULT 'admin',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.support_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;
