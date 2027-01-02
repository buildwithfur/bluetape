import { main, required } from './env.ts';
import { bucketFromEnv } from './storage.ts';
import { takeBackup } from './take-backup.ts';

await main('backup', () =>
  takeBackup({
    databaseUrl: required('BACKUP_DATABASE_URL'),
    photos: bucketFromEnv('PHOTOS'),
    backups: bucketFromEnv('BACKUP'),
    recipient: required('BACKUP_AGE_RECIPIENT'),
  }),
);
