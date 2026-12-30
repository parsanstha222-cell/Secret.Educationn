-- Monthly operating budgets and course revenue dashboard aggregates.
-- Budgets are planning records only; they never create accounting journal entries.

create table if not exists public.expense_budgets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  category_id uuid not null references public.expense_categories(id),
  month_start date not null,
  budget_amount numeric(14,2) not null check (budget_amount > 0),
  notes text,
  status text not null default 'pending_approval' check (status in ('pending_approval','approved','rejected')),
  created_by uuid not null references auth.users(id),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  check (date_trunc('month', month_start::timestamp)::date = month_start),
  unique (organization_id, category_id, month_start)
);

alter table public.expense_budgets enable row level security;
create policy "finance read expense budgets" on public.expense_budgets for select
using (organization_id = public.current_org_id() and public.has_any_role(array['super_admin','finance_manager','accountant','auditor']));

grant select on public.expense_budgets to authenticated;

create or replace function public.submit_expense_budget(
  p_category_id uuid,
  p_month_start date,
  p_amount numeric,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_org_id();
  v_budget uuid;
  v_month date := date_trunc('month',p_month_start::timestamp)::date;
begin
  if v_org is null or not public.has_any_role(array['super_admin','finance_manager','accountant']) then
    raise exception 'Not authorised to submit expense budgets.';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Budget amount must be greater than zero.'; end if;
  if not exists (select 1 from public.expense_categories where id=p_category_id and organization_id=v_org and is_active=true) then
    raise exception 'Active expense category not found in this organisation.';
  end if;
  insert into public.expense_budgets (organization_id,category_id,month_start,budget_amount,notes,status,created_by)
  values (v_org,p_category_id,v_month,p_amount,nullif(trim(p_notes),''),'pending_approval',auth.uid())
  returning id into v_budget;
  perform public.write_audit_event('submit','expense_budget',v_budget::text,null,jsonb_build_object('category_id',p_category_id,'month_start',v_month,'budget_amount',p_amount));
  return v_budget;
end;
$$;
revoke all on function public.submit_expense_budget(uuid,date,numeric,text) from public, anon;
grant execute on function public.submit_expense_budget(uuid,date,numeric,text) to authenticated;

create or replace function public.approve_expense_budget(p_budget_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_org_id();
  v_budget public.expense_budgets%rowtype;
begin
  if v_org is null or not public.has_any_role(array['super_admin','finance_manager']) then
    raise exception 'Only a Super Admin or Finance Manager may approve budgets.';
  end if;
  select * into v_budget from public.expense_budgets
  where id=p_budget_id and organization_id=v_org and status='pending_approval'
  for update;
  if v_budget.id is null then raise exception 'Pending budget not found.'; end if;
  if v_budget.created_by = auth.uid() and public.current_user_role() <> 'super_admin' then
    raise exception 'A Finance Manager cannot approve their own budget submission.';
  end if;
  update public.expense_budgets
  set status='approved',approved_by=auth.uid(),approved_at=now()
  where id=v_budget.id;
  perform public.write_audit_event('approve','expense_budget',v_budget.id::text,null,jsonb_build_object('budget_amount',v_budget.budget_amount,'month_start',v_budget.month_start));
  return v_budget.id;
end;
$$;
revoke all on function public.approve_expense_budget(uuid) from public, anon;
grant execute on function public.approve_expense_budget(uuid) to authenticated;

create or replace view public.dashboard_revenue_by_course
with (security_invoker = true)
as
select i.organization_id,
       c.id as course_id,
       c.name as course_name,
       coalesce(sum(i.total_amount),0)::numeric(14,2) as recognised_revenue
from public.fee_invoices i
join public.enrolments en on en.id=i.enrolment_id
join public.courses c on c.id=en.course_id
where i.status='posted'
group by i.organization_id,c.id,c.name;

grant select on public.dashboard_revenue_by_course to authenticated;

create or replace view public.dashboard_budget_monthly
with (security_invoker = true)
as
with budgeted as (
  select organization_id,month_start,sum(budget_amount)::numeric(14,2) as budget_amount
  from public.expense_budgets
  where status='approved'
  group by organization_id,month_start
), actuals as (
  select e.organization_id,date_trunc('month',e.expense_date)::date as month_start,
         sum(e.amount)::numeric(14,2) as actual_amount
  from public.expenses e
  where e.status='approved'
    and exists (
      select 1 from public.expense_budgets b
      where b.organization_id=e.organization_id
        and b.category_id=e.category_id
        and b.month_start=date_trunc('month',e.expense_date)::date
        and b.status='approved'
    )
  group by e.organization_id,date_trunc('month',e.expense_date)::date
)
select coalesce(b.organization_id,a.organization_id) as organization_id,
       coalesce(b.month_start,a.month_start) as month_start,
       coalesce(b.budget_amount,0)::numeric(14,2) as budget_amount,
       coalesce(a.actual_amount,0)::numeric(14,2) as actual_amount
from budgeted b
full outer join actuals a on a.organization_id=b.organization_id and a.month_start=b.month_start;

grant select on public.dashboard_budget_monthly to authenticated;
