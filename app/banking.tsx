import type { transfers } from "./transfers";
import { TransferPanel } from "./transfer-panel";
import type { PeriodProps } from "./periods";
import {
  bankAnalysis,
  isSalary,
  matchPayments,
  resembles,
  isBillDebit,
  importKeys,
} from "./reconciliation";
import { Review, icons, suggestion, keyFor } from "./review";
import { detectBank } from "./classify";
import { ImportPicker, type Route } from "./import-picker";
import { Insights, payment } from "./insights";
import type { Batch } from "./statement";
import { Wallet } from "lucide-react";
import { useState, useRef, useEffect, type FormEvent } from "react";
import {
  Landmark,
  X,
  ArrowLeftRight,
  ArrowDownLeft,
  ArrowUpRight,
  Paperclip,
  Pencil,
} from "lucide-react";
import {
  balance,
  client,
  dateKey,
  type Data,
  type Entry,
  type Account,
} from "./finance";
import { parseMoney, hash } from "./statement";

type Props = PeriodProps & {
  movement: ReturnType<typeof transfers>;
  pending?: Batch;
  route: Route;
  data: Data;
  tab: number;
  month: string;
  money: (n: number) => string;
  modal: string;
  open: (s: string) => void;
  done: (next: Data, period?: string) => Promise<void>;
  statement: string;
  setStatement: (s: string) => void;
  showAccount: (id: string) => void;
};
const kinds: Record<string, string> = {
  bank: "Conta corrente",
  savings: "Poupança",
  payment: "Conta de pagamento",
  wallet: "Carteira digital",
  cash: "Dinheiro",
  reserve: "Reserva",
};
const states = {
  posted: "Realizado",
  planned: "Previsto",
  cancelled: "Cancelado",
};
const br = (s: string) => s.split("-").reverse().join("/");
const decimal = (n: number) => (n / 100).toFixed(2).replace(".", ",");
const options = (items: Record<string, string>) =>
  Object.entries(items).map(([id, name]) => (
    <option key={id} value={id}>
      {name}
    </option>
  ));
const typeOf = (e: Entry) =>
  e.internal
    ? "transfer"
    : e.refund
      ? "refund"
      : e.amount < 0
        ? "expense"
        : "income";
