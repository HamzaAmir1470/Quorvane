// Usage: npm run backup   (reads backend/.env)
// Writes backups/quorvane-<time>.qvbak.gz into BACKUP_DIR (default ./backups) and keeps the newest BACKUP_KEEP (default 14).
// Set BACKUP_PASSPHRASE to encrypt the file. Schedule it with cron, for example every 6 hours:
//   0 */6 * * * cd /path/to/backend && npm run backup >> backups/backup.log 2>&1
import { MongoClient } from 'mongodb';
import { backupToDir } from '../ops/backup.js';
if (!process.env.MONGODB_URI) { console.error('MONGODB_URI is missing. Run this from the backend folder with npm run backup.'); process.exit(1); }
const client = await new MongoClient(process.env.MONGODB_URI).connect();
try {
  const r = await backupToDir(client.db(), process.env.BACKUP_DIR || './backups', { keep: +process.env.BACKUP_KEEP || 14, passphrase: process.env.BACKUP_PASSPHRASE || '' });
  console.log(JSON.stringify({ time: new Date().toISOString(), level: 'info', msg: 'backup written', file: r.file, collections: r.counts, encrypted: r.encrypted, sha256: r.sha256, removed: r.removed }));
  if (!r.encrypted) console.warn('Note: this backup is not encrypted. Set BACKUP_PASSPHRASE before copying it off the server.');
} catch (e) { console.error(JSON.stringify({ level: 'error', msg: 'backup failed', error: e.message })); process.exitCode = 1; }
finally { await client.close(); }
