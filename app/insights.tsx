import { YearTable } from "./year";
import { totals, type PeriodProps, type Metric } from "./periods";
import { isSalary } from "./reconciliation";
import { useState } from "react";
import { offset } from "./cycle";
import { ArrowUpRight, ChevronRight, ArrowDownLeft } from "lucide-react";
import { cluster } from "./classify";
type Flow = Metric & {
  internal?: boolean;
  bill?: boolean;
  salary?: boolean;
  amount: number;
  name: string;
  category: string;
  owner: string;
  type: string;
  date: string;
};
export function payment(name: string) {
  if (/\bpix\b/i.test(name)) return "Pix";
  if (/d[eé]bito/i.test(name)) return "Débito";
  if (/boleto/i.test(name)) return "Boleto";
  if (/fatura/i.test(name)) return "Pagamento de fatura";
  if (/saque/i.test(name)) return "Saque";
  if (/transfer|\bted\b/i.test(name)) return "Transferência";
  return "Outras saídas";
}
function group(rows: Flow[], key: (x: Flow) => string) {
  const totals = new Map<string, number>();
  for (const x of rows)
    if (x.amount < 0) totals.set(key(x), (totals.get(key(x)) || 0) - x.amount);
  return [...totals.entries()].sort((a, b) => b[1] - a[1]);
}
export function Insights({
  rows,
  month,
  money,
  card = false,
  mode,
  selectMonth,
  children,
}: PeriodProps & {
  rows: Flow[];
  month: string;
  money: (n: number) => string;
  card?: boolean;

  children: React.ReactNode;
}) {
  const [details, show] = useState(false);
  const year = month.slice(0, 4),
    period = mode === "month" ? month : year;
  const last = mode === "month" ? offset(month, -1) : String(Number(year) - 1);
  const now = rows.filter((x) => x.date.startsWith(period)),
    prior = rows.filter((x) => x.date.startsWith(last));
  const {
    inflow: income,
    outflow: spent,
    result,
    linked,
  } = totals(rows, period, card);
  const before = totals(rows, last, card).outflow;
  const eligible = (x: Flow) =>
    x.amount < 0 &&
    !x.bill &&
    !x.internal &&
    (card || (!x.salary && !isSalary(x.category)));
  const previous = prior
    .filter(eligible)
    .sort((a, b) => a.amount - b.amount)[0];
  const biggest = now.filter(eligible).sort((a, b) => a.amount - b.amount)[0];
  const category = (x: Flow) =>
    x.category === "Outros" ? cluster(x.name) || "Outros" : x.category;
  const rankings: [string, (x: Flow) => string][] = [
    ["Categoria", category],
    ["Tipo de despesa", (x) => x.type],
    ["Responsável", (x) => x.owner],
  ];
  if (mode === "months")
    return (
      <YearTable
        year={year}
        rows={rows}
        card={card}
        money={money}
        selectMonth={selectMonth}
        masked={money(1) === money(2)}
      />
    );
  return (
    <div className="insights">
      <div className="flowStats" key={month}>
        <div>
          <span>
            <ArrowDownLeft />
            {card ? "Pagamentos" : "Entradas"}
          </span>
          <b>{money(income)}</b>
        </div>
        <div>
          <span>
            <ArrowUpRight />
            {card ? "Compras líquidas" : "Saídas"}
          </span>
          <b>{money(spent)}</b>
        </div>
        <button
          type="button"
          aria-expanded={details}
          className="summaryLink"
          onClick={() => show(!details)}
        >
          <span>
            Resumo {mode === "year" ? "do ano" : card ? "da fatura" : "do mês"}{" "}
            <ChevronRight />
          </span>
          <b>
            {card && result < 0
              ? "Crédito de " + money(-result)
              : money(result)}
          </b>
          <small>{details ? "Voltar à lista" : "Comparar gastos"}</small>
        </button>
      </div>
      {linked > 0 && (
        <p className="paymentNote">
          {money(linked)} em pagamentos conciliados.{" "}
          {card
            ? "Já registrados na conta, sem gerar receita."
            : "Incluídos no fluxo da conta e excluídos do ranking de consumo."}
        </p>
      )}
      <div
        className="switch insightTabs"
        role="tablist"
        aria-label="Visualização do período"
      >
        <button
          type="button"
          role="tab"
          aria-selected={!details}
          className={!details ? "selected" : ""}
          onClick={() => show(false)}
        >
          {mode === "year" ? "Meses" : card ? "Itens da fatura" : "Extrato"}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={details}
          className={details ? "selected" : ""}
          onClick={() => show(true)}
        >
          Resumo
        </button>
      </div>
      <div role="tabpanel" hidden={details}>
        {mode === "year" ? (
          <YearTable
            year={year}
            rows={rows}
            card={card}
            money={money}
            selectMonth={selectMonth}
            masked={money(1) === money(2)}
          />
        ) : (
          children
        )}
      </div>
      {details && (
        <section className="report enter" role="tabpanel">
          <header>
            <h2>Resumo · {period.split("-").reverse().join("/")}</h2>
            <button className="link" onClick={() => show(false)}>
              Fechar resumo
            </button>
          </header>
          <p>
            Saídas líquidas no período anterior (
            {last.split("-").reverse().join("/")}) · {money(before)}
          </p>
          <strong>
            {spent === before
              ? "Mesmo total de saídas"
              : money(Math.abs(spent - before)) +
                (spent > before ? " a mais" : " a menos")}
          </strong>
          {biggest ? (
            <p>
              Maior gasto individual ·{" "}
              <b>
                {biggest.name} · {money(-biggest.amount)}
              </b>
              <br />
              {category(biggest)} · {biggest.type} · {biggest.owner}
            </p>
          ) : (
            <p>Sem gastos elegíveis neste período.</p>
          )}
          {previous && (
            <p>
              Maior gasto anterior · {previous.name} · {money(-previous.amount)}{" "}
              · {previous.owner}
            </p>
          )}
          {rankings.map(([title, key]) => {
            const a = group(now.filter(eligible), key),
              b = group(prior.filter(eligible), key),
              max = Math.max(a[0]?.[1] || 0, b[0]?.[1] || 0, 1);
            return (
              <section key={title}>
                <div className="rank">
                  <strong>{title}</strong>
                  <small>Atual</small>
                  <small>Anterior</small>
                </div>
                {[...new Set([...a, ...b].map((x) => x[0]))].map((label) => {
                  const value = a.find((x) => x[0] === label)?.[1] || 0,
                    old = b.find((x) => x[0] === label)?.[1] || 0;
                  return (
                    <div className="rank" key={label}>
                      <div>
                        {label}
                        <div className="track">
                          <div
                            className="bar0"
                            style={{ width: (100 * value) / max + "%" }}
                          />
                        </div>
                      </div>
                      <b>{money(value)}</b>
                      <small>{money(old)}</small>
                    </div>
                  );
                })}
              </section>
            );
          })}
          <p>
            {card
              ? "Estornos vinculados reduzem a compra original. Os demais reduzem o consumo no ciclo do crédito. Apenas pagamentos aplicados reduzem o saldo da fatura."
              : "Salário continua nos totais da conta, mas fica fora do ranking de gastos. Os estornos reduzem a despesa original e não contam como renda."}
          </p>
        </section>
      )}
    </div>
  );
}
