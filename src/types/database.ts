// Hand-written row types mirroring supabase/migrations/0001_init.sql.
// When the schema evolves, keep this file in sync (or regenerate with the
// Supabase CLI and adapt imports).

export type AppRole = 'employee' | 'manager' | 'admin';
export type MemberStatus = 'active' | 'suspended';
export type ScheduleStatus = 'draft' | 'published';
export type ChangeRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type AssignmentSource = 'manager' | 'ai' | 'system';
export type InviteRole = 'employee' | 'manager';

export interface Organization {
  id: string;
  name: string;
  owner_id: string;
  created_at: string;
  updated_at: string;
}

export interface UserProfile {
  id: string;
  email: string | null;
  full_name: string;
  phone: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrganizationMember {
  id: string;
  organization_id: string;
  user_id: string;
  role: AppRole;
  status: MemberStatus;
  joined_at: string;
  organization?: Organization | null;
}

export interface Department {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
}

export interface ManagerPermission {
  id: string;
  organization_id: string;
  member_id: string;
  can_manage_scheduling: boolean;
  can_approve_requests: boolean;
  can_manage_employees: boolean;
  can_view_audit_logs: boolean;
  authorized_department_ids: string[];
}

export interface Employee {
  id: string;
  organization_id: string;
  user_id: string;
  department_id: string;
  employee_code: string | null;
  job_title: string | null;
  joined_date: string | null;
  is_active: boolean;
  profile?: { full_name: string } | null;
  department?: Department | null;
}

export interface Invitation {
  id: string;
  organization_id: string;
  code: string;
  role: InviteRole;
  department_id: string | null;
  invited_by: string | null;
  max_uses: number;
  uses: number;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
  department?: Department | null;
}

export interface StaffingRequirement {
  id: string;
  organization_id: string;
  department_id: string;
  day_of_week: number;
  min_staff: number;
}

export interface Schedule {
  id: string;
  organization_id: string;
  department_id: string;
  week_start_date: string;
  status: ScheduleStatus;
  published_at: string | null;
  published_by: string | null;
  created_by: string | null;
}

export interface HolidayAssignment {
  id: string;
  schedule_id: string;
  organization_id: string;
  employee_id: string;
  day_of_week: number;
  source: AssignmentSource;
  note: string | null;
}

export interface HolidayChangeRequestEmployee {
  id: string;
  profile?: { full_name: string } | null;
  department?: { name: string } | null;
}

export interface HolidayChangeRequest {
  id: string;
  organization_id: string;
  employee_id: string;
  week_start_date: string;
  current_day: number;
  requested_day: number;
  reason: string;
  status: ChangeRequestStatus;
  staffing_check: unknown;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  created_at: string;
  employee?: HolidayChangeRequestEmployee | null;
}

export interface AppNotification {
  id: string;
  user_id: string;
  organization_id: string | null;
  title: string;
  body: string;
  type: string;
  data: Record<string, unknown>;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface ValidationResultIssue {
  type: string;
  message: string;
  day_of_week?: number;
  employee_id?: string;
  required?: number;
  available?: number;
}

export interface ValidationResult {
  ok: boolean;
  errors: ValidationResultIssue[];
  warnings: ValidationResultIssue[];
}

export interface InviteCodeCheck {
  valid: boolean;
  organization_name: string;
  role: InviteRole;
}
