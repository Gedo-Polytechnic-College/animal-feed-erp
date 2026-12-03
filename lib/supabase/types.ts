export type UserRole = "seller" | "production" | "formula" | "management" | "main_admin";
export type EmailStatus = "real" | "placeholder";
export type AppLanguage = "en" | "om";

export type RmBucket = "available" | "restricted";
export type FgLocation =
  | "production_area"
  | "in_transit"
  | "seller_warehouse"
  | "under_investigation"
  | "held_not_available";
export type RmMovementType =
  | "opening_stock"
  | "receipt_restricted"
  | "receipt_available"
  | "release"
  | "consumption"
  | "adjustment"
  | "return_to_supplier";
export type FgMovementType =
  | "opening_stock"
  | "production"
  | "transfer_out"
  | "transfer_in"
  | "shortage"
  | "excess"
  | "sale"
  | "return"
  | "adjustment";
export type CustomerType = "individual" | "business";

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

export type Product = {
  id: string;
  name: string;
  description_key: string;
  pack_kg: number;
  display_order: number;
  created_at: string;
  created_by: string | null;
};

export type RawMaterial = {
  id: string;
  name: string;
  unit: string;
  active: boolean;
  notes: string | null;
  created_at: string;
  created_by: string | null;
};

export type Supplier = {
  id: string;
  name: string;
  phone: string | null;
  town: string | null;
  kebele: string | null;
  contact_person: string | null;
  notes: string | null;
  active: boolean;
  created_at: string;
  created_by: string | null;
};

export type Customer = {
  id: string;
  name: string;
  phone: string | null;
  town: string | null;
  kebele: string | null;
  type: CustomerType;
  notes: string | null;
  active: boolean;
  created_at: string;
  created_by: string | null;
};

export type Worker = {
  id: string;
  full_name: string;
  phone: string | null;
  active: boolean;
  created_at: string;
  created_by: string | null;
};

export type WorkerPay = {
  id: string;
  worker_id: string;
  monthly_rate: number | null;
  effective_from: string;
  notes: string | null;
  created_at: string;
  created_by: string | null;
};

export type RmMovement = {
  id: string;
  raw_material_id: string;
  bucket: RmBucket;
  movement_type: RmMovementType;
  quantity_kg: number;
  reference_type: string | null;
  reference_id: string | null;
  note: string | null;
  occurred_at: string;
  created_at: string;
  created_by: string | null;
};

export type FgMovement = {
  id: string;
  product_id: string;
  location: FgLocation;
  movement_type: FgMovementType;
  quantity_bags: number;
  reference_type: string | null;
  reference_id: string | null;
  note: string | null;
  occurred_at: string;
  created_at: string;
  created_by: string | null;
};

export type RmStockSummary = {
  raw_material_id: string;
  raw_material_name: string;
  available_kg: number;
  restricted_kg: number;
  total_kg: number;
};

export type FgStockSummary = {
  product_id: string;
  product_name: string;
  production_area_bags: number;
  in_transit_bags: number;
  seller_warehouse_bags: number;
  under_investigation_bags: number;
  held_not_available_bags: number;
  total_bags: number;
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
      products: {
        Row: Product;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      raw_materials: {
        Row: RawMaterial;
        Insert: Partial<RawMaterial> & Pick<RawMaterial, "name">;
        Update: Partial<RawMaterial>;
        Relationships: [];
      };
      suppliers: {
        Row: Supplier;
        Insert: Partial<Supplier> & Pick<Supplier, "name">;
        Update: Partial<Supplier>;
        Relationships: [];
      };
      customers: {
        Row: Customer;
        Insert: Partial<Customer> & Pick<Customer, "name">;
        Update: Partial<Customer>;
        Relationships: [];
      };
      workers: {
        Row: Worker;
        Insert: Partial<Worker> & Pick<Worker, "full_name">;
        Update: Partial<Worker>;
        Relationships: [];
      };
      worker_pay: {
        Row: WorkerPay;
        Insert: Partial<WorkerPay> & Pick<WorkerPay, "worker_id">;
        Update: Partial<WorkerPay>;
        Relationships: [];
      };
      rm_movements: {
        Row: RmMovement;
        Insert: Partial<RmMovement> & Pick<RmMovement, "raw_material_id" | "bucket" | "movement_type" | "quantity_kg">;
        Update: never;
        Relationships: [];
      };
      fg_movements: {
        Row: FgMovement;
        Insert: Partial<FgMovement> & Pick<FgMovement, "product_id" | "location" | "movement_type" | "quantity_bags">;
        Update: never;
        Relationships: [];
      };
    };
    Views: {
      audit_masked: {
        Row: AuditLogRow;
        Relationships: [];
      };
      rm_stock_summary: {
        Row: RmStockSummary;
        Relationships: [];
      };
      fg_stock_summary: {
        Row: FgStockSummary;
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
      record_opening_stock: {
        Args: {
          p_ledger: "raw_material" | "finished_good";
          p_raw_material_id?: string | null;
          p_bucket?: RmBucket | null;
          p_product_id?: string | null;
          p_location?: FgLocation | null;
          p_quantity: number;
          p_note?: string | null;
        };
        Returns: string;
      };
    };
  };
};
