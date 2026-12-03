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

export type PurchaseStatus = "draft" | "waiting_u5" | "waiting_u4" | "fully_approved" | "rejected" | "rejected_goods_held";
export type PurchaseApprovalAction = "submit" | "approve" | "reject";
export type ResolutionType =
  | "return_to_supplier"
  | "accept_under_corrected_purchase"
  | "write_off_loss"
  | "partial_return_partial_accept";
export type ResolutionStatus = "proposed" | "approved" | "rejected";
export type ReceiptStatus = "not_received" | "partly_received" | "fully_received";
export type PaymentStatus = "unpaid" | "partly_paid" | "paid";
export type OverpaidLabel = "advance" | "refund_due";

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

export type Purchase = {
  id: string;
  raw_material_id: string;
  supplier_id: string;
  quantity_kg: number;
  unit_price: number;
  purchase_location: string | null;
  purchase_date: string;
  vehicle_plate: string | null;
  transport_fee: number | null;
  transport_fee_payee: string | null;
  note: string | null;
  status: PurchaseStatus;
  corrected_from_purchase_id: string | null;
  delivery_close_proposed_at: string | null;
  delivery_close_proposed_by: string | null;
  delivery_close_proposed_reason: string | null;
  delivery_closed_at: string | null;
  delivery_closed_by: string | null;
  delivery_closed_reason: string | null;
  created_at: string;
  created_by: string | null;
};

export type PurchaseApproval = {
  id: string;
  purchase_id: string;
  approver_id: string | null;
  role: string;
  action: PurchaseApprovalAction;
  is_override: boolean;
  reason: string | null;
  created_at: string;
};

export type PurchaseResolution = {
  id: string;
  purchase_id: string;
  resolution_type: ResolutionType;
  proposed_quantity_kg: number;
  accepted_quantity_kg: number;
  corrected_purchase_id: string | null;
  reason: string;
  status: ResolutionStatus;
  returned_qty_kg: number;
  proposed_by: string | null;
  proposed_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_reason: string | null;
};

export type RmReceipt = {
  id: string;
  purchase_id: string;
  received_qty_kg: number;
  bucket: RmBucket;
  rm_movement_id: string | null;
  vehicle_plate: string | null;
  note: string | null;
  received_at: string;
  created_at: string;
  created_by: string | null;
};

export type SupplierPayment = {
  id: string;
  purchase_id: string;
  amount: number;
  reference: string | null;
  note: string | null;
  paid_at: string;
  created_at: string;
  created_by: string | null;
};

export type PurchasePayable = {
  purchase_id: string;
  supplier_id: string;
  raw_material_id: string;
  purchased_qty_kg: number;
  unit_price: number;
  status: PurchaseStatus;
  delivery_closed: boolean;
  received_qty_kg: number;
  accepted_qty_kg: number;
  amount_owed: number;
  amount_paid: number;
  balance: number;
  overpaid_amount: number;
  max_payable: number;
  receipt_status: ReceiptStatus;
  payment_status: PaymentStatus;
  overpaid_label: OverpaidLabel | null;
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
      purchases: {
        Row: Purchase;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      purchase_approvals: {
        Row: PurchaseApproval;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      purchase_resolutions: {
        Row: PurchaseResolution;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      rm_receipts: {
        Row: RmReceipt;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      supplier_payments: {
        Row: SupplierPayment;
        Insert: never;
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
      purchase_payables: {
        Row: PurchasePayable;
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
      save_purchase_draft: {
        Args: {
          p_id?: string | null;
          p_raw_material_id?: string | null;
          p_supplier_id?: string | null;
          p_quantity_kg?: number | null;
          p_unit_price?: number | null;
          p_purchase_location?: string | null;
          p_purchase_date?: string | null;
          p_vehicle_plate?: string | null;
          p_transport_fee?: number | null;
          p_transport_fee_payee?: string | null;
          p_note?: string | null;
          p_corrected_from_purchase_id?: string | null;
        };
        Returns: string;
      };
      submit_purchase: {
        Args: { p_purchase_id: string };
        Returns: undefined;
      };
      approve_purchase: {
        Args: { p_purchase_id: string; p_override_reason?: string | null };
        Returns: undefined;
      };
      reject_purchase: {
        Args: { p_purchase_id: string; p_reason: string };
        Returns: undefined;
      };
      record_rm_receipt: {
        Args: {
          p_purchase_id: string;
          p_received_qty_kg: number;
          p_vehicle_plate?: string | null;
          p_note?: string | null;
        };
        Returns: string;
      };
      propose_close_purchase_delivery: {
        Args: { p_purchase_id: string; p_reason: string };
        Returns: undefined;
      };
      close_purchase_delivery: {
        Args: { p_purchase_id: string; p_reason: string };
        Returns: undefined;
      };
      propose_resolution: {
        Args: {
          p_purchase_id: string;
          p_resolution_type: ResolutionType;
          p_proposed_quantity_kg: number;
          p_accepted_quantity_kg?: number | null;
          p_corrected_purchase_id?: string | null;
          p_reason?: string | null;
        };
        Returns: string;
      };
      approve_resolution: {
        Args: { p_resolution_id: string; p_approve: boolean; p_decision_reason: string };
        Returns: undefined;
      };
      record_supplier_return: {
        Args: {
          p_resolution_id: string;
          p_returned_qty_kg: number;
          p_vehicle_plate?: string | null;
          p_note?: string | null;
        };
        Returns: string;
      };
      record_supplier_payment: {
        Args: {
          p_purchase_id: string;
          p_amount: number;
          p_reference?: string | null;
          p_note?: string | null;
        };
        Returns: string;
      };
    };
  };
};
