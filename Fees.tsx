import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Printer, ReceiptText } from 'lucide-react';
import { requireSupabase } from '../lib/supabase';
import { dateLabel, money, todayNepal } from '../lib/format';
import type { BankAccountRow, UserProfile } from '../lib/types';
import { Button, EmptyState, Field, FormActions, LoadingState, Modal, PageHeading, Panel, SearchBox, StatusPill } from '../components/Ui';

interface Props { profile: UserProfile; refreshKey: number; notify: (message: string, kind?: 'success' | 'error') => void; onChanged: () => void }
interface InvoiceRow { id: string; invoice_number: string; student_id: string; student_code: string; student_name: string; invoice_date: string; due_date: string | null; total_amount: number; amount_paid: number; outstanding: number; status: string }

export default function Fees({ refreshKey, notify, onChanged }: Props) {
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [banks, setBanks] = useState<BankAccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<InvoiceRow | null>(null);
  const [form, setForm] = useState({ amount: '', payment_method: 'cash', bank_account_id: '', reference_number: '', payment_date: todayNepal(), notes: '' });
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<{ receipt_number: string; amount: number; payment_method: string; payment_date: string; student_name: string; student_code: string; invoice_number: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const db = requireSupabase();
      const [invoiceQ, bankQ] = await Promise.all([
        db.from('invoice_balances').select('*').order('invoice_date',{ascending:false}),
        db.from('bank_accounts').select('id,bank_name,account_name,account_number_masked,branch_name,is_active').eq('is_active',true).order('bank_name'),
      ]);
      if(invoiceQ.error) throw invoiceQ.error; if(bankQ.error) throw bankQ.error;
      setInvoices(invoiceQ.data ?? []); setBanks(bankQ.data ?? []);
    } catch(error) { notify(error instanceof Error ? error.message : 'Could not load fee records.','error'); }
    finally { setLoading(false); }
  };
  useEffect(()=>{void load();},[refreshKey]);

  const filtered = useMemo(()=>invoices.filter((row)=>`${row.invoice_number} ${row.student_name} ${row.student_code}`.toLowerCase().includes(query.toLowerCase())),[invoices,query]);
  const totalOutstanding = invoices.reduce((sum,row)=>sum+Number(row.outstanding),0);
  const totalCollected = invoices.reduce((sum,row)=>sum+Number(row.amount_paid),0);

  const openCollect = (invoice: InvoiceRow) => { setSelected(invoice); setForm({ amount: String(invoice.outstanding), payment_method: 'cash', bank_account_id: '', reference_number: '', payment_date: todayNepal(), notes: '' }); };
  const submitPayment = async (event: FormEvent) => {
    event.preventDefault(); if(!selected) return;
    setBusy(true);
    try {
      const amount = Number(form.amount);
      if(!Number.isFinite(amount) || amount <= 0 || amount > Number(selected.outstanding)) throw new Error('Enter a payment amount within the outstanding balance.');
      if(form.payment_method !== 'cash' && !form.bank_account_id) throw new Error('Select a bank or wallet account for this payment method.');
      const {data,error} = await requireSupabase().rpc('record_fee_payment',{
        p_invoice_id:selected.id,p_amount:amount,p_payment_method:form.payment_method,p_bank_account_id:form.bank_account_id||null,
        p_reference_number:form.reference_number||null,p_payment_date:form.payment_date,p_notes:form.notes||null,
      });
      if(error) throw error;
      const result = Array.isArray(data) ? data[0] : data;
      setReceipt({ receipt_number:result?.receipt_number ?? 'Receipt recorded',amount,payment_method:form.payment_method,payment_date:form.payment_date,student_name:selected.student_name,student_code:selected.student_code,invoice_number:selected.invoice_number });
      setSelected(null); onChanged(); await load();
      notify('Payment posted successfully and linked to the accounting ledger.');
    } catch(error) { notify(error instanceof Error ? error.message : 'Could not record payment.','error'); }
    finally { setBusy(false); }
  };

  return <>
    <PageHeading title="Fee management" subtitle="Track student invoices, receipts, partial payments and outstanding fees." />
    <div className="inline-metrics"><div><span>Invoice value</span><strong>{money(invoices.reduce((sum,row)=>sum+Number(row.total_amount),0))}</strong></div><div><span>Collected to date</span><strong className="text-green">{money(totalCollected)}</strong></div><div><span>Outstanding balance</span><strong className="text-red">{money(totalOutstanding)}</strong></div></div>
    <Panel title="Student fee invoices" subtitle={`${filtered.length} invoices`} action={<SearchBox value={query} onChange={setQuery} placeholder="Search student or invoice" />}>
      {loading ? <LoadingState /> : filtered.length === 0 ? <EmptyState title={query?'No matching invoices':'No fee invoices yet'} message={query?'Try another search.':'Invoices appear here when a student is enrolled in a course with a fee. No sample invoices are included.'} /> : <div className="table-wrap"><table><thead><tr><th>Invoice</th><th>Student</th><th>Invoice date</th><th>Invoice total</th><th>Collected</th><th>Outstanding</th><th>Status</th><th /></tr></thead><tbody>
        {filtered.map((row)=><tr key={row.id}><td><strong>{row.invoice_number}</strong></td><td><div className="table-person"><span className="table-avatar">{row.student_name.slice(0,1)}</span><span><strong>{row.student_name}</strong><small>{row.student_code}</small></span></div></td><td>{dateLabel(row.invoice_date)}</td><td>{money(row.total_amount)}</td><td className="text-green">{money(row.amount_paid)}</td><td className={Number(row.outstanding)>0?'text-red':'text-muted'}>{money(row.outstanding)}</td><td><StatusPill value={Number(row.outstanding)===0?'paid':row.amount_paid>0?'partially_paid':'unpaid'} /></td><td>{Number(row.outstanding)>0&&<Button onClick={()=>openCollect(row)}>Collect fee</Button>}</td></tr>)}
      </tbody></table></div>}
    </Panel>

    {selected && <Modal title="Record fee payment" subtitle={`${selected.student_name} · ${selected.invoice_number}`} onClose={()=>setSelected(null)}>
      <form className="modal-form" onSubmit={submitPayment}>
        <div className="payment-context"><div><span>Invoice total</span><strong>{money(selected.total_amount)}</strong></div><div><span>Previously paid</span><strong className="text-green">{money(selected.amount_paid)}</strong></div><div><span>Outstanding</span><strong className="text-red">{money(selected.outstanding)}</strong></div></div>
        <Field label="Payment amount (NPR)"><input type="number" min="0.01" max={selected.outstanding} step="0.01" required value={form.amount} onChange={(e)=>setForm({...form,amount:e.target.value})}/></Field>
        <div className="form-grid"><Field label="Payment method"><select value={form.payment_method} onChange={(e)=>setForm({...form,payment_method:e.target.value,bank_account_id:''})}><option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="cheque">Cheque</option><option value="esewa">eSewa</option><option value="khalti">Khalti</option><option value="card">Card</option><option value="other">Other</option></select></Field><Field label="Payment date"><input type="date" required value={form.payment_date} onChange={(e)=>setForm({...form,payment_date:e.target.value})}/></Field></div>
        {form.payment_method!=='cash'&&<Field label="Deposit account"><select required value={form.bank_account_id} onChange={(e)=>setForm({...form,bank_account_id:e.target.value})}><option value="">Select bank or wallet account</option>{banks.map((bank)=><option key={bank.id} value={bank.id}>{bank.bank_name} — {bank.account_name}</option>)}</select>{banks.length===0&&<small>Add a bank account in Settings before recording non-cash collections.</small>}</Field>}
        <Field label="Reference number"><input value={form.reference_number} onChange={(e)=>setForm({...form,reference_number:e.target.value})} placeholder="Transaction ID / cheque no. (optional)"/></Field>
        <Field label="Notes"><textarea value={form.notes} onChange={(e)=>setForm({...form,notes:e.target.value})} rows={2}/></Field>
        <div className="modal-note"><ReceiptText size={16}/> A unique receipt number and balanced accounting entry will be generated automatically.</div>
        <FormActions onCancel={()=>setSelected(null)} busy={busy} submitLabel="Post payment" />
      </form>
    </Modal>}

    {receipt && <Modal title="Payment receipt" subtitle="Payment successfully posted." onClose={()=>setReceipt(null)}>
      <div className="receipt-print-area"><div className="receipt-brand"><strong>SECRET EDUCATION</strong><span>OFFICIAL PAYMENT RECEIPT</span></div><div className="receipt-number"><span>Receipt number</span><strong>{receipt.receipt_number}</strong></div><div className="receipt-line"><span>Student</span><strong>{receipt.student_name}</strong></div><div className="receipt-line"><span>Student ID</span><strong>{receipt.student_code}</strong></div><div className="receipt-line"><span>Invoice</span><strong>{receipt.invoice_number}</strong></div><div className="receipt-line"><span>Payment date</span><strong>{dateLabel(receipt.payment_date)}</strong></div><div className="receipt-line"><span>Payment method</span><strong>{receipt.payment_method.replaceAll('_',' ')}</strong></div><div className="receipt-total"><span>Amount received</span><strong>{money(receipt.amount)}</strong></div><div className="receipt-footer">Thank you. This receipt confirms the payment recorded in the Secret Education finance system.</div></div>
      <div className="form-actions"><Button variant="secondary" onClick={()=>setReceipt(null)}>Close</Button><Button onClick={()=>window.print()}><Printer size={15}/> Print receipt</Button></div>
    </Modal>}
  </>;
}
