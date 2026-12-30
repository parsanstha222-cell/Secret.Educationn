-- Atomic financial workflows and read models.

insert into public.accounts (organization_id, code, name, account_type, normal_balance, is_system)
select id, code, name, account_type, normal_balance, true
from public.organizations
cross join (values
  ('1300','Employee Salary Advances','asset','debit'),
  ('2210','Other Payroll Deductions Payable','liability','credit')
) as seed(code,name,account_type,normal_balance)
on conflict (organization_id, code) do nothing;

insert into public.expense_categories (organization_id, name, account_id)
select o.id, seed.category_name, a.id
from public.organizations o
cross join (values
  ('Rent','5100'),
  ('Utilities','5200'),
  ('Marketing','5300'),
  ('Office & Administration','5400'),
  ('Other Operating','5900')
) as seed(category_name,account_code)
join public.accounts a on a.organization_id = o.id and a.code = seed.account_code
where o.slug = 'secret-education'
on conflict (organization_id, name) do nothing;

create table if not exists public.payroll_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  run_number text not null,
  period_start date not null,
  period_end date not null,
  payment_due_date date,
  status text not null default 'draft' check (status in ('draft','pending_approval','posted','partially_paid','paid','void')),
  total_gross numeric(14,2) not null default 0 check (total_gross >= 0),
  total_deductions numeric(14,2) not null default 0 check (total_deductions >= 0),
  total_net numeric(14,2) not null default 0 check (total_net >= 0),
  journal_entry_id uuid references public.journal_entries(id),
  created_by uuid references auth.users(id),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, run_number),
  check (period_end >= period_start),
  check (total_net = total_gross - total_deductions)
);

create table if not exists public.payroll_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  payroll_run_id uuid not null references public.payroll_runs(id) on delete cascade,
  staff_id uuid not null references public.staff(id),
  basic_salary numeric(14,2) not null default 0 check (basic_salary >= 0),
  allowances numeric(14,2) not null default 0 check (allowances >= 0),
  deductions numeric(14,2) not null default 0 check (deductions >= 0),
  tax_withheld numeric(14,2) not null default 0 check (tax_withheld >= 0),
  net_pay numeric(14,2) not null check (net_pay >= 0),
  paid_amount numeric(14,2) not null default 0 check (paid_amount >= 0 and paid_amount <= net_pay),
  unique (payroll_run_id, staff_id),
  check (net_pay = basic_salary + allowances - deductions)
);

create table if not exists public.payroll_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  payroll_item_id uuid not null references public.payroll_items(id),
  payment_number text not null,
  payment_date date not null default current_date,
  amount numeric(14,2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('cash','bank_transfer','cheque','esewa','khalti','card','other')),
  bank_account_id uuid references public.bank_accounts(id),
  journal_entry_id uuid references public.journal_entries(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (organization_id, payment_number)
);

alter table public.payroll_runs enable row level security;
alter table public.payroll_items enable row level security;
alter table public.payroll_payments enable row level security;
create policy "hr and finance read payroll runs" on public.payroll_runs for select
using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','hr_payroll','accountant','auditor']));
create policy "hr and finance read payroll items" on public.payroll_items for select
using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','hr_payroll','accountant','auditor']));
create policy "hr and finance read payroll payments" on public.payroll_payments for select
using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','hr_payroll','accountant','auditor']));

create or replace view public.invoice_balances
with (security_invoker = true)
as
select
  i.id,
  i.organization_id,
  i.invoice_number,
  i.student_id,
  s.student_code,
  s.full_name as student_name,
  i.enrolment_id,
  i.invoice_date,
  i.due_date,
  i.subtotal,
  i.discount_amount,
  i.tax_amount,
  i.total_amount,
  coalesce(sum(case when p.status = 'posted' then pa.amount else 0 end),0)::numeric(14,2) as amount_paid,
  (i.total_amount - coalesce(sum(case when p.status = 'posted' then pa.amount else 0 end),0))::numeric(14,2) as outstanding,
  i.status
from public.fee_invoices i
join public.students s on s.id = i.student_id
left join public.payment_allocations pa on pa.invoice_id = i.id
left join public.payments p on p.id = pa.payment_id
where i.status <> 'void'
group by i.id, s.student_code, s.full_name;

create or replace view public.trial_balance
with (security_invoker = true)
as
select
  a.id as account_id,
  a.organization_id,
  a.code,
  a.name,
  a.account_type,
  coalesce(sum(case when je.status = 'posted' then jl.debit else 0 end),0)::numeric(14,2) as total_debit,
  coalesce(sum(case when je.status = 'posted' then jl.credit else 0 end),0)::numeric(14,2) as total_credit,
  case when a.normal_balance = 'debit'
    then (coalesce(sum(case when je.status = 'posted' then jl.debit else 0 end),0) - coalesce(sum(case when je.status = 'posted' then jl.credit else 0 end),0))::numeric(14,2)
    else (coalesce(sum(case when je.status = 'posted' then jl.credit else 0 end),0) - coalesce(sum(case when je.status = 'posted' then jl.debit else 0 end),0))::numeric(14,2)
  end as balance
