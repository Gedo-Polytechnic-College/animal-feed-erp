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
    { href: "/prices", labelKey: "menuSeller.priceList", icon: Tag },
    { href: "/sales/new", labelKey: "menuSeller.newSale", icon: ShoppingCart },
    { href: "/sales", labelKey: "menuSeller.salesHistory", icon: History },
    { href: "/customers", labelKey: "menuSeller.customers", icon: Users },
    { href: "/customers/debts", labelKey: "menuSeller.customerDebts", icon: Wallet },
    { href: "/stock", labelKey: "menuSeller.stock", icon: Boxes },
    { href: "/transfers/incoming", labelKey: "menuSeller.incomingTransfers", icon: Truck },
    // Nav audit (2026-12-24): the Seller could create (/orders/new, via
    // the dashboard button) and cancel (cancel_customer_order already
    // allows this role) a customer order, but had no page to browse
    // existing ones to cancel -- /orders/page.tsx's own canCancel
    // already covers this role, this was only the route guard missing.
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
    // Nav audit (2026-12-24): Main Admin already has route access to every
    // page (line below: "main_admin" short-circuits to true), but had no
    // *link* to these three read-only stock views, so the owner had no way
    // to find them without knowing the URL. View-only; reuses each page's
    // existing nav labelKey from the role that already lists it.
    { href: "/finished-goods", labelKey: "menuProduction.finishedGoods", icon: Boxes },
    { href: "/raw-materials/stock", labelKey: "menuProduction.rawMaterialStock", icon: Boxes },
    { href: "/stock", labelKey: "menuSeller.stock", icon: Boxes },
    // Nav audit follow-up (2026-12-24): same gap, four more pages Main
    // Admin already has route access to but no link for -- plus
    // /suppliers, agreed as the same kind of fix as the three above.
    { href: "/suppliers", labelKey: "menuManagement.suppliers", icon: Building2 },
    { href: "/production/batches", labelKey: "menuProduction.productionBatches", icon: Factory },
    { href: "/transfers", labelKey: "menuProduction.transfers", icon: ArrowLeftRight },
    { href: "/stock-adjustments", labelKey: "menuProduction.stockAdjustments", icon: SlidersHorizontal },
    { href: "/production/attendance", labelKey: "menuProduction.todaysWorkers", icon: CalendarCheck },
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
    { href: "/main-management/reports", labelKey: "menuMainManagement.companyWideReports", icon: BarChart3 },
    { href: "/suppliers", labelKey: "menuManagement.suppliers", icon: Building2 },
    { href: "/raw-materials/stock", labelKey: "menuProduction.rawMaterialStock", icon: Boxes },
    { href: "/finished-goods", labelKey: "menuProduction.finishedGoods", icon: Boxes },
    { href: "/sales", labelKey: "menuSeller.salesHistory", icon: History },
    // Nav audit follow-up (2026-12-24): the Main Admin will also use this
    // account for audit work, so it needs read-only reach into every
    // operational area, not just the transactional tables above --
    // batches/batch_lines/batch_workers, transfers/transfer_lines/
    // transfer_cases, stock_adjustments and worker_attendance are all
    // already auditor-readable (0075); workers and the commission tables
    // too (0075, 0110 -- worker_pay itself is deprecated, 0115, so
    // "worker pay" today means the commission ledger on the salaries
    // page). Each target page's own write control is gated off this
    // role -- see production/batches/page.tsx, transfers/page.tsx,
    // stock-adjustments/page.tsx + its list client, production/
    // attendance/attendance-client.tsx, main-management/salaries'
    // client -- not just hidden by having no link before now.
    { href: "/production/batches", labelKey: "menuProduction.productionBatches", icon: Factory },
    { href: "/transfers", labelKey: "menuProduction.transfers", icon: ArrowLeftRight },
    { href: "/stock-adjustments", labelKey: "menuProduction.stockAdjustments", icon: SlidersHorizontal },
    { href: "/production/attendance", labelKey: "menuProduction.todaysWorkers", icon: CalendarCheck },
    { href: "/main-management/workers", labelKey: "menuMainManagement.workers", icon: Users },
    { href: "/main-management/salaries", labelKey: "menuMainManagement.salaries", icon: Banknote },
    // Nav audit (2026-12-24): 0075's customer_orders_select_auditor policy
    // already grants this role read access to customer orders, matching
    // every other transactional table it can already view here (sales,
    // purchases); it had no page to view them. /orders/page.tsx's own
    // canCreate/canCancel are both false for this role, so it renders
    // read-only with no write controls, consistent with "read-only
    // everything" (decision section 17).
    { href: "/orders", labelKey: "menuSeller.customerOrders", icon: ClipboardCheck },
    { href: "/customers/debts", labelKey: "menuSeller.customerDebts", icon: Wallet },
    { href: "/formulas", labelKey: "menuFormulaManager.formulas", icon: FlaskConical },
    { href: "/formulas/cost-analysis", labelKey: "menuFormulaManager.costAnalysis", icon: Calculator },
    { href: "/prices", labelKey: "menuSeller.priceList", icon: Tag },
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface DynamicChildRule {
  prefix: string;
  /** e.g. "/builder" for /formulas/[productId]/builder, "/edit" for /customers/[id]/edit. */
  suffix?: string;
}

