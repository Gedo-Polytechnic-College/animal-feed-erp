export type UserRole = "seller" | "production" | "formula" | "management" | "main_admin" | "auditor";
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

export type FormulaVersionState = "draft" | "approved_latest" | "superseded";
export type BatchVarianceStatus = "ok" | "over_limit" | "variance_pending" | "variance_approved" | "variance_rejected";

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
  /** Set when a temporary credential is issued (MM-25); signIn() blocks sign-in once this passes. */
  temporary_credential_expires_at: string | null;
  /** Set by requestStaffEmailChange right before sending the verification link; cleared once confirmed. */
  pending_email_change_requested_by: string | null;
  /** The reason main_admin gave for a staff email change; cleared once confirmed. */
  pending_email_change_reason: string | null;
  failed_attempts: number;
  locked_until: string | null;
  last_sign_in_at: string | null;
  created_at: string;
  created_by: string | null;
  /** Phase 6 item 7, auditor only: the account deactivates itself (lazily, at sign-in) once this passes. */
  access_until: string | null;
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
  animal_category_code: string;
  animal_breed_type_code: string | null;
  animal_stage_code: string | null;
  active: boolean;
  created_at: string;
  created_by: string | null;
};

/** Phase 7B item 1: admin-editable taxonomy lookups (label_om left null
 * until a human translates it, same convention as NutrientDefinition). */
export type AnimalCategory = {
  code: string;
  label_en: string;
  label_om: string | null;
  display_order: number;
  active: boolean;
  created_at: string;
  created_by: string | null;
};

export type AnimalBreedType = {
  code: string;
  animal_category_code: string;
  label_en: string;
  label_om: string | null;
  display_order: number;
  active: boolean;
  created_at: string;
  created_by: string | null;
};

export type AnimalStage = {
  code: string;
  animal_category_code: string;
  label_en: string;
  label_om: string | null;
  display_order: number;
  active: boolean;
  created_at: string;
  created_by: string | null;
};

/** Phase 7B item 3: a missing row means no target set yet for that
 * nutrient -- never a guessed range, same "blank means unknown" rule
 * IngredientNutrient uses. */
export type ProductNutrientTarget = {
  id: string;
  product_id: string;
  nutrient_code: string;
  min_value: number | null;
  max_value: number | null;
  created_at: string;
  created_by: string | null;
  updated_at: string;
  updated_by: string | null;
};

/** Phase 4.2 item 2, bugfix (0071): products itself can never be
 * written to (0010's trigger blocks every write, for every role), so
 * this one setting lives in its own small table instead. */
export type ProductStockSetting = {
  product_id: string;
  min_stock_bags: number | null;
  updated_by: string | null;
  updated_at: string;
};