from public.accounts a
left join public.journal_lines jl on jl.account_id = a.id
left join public.journal_entries je on je.id = jl.journal_entry_id and je.status = 'posted'
where a.is_active = true
group by a.id;

create or replace view public.general_ledger_lines
with (security_invoker = true)
as
select
  jl.id,
  jl.organization_id,
  je.id as journal_entry_id,
  je.journal_number,
  je.entry_date,
  je.description as journal_description,
  je.source_type,
  a.code as account_code,
  a.name as account_name,
  jl.description as line_description,
  jl.debit,
  jl.credit,
  jl.student_id,
  jl.staff_id,
  jl.vendor_id
from public.journal_lines jl
join public.journal_entries je on je.id = jl.journal_entry_id
join public.accounts a on a.id = jl.account_id
where je.status = 'posted';

create or replace function public.write_audit_event(
  p_action text, p_entity_type text, p_entity_id text,
  p_old_values jsonb default null, p_new_values jsonb default null, p_reason text default null
)
returns void language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.audit_events (organization_id, actor_id, action, entity_type, entity_id, old_values, new_values, reason)
  values (public.current_org_id(), auth.uid(), p_action, p_entity_type, p_entity_id, p_old_values, p_new_values, p_reason);
end;
$$;
revoke all on function public.write_audit_event(text,text,text,jsonb,jsonb,text) from public, anon, authenticated;

create or replace function public.create_student_invoice(
  p_student_id uuid,
  p_course_id uuid,
  p_batch_id uuid,
  p_session_id uuid,
  p_admission_date date,
  p_course_fee numeric,
  p_discount numeric default 0,
  p_due_date date default null
)
returns uuid language plpgsql security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_org_id();
  v_enrolment uuid;
  v_invoice uuid;
  v_ar uuid;
  v_revenue uuid;
  v_number text;
  v_total numeric(14,2);
  v_journal uuid;
  v_journal_number text;
