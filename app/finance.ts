import { reviewState, type ReviewEvent } from "./review-save";
import type { Card, Line } from "./cycle";
import { createClient } from "@supabase/supabase-js";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const client = url && key ? createClient(url, key) : null;
export type Account = {
  id: string;
  name: string;
  owner: string;
  kind?: string;
  bank?: string;
  branch?: string;
  digits?: string;
  archived?: boolean;
  opening: number;
  date: string;
};
export type Entry = {
  id: string;
  name: string;
  date: string;
  amount: number;
  account: string;
  category: string;
  shared: boolean;
  internal?: boolean;
  transfer?: string;
  locked?: boolean;
  refund?: string;
  source?: string;
  origin?: string;
  project?: string;
  receipt?: string;
  photo?: string;
  portion?: number;
  partner?: string;
  state?: "planned" | "posted" | "cancelled";
  categoryId?: string;
  due?: string;
  competence?: string;
};
export type TaskPayment = {
  id: string;
  kind: "bank" | "card";
  amount: number;
  date: string;
};
export type Task = {
  payments?: TaskPayment[];
  manual?: number;
  bankExpense?: string;
  cardExpense?: string;
  actual?: number;
  amount?: number | null;
  id: string;
  name: string;
  due?: string;
  completed?: string;
};
export type Goal = {
  deadline?: string;
  tasks?: Task[];
  history?: { before: number; after: number; at: string }[];
  id?: string;
  owner?: string;
  name: string;
  target: number;
  current: number;
};
export type Personal = {
  fullName?: string;
  pronouns?: string;
  avatar?: string;
};
export type Budget = {
  id: string;
  owner: string;
  shared: boolean;
  month: string;
  category: string;
  limit: number;
  history: { at: string; before: number; after: number }[];
};
export type Data = {
  budgets?: Budget[];
  cardHistory?: ReviewEvent[];
  cardReview?: Record<string, string>;
  transferRules?: Record<string, boolean>;
  cards?: Card[];
  lines?: Line[];
  banks?: Record<string, string>;
  people?: Record<string, string>;
  parents?: Record<string, string>;
  personal?: Personal;
  email?: string;
  spaces?: { id: string; name: string; created_by: string }[];
  group: string;
  user: string;
  name: string;
  accounts: Account[];
  entries: Entry[];
  goals: Goal[];
  categories: Record<string, string>;
};
export const reais = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function dateKey(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function shift(month: string, delta: number) {
  const d = new Date(month + "-01T12:00:00");
  d.setMonth(d.getMonth() + delta);
  return dateKey(d).slice(0, 7);
}
export function balance(data: Data, month: string, account?: string) {
  const before = (id: string, date: string) =>
    (!account || account === id) && date.slice(0, 7) <= month;
  return (
    data.accounts.reduce(
      (s, a) => s + (before(a.id, a.date) ? a.opening : 0),
      0,
    ) +
    data.entries.reduce(
      (s, e) =>
        s +
        ((!e.state || e.state === "posted") && before(e.account, e.date)
          ? e.amount
          : 0),
      0,
    )
  );
}
export function sample(): Data {
  const now = new Date(),
    month = dateKey().slice(0, 7);
  const entries: Entry[] = [];
  const accounts = ["Nubank", "Itaú", "Santander"].map((name, i) => ({
    id: String(i),
    name,
    opening: [180000, 95000, 45000][i],
    owner: "demo",
    date: shift(month, -6) + "-01",
  }));
  const categories = Object.fromEntries(
    [
      "Alimentação",
      "Transporte",
      "Moradia",
      "Saúde",
      "Lazer",
      "Salário",
      "Extras",
    ].map((x) => [x, x]),
  );
  for (let i = 0; i < 6; i++) {
    const values: [string, number, string, string][] = [
      ["Supermercado", -28640, "Alimentação", "0"],
      ["Salário", 650000, "Salário", "1"],
      ["Uber", -3290, "Transporte", "0"],
      ["Netflix", -4490, "Lazer", "2"],
      ["Farmácia", -11580, "Saúde", "2"],
      ["Salário", 395000, "Salário", "0"],
      ["Aluguel", -240000, "Moradia", "1"],
      [
        "Despesas da casa",
        -[112000, 605000, 390000, 840000, 340000, 600000][i],
        "Moradia",
        "0",
      ],
    ];
    values.forEach(([name, amount, category, account], j) =>
      entries.push({
        id: i + "-" + j,
        name,
        amount,
        category,
        account,
        shared: j % 2 === 0,
        date:
          shift(month, -i) +
          "-" +
          String(Math.max(1, (i ? 27 : now.getDate()) - j)).padStart(2, "0"),
      }),
    );
  }
  return {
    name: "Patrick",
    user: "demo",
    group: "demo",
    accounts,
    entries,
    categories,
    goals: [
      { name: "Casa própria", target: 6000000, current: 2280000 },
      { name: "Viagem a dois", target: 1000000, current: 650000 },
      { name: "Reserva de emergência", target: 2000000, current: 960000 },
    ],
  };
}
const cents = (n: number) => Math.round(n * 100);
export async function loadData(preferred?: string) {
  const db = client!;
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) throw Error("Sessão expirada. Entre novamente.");
  const profile = await db
    .from("users")
    .select("display_name")
    .eq("id", user.id)
    .maybeSingle();
  if (profile.error) throw profile.error;
  const name =
    profile.data?.display_name ||
    user.user_metadata.display_name ||
    user.email?.split("@")[0] ||
    "Usuário";
  if (!profile.data) {
    const { error } = await db
      .from("users")
      .insert({ id: user.id, display_name: name });
    if (error) throw error;
  }
  const pref = await db
    .from("user_preferences")
    .select("preferences")
    .eq("user_id", user.id)
    .maybeSingle();
  if (pref.error) throw pref.error;
  const p = pref.data?.preferences || {};
  const personal: Personal = {
    fullName: typeof p.fullName === "string" ? p.fullName : "",
    pronouns: typeof p.pronouns === "string" ? p.pronouns : "",
    avatar:
      typeof p.avatar === "string" &&
      p.avatar.startsWith("data:image/jpeg;base64,")
        ? p.avatar
        : undefined,
  };
  const groups = await db
    .from("financial_groups")
    .select("id,name,created_by")
    .order("created_at");
  if (groups.error) throw groups.error;
  const key = "finelo:space:" + user.id;
  const prior = preferred || localStorage.getItem(key);
  let group = groups.data.find((g) => g.id === prior)?.id || groups.data[0]?.id;
  if (!group) {
    const result = await db.rpc("create_financial_group", {
      group_name: "Minhas finanças",
    });
    if (result.error) throw result.error;
    group = result.data;
    groups.data.push({
      id: group,
      name: "Minhas finanças",
      created_by: user.id,
    });
  }
  async function rows(table: string) {
    const result: any[] = [];
    for (let start = 0; ; start += 500) {
      const { data, error, count } = await db
        .from(table)
        .select(
          table === "transaction_attachments"
            ? "id,transaction_id,storage_path"
            : "*",
          { count: "exact" },
        )
        .eq("group_id", group)
        .order("id")
        .range(start, start + 499);
      if (error) throw error;
      result.push(...data);
      if (result.length === (count ?? result.length)) return result;
      if (data.length < 500) throw Error("Consulta incompleta.");
    }
  }
  const [
    acc,
    tx,
    cat,
    projects,
    progress,
    transfers,
    payments,
    banks,
    links,
    attachments,
    splits,
    tasks,
    cards,
    invoices,
    purchases,
    installments,
    limitEvents,
    budgets,
    taskPayments,
  ] = await Promise.all(
    [
      "financial_accounts",
      "transactions",
      "transaction_categories",
      "projects",
      "project_progress",
      "transfers",
      "invoice_payments",
      "financial_institutions",
      "project_transactions",
      "transaction_attachments",
      "transaction_splits",
      "project_milestones",
      "credit_cards",
      "card_invoices",
      "card_purchases",
      "installments",
      "limit_history",
      "monthly_budgets",
      "task_payments",
    ].map(rows),
  );
  const members = await db
    .from("group_members")
    .select("user_id,users(id,display_name)")
    .eq("group_id", group)
    .is("revoked_at", null);
  if (members.error) throw members.error;
  const people = Object.fromEntries(
    members.data
      .flatMap((m) => m.users)
      .filter(Boolean)
      .map((u) => [u.id, u.display_name]),
  );
  const parents = Object.fromEntries(
    cat.filter((c) => c.parent_id).map((c) => [c.id, c.parent_id]),
  );
  const categories = Object.fromEntries(cat.map((c) => [c.id, c.name]));
  const accounts = acc.map((a) => ({
    name: a.name,
    kind: a.kind,
    bank: a.institution_id,
    branch: a.branch,
    digits: a.last_digits,
    archived: a.archived,
    id: a.id,
    owner: a.owner_id,
    date: a.opening_date,
    opening: cents(a.opening_balance),
  }));
  const entries: Entry[] = tx.map((t) => ({
    name: t.description,
    id: t.id,
    account: t.account_id,
    shared: t.shared,
    date: t.paid_on || t.due_on || t.competence,
    due: t.due_on,
    competence: t.competence,
    state: t.state,
    categoryId: t.category_id,
    origin: t.origin,
    source: t.source_key,
    refund: t.reimburses_id,
    project: links.find(
      (l) => l.transaction_id === t.id && l.owner_id === t.owner_id,
    )?.project_id,
    receipt: attachments.find(
      (l) => l.transaction_id === t.id && l.storage_path.startsWith("inline/"),
    )?.id,
    partner: splits.find(
      (l) => l.transaction_id === t.id && l.participant !== t.owner_id,
    )?.participant,
    portion: cents(
      splits.find(
        (l) => l.transaction_id === t.id && l.participant !== t.owner_id,
      )?.share || 0,
    ),
    category: categories[t.category_id] || "Outros",
    amount: cents(t.amount) * (t.kind === "expense" ? -1 : 1),
  }));
  for (const t of transfers)
    for (const sign of [-1, 1])
      entries.push({
        id: t.id + sign,
        name: "Transferência",
        category: "Transferência",
        date: t.paid_on,
        amount: cents(t.amount) * sign,
        account: sign === 1 ? t.to_account : t.from_account,
        shared: false,
        internal: true,
        transfer: t.id,
      });
  for (const p of payments)
    entries.push({
      id: p.id,
      locked: true,
      name: "Pagamento de fatura",
      category: "Cartão",
      date: p.paid_on,
      amount: -cents(p.amount),
      account: p.account_id,
      shared: false,
    });
  const goals = projects.map((p) => ({
    name: p.name,
    id: p.id,
    owner: p.owner_id,
    deadline: p.deadline || "",
    history: p.target_history || [],
    tasks: tasks
      .filter((t) => t.project_id === p.id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((t) => {
        const linked = taskPayments
          .filter((p) => p.task_id === t.id)
          .map((p) => ({
            id: p.bank_expense || p.card_expense,
            kind: p.bank_expense ? "bank" : "card",
            date: p.paid_on,
            amount: cents(p.actual),
          }));
        return {
          payments: linked,
          manual:
            !linked.length &&
            t.actual != null &&
            (!t.completed_on || Number(t.actual) !== Number(t.planned))
              ? cents(t.actual)
              : undefined,
          id: t.id,
          name: t.name,
          due: t.deadline || "",
          bankExpense: t.bank_expense || undefined,
          cardExpense: t.card_expense || undefined,
          actual: t.actual == null ? undefined : cents(t.actual),
          amount: t.planned == null ? null : cents(t.planned),
          completed: t.completed_on || "",
        };
      }),
    target: cents(p.target),
    current:
      cents(progress.find((x) => x.id === p.id)?.reserved || 0) +
      cents(progress.find((x) => x.id === p.id)?.paid || 0),
  }));
  const purchaseMap = new Map(purchases.map((p) => [p.id, p]));
  const invoiceMap = new Map(invoices.map((i) => [i.id, i]));
  const lines: Line[] = installments.map((t) => {
    const p = purchaseMap.get(t.purchase_id),
      bill = invoiceMap.get(t.invoice_id);
    return {
      id: t.id,
      card: t.card_id,
      due: bill.due_date,
      date: p.purchased_on,
      name: p.description,
      amount: cents(t.amount) * (p.is_credit ? 1 : -1),
      source: p.statement_key,
      kind: p.line_kind,
      category: categories[p.category_id] || "Outros",
      position: p.reported_position || t.position,
      count: p.reported_count || p.installment_count,
    };
  });
  localStorage.setItem(key, group);
  return {
    cards: cards.map((c) => ({
      id: c.id,
      owner: c.owner_id,
      name: c.name,
      due: c.due_day,
      nextOnClosing: c.next_on_closing,
      closing: c.automatic_closing ? undefined : c.closing_day,
      limit: cents(c.base_limit),
      nuPayMerchants: p["nuPayMerchants:" + c.id],
      history: limitEvents.filter((e) => e.card_id === c.id).reverse(),
      installmentForecast: p["installmentForecast:" + c.id],
    })),
    budgets: budgets.map((b) => ({
      id: b.id,
      month: b.month_start.slice(0, 7),
      owner: b.owner_id,
      shared: b.shared,
      category: b.category_id || "",
      limit: cents(b.limit_amount),
      history: b.history,
    })),
    lines,
    ...reviewState(p, group),
    transferRules: p["transfers:" + group] || {},
    spaces: groups.data,
    people,
    parents,
    banks: Object.fromEntries(banks.map((b) => [b.id, b.name])),
    personal,
    email: user.email,
    group,
    user: user.id,
    name,
    entries,
    accounts,
    categories,
    goals,
  } as Data;
}
