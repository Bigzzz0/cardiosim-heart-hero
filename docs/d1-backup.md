# CardioSim D1 backups

The daily workflow runs on main at 20:00 UTC (03:00 Bangkok, scheduling delays possible). It targets cardiosim-staging-db unless CARDIOSIM_D1_DATABASE is configured. Check the target before enabling the schedule. Exports can temporarily block other D1 requests. The job never deploys the web application.

## One-time setup

1. Create a dedicated private R2 Standard bucket named cardiosim-research-backups, or set the repository variable CARDIOSIM_R2_BUCKET. Keep public access off, with no public domain and no expiry rules. Restrict access to authorized research custodians. Monitor storage and cost. Check the bucket periodically for missing days and keep an independent encrypted copy.
2. Add the following Actions secrets in repository settings. Avoid logs, commits and chat. Grant access only to trusted maintainers. Use a dedicated Cloudflare token restricted to the relevant account with D1 Edit for export.
   - CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN
   - CARDIOSIM_BACKUP_KEY, a random 32-byte AES key encoded as 64 hex characters. Store a recovery copy in an institutional password vault outside GitHub. Preserve previous keys for earlier backups.
   - CARDIOSIM_R2_ACCESS_KEY_ID and CARDIOSIM_R2_SECRET_ACCESS_KEY, the S3 credentials for Object Read & Write on this bucket only.
   - Optional CARDIOSIM_ALERT_WEBHOOK_URL for failure alerts. Enable GitHub Actions failure notifications independently.
3. In Actions open Daily Encrypted D1 Backup & Restore Verification, select Run workflow on main and leave the guard unchecked for the first rehearsal. Verify the run log ends with Private R2 read-back verified. Check the encrypted file and matching sidecar in d1/<database-name>/. No backup is published as a GitHub artifact.
4. For an existing staging database run again with protect_staging_players enabled to apply migration 0004 after the archive check. It blocks DELETE on players to prevent cascade loss. It leaves existing records untouched and does not stop direct edits to child tables. The scheduled job never runs the migration. New installations get the same trigger from schema.sql.
5. Confirm the first scheduled run and periodically check that it remains enabled. GitHub disables schedules in public repos after 60 days of inactivity. Review failures directly, including missing runs. An external missing-backup monitor is recommended.

## Restore rehearsal

Download both objects into a private directory on a trusted machine with Node 24. Supply the matching CARDIOSIM_BACKUP_KEY through a secret manager. Keep the original filenames. Run

```sh
node scripts/backup-d1.mjs --encrypt --verify-file /private/path/backup.sql.enc
```

The verifier checks the sidecar, decrypts in memory, replays SQL into isolated SQLite and checks integrity and foreign keys. The export job also compares restored table digests to those from the exported SQL. These checks do not compare against an independent live snapshot. Never import the dump over a live database for testing. For an actual recovery use a separate restricted database, invalidate restored sessions and OAuth flows and review the restored data before cutover.

- [D1 export permissions](https://developers.cloudflare.com/d1/best-practices/import-export-data/)
- [R2 credentials](https://developers.cloudflare.com/r2/api/tokens/)
- [Scheduled workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)
