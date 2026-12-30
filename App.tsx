import { useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  Activity, BookOpen, BriefcaseBusiness, ChartNoAxesCombined, ChevronDown, FileBarChart,
  GraduationCap, LayoutDashboard, LogOut, Menu, ReceiptText, Settings, ShieldCheck,
  UsersRound, Wallet, X, Building2,
} from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, requireSupabase, supabase } from './lib/supabase';
import { roleLabels, type PageKey, type UserProfile, type UserRole } from './lib/types';
import { getErrorMessage } from './lib/format';
import { Brand } from './components/Brand';
import { Button, Field, Toast } from './components/Ui';
import Dashboard from './pages/Dashboard';
import Students from './pages/Students';
import Fees from './pages/Fees';
import Academics from './pages/Academics';
import Staff from './pages/Staff';
import Expenses from './pages/Expenses';
import Budgets from './pages/Budgets';
import Accounting from './pages/Accounting';
import Reports from './pages/Reports';
import SettingsPage from './pages/SettingsPage';

interface ToastState { message: string; kind: 'success' | 'error' }
interface NavigationItem { id: PageKey; label: string; icon: typeof LayoutDashboard; roles: UserRole[] }

const navigation: { title: string; items: NavigationItem[] }[] = [
  { title: 'WORKSPACE', items: [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard, roles: ['super_admin','finance_manager','accountant','cashier','hr_payroll','auditor'] },
  ] },
  { title: 'INSTITUTE', items: [
    { id: 'students', label: 'Students', icon: UsersRound, roles: ['super_admin','finance_manager','accountant','cashier','auditor'] },
    { id: 'academics', label: 'Courses & Batches', icon: GraduationCap, roles: ['super_admin','finance_manager','accountant','auditor'] },
    { id: 'fees', label: 'Fee Management', icon: ReceiptText, roles: ['super_admin','finance_manager','accountant','cashier','auditor'] },
    { id: 'staff', label: 'Staff & Payroll', icon: BriefcaseBusiness, roles: ['super_admin','finance_manager','accountant','hr_payroll','auditor'] },
  ] },
  { title: 'FINANCE', items: [
    { id: 'expenses', label: 'Expenses', icon: Wallet, roles: ['super_admin','finance_manager','accountant','auditor'] },
    { id: 'budgets', label: 'Budgets', icon: ChartNoAxesCombined, roles: ['super_admin','finance_manager','accountant','auditor'] },
    { id: 'accounting', label: 'Accounting', icon: BookOpen, roles: ['super_admin','finance_manager','accountant','auditor'] },
    { id: 'reports', label: 'Reports', icon: FileBarChart, roles: ['super_admin','finance_manager','accountant','hr_payroll','auditor'] },
  ] },
  { title: 'ADMINISTRATION', items: [
    { id: 'settings', label: 'Settings', icon: Settings, roles: ['super_admin','finance_manager'] },
  ] },
];