/**
 * Each role's own list page (e.g. /sales) has a genuine [id]-style detail
 * route one level beneath it; this is only granted when that next segment
 * is a UUID. A plain prefix check (pathname.startsWith(`${href}/`)) used
 * to grant these too, but that also swept in any OTHER role's distinct
 * static sibling page sharing the same prefix -- e.g. production's bare
 * `/transfers` nav entry wrongly granted `/transfers/incoming` (Seller's
 * own page), and auditor's `/formulas` wrongly granted `/formulas/versions`,
 * `/formulas/nutrition`, `/formulas/nutrient-targets`, `/formulas/batch-scaling`,
 * and auditor's `/purchases` wrongly granted `/purchases/mine` (Management's
 * own page). A static sibling page name is never a UUID, so this can't
 * reoccur for any future route added under these prefixes either.
 */
const UUID_CHILD_ROUTES: Record<UserRole, DynamicChildRule[]> = {
  seller: [{ prefix: "/customers" }, { prefix: "/customers", suffix: "/edit" }, { prefix: "/sales" }],
  production: [{ prefix: "/production/batches" }, { prefix: "/transfers" }, { prefix: "/raw-materials/stock" }],
  formula: [
    { prefix: "/formulas" },
    { prefix: "/formulas", suffix: "/builder" },
    { prefix: "/ingredients" },
    { prefix: "/raw-materials/stock" },
  ],
  management: [{ prefix: "/purchases" }, { prefix: "/suppliers" }, { prefix: "/raw-materials/stock" }],
  // main_admin short-circuits to full access below; never consulted.
  main_admin: [],
  // Auditor may view any read-only page its own read-only pages lead to
  // (spec section 6, decision section 17: read-only everything, no write
  // control anywhere) -- each of these pages already hides every write
  // control from the auditor role itself (pgTAP 036 rejects the write
  // functions outright regardless of what the UI shows).
  auditor: [
    { prefix: "/formulas" },
    { prefix: "/purchases" },
    { prefix: "/suppliers" },
    { prefix: "/sales" },
    { prefix: "/raw-materials/stock" },
    // Nav audit follow-up (2026-12-24): the two new list pages above
    // that have a genuine [id] detail route (batches, transfers) --
    // /stock-adjustments, /production/attendance, /main-management/
    // workers and /main-management/salaries are all flat list pages
    // with no such child route to grant.
    { prefix: "/production/batches" },
    { prefix: "/transfers" },
  ],
};

/** Pages reached by a button on a page already in the role's own nav, not a sidebar entry themselves. */
const EXTRA_STATIC_PATHS: Record<UserRole, string[]> = {
  seller: ["/customers/new", "/orders/new"],
  production: ["/production/batches/new", "/raw-materials/receipts/new", "/transfers/new"],
  formula: ["/ingredients/new"],
  management: ["/purchases/new"],
  main_admin: [],
  // /formulas/versions, /formulas/nutrition and /formulas/nutrient-targets
  // aren't in auditor's own sidebar (they're Formula Manager's) but are
  // read-only pages auditor may view regardless. /purchases/mine is
  // explicitly Management-only (its own submitted-purchases queue), never
  // granted here even though /purchases itself is readable.
  // /main-management/cash-bank is main_admin's own sidebar item (0113's
  // RLS policy already names the auditor explicitly) -- the route guard
  // was the only layer missing it (2026-12-21 audit).
  auditor: ["/formulas/versions", "/formulas/nutrition", "/formulas/nutrient-targets", "/main-management/cash-bank"],
};

function matchesDynamicChild(pathname: string, rule: DynamicChildRule): boolean {
  const suffix = rule.suffix ?? "";
  if (!pathname.endsWith(suffix)) return false;
  const body = suffix ? pathname.slice(0, pathname.length - suffix.length) : pathname;
  if (!body.startsWith(`${rule.prefix}/`)) return false;
  return UUID_RE.test(body.slice(rule.prefix.length + 1));
}

/**
 * Menu-based access check (spec section 6: enforced in the menu, the
 * server action, and RLS). main_admin may act in any role (section 3.2);
 * everyone else is limited to their own menu, a short list of
 * non-sidebar pages reached from it, the universal pages, and -- for
 * auditor only -- a handful of other roles' read-only pages.
 */
export function canAccessPath(role: UserRole, pathname: string): boolean {
  if (role === "main_admin") return true;
  if (UNIVERSAL_PATHS.some((href) => pathname === href)) return true;
  if (ROLE_NAV_ITEMS[role].some((item) => pathname === item.href)) return true;
  if (EXTRA_STATIC_PATHS[role].includes(pathname)) return true;
  return UUID_CHILD_ROUTES[role].some((rule) => matchesDynamicChild(pathname, rule));
}
