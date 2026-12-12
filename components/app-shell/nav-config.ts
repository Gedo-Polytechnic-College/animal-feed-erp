import type { UserRole } from "@/lib/supabase/types";
import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  ShoppingCart,
  Users,
  Wallet,
  Truck,
  BarChart3,
  MessageSquare,
  Boxes,
  PackageCheck,
  Factory,
  ArrowLeftRight,
  SlidersHorizontal,
  FlaskConical,
  Beaker,
  Scale,
  Calculator,
  Leaf,
  History,
  ClipboardList,
  Building2,
  Tag,
  ScrollText,
  GitPullRequestArrow,
  Banknote,
  Coins,
  Landmark,
  PiggyBank,
  FileBarChart,
  ShieldCheck,
  UserCog,
  Settings,
  ClipboardCheck,
  CalendarCheck,
  Gauge,
  Inbox,
  Trash2,
  Package,
  Target,
} from "lucide-react";

export interface NavItem {
  href: string;
  labelKey: string;
  icon: LucideIcon;
}

/** Spec section 3, "Main menu" column, in the order listed there. */
export const ROLE_NAV_ITEMS: Record<UserRole, NavItem[]> = {
  seller: [
    { href: "/dashboard", labelKey: "navigationGeneral.dashboard", icon: LayoutDashboard },
    { href: "/sales/new", labelKey: "menuSeller.newSale", icon: ShoppingCart },
    { href: "/sales", labelKey: "menuSeller.salesHistory", icon: History },
    { href: "/customers", labelKey: "menuSeller.customers", icon: Users },
    { href: "/customers/debts", labelKey: "menuSeller.customerDebts", icon: Wallet },
    { href: "/stock", labelKey: "menuSeller.stock", icon: Boxes },
    { href: "/transfers/incoming", labelKey: "menuSeller.incomingTransfers", icon: Truck },
    { href: "/orders", labelKey: "menuSeller.customerOrders", icon: ClipboardCheck },
    { href: "/stock-adjustments", labelKey: "menuSeller.stockAdjustments", icon: SlidersHorizontal },
    { href: "/wastage", labelKey: "menuSeller.wastage", icon: Trash2 },
    { href: "/reports", labelKey: "navigationGeneral.reports", icon: BarChart3 },
    { href: "/messages", labelKey: "navigationGeneral.messages", icon: MessageSquare },
  ],
  production: [
    { href: "/dashboard", labelKey: "navigationGeneral.dashboard", icon: LayoutDashboard },
    { href: "/raw-materials/receipts", labelKey: "menuProduction.receipts", icon: PackageCheck },
    { href: "/production/attendance", labelKey: "menuProduction.todaysWorkers", icon: CalendarCheck },
    { href: "/production/batches", labelKey: "menuProduction.productionBatches", icon: Factory },
    { href: "/transfers", labelKey: "menuProduction.transfers", icon: ArrowLeftRight },
    { href: "/raw-materials/stock", labelKey: "menuProduction.rawMaterialStock", icon: Boxes },
    { href: "/finished-goods", labelKey: "menuProduction.finishedGoods", icon: Boxes },
    { href: "/orders", labelKey: "menuSeller.customerOrders", icon: ClipboardCheck },
    { href: "/stock-adjustments", labelKey: "menuProduction.stockAdjustments", icon: SlidersHorizontal },
    { href: "/wastage", labelKey: "menuProduction.wastage", icon: Trash2 },
    { href: "/reports", labelKey: "navigationGeneral.reports", icon: BarChart3 },
    { href: "/messages", labelKey: "navigationGeneral.messages", icon: MessageSquare },
  ],
  formula: [
    { href: "/dashboard", labelKey: "navigationGeneral.dashboard", icon: LayoutDashboard },
    { href: "/formulas", labelKey: "menuFormulaManager.formulas", icon: FlaskConical },
    { href: "/formulas/builder", labelKey: "menuFormulaManager.formulaBuilder", icon: Beaker },
    { href: "/ingredients", labelKey: "menuFormulaManager.ingredientLibrary", icon: Leaf },
    { href: "/formulas/batch-scaling", labelKey: "menuFormulaManager.batchScaling", icon: Scale },
    { href: "/formulas/cost-analysis", labelKey: "menuFormulaManager.costAnalysis", icon: Calculator },
    { href: "/formulas/nutrition", labelKey: "menuFormulaManager.nutrition", icon: Leaf },
    { href: "/formulas/nutrient-targets", labelKey: "app.nutrientTargetsTitle", icon: Target },
    { href: "/formulas/versions", labelKey: "menuFormulaManager.versionHistory", icon: History },
    { href: "/raw-materials/stock", labelKey: "menuProduction.rawMaterialStock", icon: Boxes },
    { href: "/reports", labelKey: "navigationGeneral.reports", icon: BarChart3 },
    { href: "/messages", labelKey: "navigationGeneral.messages", icon: MessageSquare },
  ],
  management: [
    { href: "/dashboard", labelKey: "navigationGeneral.dashboard", icon: LayoutDashboard },
    { href: "/purchases", labelKey: "menuManagement.purchases", icon: ClipboardList },
    { href: "/purchases/mine", labelKey: "menuManagement.mySubmittedPurchases", icon: ScrollText },
    { href: "/suppliers", labelKey: "menuManagement.suppliers", icon: Building2 },
    { href: "/finished-goods", labelKey: "menuProduction.finishedGoods", icon: Boxes },
    // Phase 6B: low-stock notifications go to Production, Management and
    // Main Admin (spec bullet), so Management needs somewhere to land on
    // one -- the same read-only screen Production/Formula/Auditor already
    // use. Pending confirmation: not itself named in spec section 3's menu
    // list for Management.
    { href: "/raw-materials/stock", labelKey: "menuProduction.rawMaterialStock", icon: Boxes },
    { href: "/formulas/cost-analysis", labelKey: "menuFormulaManager.costAnalysis", icon: Calculator },
    { href: "/prices", labelKey: "menuManagement.sellingPrices", icon: Tag },
    { href: "/prices/history", labelKey: "menuManagement.priceHistory", icon: History },
    { href: "/main-management/workers", labelKey: "menuMainManagement.workers", icon: Users },
    { href: "/orders", labelKey: "menuSeller.customerOrders", icon: ClipboardCheck },
    { href: "/audit-log", labelKey: "menuManagement.auditLog", icon: ShieldCheck },
    { href: "/reports", labelKey: "navigationGeneral.reports", icon: BarChart3 },
    { href: "/messages", labelKey: "navigationGeneral.messages", icon: MessageSquare },
  ],
  main_admin: [
    { href: "/dashboard", labelKey: "navigationGeneral.dashboard", icon: LayoutDashboard },
    { href: "/main-management/waiting-for-me", labelKey: "menuMainManagement.waitingForMe", icon: Inbox },
    { href: "/main-management/workers", labelKey: "menuMainManagement.workers", icon: Users },
    { href: "/main-management/stock-settings", labelKey: "menuMainManagement.minimumStockLevels", icon: Gauge },
    { href: "/main-management/products", labelKey: "menuMainManagement.products", icon: Package },
    { href: "/orders", labelKey: "menuSeller.customerOrders", icon: ClipboardCheck },
    { href: "/main-management/opening-stock", labelKey: "menuMainManagement.openingStock", icon: Boxes },
    { href: "/main-management/purchases", labelKey: "menuMainManagement.purchaseManagement", icon: ClipboardList },
    { href: "/main-management/purchases/joint-approval", labelKey: "menuMainManagement.jointPurchaseApproval", icon: GitPullRequestArrow },
    { href: "/main-management/purchases/payables", labelKey: "app.payablesTitle", icon: Banknote },
    { href: "/main-management/prices", labelKey: "menuMainManagement.sellingPriceControl", icon: Tag },
    { href: "/main-management/stock-resolution", labelKey: "menuMainManagement.stockTransferResolution", icon: ArrowLeftRight },
    { href: "/main-management/salaries", labelKey: "menuMainManagement.salaries", icon: Banknote },
    { href: "/main-management/expenses", labelKey: "menuMainManagement.expenses", icon: Coins },
    { href: "/main-management/capital", labelKey: "menuMainManagement.capitalManagement", icon: Landmark },
    { href: "/main-management/cash-bank", labelKey: "menuMainManagement.cashBank", icon: PiggyBank },
    { href: "/main-management/financial-reports", labelKey: "menuMainManagement.financialReports", icon: FileBarChart },
    { href: "/messages", labelKey: "navigationGeneral.messages", icon: MessageSquare },
    { href: "/main-management/reports", labelKey: "menuMainManagement.companyWideReports", icon: BarChart3 },
    { href: "/main-management/audit", labelKey: "menuMainManagement.auditUserActivity", icon: ShieldCheck },
    { href: "/main-management/users", labelKey: "menuMainManagement.userManagement", icon: UserCog },
    { href: "/main-management/settings", labelKey: "menuMainManagement.systemSettings", icon: Settings },
  ],
  // Phase 6 item 7: read-only, everything -- Main Admin's own read surfaces,
  // minus every write/decide screen (decision, section 17). No menu item
  // here can ever lead to a create/edit/approve/void/delete action; every
  // event function also rejects this role outright (pgTAP: 036).
  auditor: [
    { href: "/dashboard", labelKey: "navigationGeneral.dashboard", icon: LayoutDashboard },
    { href: "/reports", labelKey: "navigationGeneral.reports", icon: BarChart3 },
    { href: "/main-management/audit", labelKey: "menuMainManagement.auditUserActivity", icon: ShieldCheck },
    { href: "/purchases", labelKey: "menuManagement.purchases", icon: ClipboardList },
    { href: "/main-management/purchases/payables", labelKey: "app.payablesTitle", icon: Banknote },
    { href: "/main-management/financial-reports", labelKey: "menuMainManagement.financialReports", icon: FileBarChart },
    { href: "/suppliers", labelKey: "menuManagement.suppliers", icon: Building2 },
    { href: "/raw-materials/stock", labelKey: "menuProduction.rawMaterialStock", icon: Boxes },
    { href: "/finished-goods", labelKey: "menuProduction.finishedGoods", icon: Boxes },
    { href: "/sales", labelKey: "menuSeller.salesHistory", icon: History },
    { href: "/customers/debts", labelKey: "menuSeller.customerDebts", icon: Wallet },
    { href: "/formulas", labelKey: "menuFormulaManager.formulas", icon: FlaskConical },
    { href: "/formulas/cost-analysis", labelKey: "menuFormulaManager.costAnalysis", icon: Calculator },
    { href: "/prices/history", labelKey: "menuManagement.priceHistory", icon: History },
    // Phase 6B: Messages (C9) names Users 1-4 and Main Admin only -- the
    // auditor is never a sender or a recipient, and the spec is silent
    // on this role for messaging, so it defaults to no access (pending
    // confirmation) rather than a guess either way.
  ],
};

/** Flat href -> labelKey lookup, used by the catch-all stub route. */
export const NAV_LABEL_BY_HREF: Record<string, string> = Object.fromEntries(
  Object.values(ROLE_NAV_ITEMS)
    .flat()
    .map((item) => [item.href, item.labelKey]),
);

/** Bottom navigation (mobile) shows the first few items; the rest sit under "More". */
export const MOBILE_PRIMARY_COUNT = 4;

/**
 * Pages every signed-in role may open regardless of their own menu
 * (header/bottom-nav destinations, not listed in any role's sidebar).
 */
export const UNIVERSAL_PATHS = ["/dashboard", "/profile", "/notifications", "/more", "/access-denied"];

function matchesPath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Menu-based access check (spec section 6: enforced in the menu, the
 * server action, and RLS). main_admin may act in any role (section 3.2);
 * everyone else is limited to their own menu plus the universal pages.
 */
export function canAccessPath(role: UserRole, pathname: string): boolean {
  if (role === "main_admin") return true;
  if (UNIVERSAL_PATHS.some((href) => matchesPath(pathname, href))) return true;
  return ROLE_NAV_ITEMS[role].some((item) => matchesPath(pathname, item.href));
}
