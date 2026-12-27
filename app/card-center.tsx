import { verifiedReview, reviewState } from "./review-save";
import { useRef, useState } from "react";
import { client, type Data, type Entry } from "./finance";
import type { Line } from "./cycle";
import {
  kindOf,
  paymentTiming,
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
  updateReview: (next: Data) => void;
};
export function CardCenter({
  data,
  rows,
  ledger,
  analysis,
  links,
  money,
  updateReview,
  period,
}: Props) {
  const [tab, setTab] = useState(0),
    [saving, busy] = useState(""),
    [failure, setFailure] = useState(""),
    [draft, setDraft] = useState<Record<string, string>>({}),
    lock = useRef(false),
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
    if (!own(l) || saving || lock.current) return;
    const key = action + ":" + l.id;
    lock.current = true;
    busy(key);
    notify("");
    setFailure("");
    try {
      const event = {
        key,
        value,
        previous: rules[key] ?? null,
        at: new Date().toISOString(),
        receipt: crypto.randomUUID(),
      };
      let state = {
        cardReview: { ...rules },
        cardHistory: [...(data.cardHistory || []), event],
      };
      if (value === null) delete state.cardReview[key];
      else state.cardReview[key] = value;
      if (data.user !== "demo") {
        state = await verifiedReview(
          event,
          async () => {
            const { error } = await client!
              .rpc("confirm_card_review", {
                g: data.group,
                item: l.id,
                action_name: action,
                choice: value,
                expected: event.previous,
                receipt: event.receipt,
              })
              .abortSignal(AbortSignal.timeout(15000));
            if (error) throw error;
          },
          async () => {
            const { data: row, error } = await client!
              .from("user_preferences")
              .select("preferences")
              .eq("user_id", data.user)
              .abortSignal(AbortSignal.timeout(12000))
              .single();
            if (error || !row) throw error || Error("unverified");
            return reviewState(row.preferences, data.group);
          },
        );
      }
      updateReview({ ...data, ...state });
      setDraft((old) => {
        const next = { ...old };
        delete next[key];
        return next;
      });
      notify(
        (value === null ? "Decisão desfeita. " : "Decisão confirmada. ") +
          (data.user === "demo"
            ? "Salva apenas nesta demonstração."
            : "Gravação verificada no Supabase."),
      );
    } catch (error) {
      setFailure(key);
      const reason = String((error as { message?: string })?.message || "");
      notify(
        /desatualizada/.test(reason)
          ? "A decisão mudou em outra sessão. Atualize a página antes de confirmar novamente."
          : /incompatível|já utilizado|indisponível/.test(reason)
            ? "Este vínculo está indisponível. Confira o item e atualize a página."
            : "Não foi possível verificar a gravação. Confira a conexão e tente novamente ou atualize a página para consultar a decisão.",
      );
    } finally {
      busy("");
      lock.current = false;
    }
  }
  function status(key: string, auto = false) {
    const state =
      saving === key
        ? "Salvando…"
        : failure === key
          ? "Não verificado"
          : draft[key]
            ? "Seleção pendente"
            : rules[key]
              ? "Confirmado"
              : auto
                ? "Automático"
                : "Pendente";
    return (
      <span className="reviewStatus" data-state={state} aria-live="polite">
        {state}
      </span>
    );
  }
  function control(
    l: Line,
    action: Action,
    label: string,
    options: [string, string][],
    current?: string,
  ) {
    const key = action + ":" + l.id;
    const rule = rules[key];
    const selected = options.some(([id]) => id === draft[key])
      ? draft[key]
      : options.length === 1 && !current && !rule
        ? options[0][0]
        : "";
    const target =
      action === "refund" ? "compra" : action === "bank" ? "débito" : "fatura";
    return (
      <div className="reviewControl">
        {status(key, !!current)}
        {options.length > 0 && (
          <div className="reviewPick">
            <label>
              {label}
              <select
                value={selected}
                disabled={!!saving}
                onChange={(e) => {
                  setDraft({ ...draft, [key]: e.target.value });
                  setFailure("");
                  notify("");
                }}
              >
                <option value="">Selecione para vincular</option>
                {options.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="primary"
              disabled={!!saving || !selected}
              onClick={() => void save(l, action, selected)}
            >
              Confirmar {target}
            </button>
          </div>
        )}
        {selected && (
          <small>
            {options.find(([id]) => id === selected)?.[1]} · Clique em Confirmar{" "}
            {target} para salvar.
          </small>
        )}
        {rule ? (
          <button
            className="link"
            disabled={!!saving}
            onClick={() => save(l, action, null)}
          >
            Desfazer decisão · {label}
          </button>
        ) : (
          current && (
            <button
              className="link"
              disabled={!!saving}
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
  const allEvents = data.cardHistory || [];
  const events = [...allEvents]
    .reverse()
    .concat(
      Object.entries(rules)
        .filter(([key]) => !allEvents.some((e) => e.key === key))
        .map(([key, value]) => ({
          key,
          value,
          at: "",
          previous: null,
          receipt: key,
        })),
    )
    .filter((e) => scoped.some((l) => e.key.split(":")[1] === l.id));
  function describe(key: string, value: string | null) {
    if (value === null) return "Análise automática";
    if (value === "none") return "Vínculo removido";
    if (value === "valid") return "Registros legítimos";
    if (value === "dispute") return "Conferir com o banco";
    if (key.startsWith("invoice:")) return "Fatura de " + br(value);
    const target = rows.find((l) => l.id === value);
    if (target) return purchase(target);
    const debit = data.entries.find((l) => l.id === value);
    return debit ? bank(debit) : "Registro indisponível";
  }
  const sections = [
    "Pagamentos",
    "Estornos",
    "Duplicidades",
    "Débitos sem par",
    "Histórico",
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
        conta. Selecione o destino e clique em Confirmar. O vínculo automático
        com o banco não confirma a fatura.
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
            {s} · {[pays, refunds, repeated, missing, events][i].length}
          </button>
        ))}
      </div>
      {message && (
        <p className="paymentNote" role={failure ? "alert" : "status"}>
          {message}
        </p>
      )}
      {![pays, refunds, repeated, missing, events][tab].length && (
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
              {ledger.bills
                .filter(
                  (b) =>
                    b.card === l.card && (b.due === due || choices.includes(b)),
                )
                .map((b) => {
                  const info = paymentTiming(l, b, rows, ledger.applied);
                  if (!info || (!info.early && (!info.near || info.gap === 0)))
                    return null;
                  return (
                    <div className="advance" key={b.due}>
                      <strong>
                        {info.early
                          ? b.due === due
                            ? "Pagamento antecipado"
                            : info.near
                              ? "Provável pagamento antecipado"
                              : "Pagamento antes do fechamento"
                          : "Diferença de centavos"}{" "}
                        · {br(b.due)}
                      </strong>
                      <small>
                        Saldo até {br(l.date)} · {money(info.atDate)}
                        {info.gap === 0
                          ? " · Valor exato"
                          : " · " +
                            money(Math.abs(info.gap)) +
                            (info.gap > 0 ? " a mais" : " a menos")}
                      </small>
                      <small>
                        Lançamentos líquidos posteriores · {money(info.later)} ·{" "}
                        {b.due === due
                          ? "Saldo após o vínculo"
                          : "Se confirmar"}{" "}
                        ·{" "}
                        {info.remaining < 0
                          ? "Crédito de " + money(-info.remaining)
                          : money(info.remaining)}
                      </small>
                    </div>
                  );
                })}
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
              {status("duplicate:" + l.id)}
              {choice ? (
                <>
                  <b>
                    {choice === "valid"
                      ? "Registros legítimos"
                      : "Conferir com o banco"}
                  </b>
                  <button
                    className="link"
                    disabled={!!saving}
                    onClick={() => save(l, "duplicate", null)}
                  >
                    Desfazer decisão
                  </button>
                </>
              ) : (
                <div className="centerTabs">
                  <button
                    disabled={!!saving}
                    onClick={() => save(l, "duplicate", "valid")}
                  >
                    São legítimos
                  </button>
                  <button
                    disabled={!!saving}
                    onClick={() => save(l, "duplicate", "dispute")}
                  >
                    Marcar para contestação
                  </button>
                </div>
              )}
            </article>
          );
        })}
      {tab === 4 &&
        events.map((e) => {
          const [action, id] = e.key.split(":");
          const l = scoped.find((x) => x.id === id)!;
          return (
            <article key={e.receipt}>
              {title(l)}
              <small>
                {e.at
                  ? new Date(e.at).toLocaleString("pt-BR")
                  : "Decisão anterior · data não registrada"}
              </small>
              <strong>
                {
                  {
                    invoice: "Fatura",
                    refund: "Estorno",
                    bank: "Débito",
                    duplicate: "Duplicidade",
                  }[action]
                }{" "}
                · {describe(e.key, e.value)}
              </strong>
              {e.at && <small>Antes · {describe(e.key, e.previous)}</small>}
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
