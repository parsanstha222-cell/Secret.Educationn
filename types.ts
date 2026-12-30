export type UserRole = 'super_admin' | 'finance_manager' | 'accountant' | 'cashier' | 'hr_payroll' | 'auditor';
export type PageKey = 'dashboard' | 'students' | 'fees' | 'academics' | 'staff' | 'expenses' | 'budgets' | 'accounting' | 'reports' | 'settings';

export interface UserProfile {
  user_id: string;
  organization_id: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
}

export interface CourseRow {
  id: string;
  code: string;
  name: string;
  category: string;
  level: string | null;
  duration_months: number | null;
  default_fee: number;
  is_active: boolean;
}

export interface BankAccountRow {
  id: string;
  bank_name: string;
  account_name: string;
  account_number_masked: string | null;
  branch_name: string | null;
  is_active: boolean;
}

export const roleLabels: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  finance_manager: 'Finance Manager',
  accountant: 'Accountant',
  cashier: 'Cashier',
  hr_payroll: 'HR / Payroll Officer',
  auditor: 'Auditor / Read-only',
};
