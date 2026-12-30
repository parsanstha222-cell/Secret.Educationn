-- Secret Education ERP: core tenant, identity, academic and finance schema.
-- No student, staff, course, batch, payment, payroll, income or expense rows are seeded.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  currency_code text not null default 'NPR' check (currency_code = 'NPR'),
  timezone text not null default 'Asia/Kathmandu',
  fiscal_year_start_month smallint not null default 7 check (fiscal_year_start_month between 1 and 12),
  pan_number text,
  vat_number text,
  address text,
  phone text,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.organizations (name, slug)
values ('Secret Education', 'secret-education')
on conflict (slug) do nothing;

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  organization_id uuid not null references public.organizations(id),
  full_name text not null default '',
  role text not null check (role in ('super_admin','finance_manager','accountant','cashier','hr_payroll','auditor')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.current_org_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select organization_id from public.profiles
  where user_id = auth.uid() and is_active = true
  limit 1;
$$;

create or replace function public.current_user_role()
returns text
language sql stable security definer
set search_path = public
as $$
  select role from public.profiles
  where user_id = auth.uid() and is_active = true
  limit 1;
$$;

create or replace function public.has_any_role(allowed text[])
returns boolean
language sql stable security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() = any(allowed), false);
$$;

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.academic_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null,
  starts_on date,
  ends_on date,
  status text not null default 'planned' check (status in ('planned','active','closed')),
  created_at timestamptz not null default now(),
  unique (organization_id, name),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  code text not null,
  name text not null,
  category text not null default 'Other',
  level text,
  duration_months integer check (duration_months is null or duration_months > 0),
  default_fee numeric(14,2) not null default 0 check (default_fee >= 0),
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table if not exists public.batches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  course_id uuid not null references public.courses(id),
  name text not null,
  starts_on date,
  ends_on date,
  schedule text,
  status text not null default 'planned' check (status in ('planned','active','completed','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, course_id, name),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  student_code text not null,
  full_name text not null,
  phone text,
  email text,
  guardian_name text,
  guardian_phone text,
  address text,
  date_of_birth date,
  gender text,
  admission_date date not null default current_date,
  status text not null default 'active' check (status in ('active','completed','withdrawn','suspended')),
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, student_code)
);

create table if not exists public.enrolments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  student_id uuid not null references public.students(id),
  course_id uuid not null references public.courses(id),
  batch_id uuid references public.batches(id),
  academic_session_id uuid references public.academic_sessions(id),
  admission_date date not null default current_date,
  course_fee numeric(14,2) not null default 0 check (course_fee >= 0),
  discount_amount numeric(14,2) not null default 0 check (discount_amount >= 0),
  status text not null default 'active' check (status in ('active','completed','withdrawn','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (discount_amount <= course_fee)
);

create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  code text not null,
  name text not null,
  account_type text not null check (account_type in ('asset','liability','equity','income','expense')),
  normal_balance text not null check (normal_balance in ('debit','credit')),
  parent_account_id uuid references public.accounts(id),
  is_system boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, code)
);

-- These are chart-of-account master definitions, not sample transactions or balances.
do $$
declare org uuid;
begin
  select id into org from public.organizations where slug = 'secret-education';
  insert into public.accounts (organization_id, code, name, account_type, normal_balance, is_system)
  values
    (org,'1000','Cash in Hand','asset','debit',true),
    (org,'1010','Bank Accounts','asset','debit',true),
    (org,'1100','Student Receivables','asset','debit',true),
    (org,'1200','Other Receivables','asset','debit',true),
    (org,'1500','Property and Equipment','asset','debit',true),
    (org,'2000','Accounts Payable','liability','credit',true),
    (org,'2100','Salary Payable','liability','credit',true),
    (org,'2200','Tax Payable','liability','credit',true),
    (org,'3000','Owner / Institutional Fund','equity','credit',true),
    (org,'4000','Course Fee Revenue','income','credit',true),
    (org,'4010','Admission and Other Fee Revenue','income','credit',true),
    (org,'5000','Salary and Teaching Expense','expense','debit',true),
    (org,'5100','Rent Expense','expense','debit',true),
    (org,'5200','Utilities Expense','expense','debit',true),
    (org,'5300','Marketing Expense','expense','debit',true),
    (org,'5400','Office and Administration Expense','expense','debit',true),
    (org,'5900','Other Operating Expense','expense','debit',true)
  on conflict (organization_id, code) do nothing;
end $$;

create table if not exists public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  account_id uuid not null references public.accounts(id),
  bank_name text not null,
  account_name text not null,
  account_number_masked text,
  branch_name text,
  opening_balance numeric(14,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, account_id)
);

