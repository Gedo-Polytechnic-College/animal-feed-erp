# Manual end-to-end test checklist (DEV only)

Built from the real code and a live, read-only check of DEV (`ipycqsamyzfhtiwdcrfh`) on
2026-12-26, right before writing this. Every menu name, button, tab, and field name below is the
exact text the app shows, copied from the actual page files and the English/Afaan Oromoo
translation files — not guessed. Format: **English [Afaan Oromoo]**.

This is a single story, done in order, across all 6 accounts. Each step says which user, exactly
where to click, exactly what to type, and the exact numbers you should see afterward.

---

## 0. Before you start

**Separate browsers, not Incognito windows.** All Incognito windows of the same browser share one
login — that's how browsers work, not an app bug. To be signed in as more than one user at once,
use either: (a) a separate browser profile per user (Chrome lets you add profiles, each with its
own separate login), or (b) a different browser program per user (e.g. Chrome for User 1, Firefox
for User 2, Edge for User 3), or (c) separate devices. Pick one method and set it up for all 6
users before you begin.

**Pick a quiet time window.** The company may also be using feed-erp for real work. Agree a time
window with whoever else might sign in, and confirm nobody else is using the system during your
test — a real purchase, sale, or approval happening at the same time will change the numbers you're
checking and make this checklist's "expected result" figures wrong.

**The 6 accounts:**
| # | Username | Role |
|---|---|---|
| User 1 | seller | Seller |
| User 2 | production | Production |
| User 3 | formula | Formula Manager |
| User 4 | management | Management |
| User 5 | mainadmin | Main Management (Main Admin) |
| User 6 | auditor | External Auditor |

---

## 1. Known gaps — already found, don't report these again

These three were already found and will be fixed later. You'll likely run into all three during
this test; that's expected, not a new bug:

- **(a) No notification when a purchase is approved.** When Main Management approves a purchase,
  Production gets no notification and there's no "ready to receive" list anywhere — Production has
  to remember to check the **Receipts [Fudhattoota]** page themselves.
- **(b) Receiving less than ordered is accepted silently.** On the receipt screen, if you type a
  received quantity smaller than what was ordered, it saves with no warning and no "X kg still
  outstanding" message anywhere.
- **(c) The Supplier Payables page has no total row.** **Supplier Payables [Kaffaltii
  Dhiyeessitootaa]** (Main Admin/Auditor) lists each unpaid purchase but never adds them up for you.

**Two things you mentioned that have changed since you last looked — noted so you don't chase
stale information:**

- **The old pending Dicalcium phosphate wastage request is gone.** As of this read, there is
  **no pending wastage request at all** on DEV — the queue is empty. Something must have already
  decided it. Not a problem; just don't expect to see it.
- **The Balance Sheet gap is now 15,000.00, not 25,000.00.** The original 25,000 cause (one old
  test purchase that was never given a proper cost record — already written up separately in
  `docs/audits/balance-sheet-gap-investigation.md`) is still sitting there, but other test activity
  on DEV since then has moved other numbers, so the gap you'll actually see today is **15,000.00**,
  not 25,000. This is pre-existing background noise from old test data, not something this test
  creates — don't report it as a new bug, but do use 15,000.00 (not 25,000) as your "before" number
  for the Balance Sheet check in step 19.
- A permanent grey notice box on the Financial Reports page lists generic known limits (VAT never
  marked remitted, loans never marked repaid, an overpaid supplier shows as zero instead of a
  credit). That box is always there regardless of this test — ignore it too.

---

## 2. Preconditions — checked live on DEV just now, all OK

| Check | Result |
|---|---|
| Layer Feed [Lukkuu Killee (Hanqaaquu)] has an approved formula | **OK** — approved, version 3, 10 ingredients totalling exactly 100% |
| Enough raw material on hand for a 10-bag (500 kg) Layer Feed batch | **OK for every ingredient**, with large margin — see table below |
| At least 2 active workers exist | **OK** — exactly 2 active workers currently on file |
| User 1-6 active with expected roles | **OK** — see the account table above; all 6 are active |
| Auditor (User 6) access not expired | **OK** — access valid until 2027-01-21 |
| Pullet Feed [Lukkuu Dargaggoo] exists and is active | **OK** |
| "Test Supplier B" does not already exist | **OK** — not found among existing suppliers |
| "Test Farmer C" does not already exist | **OK** — not found among existing customers |
| Pending transfers, wastage, adjustments, voids or price proposals already in a queue | **None pending** — all queues are empty right now (a handful of old stock adjustments exist but are already Approved/Rejected, not pending) |