const pageInfo: Record<PageKey, { title: string; subtitle: string }> = {
  dashboard: { title: 'Financial overview', subtitle: 'A clear view of institute performance and cash position.' },
  students: { title: 'Student directory', subtitle: 'Manage student records, admissions and course enrolments.' },
  fees: { title: 'Fee management', subtitle: 'Review invoices, collect payments and track outstanding balances.' },
  academics: { title: 'Courses & batches', subtitle: 'Maintain the academic programmes and class groups offered by the institute.' },
  staff: { title: 'Staff & payroll', subtitle: 'Maintain employee records, salary advances and monthly payroll.' },
  expenses: { title: 'Expense management', subtitle: 'Capture operating expenses and route them for approval.' },
  budgets: { title: 'Budget management', subtitle: 'Set monthly expense budgets and compare planned versus actual spending.' },
  accounting: { title: 'Accounting', subtitle: 'Review posted journals, general ledger and trial balance.' },
  reports: { title: 'Reports centre', subtitle: 'Export source records and accounting summaries for review.' },
  settings: { title: 'System settings', subtitle: 'Manage bank accounts, institute profile and operating controls.' },
};

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [page, setPage] = useState<PageKey>('dashboard');
  const [refreshKey, setRefreshKey] = useState(0);

  const notify = (message: string, kind: 'success' | 'error' = 'success') => setToast({ message, kind });
  const refresh = () => setRefreshKey((value) => value + 1);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return;
    }
    let alive = true;
    const loadProfile = async (activeSession: Session | null) => {
      if (!activeSession) {
        if (alive) { setProfile(null); setProfileLoading(false); }
        return;
      }
      if (alive) setProfileLoading(true);
      const { data, error } = await requireSupabase()
        .from('profiles')
        .select('user_id,organization_id,full_name,role,is_active')
        .eq('user_id', activeSession.user.id)
        .maybeSingle();
      if (!alive) return;
      if (error) notify(error.message, 'error');
      setProfile(data as UserProfile | null);
      setProfileLoading(false);
    };
    requireSupabase().auth.getSession().then(({ data, error }) => {
      if (!alive) return;
      if (error) notify(error.message, 'error');
      setSession(data.session);
      setAuthLoading(false);
      void loadProfile(data.session);
    });
    const { data: authListener } = requireSupabase().auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      void loadProfile(nextSession);
    });
    return () => { alive = false; authListener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  if (!isSupabaseConfigured) return <SetupNotice />;
  if (authLoading || (session && profileLoading)) return <div className="screen-center"><div className="loader-ring" /><p>Connecting to Secret Education workspace…</p></div>;
  if (!session) return <LoginScreen notify={notify} />;
  if (!profile || !profile.is_active) return <AccessPending onSignOut={() => requireSupabase().auth.signOut()} />;

  const safePage = navigation.flatMap((group) => group.items).some((item) => item.id === page && item.roles.includes(profile.role)) ? page : 'dashboard';
  const shared = { profile, refreshKey, notify, onChanged: refresh };
  let content: ReactNode;
  switch (safePage) {
    case 'students': content = <Students {...shared} />; break;
    case 'fees': content = <Fees {...shared} />; break;
    case 'academics': content = <Academics {...shared} />; break;
    case 'staff': content = <Staff {...shared} />; break;
    case 'expenses': content = <Expenses {...shared} />; break;
    case 'budgets': content = <Budgets {...shared} />; break;
    case 'accounting': content = <Accounting {...shared} />; break;
    case 'reports': content = <Reports {...shared} />; break;
    case 'settings': content = <SettingsPage {...shared} />; break;
    default: content = <Dashboard {...shared} />;
  }

  return <AppShell page={safePage} setPage={setPage} profile={profile} onSignOut={async () => { await requireSupabase().auth.signOut(); }}>
    {content}
    {toast && <Toast message={toast.message} kind={toast.kind} onClose={() => setToast(null)} />}
  </AppShell>;
}

