CREATE INDEX IF NOT EXISTS idx_audit_logs_department_id ON public.audit_logs (department_id);
CREATE INDEX IF NOT EXISTS idx_change_requests_proposed_category ON public.change_requests (proposed_category_id);
CREATE INDEX IF NOT EXISTS idx_change_requests_proposed_subcategory ON public.change_requests (proposed_subcategory_id);
CREATE INDEX IF NOT EXISTS idx_change_requests_submitted_by ON public.change_requests (submitted_by_user_id);
CREATE INDEX IF NOT EXISTS idx_documents_department_id ON public.documents (department_id);
