import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main, required } from './env.ts';
import { exec } from './exec.ts';
import { restoreBackup } from './restore-backup.ts';
import { bucketFromEnv } from './storage.ts';

/**
 * Proves a backup can be restored. Run it in this folder's Docker image: it
 * starts an empty Postgres inside the container, restores into it and checks
 * every table and photo. The restored data goes away with the container.
 */
await main('drill', async () => {
  const started = Date.now();
  const data = join(await mkdtemp(join(tmpdir(), 'drill-')), 'data');
  await exec('initdb', ['--pgdata', data, '--username=postgres', '--auth=trust', '--encoding=UTF8']);
  await exec('pg_ctl', [
    'start', '--wait', '--pgdata', data, '--log', `${data}.log`,
    '--options', `-c listen_addresses=127.0.0.1 -c port=5433 -c unix_socket_directories=''`,
  ]);
  try {
    const result = await restoreBackup({
      backups: bucketFromEnv('BACKUP'),
      databaseUrl: 'postgres://postgres@127.0.0.1:5433/postgres',
      identityFile: required('AGE_IDENTITY_FILE'),
      id: process.argv[2],
    });
    return { ...result, seconds: Math.round((Date.now() - started) / 1000) };
  } finally {
    await exec('pg_ctl', ['stop', '--mode=immediate', '--pgdata', data]);
  }
});
