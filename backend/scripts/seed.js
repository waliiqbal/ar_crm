/**
 * First-time setup: creates the 3 campuses, the default rules and the Super Admin.
 * Run once:  npm run seed
 * The Super Admin gets a random password by email (and it is printed here once, in case email is not set up yet).
 */
import { DEFAULT_CAMPUSES, ROLES } from '../src/config/constants.js';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { Campus } from '../src/models/Campus.js';
import { getRules } from '../src/models/Setting.js';
import { User } from '../src/models/User.js';
import { sendMail, welcomeEmail } from '../src/utils/mailer.js';
import { generatePassword, hashSecret } from '../src/utils/password.js';

await connectDb();

for (const c of DEFAULT_CAMPUSES) {
  await Campus.updateOne({ code: c.code }, { $setOnInsert: c }, { upsert: true });
}
console.log(`Campuses: ${DEFAULT_CAMPUSES.map((c) => c.name).join(', ')}`);

await getRules();
console.log('Rules: default values saved (change them in Settings).');

const email = (env.seed.superAdminEmail || '').trim().toLowerCase();
if (!email) {
  console.log('SEED_SUPER_ADMIN_EMAIL is not set, so no Super Admin was created.');
} else if (await User.exists({ email })) {
  console.log(`Super Admin ${email} already exists. Nothing changed.`);
} else {
  const password = generatePassword();
  await User.create({ name: env.seed.superAdminName, email, role: ROLES.SUPER_ADMIN, campus: null, designation: 'Owner', passwordHash: await hashSecret(password), mustChangePassword: true });
  console.log(`Super Admin created: ${email}`);
  console.log(`Temporary password (shown once): ${password}`);
  try {
    const sent = await sendMail({ to: email, ...welcomeEmail({ name: env.seed.superAdminName, email, password, roleLabel: 'Super Admin' }) });
    if (!sent?.logged) console.log('The password was also emailed.');
  } catch (e) {
    console.log(`Email could not be sent (${e.message}). Use the password above.`);
  }
}

await disconnectDb();
