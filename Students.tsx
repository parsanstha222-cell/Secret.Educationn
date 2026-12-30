import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Eye, Mail, Phone, UserPlus, Wallet } from 'lucide-react';
import { requireSupabase } from '../lib/supabase';
import { dateLabel, money, todayNepal } from '../lib/format';
import type { CourseRow, UserProfile } from '../lib/types';
import { AddButton, Button, EmptyState, Field, FormActions, LoadingState, Modal, PageHeading, Panel, SearchBox, StatusPill } from '../components/Ui';

interface Props { profile: UserProfile; refreshKey: number; notify: (message: string, kind?: 'success' | 'error') => void; onChanged: () => void }
interface StudentRow { id: string; student_code: string; full_name: string; phone: string | null; email: string | null; guardian_name: string | null; guardian_phone: string | null; address: string | null; admission_date: string; status: string }
interface InvoiceBalance { student_id: string; outstanding: number; total_amount: number; amount_paid: number }
const blankForm = { student_code: '', full_name: '', phone: '', email: '', guardian_name: '', guardian_phone: '', address: '', admission_date: todayNepal(), course_id: '', batch_id: '', course_fee: '0', discount: '0', due_date: '' };

export default function Students({ profile, refreshKey, notify, onChanged }: Props) {
  const canAdmit = ['super_admin','finance_manager','accountant','cashier'].includes(profile.role);
  const [rows, setRows] = useState<StudentRow[]>([]);
  const [courses, setCourses] = useState<CourseRow[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [balances, setBalances] = useState<InvoiceBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState(false);
  const [selected, setSelected] = useState<StudentRow | null>(null);
  const [form, setForm] = useState(blankForm);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const db = requireSupabase();
      const [studentQ, courseQ, batchQ, balanceQ] = await Promise.all([
        db.from('students').select('id,student_code,full_name,phone,email,guardian_name,guardian_phone,address,admission_date,status').order('created_at',{ascending:false}),
        db.from('courses').select('id,code,name,category,level,duration_months,default_fee,is_active').eq('is_active',true).order('name'),
        db.from('batches').select('id,course_id,name,status').in('status',['planned','active']).order('name'),
        db.from('invoice_balances').select('student_id,outstanding,total_amount,amount_paid'),
      ]);
      for (const result of [studentQ,courseQ,batchQ,balanceQ]) if (result.error) throw result.error;
      setRows(studentQ.data ?? []); setCourses(courseQ.data ?? []); setBatches(batchQ.data ?? []); setBalances(balanceQ.data ?? []);
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not load students.','error'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [refreshKey]);

  const filtered = useMemo(() => rows.filter((row) => `${row.student_code} ${row.full_name} ${row.phone ?? ''} ${row.email ?? ''}`.toLowerCase().includes(query.toLowerCase())), [rows,query]);
  const balanceFor = (studentId: string) => balances.filter((item) => item.student_id === studentId).reduce((sum,item) => sum + Number(item.outstanding),0);
  const paidFor = (studentId: string) => balances.filter((item) => item.student_id === studentId).reduce((sum,item) => sum + Number(item.amount_paid),0);

  const openAdd = () => {
    setForm({ ...blankForm, student_code: `SE-${new Date().getFullYear()}-${crypto.randomUUID().slice(0,6).toUpperCase()}` });
    setModal(true);
  };
  const updateForm = (key: keyof typeof blankForm, value: string) => setForm((current) => ({ ...current, [key]: value, ...(key === 'course_id' ? { batch_id: '', course_fee: String(courses.find((course) => course.id === value)?.default_fee ?? 0) } : {}) }));
  const availableBatches = batches.filter((batch) => batch.course_id === form.course_id);

  const saveStudent = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      const { error, data } = await requireSupabase().rpc('admit_student', {
        p_student_code: form.student_code.trim(), p_full_name: form.full_name.trim(), p_phone: form.phone || null,
        p_email: form.email || null, p_guardian_name: form.guardian_name || null, p_guardian_phone: form.guardian_phone || null,
        p_address: form.address || null, p_admission_date: form.admission_date || todayNepal(),
        p_course_id: form.course_id || null, p_batch_id: form.batch_id || null, p_session_id: null,
        p_course_fee: form.course_id ? Number(form.course_fee || 0) : 0,
        p_discount: form.course_id ? Number(form.discount || 0) : 0, p_due_date: form.due_date || null,
      });
      if (error) throw error;
      const response = Array.isArray(data) ? data[0] : data;
      notify(response?.invoice_id ? 'Student admitted and fee invoice created.' : 'Student record created. No course invoice was created.');
      setModal(false); setForm(blankForm); onChanged(); await load();
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not save student.','error'); }
    finally { setBusy(false); }
  };

  return <>
    <PageHeading title="Student directory" subtitle="Manage student profiles, admissions and course enrolments." action={canAdmit ? <AddButton onClick={openAdd}>Add student</AddButton> : undefined} />
    <div className="inline-metrics"><div><span>Total students</span><strong>{rows.length}</strong></div><div><span>Outstanding fees</span><strong>{money(balances.reduce((sum,row)=>sum+Number(row.outstanding),0))}</strong></div><div><span>Active courses</span><strong>{courses.length}</strong></div></div>
    <Panel title="All students" subtitle={`${filtered.length} student records`} action={<SearchBox value={query} onChange={setQuery} placeholder="Search by name, ID or phone" />}>
      {loading ? <LoadingState /> : filtered.length === 0 ? <EmptyState title={query ? 'No matching students' : 'No students yet'} message={query ? 'Try a different search term.' : 'Student records will appear here after the first admission. No sample records have been added.'} action={!query && canAdmit ? <Button onClick={openAdd}>Add the first student</Button> : undefined} /> : <div className="table-wrap"><table><thead><tr><th>Student</th><th>Contact</th><th>Admission date</th><th>Fee collected</th><th>Outstanding</th><th>Status</th><th /></tr></thead><tbody>
        {filtered.map((student) => <tr key={student.id}>
          <td><div className="table-person"><span className="table-avatar">{student.full_name.slice(0,1).toUpperCase()}</span><span><strong>{student.full_name}</strong><small>{student.student_code}</small></span></div></td>
          <td><div className="table-contact">{student.phone && <span><Phone size={12}/>{student.phone}</span>}{student.email && <span><Mail size={12}/>{student.email}</span>}</div></td>
          <td>{dateLabel(student.admission_date)}</td><td>{money(paidFor(student.id))}</td><td className={balanceFor(student.id)>0 ? 'text-red' : 'text-muted'}>{money(balanceFor(student.id))}</td><td><StatusPill value={student.status} /></td>
          <td><Button variant="ghost" onClick={() => setSelected(student)}><Eye size={15}/> View</Button></td>
        </tr>)}
      </tbody></table></div>}
    </Panel>

    {modal && <Modal title="Add student" subtitle="Create a student profile and optionally enrol them in a course." onClose={() => setModal(false)} wide>
      <form className="modal-form" onSubmit={saveStudent}>
        <div className="form-section-title">Student information</div>
        <div className="form-grid">
          <Field label="Student ID"><input required value={form.student_code} onChange={(e)=>updateForm('student_code',e.target.value)} /></Field>
          <Field label="Full name"><input required value={form.full_name} onChange={(e)=>updateForm('full_name',e.target.value)} placeholder="Student full name" /></Field>
          <Field label="Phone number"><input value={form.phone} onChange={(e)=>updateForm('phone',e.target.value)} placeholder="98XXXXXXXX" /></Field>
          <Field label="Email address"><input type="email" value={form.email} onChange={(e)=>updateForm('email',e.target.value)} placeholder="student@email.com" /></Field>
          <Field label="Guardian name"><input value={form.guardian_name} onChange={(e)=>updateForm('guardian_name',e.target.value)} /></Field>
          <Field label="Guardian phone"><input value={form.guardian_phone} onChange={(e)=>updateForm('guardian_phone',e.target.value)} /></Field>
          <Field label="Admission date"><input type="date" required value={form.admission_date} onChange={(e)=>updateForm('admission_date',e.target.value)} /></Field>
          <Field label="Address"><input value={form.address} onChange={(e)=>updateForm('address',e.target.value)} /></Field>
        </div>
        <div className="form-section-title">Course enrolment <span>Optional</span></div>
        <div className="form-grid">
          <Field label="Course"><select value={form.course_id} onChange={(e)=>updateForm('course_id',e.target.value)}><option value="">No course selected</option>{courses.map((course)=><option key={course.id} value={course.id}>{course.name} ({course.code})</option>)}</select></Field>
          <Field label="Batch"><select value={form.batch_id} onChange={(e)=>updateForm('batch_id',e.target.value)} disabled={!form.course_id}><option value="">No batch selected</option>{availableBatches.map((batch)=><option key={batch.id} value={batch.id}>{batch.name}</option>)}</select></Field>
          <Field label="Course fee (NPR)"><input type="number" min="0" step="0.01" value={form.course_fee} disabled={!form.course_id} onChange={(e)=>updateForm('course_fee',e.target.value)} /></Field>
          <Field label="Discount (NPR)"><input type="number" min="0" step="0.01" value={form.discount} disabled={!form.course_id} onChange={(e)=>updateForm('discount',e.target.value)} /></Field>
          <Field label="First payment due date"><input type="date" value={form.due_date} disabled={!form.course_id} onChange={(e)=>updateForm('due_date',e.target.value)} /></Field>
          <div className="field field--hint"><span>Invoice total</span><strong>{money(Math.max(0,Number(form.course_fee||0)-Number(form.discount||0)))}</strong><small>An invoice and accounting entry will be created when a course is selected.</small></div>
        </div>
        <div className="modal-note"><Wallet size={16}/> Student creation and optional enrolment are processed together in the database. No local-only student records are created.</div>
        <FormActions onCancel={()=>setModal(false)} busy={busy} submitLabel="Save student" />
      </form>
    </Modal>}

    {selected && <Modal title={selected.full_name} subtitle={`Student ID: ${selected.student_code}`} onClose={()=>setSelected(null)}>
      <div className="profile-summary"><div className="profile-avatar">{selected.full_name.slice(0,1).toUpperCase()}</div><div><StatusPill value={selected.status}/><p>Admitted {dateLabel(selected.admission_date)}</p></div></div>
      <div className="detail-grid"><div><span>Phone</span><strong>{selected.phone || 'Not provided'}</strong></div><div><span>Email</span><strong>{selected.email || 'Not provided'}</strong></div><div><span>Guardian</span><strong>{selected.guardian_name || 'Not provided'}</strong></div><div><span>Guardian phone</span><strong>{selected.guardian_phone || 'Not provided'}</strong></div><div><span>Fee collected</span><strong>{money(paidFor(selected.id))}</strong></div><div><span>Outstanding</span><strong className="text-red">{money(balanceFor(selected.id))}</strong></div><div className="detail-grid__wide"><span>Address</span><strong>{selected.address || 'Not provided'}</strong></div></div>
      <div className="form-actions"><Button variant="secondary" onClick={()=>setSelected(null)}>Close</Button><Button onClick={()=>{setSelected(null);notify('Open Fee Management to view invoices and collect this student’s payments.','success');}}>Go to fee management</Button></div>
    </Modal>}
  </>;
}
