import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import pg from 'pg';
import { checkBackup } from '../src/check-backup.ts';
import { exec } from '../src/exec.ts';
import { restoreBackup } from '../src/restore-backup.ts';
import { RUNS, completeRuns, readManifest, runId, runTime } from '../src/runs.ts';
import { takeBackup } from '../src/take-backup.ts';
import { memoryStorage } from './memory-storage.ts';

const SERVER = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/postgres';
const DAY = 24 * 60 * 60 * 1000;
const later = (days: number) => new Date(Date.now() + days * DAY);

const databases: string[] = [];
let folder: string;
let identityFile: string;
let recipient: string;
let source: string;
let photos: ReturnType<typeof memoryStorage>;
let backups: ReturnType<typeof memoryStorage>;

async function query(url: string, sql: string) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(sql)).rows;
  } finally {
    await client.end();
  }
}

async function createDatabase(): Promise<string> {
  const name = `backup_test_${randomUUID().replaceAll('-', '')}`;
  await query(SERVER, `CREATE DATABASE ${name}`);
  databases.push(name);
  const url = new URL(SERVER);
  url.pathname = name;
  return url.href;
}

const backup = (now?: Date) => takeBackup({ databaseUrl: source, photos, backups, recipient }, now);

before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'backup-test-'));
  identityFile = join(folder, 'key.txt');
  await exec('age-keygen', ['--output', identityFile]);
  recipient = (await exec('age-keygen', ['-y', identityFile])).toString().trim();
});

beforeEach(async () => {
  source = await createDatabase();
  await query(
    source,
    `CREATE SCHEMA drizzle;
     CREATE TABLE drizzle.__drizzle_migrations (id serial PRIMARY KEY, hash text NOT NULL);
     INSERT INTO drizzle.__drizzle_migrations (hash) VALUES ('one'), ('two');
     CREATE TABLE families (id text PRIMARY KEY, name text NOT NULL, settings jsonb);
     CREATE TABLE files (id text PRIMARY KEY, key text NOT NULL, family_id text REFERENCES families);
     CREATE INDEX files_family ON files (family_id);
     INSERT INTO families VALUES ('f1', 'Made-up family', '{"locale": "my"}'), ('f2', 'မိသားစု', NULL);
     INSERT INTO files VALUES ('p1', 'p1', 'f1'), ('p2', 'p2', 'f1');`,
  );
  photos = memoryStorage();
  backups = memoryStorage();
  await photos.put('p1', Buffer.from('first photo'), 'image/jpeg');
  await photos.put('p2', Buffer.from('second photo'), 'image/png');
});

after(async () => {
  for (const name of databases) await query(SERVER, `DROP DATABASE ${name}`);
  await rm(folder, { recursive: true });
});

test('a run id gives back its time', () => {
  const time = new Date('2026-12-28T04:05:06.789Z');
  assert.deepEqual(runTime(runId(time)), time);
});

test('a backup restores the database and its photos', async () => {
  const taken = await backup();
  assert.equal(taken.missingPhotos, 0);

  const target = await createDatabase();
  const restoredPhotos = memoryStorage();
  const result = await restoreBackup({ backups, databaseUrl: target, identityFile, photos: restoredPhotos });

  assert.deepEqual(result, {
    id: taken.id,
    tables: 3,
    rows: 6,
    photosChecked: 2,
    photosRestored: 2,
    missingPhotos: 0,
  });
  assert.deepEqual(await query(target, 'SELECT * FROM families ORDER BY id'), [
    { id: 'f1', name: 'Made-up family', settings: { locale: 'my' } },
    { id: 'f2', name: 'မိသားစု', settings: null },
  ]);
  assert.equal(restoredPhotos.files.get('p2')?.body.toString(), 'second photo');
  assert.equal(restoredPhotos.files.get('p2')?.contentType, 'image/png');
  // The next migration must not reuse an id.
  assert.deepEqual(
    await query(target, `INSERT INTO drizzle.__drizzle_migrations (hash) VALUES ('three') RETURNING id`),
    [{ id: 3 }],
  );
});

test('nothing readable is stored', async () => {
  await backup();
  for (const { body } of backups.files.values()) {
    for (const secret of ['Made-up family', 'first photo', '"p1"']) {
      assert.ok(!body.includes(secret));
    }
  }
});

test('a restore refuses a database that already holds tables', async () => {
  await backup();
  await query(source, `UPDATE families SET name = 'Changed since'`);
  await assert.rejects(restoreBackup({ backups, databaseUrl: source, identityFile }), /not empty/);
  assert.equal((await query(source, `SELECT * FROM families WHERE name = 'Changed since'`)).length, 2);
});

test('a photo is archived once, and again only when it changes', async () => {
  await backup();
  const first = (await readManifest(backups, (await completeRuns(backups)).at(-1)!)).photos;
  await photos.put('p2', Buffer.from('second photo, replaced'), 'image/png');
  await backup();
  const second = (await readManifest(backups, (await completeRuns(backups)).at(-1)!)).photos;
  assert.equal(second[0], first[0]);
  assert.notEqual(second[1], first[1]);
});

test('a photo the database lists but storage lost is counted', async () => {
  await photos.delete('p1');
  assert.equal((await backup()).missingPhotos, 1);
});

test('the check passes on a new backup and fails on an old one', async () => {
  await assert.rejects(checkBackup(backups), /no complete backup/);
  const { id } = await backup();
  assert.equal((await checkBackup(backups)).id, id);
  await assert.rejects(checkBackup(backups, later(19 / 24)), /19 hours old/);
});

test('the check fails when the newest run is unfinished and the last good one is old', async () => {
  const { id } = await backup();
  await backups.put(`${RUNS}${runId(later(1))}/database.dump.age`, Buffer.from('half'));
  assert.equal((await checkBackup(backups)).id, id);
  await assert.rejects(checkBackup(backups, later(1)), /24 hours old/);
});

test('the check and the restore fail on a damaged backup', async () => {
  const { id } = await backup();
  const { key } = (await readManifest(backups, id)).database;
  await backups.put(key, Buffer.from('damaged'));
  await assert.rejects(checkBackup(backups), /damaged/);
  await assert.rejects(
    restoreBackup({ backups, databaseUrl: await createDatabase(), identityFile }),
    /damaged/,
  );
});

test('the check fails when an archived photo is gone', async () => {
  const { id } = await backup();
  await backups.delete((await readManifest(backups, id)).photos[0]!);
  await assert.rejects(checkBackup(backups), /1 archived photos are missing/);
});

test('old runs, half-finished runs and unused photos are pruned', async () => {
  const old = await backup();
  const [oldPhoto] = (await readManifest(backups, old.id)).photos;
  await backups.put(`${RUNS}${runId(new Date())}-half/database.dump.age`, Buffer.from('half'));
  await photos.delete('p1');

  const recent = await backup(later(29));
  assert.deepEqual(await completeRuns(backups), [old.id, recent.id]);
  assert.equal(recent.pruned, 1); // The half-finished run.
  assert.ok(backups.files.has(oldPhoto!));

  const next = await backup(later(31));
  assert.deepEqual(await completeRuns(backups), [next.id]);
  assert.ok(!backups.files.has(oldPhoto!));
  assert.equal((await readManifest(backups, next.id)).photos.length, 1);
});

test('a failure never shows the database password', async () => {
  await assert.rejects(
    takeBackup({
      databaseUrl: 'postgres://user:hunter2@localhost:1/none',
      photos,
      backups,
      recipient,
    }),
    (error: Error) => !String(error.message).includes('hunter2'),
  );
});
