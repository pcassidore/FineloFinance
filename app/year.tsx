import { monthsOf, totals, type Metric, type Mode } from "./periods";
import { CalendarDays, ChartNoAxesColumn, CalendarRange } from "lucide-react";
import "./year.css";
export function PeriodSwitch({
  mode,
  change,
}: {
  mode: Mode;
  change: (v: Mode) => void;
}) {
  return (
    <div className="periodSwitch" role="group" aria-label="Período de análise">
      {(["month", "months", "year"] as const).map((v, i) => {
        const Icon = [CalendarDays, ChartNoAxesColumn, CalendarRange][i];
        return (
          <button key={v} aria-pressed={mode === v} onClick={() => change(v)}>
            <Icon size={16} />
            {["Mês", "Mês a mês", "Ano inteiro"][i]}
          </button>
        );
      })}
    </div>
  );
}
export function YearTable({
  year,
  rows,
  money,
  card = false,
  selectMonth,
  masked,
}: {
  year: string;
  rows: Metric[];
  money: (v: number) => string;
  card?: boolean;
  selectMonth: (m: string) => void;
  masked: boolean;
}) {
  const months = monthsOf(year, rows, card);
  const all = totals(rows, year, card);
  const high = Math.max(1, ...months.flatMap((x) => [x.inflow, x.outflow]));
  const values = (r: typeof all) => (
    <>
      <span>{money(r.inflow)}</span>
      <span>{money(r.outflow)}</span>
      <b>{money(r.result)}</b>
    </>
  );
  return (
    <section className="yearTable enter">
      <header>
        <h2>Mês a mês · {year}</h2>
        <small>Selecione um mês para ver os detalhes</small>
      </header>
      <div className="yearRow yearHead">
        <span>Mês</span>
        <span>{card ? "Pagamentos" : "Entradas"}</span>
        <span>{card ? "Compras líquidas" : "Saídas"}</span>
        <span>{card ? "Fatura" : "Resultado"}</span>
      </div>
      {months.map((m, i) => (
        <button
          type="button"
          className="yearRow"
          key={m.month}
          onClick={() => selectMonth(m.month)}
        >
          <strong>
            {
              [
                "Jan",
                "Fev",
                "Mar",
                "Abr",
                "Mai",
                "Jun",
                "Jul",
                "Ago",
                "Set",
                "Out",
                "Nov",
                "Dez",
              ][i]
            }
          </strong>
          {values(m)}
          {!masked && (
            <span className="yearBars" aria-hidden="true">
              <i style={{ width: (m.inflow * 100) / high + "%" }} />
              <i style={{ width: (m.outflow * 100) / high + "%" }} />
            </span>
          )}
        </button>
      ))}
      <div className="yearRow yearTotal">
        <strong>Ano</strong>
        {values(all)}
      </div>
      <p>
        {card
          ? "Por mês de vencimento. As compras líquidas descontam estornos na compra original. A fatura considera os créditos e pagamentos lançados em cada ciclo."
          : "Os valores incluem apenas lançamentos realizados. O resultado é a diferença entre entradas e saídas, sem somar saldos acumulados."}
      </p>
    </section>
  );
}