begin
  if v_org is null or not public.has_any_role(array['super_admin','finance_manager','accountant','cashier']) then
    raise exception 'Not authorised to create fee invoices.';
  end if;
  if p_course_fee < 0 or p_discount < 0 or p_discount > p_course_fee then
    raise exception 'Invalid course fee or discount.';
  end if;
  if not exists (select 1 from public.students where id = p_student_id and organization_id = v_org) then
    raise exception 'Student not found in this organisation.';
  end if;
  if not exists (select 1 from public.courses where id = p_course_id and organization_id = v_org and is_active = true) then
    raise exception 'Active course not found.';
  end if;
  if p_batch_id is not null and not exists (select 1 from public.batches where id = p_batch_id and organization_id = v_org and course_id = p_course_id) then
    raise exception 'Selected batch does not belong to the selected course.';
  end if;
  if p_session_id is not null and not exists (select 1 from public.academic_sessions where id = p_session_id and organization_id = v_org) then
    raise exception 'Academic session not found in this organisation.';
  end if;
  v_total := p_course_fee - p_discount;
  insert into public.enrolments (organization_id, student_id, course_id, batch_id, academic_session_id, admission_date, course_fee, discount_amount)
  values (v_org, p_student_id, p_course_id, p_batch_id, p_session_id, coalesce(p_admission_date,current_date), p_course_fee, p_discount)
  returning id into v_enrolment;
  v_number := 'SE-INV-' || to_char(coalesce(p_admission_date,current_date),'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
  insert into public.fee_invoices (organization_id, invoice_number, student_id, enrolment_id, invoice_date, due_date, subtotal, discount_amount, tax_amount, total_amount, created_by)
  values (v_org, v_number, p_student_id, v_enrolment, coalesce(p_admission_date,current_date), p_due_date, p_course_fee, p_discount, 0, v_total, auth.uid())
  returning id into v_invoice;
  insert into public.fee_invoice_lines (organization_id, invoice_id, description, quantity, unit_amount)
  select v_org, v_invoice, c.name, 1, v_total from public.courses c where c.id = p_course_id;

  select id into v_ar from public.accounts where organization_id = v_org and code = '1100';
  select id into v_revenue from public.accounts where organization_id = v_org and code = '4000';
  if v_total > 0 then
    v_journal_number := 'SE-JV-' || to_char(current_date,'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
    insert into public.journal_entries (organization_id, journal_number, entry_date, description, source_type, source_id, created_by)
    values (v_org, v_journal_number, coalesce(p_admission_date,current_date), 'Student fee invoice ' || v_number, 'fee_invoice', v_invoice, auth.uid())
    returning id into v_journal;
    insert into public.journal_lines (organization_id, journal_entry_id, account_id, description, debit, student_id)
    values (v_org, v_journal, v_ar, 'Student receivable - ' || v_number, v_total, p_student_id);
    insert into public.journal_lines (organization_id, journal_entry_id, account_id, description, credit, student_id)
    values (v_org, v_journal, v_revenue, 'Course fee revenue - ' || v_number, v_total, p_student_id);
  end if;
  perform public.write_audit_event('create','fee_invoice',v_invoice::text,null,jsonb_build_object('invoice_number',v_number,'total_amount',v_total,'student_id',p_student_id));
  return v_invoice;
end;
$$;
revoke all on function public.create_student_invoice(uuid,uuid,uuid,uuid,date,numeric,numeric,date) from public, anon;
grant execute on function public.create_student_invoice(uuid,uuid,uuid,uuid,date,numeric,numeric,date) to authenticated;

create or replace function public.record_fee_payment(
  p_invoice_id uuid,
  p_amount numeric,
  p_payment_method text,
  p_bank_account_id uuid default null,
  p_reference_number text default null,
  p_payment_date date default current_date,
  p_notes text default null
)
returns table(payment_id uuid, receipt_number text, journal_id uuid)
language plpgsql security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_org_id();
  v_student uuid;
  v_invoice_number text;
  v_total numeric(14,2);
  v_paid numeric(14,2);
  v_outstanding numeric(14,2);
  v_debit_account uuid;
  v_ar uuid;
  v_payment uuid;
  v_receipt text;
  v_journal uuid;
  v_journal_number text;
begin
  if v_org is null or not public.has_any_role(array['super_admin','finance_manager','accountant','cashier']) then
    raise exception 'Not authorised to receive student fees.';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Payment amount must be greater than zero.'; end if;
  if p_payment_method not in ('cash','bank_transfer','cheque','esewa','khalti','card','other') then raise exception 'Unsupported payment method.'; end if;
  select i.student_id, i.invoice_number, i.total_amount
    into v_student, v_invoice_number, v_total
  from public.fee_invoices i
  where i.id = p_invoice_id and i.organization_id = v_org and i.status = 'posted'
  for update;
  if v_student is null then raise exception 'Posted invoice not found.'; end if;
  select coalesce(sum(pa.amount),0) into v_paid
  from public.payment_allocations pa
  join public.payments p on p.id = pa.payment_id and p.status = 'posted'
  where pa.invoice_id = p_invoice_id;
  v_outstanding := v_total - v_paid;
  if p_amount > v_outstanding then raise exception 'Payment exceeds invoice outstanding amount (%).', v_outstanding; end if;

  if p_payment_method = 'cash' then
    select id into v_debit_account from public.accounts where organization_id = v_org and code = '1000';
  else
    if p_bank_account_id is null then raise exception 'Select a bank / wallet account for non-cash payments.'; end if;
    select ba.account_id into v_debit_account from public.bank_accounts ba
    where ba.id = p_bank_account_id and ba.organization_id = v_org and ba.is_active = true;
    if v_debit_account is null then raise exception 'Selected bank account is not active or not found.'; end if;
  end if;
  select id into v_ar from public.accounts where organization_id = v_org and code = '1100';
  v_receipt := 'SE-RC-' || to_char(coalesce(p_payment_date,current_date),'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
  insert into public.payments (organization_id, receipt_number, student_id, invoice_id, payment_date, amount, payment_method, bank_account_id, reference_number, notes, received_by)
  values (v_org, v_receipt, v_student, p_invoice_id, coalesce(p_payment_date,current_date), p_amount, p_payment_method, p_bank_account_id, p_reference_number, p_notes, auth.uid())
  returning id into v_payment;
  insert into public.payment_allocations (organization_id, payment_id, invoice_id, amount)
  values (v_org, v_payment, p_invoice_id, p_amount);
  v_journal_number := 'SE-JV-' || to_char(coalesce(p_payment_date,current_date),'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
  insert into public.journal_entries (organization_id, journal_number, entry_date, description, source_type, source_id, created_by)
  values (v_org, v_journal_number, coalesce(p_payment_date,current_date), 'Fee receipt ' || v_receipt || ' for ' || v_invoice_number, 'fee_payment', v_payment, auth.uid())
  returning id into v_journal;
  insert into public.journal_lines (organization_id, journal_entry_id, account_id, description, debit)
  values (v_org, v_journal, v_debit_account, 'Fee received - ' || v_receipt, p_amount);
  insert into public.journal_lines (organization_id, journal_entry_id, account_id, description, credit, student_id)
  values (v_org, v_journal, v_ar, 'Receivable settled - ' || v_receipt, p_amount, v_student);
  update public.payments set journal_entry_id = v_journal where id = v_payment;
  perform public.write_audit_event('record_payment','payment',v_payment::text,null,jsonb_build_object('receipt_number',v_receipt,'amount',p_amount,'invoice_id',p_invoice_id));
  return query select v_payment, v_receipt, v_journal;
end;
$$;
revoke all on function public.record_fee_payment(uuid,numeric,text,uuid,text,date,text) from public, anon;
grant execute on function public.record_fee_payment(uuid,numeric,text,uuid,text,date,text) to authenticated;

create or replace function public.approve_expense(p_expense_id uuid, p_reason text default null)
returns uuid language plpgsql security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_org_id();
  v_exp public.expenses%rowtype;
  v_expense_account uuid;
  v_credit_account uuid;
  v_journal uuid;
  v_journal_number text;
begin
  if v_org is null or not public.has_any_role(array['super_admin','finance_manager']) then
    raise exception 'Only a Super Admin or Finance Manager may approve expenses.';
  end if;
  select * into v_exp from public.expenses
  where id = p_expense_id and organization_id = v_org and status = 'pending_approval'
  for update;
  if v_exp.id is null then raise exception 'Pending expense not found.'; end if;
  select account_id into v_expense_account from public.expense_categories
  where id = v_exp.category_id and organization_id = v_org and is_active = true;
  if v_expense_account is null then raise exception 'Expense category is not mapped to an active account.'; end if;

  if v_exp.payment_status = 'unpaid' then
    select id into v_credit_account from public.accounts where organization_id = v_org and code = '2000';
  elsif v_exp.payment_method = 'cash' then
    select id into v_credit_account from public.accounts where organization_id = v_org and code = '1000';
  else
    select account_id into v_credit_account from public.bank_accounts
    where id = v_exp.bank_account_id and organization_id = v_org and is_active = true;
    if v_credit_account is null then raise exception 'An active bank / wallet account is required for this payment method.'; end if;
  end if;

  v_journal_number := 'SE-JV-' || to_char(v_exp.expense_date,'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
  insert into public.journal_entries (organization_id, journal_number, entry_date, description, source_type, source_id, created_by)
  values (v_org, v_journal_number, v_exp.expense_date, 'Expense ' || v_exp.expense_number || ': ' || v_exp.description, 'expense', v_exp.id, auth.uid())
  returning id into v_journal;
  insert into public.journal_lines (organization_id, journal_entry_id, account_id, description, debit)
  values (v_org, v_journal, v_expense_account, v_exp.description, v_exp.amount);
  insert into public.journal_lines (organization_id, journal_entry_id, account_id, description, credit, vendor_id)
  values (v_org, v_journal, v_credit_account, v_exp.description, v_exp.amount, v_exp.vendor_id);
  update public.expenses set status = 'approved', approved_by = auth.uid(), approved_at = now(), journal_entry_id = v_journal
  where id = v_exp.id;
  perform public.write_audit_event('approve','expense',v_exp.id::text,null,jsonb_build_object('amount',v_exp.amount,'journal_id',v_journal),p_reason);
  return v_journal;
end;
$$;
revoke all on function public.approve_expense(uuid,text) from public, anon;
grant execute on function public.approve_expense(uuid,text) to authenticated;

create or replace function public.create_salary_advance(
  p_staff_id uuid,
  p_amount numeric,
  p_payment_method text,
  p_bank_account_id uuid default null,
  p_advance_date date default current_date,
  p_notes text default null
)
returns uuid language plpgsql security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_org_id();
  v_staff_name text;
  v_cash_account uuid;
  v_advance_account uuid;
  v_advance uuid;
  v_journal uuid;
  v_number text;
begin
  if v_org is null or not public.has_any_role(array['super_admin','finance_manager','hr_payroll']) then raise exception 'Not authorised to record salary advance.'; end if;
  if p_amount <= 0 then raise exception 'Advance amount must be greater than zero.'; end if;
  select full_name into v_staff_name from public.staff where id = p_staff_id and organization_id = v_org and status = 'active';
  if v_staff_name is null then raise exception 'Active staff member not found.'; end if;
  if p_payment_method = 'cash' then
    select id into v_cash_account from public.accounts where organization_id = v_org and code = '1000';
  else
    select account_id into v_cash_account from public.bank_accounts where id = p_bank_account_id and organization_id = v_org and is_active = true;
    if v_cash_account is null then raise exception 'Select an active bank / wallet account.'; end if;
  end if;
  select id into v_advance_account from public.accounts where organization_id = v_org and code = '1300';
  insert into public.salary_advances (organization_id, staff_id, advance_date, amount, notes, created_by)
  values (v_org, p_staff_id, coalesce(p_advance_date,current_date), p_amount, p_notes, auth.uid()) returning id into v_advance;
  v_number := 'SE-JV-' || to_char(coalesce(p_advance_date,current_date),'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
  insert into public.journal_entries (organization_id, journal_number, entry_date, description, source_type, source_id, created_by)
  values (v_org, v_number, coalesce(p_advance_date,current_date), 'Salary advance to ' || v_staff_name, 'salary_advance', v_advance, auth.uid()) returning id into v_journal;
  insert into public.journal_lines (organization_id, journal_entry_id, account_id, description, debit, staff_id)
  values (v_org, v_journal, v_advance_account, 'Employee advance receivable', p_amount, p_staff_id);
  insert into public.journal_lines (organization_id, journal_entry_id, account_id, description, credit)
  values (v_org, v_journal, v_cash_account, 'Cash / bank paid as advance', p_amount);
  perform public.write_audit_event('record','salary_advance',v_advance::text,null,jsonb_build_object('staff_id',p_staff_id,'amount',p_amount));
  return v_advance;
end;
$$;
revoke all on function public.create_salary_advance(uuid,numeric,text,uuid,date,text) from public, anon;
grant execute on function public.create_salary_advance(uuid,numeric,text,uuid,date,text) to authenticated;

create or replace function public.post_payroll_run(p_run_id uuid)
returns uuid language plpgsql security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_org_id();
  v_run public.payroll_runs%rowtype;
  v_salary_expense uuid;
  v_salary_payable uuid;
  v_tax_payable uuid;
  v_journal uuid;
  v_number text;
  v_tax_total numeric(14,2);
  v_item_gross numeric(14,2);
  v_item_deductions numeric(14,2);
  v_item_net numeric(14,2);
begin
  if v_org is null or not public.has_any_role(array['super_admin','finance_manager']) then raise exception 'Only authorised finance managers can post payroll.'; end if;
  select * into v_run from public.payroll_runs where id = p_run_id and organization_id = v_org and status = 'pending_approval' for update;
  if v_run.id is null then raise exception 'Pending payroll run not found.'; end if;
  if not exists (select 1 from public.payroll_items where payroll_run_id = p_run_id) then raise exception 'Payroll run has no employees.'; end if;
  select id into v_salary_expense from public.accounts where organization_id = v_org and code = '5000';
  select id into v_salary_payable from public.accounts where organization_id = v_org and code = '2100';
  select id into v_tax_payable from public.accounts where organization_id = v_org and code = '2200';
  select coalesce(sum(tax_withheld),0), coalesce(sum(basic_salary + allowances),0),
         coalesce(sum(deductions),0), coalesce(sum(net_pay),0)
    into v_tax_total, v_item_gross, v_item_deductions, v_item_net
  from public.payroll_items where payroll_run_id = p_run_id;
  if abs(v_item_gross - v_run.total_gross) > 0.01
     or abs(v_item_deductions - v_run.total_deductions) > 0.01
     or abs(v_item_net - v_run.total_net) > 0.01 then
    raise exception 'Payroll run totals do not match the employee payroll items. Recalculate before posting.';
  end if;
  if v_tax_total > v_run.total_deductions then raise exception 'Tax withholding exceeds total payroll deductions.'; end if;
  v_number := 'SE-JV-' || to_char(v_run.period_end,'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
  insert into public.journal_entries (organization_id, journal_number, entry_date, description, source_type, source_id, created_by)
  values (v_org, v_number, v_run.period_end, 'Payroll accrual ' || v_run.run_number, 'payroll_run', v_run.id, auth.uid()) returning id into v_journal;
  insert into public.journal_lines (organization_id, journal_entry_id, account_id, description, debit)
  values (v_org, v_journal, v_salary_expense, 'Gross payroll expense', v_run.total_gross);
  if v_run.total_net > 0 then
    insert into public.journal_lines (organization_id, journal_entry_id, account_id, description, credit)
    values (v_org, v_journal, v_salary_payable, 'Net salary payable', v_run.total_net);
  end if;
  if v_tax_total > 0 then
    insert into public.journal_lines (organization_id, journal_entry_id, account_id, description, credit)
    values (v_org, v_journal, v_tax_payable, 'Payroll tax withheld', v_tax_total);
  end if;
  if (v_run.total_deductions - v_tax_total) > 0 then
    insert into public.journal_lines (organization_id, journal_entry_id, account_id, description, credit)
    select v_org, v_journal, id, 'Other payroll deductions', (v_run.total_deductions - v_tax_total)
    from public.accounts where organization_id = v_org and code = '2210';
  end if;
  update public.payroll_runs set status = 'posted', journal_entry_id = v_journal, approved_by = auth.uid(), approved_at = now() where id = p_run_id;
  perform public.write_audit_event('post','payroll_run',p_run_id::text,null,jsonb_build_object('gross',v_run.total_gross,'net',v_run.total_net,'journal_id',v_journal));
  return v_journal;
end;
$$;
revoke all on function public.post_payroll_run(uuid) from public, anon;
grant execute on function public.post_payroll_run(uuid) to authenticated;

create or replace function public.payroll_item_payment(
  p_payroll_item_id uuid,
  p_amount numeric,
  p_payment_method text,
  p_bank_account_id uuid default null,
  p_payment_date date default current_date
)
returns uuid language plpgsql security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_org_id();
  v_item public.payroll_items%rowtype;
  v_run_status text;
  v_credit_account uuid;
  v_salary_payable uuid;
  v_journal uuid;
  v_payment uuid;
  v_journal_number text;
  v_remaining numeric(14,2);
begin
  if v_org is null or not public.has_any_role(array['super_admin','finance_manager','accountant']) then raise exception 'Not authorised to pay payroll.'; end if;
  if p_amount <= 0 then raise exception 'Payment must be greater than zero.'; end if;
  select pi.* into v_item from public.payroll_items pi where pi.id = p_payroll_item_id and pi.organization_id = v_org for update;
  if v_item.id is null then raise exception 'Payroll item not found.'; end if;
  select status into v_run_status from public.payroll_runs where id = v_item.payroll_run_id and organization_id = v_org;
  if v_run_status not in ('posted','partially_paid') then raise exception 'Payroll run must be posted before payment.'; end if;
  v_remaining := v_item.net_pay - v_item.paid_amount;
  if p_amount > v_remaining then raise exception 'Payment exceeds salary payable balance (%).', v_remaining; end if;
  if p_payment_method = 'cash' then
    select id into v_credit_account from public.accounts where organization_id = v_org and code = '1000';
  else
    select account_id into v_credit_account from public.bank_accounts where id = p_bank_account_id and organization_id = v_org and is_active = true;
    if v_credit_account is null then raise exception 'Select an active bank / wallet account.'; end if;
  end if;
  select id into v_salary_payable from public.accounts where organization_id = v_org and code = '2100';
  v_journal_number := 'SE-JV-' || to_char(coalesce(p_payment_date,current_date),'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
  insert into public.journal_entries (organization_id, journal_number, entry_date, description, source_type, source_id, created_by)
  values (v_org, v_journal_number, coalesce(p_payment_date,current_date), 'Salary payment', 'payroll_payment', p_payroll_item_id, auth.uid()) returning id into v_journal;
  insert into public.journal_lines (organization_id, journal_entry_id, account_id, description, debit, staff_id)
  values (v_org, v_journal, v_salary_payable, 'Salary payable settled', p_amount, v_item.staff_id);
  insert into public.journal_lines (organization_id, journal_entry_id, account_id, description, credit)
  values (v_org, v_journal, v_credit_account, 'Salary paid', p_amount);
  insert into public.payroll_payments (organization_id, payroll_item_id, payment_number, payment_date, amount, payment_method, bank_account_id, journal_entry_id, created_by)
  values (v_org, p_payroll_item_id, 'SE-SAL-' || to_char(coalesce(p_payment_date,current_date),'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,6)), coalesce(p_payment_date,current_date), p_amount, p_payment_method, p_bank_account_id, v_journal, auth.uid()) returning id into v_payment;
  update public.payroll_items set paid_amount = paid_amount + p_amount where id = p_payroll_item_id;
  update public.payroll_runs pr set status = case
    when not exists (select 1 from public.payroll_items x where x.payroll_run_id = pr.id and x.paid_amount < x.net_pay) then 'paid'
    else 'partially_paid' end
  where pr.id = v_item.payroll_run_id;
  perform public.write_audit_event('pay','payroll_item',p_payroll_item_id::text,null,jsonb_build_object('payment_id',v_payment,'amount',p_amount));
  return v_payment;
end;
$$;
revoke all on function public.payroll_item_payment(uuid,numeric,text,uuid,date) from public, anon;
grant execute on function public.payroll_item_payment(uuid,numeric,text,uuid,date) to authenticated;

-- Read models. All rows remain tenant-scoped through the underlying RLS policies.
create or replace view public.dashboard_monthly_activity
with (security_invoker = true)
as
select
  je.organization_id,
  date_trunc('month', je.entry_date)::date as month_start,
  coalesce(sum(case when a.account_type = 'income' then jl.credit - jl.debit else 0 end),0)::numeric(14,2) as recognised_revenue,
  coalesce(sum(case when a.account_type = 'expense' then jl.debit - jl.credit else 0 end),0)::numeric(14,2) as recognised_expenses,
  coalesce(sum(case when a.account_type = 'asset' and (a.code = '1000' or a.code like '101%') then jl.debit - jl.credit else 0 end),0)::numeric(14,2) as net_cash_movement
from public.journal_entries je
join public.journal_lines jl on jl.journal_entry_id = je.id
join public.accounts a on a.id = jl.account_id
where je.status = 'posted'
group by je.organization_id, date_trunc('month', je.entry_date)::date;

create or replace view public.staff_payable_balances
with (security_invoker = true)
as
select
  s.id as staff_id,
  s.organization_id,
  s.employee_code,
  s.full_name,
  coalesce(sum(case when pr.id is not null then pi.net_pay - pi.paid_amount else 0 end),0)::numeric(14,2) as salary_payable,
  coalesce((select sum(sa.amount - sa.recovered_amount) from public.salary_advances sa where sa.staff_id = s.id and sa.status = 'posted'),0)::numeric(14,2) as advance_outstanding
from public.staff s
left join public.payroll_items pi on pi.staff_id = s.id
left join public.payroll_runs pr on pr.id = pi.payroll_run_id and pr.status in ('posted','partially_paid','paid')
group by s.id;

create or replace function public.admit_student(
  p_student_code text,
  p_full_name text,
  p_phone text default null,
  p_email text default null,
  p_guardian_name text default null,
  p_guardian_phone text default null,
  p_address text default null,
  p_admission_date date default current_date,
  p_course_id uuid default null,
  p_batch_id uuid default null,
  p_session_id uuid default null,
  p_course_fee numeric default 0,
  p_discount numeric default 0,
  p_due_date date default null
)
returns table(student_id uuid, invoice_id uuid)
language plpgsql security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_org_id();
  v_student uuid;
  v_invoice uuid;
begin
  if v_org is null or not public.has_any_role(array['super_admin','finance_manager','accountant','cashier']) then
    raise exception 'Not authorised to admit students.';
  end if;
  if nullif(trim(p_full_name),'') is null then raise exception 'Student name is required.'; end if;
  if nullif(trim(p_student_code),'') is null then raise exception 'Student ID is required.'; end if;
  insert into public.students (organization_id, student_code, full_name, phone, email, guardian_name, guardian_phone, address, admission_date, created_by)
  values (v_org, trim(p_student_code), trim(p_full_name), nullif(trim(p_phone),''), nullif(trim(p_email),''), nullif(trim(p_guardian_name),''), nullif(trim(p_guardian_phone),''), nullif(trim(p_address),''), coalesce(p_admission_date,current_date), auth.uid())
  returning id into v_student;
  if p_course_id is not null then
    v_invoice := public.create_student_invoice(v_student, p_course_id, p_batch_id, p_session_id, p_admission_date, coalesce(p_course_fee,0), coalesce(p_discount,0), p_due_date);
  elsif coalesce(p_course_fee,0) <> 0 or coalesce(p_discount,0) <> 0 then
    raise exception 'A course must be selected when a fee or discount is entered.';
  end if;
  perform public.write_audit_event('admit','student',v_student::text,null,jsonb_build_object('student_code',p_student_code,'full_name',p_full_name,'course_id',p_course_id));
  return query select v_student, v_invoice;
end;
$$;
revoke all on function public.admit_student(text,text,text,text,text,text,text,date,uuid,uuid,uuid,numeric,numeric,date) from public, anon;
grant execute on function public.admit_student(text,text,text,text,text,text,text,date,uuid,uuid,uuid,numeric,numeric,date) to authenticated;

create or replace function public.create_bank_account(
  p_bank_name text,
  p_account_name text,
  p_masked_number text default null,
  p_branch_name text default null
)
returns uuid language plpgsql security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_org_id();
  v_next integer;
  v_code text;
  v_account uuid;
  v_bank uuid;
begin
  if v_org is null or not public.has_any_role(array['super_admin','finance_manager']) then raise exception 'Not authorised to add bank accounts.'; end if;
  if nullif(trim(p_bank_name),'') is null or nullif(trim(p_account_name),'') is null then raise exception 'Bank and account names are required.'; end if;
  select coalesce(max(nullif(regexp_replace(code,'[^0-9]','','g'),'')::integer),1010) + 1 into v_next
  from public.accounts where organization_id = v_org and code ~ '^10[0-9]+$';
  v_code := v_next::text;
  insert into public.accounts (organization_id, code, name, account_type, normal_balance, parent_account_id, is_system)
  select v_org, v_code, p_bank_name || ' - ' || p_account_name, 'asset', 'debit', id, false
  from public.accounts where organization_id = v_org and code = '1010'
  returning id into v_account;
  insert into public.bank_accounts (organization_id, account_id, bank_name, account_name, account_number_masked, branch_name)
  values (v_org, v_account, trim(p_bank_name), trim(p_account_name), nullif(trim(p_masked_number),''), nullif(trim(p_branch_name),''))
  returning id into v_bank;
  perform public.write_audit_event('create','bank_account',v_bank::text,null,jsonb_build_object('bank_name',p_bank_name,'account_name',p_account_name));
  return v_bank;
end;
$$;
revoke all on function public.create_bank_account(text,text,text,text) from public, anon;
grant execute on function public.create_bank_account(text,text,text,text) to authenticated;

create or replace function public.create_monthly_payroll_run(
  p_period_start date,
  p_period_end date,
  p_payment_due_date date default null
)
returns uuid language plpgsql security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_org_id();
  v_run uuid;
  v_run_number text;
  v_total numeric(14,2);
  v_count integer;
begin
  if v_org is null or not public.has_any_role(array['super_admin','finance_manager','hr_payroll']) then raise exception 'Not authorised to create payroll.'; end if;
  if p_period_end < p_period_start then raise exception 'Payroll period end cannot precede the start date.'; end if;
  if exists (select 1 from public.payroll_runs where organization_id = v_org and period_start = p_period_start and period_end = p_period_end and status <> 'void') then
    raise exception 'A payroll run already exists for this period.';
  end if;
  select count(*), coalesce(sum(monthly_salary),0) into v_count, v_total
  from public.staff where organization_id = v_org and status = 'active' and monthly_salary > 0;
  if v_count = 0 then raise exception 'No active salaried staff found.'; end if;
  v_run_number := 'SE-PR-' || to_char(p_period_start,'YYYYMM') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,5));
  insert into public.payroll_runs (organization_id, run_number, period_start, period_end, payment_due_date, total_gross, total_deductions, total_net, created_by)
  values (v_org, v_run_number, p_period_start, p_period_end, p_payment_due_date, v_total, 0, v_total, auth.uid()) returning id into v_run;
  insert into public.payroll_items (organization_id, payroll_run_id, staff_id, basic_salary, allowances, deductions, tax_withheld, net_pay)
  select v_org, v_run, id, monthly_salary, 0, 0, 0, monthly_salary
  from public.staff where organization_id = v_org and status = 'active' and monthly_salary > 0;
  update public.payroll_runs set status = 'pending_approval' where id = v_run;
  perform public.write_audit_event('create','payroll_run',v_run::text,null,jsonb_build_object('period_start',p_period_start,'period_end',p_period_end,'staff_count',v_count,'gross',v_total));
  return v_run;
end;
$$;
revoke all on function public.create_monthly_payroll_run(date,date,date) from public, anon;
grant execute on function public.create_monthly_payroll_run(date,date,date) to authenticated;

-- Aggregated dashboard read models keep financial KPIs accurate beyond the REST row limit.
create or replace view public.dashboard_fee_summary
with (security_invoker = true)
as
select
  o.id as organization_id,
  coalesce(x.invoice_count,0)::bigint as invoice_count,
  coalesce(x.total_invoiced,0)::numeric(14,2) as total_invoiced,
  coalesce(x.total_collected,0)::numeric(14,2) as total_collected,
  coalesce(x.total_outstanding,0)::numeric(14,2) as total_outstanding
from public.organizations o
left join (
  select organization_id, count(*) as invoice_count,
         sum(total_amount) as total_invoiced,
         sum(amount_paid) as total_collected,
         sum(outstanding) as total_outstanding
  from public.invoice_balances
  group by organization_id
) x on x.organization_id = o.id
where o.id = public.current_org_id();

create or replace view public.dashboard_fee_monthly
with (security_invoker = true)
as
select organization_id,
       date_trunc('month',payment_date)::date as month_start,
       coalesce(sum(amount),0)::numeric(14,2) as amount_collected,
       count(*)::bigint as receipt_count
from public.payments
where status = 'posted'
group by organization_id, date_trunc('month',payment_date)::date;

create or replace view public.dashboard_admissions_monthly
with (security_invoker = true)
as
select organization_id,
       date_trunc('month',admission_date)::date as month_start,
       count(*)::bigint as admission_count
from public.students
group by organization_id, date_trunc('month',admission_date)::date;

create or replace view public.dashboard_expense_categories_monthly
with (security_invoker = true)
as
select e.organization_id,
       date_trunc('month',e.expense_date)::date as month_start,
       c.name as category_name,
       coalesce(sum(e.amount),0)::numeric(14,2) as amount
from public.expenses e
join public.expense_categories c on c.id = e.category_id
where e.status = 'approved'
group by e.organization_id, date_trunc('month',e.expense_date)::date, c.name;

create or replace view public.dashboard_salary_summary
with (security_invoker = true)
as
select o.id as organization_id,
       coalesce(x.salary_payable,0)::numeric(14,2) as salary_payable,
       coalesce(x.advance_outstanding,0)::numeric(14,2) as advance_outstanding
from public.organizations o
left join (
  select organization_id,
         sum(salary_payable) as salary_payable,
         sum(advance_outstanding) as advance_outstanding
  from public.staff_payable_balances
  group by organization_id
) x on x.organization_id = o.id
where o.id = public.current_org_id();

create or replace view public.dashboard_salary_monthly
with (security_invoker = true)
as
with payable as (
  select pi.organization_id,
         date_trunc('month',pr.period_end)::date as month_start,
         coalesce(sum(pi.net_pay),0)::numeric(14,2) as salary_payable
  from public.payroll_items pi
  join public.payroll_runs pr on pr.id = pi.payroll_run_id
  where pr.status in ('posted','partially_paid','paid')
  group by pi.organization_id, date_trunc('month',pr.period_end)::date
), paid as (
  select organization_id,
         date_trunc('month',payment_date)::date as month_start,
         coalesce(sum(amount),0)::numeric(14,2) as salary_paid
  from public.payroll_payments
  group by organization_id, date_trunc('month',payment_date)::date
), month_keys as (
  select organization_id, month_start from payable
  union
  select organization_id, month_start from paid
)
select k.organization_id, k.month_start,
       coalesce(p.salary_payable,0)::numeric(14,2) as salary_payable,
       coalesce(d.salary_paid,0)::numeric(14,2) as salary_paid
from month_keys k
left join payable p on p.organization_id = k.organization_id and p.month_start = k.month_start
left join paid d on d.organization_id = k.organization_id and d.month_start = k.month_start;


-- Enforce double-entry balance at transaction commit, after all journal lines have been written.
-- Deferred checks allow a posting RPC to insert the header and its debit/credit lines in one transaction.
create or replace function public.assert_posted_journal_balanced()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry_id uuid;
  v_status text;
  v_line_count integer;
  v_debits numeric(18,2);
  v_credits numeric(18,2);
begin
  if tg_table_name = 'journal_entries' then
    if tg_op = 'DELETE' then v_entry_id := old.id; else v_entry_id := new.id; end if;
  else
    if tg_op = 'DELETE' then v_entry_id := old.journal_entry_id; else v_entry_id := new.journal_entry_id; end if;
  end if;

  select status into v_status
  from public.journal_entries
  where id = v_entry_id;

  if not found or v_status <> 'posted' then
    return null;
  end if;

  select count(*), coalesce(sum(debit),0), coalesce(sum(credit),0)
  into v_line_count, v_debits, v_credits
  from public.journal_lines
  where journal_entry_id = v_entry_id;

  if v_line_count < 2 or v_debits <= 0 or v_credits <= 0 or v_debits <> v_credits then
    raise exception 'Journal entry % is not balanced. Debits: %, credits: %, lines: %.', v_entry_id, v_debits, v_credits, v_line_count;
  end if;
  return null;
end;
$$;

revoke all on function public.assert_posted_journal_balanced() from public, anon, authenticated;

create constraint trigger journal_lines_must_balance
  after insert or update or delete on public.journal_lines
  deferrable initially deferred
  for each row execute function public.assert_posted_journal_balanced();

create constraint trigger journal_entry_must_balance
  after insert or update or delete on public.journal_entries
  deferrable initially deferred
  for each row execute function public.assert_posted_journal_balanced();
