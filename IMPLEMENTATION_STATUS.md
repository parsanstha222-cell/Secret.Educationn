# Implementation Status — Secret Education Finance & Management

This release is an **early operational foundation / MVP**, not a complete or certified accounting ERP. The application is intentionally empty of student, staff, course, batch, fee, payment, payroll, income and expense transactions. It creates only the Secret Education workspace and configurable master records such as the chart of accounts and expense categories.

## Working foundation included

- React + TypeScript + Vite frontend with English-only, responsive UI.
- Supabase Auth email/password sign-in and role profiles.
- One-time first Super Admin bootstrap function.
- Super Admin invitation Edge Function; service-role secret stays server-side.
- Organisation-scoped tables and role-aware Row Level Security policies.
- Roles: Super Admin, Finance Manager, Accountant, Cashier, HR / Payroll Officer, Auditor.
- Student admission workflow; optional initial course enrolment and fee invoice.
- Course and batch creation.
- Revenue by course dashboard view based on posted invoices and linked course enrolments.
- Monthly expense budgets with submission, maker-checker approval and approved-budget versus actual reporting for budgeted expense categories.
- Staff profile creation and listing.
- Fee invoice balances and partial fee receipt posting.
- Expense request and approval/posting workflow.
- Fixed monthly salary payroll generation, approval/posting, salary payment and advance recording.
- Database-generated journal entries for supported financial workflows.
- Deferred database validation that checks posted journal entries have at least two lines and debit equals credit at transaction commit.
- Trial balance and general ledger read views.
- Role-scoped dashboard summaries and historical chart data from database views.
- CSV exports and browser print views for supported screens.
- NPR formatting and Asia/Kathmandu local date formatting.

## Not yet implemented or not production-ready

- Student profile editing, status changes, and additional course enrolments after admission.
- Full installment plan management, scholarship approval, late fees, refunds and fee-aging workflow.
- Student/batch academic session administration UI.
- Staff profile editing, attendance, leave, hourly/class payroll, allowances, full deductions and payslip PDF generation.
- Automatic salary advance recovery against payroll; the outstanding advance balance is recorded but recovery workflow is not built.
- Vendor master UI, purchase orders, supplier bill settlement and accounts-payable ageing.
- Manual journal voucher creation, editing workflow for drafts, opening-balance import and chart-of-accounts administration UI.
- Bank statement import, reconciliation, cash closing and controlled bank transfer/contra UI.
- Full Profit & Loss, Balance Sheet and Cash Flow statement report builders. The current dashboard provides operational summary/charting and accounting read models, not all statutory statement formats.
- Nepal BS calendar conversion, tax-rule engine, PAN/VAT/TDS calculations and statutory tax return formats. Tax fields are not a calculation engine.
- Real PDF/XLSX generation; current report exports are CSV and browser printing.
- File attachment/document storage workflow.
- App-level automatic backup scheduler/restore UI. Configure managed Supabase backups and test restores separately.
- MFA enforcement, monitoring/alerting, rate limiting and formal incident response.
- End-to-end tests, database integration tests and a live Supabase RLS test matrix.

## Branding note

`public/logo-placeholder.svg` is a temporary mark. Replace it with the authorised Secret Education logo. The official public site did not expose readable CSS/logo source in the research session, so the current navy/blue/white/red palette is an approximation, not a verified exact colour match.

## Validation performed for this generated bundle

- TypeScript / TSX source transpile syntax check: 19 source files, no syntax diagnostics.
- A full `npm run typecheck` and `npm run build` could not be run in the generation environment because the dependency packages were not available in its offline npm cache and network package retrieval was unavailable.
- SQL migrations were reviewed statically but were not executed against a live Supabase project in this session.

Before entering real records, install dependencies locally, run the build, apply migrations to a disposable Supabase project, exercise each role with separate test accounts, verify journal postings and balances with the institute's accountant, and complete backup/restore testing.
