import { useEffect, useState, type FormEvent } from 'react';
import { Building2, Landmark, ShieldCheck, UploadCloud } from 'lucide-react';
import { requireSupabase } from '../lib/supabase';
import type { BankAccountRow, UserProfile } from '../lib/types';
import { Button, EmptyState, Field, FormActions, LoadingState, Modal, PageHeading, Panel, StatusPill } from '../components/Ui';

interface Props { profile: UserProfile; refreshKey: number; notify: (message: string, kind?: 'success' | 'error') => void; onChanged: () => void }

export default function SettingsPage({profile,refreshKey,notify,onChanged}:Props){
 const [organization,setOrganization]=useState<any|null>(null);
 const [banks,setBanks]=useState<BankAccountRow[]>([]);
 const [appSettings,setAppSettings]=useState<any|null>(null);
 const [team,setTeam]=useState<any[]>([]);
 const [loading,setLoading]=useState(true);
 const [open,setOpen]=useState(false);
 const [inviteOpen,setInviteOpen]=useState(false);
 const [busy,setBusy]=useState(false);
 const [form,setForm]=useState({bank_name:'',account_name:'',account_number_masked:'',branch_name:''});
 const [invite,setInvite]=useState({full_name:'',email:'',role:'accountant'});
 const load=async()=>{
  setLoading(true);
  try{
   const db=requireSupabase();
   const [o,b,s,u]=await Promise.all([
    db.from('organizations').select('name,slug,currency_code,timezone,fiscal_year_start_month,pan_number,vat_number,address,phone,email').maybeSingle(),
    db.from('bank_accounts').select('id,bank_name,account_name,account_number_masked,branch_name,is_active').order('bank_name'),
    db.from('app_settings').select('receipt_prefix,invoice_prefix,expense_prefix,journal_prefix,fiscal_year_label').maybeSingle(),
    db.from('profiles').select('user_id,full_name,role,is_active').order('created_at'),
   ]);
   for(const q of [o,b,s,u])if(q.error)throw q.error;
   setOrganization(o.data);setBanks(b.data??[]);setAppSettings(s.data);setTeam(u.data??[]);
  }catch(error){notify(error instanceof Error?error.message:'Could not load system settings.','error');}
  finally{setLoading(false);}
 };
 useEffect(()=>{void load();},[refreshKey]);
 const addBank=async(e:FormEvent)=>{
  e.preventDefault();setBusy(true);
  try{
   const {error}=await requireSupabase().rpc('create_bank_account',{p_bank_name:form.bank_name,p_account_name:form.account_name,p_masked_number:form.account_number_masked||null,p_branch_name:form.branch_name||null});
   if(error)throw error;
   notify('Bank account added. Its ledger sub-account was created automatically.');
   setOpen(false);setForm({bank_name:'',account_name:'',account_number_masked:'',branch_name:''});onChanged();await load();
  }catch(error){notify(error instanceof Error?error.message:'Could not add bank account.','error');}
  finally{setBusy(false);}
 };
 const sendInvite=async(e:FormEvent)=>{
  e.preventDefault();setBusy(true);
  try{
   const {data,error}=await requireSupabase().functions.invoke('invite-user',{body:invite});
   if(error)throw error;if(data?.error)throw new Error(data.error);
   notify('Invitation sent. The user will receive an email to activate access.');
   setInviteOpen(false);setInvite({full_name:'',email:'',role:'accountant'});await load();
  }catch(error){notify(error instanceof Error?error.message:'Could not invite user.','error');}
  finally{setBusy(false);}
 };
 return <>
  <PageHeading title="System settings" subtitle="Manage institution details, bank accounts and security configuration." action={<div className="heading-actions">{profile.role==='super_admin'&&<Button variant="secondary" onClick={()=>setInviteOpen(true)}>Invite user</Button>}<Button onClick={()=>setOpen(true)}><Landmark size={15}/> Add bank account</Button></div>}/>
  {loading?<LoadingState/>:<>
   <div className="settings-grid">
    <Panel title="Institute profile" subtitle="Current workspace identity.">
     <div className="settings-profile"><span className="settings-profile__icon"><Building2 size={22}/></span><div><h3>{organization?.name||'Secret Education'}</h3><p>{organization?.slug||'secret-education'}</p><StatusPill value="active workspace"/></div></div>
     <div className="settings-list"><div><span>Currency</span><strong>{organization?.currency_code||'NPR'}</strong></div><div><span>Timezone</span><strong>{organization?.timezone||'Asia/Kathmandu'}</strong></div><div><span>Fiscal year start month</span><strong>{organization?.fiscal_year_start_month||7}</strong></div><div><span>PAN</span><strong>{organization?.pan_number||'Not configured'}</strong></div><div><span>VAT number</span><strong>{organization?.vat_number||'Not configured'}</strong></div><div><span>Address</span><strong>{organization?.address||'Not configured'}</strong></div></div>
    </Panel>
    <Panel title="Access & security" subtitle="Signed-in account permissions.">
     <div className="security-card"><ShieldCheck size={22}/><div><strong>{profile.full_name||'Workspace user'}</strong><p>{profile.role.replaceAll('_',' ')}</p><StatusPill value={profile.is_active?'active':'inactive'}/></div></div>
     <div className="settings-list"><div><span>Authentication</span><strong>Supabase Auth</strong></div><div><span>Database security</span><strong>Row Level Security</strong></div><div><span>Tenant scope</span><strong>Organisation ID</strong></div><div><span>Audit events</span><strong>Enabled for supported workflows</strong></div><div><span>Client storage</span><strong>Not used as primary database</strong></div></div>
    </Panel>
   </div>
   <Panel title="Workspace access" subtitle="Users and their assigned roles. Only a Super Admin can invite new accounts.">
    {team.length===0?<EmptyState title="No user profiles" message="The initial administrator profile will appear here after bootstrap."/>:<div className="table-wrap"><table><thead><tr><th>Team member</th><th>Role</th><th>Account status</th></tr></thead><tbody>{team.map(user=><tr key={user.user_id}><td><strong>{user.full_name||'Workspace user'}</strong></td><td>{String(user.role).replaceAll('_',' ')}</td><td><StatusPill value={user.is_active?'active':'inactive'}/></td></tr>)}</tbody></table></div>}
   </Panel>
   <Panel title="Bank and wallet accounts" subtitle="Each account has its own ledger sub-account and is available for payment recording.">
    {banks.length===0?<EmptyState title="No bank accounts configured" message="Add each institute bank account or wallet settlement account before recording non-cash receipts and payments." action={<Button onClick={()=>setOpen(true)}>Add first bank account</Button>}/>:<div className="table-wrap"><table><thead><tr><th>Bank / provider</th><th>Account name</th><th>Masked number</th><th>Branch</th><th>Status</th></tr></thead><tbody>{banks.map(b=><tr key={b.id}><td><strong>{b.bank_name}</strong></td><td>{b.account_name}</td><td>{b.account_number_masked||'Not provided'}</td><td>{b.branch_name||'—'}</td><td><StatusPill value={b.is_active?'active':'inactive'}/></td></tr>)}</tbody></table></div>}
   </Panel>
   <Panel title="Document numbering" subtitle="Prefixes configured for financial documents."><div className="numbering-grid"><div><span>Fee receipts</span><strong>{appSettings?.receipt_prefix||'SE-RC'}</strong></div><div><span>Invoices</span><strong>{appSettings?.invoice_prefix||'SE-INV'}</strong></div><div><span>Expenses</span><strong>{appSettings?.expense_prefix||'SE-EX'}</strong></div><div><span>Journal vouchers</span><strong>{appSettings?.journal_prefix||'SE-JV'}</strong></div></div></Panel>
   <Panel title="Backup & deployment" subtitle="Operational safeguards required before real financial use."><div className="backup-note"><UploadCloud size={20}/><div><strong>Database backup is managed in Supabase</strong><p>Configure automated backups and point-in-time recovery on your Supabase plan. Perform a restore test before storing real financial records. A CSV export is not a full database backup.</p><a href="https://supabase.com/docs/guides/platform/backups" target="_blank" rel="noreferrer">Read Supabase backup guidance ↗</a></div></div></Panel>
  </>}
  {inviteOpen&&<Modal title="Invite workspace user" subtitle="Send a secure invitation and assign the user's finance role." onClose={()=>setInviteOpen(false)}><form className="modal-form" onSubmit={sendInvite}><Field label="Full name"><input required value={invite.full_name} onChange={e=>setInvite({...invite,full_name:e.target.value})}/></Field><Field label="Email address"><input required type="email" value={invite.email} onChange={e=>setInvite({...invite,email:e.target.value})}/></Field><Field label="Role"><select value={invite.role} onChange={e=>setInvite({...invite,role:e.target.value})}><option value="finance_manager">Finance Manager</option><option value="accountant">Accountant</option><option value="cashier">Cashier</option><option value="hr_payroll">HR / Payroll Officer</option><option value="auditor">Auditor / Read-only</option></select></Field><div className="modal-note"><ShieldCheck size={16}/> The invitation is processed by a server-side function. The service-role key stays in Supabase and is never sent to the browser.</div><FormActions onCancel={()=>setInviteOpen(false)} busy={busy} submitLabel="Send invitation"/></form></Modal>}
  {open&&<Modal title="Add bank or wallet account" subtitle="Create a ledger account for non-cash transactions." onClose={()=>setOpen(false)}><form className="modal-form" onSubmit={addBank}><Field label="Bank / provider name"><input required value={form.bank_name} onChange={e=>setForm({...form,bank_name:e.target.value})} placeholder="e.g. Nabil Bank / eSewa Settlement"/></Field><Field label="Account name"><input required value={form.account_name} onChange={e=>setForm({...form,account_name:e.target.value})} placeholder="Secret Education Operating Account"/></Field><Field label="Masked account number"><input value={form.account_number_masked} onChange={e=>setForm({...form,account_number_masked:e.target.value})} placeholder="XXXXXX1234"/></Field><Field label="Branch"><input value={form.branch_name} onChange={e=>setForm({...form,branch_name:e.target.value})}/></Field><div className="modal-note">Only store a masked account number here. Do not enter PINs, passwords or online banking credentials.</div><FormActions onCancel={()=>setOpen(false)} busy={busy} submitLabel="Create bank account"/></form></Modal>}
 </>;
}