create table if not exists public.fee_invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  invoice_number text not null,
  student_id uuid not null references public.students(id),
  enrolment_id uuid references public.enrolments(id),
  invoice_date date not null default current_date,
  due_date date,
  subtotal numeric(14,2) not null check (subtotal >= 0),
  discount_amount numeric(14,2) not null default 0 check (discount_amount >= 0),
  tax_amount numeric(14,2) not null default 0 check (tax_amount >= 0),
  total_amount numeric(14,2) not null check (total_amount >= 0),
  status text not null default 'posted' check (status in ('draft','pending_approval','posted','void')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (organization_id, invoice_number),
  check (discount_amount <= subtotal),
  check (total_amount = subtotal - discount_amount + tax_amount)
);

create table if not exists public.fee_invoice_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  invoice_id uuid not null references public.fee_invoices(id) on delete cascade,
  description text not null,
  quantity numeric(12,2) not null default 1 check (quantity > 0),
  unit_amount numeric(14,2) not null check (unit_amount >= 0),
  line_total numeric(14,2) generated always as (quantity * unit_amount) stored
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  receipt_number text not null,
  student_id uuid not null references public.students(id),
  invoice_id uuid not null references public.fee_invoices(id),
  payment_date date not null default current_date,
  amount numeric(14,2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('cash','bank_transfer','cheque','esewa','khalti','card','other')),
  bank_account_id uuid references public.bank_accounts(id),
  reference_number text,
  notes text,
  status text not null default 'posted' check (status in ('pending','posted','reversed')),
  journal_entry_id uuid,
  received_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (organization_id, receipt_number)
);

create table if not exists public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  payment_id uuid not null references public.payments(id) on delete cascade,
  invoice_id uuid not null references public.fee_invoices(id),
  amount numeric(14,2) not null check (amount > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  employee_code text not null,
  full_name text not null,
  phone text,
  email text,
  role_title text not null,
  department text,
  subjects text[] not null default '{}',
  employment_type text not null default 'full_time' check (employment_type in ('full_time','part_time','contract','hourly')),
  monthly_salary numeric(14,2) not null default 0 check (monthly_salary >= 0),
  joined_on date,
  status text not null default 'active' check (status in ('active','inactive','left')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, employee_code)
);

create table if not exists public.salary_advances (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  staff_id uuid not null references public.staff(id),
  advance_date date not null default current_date,
  amount numeric(14,2) not null check (amount > 0),
  recovered_amount numeric(14,2) not null default 0 check (recovered_amount >= 0 and recovered_amount <= amount),
  notes text,
  status text not null default 'posted' check (status in ('pending_approval','posted','reversed')),
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null,
  account_id uuid not null references public.accounts(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table if not exists public.vendors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null,
  phone text,
  email text,
  pan_number text,
  address text,
  created_at timestamptz not null default now()
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  expense_number text not null,
  expense_date date not null default current_date,
  category_id uuid not null references public.expense_categories(id),
  vendor_id uuid references public.vendors(id),
  description text not null,
  amount numeric(14,2) not null check (amount > 0),
  payment_status text not null default 'unpaid' check (payment_status in ('paid','unpaid')),
  payment_method text check (payment_method is null or payment_method in ('cash','bank_transfer','cheque','esewa','khalti','card','other')),
  bank_account_id uuid references public.bank_accounts(id),
  receipt_reference text,
  status text not null default 'pending_approval' check (status in ('draft','pending_approval','approved','rejected','void')),
  journal_entry_id uuid,
  created_by uuid default auth.uid() references auth.users(id),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, expense_number),
  check ((payment_status = 'unpaid') or payment_method is not null)
);

create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  journal_number text not null,
  entry_date date not null default current_date,
  description text not null,
  source_type text not null,
  source_id uuid,
  status text not null default 'posted' check (status in ('draft','posted','reversed')),
  reversed_from uuid references public.journal_entries(id),
  created_by uuid references auth.users(id),
  posted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (organization_id, journal_number)
);

create table if not exists public.journal_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  journal_entry_id uuid not null references public.journal_entries(id) on delete restrict,
  account_id uuid not null references public.accounts(id),
  description text,
  debit numeric(14,2) not null default 0 check (debit >= 0),
  credit numeric(14,2) not null default 0 check (credit >= 0),
  student_id uuid references public.students(id),
  staff_id uuid references public.staff(id),
  vendor_id uuid references public.vendors(id),
  check ((debit > 0 and credit = 0) or (credit > 0 and debit = 0))
);

alter table public.payments
  add constraint payments_journal_entry_fk foreign key (journal_entry_id) references public.journal_entries(id) on delete restrict;
alter table public.expenses
  add constraint expenses_journal_entry_fk foreign key (journal_entry_id) references public.journal_entries(id) on delete restrict;

create table if not exists public.audit_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id),
  actor_id uuid references auth.users(id),
  action text not null,
  entity_type text not null,
  entity_id text,
  old_values jsonb,
  new_values jsonb,
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  organization_id uuid primary key references public.organizations(id),
  receipt_prefix text not null default 'SE-RC',
  invoice_prefix text not null default 'SE-INV',
  expense_prefix text not null default 'SE-EX',
  journal_prefix text not null default 'SE-JV',
  fiscal_year_label text,
  updated_at timestamptz not null default now()
);
insert into public.app_settings (organization_id)
select id from public.organizations where slug = 'secret-education'
on conflict (organization_id) do nothing;

