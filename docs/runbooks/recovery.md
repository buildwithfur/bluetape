# Recovery

Never restore over the live database. Restore beside it, check it, then switch.
The restore command refuses a database that already has tables.

| What happened | Do this | Data lost |
|---|---|---|
| A bad deploy, data is fine | Roll back the deployment in Railway | None |
| Data was deleted or damaged | [Restore beside the live database](#restore) from a run before the damage | Up to 12 hours |
| Railway is down or the project is gone | Start Postgres and the root `Dockerfile` on another host, then [restore](#restore) | Up to 12 hours |
| Photos are gone | [Restore](#restore). Photos already in the bucket are left alone | Photos added since the last run |
| The "Backups need attention" issue opened | Read the backup service's log in Railway, fix the cause, run the service, then run the check | None |

## Before you start

- The private age key, from the password manager, saved to a file only you can
  read. Delete the file afterwards.
- `backup.env` with the variables listed in
  [the backup README](../../ops/backup/README.md#commands).
- The image: `docker build --tag bluetape-backup ops/backup`

## Drill

Changes nothing. Run it every three months, and after changing the backup code
or the Postgres version.

```sh
docker run --rm --env-file backup.env \
  --env AGE_IDENTITY_FILE=/key.txt --volume "$PWD/key.txt:/key.txt:ro" \
  bluetape-backup node src/drill.ts
```

`drill_ok` means every table, row, constraint, index, sequence and photo matched
what was recorded when the backup was taken.

## Restore

1. Find the run to use. Runs are named by their UTC time, under `v1/runs/` in the
   backup bucket. Without a name, the newest is used.
2. Run the drill on that run.
3. Create a new, empty Postgres with the same major version. Set
   `RESTORE_DATABASE_URL` to it, and `RESTORE_S3_*` to the photo bucket.
4. Restore:

   ```sh
   docker run --rm --env-file backup.env \
     --env AGE_IDENTITY_FILE=/key.txt --volume "$PWD/key.txt:/key.txt:ro" \
     bluetape-backup node src/restore.ts RUN_ID
   ```

5. Point the API's `DATABASE_URL` at the new database and deploy. The deploy
   applies any newer migrations.
6. Sign in, open Today and open a photo.
7. Run `ops/backup/reader.sql` on the new database, and update
   `BACKUP_DATABASE_URL`.
8. Keep the old database for a week.

Anything written after the run was taken is not in the restored database. If the
old database still opens, copy those rows across before deleting it.

## Not covered

- **Sign-in accounts** live in Clerk. The database keeps who belongs to which
  family, but not passwords.
- **Secrets** (API keys, Railway variables) belong in the password manager.
- **Deleted accounts** stay inside encrypted backups for about 31 days, and longer
  if backups stop, because old runs are removed only after a new one succeeds.
  After a restore, delete again any account removed since the run was taken.
