-- =============================================================================
-- 002_rls_and_storage.sql: Row-Level Security & Storage Policies
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

-- Security helper functions in non-exposed private schema
CREATE OR REPLACE FUNCTION private.is_active_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.app_users
    WHERE id = (select auth.uid()) AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION private.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.app_users
  WHERE id = (select auth.uid()) AND is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.current_user_department_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT department_id FROM public.app_users
  WHERE id = (select auth.uid()) AND is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private
AS $$
  SELECT COALESCE(private.current_user_role() = 'admin', false);
$$;

CREATE OR REPLACE FUNCTION private.is_hod()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private
AS $$
  SELECT COALESCE(private.current_user_role() = 'hod', false);
$$;

-- Enable RLS on every table
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_subcategories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.change_request_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_settings ENABLE ROW LEVEL SECURITY;

-- 1. departments
DROP POLICY IF EXISTS departments_select ON public.departments;
CREATE POLICY departments_select ON public.departments
  FOR SELECT TO authenticated
  USING (private.is_active_user());

DROP POLICY IF EXISTS departments_admin_insert ON public.departments;
CREATE POLICY departments_admin_insert ON public.departments
  FOR INSERT TO authenticated
  WITH CHECK (private.is_admin());

DROP POLICY IF EXISTS departments_admin_update ON public.departments;
CREATE POLICY departments_admin_update ON public.departments
  FOR UPDATE TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

DROP POLICY IF EXISTS departments_admin_delete ON public.departments;
CREATE POLICY departments_admin_delete ON public.departments
  FOR DELETE TO authenticated
  USING (private.is_admin());

-- 2. app_users
DROP POLICY IF EXISTS app_users_select ON public.app_users;
CREATE POLICY app_users_select ON public.app_users
  FOR SELECT TO authenticated
  USING (id = (select auth.uid()) OR private.is_admin());

DROP POLICY IF EXISTS app_users_admin_update ON public.app_users;
CREATE POLICY app_users_admin_update ON public.app_users
  FOR UPDATE TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

-- 3. document_categories
DROP POLICY IF EXISTS categories_select ON public.document_categories;
CREATE POLICY categories_select ON public.document_categories
  FOR SELECT TO authenticated
  USING (private.is_active_user());

DROP POLICY IF EXISTS categories_admin_insert ON public.document_categories;
CREATE POLICY categories_admin_insert ON public.document_categories
  FOR INSERT TO authenticated
  WITH CHECK (private.is_admin());

DROP POLICY IF EXISTS categories_admin_update ON public.document_categories;
CREATE POLICY categories_admin_update ON public.document_categories
  FOR UPDATE TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

DROP POLICY IF EXISTS categories_admin_delete ON public.document_categories;
CREATE POLICY categories_admin_delete ON public.document_categories
  FOR DELETE TO authenticated
  USING (private.is_admin());

-- 4. document_subcategories
DROP POLICY IF EXISTS subcategories_select ON public.document_subcategories;
CREATE POLICY subcategories_select ON public.document_subcategories
  FOR SELECT TO authenticated
  USING (private.is_active_user());

DROP POLICY IF EXISTS subcategories_admin_insert ON public.document_subcategories;
CREATE POLICY subcategories_admin_insert ON public.document_subcategories
  FOR INSERT TO authenticated
  WITH CHECK (private.is_admin());

DROP POLICY IF EXISTS subcategories_admin_update ON public.document_subcategories;
CREATE POLICY subcategories_admin_update ON public.document_subcategories
  FOR UPDATE TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

DROP POLICY IF EXISTS subcategories_admin_delete ON public.document_subcategories;
CREATE POLICY subcategories_admin_delete ON public.document_subcategories
  FOR DELETE TO authenticated
  USING (private.is_admin());

-- 5. documents (CRITICAL: Employee & HOD see Level 1 + own dept Levels 2-4 active only; Admin sees everything)
DROP POLICY IF EXISTS documents_select ON public.documents;
CREATE POLICY documents_select ON public.documents
  FOR SELECT TO authenticated
  USING (
    private.is_admin()
    OR (
      private.is_active_user()
      AND status = 'active'
      AND (
        level = 1
        OR department_id = private.current_user_department_id()
      )
    )
  );

DROP POLICY IF EXISTS documents_admin_insert ON public.documents;
CREATE POLICY documents_admin_insert ON public.documents
  FOR INSERT TO authenticated
  WITH CHECK (private.is_admin());

DROP POLICY IF EXISTS documents_admin_update ON public.documents;
CREATE POLICY documents_admin_update ON public.documents
  FOR UPDATE TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

-- Hard delete is NEVER allowed (no DELETE policy)

-- 6. document_versions
DROP POLICY IF EXISTS versions_select ON public.document_versions;
CREATE POLICY versions_select ON public.document_versions
  FOR SELECT TO authenticated
  USING (
    private.is_admin()
    OR (
      private.is_active_user()
      AND EXISTS (
        SELECT 1 FROM public.documents d
        WHERE d.id = document_versions.document_id
          AND d.status = 'active'
          AND (d.level = 1 OR d.department_id = private.current_user_department_id())
      )
    )
  );

