-- The linked Google address, shown to its owner in the settings. Taken from the ID token at link and sign-in
-- (the token itself is never stored). Deleted with the binding on email change, erasure and restore.
-- IF NOT EXISTS: development databases applied this once as 022_google_account_email.sql.
ALTER TABLE auth_accounts ADD COLUMN IF NOT EXISTS email text;