const flows = {
  expense: "Despesa",
  income: "Receita",
  transfer: "Transferência",
  refund: "Estorno",
};
const label = (a: Account) => a.name + (a.digits ? " • " + a.digits : "");
const uid = () => crypto.randomUUID();
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
async function compress(file: File) {
  if (
    file.size > 8000000 ||
    !["image/jpeg", "image/png", "image/webp"].includes(file.type)
  )
    throw Error("Selecione uma imagem JPG, PNG ou WebP de até 8 MB.");
  const img = await createImageBitmap(file);
  const canvas = document.createElement("canvas"),
    ratio = Math.min(1, 1400 / Math.max(img.width, img.height));
  canvas.width = img.width * ratio;
  canvas.height = img.height * ratio;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "white";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  for (const q of [0.82, 0.65, 0.45]) {
    const photo = canvas.toDataURL("image/jpeg", q);
    if (photo.length <= 450000) return photo;
  }
  throw Error("Reduza o tamanho da imagem.");
}
export function Banking(props: Props) {
  const {
    data,
    month,
    tab,
    money,
    statement,
    setStatement,
    showAccount,
    modal,
    open,
  } = props;
  const [section, switchView] = useState("net");
  const { ids, pairs } = props.movement;
  const period = props.mode === "month" ? month : month.slice(0, 4);
  const pendingPairs = pairs.filter((p) => p.reason === "check");
  const pendingHere = pendingPairs.filter(
    (p) => p.out.date.startsWith(period) || p.into.date.startsWith(period),
  );
  const gross = section === "gross";
  const [query, search] = useState(""),
    [status, filter] = useState(""),
    [type, flow] = useState(""),
    [scope, view] = useState("");
  const [checked, setChecked] = useState<string[]>([]);
  useEffect(
    () => setChecked([]),
    [query, status, type, scope, month, statement, section],
  );
  const owner = (a?: Account) =>
    a?.owner === data.user
      ? "Você"
      : data.people?.[a?.owner || ""] || "Outro integrante";
  const account = (id: string) => data.accounts.find((a) => a.id === id);
  const [editing, edit] = useState<Account | Entry>(),
    [original, refund] = useState<Entry>();
  function begin(which: string, row?: Account | Entry, base?: Entry) {
    edit(row);
    refund(base);
    open(which);
  }
  const links = matchPayments(data);
  const analysis = bankAnalysis(data.entries.filter((e) => !ids.has(e.id)));
  const matching = data.entries
    .filter(
      (e) =>
        (!statement || e.account === statement) &&
        (!status || status === (e.state || "posted")) &&
        (!type || type === (ids.has(e.id) ? "transfer" : typeOf(e))) &&
        (!scope ||
          (scope === "shared"
            ? e.shared
            : scope === account(e.account)?.owner)) &&
        norm([e.name, e.category, account(e.account)?.name].join(" ")).includes(
          norm(query),
        ),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const list = matching.filter((e) => e.date.startsWith(month));
  const net = (planned: boolean) =>
    list.reduce(
      (sum, e) =>
        sum +
        ((e.state || "posted") === (planned ? "planned" : "posted")
          ? e.amount
          : 0),
      0,
    );
  async function download(e: Entry) {
    let photo = e.photo;
    if (!photo && e.receipt) {
      const r = await client!
        .from("transaction_attachments")
        .select("receipt")
        .eq("id", e.receipt)
        .single();
      photo = r.data?.receipt;
    }
    if (!photo?.startsWith("data:image/jpeg;base64,")) {
      alert("Comprovante indisponível.");
      return;
    }
    const link = document.createElement("a");
    link.href = photo;
    link.download = "comprovante-" + e.date + ".jpg";
    link.click();
  }
  return (
    <>
      {tab === 2 && (
        <section className="panel ledger">
          <header>
            <h2>Saldo no período</h2>
            <strong>{money(balance(data, month))}</strong>
          </header>
          {!data.accounts.length && (
            <p>
              Cadastre sua primeira conta para começar a registrar receitas e
              despesas.
            </p>
          )}
          <div className="accountsGrid">
            {data.accounts.map((a) => (
              <article key={a.id + month} className="enter">
                <header>
                  <i className="tone0">
                    <Landmark />
                  </i>
                  <div>
                    <strong>{label(a)}</strong>
                    <small>
                      {[
                        data.banks?.[a.bank || ""],
                        kinds[a.kind || "bank"] || a.kind,
                        owner(a),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </div>
                  {a.owner === data.user && (
                    <button
                      aria-label={"Editar " + a.name}
                      onClick={() => begin("Conta", a)}
                    >
                      <Pencil />
                    </button>
                  )}
                </header>
                <h2>
                  {a.date.slice(0, 7) > month
                    ? "Ainda não aberta"
                    : money(balance(data, month, a.id))}
                </h2>
                <small>
                  Inicial em {br(a.date)} · {money(a.opening)}
                </small>
                <footer>
                  <span>
                    {a.archived
                      ? "Arquivada"
                      : a.branch
                        ? "Ag. " + a.branch
                        : ""}
                  </span>
                  <button className="link" onClick={() => showAccount(a.id)}>
                    Ver extrato →
                  </button>
                </footer>
              </article>
            ))}
          </div>
        </section>
      )}
      {tab === 1 && (
        <section className="panel ledger">
          <header>
            <h2>Conta · Débito e Pix</h2>
            {data.accounts.some(
              (a) => a.owner === data.user && !a.archived,
            ) && (
              <button className="secondary" onClick={() => begin("Importar")}>
                Importar extrato
              </button>
            )}
          </header>
          <div
            className="transferTabs"
            role="group"
            aria-label="Visão do extrato"
          >
            {(["net", "gross", "pairs"] as const).map((v, i) => (
              <button
                key={v}
                aria-pressed={section === v}
                onClick={() => switchView(v)}
              >
                {["Consolidado", "Fluxo bruto", "Entre contas"][i]}
                {v === "pairs" && pendingPairs.length > 0
                  ? " (" + pendingPairs.length + ")"
                  : ""}
              </button>
            ))}
          </div>
          {pendingPairs.length > 0 && section !== "pairs" && (
            <button
              className="link"
              onClick={() => {
                switchView("pairs");
                if (!pendingHere.length)
                  props.selectMonth(pendingPairs[0].out.date.slice(0, 7));
              }}
            >
              Você fez transferências entre suas contas? Revisar possíveis pares
            </button>
          )}
          {section === "pairs" ? (
            <>
              {pendingPairs.length > pendingHere.length && (
                <button
                  className="link"
                  onClick={() =>
                    props.selectMonth(
                      pendingPairs
                        .find((p) => !pendingHere.includes(p))!
                        .out.date.slice(0, 7),
                    )
                  }
                >
                  Ver pendências de outro período
                </button>
              )}
              <TransferPanel
                data={data}
                pairs={pairs}
                money={money}
                period={period}
                done={props.done}
              />
            </>
          ) : (
            <>
              <p className="flowHint">
                {gross
                  ? "Inclui todos os créditos e débitos realizados, inclusive transferências internas e estornos."
                  : statement
                    ? "A conta selecionada inclui as transferências no próprio fluxo."
                    : "Os totais excluem transferências internas. O extrato preserva os lançamentos de cada conta."}
              </p>
              <div className="filters">
                <input
                  type="search"
                  placeholder="Buscar descrição ou categoria"
                  aria-label="Buscar lançamentos"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <select
                  aria-label="Filtrar conta"
                  value={statement}
                  onChange={(e) => setStatement(e.target.value)}
                >
                  <option value="">Todas as contas</option>
                  {data.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {label(a)} · {owner(a)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filtrar situação"
                  value={status}
                  onChange={(e) => filter(e.target.value)}
                >
                  <option value="">Todas as situações</option>
                  {options(states)}
                </select>
                <select
                  aria-label="Filtrar tipo"
                  value={type}
                  onChange={(e) => flow(e.target.value)}
                >
                  <option value="">Todos os tipos</option>
                  {options(flows)}
                </select>
                <select
                  aria-label="Filtrar responsável"
                  value={scope}
                  onChange={(e) => view(e.target.value)}
                >
                  <option value="">Consolidado</option>
                  <option value="shared">Compartilhado</option>
                  {options(data.people || { [data.user]: data.name })}
                </select>
              </div>
              <Insights
                key={props.mode + section}
                mode={props.mode}
                selectMonth={props.selectMonth}
                month={month}
                money={money}
                rows={matching
                  .filter(
                    (e) =>
                      (!e.state || e.state === "posted") &&
                      (gross || !ids.has(e.id) || !!statement),
                  )
                  .map((e) => ({
                    ...e,
                    owner:
                      account(e.account)?.owner === data.user
                        ? data.name
                        : owner(account(e.account)),
                    type: payment(e.name),
                    bill: isBillDebit(e),
                    internal: ids.has(e.id),
                    linked: links.bank.has(e.id) ? -e.amount : 0,
                    amount: gross
                      ? e.amount
                      : (analysis.net.get(e.id) ?? e.amount),
                    salary: isSalary(
                      data.categories[
                        data.parents?.[e.categoryId || ""] || ""
                      ] || e.category,
                    ),
                  }))}
              >
                <div className="net" key={month}>
                  <span>
                    Previsto em aberto <b>{money(net(true))}</b>
                  </span>
                  {statement && (
                    <span>
                      Saldo da conta{" "}
                      <b>{money(balance(data, month, statement))}</b>
                    </span>
                  )}
                </div>
                <Review
                  {...{ data, list, month, checked, money }}
                  set={setChecked}
                  done={props.done}
                />
                {!list.length && (
                  <p>
                    Nenhuma movimentação encontrada neste período e filtros.
                  </p>
                )}
                {list.map((e) => {
                  const link = links.bank.get(e.id);
                  const a = account(e.account),
                    can = a?.owner === data.user && !e.locked;
                  const guessed =
                    !e.categoryId && e.origin === "import"
                      ? suggestion(data, e.name)
                      : "";
                  const Icon =
                    icons[data.categories[guessed] || e.category] ||
                    (e.internal
                      ? ArrowLeftRight
                      : e.amount > 0
                        ? ArrowDownLeft
                        : ArrowUpRight);
                  const pair =
                    e.transfer &&
                    data.entries.find(
                      (x) => x.transfer === e.transfer && x.id !== e.id,
                    );
                  const refunded =
                    e.amount < 0
                      ? (analysis.net.get(e.id) ?? e.amount) - e.amount
                      : 0;
                  return (
                    <article
                      className="movement enter"
                      key={e.id + e.date + e.amount}
                    >
                      <i className={e.amount > 0 ? "tone0" : "tone1"}>
                        <Icon />
                      </i>
                      <div>
                        <div className="checkName">
                          {can && (
                            <input
                              type="checkbox"
                              aria-label={"Selecionar " + e.name}
                              checked={checked.includes(keyFor(e))}
                              onChange={(ev) =>
                                setChecked(
                                  ev.target.checked
                                    ? [...checked, keyFor(e)]
                                    : checked.filter((k) => k !== keyFor(e)),
                                )
                              }
                            />
                          )}
                          <strong>{e.name}</strong>
                          {link ? (
                            <small>
                              Conciliado com{" "}
                              {
                                data.cards?.find((c) => c.id === link.card)
                                  ?.name
                              }{" "}
                              · {br(link.date)}
                            </small>
                          ) : (
                            isBillDebit(e) && (
                              <small>
                                Pagamento de fatura · sem correspondência única
                              </small>
                            )
                          )}
                        </div>
                        {guessed && (
                          <small className="positive">
                            Sugestão · {data.categories[guessed]}
                          </small>
                        )}
                        <small>
                          {br(e.date)} · {a && label(a)}{" "}
                          {pair
                            ? (e.amount > 0 ? "← " : "→ ") +
                              account(pair.account)?.name
                            : "· " + e.category}{" "}
                          · {owner(a)}
                          {e.shared ? " · Compartilhado" : ""}
                          {e.portion
                            ? " · Outra parte " + money(e.portion)
                            : ""}
                        </small>
                        <small>
                          {analysis.refunds.has(e.id)
                            ? "Estorno"
                            : ids.has(e.id)
                              ? "Transferência entre contas"
                              : flows[typeOf(e)]}{" "}
                          · {states[e.state || "posted"]}
                          {e.state === "planned" && e.date < dateKey()
                            ? " em atraso"
                            : ""}{" "}
                          ·{" "}
                          {e.origin === "import"
                            ? "Extrato"
                            : e.origin === "integration"
                              ? "Integração"
                              : e.locked
                                ? "Fatura"
                                : "Manual"}
                          {e.project
                            ? " · " +
                              data.goals.find(
                                (g, i) => (g.id || String(i)) === e.project,
                              )?.name
                            : ""}
                          {analysis.refunds.has(e.id) &&
                            !analysis.matches.has(e.id) &&
                            " · Compra não localizada"}
                          {refunded ? " · Estornado " + money(refunded) : ""}
                        </small>
                      </div>
                      <div className="actions">
                        <b className={e.amount > 0 ? "positive" : ""}>
                          {money(e.amount)}
                        </b>
                        <div>
                          {(e.photo || e.receipt) && (
                            <button
                              title="Baixar comprovante"
                              aria-label="Baixar comprovante"
                              onClick={() => download(e)}
                            >
                              <Paperclip />
                            </button>
                          )}
                          {can &&
                            typeOf(e) === "expense" &&
                            (e.state || "posted") === "posted" &&
                            refunded < -e.amount && (
                              <button
                                className="link"
                                onClick={() => begin("Estorno", undefined, e)}
                              >
                                Estornar
                              </button>
                            )}
                          {can && !refunded && (
                            <button
                              className="link"
                              aria-label={"Editar " + e.name}
                              onClick={() =>
                                begin(
                                  "Lançamento",
                                  pair && e.amount > 0 ? pair : e,
                                )
                              }
                            >
                              {e.state === "planned"
                                ? "Efetivar / editar"
                                : "Editar"}
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </Insights>
            </>
          )}
        </section>
      )}
      {["Conta", "Importar", "Lançamento", "Estorno"].includes(modal) && (
        <Editor
          key={modal + (props.pending?.digest || "")}
          {...props}
          row={editing}
          original={original}
          close={() => begin("")}
          done={async (next, period) => {
            await props.done(next, period);
            switchView("net");
            edit(undefined);
            refund(undefined);
            search("");
            flow("");
            filter("");
            view("");
            if (!next.accounts.some((a) => a.id === statement))
              setStatement("");
          }}
        />
      )}
    </>
  );
}

function Editor({
  pending,
  route,
  data,
  month,
  modal,
  statement,
  row,
  original,
  close,
  done,
  money,
}: Props & { row?: Account | Entry; original?: Entry; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const a = row && "opening" in row ? row : undefined,
    e = row && "amount" in row ? row : undefined;
  const accountMode = modal === "Conta",
    importing = modal === "Importar",
    demo = data.user === "demo",
    today = dateKey();
  const pair = e?.transfer
    ? data.entries.find((x) => x.transfer === e.transfer && x.id !== e.id)
    : undefined;
  const own = data.accounts.filter(
    (x) =>
      x.owner === data.user &&
      (!x.archived ||
        x.id === e?.account ||
        x.id === pair?.account ||
        x.id === original?.account),
  );
  const initial = importing && pending?.kind === "bank" ? pending : undefined;
  const hint = initial ? detectBank(initial.filename, initial.header) : "";
  const candidates = own.filter(
    (x) =>
      hint && norm(data.banks?.[x.bank || ""] || x.name).includes(norm(hint)),
  );
  const initialAccount = candidates.length === 1 ? candidates[0].id : undefined;
  const [account, choose] = useState(
    initialAccount ||
      e?.account ||
      original?.account ||
      own.find((x) => x.id === statement)?.id ||
      own[0]?.id ||
      "",
  );
  const [kind, setKind] = useState<string>(
    e ? typeOf(e) : original ? "refund" : "expense",
  );
  const [state, setState] = useState<Entry["state"]>(
    e?.state ||
      (!e && !original && month > today.slice(0, 7) ? "planned" : "posted"),
  );
  const [shared, share] = useState(e?.shared ?? original?.shared ?? false);
  const transfer = kind === "transfer",
    refund = kind === "refund";
  const [busy, saving] = useState(false),
    [message, warn] = useState(""),
    [removing, remove] = useState(false);
  const [batch, preview] = useState<Batch | undefined>(() =>
    initial
      ? {
          ...initial,
          rows: initial.rows.map((r) => ({
            ...r,

            categoryId: suggestion(data, r.name),
          })),
        }
      : undefined,
  );
  const [skip, exclude] = useState<number[]>([]);
  const [bank, setBank] = useState(a?.bank || ""),
    [category, setCategory] = useState(
      e?.categoryId ||
        original?.categoryId ||
        (demo && e?.category && data.categories[e.category] ? e.category : ""),
    );
  const [amount, change] = useState(
    a
      ? decimal(a.opening)
      : e
        ? decimal(Math.abs(e.amount))
        : original
          ? decimal(
              -original.amount -
                data.entries
                  .filter((x) => x.refund === original.id)
                  .reduce((s, r) => s + r.amount, 0),
            )
          : accountMode
            ? "0,00"
            : "",
  );
  const bankHint = hint;
  const matches = (bank: string) =>
    own.filter(
      (x) =>
        bank && norm(data.banks?.[x.bank || ""] || x.name).includes(norm(bank)),
    );
  const partner = Object.keys(data.people || {}).find((k) => k !== data.user);
  const current = own.find((x) => x.id === account);
  const title = accountMode
    ? a
      ? "Editar conta"
      : "Nova conta"
    : importing
      ? "Importar extrato"
      : original
        ? "Estornar despesa"
        : e
          ? "Editar lançamento"
          : "Novo lançamento";
  const date =
    a?.date ||
    e?.date ||
    (accountMode || original || month === today.slice(0, 7)
      ? today
      : month + "-01");
  const cats = Object.fromEntries(
    Object.entries(data.categories).map(([id, n]) => [
      id,
      data.parents?.[id] ? data.categories[data.parents[id]] + " › " + n : n,
    ]),
  );
  const sources = importKeys(
    batch?.rows || [],
    data.entries.filter((x) => x.account === account),
  );
  function duplicate(i: number) {
    const r = batch!.rows[i];
    if (!current || r.date < current.date || r.date > today)
      return "Data fora do período da conta";
    if (
      data.entries.some((x) => x.account === account && x.source === sources[i])
    )
      return "Já importado";
    if (
      [
        ...data.entries.filter(
          (x) => x.account === account && x.state !== "cancelled",
        ),
        ...batch!.rows.slice(0, i),
      ].some((x) => resembles(x, r))
    )
      return "Possível duplicidade";
    return "";
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    saving(true);
    warn("");
    const form = new FormData(event.currentTarget),
      get = (k: string) => String(form.get(k) || "").trim();
    const next = structuredClone(data),
      g = data.group,
      id = row?.id || uid();
    async function write(table: string, values: object, prior?: string) {
      if (demo) return;
      const db = client!.from(table);
      const result = prior
        ? await (removing ? db.delete() : db.update(values))
            .eq("id", prior)
            .eq("group_id", g)
            .select("id")
            .single()
        : await db
            .insert({ ...values, group_id: g })
            .select("id")
            .single();
      if (result.error) throw result.error;
    }
    try {
      if (importing) {
        if (!batch || batch.kind !== "bank")
          throw Error("Escolha um extrato de conta.");
        const items = batch.rows
          .map((r, i) => ({ ...r, source: sources[i] }))
          .filter(
            (r, i) =>
              !skip.includes(i) &&
              ["", "Possível duplicidade"].includes(duplicate(i)),
          );
        if (!items.length)
          throw Error("Marque pelo menos um lançamento disponível.");
        const digest = await hash(JSON.stringify(items.map((x) => x.source)));
        if (!demo) {
          const { error } = await client!.rpc("import_statement", {
            g,
            account,
            fmt: batch.fmt,
            digest,
            items,
          });
          if (error) throw error;
        }
        next.entries.unshift(
          ...items.map((r) => ({
            ...r,
            id: uid(),
            account,
            category: data.categories[r.categoryId || ""] || "Outros",
            shared: false,
            origin: "import",
          })),
        );
        await done(
          next,
          items
            .map((x) => x.date)
            .sort()
            .at(-1)
            ?.slice(0, 7),
        );
        return;
      }
      const name = get("name"),
        value = removing ? 0 : parseMoney(amount),
        when = get("date");
      if (!removing && ((!name && !transfer) || (!accountMode && value <= 0)))
        throw Error("Confira o nome e o valor positivo do lançamento.");
      if (accountMode) {
        const linked = data.entries.filter((x) => x.account === id);
        if (removing && linked.length)
          throw Error(
            "Esta conta tem movimentações. Arquive-a para manter o histórico.",
          );
        if (!removing && linked.some((x) => x.date < when))
          throw Error(
            "A abertura deve ser anterior ou igual à primeira movimentação.",
          );
        let institution = bank;
        if (!removing && bank === "new") {
          const newName = get("bankName");
          if (!newName) throw Error("Informe o banco.");
          institution = uid();
          await write("financial_institutions", {
            id: institution,
            name: newName,
          });
          next.banks = { ...data.banks, [institution]: newName };
        }
        const kind = get("accountKind"),
          branch = get("branch"),
          digits = get("digits"),
          archived = !!get("archive");
        await write(
          "financial_accounts",
          {
            id,
            name,
            kind,
            branch: branch || null,
            last_digits: digits || null,
            archived,
            institution_id: institution || null,
            opening_balance: value / 100,
            opening_date: when,
          },
          a?.id,
        );
        next.accounts = next.accounts.filter((x) => x.id !== id);
        if (!removing)
          next.accounts.push({
            id,
            name,
            kind,
            bank: institution,
            branch,
            digits,
            archived,
            owner: data.user,
            date: when,
            opening: value,
          });
        await done(next, !a ? today.slice(0, 7) : undefined);
        return;
      }
      if (!removing && (!current || when < current.date))
        throw Error("Use uma data a partir da abertura da conta.");
      if (transfer) {
        const to = get("destination"),
          target = own.find((x) => x.id === to);
        if (!removing && (!target || to === account || target.date > when))
          throw Error("Selecione outra conta aberta nessa data.");
        const transferId = e?.transfer || uid();
        await write(
          "transfers",
          {
            id: transferId,
            from_account: account,
            to_account: to,
            amount: value / 100,
            paid_on: when,
          },
          e?.transfer,
        );
        next.entries = next.entries.filter((x) => x.transfer !== transferId);
        if (!removing)
          for (const sign of [-1, 1])
            next.entries.unshift({
              id: transferId + sign,
              account: sign === 1 ? to : account,
              date: when,
              name: "Transferência",
              amount: sign * value,
              category: "Transferência",
              shared: false,
              internal: true,
              transfer: transferId,
            });
      } else {
        const base = original || data.entries.find((x) => x.id === e?.refund);
        if (
          !removing &&
          refund &&
          (!base ||
            when < base.date ||
            value +
              data.entries
                .filter((x) => x.refund === base.id && x.id !== e?.id)
                .reduce((s, x) => s + x.amount, 0) >
              -base.amount)
        )
          throw Error("Confira a data e o saldo disponível para estorno.");
        const portion =
          !removing && shared && get("portion")
            ? parseMoney(get("portion"))
            : 0;
        if (portion < 0 || (!removing && portion >= value))
          throw Error(
            "A parte do outro integrante precisa ser menor que o total.",
          );
        const project = get("project");
        const upload = form.get("file");
        const photo =
          !removing && upload instanceof File && upload.size
            ? await compress(upload)
            : get("clear")
              ? ""
              : null;
        let categoryId = category;
        if (!removing && category === "new") {
          const n = get("custom"),
            parent = get("parent");
          if (!n) throw Error("Informe a categoria.");
          categoryId = uid();
          await write("transaction_categories", {
            id: categoryId,
            name: n,
            parent_id: parent || null,
          });
          next.categories[categoryId] = n;
          if (parent) next.parents = { ...next.parents, [categoryId]: parent };
        }
        const due = state !== "posted" ? when : get("due") || undefined,
          competence = get("competence") || when;
        const fields = {
          account_id: account,
          amount: value / 100,
          kind,
          description: name,
          category_id: categoryId || null,
          competence,
          due_on: due || null,
          paid_on: state === "posted" ? when : null,
          state,
          shared,
          reimburses_id: base?.id || null,
        };
        if (!demo) {
          const { error } = await client!.rpc("save_movement", {
            g,
            movement: e?.id || null,
            fields,
            project: project || null,
            partner: portion ? partner : null,
            portion: portion / 100,
            photo,
            removing,
          });
          if (error) throw error;
        }
        next.entries = next.entries.filter((x) => x.id !== id);
        if (!removing)
          next.entries.unshift({
            ...e,
            id,
            account,
            amount: kind === "expense" ? -value : value,
            name,
            date: when,
            categoryId,
            category: next.categories[categoryId] || "Outros",
            shared,
            state,
            refund: base?.id,
            project,
            portion,
            partner: portion ? partner : undefined,
            photo: photo ?? e?.photo,
            due,
            competence,
          });
      }
      await done(next, removing ? undefined : when.slice(0, 7));
    } catch (err) {
      const code = (err as { code?: string }).code;
      warn(
        code === "23505"
          ? "Registro já cadastrado. Verifique duplicidades."
          : code === "23503"
            ? "Existem vínculos que impedem a alteração."
            : err instanceof Error && !code
              ? err.message
              : "Não foi possível salvar. Verifique os dados e atualize o extrato.",
      );
    } finally {
      saving(false);
    }
  }

  return (
    <dialog
      className="editor"
      ref={ref}
      aria-label={title}
      onCancel={(ev) => {
        ev.preventDefault();
        if (!busy) close();
      }}
    >
      <form onSubmit={submit}>
        <header>
          <h2>{title}</h2>
          <button
            type="button"
            disabled={busy}
            aria-label="Fechar"
            onClick={close}
          >
            <X />
          </button>
        </header>
        {removing ? (
          <p>
            Excluir “{row?.name}”{transfer ? " nas duas contas" : ""}? O saldo
            será recalculado. Esta ação não pode ser desfeita.
          </p>
        ) : (
          <>
            {!accountMode && (
              <>
                {!importing && (
                  <label>
                    Tipo
                    <select
                      name="kind"
                      disabled={(transfer && !!e) || refund}
                      value={kind}
                      onChange={(ev) => {
                        setKind(ev.target.value);
                        if (ev.target.value === "transfer") setState("posted");
                      }}
                    >
                      {options(
                        refund
                          ? { refund: "Estorno" }
                          : e && !transfer
                            ? { expense: "Despesa", income: "Receita" }
                            : {
                                expense: "Despesa",
                                income: "Receita",
                                transfer: "Transferência",
                              },
                      )}
                    </select>
                  </label>
                )}
                <label>
                  {transfer ? "Origem" : "Conta"}
                  <select
                    required
                    name="account"
                    value={account}
                    onChange={(ev) => {
                      choose(ev.target.value);
                      exclude([]);
                    }}
                    disabled={busy}
                  >
                    {own.map((x) => (
                      <option key={x.id} value={x.id}>
                        {label(x)}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {importing ? (
              <>
                {!batch && <ImportPicker route={route} close={close} />}
                {batch && batch.zero > 0 && (
                  <p>{batch.zero} registros zerados ignorados.</p>
                )}
                {batch && (
                  <>
                    <div>
                      <strong>
                        {bankHint
                          ? "Banco sugerido · " + bankHint
                          : "Banco não identificado"}{" "}
                      </strong>
                      <p>
                        Destino · {current && label(current)} ·{" "}
                        {batch.rows.length} registros
                      </p>
                      {batch.fmt === "pdf" && (
                        <p>
                          Confira datas, sinais e valores com o PDF original.
                          Linhas sem padrão reconhecido podem ficar de fora.{" "}
                          {batch.ignored > 0 &&
                            batch.ignored + " linhas datadas não reconhecidas."}
                        </p>
                      )}
                      {((bankHint &&
                        !matches(bankHint).some((a) => a.id === account)) ||
                        matches(bankHint).length > 1 ||
                        batch.fmt === "pdf") && (
                        <label key={account + batch.digest} className="check">
                          <input type="checkbox" required />
                          Conferi a conta de destino e os valores
                        </label>
                      )}
                    </div>
                  </>
                )}
                <div className="reviewList">
                  {batch?.rows.map((r, i) => {
                    const CategoryIcon =
                      icons[cats[r.categoryId || ""]] || Wallet;
                    const hint = duplicate(i),
                      blocked = !!hint && hint !== "Possível duplicidade";
                    return (
                      <div className="previewLine" key={i}>
                        <label className="check">
                          <input
                            type="checkbox"
                            disabled={blocked}
                            checked={!blocked && !skip.includes(i)}
                            onChange={(ev) =>
                              exclude(
                                ev.target.checked
                                  ? skip.filter((v) => v !== i)
                                  : [...skip, i],
                              )
                            }
                          />
                          <span>
                            {br(r.date)} · {r.name} · {money(r.amount)}
                            <small
                              className={
                                hint && !blocked ? "duplicateWarning" : ""
                              }
                            >
                              {hint}
                            </small>
                          </span>
                        </label>
                        <div className="checkName">
                          <CategoryIcon size={18} />
                          <select
                            aria-label={"Categoria de " + r.name}
                            value={r.categoryId || ""}
                            onChange={(ev) =>
                              preview({
                                ...batch,
                                rows: batch.rows.map((x, j) =>
                                  i === j
                                    ? { ...x, categoryId: ev.target.value }
                                    : x,
                                ),
                              })
                            }
                          >
                            <option value="">Outros</option>
                            {options(cats)}
                          </select>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                {transfer ? (
                  <label>
                    Destino
                    <select
                      name="destination"
                      required
                      defaultValue={pair?.account || ""}
                    >
                      <option value="">Escolha outra conta</option>
                      {own
                        .filter((x) => x.id !== account)
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {label(x)}
                          </option>
                        ))}
                    </select>
                    {own.length < 2 &&
                      "Cadastre outra conta sua para transferir."}
                  </label>
                ) : (
                  <label>
                    {a || accountMode ? "Nome da conta" : "Descrição"}
                    <input
                      required
                      name="name"
                      maxLength={200}
                      defaultValue={
                        row?.name ||
                        (original ? "Estorno de " + original.name : "")
                      }
                    />
                  </label>
                )}
                {accountMode && (
                  <>
                    <div className="duo">
                      <label>
                        Tipo de conta
                        <select
                          name="accountKind"
                          defaultValue={a?.kind || "bank"}
                        >
                          {options(kinds)}
                        </select>
                      </label>
                      <label>
                        Instituição
                        <select
                          value={bank}
                          name="bank"
                          onChange={(ev) => setBank(ev.target.value)}
                        >
                          <option value="">Sem instituição</option>
                          {options(data.banks || {})}
                          <option value="new">+ Outra instituição</option>
                        </select>
                      </label>
                    </div>
                    {bank === "new" && (
                      <label>
                        Nome da instituição
                        <input name="bankName" required maxLength={90} />
                      </label>
                    )}
                    <div className="duo">
                      <label>
                        Agência (opcional)
                        <input
                          name="branch"
                          maxLength={12}
                          defaultValue={a?.branch || ""}
                        />
                      </label>
                      <label>
                        Final da conta (opcional)
                        <input
                          inputMode="numeric"
                          name="digits"
                          maxLength={4}
                          pattern="[0-9]{1,4}"
                          placeholder="Últimos 4 dígitos"
                          defaultValue={a?.digits || ""}
                        />
                      </label>
                    </div>
                    {a && (
                      <label className="check">
                        <input
                          type="checkbox"
                          name="archive"
                          defaultChecked={a.archived}
                        />
                        Arquivar e manter saldo e histórico
                      </label>
                    )}
                  </>
                )}
                {!accountMode && !transfer && !refund && (
                  <label>
                    Situação
                    <select
                      name="state"
                      value={state}
                      onChange={(ev) =>
                        setState(ev.target.value as Entry["state"])
                      }
                    >
                      {options(states)}
                    </select>
                  </label>
                )}
                <div className="duo">
                  <label>
                    {accountMode ? "Saldo inicial" : "Valor"} (R$)
                    <input
                      name="amount"
                      required
                      inputMode="decimal"
                      placeholder="0,00"
                      value={amount}
                      onChange={(ev) => change(ev.target.value)}
                    />
                  </label>
                  <label>
                    {accountMode
                      ? "Data do saldo inicial"
                      : state === "planned"
                        ? "Vencimento"
                        : "Data"}
                    <input
                      type="date"
                      name="date"
                      required
                      max={
                        accountMode || state === "posted" ? today : undefined
                      }
                      min={current && !accountMode ? current.date : undefined}
                      defaultValue={date}
                    />
                  </label>
                </div>
                {!accountMode && !transfer && (
                  <>
                    <label>
                      Categoria
                      <select
                        name="category"
                        value={category}
                        onChange={(ev) => setCategory(ev.target.value)}
                      >
                        <option value="">Outros</option>
                        {options(cats)}
                        <option value="new">
                          + Nova categoria ou subcategoria
                        </option>
                      </select>
                    </label>
                    {category === "new" && (
                      <div className="duo">
                        <label>
                          Nome da categoria
                          <input required name="custom" maxLength={60} />
                        </label>
                        <label>
                          Categoria principal
                          <select name="parent">
                            <option value="">Nenhuma</option>
                            {options(
                              Object.fromEntries(
                                Object.entries(cats).filter(
                                  ([k]) => !data.parents?.[k],
                                ),
                              ),
                            )}
                          </select>
                        </label>
                      </div>
                    )}
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={shared}
                        onChange={(ev) => share(ev.target.checked)}
                      />
                      Lançamento compartilhado
                    </label>
                    {shared && partner && (
                      <label>
                        Parte de {data.people?.[partner]} (R$) · opcional
                        <input
                          name="portion"
                          inputMode="decimal"
                          defaultValue={e?.portion ? decimal(e.portion) : ""}
                        />
                      </label>
                    )}
                    <details open={!!e?.project || !!e?.receipt || !!e?.photo}>
                      <summary>Projeto, datas e comprovante</summary>
                      <label>
                        Projeto
                        <select
                          name="project"
                          defaultValue={e?.project || original?.project || ""}
                        >
                          <option value="">Sem projeto</option>
                          {data.goals.map((x, i) =>
                            !x.owner || x.owner === data.user ? (
                              <option key={i} value={x.id || String(i)}>
                                {x.name}
                              </option>
                            ) : null,
                          )}
                        </select>
                      </label>
                      <div className="duo">
                        <label>
                          Competência
                          <input
                            type="date"
                            name="competence"
                            defaultValue={e?.competence || ""}
                          />
                        </label>
                        {state === "posted" && (
                          <label>
                            Vencimento
                            <input
                              type="date"
                              name="due"
                              defaultValue={e?.due || ""}
                            />
                          </label>
                        )}
                      </div>
                      <label>
                        Foto do comprovante · visível para o casal
                        <input
                          type="file"
                          name="file"
                          accept="image/png,image/jpeg,image/webp"
                        />
                      </label>
                      {(e?.receipt || e?.photo) && (
                        <label className="check">
                          <input type="checkbox" name="clear" />
                          Remover comprovante
                        </label>
                      )}
                    </details>
                  </>
                )}
              </>
            )}
          </>
        )}
        {message && <span role="alert">{message}</span>}
        {(!importing || batch) && (
          <button className="primary" disabled={busy}>
            {busy
              ? "Aguarde…"
              : removing
                ? "Confirmar exclusão"
                : importing
                  ? "Importar selecionados"
                  : "Salvar"}
          </button>
        )}
        {row && (
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() => {
              warn("");
              remove(!removing);
            }}
          >
            {removing ? "Voltar" : "Excluir"}
          </button>
        )}
      </form>
    </dialog>
  );
}
