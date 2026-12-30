# Secret Education — Enterprise Finance & Management

A React + TypeScript + Vite application backed by Supabase Postgres, Auth and Row Level Security. The interface starts with **no student, course, staff, fee, payment, payroll, income or expense records**. The database migration creates only the institution workspace and system chart-of-account definitions (master data), not sample transactions.

> **Production status:** This is a structured, security-first foundation with working authentication, tenant scoping, student/course/staff/expense workflows, a fee-payment RPC, a journal/ledger foundation, reports and dashboard queries. It is not certified accounting software and must be configured and tested with the institution's accountant before live use. Do not import historical balances or use it for statutory reporting until the opening-balance, tax, payroll and period-close workflows have been reviewed.

## Technology

- React 19 + TypeScript
- Vite 8
- Supabase Auth + PostgreSQL + RLS + SQL RPCs
- Cloudflare Pages deployment
- Lucide icons and custom SVG/CSS charts

## 1. Create the Supabase project

1. Create a Supabase project.
2. Open **SQL Editor**.
3. Run `supabase/migrations/001_core_schema.sql`.
4. Run `supabase/migrations/002_finance_workflows.sql`.
5. Run `supabase/migrations/003_budgets_and_course_revenue.sql`.
6. Create the first user in **Authentication → Users** using the institute administrator's email. Public self-registration is not implemented or required.
7. Run `select public.bootstrap_first_admin('admin@example.com');` in SQL Editor, replacing the email with the exact Auth user's email. Run this only once, as the project owner.

The bootstrap function grants the initial Super Admin only when no active profile exists. After setup, keep public sign-up disabled. The `invite-user` Edge Function is included for Super Admin invitations; deploy it with `supabase functions deploy invite-user`. Supabase supplies the service-role key to the function runtime; never expose it in the browser.

## 2. Configure the project

1. Copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` using the values from Supabase **Connect**.
3. Never put a Supabase secret/service-role key into a `VITE_*` variable.

## 3. Run locally

Requires Node.js 22 or a currently supported Node.js release compatible with Vite 8.

```bash
npm install
npm run dev
```

Type-check and production build:

```bash
npm run typecheck
npm run build
npm run preview
```

## 4. Deploy to Cloudflare Pages

Connect the GitHub repository to Cloudflare Pages and use:

| Setting | Value |
|---|---|
| Framework preset | Vite |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | `/` |
| Environment variables | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` |

Configure both Preview and Production variables. Deploy again after changing environment variables.

## 5. Replace the temporary logo

The original Secret Education logo was not present in the files attached to this build session, and the public website did not expose a readable logo asset through the research browser. Replace `public/logo-placeholder.svg` with the institute's authorised logo and update the `src` in `src/components/Brand.tsx`. Keep the logo around 150–180 px wide in the sidebar header; do not stretch it.

The current palette is a restrained navy / blue / white with a red accent. The official site's exact CSS colour values could not be independently confirmed, so these are an approximation pending the authorised logo/brand guide.

## Current implemented workflows

- Email/password sign-in and sign-out using Supabase Auth.
- Profile/role lookup and role-aware navigation.
- Student admission + initial course enrolment/fee invoice, list and search.
- Course and batch create/list (read-only after creation in this release).
- Staff create/list (read-only after creation in this release).
- Expense create and approve (approval posts a double-entry journal through a database RPC; no direct edit/delete of posted records).
- Monthly expense budget submission and approval with an approved-budget versus actual-expense dashboard view.
- Revenue by course dashboard aggregation from posted fee invoices and linked enrolments.
- Student enrolment + fee invoice creation via a database function.
- Fee receipt/payment processing through an atomic database RPC.
- General ledger and trial balance read views, with a deferred database constraint that rejects unbalanced posted journals (manual journal entry creation is not yet exposed).
- Dashboard charts based on posted journal and operational data, with role-scoped KPI visibility.
- CSV export and browser print views for supported reports.
- Audit events for supported operations and a Super Admin-only user invitation Edge Function.

## Important items before production

1. Configure SMTP and Auth redirect URLs for the production domain.
2. Review RLS policies using separate test accounts for every role.
3. Have a Nepal-qualified accountant confirm the chart of accounts, fiscal-year cut-off, PAN/VAT/TDS treatment and payroll treatment.
4. Complete and test multiple course enrolments and student profile edits, salary advance recovery, vendor bill settlement, refunds, bank reconciliation, manual journal vouchers, opening balances, approval delegation and fiscal-period locks before recording those transactions live.
5. Configure scheduled database backups and perform a restore drill. Automatic database backup is configured in the Supabase project/plan, not by this frontend. A CSV export is not a substitute for a managed database backup.
6. Add monitoring, alerting, rate limits, stronger invitation-origin restrictions, MFA and a documented incident response procedure.
7. Do not allow deletion of posted transactions. A general reversal workflow is not yet exposed in the interface; do not attempt manual database edits to correct posted records.

## Supabase migration notes

Migrations are intentionally plain SQL so they can be audited and run in the Supabase SQL editor. The browser may call only published tables/functions permitted by RLS. Journal posting is done inside PostgreSQL functions to keep related records atomic. The `service_role` key is not used by the frontend.
