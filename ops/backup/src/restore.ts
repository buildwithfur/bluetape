import { main, required } from './env.ts';
import { restoreBackup } from './restore-backup.ts';
import { bucketFromEnv } from './storage.ts';

/** Restores a run (the newest unless named) into RESTORE_DATABASE_URL and the RESTORE bucket. */
await main('restore', () =>
  restoreBackup({
    backups: bucketFromEnv('BACKUP'),
    databaseUrl: required('RESTORE_DATABASE_URL'),
    photos: bucketFromEnv('RESTORE'),
    identityFile: required('AGE_IDENTITY_FILE'),
    id: process.argv[2],
  }),
);
