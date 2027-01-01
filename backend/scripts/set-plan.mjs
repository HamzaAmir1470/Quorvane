// Manual billing, for any payment method: npm run set-plan -- someone@example.com trader 31
// Gives the account that plan for the number of days (leave it out for no end date). Use "starter" or --cancel to end it.
import { MongoClient } from 'mongodb';
import { applySubscription } from '../billing.js';
const [email, plan, days] = process.argv.slice(2).filter(a => a !== '--cancel'), cancel = process.argv.includes('--cancel');
if (!email || !plan) { console.error('Usage: npm run set-plan -- <email> <plan id> [days] [--cancel]'); process.exit(1); }
const client = await new MongoClient(process.env.MONGODB_URI).connect();
try {
  const db = client.db();
  const r = await applySubscription(db.collection('users'), { email, plan, status: cancel ? 'canceled' : 'active', renews: days ? new Date(Date.now() + +days * 864e5) : null, ref: 'manual' });
  await db.collection('audit').insertOne({ user: r.email, kind: 'billing', action: `Plan set to ${r.plan} (${r.status}) by the owner`, detail: { source: 'manual', renews: r.renews }, at: new Date() });
  console.log('Done:', r);
} catch (e) { console.error(e.detail ?? e.message); process.exitCode = 1; }
finally { await client.close(); }
