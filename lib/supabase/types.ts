export type UserRole = "seller" | "production" | "formula" | "management" | "main_admin";
export type EmailStatus = "real" | "placeholder";
export type AppLanguage = "en" | "om";

export type Profile = {
  id: string;
  user_no: number;
  full_name: string;
  role: UserRole;
  username: string;
  email: string;
  email_status: EmailStatus;
  phone: string | null;
  language: AppLanguage;
  active: boolean;
  must_change_password: boolean;
  failed_attempts: number;
  locked_until: string | null;
  last_sign_in_at: string | null;
  created_at: string;
  created_by: string | null;
};

export type Setting = {
  key: string;
  value: unknown;
  description: string;
  updated_at: string;
  updated_by: string | null;
};

export type AuditLogRow = {
  id: string;
  occurred_at: string;
  user_id: string | null;
  acted_as: string | null;
  action: string;
  record_type: string;
  record_id: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  is_override: boolean;
  is_salary: boolean;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: Profile;
        Insert: Partial<Profile> & Pick<Profile, "id" | "user_no" | "full_name" | "role" | "username" | "email" | "email_status">;
        Update: Partial<Profile>;
        Relationships: [];
      };
      settings: {
        Row: Setting;
        Insert: Partial<Setting> & Pick<Setting, "key" | "value" | "description">;
        Update: Partial<Setting>;
        Relationships: [];
      };
      audit_log: {
        Row: AuditLogRow;
        Insert: Partial<AuditLogRow> & Pick<AuditLogRow, "action" | "record_type">;
        Update: Partial<AuditLogRow>;
        Relationships: [];
      };
    };
    Views: {
      audit_masked: {
        Row: AuditLogRow;
        Relationships: [];
      };
    };
    Functions: {
      get_email_for_identifier: {
        Args: { p_identifier: string };
        Returns: { profile_id: string; email: string; active: boolean; locked_until: string | null }[];
      };
      register_sign_in_attempt: {
        Args: { p_profile_id: string; p_success: boolean };
        Returns: { locked_until: string | null; failed_attempts: number }[];
      };
      log_sign_in_event: {
        Args: { p_profile_id: string; p_action: string };
        Returns: undefined;
      };
      write_audit_log: {
        Args: {
          p_action: string;
          p_record_type: string;
          p_record_id: string | null;
          p_before?: unknown;
          p_after?: unknown;
          p_reason?: string | null;
          p_is_override?: boolean;
          p_is_salary?: boolean;
        };
        Returns: string;
      };
      current_user_role: {
        Args: Record<string, never>;
        Returns: string;
      };
      acting_role: {
        Args: Record<string, never>;
        Returns: string;
      };
    };
  };
};
