# Security, backups and recovery

## How records are protected

- **Sign-in:** Supabase Auth. Session cookies can't be read by page scripts.
- **Invitation only:** signing in isn't enough. A person also needs an active entry in `members`.
- **Roles:** administrators manage everything, members add and edit, viewers only look.
- **Row Level Security:** on for every table. Each request runs in the database as the signed-in person, so a mistake in the app can't bypass it. The public API role has no access to any table.
- **Files:** kept in a private bucket. Links are made after an access check and expire in 60 seconds. File types and size are limited.
- **Keys:** Gemini, Supabase secret, push and Google keys stay on the server. Google connections are encrypted with AES-256-GCM.
- **Audit log:** written by the database for every change, and not editable from the app.
- **On devices:** records are never cached by the installed app.
- **Other protections:** cross-site writes are refused, security headers are set, AI and token endpoints are rate limited, and exported cells can't run as formulas.

## Backups

1. **Supabase:** check the backup options on your plan. The free plan has historically had no automatic backups, so use a paid plan once real data is in.
2. **In the app:** **Settings > Full backup as JSON** weekly, stored somewhere private. Uploaded files aren't inside it.
3. **Complete copy:** `pg_dump "$DIRECT_DATABASE_URL" -Fc -f backup.dump`

## Recovery

- **Deleted by mistake:** **Settings > Trash > Restore.** Links between records come back too.
- **Wrong edit:** the record's **Change history** shows what changed.
- **Whole database:** restore from Supabase's backups, or `pg_restore` into a new project, then update the connection settings.

## If something leaks

- **Person leaves:** **Settings > Team > Remove access.** Their AI connections end too.
- **Lost phone:** **Settings > Sign out on every device**, and remove the device under Reminders.
- **Exposed key:** create a new one at the provider, update the hosting settings, redeploy, and delete the old one.
