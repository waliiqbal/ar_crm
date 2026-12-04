import { v2 as cloudinary } from 'cloudinary';
import { env, isTest } from '../config/env.js';

const configured = () => Boolean(env.cloudinary.cloudName && env.cloudinary.apiKey && env.cloudinary.apiSecret);
let ready = false;

function init() {
  if (ready) return;
  cloudinary.config({ cloud_name: env.cloudinary.cloudName, api_key: env.cloudinary.apiKey, api_secret: env.cloudinary.apiSecret, secure: true });
  ready = true;
}

// In tests, files are "stored" here instead of Cloudinary.
export const fakeStore = [];

/** Uploads a file buffer. Returns { url, publicId }. */
export async function uploadFile(buffer, { folder, filename, mimetype }) {
  if (isTest || (!configured() && env.nodeEnv !== 'production')) {
    const publicId = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    fakeStore.push({ publicId, size: buffer.length, mimetype });
    // Local development without Cloudinary: keep the file inside the record so it still shows.
    const url = isTest ? `https://files.example.test/${publicId}/${encodeURIComponent(filename || 'file')}` : `data:${mimetype};base64,${buffer.toString('base64')}`;
    return { url, publicId };
  }
  if (!configured()) throw new Error('File storage (Cloudinary) is not set up.');
  init();
  const isPdf = mimetype === 'application/pdf';
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({ folder: `ar-crm/${folder}`, resource_type: isPdf ? 'raw' : 'image', use_filename: true, unique_filename: true }, (err, r) =>
      err ? reject(err) : resolve({ url: r.secure_url, publicId: r.public_id })
    );
    stream.end(buffer);
  });
}

export async function deleteFile(publicId, mimetype) {
  if (!publicId || isTest || !configured()) return;
  init();
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: mimetype === 'application/pdf' ? 'raw' : 'image' });
  } catch (e) {
    console.error('cloudinary delete failed', e.message);
  }
}
