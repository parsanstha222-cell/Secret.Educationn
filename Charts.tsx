import { shortMoney } from '../lib/format';

export interface ChartPoint { label: string; value: number; secondary?: number }

export function ColumnChart({ data, color = '#315f9f', formatter = shortMoney, secondaryColor = '#cc5960' }: {
  data: ChartPoint[]; color?: string; formatter?: (value: number) => string; secondaryColor?: string;
}) {
  if (!data.length || data.every((item) => item.value === 0 && (item.secondary ?? 0) === 0)) {
    return <div className="chart-empty">No historical activity is available for this period.</div>;
  }
  const max = Math.max(1, ...data.map((item) => Math.max(item.value, item.secondary ?? 0)));
  return <div className="column-chart">
    <div className="column-chart__plot">
      {data.map((item) => <div className="column-chart__group" key={item.label}>
        <div className="column-chart__bars">
          <div className="column-chart__bar-wrap" title={`${item.label}: ${formatter(item.value)}`}><div className="column-chart__bar" style={{ height: `${Math.max(item.value > 0 ? 3 : 0, (item.value / max) * 100)}%`, background: color }} /></div>
          {item.secondary !== undefined && <div className="column-chart__bar-wrap" title={`${item.label}: ${formatter(item.secondary)}`}><div className="column-chart__bar" style={{ height: `${Math.max(item.secondary > 0 ? 3 : 0, (item.secondary / max) * 100)}%`, background: secondaryColor }} /></div>}
        </div>
        <span className="column-chart__label">{item.label}</span>
      </div>)}
    </div>
    <div className="chart-scale"><span>{formatter(max)}</span><span>{formatter(0)}</span></div>
  </div>;
}

export function Sparkline({ data, color = '#4776ad' }: { data: number[]; color?: string }) {
  if (data.length < 2 || data.every((item) => item === 0)) return <span className="sparkline-empty" />;
  const width = 110; const height = 34; const max = Math.max(1, ...data); const min = Math.min(0, ...data);
  const points = data.map((item, index) => `${(index / (data.length - 1)) * width},${height - ((item - min) / (max - min || 1)) * (height - 4)}`).join(' ');
  return <svg className="sparkline" viewBox={`0 0 ${width} ${height}`} aria-hidden="true"><polyline points={points} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export function DonutChart({ data, total }: { data: { label: string; value: number; color: string }[]; total: number }) {
  const filtered = data.filter((item) => item.value > 0);
  if (!filtered.length) return <div className="chart-empty">No expense data has been recorded yet.</div>;
  let offset = 0;
  const gradient = filtered.map((item) => {
    const start = offset;
    offset += (item.value / total) * 100;
    return `${item.color} ${start}% ${offset}%`;
  }).join(', ');
  return <div className="donut-layout"><div className="donut-chart" style={{ background: `conic-gradient(${gradient})` }}><div className="donut-chart__inner"><strong>{shortMoney(total)}</strong><span>Total</span></div></div><div className="donut-legend">{filtered.map((item) => <div className="donut-legend__row" key={item.label}><span style={{ background: item.color }} /><span>{item.label}</span><strong>{shortMoney(item.value)}</strong></div>)}</div></div>;
}
