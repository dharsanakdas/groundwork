import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { label, money, moneyShort } from '../../lib/format';
import { CHART, monthLabel } from './charts';

export function SpendTrendChart({ data }: { data: { month: string; amount: number }[] }) {
  return (
    <div className="chart" style={{ height: 220 }}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="spendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={CHART.spent} stopOpacity={0.25} />
              <stop offset="100%" stopColor={CHART.spent} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          <XAxis dataKey="month" tickFormatter={monthLabel} tick={{ fill: CHART.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={moneyShort} tick={{ fill: CHART.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={64} />
          <Tooltip formatter={(v) => [money(Number(v)), 'Spent']} labelFormatter={(m) => monthLabel(String(m))} />
          <Area type="monotone" dataKey="amount" stroke={CHART.spent} strokeWidth={2} fill="url(#spendFill)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryBreakdown({ data }: { data: { category: string; amount: number }[] }) {
  const total = data.reduce((acc, d) => acc + d.amount, 0) || 1;
  return (
    <div className="breakdown">
      <div className="breakdown__bar">
        {data.map((d, i) => (
          <span
            key={d.category}
            style={{ width: `${(d.amount / total) * 100}%`, background: CHART.categories[i % CHART.categories.length] }}
            title={`${label(d.category)}: ${money(d.amount)}`}
          />
        ))}
      </div>
      <ul className="legend legend--inline">
        {data.map((d, i) => (
          <li key={d.category}>
            <span className="legend__swatch" style={{ background: CHART.categories[i % CHART.categories.length] }} />
            {label(d.category)} <span className="legend__value">{moneyShort(d.amount)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