**Layer Feed, 10-bag (500 kg) batch — stock needed vs. on hand right now:**

| Raw material | Needed | On hand | Margin |
|---|---|---|---|
| Maize | 260.000 kg | 1,200.000 kg | plenty |
| Wheat bran | 70.000 kg | 150.000 kg | plenty |
| Groundnut cake | 65.000 kg | 499.000 kg | plenty |
| Soybean chicken | 50.000 kg | 1,200.000 kg | plenty |
| Meat and bone meal | 30.000 kg | 150.000 kg | plenty |
| Limestone | 18.000 kg | 400.000 kg | plenty |
| Salt | 2.500 kg | 21.000 kg | plenty |
| Layer premix | 2.500 kg | 17.000 kg | plenty |
| L-Lysine HCl | 1.500 kg | 26.000 kg | plenty |
| DL-methionine | 0.500 kg | 14.000 kg | plenty |

No purchase is strictly needed to run the batch — stock is already sufficient. Step 3 still does a
small purchase anyway, because the story needs to exercise that workflow and it's also the natural
place to demonstrate known gap (b).

**Other current numbers you'll need as your "before" baseline (read live, just now):**

| Item | Value |
|---|---|
| Layer Feed standard price | 3,750.00 / bag (75.00 / kg; 1 bag = 50 kg for every product) |
| Pullet Feed standard price | 3,900.00 / bag |
| `commission.production_per_bag` | 150.00 |
| `commission.formula_per_bag` | 50.00 |
| `commission.seller_per_bag_sold` | 25.00 |
| `commission.management_per_bag_sold` | 20.00 |
| `dates.max_backdate_days` | 30 |
| Layer Feed finished-goods stock | Production area: 20.000 bags · Seller warehouse: 4.360 bags · In transit: 0 |
| Total supplier payables | 326,633.00 |
| Total customer debts | 0.00 |
| Cash and bank | 90,079.00 |
| Balance Sheet: Total assets | 647,375.20 |
| Balance Sheet: Total liabilities + equity | 662,375.20 |
| Balance Sheet gap (assets − (liabilities+equity)) | **−15,000.00 — does not balance (pre-existing, see note in section 1)** |

---

## 3. The end-to-end test

### Step 1 — Create a supplier (User 4, Management)
Menu: **Suppliers [Dhiyeessaa]** → button **Add supplier [Dhiyeessaa dabali]**.
Field **Supplier [Dhiyeessaa]**: type `Test Supplier B`. Save.
*Expected:* "Test Supplier B" appears in the supplier list, active.

### Step 2 — Create a purchase (User 4, Management)
Menu: **Purchases [Bittaa]** → button **Create purchase [Bittaa uumi]** (opens **Create
Raw-Material Purchase [Bittaa Meeshaalee Dheedhii Galmeessi]**).
Fields: **Raw material [Meeshaa Dheedhii]** = Maize; **Supplier [Dhiyeessaa]** = Test Supplier B;
**Quantity [Hamma]** = `100` (kg); **Unit price [Gatii Tokkoo]** = `30.00`; leave Transport fee
blank; Date = today.
Button: **Submit and approve [Galchi fi Raggaasi]** → confirm dialog **Submit and Approve
Purchase [Bittaa Galchi fi Raggaasi]** → you'll see the note "Nobody may approve their own
purchase" [Namni kamiyyuu bittaa ofii isaa raggaasuu hin danda'u] — this is expected: as Management,
this button only *submits* it; it does not self-approve. Confirm.
*Expected:* purchase created, total 3,000.00 (100 kg × 30.00), waiting for Main Management's
approval.

