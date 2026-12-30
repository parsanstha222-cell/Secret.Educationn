interface BrandProps { compact?: boolean }

export function Brand({ compact = false }: BrandProps) {
  return (
    <div className={`brand-lockup ${compact ? 'brand-lockup--compact' : ''}`}>
      <img src="/logo-placeholder.svg" alt="Secret Education" className="brand-logo" />
      {!compact && <span className="brand-caption">FINANCE & MANAGEMENT</span>}
    </div>
  );
}
