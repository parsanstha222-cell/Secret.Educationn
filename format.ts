export function money(value: number | string | null | undefined) {
  const amount = Number(value ?? 0);
  return `Rs. ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(Number.isFinite(amount) ? amount : 0)}`;
}

export function shortMoney(value: number) {
  if (Math.abs(value) >= 10_000_000) return `Rs. ${(value / 10_000_000).toFixed(1)} Cr`;
  if (Math.abs(value) >= 100_000) return `Rs. ${(value / 100_000).toFixed(1)} L`;
  if (Math.abs(value) >= 1_000) return `Rs. ${(value / 1_000).toFixed(1)} K`;
  return money(value);
}

export function dateLabel(value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(`${value.slice(0, 10)}T00:00:00+05:45`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kathmandu' }).format(date);
}

export function todayNepal() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function csvDownload(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) throw new Error('There are no records to export yet.');
  const headers = Object.keys(rows[0]);
  const escape = (value: unknown) => {
    const text = value == null ? '' : String(value);
    return `"${text.replaceAll('"', '""')}"`;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((row) => headers.map((header) => escape(row[header])).join(','))].join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error && 'message' in error) return String((error as { message: unknown }).message);
  return 'Something went wrong. Please try again.';
}
