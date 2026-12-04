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
| 1. Foundation | Login, roles, users (password by email), change / forgot password with email OTP, settings, campuses, courses with campus batches, attendance machines (card scans into the CRM), activity log | Done |
| 2. Leads + Admission + Students | Leads and follow-ups, admission form (photo and documents on Cloudinary), roll no. (also the machine ID), student portal login | Done |
| 3. Fees | Admission fee voucher, monthly vouchers, Mark Paid (cash / bank), PAID stamp, student "My fees" | Done |
| 4. Attendance + Salary | Student and staff attendance from the machine, corrections, progress reports, course plan, hourly salary, salary slips | Done |
| 5. EOD + Dashboards + Live | EOD reports and reviews, dashboards, expenses, income and expense sheets, live server setup and handover | **This branch** |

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

## What Phase 2 adds

**Leads** (Admin adds and edits; Regional Manager and Super Admin view)
- Add a lead: name, phone, source, status, next call date, note. Today's date is saved with it.
- List with filters: campus (Super Admin), month, date, status (or "Pending"), source, name / phone, and "Calls due today". Cards: leads, pending, admitted, lost.
- Lead page: edit, follow-ups (what happened, new status, next call), full history newest first. Status changes are logged on their own.
- Leads and the admission form are separate.

**Admission form** (Admin for their campus; Super Admin for any campus), in the same order as the paper form:
1. Personal details: name, father's name, date of birth, gender, CNIC / B-Form, nationality, passport.
2. Contact: phone, **email (portal login)**, city, address.
3. Parent / guardian and emergency contact.
4. Education: Matric and Inter.
5. Courses and batch (only batches starting this month or later), discount %, and a live fee summary.
6. Photo and documents (Cloudinary).

On saving:
- **Roll no.** per campus and year: `FSD-26-001`, `FSD-26-002`, ….
- **Attendance machine ID** = the roll no. as a number: `2026001`. Scans that came in before the student was added are linked.
- **Portal login**: a random password is emailed. The student must change it at first login.
- **Vouchers** (made in Phase 3): with courses, 2 vouchers (admission fee + first month); without a course, 1 voucher (admission fee).
- **Discount**: up to the Settings limit is applied at once. More is saved as a request; Super Admin approves or rejects it.
- Two courses whose class times overlap in the same months cannot be taken together.

**Fee rules** (`backend/src/services/fees.js`): each course is charged only for its own months; its registration fee is added to its first month; the discount applies to course fees only; the admission fee is separate.

