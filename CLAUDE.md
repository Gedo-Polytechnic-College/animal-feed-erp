## Roster changes

- The schema is fixed at 6 accounts today (`profiles.user_no`: `unique, check (between 1 and 6)`, migration `0073`) — one seat per role, plus the Auditor.
- Before creating a 2nd Seller, Management, or Formula Manager account: `save_sale` (`0136`) and `save_batch` (`0130`) each pick "the" commission beneficiary for a role with `select id from profiles where role = '...' limit 1` — an arbitrary pick, not "whoever did the work." With two profiles sharing a role this silently misattributes that role's commission, with no error. Seller is mechanically fixable (use the recording profile's own id); Management and Formula Manager have no such signal and need a business rule decided first (split evenly? one designated lead?) before the account is created, not after.
- Also needed, low-risk: widen `profiles_user_no_check`, and add the new account to `scripts/seed-users.ts`'s fixed array. RLS, nav-config, and the route guard already key off the caller's own role, not a fixed identity — no change needed there. See `docs/DEPLOYMENT.md` section 10 for the full writeup.

## Supabase projects

- DEV project ref: `ipycqsamyzfhtiwdcrfh`. The Supabase CLI labels every project's main branch "production" — for this ref that label is NOT our real production.
- Real production does not exist yet. When it is created it will have a different ref; never push to it without explicit approval in that session.
- Before any `db push`: show the ref from `supabase/.temp/project-ref`; push only if it is exactly the DEV ref, and still ask for approval.
