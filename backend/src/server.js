import { env } from './config/env.js';
import { connectDb } from './config/db.js';
import { createApp } from './app.js';
import { generateDueVouchers } from './services/vouchers.js';

await connectDb();
const app = createApp();
app.listen(env.port, () => {
  console.log(`AR CRM API running on http://localhost:${env.port}`);
});

// Monthly vouchers: checked at start and every hour, so the new month's vouchers appear on the 1st by themselves.
// Running it again changes nothing that is already there.
const runVoucherJob = () =>
  generateDueVouchers()
    .then((r) => r.made && console.log(`[vouchers] made ${r.made} new monthly vouchers`))
    .catch((e) => console.error('[vouchers] job failed', e.message));
runVoucherJob();
setInterval(runVoucherJob, 60 * 60 * 1000).unref();
