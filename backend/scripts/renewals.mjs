// Runs the renewal reminders once (the engine also does this every hour). Usage: npm run renewals
import { runBilling } from '../api/index.js';
const r = await runBilling();
console.log(JSON.stringify({ time: new Date().toISOString(), level: 'info', msg: 'renewals checked', ...r }));
process.exit(0);
