import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { requireSupabase } from '../lib/supabase';
import { money, dateLabel, todayNepal } from '../lib/format';
import type { UserProfile } from '../lib/types';
import { AddButton, Button, EmptyState, Field, FormActions, LoadingState, Modal, PageHeading, Panel, StatusPill } from '../components/Ui';

interface Props { profile: UserProfile; refreshKey: number; notify: (message: string, kind?: 'success' | 'error') => void; onChanged: () => void }
const currentMonth = todayNepal().slice(0,7);
const blank = { category_id:'', month_start:`${currentMonth}-01`, amount:'', notes:'' };

export default function Budgets({profile,refreshKey,notify,onChanged}:Props){
  const [rows,setRows]=useState<any[]>([]);
  const [categories,setCategories]=useState<any[]>([]);
  const [actuals,setActuals]=useState<any[]>([]);
  const [loading,setLoading]=useState(true);
  const [open,setOpen]=useState(false);
  const [form,setForm]=useState(blank);
  const [busy,setBusy]=useState(false);
  const canSubmit=['super_admin','finance_manager','accountant'].includes(profile.role);
  const canApprove=['super_admin','finance_manager'].includes(profile.role);
  const load=async()=>{
    setLoading(true);
    try{
      const db=requireSupabase();
      const [budgetQ,categoryQ,actualQ]=await Promise.all([
        db.from('expense_budgets').select('id,month_start,budget_amount,status,notes,created_by,created_at,approved_by,expense_categories(name)').order('month_start',{ascending:false}),
        db.from('expense_categories').select('id,name').eq('is_active',true).order('name'),
        db.from('dashboard_budget_monthly').select('month_start,budget_amount,actual_amount').order('month_start',{ascending:false}).limit(36),
      ]);
      for(const q of [budgetQ,categoryQ,actualQ])if(q.error)throw q.error;
      setRows(budgetQ.data??[]);setCategories(categoryQ.data??[]);setActuals(actualQ.data??[]);
    }catch(error){notify(error instanceof Error?error.message:'Could not load budget records.','error');}
    finally{setLoading(false);}
  };
  useEffect(()=>{void load();},[refreshKey]);
  const submit=async(e:FormEvent)=>{
    e.preventDefault();setBusy(true);
    try{
      const {error}=await requireSupabase().rpc('submit_expense_budget',{p_category_id:form.category_id,p_month_start:form.month_start,p_amount:Number(form.amount),p_notes:form.notes||null});
      if(error)throw error;
      notify('Budget submitted for approval. It will appear in Budget vs Actual after approval.');
      setOpen(false);setForm(blank);onChanged();await load();
    }catch(error){notify(error instanceof Error?error.message:'Could not submit budget.','error');}
    finally{setBusy(false);}
  };
  const approve=async(id:string)=>{
    if(!window.confirm('Approve this monthly expense budget?'))return;
    try{
      const {error}=await requireSupabase().rpc('approve_expense_budget',{p_budget_id:id});
      if(error)throw error;
      notify('Budget approved. It is now included in Budget vs Actual.');onChanged();await load();
    }catch(error){notify(error instanceof Error?error.message:'Could not approve budget.','error');}
  };
  const approved=rows.filter(r=>r.status==='approved');
  const approvedTotal=approved.reduce((sum,r)=>sum+Number(r.budget_amount),0);
  const pendingTotal=rows.filter(r=>r.status==='pending_approval').reduce((sum,r)=>sum+Number(r.budget_amount),0);
  const latestActual=actuals[0];
  const actualForLatest=latestActual?Number(latestActual.actual_amount):0;
  const variance=latestActual?Number(latestActual.budget_amount)-actualForLatest:0;
  return <>
    <PageHeading title="Budget management" subtitle="Set monthly expense budgets by category and compare approved budgets with actual posted expenses." action={canSubmit?<AddButton onClick={()=>setOpen(true)}>Create budget</AddButton>:undefined}/>
    <div className="inline-metrics"><div><span>Approved budget records</span><strong>{approved.length}</strong></div><div><span>Approved budget total</span><strong>{money(approvedTotal)}</strong></div><div><span>Pending approval</span><strong>{money(pendingTotal)}</strong></div></div>
    <Panel title="Budget performance" subtitle={latestActual?`${dateLabel(latestActual.month_start)} · approved budget categories only`:'Approved monthly budgets will appear here.'}>
      {!latestActual?<EmptyState title="No approved budgets yet" message="Create a monthly budget by expense category. Approved budgets will be compared with actual approved expenses; the system will not generate sample amounts." action={canSubmit?<Button onClick={()=>setOpen(true)}>Create first budget</Button>:undefined}/>:<div className="budget-summary"><div><span>Budget</span><strong>{money(latestActual.budget_amount)}</strong></div><div><span>Actual expenses</span><strong>{money(latestActual.actual_amount)}</strong></div><div><span>Remaining / (over budget)</span><strong className={variance>=0?'text-green':'text-red'}>{money(variance)}</strong></div><div className="budget-progress"><span style={{width:`${Number(latestActual.budget_amount)>0?Math.max(0,Math.min(100,actualForLatest/Number(latestActual.budget_amount)*100)):0}%`}}/></div></div>}
    </Panel>
    <Panel title="Monthly budget register" subtitle="Budgets require approval before they enter dashboard comparisons.">
      {loading?<LoadingState/>:rows.length===0?<EmptyState title="No budgets configured" message="Set budgets only for categories the institute actively uses. No example budgets are preloaded." action={canSubmit?<Button onClick={()=>setOpen(true)}>Add first budget</Button>:undefined}/>:<div className="table-wrap"><table><thead><tr><th>Month</th><th>Expense category</th><th>Budget</th><th>Status</th><th>Approval</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><strong>{new Intl.DateTimeFormat('en',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${r.month_start}T12:00:00Z`))}</strong></td><td>{r.expense_categories?.name||'—'}</td><td>{money(r.budget_amount)}</td><td><StatusPill value={r.status}/></td><td>{r.status==='pending_approval'&&canApprove&&<Button onClick={()=>void approve(r.id)}><CheckCircle2 size={14}/> Approve</Button>}</td></tr>)}</tbody></table></div>}
    </Panel>
    <Panel title="Budget control" subtitle="Approval and comparison policy"><div className="approval-info"><div className="approval-info__icon"><ShieldCheck size={19}/></div><div><strong>Maker-checker approval</strong><p>Budgets submitted by an Accountant or Finance Manager remain pending until an authorised reviewer approves them. The comparison uses approved expense records in the same month and categories with approved budgets. Payroll budgets are not included in this initial module.</p></div></div></Panel>
    {open&&<Modal title="Create monthly budget" subtitle="Submit a category budget for approval." onClose={()=>setOpen(false)}><form className="modal-form" onSubmit={submit}><Field label="Expense category"><select required value={form.category_id} onChange={e=>setForm({...form,category_id:e.target.value})}><option value="">Select category</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field><Field label="Budget month"><input type="month" required value={form.month_start.slice(0,7)} onChange={e=>setForm({...form,month_start:`${e.target.value}-01`})}/></Field><Field label="Budget amount (NPR)"><input type="number" required min="0.01" step="0.01" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></Field><Field label="Notes"><textarea rows={3} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} placeholder="Optional budget assumptions"/></Field><div className="modal-note">A budget cannot be included in dashboard comparisons until approved. Budgets are not accounting transactions and do not affect profit or cash balances.</div><FormActions onCancel={()=>setOpen(false)} busy={busy} submitLabel="Submit budget"/></form></Modal>}
  </>;
}
