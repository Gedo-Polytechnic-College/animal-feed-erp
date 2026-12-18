## Supabase projects

- DEV project ref: `ipycqsamyzfhtiwdcrfh`. The Supabase CLI labels every project's main branch "production" — for this ref that label is NOT our real production.
- Real production does not exist yet. When it is created it will have a different ref; never push to it without explicit approval in that session.
- Before any `db push`: show the ref from `supabase/.temp/project-ref`; push only if it is exactly the DEV ref, and still ask for approval.
