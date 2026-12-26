import { createClient } from "@supabase/supabase-js";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const client = url && key ? createClient(url, key) : null;
export type Account = {
  id: string;
  name: string;
  owner: string;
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
};
export type Goal = { name: string; target: number; current: number };
export type Personal = {
  fullName?: string;
  pronouns?: string;
  avatar?: string;
};
export type Data = {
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
      (s, e) => s + (before(e.account, e.date) ? e.amount : 0),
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
        .select("*", { count: "exact" })
        .eq("group_id", group)
        .order("id")
        .range(start, start + 499);
      if (error) throw error;
      result.push(...data);
      if (result.length === (count ?? result.length)) return result;
      if (data.length < 500) throw Error("Consulta incompleta.");
    }
  }
  const [acc, tx, cat, projects, progress, transfers, payments] =
    await Promise.all(
      [
        "financial_accounts",
        "transactions",
        "transaction_categories",
        "projects",
        "project_progress",
        "transfers",
        "invoice_payments",
      ].map(rows),
    );
  const categories = Object.fromEntries(cat.map((c) => [c.id, c.name]));
  const accounts = acc.map((a) => ({
    name: a.name,
    id: a.id,
    owner: a.owner_id,
    date: a.opening_date,
    opening: cents(a.opening_balance),
  }));
  const entries: Entry[] = tx
    .filter((t) => t.state === "posted")
    .map((t) => ({
      name: t.description,
      id: t.id,
      account: t.account_id,
      shared: t.shared,
      date: t.paid_on,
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
      });
  for (const p of payments)
    entries.push({
      id: p.id,
      name: "Pagamento de fatura",
      category: "Cartão",
      date: p.paid_on,
      amount: -cents(p.amount),
      account: p.account_id,
      shared: false,
    });
  const goals = projects.map((p) => ({
    name: p.name,
    target: cents(p.target),
    current: Math.round(
      (cents(p.target) *
        (progress.find((x) => x.id === p.id)?.financial_pct || 0)) /
        100,
    ),
  }));
  localStorage.setItem(key, group);
  return {
    spaces: groups.data,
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
