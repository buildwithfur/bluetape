import { checkBackup } from './check-backup.ts';
import { main } from './env.ts';
import { bucketFromEnv } from './storage.ts';

await main('backup_check', () => checkBackup(bucketFromEnv('BACKUP')));
