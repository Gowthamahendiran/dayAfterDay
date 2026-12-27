# Weight history migration

The app now uses `weight_tracker/{uid}_{YYYY-MM-DD}` at the top level.
The script checks the signed-in user's root records and the previous
`userTable/{uid}/weight_tracker/{date}` subcollection. Live data was not
inspected during implementation.

The dry run writes nothing. With `--apply`, the script copies eligible records
to missing canonical root documents and adds `unit: "kg"` to valid canonical
legacy root documents that lack a unit. The unit update preserves timestamps
and all other fields. It never deletes records or overwrites a destination's
weight or timestamps. Legacy records without a unit are assumed to be kg.
Conflicting source dates, invalid data and missing timestamps are reported
for review. A canonical root document takes precedence over other sources.
The script does not scan for orphaned root records lacking a userId.

## Run manually

1. Back up the source data using your usual Firebase backup/export process.
2. Confirm the project ID, account UID and web API key. The account must
   already be able to read its source records and read/write its destination.
3. Use Node 24 or newer with the project's dependencies installed. The script
   requires email/password sign-in for the selected account.

In a private PowerShell session, set the variables below. Avoid putting
passwords in command history or committing them.

```powershell
$env:WEIGHT_MIGRATION_API_KEY = Read-Host 'Firebase web API key'
$env:WEIGHT_MIGRATION_EMAIL = Read-Host 'Account email'
$secret = Read-Host 'Account password' -AsSecureString
$env:WEIGHT_MIGRATION_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
$projectId = Read-Host 'Firebase project ID'
$userId = Read-Host 'Firebase user UID'
node scripts/migrate-weight.mjs --project $projectId --uid $userId
```

Review the dry-run counts and skipped IDs. Resolve conflicting records
manually using the backup and your intended record for each date.
When satisfied, explicitly apply the copy and unit additions.

```powershell
node scripts/migrate-weight.mjs --project $projectId --uid $userId --apply
```

Repeat the dry run and compare the new history with the source. A failed
run may have copied some records already. Rerunning skips existing
destinations and leaves previously normalized documents unchanged.
Repeat for each user as needed.

Clear session variables afterward.

```powershell
Remove-Item Env:WEIGHT_MIGRATION_API_KEY, Env:WEIGHT_MIGRATION_EMAIL, Env:WEIGHT_MIGRATION_PASSWORD
$secret.Dispose()
```

The script does not change Firebase project settings or publish rules.
