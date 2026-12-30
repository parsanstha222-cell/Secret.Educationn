import { useEffect, useState } from 'react';
import { BookOpenCheck, Scale } from 'lucide-react';
import { requireSupabase } from '../lib/supabase';
import { dateLabel, money } from '../lib/format';
import type { UserProfile } from '../lib/types';
import { EmptyState, LoadingState, PageHeading, Panel, SearchBox, StatusPill } from '../components/Ui';

interface Props { profile: UserProfile; refreshKey: number; notify: (message: string, kind?: 'success' | 'error') => void; onChanged: () => void }

export default function Accounting({refreshKey,notify}:Props){
 const [tab,setTab]=useState<'trial'|'ledger'>('trial');const [accounts,setAccounts]=useState<any[]>([]);const [ledger,setLedger]=useState<any[]>([]);const [loading,setLoading]=useState(true);const [query,setQuery]=useState('');
 const load=async()=>{setLoading(true);try{const db=requireSupabase();const [a,l]=await Promise.all([db.from('trial_balance').select('*').order('code'),db.from('general_ledger_lines').select('*').order('entry_date',{ascending:false}).limit(300)]);if(a.error)throw a.error;if(l.error)throw l.error;setAccounts(a.data??[]);setLedger(l.data??[]);}catch(error){notify(error instanceof Error?error.message:'Could not load accounting records.','error');}finally{setLoading(false);}};
 useEffect(()=>{void load();},[refreshKey]);
 const debit=accounts.reduce((sum,a)=>sum+Number(a.total_debit??0),0);const credit=accounts.reduce((sum,a)=>sum+Number(a.total_credit??0),0);
 const filteredAccounts=accounts.filter(a=>`${a.code} ${a.name} ${a.account_type}`.toLowerCase().includes(query.toLowerCase()));
 const filteredLedger=ledger.filter(l=>`${l.journal_number} ${l.account_name} ${l.account_code} ${l.line_description??''}`.toLowerCase().includes(query.toLowerCase()));
 return <>
  <PageHeading title="Accounting" subtitle="Review system-generated financial journals, account balances and general ledger activity."/>
  <div className="accounting-warning"><Scale size={18}/><p><strong>Posting control is active.</strong> Fee invoices, fee receipts, approved expenses and supported payroll actions create journal lines through database transactions. Manual journal vouchers, opening balance import and bank reconciliation are not enabled in this foundation release.</p></div>
  <div className="inline-metrics"><div><span>Total debits</span><strong>{money(debit)}</strong></div><div><span>Total credits</span><strong>{money(credit)}</strong></div><div><span>Difference</span><strong className={Math.abs(debit-credit)<0.01?'text-green':'text-red'}>{money(debit-credit)}</strong></div></div>
  <Panel title="Accounting records" subtitle="Posted journal data only." action={<SearchBox value={query} onChange={setQuery} placeholder="Search account or journal"/>}>
   <div className="tabs"><button className={tab==='trial'?'tab tab--active':'tab'} onClick={()=>setTab('trial')}><Scale size={15}/> Trial balance</button><button className={tab==='ledger'?'tab tab--active':'tab'} onClick={()=>setTab('ledger')}><BookOpenCheck size={15}/> General ledger</button></div>
   {loading?<LoadingState/>:tab==='trial'?filteredAccounts.length===0?<EmptyState title="No account balances" message="The chart of accounts is ready. Posted financial activity will appear here."/>:<div className="table-wrap"><table><thead><tr><th>Account code</th><th>Account name</th><th>Type</th><th>Total debit</th><th>Total credit</th><th>Balance</th></tr></thead><tbody>{filteredAccounts.map(a=><tr key={a.account_id}><td><strong>{a.code}</strong></td><td>{a.name}</td><td><StatusPill value={a.account_type}/></td><td>{money(a.total_debit)}</td><td>{money(a.total_credit)}</td><td><strong>{money(a.balance)}</strong></td></tr>)}</tbody><tfoot><tr><th colSpan={3}>Totals</th><th>{money(debit)}</th><th>{money(credit)}</th><th>{money(debit-credit)}</th></tr></tfoot></table></div>:filteredLedger.length===0?<EmptyState title="No ledger activity" message="No posted journal lines match this search."/>:<div className="table-wrap"><table><thead><tr><th>Date</th><th>Journal</th><th>Account</th><th>Description</th><th>Debit</th><th>Credit</th></tr></thead><tbody>{filteredLedger.map(line=><tr key={line.id}><td>{dateLabel(line.entry_date)}</td><td><strong>{line.journal_number}</strong><small className="muted-inline">{line.source_type?.replaceAll('_',' ')}</small></td><td>{line.account_code} · {line.account_name}</td><td>{line.line_description||line.journal_description}</td><td>{Number(line.debit)>0?money(line.debit):'—'}</td><td>{Number(line.credit)>0?money(line.credit):'—'}</td></tr>)}</tbody></table></div>}
  </Panel>
 </>;
}