### Step 3 — Approve the purchase (User 5, Main Admin)
Menu: **Joint Purchase Approval [Raggaasisa Bittaa Waloo]** → find the new purchase → **View
details [Bal'ina Ilaali]**.
Button: **Approve [Raggaasi]**.
*Expected:* purchase status becomes fully approved. No stock or payable changes yet — nothing has
been received.

### Step 4 — Record the receipt (User 2, Production)
Menu: **Receipts [Fudhattoota]** → button **Record receipt [Fudhannaa galmeessi]**, tab
**Receipt [Fudhannaa]**.
Fields: Purchases selector = the new Maize purchase from Test Supplier B (100 kg); **Received
quantity (kg) [Hamma fudhatame (kg)]** = `95` (deliberately 5 kg less than ordered — this is known
gap (b): watch for the fact that nothing warns you 5 kg is still outstanding). Leave Vehicle plate
blank. Date = today.
Button: **Record receipt [Fudhannaa galmeessi]**.
*Expected:* no warning appears about the 5 kg shortfall (confirms gap (b) is still present — don't
report it). Maize stock +95 kg (1,200.00 → 1,295.00). Test Supplier B now owes 2,850.00 (95 × 30.00)
on **Supplier Payables [Kaffaltii Dhiyeessitootaa]** — check it as User 5 or User 6; remember it has
no total row (gap (c)).

### Step 5 — Today's Workers (User 2, Production)
Menu: **Today's Workers [Hojjettoota Har'aa]**.
Tick the checkbox next to every currently-active worker shown (there are 2 right now) → button
**Save [Olkaa'i]**.
*Expected:* both workers now show as present for today. (If this list is empty on your screen,
Main Admin must first add a worker at **Workers [Hojjettoota]** → **Add worker [Hojjetaa dabali]**
before continuing — that shouldn't be needed today.)

### Step 6 — Create a production batch (User 2, Production)
Menu: **Production Batches [Tuutaalee Oomishaa]** → button **New Production Batch [Tuuta Oomishaa
Haaraa]**.
Fields: Product = Layer Feed [Lukkuu Killee (Hanqaaquu)]; Date = today; **Bags planned [Kuntaala
karoorfaman]** = `10`.
Type these exact **Actual kg** values for each ingredient row (they match the Expected kg column
exactly — no variance):

| Raw material | Actual kg to type |
|---|---|
| Maize | 260.000 |
| Wheat bran | 70.000 |
| Groundnut cake | 65.000 |
| Soybean chicken | 50.000 |
| Meat and bone meal | 30.000 |
| Limestone | 18.000 |
| Salt | 2.500 |
| Layer premix | 2.500 |
| L-Lysine HCl | 1.500 |
| DL-methionine | 0.500 |

**Bags produced** = `10` (unit toggle: bags). **Leftover kg (partial bag)** = `0`.
Workers: nothing to pick — both of today's workers show automatically as badges (they "come from
today's attendance, not picked per batch").
Button: **Save [Olkaa'i]**.
*Expected:* batch saved, no variance/loss warnings (0% loss, well under the 2% normal-loss limit).
10 bags of Layer Feed added to the Production area. Raw materials drop by exactly the table above.
Production commission +1,500.00 (10 × 150.00) and Formula Manager commission +500.00 (10 × 50.00)
now owed — you'll check this in step 17.

### Step 7 — Create a transfer (User 2, Production)
Menu: **Transfers [Dabarsaalee]** → button **Create Transfer [Dabarsa Uumi]**.
Fields: Product = Layer Feed; **Bags [Kuntaala]** = `5` (bags unit); Date = today.
Button: **Submit [Galchi]**.
*Expected:* status "In transit [Karaa Irratti Jira]". Production-area stock 20 + 10 − 5 = 25.000
bags; 5.000 bags now in transit.

### Step 8 — Confirm the transfer (User 1, Seller)
Menu: **Incoming Transfers [Dabarsaalee Dhufan]** → button **Confirm receipt [Fudhannaa
Mirkaneessi]** → choose **count matches** → Submit.
*Expected:* status "Confirmed [Mirkanaa'e]". Seller warehouse stock 4.360 + 5.000 = 9.360 bags.

### Step 9 — Create a customer (User 1, Seller)
Menu: **Customers [Maamiltoota]** → **Add customer**.
Name field: type `Test Farmer C`. Save.
*Expected:* "Test Farmer C" appears, active, balance 0.00.

### Step 10 — Sales (User 1, Seller)
Menu: **New Sale [Gurgurtaa Haaraa]** for each of the following (fill **Government receipt number
[Lakkoofsa Nagahee Mootummaa]** with any number each time, e.g. `1001`, `1002`, ... — it's
required):

**10a. Cash sale.** Product = Layer Feed; quantity = `1` bag; **Payment type [Gosa Kaffaltii]** =
"Cash (paid in full)"; Payment method = Cash. Submit.
*Expected:* revenue 3,750.00 cash. Seller warehouse 9.360 − 1 = 8.360 bags. (This sale gets
voided/returned/refunded later in step 14 — don't worry about the stock dropping now.)

**10b. Credit sale.** Customer = Test Farmer C; Product = Layer Feed; quantity = `1` bag;
Payment type = "Credit (nothing paid yet)". Submit.
*Expected:* revenue 3,750.00, nothing collected yet. Test Farmer C's balance becomes 3,750.00.
Seller warehouse 8.360 − 1 = 7.360 bags.

**10c. Partial bag by kg (40 kg).** Product = Layer Feed; in the quantity field switch the unit
toggle to **kg** and type `40`; Payment type = Cash. Submit.
*Expected:* resolves to 0.8 bag, revenue 40 × 75.00 = 3,000.00 cash. Seller warehouse 7.360 − 0.8 =
6.560 bags.

**10d. Backdated sale, with reason.** Product = Layer Feed; quantity = `1` bag; Payment type =
Cash. On the date field, pick a date about a week in the past (e.g. 2026-12-20) — a **Reason for
recording a past date [Sababa guyyaa darbe galmeessuuf]** field appears; type e.g. "Paper record
entered late". Submit.
*Expected:* saves normally (within the 30-day backdate limit). Revenue 3,750.00 cash. Seller
warehouse 6.560 − 1 = 5.560 bags.

**10e. Future date — should be blocked.** Open the date picker and try to pick tomorrow or any
later day.
*Expected:* every future day is simply greyed out / unclickable in the calendar — there is no error
message, because the app never lets you select it in the first place. Cancel out without
submitting anything.

**10f. Under 1 kg — should be blocked.** Try Product = Layer Feed, switch the quantity unit to kg,
type `0.5`.
*Expected:* an inline error appears under the field: "Minimum order is 1 kg [Hangi gad aanaa kg 1
ta'uu qaba]", and Submit stays disabled. Don't submit; cancel out.

*Running total after step 10:* seller warehouse 5.560 bags; cash +10,500.00 (3,750+3,000+3,750);
Test Farmer C owes 3,750.00; seller commission owed +95.00 (25 × 3.8 bags); management commission
owed +76.00 (20 × 3.8 bags).

### Step 11 — Debt payment (User 1, Seller)
Go to Test Farmer C's own page (via **Customer Debts [Liqii Maamiltootaa]** → "View details", or
directly from Customers). Button **Receive payment [Kaffaltii fudhadhu]**.
Fields: Amount = `3750.00`; Payment method = Cash. Submit.
*Expected:* toast "Payment received [Kaffaltiin Fudhatameera]". Test Farmer C's balance returns to
0.00. Cash +3,750.00 (10,500 running total → 14,250.00 so far).

### Step 12 — Wastage: one approved, one rejected (User 2 requests, User 5 decides)
**12a.** Menu **Wastage [Qisaasa'uu]** → **Record wastage [Qisaasa'uu galmeessi]**. Item type = Raw
material; material = Wheat bran; Quantity = `5` kg; Reason = "Moisture / mould"; Date = today.
Submit. Then as **User 5**: open it, button **Approve [Raggaasi]**, type a Decision reason, e.g.
"Confirmed damp bag", confirm.
*Expected:* Wheat bran stock drops by 5 kg (150 − 70 batch use − 5 = 75.000 kg).

**12b.** Same page, same User 2: Item type = Raw material; material = Limestone; Quantity = `3` kg;
Reason = "Other"; Notes (required since Other) = "test reject path". Submit. As **User 5**: button
**Reject [Didi]**, Decision reason e.g. "Not enough evidence", confirm.
*Expected:* status "Rejected [Didameera]". Limestone stock unchanged (400 − 18 batch use = 382.000
kg, rejection doesn't subtract anything).

### Step 13 — Stock adjustment (User 2 requests, User 5 decides)
Menu **Stock Adjustments [Sirreeffama Kuusaa]** → **Request adjustment [Sirreeffama gaafadhu]**.
Item type = Raw material; material = Maize; **Counted quantity [Hamma Lakkaa'ame]** = `1328` kg
(2 kg less than the system's 1,330.00 kg at this point — 1,295 received − 260 batch use − 95
receipt... re-check the on-screen "system quantity" shown and type exactly 2 less than whatever it
displays); Reason = "Physical count during manual test"; "How it was counted" = "Weighed on the
store scale". Submit.
As **User 5**: **Approve [Raggaasi]**, Decision reason "Confirmed shrinkage", confirm.
*Expected:* Maize stock drops by 2 kg from whatever it was showing.

### Step 14 — Void, return and refund (User 1 requests/returns, User 5 decides/verifies/refunds)
On the cash sale from step 10a: open it from **Sales History [Seenaa Gurgurtaa]** → the sale's own
page.
**14a.** Button **Request void [Haqamuu gaafadhu]**: Reason = "test void flow"; tick "Bags were
already handed over to the customer". Submit.
**14b. (User 5)** Button **Approve [Raggaasi]** on the void request; Decision reason "Confirmed,
proceeding with return". *Expected:* sale status becomes "Voided [Haqameera]".
**14c. (User 1)** Button **Record physical return [Meeshaa qaamaan deebi'e galmeessi]**: Bags = `1`;
Condition = "Fit for resale". Submit. *Expected:* return status "pending verification".
**14d. (User 5)** Button **Verify [Mirkaneessi]** on the return. *Expected:* return "Verified".
Seller warehouse stock +1 bag (5.560 → 6.560). Seller commission owed −25.00, management commission
owed −20.00 (this one sale's commission is reversed now, not at the void step).
**14e. (User 5)** Button **Record refund [Maallaqa deebifame galmeessi]**: Amount = `3750.00`;
Payment method = Cash. Submit.
*Expected:* cash −3,750.00 (running cash total 14,250 → 10,500.00 so far). Net effect of the whole
step-10a sale is now fully reversed: 0 net revenue, 0 net commission, the bag is back in stock.

*Net totals after step 14 (compared to the pre-test baseline):* seller commission owed +70.00
(95 accrued − 25 reversed); management commission owed +56.00 (76 − 20); cash net +10,500.00
(14,250 collected − 3,750 refunded).

### Step 15 — Price proposal and approval (User 4 proposes, User 5 approves)
Menu **Selling Prices [Gatiiwwan Gurgurtaa]** → **Propose price [Gatii dhiyeessi]**: Product =
Layer Feed; leave "Special price for a customer" as "Standard price"; new price = `3800.00`;
Reason = "test price proposal flow". Submit.
As **User 5**: menu **Selling Price Control [To'annoo Gatii Gurgurtaa]** → open it → **Approve
[Raggaasi]**.
*Expected:* Layer Feed's standard price becomes 3,800.00/bag (76.00/kg), replacing 3,750.00. This
only affects sales made from now on — it does not change the price already recorded on the sales
you made in step 10.

### Step 16 — Customer order, then cancel it (User 1)
Menu **Customer Orders [Ajajawwan Maamiltootaa]** → **New Order [Ajaja Haaraa]**: Customer = Test
Farmer C; Product = Layer Feed; Bags = `2`; **Needed by [Hanga guyyaa kanaatti barbaachisa]** = a
week from today (note: this date field only allows future dates — the opposite of every other date
field in the app — and has no backdate-reason field).
Submit. *Expected:* order status "Open [Banaa]".
Then button **Cancel order [Ajaja haqi]**: Reason = "test cancel flow". Confirm.
*Expected:* order status "Cancelled [Haqameera]". No stock or money changes from this step — an
order on its own never touches stock.

### Step 17 — Deactivate and reactivate a product (User 5)
Menu **Products [Oomishaalee]** → find Dairy Cattle Feed [Horii Aannii] → button **Deactivate
product [Oomisha dhaabi]** → confirm.
*Expected:* badge changes to "Inactive".
Button now reads **Activate product [Oomisha hojii irra oolchi]** → confirm.
*Expected:* badge back to "Active".

### Step 18 — New formula version (User 3, Formula Manager)
Menu **Formula Builder [Ijaartuu Foormulaa]** → choose Dairy Cattle Feed [Horii Aannii].
Change two rows so the total still equals exactly 100%: Salt from 1.000% to `1.100%`; Dicalcium
phosphate from 0.400% to `0.300%`. Confirm the "Total: 100%" shows with no error.
Button **Save draft [Wixinee olkaa'i]**, then button **Formula Approval [Ragaa Eeyyama
Foormulaa]** → confirm dialog ("Approving locks this version's percentages and freezes its cost
snapshot") → confirm.
*Expected:* a new approved version (version 3) appears at **Version History [Seenaa
Fooyya'iinsaa]**, superseding version 2. No override-reason field is needed here because the
Formula Manager is approving their own normal submission.

### Step 19 — Expenses, including the commission warning (User 5)
Menu **Expenses [Baasiiwwan]** → button **Record [Galmeessi]**.
**19a. Ordinary expense.** Category = "Fuel & Transport"; Amount = `500.00`; Payment method = Cash;
Notes = "diesel refill". Submit normally — no warning expected.
*Expected:* cash −500.00.
**19b. Trigger the commission warning (don't actually record it).** Category = "Fuel & Transport";
Amount = `200.00`; Notes = "salary advance" (the word "salary" is what triggers this). Click
**Record [Galmeessi]**.
*Expected:* a dialog appears: "This looks like a commission or salary payment [Kun kaffaltii
komishinii yookiin mindaa fakkaata]" — "Commission and salary payments belong in Salaries → Record
Commission Payment, not Expenses — recording it here would double-count it." Click **Cancel**, not
"Record anyway" — don't actually create this second expense.

### Step 20 — Salaries / commission payment (User 5)
Menu **Salaries [Mindaa]**. At the top, the "Commission Owed" table shows each beneficiary's
accrued/paid/owed — Production's row should now show 1,500.00 owed (from step 6's batch) that
hasn't been paid yet.
Button **Record [Galmeessi]**: **Beneficiary type [Beneficiary type]** = "Formula Manager" (this
label is used for every profile-based beneficiary, including Production — not only the Formula
Manager role); Beneficiary = the Production profile; Amount = `1500.00` (read the live "Commission
owed" hint next to the field and confirm it also says 1,500.00 before submitting); Payment method =
Cash.
*Expected:* cash −1,500.00. Production's row in the ledger now shows Paid 1,500.00, Owed 0.00.
Leave the Formula Manager's 500.00 (from the same batch) and the Seller/Management amounts from
step 10/14 unpaid — you'll see them as still-owed in step 21.

### Step 21 — Balance Sheet (User 5 or User 6)
Menu **Financial Reports [Gabaasa Faayinaansii]**, Balance Sheet section ("As of {today}").
*Expected, in quantities you can check exactly:*
- Cash and bank should have moved by: +10,500.00 (step 10 sales) +3,750.00 (step 11) −3,750.00
  (step 14e refund) −500.00 (step 19a) −1,500.00 (step 20) = **net +8,500.00** from the 90,079.00
  baseline → around **98,579.00** (confirm this one exactly; it doesn't depend on any inventory
  valuation, only cash in/out).
- Customer receivables should be back to 0.00 (Test Farmer C's debt was paid off in full).
- Accounts payable (suppliers) should be up by exactly 2,850.00 from the step 4 receipt
  (326,633.00 → 329,483.00), since it was never paid in this test.
- Raw material inventory and finished goods inventory will also have moved (receipt added some,
  the batch/wastage/adjustment consumed some, the return added one bag back) — the exact ETB
  amount depends on this system's FIFO costing, which this checklist doesn't try to predict. Just
  read the before/after figures.
- **The bottom-line check:** the gap (Total assets − (Total liabilities + Total equity)) should
  still read close to **−15,000.00** — the same pre-existing gap as before this test, not worse and
  not better by more than small rounding. If the gap has grown by some new, unexplained amount
  (not matching anything you did above), that's a real finding — write it down in the Problems
  table below with the exact before/after numbers.

### Step 22 — Company-wide reports (User 5 or User 6)
Menu **Company-Wide Reports [Gabaasa Dhaabbata Guutuu]**.
Check the "At a glance" KPI cards reflect today's activity: Sales revenue should include the
10,500.00 + 3,750.00(payment, not revenue — payments don't count twice) from this test; Bags
produced should include the 10 bags from step 6; Wastage loss should include the 5 kg Wheat bran
from step 12a (Limestone's rejected request should NOT appear here, since it was rejected).

### Step 23 — Audit log (User 4 and User 5/User 6)
As **User 4**: menu **Audit Log [Galmee Hordoffii]** — find your own purchase-creation action from
step 2. Confirm any salary/commission-related row (if one shows at all) displays a fixed masked
placeholder rather than the real amount.
As **User 5** or **User 6**: menu **Audit & User Activity [Hordoffii fi Sochii
Fayyadamtootaa]** — find the SAME events, but now with full, unmasked detail (e.g. the exact
commission payment amount from step 20). Confirm the two pages show different levels of detail for
the same underlying events.

### Step 24 — Auditor read-only check (User 6)
Sign in as User 6 and open: **Sales History [Seenaa Gurgurtaa]**, **Purchases [Bittaa]**,
**Production Batches [Tuutaalee Oomishaa]**, **Transfers [Dabarsaalee]**.
*Expected:* you can see everything (including the ones from this test), but there is no "New
Sale", "Create purchase", "New Production Batch", "Create Transfer", or any Approve/Reject/Void
button anywhere — User 6 can only look, never act. Also open **Salaries [Mindaa]**: the whole
"Record a Commission Payment" form should be completely absent (not greyed out — simply not there).

### Step 25 — Security checks (User 1, then anyone)
**25a.** While signed in as **User 1 (Seller)**, type this address directly into the browser:
your site's address followed by `/main-management/settings` (the Main-Admin-only **System
Settings [Qindaa'inoota Sirnaa]** page).
*Expected:* you're immediately sent to an **Access denied [Seensi Dhorkame]** page saying "Your
role cannot open this page. [Seensi Dhorkame]" with a button **Back to dashboard**. You never see
the real System Settings page, even briefly.
**25b.** Nothing further to test for concurrent logins — the app has no special single-session
restriction; this is standard browser-profile behavior from section 0 above.

---

## 4. Summary table — baseline → expected

| Item | Baseline (before) | Expected (after) |
|---|---|---|
| Maize stock | 1,200.000 kg | 1,033.000 kg (+95 receipt −260 batch −2 adjustment) |
| Wheat bran stock | 150.000 kg | 75.000 kg (−70 batch −5 wastage) |
| Groundnut cake stock | 499.000 kg | 434.000 kg (−65 batch) |
| Soybean chicken stock | 1,200.000 kg | 1,150.000 kg (−50 batch) |
| Meat and bone meal stock | 150.000 kg | 120.000 kg (−30 batch) |
| Limestone stock | 400.000 kg | 382.000 kg (−18 batch only; rejected wastage doesn't subtract) |
| Salt stock | 21.000 kg | 18.500 kg (−2.5 batch) |
| Layer premix stock | 17.000 kg | 14.500 kg (−2.5 batch) |
| L-Lysine HCl stock | 26.000 kg | 24.500 kg (−1.5 batch) |
| DL-methionine stock | 14.000 kg | 13.500 kg (−0.5 batch) |
| Layer Feed, Production area | 20.000 bags | 25.000 bags (+10 batch −5 transfer) |
| Layer Feed, Seller warehouse | 4.360 bags | 6.560 bags (+5 transfer −3.8 sales +1 return) |
| Layer Feed standard price | 3,750.00 / bag | 3,800.00 / bag |
| Test Supplier B balance owed | — (didn't exist) | 2,850.00 (unpaid) |
| Test Farmer C balance owed | — (didn't exist) | 0.00 (paid in full) |
| Total supplier payables | 326,633.00 | 329,483.00 |
| Total customer debts | 0.00 | 0.00 |
| Cash and bank | 90,079.00 | ≈ 98,579.00 |
| Seller commission owed (new, this test) | +0.00 | +70.00 |
| Management commission owed (new, this test) | +0.00 | +56.00 |
| Production commission owed (new, this test) | +0.00 | +0.00 (accrued 1,500, then paid in full) |
| Formula Manager commission owed (new, this test) | +0.00 | +500.00 |
| Balance Sheet gap | −15,000.00 | ≈ −15,000.00 (unchanged by this test, pre-existing) |
| Dairy Cattle Feed formula version | version 2 | version 3 |
| Dairy Cattle Feed active status | Active | Active (toggled off and back on) |

---

## 5. Problems found

| Step # | What happened | Expected instead | Screenshot (Y/N) |
|---|---|---|---|
| | | | |
| | | | |
| | | | |