DROP POLICY IF EXISTS versions_admin_insert ON public.document_versions;
CREATE POLICY versions_admin_insert ON public.document_versions
  FOR INSERT TO authenticated
  WITH CHECK (private.is_admin());

-- 7. change_requests (Employees have ZERO access; HOD own dept only; Admin all)
DROP POLICY IF EXISTS requests_select ON public.change_requests;
CREATE POLICY requests_select ON public.change_requests
  FOR SELECT TO authenticated
  USING (
    private.is_admin()
    OR (
      private.is_hod()
      AND department_id = private.current_user_department_id()
    )
  );

DROP POLICY IF EXISTS requests_hod_insert ON public.change_requests;
CREATE POLICY requests_hod_insert ON public.change_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    private.is_hod()
    AND department_id = private.current_user_department_id()
    AND submitted_by_user_id = (select auth.uid())
    AND status = 'pending'
    AND (proposed_level IS NULL OR proposed_level IN (2, 3, 4))
  );

DROP POLICY IF EXISTS requests_update ON public.change_requests;
CREATE POLICY requests_update ON public.change_requests
  FOR UPDATE TO authenticated
  USING (
    private.is_admin()
    OR (
      private.is_hod()
      AND department_id = private.current_user_department_id()
      AND status = 'rejected'
    )
  )
  WITH CHECK (
    private.is_admin()
    OR (
      private.is_hod()
      AND department_id = private.current_user_department_id()
      AND status = 'resubmitted'
    )
  );

-- 8. change_request_history
DROP POLICY IF EXISTS request_history_select ON public.change_request_history;
CREATE POLICY request_history_select ON public.change_request_history
  FOR SELECT TO authenticated
  USING (
    private.is_admin()
    OR (
      private.is_hod()
      AND EXISTS (
        SELECT 1 FROM public.change_requests cr
        WHERE cr.id = change_request_history.request_id
          AND cr.department_id = private.current_user_department_id()
      )
    )
  );

-- 9. notifications
DROP POLICY IF EXISTS notifications_select ON public.notifications;
CREATE POLICY notifications_select ON public.notifications
  FOR SELECT TO authenticated
  USING (private.is_active_user() AND recipient_user_id = (select auth.uid()));

DROP POLICY IF EXISTS notifications_update ON public.notifications;
CREATE POLICY notifications_update ON public.notifications
  FOR UPDATE TO authenticated
  USING (private.is_active_user() AND recipient_user_id = (select auth.uid()))
  WITH CHECK (private.is_active_user() AND recipient_user_id = (select auth.uid()));

-- 10. audit_logs (Admin read-only; inserts happen via RPCs or authenticated self-action logging)
DROP POLICY IF EXISTS audit_logs_select ON public.audit_logs;
CREATE POLICY audit_logs_select ON public.audit_logs
  FOR SELECT TO authenticated
  USING (private.is_admin());

DROP POLICY IF EXISTS audit_logs_insert ON public.audit_logs;
CREATE POLICY audit_logs_insert ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (private.is_active_user() AND actor_user_id = (select auth.uid()));

-- 11. support_settings
DROP POLICY IF EXISTS support_select ON public.support_settings;
CREATE POLICY support_select ON public.support_settings
  FOR SELECT TO authenticated
  USING (private.is_active_user());

DROP POLICY IF EXISTS support_admin_insert ON public.support_settings;
CREATE POLICY support_admin_insert ON public.support_settings
  FOR INSERT TO authenticated
  WITH CHECK (private.is_admin());

DROP POLICY IF EXISTS support_admin_update ON public.support_settings;
CREATE POLICY support_admin_update ON public.support_settings
  FOR UPDATE TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

-- =============================================================================
-- Storage Bucket & Policies (accepts ALL file types, NO size limit)
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('documents', 'documents', false, NULL, NULL)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = NULL,
  allowed_mime_types = NULL;

DROP POLICY IF EXISTS storage_documents_select ON storage.objects;
CREATE POLICY storage_documents_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'documents'
    AND (
      private.is_admin()
      OR (
        private.is_active_user()
        AND (
          EXISTS (
            SELECT 1 FROM public.documents d
            WHERE d.file_path = name
              AND d.status = 'active'
              AND (d.level = 1 OR d.department_id = private.current_user_department_id())
          )
          OR EXISTS (
            SELECT 1 FROM public.document_versions dv
            JOIN public.documents d ON d.id = dv.document_id
            WHERE dv.file_path = name
              AND d.status = 'active'
              AND (d.level = 1 OR d.department_id = private.current_user_department_id())
          )
          OR (
            private.is_hod()
            AND (storage.foldername(name))[1] = 'requests'
            AND (storage.foldername(name))[2] = private.current_user_department_id()::text
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS storage_documents_insert ON storage.objects;
CREATE POLICY storage_documents_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'documents'
    AND (
      private.is_admin()
      OR (
        private.is_hod()
        AND (storage.foldername(name))[1] = 'requests'
        AND (storage.foldername(name))[2] = private.current_user_department_id()::text
      )
    )
  );
