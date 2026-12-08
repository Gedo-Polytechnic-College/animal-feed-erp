-- Phase 6B: messages and notifications (spec sections 4, 6 (C9), 7;
-- data model line "messages, message_recipients, notifications").
--
-- C9: Users 1-4 (seller, production, formula, management) may only
-- start a new root message addressed to Main Admin alone -- no parent,
-- no other/extra recipients. Main Admin may address any user(s) and may
-- reply (parent_message_id set). Auditor is not named in C9 at all; per
-- the "no writes, ever" rule for that role (section 17) and no spec
-- confirmation either way, it defaults to no access -- never a sender,
-- never a recipient (send_message, 0083, enforces the latter too).
--
-- No insert/update/delete policy on any of the three tables below:
-- every write goes through send_message, mark_message_read or
-- mark_notification_read (0083), or one of the 3 approved notification
-- triggers (0084) -- never a direct table write.

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id),
  parent_message_id uuid references public.messages (id),
  body text not null check (btrim(body) <> ''),
  created_at timestamptz not null default now()
);

create index messages_parent_idx on public.messages (parent_message_id);
create index messages_sender_idx on public.messages (sender_id);

create table public.message_recipients (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages (id),
  recipient_id uuid not null references public.profiles (id),
  read_at timestamptz,
  unique (message_id, recipient_id)
);

create index message_recipients_recipient_unread_idx
  on public.message_recipients (recipient_id) where read_at is null;

alter table public.messages enable row level security;

create policy messages_select
  on public.messages for select
  to authenticated
  using (
    public.current_user_role() = 'main_admin'
    or sender_id = auth.uid()
    or exists (
      select 1 from public.message_recipients mr
      where mr.message_id = messages.id and mr.recipient_id = auth.uid()
    )
  );

alter table public.message_recipients enable row level security;

create policy message_recipients_select
  on public.message_recipients for select
  to authenticated
  using (
    public.current_user_role() = 'main_admin'
    or recipient_id = auth.uid()
    or exists (
      select 1 from public.messages m
      where m.id = message_recipients.message_id and m.sender_id = auth.uid()
    )
  );

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id),
  type text not null check (type in ('message', 'waiting_for_me', 'low_stock')),
  reference_type text not null,
  reference_id uuid not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_recipient_unread_idx
  on public.notifications (recipient_id) where read_at is null;

alter table public.notifications enable row level security;

create policy notifications_select
  on public.notifications for select
  to authenticated
  using (recipient_id = auth.uid());

comment on table public.notifications is
  'Every row is written by one of the 3 approved triggers (0084) under '
  'their own SECURITY DEFINER identity -- nobody can insert a '
  'notification for another profile, or for themselves out of thin air.';
