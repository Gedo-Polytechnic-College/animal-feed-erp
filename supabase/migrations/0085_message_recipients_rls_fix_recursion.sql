-- 0082's message_recipients_select checked "the sender of this row's
-- message can see it" via a nested select on messages -- but messages_
-- select's own recipient clause nests right back into message_
-- recipients, and RLS evaluates both every time rather than
-- short-circuiting, so any query against either table recurses forever
-- ("infinite recursion detected in policy for relation
-- message_recipients").
--
-- Dropping that clause breaks the cycle. A non-admin sender's only ever
-- has one recipient, Main Admin (C9, enforced in send_message), so
-- there is nothing extra for them to see by querying message_recipients
-- directly; Main Admin already satisfies the first clause below for any
-- message, sent or received. The sender can still see the message
-- itself either way, via messages_select's own sender_id clause (which
-- does not depend on this table).

drop policy message_recipients_select on public.message_recipients;

create policy message_recipients_select
  on public.message_recipients for select
  to authenticated
  using (
    public.current_user_role() = 'main_admin'
    or recipient_id = auth.uid()
  );
