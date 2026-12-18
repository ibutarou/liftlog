'use client';

import type { BalanceChart } from './balanceChart';

export function BarChart({ points, max }: BalanceChart) {
  return (
    <div className="bar-chart-list">
      {points.map(({ part, value, detail }) => (
        <div key={part.id} className={`bar-row${value === 0 ? ' is-zero' : ''}`}>
          <div className="bar-row-header">
            <span className="bar-part-name">
              <span className="part-dot" style={{ background: part.color }} />
              {part.label}
            </span>
            <span className="bar-part-value">{detail}</span>
          </div>
          <div className="bar-track" aria-hidden="true">
            <div className="bar-fill" style={{ width: `${(value / max) * 100}%`, background: part.color }} />
          </div>
        </div>
      ))}
    </div>
  );
}