function AppShell({ children, page, setPage, profile, onSignOut }: {
  children: ReactNode; page: PageKey; setPage: (page: PageKey) => void; profile: UserProfile; onSignOut: () => void;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const title = pageInfo[page];
  const groups = useMemo(() => navigation.map((group) => ({ ...group, items: group.items.filter((item) => item.roles.includes(profile.role)) })).filter((group) => group.items.length), [profile.role]);

  const navigate = (target: PageKey) => { setPage(target); setMobileOpen(false); };
  return <div className="app-shell">
    {mobileOpen && <button className="mobile-scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />}
    <aside className={`sidebar ${mobileOpen ? 'sidebar--open' : ''}`}>
      <div className="sidebar__brand"><Brand /></div>
      <div className="workspace-chip"><span className="workspace-chip__dot" /><span>INTERNAL WORKSPACE</span><ChevronDown size={13} /></div>
      <nav className="sidebar-nav" aria-label="Primary navigation">
        {groups.map((group) => <div className="nav-group" key={group.title}>
          <div className="nav-group__label">{group.title}</div>
          {group.items.map((item) => {
            const Icon = item.icon;
            return <button key={item.id} className={`nav-item ${page === item.id ? 'nav-item--active' : ''}`} onClick={() => navigate(item.id)}>
              <Icon size={17} strokeWidth={1.8} /><span>{item.label}</span>{page === item.id && <span className="nav-item__indicator" />}
            </button>;
          })}
        </div>)}
      </nav>
      <div className="sidebar__bottom">
        <div className="security-note"><ShieldCheck size={16} /><div><strong>Private workspace</strong><span>Role-protected records</span></div></div>
        <div className="sidebar__foot">SECRET EDUCATION <span>FINANCE SYSTEM · V0.1</span></div>
      </div>
    </aside>

    <main className="main-area">
      <header className="topbar">
        <div className="topbar__left">
          <button className="icon-button mobile-menu-button" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={20} /></button>
          <div className="breadcrumb"><span>Workspace</span><b>/</b><strong>{title.title}</strong></div>
        </div>
        <div className="topbar__right">
          <div className="topbar-date"><Activity size={15} /><span>{new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date())}</span></div>
          <div className="user-menu-wrap">
            <button className="user-menu" onClick={() => setUserOpen((open) => !open)}>
              <span className="avatar">{(profile.full_name || 'SE').trim().slice(0, 1).toUpperCase()}</span>
              <span className="user-menu__text"><strong>{profile.full_name || 'Workspace User'}</strong><small>{roleLabels[profile.role]}</small></span>
              <ChevronDown size={15} />
            </button>
            {userOpen && <div className="user-dropdown"><div className="user-dropdown__meta">Signed in as<br /><strong>{profile.full_name || 'Workspace User'}</strong></div><button onClick={() => { setUserOpen(false); onSignOut(); }}><LogOut size={15} /> Sign out</button></div>}
          </div>
        </div>
      </header>
      <div className="page-container" key={page}>{children}</div>
    </main>
  </div>;
}

function SetupNotice() {
  return <div className="auth-screen"><div className="auth-card setup-card"><Brand /><div className="eyebrow">FIRST-TIME CONFIGURATION</div><h1>Connect your workspace</h1><p>This application is designed to use Supabase for secure sign-in and shared financial records. It will not create local demo data.</p><ol><li>Create a Supabase project.</li><li>Run the SQL migrations in the README.</li><li>Copy <code>.env.example</code> to <code>.env.local</code>.</li><li>Add your project URL and publishable key, then deploy again.</li></ol><div className="setup-code">VITE_SUPABASE_URL<br />VITE_SUPABASE_PUBLISHABLE_KEY</div><a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Open Supabase Dashboard ↗</a></div></div>;
}

function LoginScreen({ notify }: { notify: (message: string, kind?: 'success' | 'error') => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const { error } = await requireSupabase().auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) notify(error.message, 'error');
  };
  return <div className="auth-screen"><div className="auth-card">
    <div className="auth-card__brand"><Brand /></div>
    <div className="eyebrow">SECURE FINANCE WORKSPACE</div>
    <h1>Welcome back</h1><p>Sign in to access the Secret Education finance system.</p>
    <form className="form-stack" onSubmit={submit}>
      <Field label="Email address"><input autoComplete="username" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@secreteducation.com" /></Field>
      <Field label="Password"><div className="password-input"><input autoComplete="current-password" type={showPassword ? 'text' : 'password'} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" /><button type="button" onClick={() => setShowPassword((value) => !value)}>{showPassword ? 'Hide' : 'Show'}</button></div></Field>
      <Button type="submit" disabled={busy} className="auth-submit">{busy ? 'Signing in…' : 'Sign in securely'}</Button>
    </form>
    <div className="auth-card__foot"><ShieldCheck size={15} /> Access is provided by your institute administrator.</div>
  </div></div>;
}

function AccessPending({ onSignOut }: { onSignOut: () => void }) {
  return <div className="auth-screen"><div className="auth-card setup-card"><Brand /><div className="access-icon"><ShieldCheck size={24} /></div><h1>Access not assigned</h1><p>Your account is authenticated, but no active Secret Education role has been assigned. Ask the Super Admin to provision your profile. No finance records have been exposed.</p><Button onClick={onSignOut} variant="secondary"><LogOut size={16} /> Sign out</Button></div></div>;
}
