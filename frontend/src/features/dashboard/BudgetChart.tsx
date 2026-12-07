import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { money, moneyShort } from '../../lib/format';
import type { DashboardData } from './api';
import { CHART } from './charts';

/** Budget vs spend per project; bars turn red when a project has gone over. */
export function BudgetChart({ projects }: { projects: DashboardData['projects'] }) {
  const rows = projects.map((p) => ({ name: p.code, fullName: p.name, budget: p.budget, spent: p.spent, over: p.overBudget }));

  return (
    <div className="chart" style={{ height: 260 }}>
      <ResponsiveContainer>
        <BarChart data={rows} barGap={2} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          <XAxis dataKey="name" tick={{ fill: CHART.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={moneyShort} tick={{ fill: CHART.axis, fontSize: 12 }} axisLine={false} tickLine={false} width={64} />
          <Tooltip
            formatter={(value, key): [string, string] => [money(Number(value)), key === 'budget' ? 'Budget' : 'Spent']}
            labelFormatter={(_label, payload) => payload?.[0]?.payload?.fullName ?? ''}
          />
          <Bar dataKey="budget" fill={CHART.budget} radius={[3, 3, 0, 0]} />
          <Bar dataKey="spent" radius={[3, 3, 0, 0]}>
            {rows.map((r) => (
              <Cell key={r.name} fill={r.over ? CHART.over : CHART.spent} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
