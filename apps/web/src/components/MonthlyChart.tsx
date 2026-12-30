import { formatMoney, formatMoneyCompact } from "../lib/format";

export interface ChartMonth {
  month: string;
  revenue: number;
  /** Payments in the month. Forecast months are projections and carry none. */
  count?: number;
  isForecast?: boolean;
}

export const formatMonth = (value: string, year: "2-digit" | "numeric" | undefined = "2-digit") => {
  const [y, m] = value.split("-");
  return new Date(Number(y), Number(m) - 1).toLocaleDateString("en-US", { month: "short", year });
};

const shortMonth = (value: string) => formatMonth(value).split(" ")[0];

/** Round gridline values from zero to just past the tallest month: 0, 20K, 40K. */
export function axisTicks(max: number): number[] {
  if (max <= 0) return [0];
  const rough = max / 3;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map(n => n * magnitude).find(n => n >= rough)!;
  const ticks = [0];
  while (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

/**
 * Money received per month as columns. Each month is its own total, so columns
 * say it plainly; the smoothed line this replaced dipped below zero between
 * quiet months. Every column is focusable and names its month and amount.
 */
export function MonthlyChart({ months: allMonths, currency, compact = false }: {
  months: ChartMonth[];
  currency: string;
  compact?: boolean;
}) {
  // A forecast of nothing is not worth three empty columns and a legend.
  const hasForecast = allMonths.some(month => month.isForecast && month.revenue > 0);
  const months = hasForecast ? allMonths : allMonths.filter(month => !month.isForecast);
  const ticks = axisTicks(Math.max(...months.map(month => month.revenue), 0));
  const top = ticks[ticks.length - 1] || 1;
  return (
    <figure className={`month-chart${compact ? " month-chart--compact" : ""}`}>
      <div className="month-chart-plot">
        <div className="month-chart-grid" aria-hidden="true">
          {ticks.map(tick => (
            <span key={tick} style={{ bottom: `${(tick / top) * 100}%` }}><i>{formatMoneyCompact(tick, currency)}</i></span>
          ))}
        </div>
        <ol className="month-chart-columns">
          {months.map(({ month, revenue, count, isForecast }) => {
            const amount = formatMoney(revenue, currency);
            const detail = isForecast ? "Forecast" : count === undefined ? "" : `${count} ${count === 1 ? "payment" : "payments"}`;
            return (
              <li key={month} className={isForecast ? "is-forecast" : undefined} tabIndex={0}
                aria-label={`${formatMonth(month, "numeric")}: ${amount}${detail ? `, ${detail.toLowerCase()}` : ""}`}>
                <span className="month-chart-bar" style={{ height: `${(revenue / top) * 100}%` }} />
                <span className="month-chart-tip" aria-hidden="true">
                  <strong>{amount}</strong>{formatMonth(month, "numeric")}{detail && <small>{detail}</small>}
                </span>
                <span className="month-chart-label" aria-hidden="true">{shortMonth(month)}</span>
              </li>
            );
          })}
        </ol>
      </div>
      {hasForecast && (
        <figcaption className="month-chart-legend">
          <span><i className="is-received" />Received</span>
          <span><i className="is-forecast" />Forecast</span>
        </figcaption>
      )}
    </figure>
  );
}
