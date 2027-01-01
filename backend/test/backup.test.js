import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dump, parse, restore, backupToDir } from '../ops/backup.js';

// A tiny in-memory database with the calls the backup code uses.
function memoryDb(data) {
  return {
    data,
    listCollections: () => ({ toArray: async () => Object.keys(data).map(name => ({ name })) }),
    collection: name => ({
      find: () => ({ toArray: async () => structuredClone(data[name] ?? []) }),
      deleteMany: async () => { data[name] = []; },
      bulkWrite: async ops => { data[name] ??= []; for (const { replaceOne: { filter, replacement } } of ops) { const i = data[name].findIndex(d => String(d._id) === String(filter._id)); i >= 0 ? data[name][i] = replacement : data[name].push(replacement); } },
    }),
  };
}
const sample = () => ({ state: [{ _id: 'me@x.com', wallet: 1000, opened: new Date('2027-01-01T00:00:00Z') }], users: [{ _id: 'me@x.com', keys: { demo: { key: 'k', secret: 'sealed' } } }], audit: [{ _id: 1, user: 'me@x.com', kind: 'settings', at: new Date('2027-01-02T00:00:00Z') }] });

test('a backup restores every document exactly, dates included', async () => {
  const src = memoryDb(sample()), { data, counts } = await dump(src);
  assert.deepEqual(counts, { audit: 1, state: 1, users: 1 });
  const parsed = parse(data);
  assert.ok(parsed.collections.state[0].opened instanceof Date);
  const dst = memoryDb({ state: [{ _id: 'other@x.com' }] });
  await restore(dst, parsed);
  assert.equal(dst.data.state.length, 2, 'by default other documents stay');
  const only = memoryDb({ state: [{ _id: 'other@x.com' }] });
  await restore(only, parsed, { replace: true, only: ['state'] });
  assert.deepEqual(only.data.state, sample().state, '--replace makes the collection match the backup');
  assert.equal(only.data.users, undefined, '--only limits what is restored');
});

test('an encrypted backup needs the passphrase and hides the contents', async () => {
  const { data, encrypted } = await dump(memoryDb(sample()), { passphrase: 'correct horse battery staple' });
  assert.ok(encrypted);
  assert.ok(!data.includes(Buffer.from('sealed')));
  assert.throws(() => parse(data), /encrypted/);
  assert.throws(() => parse(data, 'wrong'), /Wrong BACKUP_PASSPHRASE/);
  assert.equal(parse(data, 'correct horse battery staple').collections.users[0].keys.demo.secret, 'sealed');
});

test('backups keep only the newest files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'qvbk-')), db = memoryDb(sample());
  for (let i = 0; i < 5; i++) await backupToDir(db, dir, { keep: 3, now: new Date(Date.UTC(2027, 0, 1, i)) });
  const files = (await readdir(dir)).sort();
  assert.equal(files.length, 3);
  assert.match(files[0], /2027-01-01T02/);
  assert.equal(parse(await readFile(join(dir, files[2]))).header.collections.state, 1);
});
