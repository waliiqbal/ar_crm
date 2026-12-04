# AR Aerospace CRM

CRM for AR Aerospace (Karachi, Faisalabad, Islamabad campuses).

```
ar_crm/
├── backend/    Node.js (Express) + MongoDB (Mongoose) API
├── frontend/   React (Vite) web app
└── README.md
```

## Build plan

| Phase | What | Status |
|---|---|---|
| 1. Foundation | Login, roles, users (password by email), change / forgot password with email OTP, settings, campuses, courses with campus batches, attendance machines (card scans into the CRM), activity log | **This branch** |
| 2. Leads + Admission + Students | Leads and follow-ups, admission form (photo and documents on Cloudinary), roll no. (also the machine ID), student portal login | Next |
| 3. Fees | Admission fee voucher, monthly vouchers, Mark Paid (cash / bank), PAID stamp, student "My fees" | |
| 4. Attendance + Salary | Student and staff attendance from the machine, progress reports, hourly salary, salary slips | |
| 5. EOD + Dashboards + Live | EOD reports and reviews, dashboards, income and expense sheets, deploy | |

## Run it on your computer

You need Node.js 20 or newer.

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env.local      # then fill in the values (MongoDB, email, JWT secret)
npm run seed                    # once: makes the 3 campuses, default rules and the Super Admin
npm run dev                     # API on http://localhost:4000
```

`npm run seed` creates the Super Admin from `SEED_SUPER_ADMIN_EMAIL`. A random password is printed once in the terminal and also emailed. You must change it at the first login.

Set `MAIL_MODE=log` in `.env.local` to print emails in the terminal instead of sending them (handy for testing).

### 2. Frontend

```bash
cd frontend
npm install
cp .env.example .env.local      # VITE_API_URL=http://localhost:4000
npm run dev                     # app on http://localhost:5173
```

### 3. Tests

```bash
cd backend
npm test
```

The tests use a local database at `mongodb://127.0.0.1:27017/ar_crm_test` (set `TEST_MONGODB_URI` to change it). They never touch the real database. Emails are captured, not sent.

## Secrets

`.env`, `.env.local` and every `.env.*` file except `.env.example` are git-ignored. Never commit real passwords or keys. Change (rotate) the MongoDB password, Gmail app password and Cloudinary secret before going live.

## What Phase 1 does

**Logins (everyone)**
- Login with email and password.
- Super Admin adds staff (name, phone, email, role, designation, campus, salary). The system makes a random password and emails it.
- First login: the person must choose their own password before anything else.
- Change password at any time (menu under your name, top right). Other sessions are logged out.
- Forgot password: a 6-digit code is emailed. It works once, expires in 10 minutes and allows 5 tries.
- Super Admin can email someone a new password, or deactivate them.

**Roles**
| Role | Phase 1 access |
|---|---|
| Super Admin | Everything, all campuses |
| Regional Manager | Own campus: users list, courses, machines and scans, activity log |
| Admin | Own campus: courses (add / edit, own campus batches only), machines and scans, upload machine file |
| HR | Own campus: users list, courses (view), machines and scans, upload machine file |
| Instructor | Courses (view), settings (view) |

**Settings** (Super Admin): office timing, grace time, paid leaves per month, working days, max discount %, fee due day, admission fee.

**Courses**: name, monthly fee, registration fee, duration, class timing and days, and for each campus the batch start months (all students of a campus batch start together). Money is stored in paisa.

**Attendance machines** (card scan). Each campus machine is added once by Super Admin. Scans reach the CRM in one of three ways:

1. **The machine sends by itself (best, live).** ZKTeco and similar machines with "Cloud server" / ADMS. On the machine: *Menu → Comm. → Cloud Server Setting*, server address = the API's domain, port = the API's port. The serial number saved in the CRM must match the machine. The machine calls `/iclock/cdata`.
2. **A program on a campus computer sends.** It posts to `POST /api/machine/scans` with header `X-Device-Token` (shown under *Setup* on the Machines page):
   ```json
   { "scans": [ { "userId": "9001", "time": "2026-12-04 09:02:11" } ] }
   ```
3. **Upload the export file.** CSV or ATTLOG `.dat` / `.txt` from the machine's USB export.

The same scan sent twice is stored once. Each scan is matched to a person by campus + machine ID:
- Staff get machine IDs 9001, 9002, … per campus (shown in Users).
- Students will use the number form of their roll no. (Phase 2), e.g. FSD-26-087 → 2026087.
- A scan with an unknown ID is kept and matched once that person is added.

Times from the machine are campus local time (Asia/Karachi).

**Activity log**: who added or changed users, rules, courses and machines, and machine file uploads.

## API overview (Phase 1)

| Method | Path | Who |
|---|---|---|
| POST | /api/auth/login | anyone |
| GET | /api/auth/me | logged in |
| POST | /api/auth/change-password | logged in |
| POST | /api/auth/forgot-password | anyone |
| POST | /api/auth/reset-password | anyone (with the emailed code) |
| GET / POST | /api/users | SA, RM, HR (list) · SA (add) |
| PATCH | /api/users/:id | SA |
| POST | /api/users/:id/reset-password | SA |
| GET / PUT | /api/settings | all staff (read) · SA (save) |
| GET | /api/settings/campuses | all staff |
| GET / POST / PUT | /api/courses | staff (read) · SA, Admin (add / edit) |
| GET / POST / PATCH | /api/devices | SA, RM, Admin, HR (read) · SA (add / edit) |
| POST | /api/devices/:id/import | SA, Admin, HR |
| GET | /api/scans | SA, RM, Admin, HR |
| POST | /api/machine/scans | campus computer, with device token |
| GET / POST | /iclock/cdata, /iclock/getrequest | ZKTeco machine (by serial number) |
| GET | /api/audit | SA, RM |
