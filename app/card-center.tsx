import { useState } from "react";
import { client, type Data, type Entry } from "./finance";
import type { Line } from "./cycle";
import {
  kindOf,
  refundCandidate,
  isBillDebit,
  type matchPayments,
  type cardAnalysis,
  type settlement,
} from "./reconciliation";
import "./card-center.css";
const br = (s: string) => s.split("-").reverse().join("/");
type Action = "invoice" | "refund" | "duplicate" | "bank";
type Props = {
  data: Data;
  rows: Line[];
  period: string;
  ledger: ReturnType<typeof settlement>;
  analysis: ReturnType<typeof cardAnalysis>;
  links: ReturnType<typeof matchPayments>;
  money: (n: number) => string;
  done: (next: Data) => Promise<void>;
};
export function CardCenter({
  data,
  rows,
  ledger,
  analysis,
  links,
  money,
  done,
  period,
}: Props) {
  const [tab, setTab] = useState(0),
    [saving, busy] = useState(false),
    [message, notify] = useState(""),
    [history, all] = useState(true);
  const rules = data.cardReview || {};
  const own = (l: Line) =>
    data.cards?.some((c) => c.id === l.card && c.owner === data.user);
  const card = (l: Line) => data.cards?.find((c) => c.id === l.card)?.name;
  const bank = (e: Entry) =>
    data.accounts.find((a) => a.id === e.account)?.name + " · " + br(e.date);
  const inPeriod = (date: string) => history || date.startsWith(period);
  const scoped = rows
    .filter(
      (l) =>
        own(l) &&
        inPeriod(
          ledger.applied.get(l.id) ||
            (kindOf(l) === "payment" ? l.date : l.due),
        ),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const pays = scoped.filter((l) => kindOf(l) === "payment");
  const refunds = scoped
    .filter((l) => kindOf(l) === "refund")
    .sort(
      (a, b) =>
        Number(analysis.matches.has(a.id)) - Number(analysis.matches.has(b.id)),
    );
  const repeated = ledger.duplicates.filter((group) =>
    group.some((l) => scoped.includes(l)),
  );
  const missing = data.entries
    .filter(
      (e) =>
        isBillDebit(e) &&
        !links.bank.has(e.id) &&
        inPeriod(e.date) &&
        data.accounts.some((a) => a.id === e.account && a.owner === data.user),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  async function save(l: Line, action: Action, value: string | null) {
    if (!own(l) || saving) return;
    busy(true);
    notify("");
    try {
      const key = action + ":" + l.id;
      const cardReview = { ...rules };
      if (value === null) delete cardReview[key];
      else cardReview[key] = value;
      if (data.user !== "demo") {
        const { error } = await client!.rpc("review_card_line", {
          g: data.group,
          item: l.id,
          action_name: action,
          choice: value,
        });
        if (error) throw error;
      }
      await done({ ...data, cardReview });
      notify(
        value === null
          ? "Decisão desfeita. A análise automática foi restaurada."
          : "Revisão salva. O extrato original foi preservado.",
      );
    } catch {
      notify(
        "Não foi possível salvar. Atualize a tela e confira se o vínculo ainda está disponível.",
      );
    } finally {
      busy(false);
    }
  }
  function control(
    l: Line,
    action: Action,
    label: string,
    options: [string, string][],
    current?: string,
  ) {
    const rule = rules[action + ":" + l.id];
    return (
      <div className="reviewControl">
        {options.length > 0 && (
          <form
            key={action + l.id + rule + current}
            onSubmit={(e) => {
              e.preventDefault();
              const v = new FormData(e.currentTarget).get("target");
              if (v) void save(l, action, String(v));
            }}
          >
            <label>
              {label}
              <select name="target" required defaultValue="" disabled={saving}>
                <option value="">Selecione para vincular</option>
                {options.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <button className="secondary" disabled={saving}>
              Vincular{" "}
              {action === "refund"
                ? "compra"
                : action === "bank"
                  ? "débito"
                  : "fatura"}
            </button>
          </form>
        )}
        {rule ? (
          <button
            className="link"
            disabled={saving}
            onClick={() => save(l, action, null)}
          >
            Desfazer decisão · {label}
          </button>
        ) : (
          current && (
            <button
              className="link"
              disabled={saving}
              onClick={() => save(l, action, "none")}
            >
              Desvincular · {label}
            </button>
          )
        )}
      </div>
    );
  }
  const title = (l: Line) => (
    <header>
      <div>
        <strong>{l.name}</strong>
        <small>
          {card(l)} · {br(l.date)}
        </small>
      </div>
      <b>{money(Math.abs(l.amount))}</b>
    </header>
  );
  const purchase = (p: Line) =>
    br(p.date) +
    " · " +
    p.name +
    (p.count > 1 ? " · Parcela " + p.position + "/" + p.count : "") +
    " · Venc. " +
    br(p.due);
  const sections = [
    "Pagamentos",
    "Estornos",
    "Duplicidades",
    "Débitos sem par",
  ];
  return (
    <section className="cardCenter enter">
      <header>
        <h2>Central de Conciliação</h2>
        <label>
          <input
            type="checkbox"
            checked={history}
            onChange={(e) => all(e.target.checked)}
          />{" "}
          Todo o histórico
        </label>
      </header>
      <p>
        Revise seus próprios cartões. O vínculo com o banco confirma a saída da
        conta. O vínculo com a fatura define qual saldo será abatido.
      </p>
      <div className="centerTabs">
        {sections.map((s, i) => (
          <button
            aria-pressed={tab === i}
            key={s}
            onClick={() => {
              setTab(i);
              notify("");
            }}
          >
            {s} · {[pays, refunds, repeated, missing][i].length}
          </button>
        ))}
      </div>
      {message && (
        <p className="paymentNote" role="status">
          {message}
        </p>
      )}
      {![pays, refunds, repeated, missing][tab].length && (
        <p>Nenhum item nesta seleção.</p>
      )}
      {tab === 0 &&
        pays.map((l) => {
          const entry = links.card.get(l.id),
            due = ledger.applied.get(l.id);
          const choices = ledger.bills
            .filter(
              (b) =>
                b.card === l.card &&
                b.original &&
                b.firstPurchase <= l.date &&
                b.due !== due,
            )
            .sort(
              (a, b) =>
                Math.abs(Date.parse(a.due) - Date.parse(l.date)) -
                Math.abs(Date.parse(b.due) - Date.parse(l.date)),
            );
          const candidates = links.candidates.filter(
            (c) =>
              c.line.id === l.id &&
              !links.bank.has(c.entry.id) &&
              !c.entry.locked,
          );
          return (
            <article key={l.id}>
              {title(l)}
              <p>
                {entry
                  ? "Débito conciliado · " + bank(entry)
                  : "Sem débito bancário confirmado"}
              </p>
              {control(
                l,
                "bank",
                "Débito bancário",
                candidates.map(({ entry: e }) => [
                  e.id,
                  bank(e) + " · " + e.name,
                ]),
                entry?.id,
              )}
              <p className={!due ? "paymentNote" : ""}>
                {due
                  ? "Abate a fatura de " + br(due)
                  : "Sem fatura confirmada. O pagamento ainda não foi abatido."}
              </p>
              {control(
                l,
                "invoice",
                "Fatura de destino",
                choices.map((b) => [
                  b.due,
                  br(b.due) +
                    " · Saldo " +
                    money(b.original - b.credits - b.paid) +
                    (b.original - b.credits - b.paid < l.amount
                      ? " · excede o saldo"
                      : ""),
                ]),
                due,
              )}
              {choices.map((b) => {
                const remaining = b.original - b.credits - b.paid - l.amount;
                return (
                  <small key={b.due}>
                    Se vincular a {br(b.due)} ·{" "}
                    {remaining === 0
                      ? "Quitação integral"
                      : (remaining > 0 ? "Restará " : "Excedente de ") +
                        money(Math.abs(remaining))}
                    {l.date < b.closing
                      ? " · Pagamento anterior ao fechamento"
                      : ""}
                  </small>
                );
              })}
              {!choices.length && !due && (
                <small>
                  Não há compras compatíveis. Confira se a fatura foi importada.
                </small>
              )}
            </article>
          );
        })}
      {tab === 1 &&
        refunds.map((l) => {
          const original = rows.find(
            (p) => p.id === analysis.matches.get(l.id),
          );
          const available = rows
            .filter(
              (p) =>
                refundCandidate(l, p) && analysis.net.get(p.id) === p.amount,
            )
            .sort((a, b) => b.date.localeCompare(a.date));
          return (
            <article key={l.id}>
              {title(l)}
              <p>
                {original
                  ? "Abate " + purchase(original)
                  : "Crédito na fatura de " +
                    br(l.due) +
                    " · já descontado das compras líquidas deste ciclo."}
              </p>
              {control(
                l,
                "refund",
                "Compra ou parcela",
                available.map((p) => [p.id, purchase(p)]),
                original?.id,
              )}
              {!original && !available.length && (
                <small>
                  Nenhuma compra anterior disponível com o mesmo valor neste
                  cartão.
                </small>
              )}
            </article>
          );
        })}
      {tab === 2 && (
        <p>
          Mesma descrição, data, tipo e valor no cartão. A revisão mantém todos
          os lançamentos e não envia solicitações ao banco.
        </p>
      )}
      {tab === 2 &&
        repeated.map((group) => {
          const l = group[0],
            choice = rules["duplicate:" + l.id];
          return (
            <article key={l.id}>
              {title(l)}
              <p>
                {group.length} registros · Total{" "}
                {money(Math.abs(l.amount) * group.length)}
              </p>
              {group.map((x, i) => (
                <small key={x.id}>
                  Item {i + 1} · {br(x.date)} · {money(x.amount)} ·{" "}
                  {x.count > 1
                    ? "Parcela " + x.position + "/" + x.count
                    : "À vista"}{" "}
                  · {x.id.slice(-6)}
                </small>
              ))}
              {choice ? (
                <>
                  <b>
                    {choice === "valid"
                      ? "Registros legítimos"
                      : "Conferir com o banco"}
                  </b>
                  <button
                    className="link"
                    disabled={saving}
                    onClick={() => save(l, "duplicate", null)}
                  >
                    Desfazer decisão
                  </button>
                </>
              ) : (
                <div className="centerTabs">
                  <button
                    disabled={saving}
                    onClick={() => save(l, "duplicate", "valid")}
                  >
                    São legítimos
                  </button>
                  <button
                    disabled={saving}
                    onClick={() => save(l, "duplicate", "dispute")}
                  >
                    Marcar para contestação
                  </button>
                </div>
              )}
            </article>
          );
        })}
      {tab === 3 && (
        <p>
          Pagamentos de todas as suas contas sem registro correspondente no
          cartão. Importe as faturas ausentes ou confira os vínculos em
          Pagamentos.
        </p>
      )}
      {tab === 3 &&
        missing.map((e) => (
          <article key={e.id}>
            <header>
              <strong>{e.name}</strong>
              <b>{money(-e.amount)}</b>
            </header>
            <small>{bank(e)}</small>
          </article>
        ))}
    </section>
  );
}
