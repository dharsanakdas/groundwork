import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { label } from '../../lib/format';
import { CHART } from './charts';

export function TaskStatusChart({ data, progress }: { data: { status: string; count: number }[]; progress: number }) {
  const total = data.reduce((acc, d) => acc + d.count, 0);

  return (
    <div className="donut">
      <div className="chart" style={{ height: 200 }}>
        <ResponsiveContainer>
          <PieChart>
            <Pie data={data} dataKey="count" nameKey="status" innerRadius={58} outerRadius={84} paddingAngle={2} stroke="none">
              {data.map((d) => (
                <Cell key={d.status} fill={CHART.status[d.status]} />
              ))}
            </Pie>
            <Tooltip formatter={(value, name) => [String(value), label(String(name))]} />
          </PieChart>
        </ResponsiveContainer>
        <div className="donut__center">
          <strong>{progress}%</strong>
          <span>complete</span>
        </div>
      </div>
      <ul className="legend">
        {data.map((d) => (
          <li key={d.status}>
            <span className="legend__swatch" style={{ background: CHART.status[d.status] }} />
            {label(d.status)}
            <span className="legend__value">
              {d.count}
              {total > 0 && <small> · {Math.round((d.count / total) * 100)}%</small>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
