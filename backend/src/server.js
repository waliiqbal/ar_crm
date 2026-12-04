import { env } from './config/env.js';
import { connectDb } from './config/db.js';
import { createApp } from './app.js';

await connectDb();
const app = createApp();
app.listen(env.port, () => {
  console.log(`AR CRM API running on http://localhost:${env.port}`);
});
