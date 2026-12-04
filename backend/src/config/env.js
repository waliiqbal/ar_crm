import dotenv from 'dotenv';

// .env.local wins over .env. Both are git-ignored; only .env.example is committed.
dotenv.config({ path: '.env.local', quiet: true });
dotenv.config({ quiet: true });

const required = (name) => {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}. See backend/.env.example.`);
  return v;
};

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  mongoUri: required('MONGODB_URI'),
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  appUrl: process.env.APP_URL || 'http://localhost:5173',
  corsOrigins: (process.env.CORS_ORIGINS || process.env.APP_URL || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  timezone: process.env.TIMEZONE || 'Asia/Karachi',
  // Folder with the built React app (frontend/dist). When set, this server also serves the website.
  frontendDir: process.env.FRONTEND_DIR || '',
  // MAIL_MODE=smtp sends real email. MAIL_MODE=log only prints it (for local testing without SMTP).
  mailMode: process.env.MAIL_MODE || 'smtp',
  email: {
    host: process.env.EMAIL_HOST,
    port: Number(process.env.EMAIL_PORT || 587),
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
    from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  },
  seed: {
    superAdminName: process.env.SEED_SUPER_ADMIN_NAME || 'Super Admin',
    superAdminEmail: process.env.SEED_SUPER_ADMIN_EMAIL,
  },
};

export const isTest = env.nodeEnv === 'test';
export const isProd = env.nodeEnv === 'production';

// Stop a live server from starting with unsafe settings.
if (isProd) {
  const problems = [];
  if (env.jwtSecret.length < 32 || env.jwtSecret === 'change-me') problems.push('JWT_SECRET must be a long random text (32+ characters).');
  if (env.mailMode !== 'smtp') problems.push('MAIL_MODE must be smtp on the live server, or nobody gets their password.');
  if (!env.email.user || !env.email.pass) problems.push('EMAIL_USER and EMAIL_PASS are needed to send passwords and OTPs.');
  if (!env.cloudinary.cloudName) problems.push('Cloudinary settings are needed to store photos and documents.');
  if (!/^https:\/\//.test(env.appUrl)) console.warn('[env] APP_URL should be the https:// address of the live site.');
  if (problems.length) throw new Error(`Live server settings are not safe:\n- ${problems.join('\n- ')}`);
}
