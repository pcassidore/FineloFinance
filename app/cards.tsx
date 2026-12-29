import { InvoiceCheck } from "./invoice-check";
import { readInvoice } from "./comparison";
import { LimitCenter } from "./limit-center";
import { Planning } from "./planning";
import { CardCenter } from "./card-center";
import type { PeriodProps } from "./periods";
import {
  kindOf,
  labels,
  classifyCard,
  cardAnalysis,
  settlement,
  matchPayments,
  resembles,
  importKeys,
  type CardKind,
} from "./reconciliation";
import { useState, useEffect, useRef, type FormEvent } from "react";
import { CreditCard, X, Plus } from "lucide-react";
import { client, dateKey, type Data } from "./finance";
import {
  cycle,
  invoice,
  installment,
  schedule,
  pastCutoff,
  allocation,
  limitSource,
  type Card,
  type Line,
} from "./cycle";
import { parseMoney, type Batch } from "./statement";
import { ImportPicker, type Route } from "./import-picker";
import { Insights } from "./insights";
import { suggestion, icons } from "./review";
import { detectBank } from "./classify";
type Props = PeriodProps & {
  data: Data;
  money: (v: number) => string;
  month: string;
  modal: string;
  open: (s: string) => void;
  onNuPay: (card: Card) => void;
  updateReview: (next: Data) => void;
  pending?: Batch;
  route: Route;
  done: (next: Data, period?: string, again?: boolean) => Promise<void>;
};
type Purchase = {
  name: string;
  date: string;
  amount: number;
  category: string;
  credit?: boolean;
  kind?: CardKind;
  source?: string;
  position?: number;
  count?: number;
  parts: { amount: number; position: number; due: string }[];
};
const br = (d: string) => d.split("-").reverse().join("/");
const id = () => crypto.randomUUID();
export function Cards(props: Props) {
  const { data, month, modal, open, pending, money } = props;
  const keyFor = (id: string) =>
    "finelo:nupay:" + data.user + ":" + data.group + ":" + id;
  const [savingShop, setSavingShop] = useState("");
  const [shopError, setShopError] = useState("");
  const cards = (data.cards || []).map((c): Card => {
    if (c.nuPayMerchants || c.owner !== data.user) return c;
    try {
      const legacy = JSON.parse(localStorage.getItem(keyFor(c.id)) || "{}");
      const choices: NonNullable<Card["nuPayMerchants"]> = {};
      for (const k of ["ifood", "uber"])
        if (["additional", "principal"].includes(legacy?.[k]))
          choices[k] = legacy[k];
      return { ...c, nuPayMerchants: choices };
    } catch {
      return c;
    }
  });
  async function changeSource(c: Card, merchant?: string, useExtra?: boolean) {
    if (savingShop || c.owner !== data.user) return;
    const next: NonNullable<Card["nuPayMerchants"]> = {
      ifood: "additional",
      uber: "principal",
      ...c.nuPayMerchants,
    };
    if (merchant) next[merchant] = useExtra ? "additional" : "principal";
    setSavingShop(c.id);
    setShopError("");
    try {
      if (data.user === "demo") {
        localStorage.setItem(keyFor(c.id), JSON.stringify(next));
        props.onNuPay({ ...c, nuPayMerchants: next });
        return;
      }
      const stored = data.cards?.find((x) => x.id === c.id)?.nuPayMerchants;
      const patch = merchant && stored ? { [merchant]: next[merchant] } : next;
      const result = await client!.rpc("save_nupay_preferences", {
        g: data.group,
        card: c.id,
        choices: patch,
      });
      if (result.error) throw result.error;
      const read = await client!
        .from("user_preferences")
        .select("preferences")
        .eq("user_id", data.user)
        .single();
      const actual = read.data?.preferences?.["nuPayMerchants:" + c.id];
      if (
        read.error ||
        !actual ||
        Object.keys(patch).some((k) => actual[k] !== patch[k])
      )
        throw Error();
      props.onNuPay({ ...c, nuPayMerchants: actual });
    } catch {
      setShopError(c.id);
    } finally {
      setSavingShop("");
    }
  }
  const [selected, pick] = useState(""),
    [owner, person] = useState("");
  const my = cards.filter((c) => c.owner === data.user);
  const byId = (k: string) => cards.find((c) => c.id === k);
  const card = byId(selected);
  const title = (k: string) =>
    k === data.user ? data.name : data.people?.[k] || "Outro integrante";
  const visible = cards.filter(
    (c) => (!owner || owner === c.owner) && (!card || c.id === card.id),
  );
  const rows = (data.lines || []).filter((l) =>
    visible.some((c) => c.id === l.card),
  );
  const links = matchPayments(data);
  const [center, showCenter] = useState<boolean | "plan" | "limits">(false);
  const [pdf, setPdf] = useState<{ card: string; amount: number }>();
  const ledger = settlement(
    rows,
    data.cardReview,
    (l) => cycle(byId(l.card)!, l.due.slice(0, 7)).closing,
  );
  const analysis = cardAnalysis(rows, data.cardReview);
  const period = props.mode === "month" ? month : month.slice(0, 4);
  const pendingPay = ledger.rows.filter(
    (l) =>
      kindOf(l) === "payment" &&
      !ledger.applied.has(l.id) &&
      l.date.startsWith(period),
  );
  const pendingAmount = pendingPay.reduce((n, l) => n + l.amount, 0);
  const billed = ledger.rows
    .filter((l) => l.due.startsWith(month))
    .sort((a, b) => b.date.localeCompare(a.date));
  const create =
    modal === "Novo cartão" ||
    (modal === "Importar fatura" && pending && !my.length);
  return (
    <>
      <section className="panel ledger credit">
        <header>
          <h2>Faturas por vencimento</h2>
          <div className="cardActions">
            <button className="secondary" onClick={() => open("Novo cartão")}>
              <Plus />
              Cartão
            </button>
            <button
              className="secondary"
              onClick={() => open("Importar fatura")}
            >
              Importar fatura
            </button>
            {my.length > 0 && (
              <button className="primary" onClick={() => open("Nova compra")}>
                Nova compra
              </button>
            )}
          </div>
        </header>
        {!cards.length ? (
          <p>
            Cadastre o cartão e informe o vencimento. As compras ficam na
            fatura, separadas do saldo de débito e Pix.
          </p>
        ) : (
          <>
            <div className="duo">
              <label>
                Cartão
                <select
                  value={selected}
                  onChange={(ev) => pick(ev.target.value)}
                >
                  <option value="">Todos os cartões</option>
                  {cards
                    .filter((c) => !owner || c.owner === owner)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {title(c.owner)}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Responsável
                <select
                  value={owner}
                  onChange={(ev) => {
                    person(ev.target.value);
                    pick("");
                  }}
                >
                  <option value="">Todos os integrantes</option>
                  {[...new Set(cards.map((c) => c.owner))].map((k) => (
                    <option key={k} value={k}>
                      {title(k)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="centerTabs">
              <button aria-pressed={!center} onClick={() => showCenter(false)}>
                Faturas
              </button>
              <button
                aria-pressed={center === "plan"}
                onClick={() => showCenter("plan")}
              >
                Limites e projeções
              </button>
              <button
                aria-pressed={center === "limits"}
                onClick={() => showCenter("limits")}
              >
                Conciliação de limites
              </button>
              <button
                aria-pressed={center === true}
                onClick={() => showCenter(true)}
              >
                Central de Conciliação
              </button>
            </div>
            {center === "limits" ? (
              visible.map((card) => (
                <LimitCenter
                  key={card.id + ":" + pdf?.amount}
                  {...{ card, data, ledger, analysis, money, done: props.done }}
                  pdf={pdf?.card === card.id ? pdf.amount : undefined}
                />
              ))
            ) : center === "plan" ? (
              <Planning
                changeSource={changeSource}
                savingShop={savingShop}
                shopError={shopError}
                {...{
                  data,
                  visible,
                  ledger,
                  links,
                  money,
                  title,
                  analysis,
                  done: props.done,
                }}
                review={() => showCenter(true)}
                visit={(m) => {
                  props.selectMonth(m);
                  showCenter(false);
                }}
              />
            ) : center ? (
              <CardCenter
                {...{
                  data,
                  rows,
                  period,
                  ledger,
                  analysis,
                  links,
                  money,
                  updateReview: props.updateReview,
                }}
              />
            ) : (
              <>
                {pendingAmount > 0 && (
                  <p className="paymentNote">
                    {money(pendingAmount)} em pagamentos sem fatura confirmada.{" "}
                    <button className="link" onClick={() => showCenter(true)}>
                      Revisar pagamentos
                    </button>
                  </p>
                )}
                {props.mode === "month" && (
                  <div className="accountsGrid">
                    {visible.map((c) => {
                      const bill = cycle(c, month);
                      const summary = ledger.bills.find(
                        (b) => b.card === c.id && b.due.startsWith(month),
                      );
                      const original = summary?.original || 0,
                        credits = summary?.credits || 0,
                        paid = summary?.paid || 0,
                        remaining = original - credits - paid;
                      return (
                        <article key={c.id}>
                          <header>
                            <CreditCard />
                            <strong>
                              {c.name} · {title(c.owner)}
                            </strong>
                          </header>
                          <div className="cardFigures">
                            <span>
                              Compras originais <b>{money(original)}</b>
                            </span>
                            <span>
                              Estornos e créditos <b>{money(-credits || 0)}</b>
                            </span>
                            <span>
                              Total líquido da fatura{" "}
                              <b>{money(original - credits)}</b>
                            </span>
                            <span>
                              Pagamentos aplicados <b>{money(paid)}</b>
                            </span>
                          </div>
                          <small>
                            {remaining < 0
                              ? "Crédito do ciclo"
                              : pendingPay.some((p) => p.card === c.id)
                                ? "Saldo antes de revisar pagamentos"
                                : "Saldo pendente"}
                          </small>
                          <h2>
                            {summary
                              ? money(Math.abs(remaining))
                              : "Sem itens de fatura"}
                          </h2>
                          <small>
                            Fechamento {br(bill.closing)} · Vencimento{" "}
                            {br(bill.due)}
                          </small>
                          <small>
                            Compras no fechamento ·{" "}
                            {c.nextOnClosing
                              ? "próxima fatura"
                              : "fatura atual"}
                          </small>
                          <button
                            className="link"
                            onClick={() => showCenter("plan")}
                          >
                            Ver limite e projeções
                          </button>
                          {c.limit > 0 && (
                            <small>Limite cadastrado · {money(c.limit)}</small>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
                <Insights
                  card
                  key={props.mode}
                  mode={props.mode}
                  selectMonth={props.selectMonth}
                  rows={ledger.rows.map((l) => ({
                    ...l,
                    amount: analysis.net.get(l.id) ?? l.amount,
                    date: l.due,
                    payment: kindOf(l) === "payment" ? l.amount : 0,
                    balanceEffect:
                      kindOf(l) === "payment" && !ledger.applied.has(l.id)
                        ? 0
                        : l.amount,
                    linked: links.card.has(l.id) ? l.amount : 0,
                    owner: title(byId(l.card)!.owner),
                    type: l.count > 1 ? "Crédito parcelado" : "Crédito à vista",
                  }))}
                  month={month}
                  money={money}
                >
                  {!billed.length && <p>Sem compras nesta fatura.</p>}
                  {billed.map((l) => {
                    const link = links.card.get(l.id);
                    const kind = kindOf(l);
                    const original = rows.find(
                      (x) => x.id === analysis.matches.get(l.id),
                    );
                    const source = limitSource(byId(l.card)!, l.name);
                    const share =
                      l.amount < 0 ? allocation(byId(l.card)!, l) : undefined;
                    const Icon = icons[l.category] || CreditCard;
                    return (
                      <article className="movement enter" key={l.id}>
                        <i className="tone0">
                          <Icon />
                        </i>
                        <div>
                          <strong>{l.name}</strong>
                          {share?.manual && (
                            <small>
                              Principal {money(-l.amount - share.extra)} ·
                              adicional {money(share.extra)}
                            </small>
                          )}
                          {kind === "purchase" &&
                            !share?.manual &&
                            source !== "principal" && (
                              <small>
                                {source === "pix"
                                  ? "Pix no Crédito · limite adicional"
                                  : source === "nupay"
                                    ? "NuPay · limite adicional"
                                    : "NuPay · limite principal"}
                              </small>
                            )}
                          {kind === "payment" && (
                            <small>
                              {link
                                ? "Conciliado com " +
                                  data.accounts.find(
                                    (a) => a.id === link.account,
                                  )?.name +
                                  " · " +
                                  br(link.date)
                                : "Sem correspondência única na conta"}
                            </small>
                          )}
                          <small>
                            {br(l.date)} · {byId(l.card)?.name}{" "}
                            {kind === "purchase" && " · " + l.category}
                          </small>
                          <small>
                            {kind !== "purchase"
                              ? labels[kind]
                              : l.count > 1
                                ? "Parcela " + l.position + "/" + l.count
                                : "À vista"}{" "}
                            {kind === "payment" && !ledger.applied.has(l.id)
                              ? "· Aguardando vínculo"
                              : "· Vence em " + br(l.due)}
                          </small>
                          {analysis.repeated.has(l.id) && (
                            <small className="duplicateWarning">
                              <strong>
                                Possível pagamento duplicado · confira com o
                                banco
                              </strong>
                            </small>
                          )}
                          {kind === "refund" && (
                            <small>
                              {original
                                ? "Estorno · sem entrada · anula " +
                                  original.name +
                                  " · fatura de " +
                                  br(original.due)
                                : "Estorno na fatura · vincule a compra na Central para retirá-la dos gastos"}
                            </small>
                          )}
                          {kind === "purchase" &&
                            analysis.net.get(l.id) === 0 && (
                              <small>Compra estornada · fora dos gastos</small>
                            )}
                        </div>
                        <b className={kind === "payment" ? "positive" : ""}>
                          {kind === "refund" ||
                          (kind === "purchase" &&
                            analysis.net.get(l.id) === 0) ? (
                            <s>{money(Math.abs(l.amount))}</s>
                          ) : (
                            money(l.amount)
                          )}
                        </b>
                      </article>
                    );
                  })}
                </Insights>
              </>
            )}
          </>
        )}
      </section>
      {modal && (
        <CardForm
          key={modal + (pending?.digest || "") + (create ? "new" : "")}
          {...props}
          create={!!create}
          selected={selected}
          pick={(v, amount) => {
            setPdf(amount === undefined ? undefined : { card: v, amount });
            showCenter(amount === undefined ? false : "limits");
            pick(v);
            person("");
          }}
        />
      )}
    </>
  );
}
function CardForm({
  data,
  month,
  money,
  open,
  modal,
  pending,
  route,
  done,
  create,
  selected,
  pick,
}: Props & {
  create: boolean;
  selected: string;
  pick: (v: string, amount?: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const close = () => open("");
  const batch = pending?.kind === "card" ? pending : undefined;
  const cards = (data.cards || []).filter((c) => c.owner === data.user);
  const bank = batch ? detectBank(batch.filename, batch.header) : "";
  const matches = cards.filter(
    (c) => bank && c.name.toLowerCase().includes(bank.toLowerCase()),
  );
  const [chosen, choose] = useState(
    matches.length === 1
      ? matches[0].id
      : cards.find((c) => c.id === selected)?.id || cards[0]?.id || "",
  );
  const card = cards.find((c) => c.id === chosen);
  const [cardName, rename] = useState(bank),
    [boundary, setBoundary] = useState<boolean>();
  const nextOnClosing = boundary ?? /\bnubank\b/i.test(cardName);
  const [manual, toggle] = useState(false),
    [due, day] = useState(""),
    [closing, cut] = useState("");
  const [date, when] = useState(dateKey()),
    [count, parts] = useState(1),
    [amount, price] = useState("");
  const [error, warn] = useState(""),
    [busy, save] = useState(false);
  const [skip, exclude] = useState<number[]>([]);
  const [categories, assign] = useState<Record<number, string>>({});
  const [kinds, setKinds] = useState<Record<number, CardKind>>({});
  const [fixed, override] = useState("");
  const [confirmed, confirm] = useState(false);
  const [documentPDF, setDocumentPDF] =
    useState<ReturnType<typeof readInvoice>>();
  const existing = (data.lines || []).filter((l) => l.card === chosen);
  const sources = importKeys(batch?.rows || [], existing);
  const preview =
    batch && card
      ? batch.rows.map((r, i) => {
          const kind = kinds[i] ?? classifyCard(r.name, r.amount);
          const { position, count } =
            kind === "purchase"
              ? installment(r.name)
              : { position: 1, count: 1 };
          const bill =
            fixed && kind !== "payment"
              ? cycle(card, fixed)
              : invoice(card, r.date, position, kind === "purchase");
          const value = (kind === "purchase" ? -1 : 1) * Math.abs(r.amount);
          const category =
            kind === "purchase"
              ? (categories[i] ?? suggestion(data, r.name))
              : "";
          const source = sources[i];
          const duplicate = existing.some((l) => l.source === source);
          const item = { name: r.name, date: r.date, amount: value };
          const possible =
            existing.some(
              (l) =>
                kindOf(l) === kind && l.due === bill.due && resembles(l, item),
            ) ||
            batch.rows.some(
              (other, j) =>
                j !== i &&
                (kinds[j] ?? classifyCard(other.name, other.amount)) === kind &&
                resembles(other, r),
            );
          const repeated = kind === "payment" && possible;
          const blocked =
            duplicate ||
            pastCutoff(card, r.date, bill.closing, kind === "purchase");
          const reason = duplicate
            ? "Linha já importada"
            : blocked
              ? r.date === bill.closing
                ? "No fechamento, esta compra pertence à próxima fatura"
                : "Data após o fechamento"
              : repeated
                ? "Possível pagamento duplicado · confira com o banco"
                : possible
                  ? "Possível duplicidade"
                  : "";
          return {
            ...r,
            kind,
            source,
            category,
            position,
            count,
            value,
            bill,
            reason,
            blocked,
            included: !blocked && !skip.includes(i),
          };
        })
      : [];
  const options = Object.entries(data.categories).map(([k, n]) => (
    <option key={k} value={k}>
      {n}
    </option>
  ));
  const importing = modal === "Importar fatura";
  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (busy) return;
    const fields = new FormData(ev.currentTarget),
      get = (key: string) => String(fields.get(key) || "").trim();
    const next = structuredClone(data);
    save(true);
    warn("");
    try {
      if (create) {
        const limit = get("limit") ? parseMoney(get("limit")) : 0;
        if (!get("name") || limit < 0 || !due || (manual && !closing))
          throw Error("Confira o nome, o limite e as datas.");
        const c: Card = {
          id: id(),
          name: get("name"),
          limit,
          due: Number(due),
          nextOnClosing,
          closing: manual ? Number(closing) : undefined,
          owner: data.user,
        };
        if (data.user !== "demo") {
          const result = await client!.from("credit_cards").insert({
            id: c.id,
            group_id: data.group,
            name: c.name,
            holder: data.name,
            base_limit: c.limit / 100,
            due_day: c.due,
            next_on_closing: c.nextOnClosing,
            automatic_closing: !manual,
            closing_day: c.closing || Number(cycle(c, month).closing.slice(-2)),
          });
          if (result.error) throw result.error;
        }
        next.cards = [...(data.cards || []), c];
        pick(c.id);
        await done(next, undefined, !!batch);
        return;
      }
      if (!card) throw Error("Selecione um cartão.");
      let items: Purchase[];
      if (importing) {
        if (!batch || batch.kind !== "card" || !confirmed)
          throw Error("Confirme os dados da fatura.");
        items = preview
          .filter((x) => x.included)
          .map((r) => ({
            name: r.name,
            source: r.source,
            date: r.date,
            amount: Math.abs(r.value),
            credit: r.value > 0,
            kind: r.kind,
            category: r.category,
            position: r.position,
            count: r.count,
            parts: [
              { amount: Math.abs(r.value), position: 1, due: r.bill.due },
            ],
          }));
        if (!items.length) throw Error("Não há lançamentos selecionados.");
      } else {
        if (!get("name")) throw Error("Informe a descrição.");
        const cents = parseMoney(amount);
        items = [
          {
            name: get("name"),
            date,
            amount: cents,
            category: get("category"),
            parts: schedule(card, date, cents, count),
          },
        ];
      }
      if (data.user !== "demo") {
        const { error } = await client!.rpc("record_card_items", {
          g: data.group,
          card: chosen,
          items,
        });
        if (error) throw error;
      }
      const lines: Line[] = items.flatMap((item) =>
        item.parts.map((p) => ({
          id: id(),
          card: chosen,
          name: item.name,
          date: item.date,
          kind: item.kind || "purchase",
          amount: item.credit ? p.amount : -p.amount,
          category: data.categories[item.category] || "Outros",
          due: p.due,
          source: item.source,
          position: item.position || p.position,
          count: item.count || item.parts.length,
        })),
      );
      next.lines = [...(data.lines || []), ...lines];
      pick(chosen, batch?.additionalUsed);
      const first = lines.find((l) => kindOf(l) !== "payment");
      await done(next, (first?.due || lines[0].date).slice(0, 7));
    } catch (e) {
      warn(
        (e as { code?: string }).code === "23505"
          ? "Uma linha já foi importada ou a fatura está encerrada. Confira a seleção."
          : e instanceof Error
            ? e.message
            : "Não foi possível salvar. Confira o cartão e a fatura.",
      );
    } finally {
      save(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="editor"
      onCancel={(ev) => {
        ev.preventDefault();
        if (!busy) close();
      }}
    >
      <form onSubmit={submit}>
        <header>
          <h2>{create ? "Novo cartão" : modal}</h2>
          <button
            type="button"
            aria-label="Fechar"
            disabled={busy}
            onClick={close}
          >
            <X />
          </button>
        </header>
        {create ? (
          <>
            {batch && (
              <p>Cadastre o cartão para continuar a revisão do arquivo.</p>
            )}
            <label>
              Nome do cartão
              <input
                name="name"
                required
                maxLength={70}
                placeholder="Ex. Nubank"
                value={cardName}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
            <div className="duo">
              <label>
                Dia do vencimento
                <input
                  name="due"
                  type="number"
                  min={1}
                  max={31}
                  required
                  value={due}
                  onChange={(e) => day(e.target.value)}
                />
              </label>
              <label>
                Limite (R$) · opcional
                <input name="limit" inputMode="decimal" placeholder="0,00" />
              </label>
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={manual}
                onChange={(e) => toggle(e.target.checked)}
              />
              Informar dia exato de fechamento
            </label>
            {manual ? (
              <label>
                Dia do fechamento
                <input
                  name="closing"
                  type="number"
                  min={1}
                  max={31}
                  required
                  value={closing}
                  onChange={(e) => cut(e.target.value)}
                />
              </label>
            ) : (
              <p>A fatura fecha 7 dias corridos antes do vencimento.</p>
            )}
            <label>
              Compras no dia do fechamento
              <select
                name="boundary"
                value={nextOnClosing ? "next" : "current"}
                onChange={(e) => setBoundary(e.target.value === "next")}
              >
                <option value="current">Entram na fatura atual</option>
                <option value="next">Entram na próxima fatura</option>
              </select>
            </label>
            <small>Em meses curtos, usamos o último dia disponível.</small>
          </>
        ) : importing && !batch ? (
          <>
            <ImportPicker
              card
              route={route}
              close={close}
              onInvoice={setDocumentPDF}
            />
            {documentPDF && (
              <>
                <label>
                  Cartão de crédito
                  <select
                    value={chosen}
                    onChange={(e) => choose(e.target.value)}
                  >
                    {cards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <InvoiceCheck
                  key={chosen}
                  invoice={documentPDF}
                  saved={existing}
                  money={money}
                />
              </>
            )}
          </>
        ) : (
          <>
            <label>
              Cartão de crédito
              <select
                required
                value={chosen}
                onChange={(e) => {
                  choose(e.target.value);
                  confirm(false);
                  exclude([]);
                }}
              >
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            {batch && importing ? (
              <>
                {bank && <strong>Banco sugerido · {bank}</strong>}
                <p>
                  {batch.rows.length} registros · {batch.zero} zerados
                  ignorados. Cada linha representa apenas a parcela cobrada.
                  Confira sinais e vencimentos.
                </p>
                {batch.additionalUsed !== undefined && (
                  <p>
                    Limite adicional utilizado · {money(batch.additionalUsed)}.
                    Confira na Central após importar.
                  </p>
                )}
                {batch.fmt === "ofx" && (
                  <InvoiceCheck
                    key={batch.digest + chosen}
                    batch={batch}
                    saved={existing}
                    money={money}
                  />
                )}
                {batch.ledgerBalance !== undefined && (
                  <p>
                    Saldo declarado no OFX · {money(batch.ledgerBalance)}. Soma
                    dos lançamentos ·{" "}
                    {money(batch.rows.reduce((n, r) => n + r.amount, 0))}.
                    Diferença ·{" "}
                    {money(
                      batch.ledgerBalance -
                        batch.rows.reduce((n, r) => n + r.amount, 0),
                    )}
                    . O saldo não cria lançamentos.
                  </p>
                )}
                {batch.ignored > 0 && (
                  <p>{batch.ignored} linhas de PDF não reconhecidas.</p>
                )}
                <p>
                  Valores negativos são compras. Positivos são créditos,
                  estornos ou pagamentos de fatura. Confira o tipo de cada
                  linha. Pagamentos repetidos são mantidos. O valor mostrado na
                  revisão é o do arquivo.
                </p>
                <label>
                  Fatura de destino · opcional
                  <input
                    type="month"
                    value={fixed}
                    onChange={(ev) => {
                      override(ev.target.value);
                      confirm(false);
                      exclude([]);
                    }}
                  />
                </label>
                <small>
                  Deixe em branco para calcular pela data de compra e pelo
                  número da parcela. Se o banco usa a data de lançamento,
                  escolha o mês do vencimento. Pagamentos são conciliados
                  separadamente.
                </small>
                <div className="reviewList">
                  {preview.map((r, i) => (
                    <div key={i} className="previewLine">
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={r.included}
                          disabled={r.blocked}
                          onChange={(ev) => {
                            exclude(
                              ev.target.checked
                                ? skip.filter((n) => n !== i)
                                : [...skip, i],
                            );
                            confirm(false);
                          }}
                        />
                        <span>
                          {r.name} · {money(r.amount)}
                          <small>
                            {br(r.date)} ·{" "}
                            {r.kind === "payment"
                              ? "Vínculo na Central de Conciliação"
                              : r.position +
                                "/" +
                                r.count +
                                " · vence " +
                                br(r.bill.due)}
                          </small>
                          {r.reason && (
                            <small
                              className={!r.blocked ? "duplicateWarning" : ""}
                            >
                              {r.reason}
                            </small>
                          )}
                        </span>
                      </label>
                      <select
                        aria-label={"Tipo de " + r.name}
                        disabled={r.reason === "Linha já importada"}
                        value={r.kind}
                        onChange={(ev) => {
                          setKinds({
                            ...kinds,
                            [i]: ev.target.value as CardKind,
                          });
                          exclude(skip.filter((n) => n !== i));
                          confirm(false);
                        }}
                      >
                        {Object.entries(labels).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                      {r.kind === "purchase" && (
                        <select
                          aria-label={"Categoria de " + r.name}
                          value={r.category}
                          onChange={(ev) =>
                            assign({ ...categories, [i]: ev.target.value })
                          }
                        >
                          <option value="">Outros</option>
                          {options}
                        </select>
                      )}
                    </div>
                  ))}
                </div>
                <label className="check">
                  <input
                    required
                    type="checkbox"
                    checked={confirmed}
                    onChange={(ev) => confirm(ev.target.checked)}
                  />
                  Conferi o cartão, os valores e as faturas
                </label>
              </>
            ) : (
              <>
                <label>
                  Descrição
                  <input name="name" required maxLength={200} />
                </label>
                <div className="duo">
                  <label>
                    Valor total (R$)
                    <input
                      inputMode="decimal"
                      required
                      name="amount"
                      value={amount}
                      onChange={(e) => price(e.target.value)}
                    />
                  </label>
                  <label>
                    Parcelas
                    <input
                      type="number"
                      min={1}
                      max={120}
                      required
                      name="parts"
                      value={count || ""}
                      onChange={(e) => parts(Number(e.target.value))}
                    />
                  </label>
                </div>
                <label>
                  Data da compra
                  <input
                    name="date"
                    required
                    type="date"
                    max={dateKey()}
                    value={date}
                    onChange={(e) => when(e.target.value)}
                  />
                </label>
                <label>
                  Categoria
                  <select name="category">
                    <option value="">Outros</option>
                    {options}
                  </select>
                </label>
                {date &&
                  card &&
                  count >= 1 &&
                  count <= 120 &&
                  Number.isInteger(count) && (
                    <div className="routeBox">
                      <strong>
                        Primeira fatura · {br(invoice(card, date).due)}
                      </strong>
                      <small>
                        Fecha em {br(invoice(card, date).closing)}
                        {count > 1 &&
                          " · Última parcela em " +
                            br(invoice(card, date, count).due)}
                      </small>
                    </div>
                  )}
              </>
            )}
          </>
        )}
        {(create || !importing || batch) && (
          <button disabled={busy} className="primary">
            {busy
              ? "Salvando…"
              : create
                ? "Salvar cartão"
                : importing
                  ? "Importar selecionados"
                  : "Salvar compra"}
          </button>
        )}
        {error && <p role="alert">{error}</p>}
      </form>
    </dialog>
  );
}
