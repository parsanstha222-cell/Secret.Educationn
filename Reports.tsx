import { useEffect, useState } from 'react';
import { Download, FileBarChart, Printer } from 'lucide-react';
import { requireSupabase } from '../lib/supabase';
import { csvDownload, money, dateLabel } from '../lib/format';
import type { UserProfile, UserRole } from '../lib/types';
import { Button, EmptyState, LoadingState, PageHeading, Panel, StatusPill } from '../components/Ui';

interface Props { profile: UserProfile; refreshKey: number; notify: (message: string, kind?: 'success' | 'error') => void; onChanged: () => void }
const reportOptions: {key:string;label:string;description:string;roles:UserRole[]}[] = [
 {key:'students',label:'Student directory',description:'Student profile and admission data.',roles:['super_admin','finance_manager','accountant','cashier','auditor']},
 {key:'invoice_balances',label:'Fee outstanding report',description:'Invoice amount, amount paid and outstanding balance.',roles:['super_admin','finance_manager','accountant','cashier','auditor']},
 {key:'payments',label:'Fee collection register',description:'Posted student payment receipts.',roles:['super_admin','finance_manager','accountant','cashier','auditor']},
 {key:'expenses',label:'Expense register',description:'Expense requests, approvals and posting status.',roles:['super_admin','finance_manager','accountant','auditor']},
 {key:'expense_budgets',label:'Budget register',description:'Monthly expense budgets and approval status.',roles:['super_admin','finance_manager','accountant','auditor']},
 {key:'staff_payable_balances',label:'Staff payable summary',description:'Salary payable and salary advance balances.',roles:['super_admin','finance_manager','accountant','hr_payroll','auditor']},
 {key:'payroll_runs',label:'Payroll register',description:'Payroll runs and approval status.',roles:['super_admin','finance_manager','accountant','hr_payroll','auditor']},
 {key:'trial_balance',label:'Trial balance',description:'Account-wise debit, credit and closing balance.',roles:['super_admin','finance_manager','accountant','auditor']},
 {key:'general_ledger_lines',label:'General ledger',description:'Posted double-entry accounting lines.',roles:['super_admin','finance_manager','accountant','auditor']},
];

export default function Reports({profile,refreshKey,notify}:Props){
 const availableReports=reportOptions.filter(option=>option.roles.includes(profile.role));
 const [selected,setSelected]=useState(availableReports[0]?.key??'students');const [rows,setRows]=useState<any[]>([]);const [loading,setLoading]=useState(false);const [loaded,setLoaded]=useState(false);
 const config=availableReports.find(r=>r.key===selected)??availableReports[0]??{key:'none',label:'No reports available',description:'No report permissions are assigned to this account.',roles:[] as UserRole[]};
 const load=async()=>{setLoading(true);try{const {data,error}=await requireSupabase().from(selected).select('*').limit(1000);if(error)throw error;setRows(data??[]);setLoaded(true);}catch(error){notify(error instanceof Error?error.message:'Could not generate report.','error');setRows([]);setLoaded(false);}finally{setLoading(false);}};
 useEffect(()=>{void load();},[selected,refreshKey]);
 const exportRows=()=>{try{csvDownload(`secret-education-${selected}-${new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kathmandu'})}.csv`,rows);notify('CSV export generated.');}catch(error){notify(error instanceof Error?error.message:'Export failed.','error');}};
 const displayValue=(key:string,value:any)=>{
  if(value===null||value===undefined||value==='')return '—';
  if(typeof value==='number'&&/(amount|balance|debit|credit|salary|fee|revenue|expense|paid|outstanding|total|advance|gross|net|deduction)/i.test(key))return money(value);
  if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}/.test(value))return dateLabel(value);
  if(key==='status'&&typeof value==='string')return <StatusPill value={value}/>;
  if(typeof value==='object')return JSON.stringify(value);
  return String(value);
 };
 const columns=rows.length?Object.keys(rows[0]).filter(k=>!['organization_id','created_by','updated_at'].includes(k)).slice(0,9):[];
 return <>
  <PageHeading title="Reports centre" subtitle="Generate operational and accounting extracts from live records." action={<div className="heading-actions"><Button variant="secondary" onClick={()=>window.print()}><Printer size={15}/> Print view</Button><Button onClick={exportRows} disabled={!rows.length}><Download size={15}/> Export CSV</Button></div>}/>
  <div className="report-layout">
   <aside className="report-picker"><span className="report-picker__label">AVAILABLE REPORTS</span>{availableReports.map(option=><button key={option.key} className={selected===option.key?'report-option report-option--active':'report-option'} onClick={()=>setSelected(option.key)}><FileBarChart size={16}/><span><strong>{option.label}</strong><small>{option.description}</small></span></button>)}</aside>
   <div className="report-preview"><Panel title={config.label} subtitle={config.description} action={<span className="record-count">{rows.length.toLocaleString('en-IN')} records</span>}>
    {loading?<LoadingState label="Generating report…"/>:!loaded||rows.length===0?<EmptyState title="No records available" message="This report is empty because no matching records have been entered yet. The system does not use sample transactions."/>:<div className="table-wrap"><table><thead><tr>{columns.map(col=><th key={col}>{col.replaceAll('_',' ')}</th>)}</tr></thead><tbody>{rows.slice(0,250).map((row,index)=><tr key={row.id??row.payment_id??row.journal_entry_id??index}>{columns.map(col=><td key={col}>{displayValue(col,row[col])}</td>)}</tr>)}</tbody></table></div>}
   </Panel><p className="report-footnote">Preview shows up to 250 rows. CSV export includes all rows loaded (maximum 1,000 in this initial release). For large datasets, use server-side paginated exports before production.</p></div>
  </div>
 </>;
}
