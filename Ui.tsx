import type { ReactNode } from 'react';
import { LoaderCircle, Plus, Search, X } from 'lucide-react';

export function Button({ children, onClick, variant = 'primary', type = 'button', disabled = false, className = '' }: {
  children: ReactNode; onClick?: () => void; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; type?: 'button' | 'submit'; disabled?: boolean; className?: string;
}) {
  return <button className={`button button--${variant} ${className}`} type={type} onClick={onClick} disabled={disabled}>{children}</button>;
}

export function PageHeading({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{subtitle}</p></div>{action && <div className="page-heading__action">{action}</div>}</div>;
}

export function Panel({ title, subtitle, action, children, className = '' }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`panel ${className}`}><div className="panel__header"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</div>{children}</section>;
}

export function EmptyState({ title, message, action }: { title: string; message: string; action?: ReactNode }) {
  return <div className="empty-state"><div className="empty-state__icon"><Search size={21} /></div><h3>{title}</h3><p>{message}</p>{action}</div>;
}

export function Modal({ title, subtitle, onClose, children, wide = false }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className={`modal ${wide ? 'modal--wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal__head"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button></div>
      {children}
    </section>
  </div>;
}

export function LoadingState({ label = 'Loading records…' }: { label?: string }) {
  return <div className="loading-state"><LoaderCircle size={18} className="spin" /> {label}</div>;
}

export function SearchBox({ value, onChange, placeholder = 'Search records' }: { value: string; onChange: (value: string) => void; placeholder?: string }) {
  return <label className="search-box"><Search size={16} /><input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} /></label>;
}

export function AddButton({ children = 'Add new', onClick }: { children?: ReactNode; onClick: () => void }) {
  return <Button onClick={onClick}><Plus size={16} /> {children}</Button>;
}

export function StatusPill({ value }: { value: string }) {
  const tone = ['active','approved','posted','paid','completed'].includes(value) ? 'success' : ['pending_approval','pending','planned','partially_paid'].includes(value) ? 'warning' : ['rejected','void','withdrawn','inactive','suspended'].includes(value) ? 'danger' : 'neutral';
  return <span className={`status-pill status-pill--${tone}`}>{value.replaceAll('_', ' ')}</span>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

export function Toast({ message, kind, onClose }: { message: string; kind: 'success' | 'error'; onClose: () => void }) {
  return <div className={`toast toast--${kind}`} role="status"><span>{message}</span><button onClick={onClose} aria-label="Dismiss notification"><X size={16} /></button></div>;
}

export function FormActions({ onCancel, busy, submitLabel = 'Save record' }: { onCancel: () => void; busy: boolean; submitLabel?: string }) {
  return <div className="form-actions"><Button variant="secondary" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={busy}>{busy && <LoaderCircle size={15} className="spin" />}{busy ? 'Saving…' : submitLabel}</Button></div>;
}
