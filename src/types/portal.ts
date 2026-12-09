export type UserRole = 'employee' | 'hod' | 'admin';
export type ViewMode = 'grid' | 'list';
export type DocumentStatus = 'active' | 'archived';
export type RequestType = 'edit' | 'new' | 'remove';
export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'resubmitted';
export type FileCategory = 'pdf' | 'word' | 'excel' | 'image' | 'other';

export interface Department {
  id: string;
  code: string;
  name: string;
  sort_order: number;
  created_at: string;
}

export interface AppUser {
  id: string;
  username: string;
  alias_email: string;
  role: UserRole;
  department_id: string | null;
  display_label: string;
  is_active: boolean;
  view_mode: ViewMode;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  department?: Department | null;
}

export interface DocumentCategory {
  id: string;
  level: 1 | 2 | 3 | 4;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DocumentSubcategory {
  id: string;
  category_id: string;
  name: string;
  slug: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DocumentRecord {
  id: string;
  name: string;
  doc_number: string;
  level: 1 | 2 | 3 | 4;
  category_id: string;
  subcategory_id: string | null;
  department_id: string | null;
  current_version: number;
  effective_date: string | null;
  revision_date: string | null;
  uploaded_at: string;
  uploaded_by: string;
  file_path: string;
  file_name: string;
  file_type: string;
  file_extension: string;
  file_size: number;
  status: DocumentStatus;
  description: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  category?: DocumentCategory | null;
  subcategory?: DocumentSubcategory | null;
  department?: Department | null;
}

export interface DocumentVersion {
  id: string;
  document_id: string;
  version_number: number;
  file_path: string;
  file_name: string;
  file_type: string;
  file_extension: string;
  file_size: number;
  changed_by: string;
  changed_at: string;
  change_description: string;
  source_type: 'initial_upload' | 'admin_direct' | 'approved_request' | 'version_restore';
  source_request_id: string | null;
  request_code: string | null;
}

export interface ChangeRequest {
  id: string;
  request_code: string;
  request_type: RequestType;
  department_id: string;
  document_id: string | null;
  status: RequestStatus;
  requested_by_name: string;
  submitted_by_user_id: string;
  proposed_name: string | null;
  proposed_doc_number: string | null;
  proposed_level: number | null;
  proposed_category_id: string | null;
  proposed_subcategory_id: string | null;
  proposed_version: number | null;
  proposed_effective_date: string | null;
  proposed_revision_date: string | null;
  proposed_description: string | null;
  proposed_file_path: string | null;
  proposed_file_name: string | null;
  proposed_file_type: string | null;
  proposed_file_extension: string | null;
  proposed_file_size: number | null;
  change_description: string;
  reason: string;
  rejection_reason: string | null;
  admin_comment: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  current_round: number;
  created_at: string;
  updated_at: string;
  department?: Department | null;
  document?: DocumentRecord | null;
  proposed_category?: DocumentCategory | null;
  proposed_subcategory?: DocumentSubcategory | null;
}

export interface ChangeRequestHistoryItem {
  id: string;
  request_id: string;
  round_number: number;
  event_type: 'submitted' | 'rejected' | 'resubmitted' | 'approved';
  actor_role: string;
  actor_name: string;
  note: string | null;
  rejection_reason: string | null;
  admin_comment: string | null;
  file_path: string | null;
  file_name: string | null;
  file_size: number | null;
  metadata_snapshot: Record<string, unknown>;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  recipient_user_id: string;
  title: string;
  message: string;
  request_id: string | null;
  is_read: boolean;
  created_at: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  actor_user_id: string | null;
  actor_username: string;
  actor_role: string;
  department_id: string | null;
  department_name: string | null;
  typed_name: string | null;
  target_type: string | null;
  target_id: string | null;
  summary: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface SupportSettings {
  id: number;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  office_hours: string;
  notes: string;
  updated_by: string | null;
  updated_at: string;
}

export interface DocumentFilterState {
  search: string;
  fileType: 'all' | FileCategory;
  dateFrom: string;
  dateTo: string;
  version: string;
  sort: 'newest' | 'oldest' | 'name' | 'order';
  departmentId: string;
}