create index if not exists students_org_name_idx on public.students (organization_id, full_name);
create index if not exists students_org_phone_idx on public.students (organization_id, phone);
create index if not exists invoices_org_student_idx on public.fee_invoices (organization_id, student_id, invoice_date desc);
create index if not exists payments_org_date_idx on public.payments (organization_id, payment_date desc);
create index if not exists expenses_org_date_idx on public.expenses (organization_id, expense_date desc);
create index if not exists journal_entries_org_date_idx on public.journal_entries (organization_id, entry_date desc);
create index if not exists journal_lines_org_account_idx on public.journal_lines (organization_id, account_id);

-- Updated timestamp triggers.
do $$
declare t text;
begin
  foreach t in array array['organizations','courses','batches','students','enrolments','staff','expenses'] loop
    execute format('drop trigger if exists %I_set_updated_at on public.%I', t, t);
    execute format('create trigger %I_set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- RLS is enabled on every browser-accessible table.
do $$
declare t text;
begin
  foreach t in array array[
    'organizations','profiles','academic_sessions','courses','batches','students','enrolments',
    'accounts','bank_accounts','fee_invoices','fee_invoice_lines','payments','payment_allocations',
    'staff','salary_advances','expense_categories','vendors','expenses','journal_entries',
    'journal_lines','audit_events','app_settings'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Organisation-scoped policies. Role checks are performed for writes.
create policy "org members read organization" on public.organizations for select
using (id = public.current_org_id());
create policy "users read own profile" on public.profiles for select
using (user_id = auth.uid() or (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager'])));

create policy "org sessions read" on public.academic_sessions for select using (organization_id = public.current_org_id());

create policy "org courses read" on public.courses for select using (organization_id = public.current_org_id());
create policy "managers create courses" on public.courses for insert with check (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant']));
create policy "org batches read" on public.batches for select using (organization_id = public.current_org_id());
create policy "managers create batches" on public.batches for insert with check (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant']));

create policy "org students read" on public.students for select using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant','cashier','auditor']));

create policy "org enrolments read" on public.enrolments for select using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant','cashier','auditor']));

create policy "org accounts read" on public.accounts for select using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant','auditor']));
create policy "org bank accounts read" on public.bank_accounts for select using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant','cashier','hr_payroll','auditor']));

create policy "org invoices read" on public.fee_invoices for select using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant','cashier','auditor']));
create policy "org invoice lines read" on public.fee_invoice_lines for select using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant','cashier','auditor']));
create policy "org payments read" on public.payments for select using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant','cashier','auditor']));
create policy "org payment allocations read" on public.payment_allocations for select using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant','cashier','auditor']));

create policy "org staff read" on public.staff for select using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant','hr_payroll','auditor']));
create policy "hr create staff" on public.staff for insert with check (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','hr_payroll']));
create policy "hr read advances" on public.salary_advances for select using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','hr_payroll','accountant','auditor']));

create policy "org expense categories read" on public.expense_categories for select using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant','auditor']));
create policy "org vendors read" on public.vendors for select using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant','auditor']));
create policy "org expenses read" on public.expenses for select using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant','auditor']));
create policy "finance create pending expenses" on public.expenses for insert with check (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant']) and status in ('draft','pending_approval') and journal_entry_id is null and approved_by is null);

create policy "org journal read" on public.journal_entries for select using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant','auditor']));
create policy "org journal lines read" on public.journal_lines for select using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant','auditor']));
create policy "org audit read" on public.audit_events for select using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','auditor']));
create policy "org settings read" on public.app_settings for select using (organization_id = public.current_org_id());
create policy "admins update settings" on public.app_settings for update using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager'])) with check (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager']));

-- One-time helper for the first administrator. Execute as the project owner in SQL Editor.
-- Replace the email and run once, after creating that user in Supabase Auth.
create or replace function public.bootstrap_first_admin(admin_email text)
returns void
language plpgsql security definer
set search_path = public, auth
as $$
declare v_user_id uuid; v_org_id uuid;
begin
  if exists (select 1 from public.profiles where is_active = true) then
    raise exception 'An active administrator/profile already exists. Bootstrap is closed.';
  end if;
  select id into v_user_id from auth.users where lower(email) = lower(admin_email) limit 1;
  if v_user_id is null then raise exception 'No Auth user found for that email.'; end if;
  select id into v_org_id from public.organizations where slug = 'secret-education' limit 1;
  insert into public.profiles (user_id, organization_id, full_name, role, is_active)
  values (v_user_id, v_org_id, coalesce((select raw_user_meta_data->>'full_name' from auth.users where id = v_user_id), 'System Administrator'), 'super_admin', true);
end;
$$;
revoke all on function public.bootstrap_first_admin(text) from public, anon, authenticated;

comment on function public.bootstrap_first_admin(text) is 'One-time owner-only bootstrap. Run from Supabase SQL Editor after creating the first Auth user.';
