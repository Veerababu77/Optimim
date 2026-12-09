-- =============================================================================
-- 003_functions.sql: Atomic RPCs for Versioning, Requests, Audit, Notifications
-- =============================================================================

-- 1. Save current user's view mode (grid / list) without exposing app_users updates
CREATE OR REPLACE FUNCTION public.set_my_view_mode(p_view_mode text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_view_mode NOT IN ('grid', 'list') THEN
    RAISE EXCEPTION 'Invalid view mode';
  END IF;
  UPDATE public.app_users
  SET view_mode = p_view_mode, updated_at = now()
  WHERE id = auth.uid() AND is_active = true;
END;
$$;

-- 2. Record login event & return user profile
CREATE OR REPLACE FUNCTION public.record_user_login()
RETURNS public.app_users
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user public.app_users;
  v_dept_name text;
BEGIN
  SELECT * INTO v_user FROM public.app_users WHERE id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found';
  END IF;
  IF NOT v_user.is_active THEN
    RAISE EXCEPTION 'Account is deactivated';
  END IF;

  UPDATE public.app_users SET last_login_at = now(), updated_at = now() WHERE id = auth.uid();

  IF v_user.department_id IS NOT NULL THEN
    SELECT name INTO v_dept_name FROM public.departments WHERE id = v_user.department_id;
  END IF;

  INSERT INTO public.audit_logs (
    action, actor_user_id, actor_username, actor_role, department_id, department_name,
    target_type, target_id, summary
  ) VALUES (
    'login', v_user.id, v_user.username, v_user.role, v_user.department_id, v_dept_name,
    'user', v_user.id::text, format('%s logged in', v_user.display_label)
  );

  RETURN v_user;
END;
$$;

-- 3. Admin: Upload New Document (creates document + v1 in document_versions + audit log)
CREATE OR REPLACE FUNCTION public.admin_create_document(
  p_name text,
  p_doc_number text,
  p_level int,
  p_category_id uuid,
  p_subcategory_id uuid,
  p_department_id uuid,
  p_effective_date date,
  p_revision_date date,
  p_description text,
  p_file_path text,
  p_file_name text,
  p_file_type text,
  p_file_extension text,
  p_file_size bigint,
  p_change_note text DEFAULT 'Initial upload'
)
RETURNS public.documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  v_admin public.app_users;
  v_doc public.documents;
  v_dept_name text;
BEGIN
  IF NOT private.is_admin() THEN
    RAISE EXCEPTION 'Only Admin can directly create documents';
  END IF;

  SELECT * INTO v_admin FROM public.app_users WHERE id = auth.uid();

  IF p_level = 1 AND p_department_id IS NOT NULL THEN
    RAISE EXCEPTION 'Level 1 documents cannot belong to a department';
  END IF;
  IF p_level IN (2, 3, 4) AND p_department_id IS NULL THEN
    RAISE EXCEPTION 'Levels 2-4 documents require a department';
  END IF;

  IF p_department_id IS NOT NULL THEN
    SELECT name INTO v_dept_name FROM public.departments WHERE id = p_department_id;
  END IF;

  INSERT INTO public.documents (
    name, doc_number, level, category_id, subcategory_id, department_id,
    current_version, effective_date, revision_date, uploaded_at, uploaded_by,
    file_path, file_name, file_type, file_extension, file_size, status, description
  ) VALUES (
    trim(p_name), trim(p_doc_number), p_level, p_category_id, p_subcategory_id, p_department_id,
    1, p_effective_date, p_revision_date, now(), v_admin.display_label,
    p_file_path, p_file_name, COALESCE(NULLIF(p_file_type, ''), 'application/octet-stream'),
    COALESCE(p_file_extension, ''), COALESCE(p_file_size, 0), 'active', NULLIF(trim(COALESCE(p_description, '')), '')
  )
  RETURNING * INTO v_doc;

  INSERT INTO public.document_versions (
    document_id, version_number, file_path, file_name, file_type, file_extension, file_size,
    changed_by, changed_at, change_description, source_type
  ) VALUES (
    v_doc.id, 1, p_file_path, p_file_name, v_doc.file_type, v_doc.file_extension, v_doc.file_size,
    v_admin.display_label, now(), COALESCE(NULLIF(trim(p_change_note), ''), 'Initial upload'), 'initial_upload'
  );

  INSERT INTO public.audit_logs (
    action, actor_user_id, actor_username, actor_role, department_id, department_name,
    target_type, target_id, summary, details
  ) VALUES (
    'document_upload', v_admin.id, v_admin.username, v_admin.role, p_department_id, v_dept_name,
    'document', v_doc.id::text,
    format('Uploaded %s (%s) v1', v_doc.name, v_doc.doc_number),
    jsonb_build_object('doc_number', v_doc.doc_number, 'level', v_doc.level, 'version', 1, 'note', p_change_note)
  );

  RETURN v_doc;
END;
$$;

-- 4. Admin: Direct Edit / Replace File (creates new version if file replaced, logs change note)
CREATE OR REPLACE FUNCTION public.admin_update_document(
  p_document_id uuid,
  p_name text,
  p_doc_number text,
  p_category_id uuid,
  p_subcategory_id uuid,
  p_department_id uuid,
  p_effective_date date,
  p_revision_date date,
  p_description text,
  p_change_note text,
  p_new_file_path text DEFAULT NULL,
  p_new_file_name text DEFAULT NULL,
  p_new_file_type text DEFAULT NULL,
  p_new_file_extension text DEFAULT NULL,
  p_new_file_size bigint DEFAULT NULL
)
RETURNS public.documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  v_admin public.app_users;
  v_existing public.documents;
  v_updated public.documents;
  v_next_version int;
  v_dept_name text;
  v_file_changed boolean;
BEGIN
  IF NOT private.is_admin() THEN
    RAISE EXCEPTION 'Only Admin can directly edit documents';
  END IF;

  IF NULLIF(trim(COALESCE(p_change_note, '')), '') IS NULL THEN
    RAISE EXCEPTION 'A short change note is required for direct edits';
  END IF;

  SELECT * INTO v_admin FROM public.app_users WHERE id = auth.uid();
  SELECT * INTO v_existing FROM public.documents WHERE id = p_document_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document not found';
  END IF;

  v_file_changed := (p_new_file_path IS NOT NULL AND p_new_file_path <> v_existing.file_path);
  v_next_version := CASE WHEN v_file_changed THEN v_existing.current_version + 1 ELSE v_existing.current_version END;

  IF p_department_id IS NOT NULL THEN
    SELECT name INTO v_dept_name FROM public.departments WHERE id = p_department_id;
  END IF;

  UPDATE public.documents SET
    name = trim(p_name),
    doc_number = trim(p_doc_number),
    category_id = p_category_id,
    subcategory_id = p_subcategory_id,
    department_id = CASE WHEN level = 1 THEN NULL ELSE p_department_id END,
    current_version = v_next_version,
    effective_date = p_effective_date,
    revision_date = p_revision_date,
    description = NULLIF(trim(COALESCE(p_description, '')), ''),
    file_path = COALESCE(p_new_file_path, file_path),
    file_name = COALESCE(p_new_file_name, file_name),
    file_type = COALESCE(p_new_file_type, file_type),
    file_extension = COALESCE(p_new_file_extension, file_extension),
    file_size = COALESCE(p_new_file_size, file_size),
    uploaded_at = CASE WHEN v_file_changed THEN now() ELSE uploaded_at END,
    uploaded_by = CASE WHEN v_file_changed THEN v_admin.display_label ELSE uploaded_by END,
    updated_at = now()
  WHERE id = p_document_id
  RETURNING * INTO v_updated;

  IF v_file_changed THEN
    INSERT INTO public.document_versions (
      document_id, version_number, file_path, file_name, file_type, file_extension, file_size,
      changed_by, changed_at, change_description, source_type
    ) VALUES (
      v_updated.id, v_next_version, v_updated.file_path, v_updated.file_name,
      v_updated.file_type, v_updated.file_extension, v_updated.file_size,
      v_admin.display_label, now(), trim(p_change_note), 'admin_direct'
    );
  END IF;

  INSERT INTO public.audit_logs (
    action, actor_user_id, actor_username, actor_role, department_id, department_name,
    target_type, target_id, summary, details
  ) VALUES (
    CASE WHEN v_file_changed THEN 'document_replace' ELSE 'document_edit' END,
    v_admin.id, v_admin.username, v_admin.role, v_updated.department_id, v_dept_name,
    'document', v_updated.id::text,
    format('%s %s (%s) v%s', CASE WHEN v_file_changed THEN 'Replaced file on' ELSE 'Updated metadata on' END, v_updated.name, v_updated.doc_number, v_updated.current_version),
    jsonb_build_object('note', trim(p_change_note), 'version', v_updated.current_version, 'file_changed', v_file_changed)
  );

  RETURN v_updated;
END;
$$;

-- 5. Admin: Restore an older version (creates a NEW version from it)
CREATE OR REPLACE FUNCTION public.admin_restore_version(
  p_document_id uuid,
  p_version_id uuid,
  p_change_note text DEFAULT NULL
)
RETURNS public.documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  v_admin public.app_users;
  v_doc public.documents;
  v_ver public.document_versions;
  v_next_version int;
  v_note text;
  v_dept_name text;
BEGIN
  IF NOT private.is_admin() THEN
    RAISE EXCEPTION 'Only Admin can restore document versions';
  END IF;

  SELECT * INTO v_admin FROM public.app_users WHERE id = auth.uid();
  SELECT * INTO v_doc FROM public.documents WHERE id = p_document_id;
  SELECT * INTO v_ver FROM public.document_versions WHERE id = p_version_id AND document_id = p_document_id;

  IF v_doc.id IS NULL OR v_ver.id IS NULL THEN
    RAISE EXCEPTION 'Document or version not found';
  END IF;

  v_next_version := v_doc.current_version + 1;
  v_note := COALESCE(NULLIF(trim(COALESCE(p_change_note, '')), ''), format('Restored from v%s', v_ver.version_number));

  IF v_doc.department_id IS NOT NULL THEN
    SELECT name INTO v_dept_name FROM public.departments WHERE id = v_doc.department_id;
  END IF;

  UPDATE public.documents SET
    current_version = v_next_version,
    file_path = v_ver.file_path,
    file_name = v_ver.file_name,
    file_type = v_ver.file_type,
    file_extension = v_ver.file_extension,
    file_size = v_ver.file_size,
    uploaded_at = now(),
    uploaded_by = v_admin.display_label,
    updated_at = now()
  WHERE id = p_document_id
  RETURNING * INTO v_doc;

  INSERT INTO public.document_versions (
    document_id, version_number, file_path, file_name, file_type, file_extension, file_size,
    changed_by, changed_at, change_description, source_type
  ) VALUES (
    v_doc.id, v_next_version, v_ver.file_path, v_ver.file_name, v_ver.file_type, v_ver.file_extension, v_ver.file_size,
    v_admin.display_label, now(), v_note, 'version_restore'
  );

  INSERT INTO public.audit_logs (
    action, actor_user_id, actor_username, actor_role, department_id, department_name,
    target_type, target_id, summary, details
  ) VALUES (
    'version_restore', v_admin.id, v_admin.username, v_admin.role, v_doc.department_id, v_dept_name,
    'document', v_doc.id::text,
    format('Restored %s (%s) from v%s as v%s', v_doc.name, v_doc.doc_number, v_ver.version_number, v_next_version),
    jsonb_build_object('restored_from', v_ver.version_number, 'new_version', v_next_version, 'note', v_note)
  );

  RETURN v_doc;
END;
$$;

-- 6. Admin: Archive or Restore Document (never hard-delete)
CREATE OR REPLACE FUNCTION public.admin_set_document_status(
  p_document_id uuid,
  p_status text,
  p_reason text DEFAULT NULL
)
RETURNS public.documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  v_admin public.app_users;
  v_doc public.documents;
  v_dept_name text;
BEGIN
  IF NOT private.is_admin() THEN
    RAISE EXCEPTION 'Only Admin can archive or restore documents';
  END IF;
  IF p_status NOT IN ('active', 'archived') THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;

  SELECT * INTO v_admin FROM public.app_users WHERE id = auth.uid();

  UPDATE public.documents
  SET status = p_status, updated_at = now()
  WHERE id = p_document_id
  RETURNING * INTO v_doc;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document not found';
  END IF;

  IF v_doc.department_id IS NOT NULL THEN
    SELECT name INTO v_dept_name FROM public.departments WHERE id = v_doc.department_id;
  END IF;

  INSERT INTO public.audit_logs (
    action, actor_user_id, actor_username, actor_role, department_id, department_name,
    target_type, target_id, summary, details
  ) VALUES (
    CASE WHEN p_status = 'archived' THEN 'document_archive' ELSE 'document_restore' END,
    v_admin.id, v_admin.username, v_admin.role, v_doc.department_id, v_dept_name,
    'document', v_doc.id::text,
    format('%s %s (%s)', CASE WHEN p_status = 'archived' THEN 'Archived' ELSE 'Restored' END, v_doc.name, v_doc.doc_number),
    jsonb_build_object('reason', COALESCE(p_reason, ''))
  );

  RETURN v_doc;
END;
$$;

-- 7. HOD: Submit Change Request (creates REQ-YYYY-NNNN, history row, Admin notification, audit log)
CREATE OR REPLACE FUNCTION public.submit_change_request(
  p_request_type text,
  p_document_id uuid,
  p_requested_by_name text,
  p_change_description text,
  p_reason text,
  p_proposed_name text DEFAULT NULL,
  p_proposed_doc_number text DEFAULT NULL,
  p_proposed_level int DEFAULT NULL,
  p_proposed_category_id uuid DEFAULT NULL,
  p_proposed_subcategory_id uuid DEFAULT NULL,
  p_proposed_version int DEFAULT NULL,
  p_proposed_effective_date date DEFAULT NULL,
  p_proposed_revision_date date DEFAULT NULL,
  p_proposed_description text DEFAULT NULL,
  p_proposed_file_path text DEFAULT NULL,
  p_proposed_file_name text DEFAULT NULL,
  p_proposed_file_type text DEFAULT NULL,
  p_proposed_file_extension text DEFAULT NULL,
  p_proposed_file_size bigint DEFAULT NULL
)
RETURNS public.change_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  v_hod public.app_users;
  v_dept_name text;
  v_doc public.documents;
  v_req public.change_requests;
  v_code text;
  v_admin_id uuid;
BEGIN
  IF NOT private.is_hod() THEN
    RAISE EXCEPTION 'Only HOD users can submit change requests';
  END IF;

  IF NULLIF(trim(COALESCE(p_requested_by_name, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Requested By name is required';
  END IF;

  SELECT * INTO v_hod FROM public.app_users WHERE id = auth.uid();
  SELECT name INTO v_dept_name FROM public.departments WHERE id = v_hod.department_id;

  IF p_request_type IN ('edit', 'remove') THEN
    SELECT * INTO v_doc FROM public.documents WHERE id = p_document_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Target document not found';
    END IF;
    IF v_doc.level = 1 OR v_doc.department_id <> v_hod.department_id THEN
      RAISE EXCEPTION 'HOD can only submit requests for own department Levels 2-4 documents';
    END IF;
  END IF;

  IF p_request_type = 'new' THEN
    IF p_proposed_level NOT IN (2, 3, 4) THEN
      RAISE EXCEPTION 'New document requests must be Level 2, 3, or 4';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.documents
      WHERE category_id = p_proposed_category_id
        AND department_id = v_hod.department_id
        AND lower(trim(doc_number)) = lower(trim(p_proposed_doc_number))
    ) THEN
      RAISE EXCEPTION 'A document with this document number already exists in your department and category';
    END IF;
  END IF;

  v_code := format('REQ-%s-%s', to_char(now(), 'YYYY'), lpad(nextval('public.change_request_seq')::text, 4, '0'));

  INSERT INTO public.change_requests (
    request_code, request_type, department_id, document_id, status,
    requested_by_name, submitted_by_user_id,
    proposed_name, proposed_doc_number, proposed_level, proposed_category_id, proposed_subcategory_id,
    proposed_version, proposed_effective_date, proposed_revision_date, proposed_description,
    proposed_file_path, proposed_file_name, proposed_file_type, proposed_file_extension, proposed_file_size,
    change_description, reason, current_round
  ) VALUES (
    v_code, p_request_type, v_hod.department_id, p_document_id, 'pending',
    trim(p_requested_by_name), v_hod.id,
    COALESCE(NULLIF(trim(COALESCE(p_proposed_name, '')), ''), v_doc.name),
    COALESCE(NULLIF(trim(COALESCE(p_proposed_doc_number, '')), ''), v_doc.doc_number),
    COALESCE(p_proposed_level, v_doc.level),
    COALESCE(p_proposed_category_id, v_doc.category_id),
    COALESCE(p_proposed_subcategory_id, v_doc.subcategory_id),
    COALESCE(p_proposed_version, CASE WHEN p_request_type = 'edit' THEN v_doc.current_version + 1 ELSE 1 END),
    COALESCE(p_proposed_effective_date, v_doc.effective_date),
    COALESCE(p_proposed_revision_date, v_doc.revision_date),
    COALESCE(p_proposed_description, v_doc.description),
    p_proposed_file_path, p_proposed_file_name, p_proposed_file_type, p_proposed_file_extension, p_proposed_file_size,
    trim(p_change_description), trim(p_reason), 1
  )
  RETURNING * INTO v_req;

  INSERT INTO public.change_request_history (
    request_id, round_number, event_type, actor_role, actor_name, note,
    file_path, file_name, file_size, metadata_snapshot
  ) VALUES (
    v_req.id, 1, 'submitted', 'hod', trim(p_requested_by_name),
    format('%s — Reason: %s', trim(p_change_description), trim(p_reason)),
    p_proposed_file_path, p_proposed_file_name, p_proposed_file_size,
    jsonb_build_object('request_type', p_request_type, 'doc_number', v_req.proposed_doc_number, 'name', v_req.proposed_name)
  );

  SELECT id INTO v_admin_id FROM public.app_users WHERE role = 'admin' LIMIT 1;
  IF v_admin_id IS NOT NULL THEN
    INSERT INTO public.notifications (recipient_user_id, title, message, request_id)
    VALUES (
      v_admin_id,
      format('New Request %s (%s)', v_code, v_dept_name),
      format('%s (%s) submitted a %s request for %s', trim(p_requested_by_name), v_dept_name, upper(p_request_type), COALESCE(v_req.proposed_name, v_doc.name)),
      v_req.id
    );
  END IF;

  INSERT INTO public.audit_logs (
    action, actor_user_id, actor_username, actor_role, department_id, department_name, typed_name,
    target_type, target_id, summary, details
  ) VALUES (
    'request_submit', v_hod.id, v_hod.username, v_hod.role, v_hod.department_id, v_dept_name, trim(p_requested_by_name),
    'request', v_req.id::text,
    format('Submitted %s (%s) for %s', v_code, upper(p_request_type), COALESCE(v_req.proposed_name, v_doc.name)),
    jsonb_build_object('request_code', v_code, 'request_type', p_request_type)
  );

  RETURN v_req;
END;
$$;

-- 8. HOD: Edit and Resubmit a Rejected Request under the SAME Request ID
CREATE OR REPLACE FUNCTION public.resubmit_change_request(
  p_request_id uuid,
  p_requested_by_name text,
  p_change_description text,
  p_reason text,
  p_proposed_name text DEFAULT NULL,
  p_proposed_doc_number text DEFAULT NULL,
  p_proposed_level int DEFAULT NULL,
  p_proposed_category_id uuid DEFAULT NULL,
  p_proposed_subcategory_id uuid DEFAULT NULL,
  p_proposed_effective_date date DEFAULT NULL,
  p_proposed_revision_date date DEFAULT NULL,
  p_proposed_description text DEFAULT NULL,
  p_proposed_file_path text DEFAULT NULL,
  p_proposed_file_name text DEFAULT NULL,
  p_proposed_file_type text DEFAULT NULL,
  p_proposed_file_extension text DEFAULT NULL,
  p_proposed_file_size bigint DEFAULT NULL
)
RETURNS public.change_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  v_hod public.app_users;
  v_dept_name text;
  v_existing public.change_requests;
  v_updated public.change_requests;
  v_next_round int;
  v_admin_id uuid;
BEGIN
  IF NOT private.is_hod() THEN
    RAISE EXCEPTION 'Only HOD users can resubmit requests';
  END IF;

  SELECT * INTO v_hod FROM public.app_users WHERE id = auth.uid();
  SELECT * INTO v_existing FROM public.change_requests WHERE id = p_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Request not found';
  END IF;
  IF v_existing.department_id <> v_hod.department_id THEN
    RAISE EXCEPTION 'Access denied';
  END IF;
  IF v_existing.status <> 'rejected' THEN
    RAISE EXCEPTION 'Only rejected requests can be edited and resubmitted';
  END IF;

  SELECT name INTO v_dept_name FROM public.departments WHERE id = v_hod.department_id;
  v_next_round := v_existing.current_round + 1;

  UPDATE public.change_requests SET
    status = 'resubmitted',
    requested_by_name = trim(p_requested_by_name),
    proposed_name = COALESCE(NULLIF(trim(COALESCE(p_proposed_name, '')), ''), proposed_name),
    proposed_doc_number = COALESCE(NULLIF(trim(COALESCE(p_proposed_doc_number, '')), ''), proposed_doc_number),
    proposed_level = COALESCE(p_proposed_level, proposed_level),
    proposed_category_id = COALESCE(p_proposed_category_id, proposed_category_id),
    proposed_subcategory_id = COALESCE(p_proposed_subcategory_id, proposed_subcategory_id),
    proposed_effective_date = COALESCE(p_proposed_effective_date, proposed_effective_date),
    proposed_revision_date = COALESCE(p_proposed_revision_date, proposed_revision_date),
    proposed_description = COALESCE(p_proposed_description, proposed_description),
    proposed_file_path = COALESCE(p_proposed_file_path, proposed_file_path),
    proposed_file_name = COALESCE(p_proposed_file_name, proposed_file_name),
    proposed_file_type = COALESCE(p_proposed_file_type, proposed_file_type),
    proposed_file_extension = COALESCE(p_proposed_file_extension, proposed_file_extension),
    proposed_file_size = COALESCE(p_proposed_file_size, proposed_file_size),
    change_description = trim(p_change_description),
    reason = trim(p_reason),
    current_round = v_next_round,
    updated_at = now()
  WHERE id = p_request_id
  RETURNING * INTO v_updated;

  INSERT INTO public.change_request_history (
    request_id, round_number, event_type, actor_role, actor_name, note,
    file_path, file_name, file_size, metadata_snapshot
  ) VALUES (
    v_updated.id, v_next_round, 'resubmitted', 'hod', trim(p_requested_by_name),
    format('%s — Reason: %s', trim(p_change_description), trim(p_reason)),
    v_updated.proposed_file_path, v_updated.proposed_file_name, v_updated.proposed_file_size,
    jsonb_build_object('doc_number', v_updated.proposed_doc_number, 'name', v_updated.proposed_name)
  );

  SELECT id INTO v_admin_id FROM public.app_users WHERE role = 'admin' LIMIT 1;
  IF v_admin_id IS NOT NULL THEN
    INSERT INTO public.notifications (recipient_user_id, title, message, request_id)
    VALUES (
      v_admin_id,
      format('Resubmitted %s (%s)', v_updated.request_code, v_dept_name),
      format('%s (%s) resubmitted %s (Round %s)', trim(p_requested_by_name), v_dept_name, v_updated.request_code, v_next_round),
      v_updated.id
    );
  END IF;

  INSERT INTO public.audit_logs (
    action, actor_user_id, actor_username, actor_role, department_id, department_name, typed_name,
    target_type, target_id, summary, details
  ) VALUES (
    'request_resubmit', v_hod.id, v_hod.username, v_hod.role, v_hod.department_id, v_dept_name, trim(p_requested_by_name),
    'request', v_updated.id::text,
    format('Resubmitted %s (Round %s)', v_updated.request_code, v_next_round),
    jsonb_build_object('request_code', v_updated.request_code, 'round', v_next_round)
  );

  RETURN v_updated;
END;
$$;

-- 9. Admin: Approve Request (applies changes atomically, creates new version, preserves old file, notifies HOD)
CREATE OR REPLACE FUNCTION public.approve_change_request(
  p_request_id uuid,
  p_admin_comment text DEFAULT NULL
)
RETURNS public.change_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  v_admin public.app_users;
  v_req public.change_requests;
  v_doc public.documents;
  v_new_version int;
  v_dept_name text;
  v_hod_id uuid;
BEGIN
  IF NOT private.is_admin() THEN
    RAISE EXCEPTION 'Only Admin can approve requests';
  END IF;

  SELECT * INTO v_admin FROM public.app_users WHERE id = auth.uid();
  SELECT * INTO v_req FROM public.change_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Request not found';
  END IF;
  IF v_req.status NOT IN ('pending', 'resubmitted') THEN
    RAISE EXCEPTION 'Only pending or resubmitted requests can be approved';
  END IF;

  SELECT name INTO v_dept_name FROM public.departments WHERE id = v_req.department_id;

  IF v_req.request_type = 'edit' THEN
    SELECT * INTO v_doc FROM public.documents WHERE id = v_req.document_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Target document not found';
    END IF;
    v_new_version := v_doc.current_version + 1;

    UPDATE public.documents SET
      name = COALESCE(v_req.proposed_name, name),
      doc_number = COALESCE(v_req.proposed_doc_number, doc_number),
      effective_date = COALESCE(v_req.proposed_effective_date, effective_date),
      revision_date = COALESCE(v_req.proposed_revision_date, revision_date),
      description = COALESCE(v_req.proposed_description, description),
      current_version = v_new_version,
      file_path = COALESCE(v_req.proposed_file_path, file_path),
      file_name = COALESCE(v_req.proposed_file_name, file_name),
      file_type = COALESCE(v_req.proposed_file_type, file_type),
      file_extension = COALESCE(v_req.proposed_file_extension, file_extension),
      file_size = COALESCE(v_req.proposed_file_size, file_size),
      uploaded_at = now(),
      uploaded_by = format('%s (%s)', v_req.requested_by_name, v_dept_name),
      updated_at = now()
    WHERE id = v_doc.id
    RETURNING * INTO v_doc;

    INSERT INTO public.document_versions (
      document_id, version_number, file_path, file_name, file_type, file_extension, file_size,
      changed_by, changed_at, change_description, source_type, source_request_id, request_code
    ) VALUES (
      v_doc.id, v_new_version, v_doc.file_path, v_doc.file_name, v_doc.file_type, v_doc.file_extension, v_doc.file_size,
      format('%s (%s)', v_req.requested_by_name, v_dept_name), now(), v_req.change_description,
      'approved_request', v_req.id, v_req.request_code
    );

  ELSIF v_req.request_type = 'new' THEN
    INSERT INTO public.documents (
      name, doc_number, level, category_id, subcategory_id, department_id,
      current_version, effective_date, revision_date, uploaded_at, uploaded_by,
      file_path, file_name, file_type, file_extension, file_size, status, description
    ) VALUES (
      v_req.proposed_name, v_req.proposed_doc_number, v_req.proposed_level,
      v_req.proposed_category_id, v_req.proposed_subcategory_id, v_req.department_id,
      COALESCE(v_req.proposed_version, 1), v_req.proposed_effective_date, v_req.proposed_revision_date,
      now(), format('%s (%s)', v_req.requested_by_name, v_dept_name),
      v_req.proposed_file_path, v_req.proposed_file_name,
      COALESCE(v_req.proposed_file_type, 'application/octet-stream'),
      COALESCE(v_req.proposed_file_extension, ''), COALESCE(v_req.proposed_file_size, 0),
      'active', v_req.proposed_description
    )
    RETURNING * INTO v_doc;

    INSERT INTO public.document_versions (
      document_id, version_number, file_path, file_name, file_type, file_extension, file_size,
      changed_by, changed_at, change_description, source_type, source_request_id, request_code
    ) VALUES (
      v_doc.id, v_doc.current_version, v_doc.file_path, v_doc.file_name, v_doc.file_type,
      v_doc.file_extension, v_doc.file_size,
      format('%s (%s)', v_req.requested_by_name, v_dept_name), now(), v_req.change_description,
      'approved_request', v_req.id, v_req.request_code
    );

  ELSIF v_req.request_type = 'remove' THEN
    UPDATE public.documents
    SET status = 'archived', updated_at = now()
    WHERE id = v_req.document_id
    RETURNING * INTO v_doc;
  END IF;

  UPDATE public.change_requests SET
    status = 'approved',
    document_id = COALESCE(document_id, v_doc.id),
    admin_comment = NULLIF(trim(COALESCE(p_admin_comment, '')), ''),
    reviewed_by = v_admin.display_label,
    reviewed_at = now(),
    updated_at = now()
  WHERE id = p_request_id
  RETURNING * INTO v_req;

  INSERT INTO public.change_request_history (
    request_id, round_number, event_type, actor_role, actor_name, note, admin_comment,
    file_path, file_name, file_size
  ) VALUES (
    v_req.id, v_req.current_round, 'approved', 'admin', v_admin.display_label,
    format('Approved & applied (%s)', v_req.request_code),
    NULLIF(trim(COALESCE(p_admin_comment, '')), ''),
    v_req.proposed_file_path, v_req.proposed_file_name, v_req.proposed_file_size
  );

  SELECT id INTO v_hod_id FROM public.app_users WHERE role = 'hod' AND department_id = v_req.department_id LIMIT 1;
  IF v_hod_id IS NOT NULL THEN
    INSERT INTO public.notifications (recipient_user_id, title, message, request_id)
    VALUES (
      v_hod_id,
      format('Request Approved: %s', v_req.request_code),
      format('Your %s request for %s was approved and applied.%s',
        upper(v_req.request_type),
        COALESCE(v_doc.name, v_req.proposed_name),
        CASE WHEN NULLIF(trim(COALESCE(p_admin_comment, '')), '') IS NOT NULL THEN ' Note: ' || trim(p_admin_comment) ELSE '' END
      ),
      v_req.id
    );
  END IF;

  INSERT INTO public.audit_logs (
    action, actor_user_id, actor_username, actor_role, department_id, department_name, typed_name,
    target_type, target_id, summary, details
  ) VALUES (
    'request_approve', v_admin.id, v_admin.username, v_admin.role, v_req.department_id, v_dept_name, v_req.requested_by_name,
    'request', v_req.id::text,
    format('Approved %s (%s) — %s', v_req.request_code, upper(v_req.request_type), COALESCE(v_doc.name, v_req.proposed_name)),
    jsonb_build_object('request_code', v_req.request_code, 'document_id', v_doc.id, 'admin_comment', COALESCE(p_admin_comment, ''))
  );

  RETURN v_req;
END;
$$;

-- 10. Admin: Reject Request (mandatory rejection reason, notifies HOD)
CREATE OR REPLACE FUNCTION public.reject_change_request(
  p_request_id uuid,
  p_rejection_reason text,
  p_admin_comment text DEFAULT NULL
)
RETURNS public.change_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  v_admin public.app_users;
  v_req public.change_requests;
  v_dept_name text;
  v_hod_id uuid;
BEGIN
  IF NOT private.is_admin() THEN
    RAISE EXCEPTION 'Only Admin can reject requests';
  END IF;
  IF NULLIF(trim(COALESCE(p_rejection_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'A rejection reason is mandatory';
  END IF;

  SELECT * INTO v_admin FROM public.app_users WHERE id = auth.uid();
  SELECT * INTO v_req FROM public.change_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Request not found';
  END IF;
  IF v_req.status NOT IN ('pending', 'resubmitted') THEN
    RAISE EXCEPTION 'Only pending or resubmitted requests can be rejected';
  END IF;

  SELECT name INTO v_dept_name FROM public.departments WHERE id = v_req.department_id;

  UPDATE public.change_requests SET
    status = 'rejected',
    rejection_reason = trim(p_rejection_reason),
    admin_comment = NULLIF(trim(COALESCE(p_admin_comment, '')), ''),
    reviewed_by = v_admin.display_label,
    reviewed_at = now(),
    updated_at = now()
  WHERE id = p_request_id
  RETURNING * INTO v_req;

  INSERT INTO public.change_request_history (
    request_id, round_number, event_type, actor_role, actor_name,
    rejection_reason, admin_comment, file_path, file_name, file_size
  ) VALUES (
    v_req.id, v_req.current_round, 'rejected', 'admin', v_admin.display_label,
    trim(p_rejection_reason), NULLIF(trim(COALESCE(p_admin_comment, '')), ''),
    v_req.proposed_file_path, v_req.proposed_file_name, v_req.proposed_file_size
  );

  SELECT id INTO v_hod_id FROM public.app_users WHERE role = 'hod' AND department_id = v_req.department_id LIMIT 1;
  IF v_hod_id IS NOT NULL THEN
    INSERT INTO public.notifications (recipient_user_id, title, message, request_id)
    VALUES (
      v_hod_id,
      format('Request Rejected: %s', v_req.request_code),
      format('Reason: %s', trim(p_rejection_reason)),
      v_req.id
    );
  END IF;

  INSERT INTO public.audit_logs (
    action, actor_user_id, actor_username, actor_role, department_id, department_name, typed_name,
    target_type, target_id, summary, details
  ) VALUES (
    'request_reject', v_admin.id, v_admin.username, v_admin.role, v_req.department_id, v_dept_name, v_req.requested_by_name,
    'request', v_req.id::text,
    format('Rejected %s: %s', v_req.request_code, trim(p_rejection_reason)),
    jsonb_build_object('request_code', v_req.request_code, 'rejection_reason', trim(p_rejection_reason))
  );

  RETURN v_req;
END;
$$;

-- Restrict RPC execution to authenticated users only
REVOKE ALL ON FUNCTION public.set_my_view_mode(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_view_mode(text) TO authenticated;

REVOKE ALL ON FUNCTION public.record_user_login() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_user_login() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_create_document(text, text, int, uuid, uuid, uuid, date, date, text, text, text, text, text, bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_document(text, text, int, uuid, uuid, uuid, date, date, text, text, text, text, text, bigint, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_document(uuid, text, text, uuid, uuid, uuid, date, date, text, text, text, text, text, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_document(uuid, text, text, uuid, uuid, uuid, date, date, text, text, text, text, text, text, bigint) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_restore_version(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_restore_version(uuid, uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_document_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_document_status(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.submit_change_request(text, uuid, text, text, text, text, text, int, uuid, uuid, int, date, date, text, text, text, text, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_change_request(text, uuid, text, text, text, text, text, int, uuid, uuid, int, date, date, text, text, text, text, text, bigint) TO authenticated;

REVOKE ALL ON FUNCTION public.resubmit_change_request(uuid, text, text, text, text, text, int, uuid, uuid, date, date, text, text, text, text, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resubmit_change_request(uuid, text, text, text, text, text, int, uuid, uuid, date, date, text, text, text, text, text, bigint) TO authenticated;

REVOKE ALL ON FUNCTION public.approve_change_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_change_request(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.reject_change_request(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_change_request(uuid, text, text) TO authenticated;
