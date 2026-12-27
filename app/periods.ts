export type Mode = "month" | "months" | "year";
export type PeriodProps = { mode: Mode; selectMonth: (month: string) => void };
export type Metric = {
  date: string;
  amount: number;
  adjustment?: number;
  payment?: number;
  balanceEffect?: number;
  linked?: number;
};
export function totals(rows: Metric[], period: string, card = false) {
  const sum = { inflow: 0, outflow: 0, result: 0, linked: 0 };
  for (const r of rows) {
    if (!r.date.startsWith(period)) continue;
    sum.inflow += card ? r.payment || 0 : Math.max(r.amount, 0);
    sum.outflow -= Math.min(0, r.amount) + (card ? r.adjustment || 0 : 0);
    sum.result += card ? -(r.balanceEffect ?? r.amount) : r.amount;
    sum.linked += r.linked || 0;
  }
  return sum;
}
export function monthsOf(year: string, rows: Metric[], card = false) {
  return Array.from({ length: 12 }, (_, i) => {
    const month = year + "-" + String(i + 1).padStart(2, "0");
    return { month, ...totals(rows, month, card) };
  });
}
