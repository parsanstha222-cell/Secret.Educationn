import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDownRight, ArrowUpRight, Banknote, CalendarDays, CircleDollarSign,
  Clock3, GraduationCap, RefreshCw, UsersRound, Wallet,
} from 'lucide-react';
import { requireSupabase } from '../lib/supabase';
import { money, shortMoney } from '../lib/format';
import type { UserProfile } from '../lib/types';
import { Button, LoadingState, PageHeading, Panel } from '../components/Ui';
import { ColumnChart, DonutChart, Sparkline } from '../components/Charts';

interface Props {
  profile: UserProfile;
  refreshKey: number;
  notify: (message: string, kind?: 'success' | 'error') => void;
  onChanged: () => void;
}

interface MonthlyActivity {
  month_start: string;
  recognised_revenue: number;
  recognised_expenses: number;
  net_cash_movement: number;
}

interface DashboardData {
  studentCount: number;
  newStudents: number;
  totalInvoiced: number;
  collection: number;
  outstanding: number;
  expenses: number;
  revenue: number;
  netOperating: number;
  cashBank: number;
  salaryPayable: number;
  salaryAdvances: number;
  monthly: MonthlyActivity[];
  feeMonthly: { month_start: string; amount_collected: number }[];
  admissionsMonthly: { month_start: string; admission_count: number }[];
  salaryMonthly: { month_start: string; salary_payable: number; salary_paid: number }[];
  expenseGroups: { label: string; value: number; color: string }[];
  revenueCourseGroups: { label: string; value: number; color: string }[];
  budgetMonthly: { month_start: string; budget_amount: number; actual_amount: number }[];
}

const emptyData: DashboardData = {
  studentCount: 0,
  newStudents: 0,
  totalInvoiced: 0,
  collection: 0,
  outstanding: 0,
  expenses: 0,
  revenue: 0,
  netOperating: 0,
  cashBank: 0,
  salaryPayable: 0,
  salaryAdvances: 0,
  monthly: [],
  feeMonthly: [],
  admissionsMonthly: [],
  salaryMonthly: [],
  expenseGroups: [],
  revenueCourseGroups: [],
  budgetMonthly: [],
};

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function nepalMonthStart(monthsBack = 0) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  return new Date(year, month - 1 - monthsBack, 1);
}

function shortMonth(value: string) {
  return new Intl.DateTimeFormat('en', { month: 'short' }).format(new Date(`${value}-01T12:00:00`));
}

function fillMonths<T extends { month_start: string }>(
  rows: T[],
  period: number,
  mapValue: (row: T | undefined, month: string) => number,
) {
  return Array.from({ length: period }, (_, index) => {
    const date = nepalMonthStart(period - 1 - index);
    const key = monthKey(date);
    const row = rows.find((item) => String(item.month_start).slice(0, 7) === key);
    return { label: shortMonth(key), value: mapValue(row, key) };
  });
}

