// Usage: npm run restore -- <backup file>                      shows what is in the file, changes nothing
//        npm run restore -- <backup file> --confirm RESTORE    puts every document back (insert or replace by _id)
//        add --replace to empty each collection first, and --only users,state to restore some collections
// Stop the engine before restoring, so the cycle does not write over the restored accounts.
import { MongoClient } from 'mongodb';
import { readBackup, restore } from '../ops/backup.js';
const args = process.argv.slice(2), file = args.find(a => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--confirm' && args[args.indexOf(a) - 1] !== '--only');
const flag = n => args.includes(n), value = n => args[args.indexOf(n) + 1];
if (!file) { console.error('Give the backup file: npm run restore -- backups/quorvane-....qvbak.gz'); process.exit(1); }
const parsed = await readBackup(file, process.env.BACKUP_PASSPHRASE || '').catch(e => { console.error(e.message); process.exit(1); });
console.log(`Backup from ${parsed.header.created}:`, parsed.header.collections);
if (value('--confirm') !== 'RESTORE') { console.log('Nothing was changed. Add --confirm RESTORE to restore it.'); process.exit(0); }
if (!process.env.MONGODB_URI) { console.error('MONGODB_URI is missing.'); process.exit(1); }
const client = await new MongoClient(process.env.MONGODB_URI).connect();
try { console.log('Restored:', await restore(client.db(), parsed, { replace: flag('--replace'), only: flag('--only') ? value('--only').split(',') : null })); }
finally { await client.close(); }
