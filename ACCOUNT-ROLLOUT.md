# Broke Student | Account rollout

## Founder view today

Download tools/founder.html from this branch and open it locally. It is outside the Vercel public directory. The page has no network access and contains no admin token. Run the first query shown there in the project owner's Supabase SQL Editor and paste just the summary cell. Use the expanded query after migration. Keep the Supabase login private and enable MFA.

Accounts count encrypted vaults. Supabase Authentication lists email identities from verification requests, which can include unfinished registrations. Older username accounts do not have an Auth entry. Guests stay in their browser. A recent write does not prove someone visited today. App telemetry and individual activity histories are not collected by this change.

## Safe tests

From a checkout with Node 22.13 or newer run:

    node build-vercel.mjs
    node tests/tracker.mjs
    node tests/accounts.mjs

Tests use disposable SQLite, a mock mail provider and fictional records only. No test code goes into public/. This cannot verify delivery, Supabase pooler privileges or real PostgreSQL policies.

## Before enabling accounts

1. Use a separate empty Supabase project with no live data. Review costs before provisioning. Never use production credentials for a preview.
2. As the database owner run sql/001-private-accounts.sql once. The migration adds a non-login bs_runtime role and grants it to postgres. Run sql/test-isolation.sql only in an empty test database. It rolls back its fixtures.
3. Use the correct server-only Supabase pooler DATABASE_URL per environment. Only enable SCOPED_VAULTS=true after migration. In that mode each transaction uses SET LOCAL ROLE bs_runtime before any application query. Without the flag, only existing login, recovery and sync are supported. The server still holds the existing owner credential. A dedicated limited login is a separate hardening step. Keep all credentials out of code, client HTML and logs.
4. Configure Supabase Auth email OTP in both Confirm signup and Magic link templates with {{ .Token }}. Set an expiry, provider rate limits and an approved sending domain with custom SMTP for external recipients. Enable REGISTRATION_ENABLED=true only in isolated testing first. Email verification binds the normalized address to a unique vault at creation. The app discards provider credentials. Logins and resets use the existing vault protocol. Changing an email address in Supabase does not rename a vault. Email alone cannot unlock records.
5. Verify two test inboxes, separate browser profiles, wrong and expired codes, legacy username login with a synthetic pre-upgrade vault, recovery and old key rejection, offline edits and concurrent-device conflicts. Check guest copy, encrypted restore, storage quota and service worker update on desktop and mobile. Keep the previous deployment and its database settings available. Review the privacy wording and email provider settings before inviting users.
6. Production builds check the current connection. With SCOPED_VAULTS=true they also check that the role is active and unscoped reads return no vaults. An unavailable check fails the build. The guest release keeps registration closed. The old application still works with the original schema columns and owner connection. To roll back the release, restore the prior deployment and leave records and policies intact.

## User guidance

Guest data is tied to one browser and domain. Before changing phones, browser profiles, or moving from the old Vercel address to brokestudent.app, use Settings → Download backup, then Restore backup on the new site once this feature is released. Verify your records before clearing the old site. Backup passwords cannot be reset. CSV is plaintext and does not contain all settings. Restoring replaces the selected records and display preferences. It does not merge datasets or transfer credentials. A guest copy remains on the original device after signup.

A recovery key is separate from a file password. A signed-in user can generate a recovery key in Settings. With no password and no key the account cannot be decrypted. The owner cannot recover lost guest records. Never request financial screenshots, email codes, passwords, keys or backup files from users.
