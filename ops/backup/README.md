# Backups

A scheduled job that copies the Postgres database and every photo, encrypted,
to a private bucket outside Railway. It shares no code with the app. To recover
from a backup, follow [the runbook](../../docs/runbooks/recovery.md).

| | |
|---|---|
| Backup | 08:00 and 20:00 Singapore time, on Railway |
| Kept | 30 days |
| Check | Hourly, on GitHub. Opens an issue when the newest backup is over 18 hours old or damaged, and closes it when backups are healthy |
| Encryption | [age](https://age-encryption.org), to a public key. The private key is only in the owner's password manager |

`src/runs.ts` describes what is in the bucket.

## Commands

| Command | What it does | Needs |
|---|---|---|
| `node src/backup.ts` | Takes a backup, reads it back, then removes old ones | `BACKUP_DATABASE_URL`, `BACKUP_AGE_RECIPIENT`, `PHOTOS_S3_*`, `BACKUP_S3_*` |
| `node src/check.ts` | Fails unless a recent backup is intact | `BACKUP_S3_*` |
| `node src/drill.ts [RUN_ID]` | Restores into a throwaway database and compares every table and photo | `BACKUP_S3_*`, `AGE_IDENTITY_FILE` |
| `node src/restore.ts [RUN_ID]` | Restores into an empty database and a photo bucket | `BACKUP_S3_*`, `RESTORE_S3_*`, `RESTORE_DATABASE_URL`, `AGE_IDENTITY_FILE` |

Each `*_S3_*` set is `ENDPOINT`, `BUCKET`, `ACCESS_KEY_ID` and
`SECRET_ACCESS_KEY`. Run the commands in this folder's Docker image, which has
the matching Postgres tools and `age`.

## Setup

1. **Key.** `age-keygen` prints a private and a public key. Save the private key
   in the password manager. The public key is `BACKUP_AGE_RECIPIENT`.
2. **Bucket.** Create a private R2 bucket. Lock its files for 7 days, so nobody
   can delete or replace a fresh backup, not even this job:
   `npx wrangler r2 bucket lock add BUCKET keep-7-days "" --retention-days 7`
3. **Bucket keys.** Two, each limited to this bucket: read and write for the
   job, read only for the check.
4. **Database login.** Run `reader.sql`. The job reads with this login and
   cannot write.
5. **Railway service.** Set these on the service itself, as Railway no longer
   reads `railway.toml` for new services: root directory `/ops/backup`, cron
   schedule `0 */12 * * *` (UTC), restart policy "Never", one replica, no public
   domain.
6. **GitHub.** Save the read-only key as the repository secrets `BACKUP_S3_*`.
   Scheduled workflows run from `main` only, and GitHub turns them off after 60
   days without a commit.
7. **Prove it.** Run the drill.