export default function Dashboard({ profile, refreshKey, notify }: Props) {
  const canViewFees = ['super_admin', 'finance_manager', 'accountant', 'cashier', 'auditor'].includes(profile.role);
  const canViewAccounting = ['super_admin', 'finance_manager', 'accountant', 'auditor'].includes(profile.role);
  const canViewExpenses = ['super_admin', 'finance_manager', 'accountant', 'auditor'].includes(profile.role);
  const canViewPayroll = ['super_admin', 'finance_manager', 'accountant', 'hr_payroll', 'auditor'].includes(profile.role);

  const [data, setData] = useState<DashboardData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState('12');

  const load = async () => {
    setLoading(true);
    try {
      const db = requireSupabase();
      const monthCount = Number(period);
      const since = nepalMonthStart(monthCount - 1);
      const start = `${since.getFullYear()}-${String(since.getMonth() + 1).padStart(2, '0')}-01`;
      const noRows = { data: [] as any[], error: null, count: 0 };
      const noSingle = { data: null, error: null };

      const [studentsQ, feeSummaryQ, feeMonthlyQ, admissionsQ, expenseCategoriesQ, monthlyQ, trialQ, salarySummaryQ, salaryMonthlyQ, revenueCourseQ, budgetMonthlyQ] = await Promise.all([
        canViewFees
          ? db.from('students').select('id', { count: 'exact', head: true })
          : Promise.resolve(noRows),
        canViewFees
          ? db.from('dashboard_fee_summary').select('total_invoiced,total_collected,total_outstanding').maybeSingle()
          : Promise.resolve(noSingle),
        canViewFees
          ? db.from('dashboard_fee_monthly').select('month_start,amount_collected').gte('month_start', start).order('month_start')
          : Promise.resolve(noRows),
        canViewFees
          ? db.from('dashboard_admissions_monthly').select('month_start,admission_count').gte('month_start', start).order('month_start')
          : Promise.resolve(noRows),
        canViewExpenses
          ? db.from('dashboard_expense_categories_monthly').select('month_start,category_name,amount').gte('month_start', start)
          : Promise.resolve(noRows),
        canViewAccounting
          ? db.from('dashboard_monthly_activity').select('month_start,recognised_revenue,recognised_expenses,net_cash_movement').gte('month_start', start).order('month_start')
          : Promise.resolve(noRows),
        canViewAccounting
          ? db.from('trial_balance').select('code,balance')
          : Promise.resolve(noRows),
        canViewPayroll
          ? db.from('dashboard_salary_summary').select('salary_payable,advance_outstanding').maybeSingle()
          : Promise.resolve(noSingle),
        canViewPayroll
          ? db.from('dashboard_salary_monthly').select('month_start,salary_payable,salary_paid').gte('month_start', start).order('month_start')
          : Promise.resolve(noRows),
        canViewFees
          ? db.from('dashboard_revenue_by_course').select('course_name,recognised_revenue').order('recognised_revenue',{ascending:false})
          : Promise.resolve(noRows),
        canViewExpenses
          ? db.from('dashboard_budget_monthly').select('month_start,budget_amount,actual_amount').gte('month_start',start).order('month_start')
          : Promise.resolve(noRows),
      ]);

      const requests = [studentsQ, feeSummaryQ, feeMonthlyQ, admissionsQ, expenseCategoriesQ, monthlyQ, trialQ, salarySummaryQ, salaryMonthlyQ, revenueCourseQ, budgetMonthlyQ];
      for (const request of requests) {
        if (request.error) throw request.error;
      }

      const feeSummary = feeSummaryQ.data as any;
      const feeMonthlyRows = (feeMonthlyQ.data ?? []) as any[];
      const admissionRows = (admissionsQ.data ?? []) as any[];
      const expenseCategoryRows = (expenseCategoriesQ.data ?? []) as any[];
      const monthlyRows = (monthlyQ.data ?? []) as MonthlyActivity[];
      const accounts = (trialQ.data ?? []) as any[];
      const salarySummary = salarySummaryQ.data as any;
      const salaryRows = (salaryMonthlyQ.data ?? []) as any[];
      const revenueCourseRows = (revenueCourseQ.data ?? []) as any[];
      const budgetRows = (budgetMonthlyQ.data ?? []) as any[];

      const revenue = monthlyRows.reduce((sum, row) => sum + Number(row.recognised_revenue ?? 0), 0);
      const expenseTotal = monthlyRows.reduce((sum, row) => sum + Number(row.recognised_expenses ?? 0), 0);
      const cashBank = accounts
        .filter((row) => row.code === '1000' || String(row.code).startsWith('101'))
        .reduce((sum, row) => sum + Number(row.balance ?? 0), 0);
      const feeCollection = feeMonthlyRows.reduce((sum, row) => sum + Number(row.amount_collected ?? 0), 0);
      const newAdmissions = admissionRows.reduce((sum, row) => sum + Number(row.admission_count ?? 0), 0);

      const expenseTotals = new Map<string, number>();
      for (const row of expenseCategoryRows) {
        const name = String(row.category_name || 'Uncategorised');
        expenseTotals.set(name, (expenseTotals.get(name) ?? 0) + Number(row.amount ?? 0));
      }
      const categoryPalette = ['#234f83', '#527eaa', '#8ba6bf', '#c65d64', '#b7c5d2', '#66778c'];

      setData({
        studentCount: Number(studentsQ.count ?? 0),
        newStudents: newAdmissions,
        totalInvoiced: Number(feeSummary?.total_invoiced ?? 0),
        collection: feeCollection,
        outstanding: Number(feeSummary?.total_outstanding ?? 0),
        expenses: expenseTotal,
        revenue,
        netOperating: revenue - expenseTotal,
        cashBank,
        salaryPayable: Number(salarySummary?.salary_payable ?? 0),
        salaryAdvances: Number(salarySummary?.advance_outstanding ?? 0),
        monthly: monthlyRows,
        feeMonthly: feeMonthlyRows,
        admissionsMonthly: admissionRows,
        salaryMonthly: salaryRows,
        expenseGroups: [...expenseTotals.entries()].map(([label, value], index) => ({
          label,
          value,
          color: categoryPalette[index % categoryPalette.length],
        })),
        revenueCourseGroups: revenueCourseRows.map((row,index)=>({label:String(row.course_name),value:Number(row.recognised_revenue??0),color:categoryPalette[index%categoryPalette.length]})),
        budgetMonthly: budgetRows,
      });
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not load dashboard.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [refreshKey, period, profile.role]);

  const admissionChart = useMemo(
    () => fillMonths(data.admissionsMonthly, Number(period), (row) => Number(row?.admission_count ?? 0)),
    [data.admissionsMonthly, period],
  );
  const feeChart = useMemo(
    () => fillMonths(data.feeMonthly, Number(period), (row) => Number(row?.amount_collected ?? 0)),
    [data.feeMonthly, period],
  );
  const expenseChart = useMemo(
    () => fillMonths(data.monthly, Number(period), (row) => Number(row?.recognised_expenses ?? 0)),
    [data.monthly, period],
  );
  const cashChart = useMemo(
    () => fillMonths(data.monthly, Number(period), (row) => Number(row?.net_cash_movement ?? 0)),
    [data.monthly, period],
  );
  const incomeExpenseChart = useMemo(
    () => fillMonths(data.monthly, Number(period), (row) => Number(row?.recognised_revenue ?? 0)),
    [data.monthly, period],
  );
  const salaryChart = useMemo(
    () => fillMonths(data.salaryMonthly, Number(period), (row) => Number(row?.salary_payable ?? 0)),
    [data.salaryMonthly, period],
  );
  const salaryPaidByMonth = useMemo(
    () => fillMonths(data.salaryMonthly, Number(period), (row) => Number(row?.salary_paid ?? 0)),
    [data.salaryMonthly, period],
  );
  const pairedIncomeExpense = useMemo(
    () => incomeExpenseChart.map((row, index) => ({ ...row, secondary: expenseChart[index]?.value ?? 0 })),
    [incomeExpenseChart, expenseChart],
  );
  const pairedSalary = useMemo(
    () => salaryChart.map((row, index) => ({ ...row, secondary: salaryPaidByMonth[index]?.value ?? 0 })),
    [salaryChart, salaryPaidByMonth],
  );
  const budgetChart = useMemo(() => {
    const budget = fillMonths(data.budgetMonthly, Number(period), (row) => Number(row?.budget_amount ?? 0));
    const actual = fillMonths(data.budgetMonthly, Number(period), (row) => Number(row?.actual_amount ?? 0));
    return budget.map((row,index)=>({...row,secondary:actual[index]?.value??0}));
  }, [data.budgetMonthly, period]);
  const feeComparison = useMemo(() => [{
    label: 'Current balance',
    value: Math.max(0, data.totalInvoiced - data.outstanding),
    secondary: data.outstanding,
  }], [data.totalInvoiced, data.outstanding]);

  return <>
    <PageHeading
      title="Financial overview"
      subtitle="A role-aware view of institute performance, fee collections, payroll and cash position."
      action={<div className="heading-actions">
        <label className="period-select"><CalendarDays size={15} />
          <select value={period} onChange={(event) => setPeriod(event.target.value)}>
            <option value="3">Last 3 months</option>
            <option value="6">Last 6 months</option>
            <option value="12">Last 12 months</option>
            <option value="24">Last 24 months</option>
          </select>
        </label>
        <Button variant="secondary" onClick={() => void load()}><RefreshCw size={15} /> Refresh</Button>
      </div>}
    />

    {loading ? <LoadingState label="Calculating your financial overview…" /> : <>
      <div className="summary-strip"><div><span className="summary-strip__dot" /> LIVE WORKSPACE DATA</div><span>Currency: NPR</span><span>Timezone: Asia/Kathmandu</span></div>
      <div className="kpi-grid">
        {canViewFees && <>
          <Kpi title="Total students" value={String(data.studentCount)} note={`${data.newStudents} admissions in selected range`} icon={<UsersRound />} tone="blue" spark={admissionChart.map((row) => row.value)} />
          <Kpi title="Fee collection" value={money(data.collection)} note="Posted receipts in selected range" icon={<CircleDollarSign />} tone="green" spark={feeChart.map((row) => row.value)} />
          <Kpi title="Outstanding fees" value={money(data.outstanding)} note={`${money(data.totalInvoiced)} invoiced across all periods`} icon={<Clock3 />} tone="amber" spark={[]} />
        </>}
        {canViewExpenses && <Kpi title="Operating expenses" value={money(data.expenses)} note="Posted expense and payroll journals in selected range" icon={<Wallet />} tone="red" spark={expenseChart.map((row) => row.value)} />}
        {canViewAccounting && <>
          <Kpi title="Recognised revenue" value={money(data.revenue)} note="Revenue from posted accounting journals" icon={<CircleDollarSign />} tone="green" spark={incomeExpenseChart.map((row) => row.value)} />
          <Kpi title="Operating surplus" value={money(data.netOperating)} note="Recognised revenue less recognised expenses" icon={data.netOperating >= 0 ? <ArrowUpRight /> : <ArrowDownRight />} tone={data.netOperating >= 0 ? 'green' : 'red'} spark={pairedIncomeExpense.map((row) => row.value - (row.secondary ?? 0))} />
          <Kpi title="Cash & bank" value={money(data.cashBank)} note="Posted balances in cash and bank accounts" icon={<Banknote />} tone="blue" spark={cashChart.map((row) => row.value)} />
        </>}
        {canViewPayroll && <>
          <Kpi title="Salary payable" value={money(data.salaryPayable)} note="Outstanding posted payroll" icon={<PayrollIcon />} tone="amber" spark={[]} />
          <Kpi title="Salary advances" value={money(data.salaryAdvances)} note="Unrecovered staff advances" icon={<GraduationCap />} tone="violet" spark={[]} />
        </>}
      </div>

      {canViewAccounting && <div className="dashboard-grid dashboard-grid--wide">
        <Panel title="Income vs expenses" subtitle="Recognised amounts from posted accounting entries." action={<span className="chart-legend"><i className="legend-blue" /> Income <i className="legend-red" /> Expenses</span>}>
          <ColumnChart data={pairedIncomeExpense} color="#315f9f" secondaryColor="#c75c64" />
        </Panel>
        <Panel title="Monthly cash movement" subtitle="Net movement in cash and bank accounts.">
          <ColumnChart data={cashChart} color="#6486a8" />
        </Panel>
      </div>}

      <div className="dashboard-grid">
        {canViewFees && <Panel title="Monthly admission trend" subtitle="Admissions grouped by the actual admission date.">
          <ColumnChart data={admissionChart} color="#3f7f87" formatter={(value) => String(value)} />
        </Panel>}
        {canViewFees && <Panel title="Monthly fee collection" subtitle="Posted student receipts grouped by payment date.">
          <ColumnChart data={feeChart} color="#315f9f" />
        </Panel>}
        {canViewExpenses && <Panel title="Monthly expenses" subtitle="Posted expense and payroll journals by accounting date.">
          <ColumnChart data={expenseChart} color="#c75c64" />
        </Panel>}
        {canViewPayroll && <Panel title="Salary payable vs paid" subtitle="Net payroll accrued by payroll period end compared with actual salary payments by payment date.">
          <div className="chart-legend"><i className="legend-blue" /> Payable <i className="legend-red" /> Paid</div>
          <ColumnChart data={pairedSalary} color="#315f9f" secondaryColor="#c75c64" />
        </Panel>}
      </div>

      {(canViewExpenses || canViewFees) && <div className="dashboard-grid dashboard-grid--wide">
        {canViewExpenses && <Panel title="Expense category breakdown" subtitle="Approved expense records grouped by category in the selected period.">
          <DonutChart data={data.expenseGroups} total={data.expenseGroups.reduce((sum, item) => sum + item.value, 0)} />
        </Panel>}
        {canViewFees && <Panel title="Fee collection vs outstanding" subtitle="Current position across all posted student fee invoices. This compares current balances, not reconstructed monthly outstanding history.">
          <div className="chart-legend"><i className="legend-blue" /> Collected <i className="legend-red" /> Outstanding</div>
          <ColumnChart data={feeComparison} color="#3c8a78" secondaryColor="#c75c64" formatter={shortMoney} />
          <div className="fee-position">
            <div className="fee-position__numbers">
              <div><span>Total invoiced</span><strong>{money(data.totalInvoiced)}</strong></div>
              <div><span>Collected</span><strong className="text-green">{money(Math.max(0, data.totalInvoiced - data.outstanding))}</strong></div>
              <div><span>Outstanding</span><strong className="text-red">{money(data.outstanding)}</strong></div>
            </div>
            <div className="progress-track"><span style={{ width: `${data.totalInvoiced > 0 ? Math.max(0, Math.min(100, ((data.totalInvoiced - data.outstanding) / data.totalInvoiced) * 100)) : 0}%` }} /></div>
            <p>{data.totalInvoiced > 0 ? `${((data.totalInvoiced - data.outstanding) / data.totalInvoiced * 100).toFixed(1)}% of invoiced fees have been collected.` : 'No fee invoices have been created yet.'}</p>
          </div>
        </Panel>}
      </div>}

      {(canViewFees || canViewExpenses) && <div className="dashboard-grid dashboard-grid--wide">
        {canViewFees && <Panel title="Revenue by course" subtitle="Posted course invoices grouped by their linked enrolment. No course revenue is estimated.">
          <DonutChart data={data.revenueCourseGroups} total={data.revenueCourseGroups.reduce((sum,item)=>sum+item.value,0)} />
        </Panel>}
        {canViewExpenses && <Panel title="Budget vs actual" subtitle="Approved monthly operating budgets compared with approved expenses for budgeted categories.">
          <div className="chart-legend"><i className="legend-blue" /> Budget <i className="legend-red" /> Actual</div>
          <ColumnChart data={budgetChart} color="#315f9f" secondaryColor="#c75c64" />
        </Panel>}
      </div>}

      <div className="dashboard-footnote"><ShieldCheckIcon /> Figures are calculated from posted records only. Cash flow and operating surplus are different measures; recognised revenue is not the same as money collected.</div>
    </>}
  </>;
}

function Kpi({ title, value, note, icon, tone, spark }: {
  title: string;
  value: string;
  note: string;
  icon: ReactNode;
  tone: string;
  spark: number[];
}) {
  return <div className="kpi-card">
    <div className="kpi-card__top"><span className={`kpi-icon kpi-icon--${tone}`}>{icon}</span><Sparkline data={spark} /></div>
    <span className="kpi-card__label">{title}</span>
    <strong className="kpi-card__value">{value}</strong>
    <span className="kpi-card__note">{note}</span>
  </div>;
}

function PayrollIcon() {
  return <span className="icon-briefcase">HR</span>;
}

function ShieldCheckIcon() {
  return <span className="footnote-shield"><span className="shield-check-mini">✓</span></span>;
}