**Students**: list with filters (campus, name / roll no. / phone, course, admission month, status, discount waiting approval). Student page: courses, monthly fee plan, personal and guardian details, education, photo and documents, add a course later, edit details (name, father's name, CNIC and date of birth: Super Admin only), email a new portal password. Status stays **Admission pending** until the admission fee is paid (Phase 3).

**Student portal**: the student logs in and sees their own profile, courses and fee plan.

## What Phase 3 adds

**One document: the fee voucher.** There is no separate receipt. When Admin marks a voucher Paid, the same voucher shows a **PAID** stamp and a Payment box (paid on, cash or bank, transaction ID, who received or checked it). That is the proof of payment.

**When vouchers are made** (`backend/src/services/vouchers.js`):
- **Admission:** the admission fee voucher `AV-<roll no.>` (due in "Days to pay the admission fee"), and, if courses were chosen, the first month voucher. That is 2 vouchers, or 1 without a course.
- **Every month:** a voucher `FV-<campus>-<YYMM>-<roll seq>` for each student with a course running that month. The server checks every hour, so they appear on the 1st by themselves. Super Admin can also press "Make this month's vouchers". Running it again changes nothing.
- **Course added later:** its first month is billed at once. If that month's voucher is still unpaid it is updated; if it was already paid, an extra voucher (`…-2`) is made for the difference.
- **Discount approved later:** unpaid vouchers are updated. Paid ones never change.
- Due date of a monthly voucher is the Settings "fee due day".

**Paying** (only Admin):
- **Mark Paid → Cash:** for cash at the campus. Print the PAID voucher for the student.
- **Mark Paid → Bank:** after finding the roll no. and amount in the bank statement; transaction ID is optional.
- Paying the admission voucher makes the student **Active** (courses registered).
- Only Super Admin can **undo** a payment, with a reason. It stays in the voucher's history and the activity log.

**Pages**
- **Fees** (monthly): month, status (not paid / overdue / paid), course, search. Cards: billed, collected (cash / bank), to collect, overdue.
- **Admission fees**: the same for admission vouchers, by admission month.
- **Student page**: all the student's vouchers with Voucher and Mark Paid.
- **Student portal → My fees**: what to pay now, all vouchers, open and print any of them.
- **Settings**: bank name, account title and account no. printed on vouchers; days to pay the admission fee.

## What Phase 5 adds

**EOD reports**
- Every staff member (Regional Manager, Admin, HR, Instructor) sends **My EOD report** once a day. It is locked after sending.
- **EOD reports** page (Super Admin, Regional Manager): who sent and who is **Missing**. A missing day says *Absent, no report* (no machine scan that day) or *Not sent*. Filters: campus, role, date or last 7 days, status (sent, missing, not reviewed by me). Cards: sent, missing, reviewed by me, waiting.
- Report page:
  - two review boxes, **Regional Manager** and **Super Admin**; each marks only their own, with an optional note. A Regional Manager's own report has only the Super Admin box;
  - the person's last 6 working days;
  - Previous / Next through the list;
  - **Email a reminder** for a missing report.

**Money**
- **Expenses** (Admin, Regional Manager, Super Admin): rent, electricity and gas, internet, maintenance, stationery, marketing, other; plus *other income* (exam and retake fees). The person who entered an entry can delete it in the same month; Super Admin can delete any time.
- **Income sheet** and **Expense sheet** (Super Admin):
  - month and campus, by category per campus, % share, change vs last month, net profit and margin;
  - a 6-month chart with a table view;
  - **Export** to CSV (opens in Excel).
- Where the numbers come from:
  - **fee income** = vouchers marked Paid in that month;
  - **salaries** = the month's salary slips;
  - everything else = expense entries.

**Dashboards** (each role sees its own)
- **Super Admin:** active students, present today, fees collected and pending, profit this month, campus comparison, EOD reports today per campus, discounts waiting.
- **Regional Manager:** the same for the campus, leads this month, staff EOD today, not-paid list.
- **Admin:** leads, follow-ups due, vouchers not paid, collected, call list.
- **HR:** checked in, late today, missing check-outs, staff today.
- **Instructor:** present today, below 75%, progress reports saved, who is not in class.
- Everyone who has not sent today's EOD sees a reminder at the top.

**Live server**: see **[DEPLOY.md](DEPLOY.md)** (Docker, Nginx + HTTPS, attendance machines, secrets, backups). The server serves the built website and the API from one address (`FRONTEND_DIR`) and refuses to start in production with unsafe settings. **[HANDOVER.md](HANDOVER.md)** is the guide for the institute: who does what, first-day setup, daily and monthly routine.

## API overview (Phase 5)

| Method | Path | Who |
|---|---|---|
| POST | /api/eod { text } | Staff (today, once) |
| GET | /api/eod/mine | Staff |
| GET | /api/eod?date=YYYY-MM-DD\|last7&campus=&role=&status= | SA, RM |
| GET | /api/eod/day/:userId/:date | SA, RM (campus), or the person |
| POST | /api/eod/:id/review { note } | RM (own box, campus, not RM reports), SA (own box) |
| POST | /api/eod/remind { user, date } | SA, RM |
| GET / POST / DELETE | /api/finance/entries | SA, RM, Admin |
| GET | /api/finance/statement?kind=income\|expense&month=&campus= | SA |
| GET | /api/dashboard?campus= | Staff (contents depend on role) |

## What Phase 4 adds

Attendance is **never typed in**. It is worked out from the card scans every time (`backend/src/services/attendance.js`), plus hand corrections. So a late-arriving machine file or a correction changes the result straight away.

**Students** (roll no. = machine ID)
- A day counts when it is a working day, a course of the student runs that month, and the admission fee was paid on or before that day.
- **Present / Late** from the first scan of the day: late after the earliest class start + "Student is late after" minutes (Settings, default 15). No scan = **Absent**. Out time = last scan.
- **Instructor corrects** a day (Present / Late / Absent / Leave) with a reason. Leave does not count for or against the percentage. Removing a correction also needs a reason. All in the activity log.
- **Student attendance** page: month view (Present, Late, Absent, Leave, % with a red bar under 75%) or one day (in, out, status). Filters: campus, month, date, course, name / roll no., status. Click a student for the daily detail.
- **Progress reports**: per course batch and month: attendance %, weekly tests %, module exam and marks, teacher remark. Instructor saves; Admin, Regional Manager and Super Admin view. WhatsApp button opens a ready message to the guardian.
- **Course plan**: the Instructor adds weekly topics per batch (Planned / In progress / Done); Regional Manager and Super Admin pick an instructor and view.
- **Student portal**: My attendance (daily), My progress, and a short attendance box on My profile.

**Staff** (machine IDs 9001+) — hourly rules from the decisions file
- Check in = first scan, check out = last scan.
- **Late**: after the grace time, all late minutes are short. **Left early**: minutes before office end, no grace. **Absent**: the whole day is short. **Paid leave**: the first absent days, up to the Settings limit.
- **Missing check-out** (only one scan): the day counts as short until HR corrects it. Today never shows short while the person is still at work.
- Days before the **joining date** (Users → Joining date) count as short. **Holidays** (Settings) and off days are not working days. Overtime is not counted.
- Hours needed = working days × office hours. Hourly rate = salary ÷ hours needed. Deduction = short hours × rate.
- **HR corrects** a day (check in / check out, empty = absent) with a reason; logged.
- **Staff attendance** page (SA, RM, HR): month view (On time, Late, Left early, Absent, Paid leave, Short hours) or one day. Regional Manager sees no money.
- **Salaries** (SA, HR): salary, hours needed / worked, paid leave, short hours, deduction, payable, totals. **Make salary slips** after the month ends (making again replaces them with fresh figures, same slip numbers; a row shows *Changed* if attendance was corrected after). Slip: print or save as PDF.
- **My attendance** and **My salary slips** for every staff member.

**Settings**: Student late minutes, Holidays list. **Users**: Joining date.

## API overview (Phase 4)

| Method | Path | Who |
|---|---|---|
| GET | /api/attendance/students?month=&date=&campus=&q=&course=&status= | SA, RM, Admin, Instructor |
| GET | /api/attendance/students/:id?month= | SA, RM, Admin, Instructor |
| PUT / DELETE | /api/attendance/students/:id/days/:date | SA, Instructor (reason required) |
| GET | /api/attendance/staff?month=&date=&campus=&role=&q=&status= | SA, RM, HR |
| GET | /api/attendance/staff/:id?month= | SA, RM, HR (salary figures only SA / HR) |
| PUT / DELETE | /api/attendance/staff/:id/days/:date | SA, HR (reason required) |
| GET | /api/attendance/me?month= | Student or staff (own) |
| GET | /api/salaries?month=&campus=&role=&q= | SA, HR |
| POST | /api/salaries/slips { month, campus? } | SA, HR (finished months only) |
| GET | /api/salaries/slips/:id | SA, HR, or the owner |
| GET | /api/salaries/my-slips | Staff |
| GET | /api/progress/batches?campus=&month= | SA, RM, Admin, Instructor |
| GET / PUT | /api/progress?campus=&course=&startMonth=&month= | view: SA, RM, Admin, Instructor · save: SA, Instructor |
| GET | /api/progress/me · /api/progress/student/:id | Student · staff |
| GET / POST / PATCH / DELETE | /api/plans | view: SA, RM, Instructor · change: the Instructor |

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

## API overview (Phase 2)

| Method | Path | Who |
|---|---|---|
| GET | /api/leads | SA, RM, Admin |
| POST | /api/leads | Admin, SA |
| GET / PUT | /api/leads/:id | SA, RM, Admin (read) · Admin, SA (edit) |
| POST | /api/leads/:id/follow-ups | Admin, SA |
| GET | /api/students/batches | Admin, SA |
| POST | /api/students/preview | Admin, SA |
| GET / POST | /api/students | staff (list) · Admin, SA (admit) |
| GET | /api/students/me | Student |
| GET / PATCH | /api/students/:id | staff (read) · Admin, SA (edit) |
| POST | /api/students/:id/courses | Admin, SA |
| POST | /api/students/:id/discount | SA |
| POST | /api/students/:id/resend-login | Admin, SA |
| POST / DELETE | /api/students/:id/files | Admin, SA |

## API overview (Phase 3)

| Method | Path | Who |
|---|---|---|
| GET | /api/vouchers?type=monthly\|admission&month=&status=&q=&course= | SA, RM, Admin |
| POST | /api/vouchers/generate | SA |
| GET | /api/vouchers/student/:studentId | SA, RM, Admin |
| GET | /api/vouchers/student/me | Student |
| GET | /api/vouchers/:id | SA, RM, Admin, or the student it belongs to |
| POST | /api/vouchers/:id/pay | Admin |
| POST | /api/vouchers/:id/unpay | SA |
