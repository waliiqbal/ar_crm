# AR Aerospace CRM — handover guide

A short guide for the institute: who does what, the first-day setup, and the daily and monthly routine.

## Logins

- Everyone logs in with their **email**. A random password is emailed when the account is made and must be changed at first login.
- **Forgot password:** an OTP is sent to the email (valid 10 minutes, 5 tries).
- Staff accounts are made by the Super Admin in **Users**. Student accounts are made by the **admission form**.

## First-day setup (Super Admin)

1. **Settings:**
   - office timing, grace time, paid leaves, working days, holidays;
   - student late minutes;
   - max discount, fee due day, admission fee;
   - the **bank account printed on vouchers**.
2. **Courses:** each course with monthly fee, registration fee, months, class time, and the campus batches (start month per campus).
3. **Users:** Regional Managers, Admins, HR and Instructors, with salary and **joining date**. Each gets a machine ID (9001, 9002, …) to enroll on the attendance machine.
4. **Machines and scans:** add each campus machine (see DEPLOY.md).
5. On the machine, enroll staff with their machine ID and students with their roll no. as a number (FSD-26-087 → 2026087).

## Who does what

| Role | Daily work in the CRM |
|---|---|
| **Admin** | Leads and follow-ups, admission form, **Mark Paid** (cash, or bank after checking the statement), expenses, EOD report |
| **Regional Manager** | Campus dashboard, reads and reviews staff EODs, fees (view), staff attendance (no salaries), course plans, expenses, own EOD |
| **HR** | Staff attendance, corrects missed punches (with reason), **Salaries → Make salary slips** each month, EOD report |
| **Instructor** | Student attendance corrections (with reason), monthly **progress reports**, course plan, EOD report |
| **Super Admin** | Everything, all campuses: dashboards, income and expense sheets, discount approvals, reviews RM EODs, undo a payment |
| **Student** | Portal: profile, attendance, progress, fee vouchers |

## Daily

- Staff scan in and out on the machine. Students scan when they arrive.
- **Before leaving**, every staff member sends the **EOD report** (My EOD report). It is locked after sending.
- The Regional Manager reviews the campus EODs; the Super Admin reviews the RMs' (and anyone's).
- Admin checks the bank statement and uses **Mark Paid → Bank** (or Cash at the desk).

## Monthly

1. **1st of the month:** monthly fee vouchers appear by themselves in each student's portal.
2. **First days of the month:**
   - HR opens **Salaries** for last month;
   - fixes any **Missing check-out** days (Staff attendance → open the person → Correct);
   - then **Make salary slips**.
3. **During the month:**
   - Admin enters bills on **Expenses** (rent, electricity, stationery, marketing…);
   - Instructors save **progress reports**.
4. **Month end:** the Super Admin reads the **Income sheet** and **Expense sheet**. Fee income comes from Paid vouchers, and salaries from the slips. **Export** downloads a CSV that opens in Excel.

## Good to know

- **Corrections and undo** are always saved with who, when and why in the **Activity log**.
- **Vouchers:** a Paid voucher never changes. A discount approved later updates only the unpaid ones.
- **Attendance** is always worked out again from the machine scans. A late machine file or a correction updates the reports straight away.
- **Before going live:** change every testing password and key (see DEPLOY.md).
