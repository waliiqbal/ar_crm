# Going live

One Node.js server serves **both** the website and the API at one address (for example `https://crm.araerospace.pk`). The database stays on **MongoDB Atlas**, emails go through **Gmail SMTP** and photos and documents go to **Cloudinary**.

## Before you start

1. **Rotate every secret** that was shared during testing:
   - MongoDB Atlas: Database Access → edit the user → new password.
   - Gmail: delete the old App Password and make a new one.
   - Cloudinary: Settings → API Keys → generate a new secret.
2. Make a new `JWT_SECRET`:
   `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
3. In Atlas → **Network Access**, allow the live server's IP address. Remove `0.0.0.0/0` if it was added for testing.
4. Choose the domain, for example `crm.araerospace.pk`, and point its DNS A record at the server.

## The live settings file

Create `backend/.env.production` on the server. **Never commit it.**

```
NODE_ENV=production
PORT=4000
APP_URL=https://crm.araerospace.pk
CORS_ORIGINS=https://crm.araerospace.pk
TIMEZONE=Asia/Karachi
MONGODB_URI=mongodb+srv://...            # Atlas, new password
JWT_SECRET=...                           # 96 random hex characters
JWT_EXPIRES_IN=12h
MAIL_MODE=smtp
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_USER=...
EMAIL_PASS=...                           # new Gmail App Password
EMAIL_FROM=...
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
SEED_SUPER_ADMIN_NAME=...
SEED_SUPER_ADMIN_EMAIL=...
```

The server **refuses to start** in production if `JWT_SECRET` is short, `MAIL_MODE` is not `smtp`, or the email or Cloudinary settings are missing.

## Option A (recommended): a VPS with Docker

Use any small Linux VPS (1 vCPU, 1–2 GB RAM is enough). A VPS is recommended because the **attendance machines** must reach the server directly (see below).

```bash
# on the server, once
sudo apt install -y docker.io nginx certbot python3-certbot-nginx
git clone https://github.com/waliiqbal/ar_crm.git && cd ar_crm
nano backend/.env.production          # paste the settings above

# build and run
sudo docker build -t ar-crm .
sudo docker run -d --name ar-crm --restart unless-stopped -p 127.0.0.1:4000:4000 --env-file backend/.env.production ar-crm

# first Super Admin (once): prints a password and emails it
sudo docker exec -it ar-crm node scripts/seed.js
```

Nginx in front, with HTTPS for people and plain HTTP kept open **only for the machines** (`/etc/nginx/sites-available/ar-crm`):

```nginx
server {
    listen 80;
    server_name crm.araerospace.pk;
    # ZKTeco machines often cannot use HTTPS: keep /iclock on plain http.
    location /iclock/ { proxy_pass http://127.0.0.1:4000; proxy_set_header Host $host; proxy_set_header X-Forwarded-For $remote_addr; }
    location / { return 301 https://$host$request_uri; }
}
server {
    listen 443 ssl;
    server_name crm.araerospace.pk;
    client_max_body_size 12m;   # admission documents
    location / { proxy_pass http://127.0.0.1:4000; proxy_set_header Host $host; proxy_set_header X-Forwarded-For $remote_addr; proxy_set_header X-Forwarded-Proto $scheme; }
    # ssl_certificate lines are added by certbot
}
```

```bash
sudo ln -s /etc/nginx/sites-available/ar-crm /etc/nginx/sites-enabled/
sudo certbot --nginx -d crm.araerospace.pk
sudo nginx -t && sudo systemctl reload nginx
```

**Updating later** (after merging new work to `main`):

```bash
cd ar_crm && git pull
sudo docker build -t ar-crm . && sudo docker rm -f ar-crm
sudo docker run -d --name ar-crm --restart unless-stopped -p 127.0.0.1:4000:4000 --env-file backend/.env.production ar-crm
```

## Option B: Render / Railway (no server to manage)

1. Make a new **Web Service** from the GitHub repo and choose **Docker** (it uses the `Dockerfile`).
2. Add every setting from the file above as environment variables.
3. Health check path: `/api/health`.
4. Add the custom domain in the dashboard.
5. Run the seed once from the service shell: `node scripts/seed.js`.

On these platforms everything is HTTPS-only. If the attendance machine model cannot send to an HTTPS address, use option 2 or 3 in the next section, or choose option A.

## Attendance machines on the live server

Set this up per campus (**Machines and scans** page):
- **ADMS / Cloud server (best):** add the machine with its serial number. On the machine: Comm → Cloud Server Setting → server address `crm.araerospace.pk`, port `80`, HTTPS off. It shows as **Online** after its first contact.
- **Device API:** a small program on a campus PC reads the machine and posts to `/api/machine/scans` with the device key.
- **File upload:** Admin or HR uploads the machine's export file (CSV or ATTLOG).

## After going live

- Log in as Super Admin. Check **Settings**: office timing, grace time, holidays, fee due day, and the **real bank account**.
- Add campuses' staff in **Users** with salary and **joining date**.
- **Backups:** Atlas M10+ has automatic backups. On the free or shared tier, run `mongodump` regularly or upgrade before real data grows.
- **Gmail limit:** about 500 emails a day. For more, use a domain email service (for example Google Workspace, Brevo or Amazon SES). Only the `EMAIL_*` settings change.
- **Monitoring:** `/api/health` returns `{"ok":true}`. Point a free uptime monitor at it.
