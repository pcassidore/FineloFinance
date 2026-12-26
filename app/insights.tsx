import { isSalary } from "./reconciliation";
import { useState } from "react";
import { offset } from "./cycle";
import { ArrowUpRight, ChevronRight, ArrowDownLeft } from "lucide-react";
import { cluster } from "./classify";
type Flow = {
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
  settlement,
  children,
}: {
  rows: Flow[];
  month: string;
  money: (n: number) => string;
  card?: boolean;
  settlement?: { total: number; payments: number };
  children: React.ReactNode;
}) {
  const [details, show] = useState(false);
  const last = offset(month, -1),
    now = rows.filter((x) => x.date.startsWith(month)),
    prior = rows.filter((x) => x.date.startsWith(last));
  const out = (list: Flow[]) =>
    list.reduce((s, x) => s - Math.min(0, x.amount), 0);
  const income = now.reduce((s, x) => s + Math.max(0, x.amount), 0),
    spent = out(now),
    before = out(prior);
  const eligible = (x: Flow) =>
    x.amount < 0 && (card || (!x.salary && !isSalary(x.category)));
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
  return (
    <div className="insights">
      <div className="flowStats" key={month}>
        <div>
          <span>
            <ArrowDownLeft />
            {card ? "Pagamentos" : "Entradas"}
          </span>
          <b>{money(settlement?.payments ?? income)}</b>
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
            Resumo {card ? "da fatura" : "do mês"} <ChevronRight />
          </span>
          <b>{money(settlement?.total ?? income - spent)}</b>
          <small>{details ? "Voltar à lista" : "Comparar gastos"}</small>
        </button>
      </div>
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
          {card ? "Itens da fatura" : "Extrato"}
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
        {children}
      </div>
      {details && (
        <section className="report enter" role="tabpanel">
          <header>
            <h2>Resumo · {month.split("-").reverse().join("/")}</h2>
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
              ? "Os gastos descontam os estornos da compra original. O saldo da fatura considera os pagamentos e créditos no mês em que foram lançados."
              : "Salário continua nos totais da conta, mas fica fora do ranking de gastos. Os estornos reduzem a despesa original e não contam como renda."}
          </p>
        </section>
      )}
    </div>
  );
}
