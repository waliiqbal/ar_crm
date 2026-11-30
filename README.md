# AR CRM

Web CRM for AR Aerospace: enquiries, admissions, fees, attendance, staff and salary across all campuses.
The full brief is in [docs/](docs/).

**Stack:** Next.js 15 (App Router, TypeScript) · MongoDB + Mongoose · NextAuth (email + password) · Tailwind CSS + shadcn/ui · lucide-react

## Run it locally

Needs Node 20+ and MongoDB 7 (`mongod` and `mongosh` on your PATH).

```bash
npm install
cp .env.example .env.local      # then set NEXTAUTH_SECRET (openssl rand -base64 32)
npm run db:start                # local MongoDB replica set on port 27018 (needed for transactions)
npm run seed                    # wipes the database and loads sample data
npm run dev                     # http://localhost:3000
```

`npm run db:start` keeps its data in `./.data` and does not touch any other MongoDB on the machine.
To use MongoDB Atlas instead, put the Atlas connection string in `MONGODB_URI` and skip `db:start`.

Other scripts: `npm run build`, `npm run lint`, `npm run typecheck`.

## Seed logins

| Who | Login | Password |
| --- | --- | --- |
| Super Admin (all campuses) | `director@araerospace.pk` | `Admin@123` |
| Campus Manager | `manager.<code>@araerospace.pk` | `Staff@123` |
| Admin (reception) | `admin.<code>@araerospace.pk` | `Staff@123` |
| Accountant | `accounts.<code>@araerospace.pk` | `Staff@123` |
| Instructor | `instructor1.<code>@araerospace.pk`, `instructor2.<code>@araerospace.pk` | `Staff@123` |
| Student | roll number, e.g. `KHI-26-001` | `Student@123` |

`<code>` is the campus code in lower case: `khi`, `fsd`, `isb`, `lhr`. Each campus has 8 students (`KHI-26-001` … `KHI-26-008`).

## How it is organised

| Path | What |
| --- | --- |
| `src/lib/roles.ts` | Roles, the sidebar per role and which pages each role may open. The single source of truth. |
| `src/lib/context.ts` | `getCtx()`: who is logged in, with which role, for which campus. Reloads the user from the DB on every request. |
| `src/lib/guard.ts` | `requirePage()` for pages and `api()` for API routes. Login, role and errors are handled here. |
| `src/lib/audit.ts` | `audit()`: writes to the insert-only audit log. |
| `src/lib/format.ts` | PKR, dates and times in Pakistani formats (`PKR 25,000`, `07 Nov 2026`, `9:05 AM`). |
| `src/models/` | Mongoose models. Money is stored in **paisa** (integers). |
| `src/models/Counter.ts` | `nextSeq()`: atomic roll and receipt numbers (`findOneAndUpdate` + `$inc`). |
| `src/components/app/` | Shared UI: page header, summary cards, status pills, table, side panel, empty states. |

### Rules built in so far

- **Campus isolation:** staff and students only ever see their own campus. Super Admin picks a campus or "All campuses" in the top bar.
- **Role used:** a person can hold several roles and switches between them from the user menu. Each action is logged under the role in use.
- **Server checks:** every page and API route checks role and campus on the server. Hiding a menu item is never the only protection.
- **Audit log:** every login and change is recorded with old and new values. The model blocks all updates and deletes.
- **Attendance machine key:** each campus has a secret key (Settings → Campuses → open a campus) for the punch API, which comes in step 4.

## Deploying to Vercel

Set `MONGODB_URI` (Atlas), `NEXTAUTH_SECRET` and `NEXTAUTH_URL` (your site URL) in the project's environment variables.