export type RawMaterial = {
  id: string;
  name: string;
  unit: string;
  active: boolean;
  notes: string | null;
  min_stock_kg: number | null;
  bag_weight_kg: number;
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
  pack_kg: number;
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
  purchase_no: number;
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
  is_override: boolean;
  override_reason: string | null;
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

export type NutrientDefinition = {
  code: string;
  label_en: string;
  label_om: string | null;
  unit: string;
  display_order: number;
  active: boolean;
  created_at: string;
  created_by: string | null;
};

export type IngredientNutrient = {
  id: string;
  raw_material_id: string;
  nutrient_code: string;
  value: number;
  created_at: string;
  created_by: string | null;
  updated_at: string;
  updated_by: string | null;
};

export type Formula = {
  id: string;
  product_id: string;
  created_at: string;
  created_by: string | null;
};

export type FormulaVersion = {
  id: string;
  formula_id: string;
  version_no: number;
  state: FormulaVersionState;
  approved_at: string | null;
  approved_by: string | null;
  approval_reason: string | null;
  superseded_at: string | null;
  superseded_by_version_id: string | null;
  created_at: string;
  created_by: string | null;
};

export type FormulaLine = {
  id: string;
  formula_version_id: string;
  raw_material_id: string;
  inclusion_percent: number;
  created_at: string;
  created_by: string | null;
};

export type CostSnapshot = {
  id: string;
  formula_version_id: string;
  raw_material_id: string;
  inclusion_percent: number;
  wac_per_kg: number | null;
  latest_price_per_kg: number | null;
  created_at: string;
};

export type RawMaterialWac = {
  raw_material_id: string;
  wac_per_kg: number | null;
  latest_price_per_kg: number | null;
};

export type ProductionWorkerName = {
  id: string;
  full_name: string;
  active: boolean;
};

export type SupplierName = {
  id: string;
  name: string;
};

export type CustomerName = {
  id: string;
  name: string;
};

export type RawMaterialName = {
  id: string;
  name: string;
  active: boolean;
  bag_weight_kg: number;
};

export type ProfileName = {
  id: string;
  full_name: string;
};

export type Batch = {
  id: string;
  product_id: string;
  formula_version_id: string;
  batch_date: string;
  bags_planned: number;
  bags_expected: number;
  bags_produced: number;
  bags_shortfall_reason: string | null;
  variance_status: BatchVarianceStatus;
  variance_decided_by: string | null;
  variance_decided_at: string | null;
  variance_comment: string | null;
  kan_daaku_used: boolean;
  kan_waliiti_maku_used: boolean;
  machine_note: string | null;
  rm_cost_total: number | null;
  labour_cost_total: number | null;
  cost_per_bag: number | null;
  leftover_kg: number;
  output_kg: number | null;
  loss_kg: number | null;
  loss_percent: number | null;
  loss_value_etb: number | null;
  loss_over_limit: boolean;
  created_at: string;
  created_by: string | null;
};

export type BatchLine = {
  id: string;
  batch_id: string;
  raw_material_id: string;
  expected_kg: number;
  actual_kg: number;
  variance_percent: number;
  out_of_variance: boolean;
  created_at: string;
};

export type BatchWorker = {
  id: string;
  batch_id: string;
  worker_id: string;
  created_at: string;
};

export type TransferStatus = "in_transit" | "confirmed" | "count_mismatch" | "cancelled";
export type TransferCaseStatus = "open" | "resolved";
export type PriceProposalStatus = "pending" | "approved" | "rejected";
export type SaleStatus = "completed" | "void_requested" | "voided";
export type SalePaymentType = "cash" | "partial" | "credit";
export type PaymentMethod = "cash" | "bank_transfer";
export type DriverPaidBy = "company" | "customer_direct";
export type VoidRequestStatus = "pending" | "approved" | "rejected";
export type ReturnCondition = "fit_for_resale" | "damaged";
export type ReturnStatus = "pending_verification" | "verified";
export type StockAdjustmentItemType = "raw_material" | "finished_goods";
export type StockAdjustmentLocation = "production_area" | "seller_warehouse";
export type QuantityUnit = "kg" | "bags";
export type StockAdjustmentStatus = "pending" | "approved" | "rejected";
export type WastageReason = "moisture_mould" | "rodents_pests" | "torn_bag" | "expired" | "other";
export type WastageStatus = "pending" | "approved" | "rejected";

export type Transfer = {
  id: string;
  status: TransferStatus;
  transfer_no: number;
  vehicle_plate: string | null;
  dispatch_at: string;
  note: string | null;
  confirmed_by: string | null;
  confirmed_at: string | null;
  cancelled_by: string | null;
  cancelled_at: string | null;
  created_at: string;
  created_by: string | null;
};

export type TransferLine = {
  id: string;
  transfer_id: string;
  product_id: string;
  bags_sent: number;
  created_at: string;
};

export type TransferCase = {
  id: string;
  transfer_id: string;
  seller_note: string;
  reported_by: string | null;
  reported_at: string;
  findings: string | null;
  findings_by: string | null;
  findings_at: string | null;
  status: TransferCaseStatus;
  decision_reason: string | null;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
};

export type PriceProposal = {
  id: string;
  customer_id: string | null;
  product_id: string;
  price_per_bag: number;
  reason: string;
  proposed_by: string | null;
  status: PriceProposalStatus;
  is_override: boolean;
  override_reason: string | null;
  decided_by: string | null;
  decided_at: string | null;
  decision_reason: string | null;
  created_at: string;
};

export type ActivePrice = {
  id: string;
  customer_id: string | null;
  product_id: string;
  price_per_bag: number;
  proposal_id: string;
  effective_from: string;
  superseded_at: string | null;
  created_at: string;
};

export type Sale = {
  id: string;
  customer_id: string;
  sale_date: string;
  payment_type: SalePaymentType;
  status: SaleStatus;
  sale_no: number;
  gov_receipt_no: string;
  total_amount: number;
  created_at: string;
  created_by: string | null;
  commission_seller_rate: number | null;
  commission_management_rate: number | null;
  commission_seller_profile_id: string | null;
  commission_management_profile_id: string | null;
};

export type CustomerOrderStatus = "open" | "fulfilled" | "cancelled";

export type CustomerOrder = {
  id: string;
  customer_id: string;
  product_id: string;
  bags: number;
  needed_by_date: string | null;
  note: string | null;
  status: CustomerOrderStatus;
  sale_id: string | null;
  cancel_reason: string | null;
  created_by: string | null;
  created_at: string;
  decided_by: string | null;
  decided_at: string | null;
};

export type WorkerAttendance = {
  id: string;
  attendance_date: string;
  worker_id: string;
  recorded_by: string | null;
  recorded_at: string;
};

export type SaleLine = {
  id: string;
  sale_id: string;
  product_id: string;
  bags: number;
  price_per_bag: number;
  line_total: number;
  created_at: string;
};

export type SalePayment = {
  id: string;
  sale_id: string;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  paid_at: string;
  created_at: string;
  created_by: string | null;
};

export type Delivery = {
  id: string;
  sale_id: string;
  destination: string | null;
  vehicle_plate: string | null;
  driver_name: string | null;
  driver_phone: string | null;
  delivery_date: string;
  note: string | null;
  driver_paid_by: DriverPaidBy | null;
  direct_payment_note: string | null;
  created_at: string;
  created_by: string | null;
};

export type TransportFee = {
  id: string;
  delivery_id: string;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  paid_at: string;
  created_at: string;
  created_by: string | null;
};

export type VoidRequest = {
  id: string;
  sale_id: string;
  reason: string;
  bags_handed_over: boolean;
  status: VoidRequestStatus;
  requested_by: string | null;
  requested_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_reason: string | null;
  is_override: boolean;
  override_reason: string | null;
  created_at: string;
};

export type Return = {
  id: string;
  void_request_id: string;
  bags_returned: number;
  condition: ReturnCondition;
  recorded_by: string | null;
  recorded_at: string;
  status: ReturnStatus;
  verified_by: string | null;
  verified_at: string | null;
  loss_amount: number | null;
  created_at: string;
};

export type Refund = {
  id: string;
  void_request_id: string;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  created_at: string;
  created_by: string | null;
};

export type StockAdjustment = {
  id: string;
  item_type: StockAdjustmentItemType;
  raw_material_id: string | null;
  product_id: string | null;
  location: StockAdjustmentLocation | null;
  system_quantity_at_request: number;
  counted_quantity: number;
  entered_quantity: number | null;
  entered_unit: QuantityUnit | null;
  reason: string;
  count_note: string;
  status: StockAdjustmentStatus;
  requested_by: string | null;
  requested_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_reason: string | null;
  posted_delta: number | null;
  valued_amount: number | null;
  is_override: boolean;
  override_reason: string | null;
  created_at: string;
};

export type WastageRecord = {
  id: string;
  item_type: StockAdjustmentItemType;
  raw_material_id: string | null;
  product_id: string | null;
  location: StockAdjustmentLocation | null;
  quantity: number;
  entered_quantity: number | null;
  entered_unit: QuantityUnit | null;
  reason: WastageReason;
  note: string | null;
  status: WastageStatus;
  requested_by: string | null;
  requested_at: string;
  wastage_date: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_reason: string | null;
  valued_amount: number | null;
  is_override: boolean;
  override_reason: string | null;
  created_at: string;
};

export type SaleBalance = {
  sale_id: string;
  customer_id: string;
  sale_date: string;
  status: SaleStatus;
  total_amount: number;
  paid_amount: number;
  balance: number;
  refund_due: number;
  days_outstanding: number;
};

export type CustomerBalance = {
  customer_id: string;
  balance: number;
  max_days_outstanding: number | null;
  oldest_unpaid_sale_date: string | null;
};

export type Message = {
  id: string;
  sender_id: string;
  parent_message_id: string | null;
  body: string;
  created_at: string;
};

export type MessageRecipient = {
  id: string;
  message_id: string;
  recipient_id: string;
  read_at: string | null;
};

export type NotificationType = "message" | "waiting_for_me" | "low_stock" | "batch_over_limit" | "request_decided";

export type Notification = {
  id: string;
  recipient_id: string;
  type: NotificationType;
  reference_type: string;
  reference_id: string;
  read_at: string | null;
  created_at: string;
};

export type CommissionBeneficiaryType = "worker" | "profile";
export type PaymentOrExpenseMethod = "cash" | "bank_transfer";
export type ExpenseCategory = "electricity_water" | "rent" | "machine_maintenance" | "fuel_transport";
export type CapitalMovementType = "contribution" | "withdrawal" | "loan";

export type CommissionPayment = {
  id: string;
  beneficiary_type: CommissionBeneficiaryType;
  worker_id: string | null;
  profile_id: string | null;
  amount: number;
  period_start: string;
  period_end: string;
  method: PaymentOrExpenseMethod;
  reference: string | null;
  note: string | null;
  payment_no: number;
  created_at: string;
  created_by: string | null;
};

export type Expense = {
  id: string;
  category: ExpenseCategory;
  amount: number;
  expense_date: string;
  method: PaymentOrExpenseMethod;
  reference: string | null;
  description: string | null;
  expense_no: number;
  created_at: string;
  created_by: string | null;
};

export type CapitalMovement = {
  id: string;
  movement_type: CapitalMovementType;
  amount: number;
  movement_date: string;
  note: string | null;
  movement_no: number;
  created_at: string;
  created_by: string | null;
};

export type OpeningBalance = {
  id: string;
  line_item: string;
  amount: number;
  as_of_date: string;
  note: string | null;
  created_at: string;
  created_by: string | null;
};

export type CommissionAccrual = {
  beneficiary_type: CommissionBeneficiaryType;
  beneficiary_id: string;
  batch_date: string;
  amount: number;
};

export type CommissionOwed = {
  beneficiary_type: CommissionBeneficiaryType;
  beneficiary_id: string;
  accrued: number;
  paid: number;
  owed: number;
};

export type CashBankMovement = {
  category: string;
  amount: number;
  method: PaymentOrExpenseMethod | null;
  reference: string | null;
  movement_date: string;
  reference_type: string;
  reference_id: string;
  created_at: string;
  created_by: string | null;
};

export type FgOverheadAllocation = {
  month_start: string;
  month_end: string;
  bags_produced: number;
  total_overhead: number;
  overhead_per_bag: number | null;
  remaining_overhead: number;
  sold_overhead: number;
  other_overhead: number;
};

export type BalanceSheetAsOf = {
  cash_and_bank: number;
  customer_receivables: number;
  raw_material_inventory: number;
  finished_goods_inventory: number;
  total_assets: number;
  accounts_payable: number;
  commission_payable: number;
  refund_payable: number;
  loans_outstanding: number;
  vat_payable: number;
  total_liabilities: number;
  capital_equity: number;
  retained_earnings: number;
  opening_balance_equity: number;
  total_equity: number;
  opening_balances_set: boolean;
};

export type IncomeStatement = {
  revenue: number;
  vat_collected: number;
  cogs_rm_labour: number;
  cogs_overhead: number;
  unallocated_overhead: number;
  cogs_reversal: number;
  loss_on_damaged_returns: number;
  stock_adjustment_net: number;
  wastage_loss: number;
  production_loss_unabsorbed: number;
  sales_commission: number;
  net_income: number;
};

export type CashFlowStatementLine = {
  category: string;
  activity_type: "operating" | "financing";
  total_amount: number;
};

export type ProfitByProductLine = {
  product_id: string;
  product_name: string;
  revenue: number;
  cogs_rm_labour: number;
  cogs_overhead: number;
  gross_profit: number;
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
      animal_categories: {
        Row: AnimalCategory;
        Insert: Partial<AnimalCategory> & Pick<AnimalCategory, "code" | "label_en" | "display_order">;
        Update: Partial<AnimalCategory>;
        Relationships: [];
      };
      animal_breed_types: {
        Row: AnimalBreedType;
        Insert: Partial<AnimalBreedType> & Pick<AnimalBreedType, "code" | "animal_category_code" | "label_en" | "display_order">;
        Update: Partial<AnimalBreedType>;
        Relationships: [];
      };
      animal_stages: {
        Row: AnimalStage;
        Insert: Partial<AnimalStage> & Pick<AnimalStage, "code" | "animal_category_code" | "label_en" | "display_order">;
        Update: Partial<AnimalStage>;
        Relationships: [];
      };
      product_nutrient_targets: {
        Row: ProductNutrientTarget;
        Insert: Partial<ProductNutrientTarget> & Pick<ProductNutrientTarget, "product_id" | "nutrient_code">;
        Update: Partial<ProductNutrientTarget>;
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
      worker_attendance: {
        Row: WorkerAttendance;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      customer_orders: {
        Row: CustomerOrder;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      product_stock_settings: {
        Row: ProductStockSetting;
        Insert: never;
        Update: never;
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
      nutrient_definitions: {
        Row: NutrientDefinition;
        Insert: Partial<NutrientDefinition> & Pick<NutrientDefinition, "code" | "label_en" | "unit" | "display_order">;
        Update: Partial<NutrientDefinition>;
        Relationships: [];
      };
      ingredient_nutrients: {
        Row: IngredientNutrient;
        Insert: Partial<IngredientNutrient> & Pick<IngredientNutrient, "raw_material_id" | "nutrient_code" | "value">;
        Update: Partial<IngredientNutrient>;
        Relationships: [];
      };
      formulas: {
        Row: Formula;
        Insert: Partial<Formula> & Pick<Formula, "product_id">;
        Update: never;
        Relationships: [];
      };
      formula_versions: {
        Row: FormulaVersion;
        Insert: Partial<FormulaVersion> & Pick<FormulaVersion, "formula_id" | "version_no" | "state">;
        Update: never;
        Relationships: [];
      };
      formula_lines: {
        Row: FormulaLine;
        Insert: Partial<FormulaLine> & Pick<FormulaLine, "formula_version_id" | "raw_material_id" | "inclusion_percent">;
        Update: Partial<FormulaLine>;
        Relationships: [];
      };
      cost_snapshots: {
        Row: CostSnapshot;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      batches: {
        Row: Batch;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      batch_lines: {
        Row: BatchLine;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      batch_workers: {
        Row: BatchWorker;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      transfers: {
        Row: Transfer;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      transfer_lines: {
        Row: TransferLine;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      transfer_cases: {
        Row: TransferCase;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      price_proposals: {
        Row: PriceProposal;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      active_prices: {
        Row: ActivePrice;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      sales: {
        Row: Sale;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      sale_lines: {
        Row: SaleLine;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      sale_payments: {
        Row: SalePayment;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      deliveries: {
        Row: Delivery;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      transport_fees: {
        Row: TransportFee;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      void_requests: {
        Row: VoidRequest;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      returns: {
        Row: Return;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      refunds: {
        Row: Refund;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      stock_adjustments: {
        Row: StockAdjustment;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      wastage_records: {
        Row: WastageRecord;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      messages: {
        Row: Message;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      message_recipients: {
        Row: MessageRecipient;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      notifications: {
        Row: Notification;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      commission_payments: {
        Row: CommissionPayment;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      expenses: {
        Row: Expense;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      capital_movements: {
        Row: CapitalMovement;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      opening_balances: {
        Row: OpeningBalance;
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
      commission_accrual: {
        Row: CommissionAccrual;
        Relationships: [];
      };
      commission_owed: {
        Row: CommissionOwed;
        Relationships: [];
      };
      cash_bank_movements: {
        Row: CashBankMovement;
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
      production_worker_names: {
        Row: ProductionWorkerName;
        Relationships: [];
      };
      raw_material_wac: {
        Row: RawMaterialWac;
        Relationships: [];
      };
      sale_balances: {
        Row: SaleBalance;
        Relationships: [];
      };
      customer_balances: {
        Row: CustomerBalance;
        Relationships: [];
      };
      supplier_names: {
        Row: SupplierName;
        Relationships: [];
      };
      customer_names: {
        Row: CustomerName;
        Relationships: [];
      };
      raw_material_names: {
        Row: RawMaterialName;
        Relationships: [];
      };
      profile_names: {
        Row: ProfileName;
        Relationships: [];
      };
    };
    Functions: {
      get_email_for_identifier: {
        Args: { p_identifier: string };
        Returns: { profile_id: string; email: string; active: boolean; locked_until: string | null }[];
      };
      expire_auditor_access: {
        Args: Record<string, never>;
        Returns: undefined;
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
      log_customer_audit: {
        Args: { p_action: string; p_record_id: string; p_after?: unknown };
        Returns: undefined;
      };
      log_raw_material_audit: {
        Args: { p_action: string; p_record_id: string; p_after?: unknown };
        Returns: undefined;
      };
      log_supplier_audit: {
        Args: { p_action: string; p_record_id: string; p_after?: unknown };
        Returns: undefined;
      };
      log_worker_audit: {
        Args: { p_action: string; p_record_id: string; p_after?: unknown };
        Returns: undefined;
      };
      log_profile_audit: {
        Args: { p_action: string; p_record_id: string; p_after?: unknown; p_reason?: string | null };
        Returns: undefined;
      };
      log_settings_audit: {
        Args: { p_after: unknown };
        Returns: undefined;
      };
      log_formula_audit: {
        Args: { p_action: string; p_record_id: string; p_after?: unknown };
        Returns: undefined;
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
          p_unit_cost?: number | null;
          p_fg_unit_cost?: number | null;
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
      approve_version: {
        Args: { p_formula_version_id: string; p_override_reason?: string | null };
        Returns: undefined;
      };
      save_batch: {
        Args: {
          p_product_id: string;
          p_batch_date: string | null;
          p_bags_planned: number;
          p_lines: { raw_material_id: string; actual_kg: number }[];
          p_bags_produced: number;
          p_kan_daaku_used?: boolean;
          p_kan_waliiti_maku_used?: boolean;
          p_machine_note?: string | null;
          p_bags_shortfall_reason?: string | null;
          p_leftover_kg?: number;
        };
        Returns: string;
      };
      set_daily_attendance: {
        Args: { p_date: string; p_worker_ids: string[] | null };
        Returns: undefined;
      };
      send_transfer: {
        Args: {
          p_lines: { product_id: string; bags_sent: number }[];
          p_vehicle_plate?: string | null;
          p_dispatch_at?: string | null;
          p_note?: string | null;
        };
        Returns: string;
      };
      confirm_transfer_receipt: {
        Args: { p_transfer_id: string; p_matches: boolean; p_mismatch_note?: string | null };
        Returns: undefined;
      };
      add_transfer_findings: {
        Args: { p_transfer_case_id: string; p_findings: string };
        Returns: undefined;
      };
      decide_transfer_case: {
        Args: { p_transfer_case_id: string; p_decision_reason: string };
        Returns: undefined;
      };
      propose_price: {
        Args: { p_product_id: string; p_price_per_bag: number; p_reason: string; p_customer_id?: string | null };
        Returns: string;
      };
      decide_price_proposal: {
        Args: {
          p_proposal_id: string;
          p_approved: boolean;
          p_decision_reason?: string | null;
          p_override_reason?: string | null;
        };
        Returns: undefined;
      };
      save_sale: {
        Args: {
          p_customer_id: string;
          p_lines: { product_id: string; bags: number }[];
          p_payment_type: SalePaymentType;
          p_sale_date?: string | null;
          p_amount_received?: number | null;
          p_payment_method?: PaymentMethod | null;
          p_payment_reference?: string | null;
          p_delivery_destination?: string | null;
          p_delivery_vehicle_plate?: string | null;
          p_delivery_driver_name?: string | null;
          p_delivery_driver_phone?: string | null;
          p_delivery_date?: string | null;
          p_delivery_note?: string | null;
          p_driver_paid_by?: DriverPaidBy | null;
          p_direct_payment_note?: string | null;
          p_transport_fee_amount?: number | null;
          p_transport_fee_method?: PaymentMethod | null;
          p_transport_fee_reference?: string | null;
          p_gov_receipt_no?: string | null;
        };
        Returns: string;
      };
      receive_payment: {
        Args: {
          p_sale_id: string;
          p_amount: number;
          p_method: PaymentMethod;
          p_reference?: string | null;
          p_note?: string | null;
        };
        Returns: string;
      };
      request_void: {
        Args: { p_sale_id: string; p_reason: string; p_bags_handed_over: boolean };
        Returns: string;
      };
      decide_void: {
        Args: {
          p_void_request_id: string;
          p_approved: boolean;
          p_decision_reason: string;
          p_override_reason?: string | null;
        };
        Returns: undefined;
      };
      record_physical_return: {
        Args: { p_void_request_id: string; p_bags_returned: number; p_condition: ReturnCondition };
        Returns: string;
      };
      verify_return: {
        Args: { p_return_id: string };
        Returns: undefined;
      };
      record_refund: {
        Args: {
          p_void_request_id: string;
          p_amount: number;
          p_method: PaymentMethod;
          p_reference?: string | null;
          p_note?: string | null;
        };
        Returns: string;
      };
      request_stock_adjustment: {
        Args: {
          p_item_type: StockAdjustmentItemType;
          p_counted_quantity: number;
          p_unit: QuantityUnit;
          p_reason: string;
          p_count_note: string;
          p_raw_material_id?: string | null;
          p_product_id?: string | null;
          p_location?: StockAdjustmentLocation | null;
        };
        Returns: string;
      };
      approve_adjustment: {
        Args: { p_adjustment_id: string; p_approved: boolean; p_decision_reason: string };
        Returns: undefined;
      };
      request_wastage: {
        Args: {
          p_item_type: StockAdjustmentItemType;
          p_quantity: number;
          p_unit: QuantityUnit;
          p_reason: WastageReason;
          p_note?: string | null;
          p_raw_material_id?: string | null;
          p_product_id?: string | null;
          p_location?: StockAdjustmentLocation | null;
        };
        Returns: string;
      };
      decide_wastage: {
        Args: { p_wastage_id: string; p_approved: boolean; p_decision_reason: string };
        Returns: undefined;
      };
      create_product: {
        Args: {
          p_name: string;
          p_description_key: string;
          p_pack_kg: number;
          p_animal_category_code: string;
          p_animal_breed_type_code?: string | null;
          p_animal_stage_code?: string | null;
        };
        Returns: string;
      };
      update_product: {
        Args: {
          p_product_id: string;
          p_name: string;
          p_description_key: string;
          p_pack_kg: number;
          p_animal_category_code: string;
          p_animal_breed_type_code?: string | null;
          p_animal_stage_code?: string | null;
        };
        Returns: undefined;
      };
      set_product_active: {
        Args: { p_product_id: string; p_active: boolean };
        Returns: undefined;
      };
      set_minimum_stock_level: {
        Args: { p_entity_type: "raw_material" | "product"; p_entity_id: string; p_minimum: number | null };
        Returns: undefined;
      };
      set_raw_material_bag_weight: {
        Args: { p_raw_material_id: string; p_bag_weight_kg: number };
        Returns: undefined;
      };
      record_commission_payment: {
        Args: {
          p_beneficiary_type: "worker" | "profile";
          p_beneficiary_id: string;
          p_amount: number;
          p_period_start: string;
          p_period_end: string;
          p_method: "cash" | "bank_transfer";
          p_reference?: string | null;
          p_note?: string | null;
        };
        Returns: string;
      };
      record_expense: {
        Args: {
          p_category: "electricity_water" | "rent" | "machine_maintenance" | "fuel_transport";
          p_amount: number;
          p_expense_date: string;
          p_method: "cash" | "bank_transfer";
          p_reference?: string | null;
          p_description?: string | null;
        };
        Returns: string;
      };
      record_capital_movement: {
        Args: {
          p_movement_type: "contribution" | "withdrawal" | "loan";
          p_amount: number;
          p_movement_date: string;
          p_note?: string | null;
        };
        Returns: string;
      };
      record_opening_balance: {
        Args: { p_line_item: string; p_amount: number; p_as_of_date: string; p_note?: string | null };
        Returns: string;
      };
      create_customer_order: {
        Args: {
          p_customer_id: string;
          p_product_id: string;
          p_bags: number;
          p_needed_by_date?: string | null;
          p_note?: string | null;
        };
        Returns: string;
      };
      cancel_customer_order: {
        Args: { p_order_id: string; p_reason: string };
        Returns: undefined;
      };
      fulfill_customer_order: {
        Args: { p_order_id: string; p_sale_id: string };
        Returns: undefined;
      };
      send_message: {
        Args: { p_body: string; p_recipient_ids: string[]; p_parent_message_id?: string | null };
        Returns: string;
      };
      mark_message_read: {
        Args: { p_message_id: string };
        Returns: undefined;
      };
      mark_notification_read: {
        Args: { p_notification_id: string };
        Returns: undefined;
      };
      get_main_admin_id: {
        Args: Record<string, never>;
        Returns: string | null;
      };
      ethiopian_month_bounds: {
        Args: { p_date: string };
        Returns: { month_start: string; month_end: string }[];
      };
      fg_overhead_allocation: {
        Args: {
          p_sold_period_start: string | null;
          p_sold_period_end: string | null;
          p_as_of_date: string;
        };
        Returns: {
          month_start: string;
          month_end: string;
          bags_produced: number;
          total_overhead: number;
          overhead_per_bag: number | null;
          remaining_overhead: number;
          sold_overhead: number;
          other_overhead: number;
          wastage_overhead: number;
          adjustment_overhead: number;
        }[];
      };
      balance_sheet_as_of: {
        Args: { p_as_of_date: string };
        Returns: {
          cash_and_bank: number;
          customer_receivables: number;
          raw_material_inventory: number;
          finished_goods_inventory: number;
          total_assets: number;
          accounts_payable: number;
          commission_payable: number;
          refund_payable: number;
          loans_outstanding: number;
          vat_payable: number;
          total_liabilities: number;
          capital_equity: number;
          retained_earnings: number;
          opening_balance_equity: number;
          total_equity: number;
          opening_balances_set: boolean;
        }[];
      };
      income_statement: {
        Args: {
          p_period_start: string;
          p_period_end: string;
          p_cogs_overhead_override?: number | null;
          p_unallocated_overhead_override?: number | null;
          p_wastage_overhead_override?: number | null;
          p_adjustment_overhead_override?: number | null;
        };
        Returns: {
          revenue: number;
          vat_collected: number;
          cogs_rm_labour: number;
          cogs_overhead: number;
          unallocated_overhead: number;
          cogs_reversal: number;
          loss_on_damaged_returns: number;
          stock_adjustment_net: number;
          wastage_loss: number;
          production_loss_unabsorbed: number;
          sales_commission: number;
          net_income: number;
        }[];
      };
      net_income: {
        Args: {
          p_period_start: string | null;
          p_period_end: string | null;
          p_cogs_overhead_override?: number | null;
          p_unallocated_overhead_override?: number | null;
          p_wastage_overhead_override?: number | null;
          p_adjustment_overhead_override?: number | null;
        };
        Returns: number;
      };
      cash_flow_statement: {
        Args: { p_period_start: string; p_period_end: string };
        Returns: { category: string; activity_type: "operating" | "financing"; total_amount: number }[];
      };
      profit_by_product: {
        Args: { p_period_start: string; p_period_end: string };
        Returns: {
          product_id: string;
          product_name: string;
          revenue: number;
          cogs_rm_labour: number;
          cogs_overhead: number;
          gross_profit: number;
        }[];
      };
    };
  };
};
