-- Phase 0: approved settings values (Technical_Specification.md section 16)
-- plus the two still-open items (Q28, Q29) stored as pending settings.

insert into public.settings (key, value, description) values
  ('sign_in.max_failed_attempts', '3', 'Failed sign-in attempts before the account locks.'),
  ('sign_in.lockout_minutes', '30', 'Minutes an account stays locked after too many failed attempts.'),
  ('session.idle_timeout_minutes', '15', 'Minutes of inactivity before a session ends (SH-17).'),
  ('password_reset.link_valid_minutes', '15', 'Minutes a password-reset email link stays valid.'),
  ('temporary_credential.expiry_minutes', '60', 'Minutes a Main-Management-issued temporary credential stays valid (MM-25).'),
  ('password.min_length', '8', 'Minimum password length.'),
  ('password.require_number', 'true', 'Password must include at least one digit.'),
  ('fiscal_year.start_month', 'null', 'Pending Q28: fiscal year start month (1-13, Ethiopian calendar). Set by Main Management once the accountant answers.'),
  ('fiscal_year.start_day', 'null', 'Pending Q28: fiscal year start day. Set by Main Management once the accountant answers.');
