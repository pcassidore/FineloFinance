import type { Data, Entry, Goal, Task, TaskPayment } from "./finance";
export type Expense = {
  id: string;
  kind: "bank" | "card";
  label: string;
  date: string;
  name: string;
  amount: number;
  source?: string;
  project?: string;
};
// Older demo sessions stored one reference on the task.
export function payments(t: Task): TaskPayment[] {
  if (t.payments) return t.payments;
  const id = t.bankExpense || t.cardExpense;
  return id
    ? [
        {
          id,
          kind: t.bankExpense ? "bank" : "card",
          amount: t.actual || 0,
          date: t.completed || "",
        },
      ]
    : [];
}
export const ids = (t: Task) => payments(t).map((p) => p.id);
export function totalsFor(t: Task, available?: Map<string, number>) {
  const all = payments(t);
  const valid = all.filter(
    (p) => !available || available.get(p.id) === p.amount,
  );
  const paid = all.length
    ? valid.reduce((n, p) => n + p.amount, 0)
    : (t.manual ?? (t.completed ? t.amount || 0 : 0));
  const remaining = Math.max(0, (t.amount || 0) - paid);
  const complete =
    all.length || t.manual ? paid > 0 && !remaining : !!t.completed;
  return { paid, remaining, complete, invalid: all.length - valid.length };
}
export const contribution = (t: Task) => totalsFor(t).paid;
export function recalculate(t: Task, today: string) {
  const all = payments(t);
  if (!all.length && !t.manual) return t;
  return {
    ...t,
    completed: totalsFor(t).complete
      ? all
          .map((p) => p.date)
          .sort()
          .at(-1) ||
        t.completed ||
        today
      : "",
  };
}
export function link(t: Task, e?: Expense, remove?: string): Task {
  const next = e
    ? payments(t).slice()
    : payments(t).filter((p) => remove && p.id !== remove);
  if (e && !next.some((p) => p.id === e.id))
    next.push({ id: e.id, kind: e.kind, amount: e.amount, date: e.date });
  return recalculate(
    {
      ...t,
      bankExpense: undefined,
      cardExpense: undefined,
      actual: undefined,
      manual: undefined,
      payments: next,
      completed: "",
    },
    e?.date || "",
  );
}
export function expenses(
  data: Data,
  cash: Entry[],
  net: Map<string, number>,
  bill: (e: Entry) => boolean,
) {
  const result: Expense[] = [];
  const accounts = new Map(
    data.accounts
      .filter((a) => a.owner === data.user)
      .map((a) => [a.id, a.name]),
  );
  const cards = new Map(
    data.cards?.filter((a) => a.owner === data.user).map((a) => [a.id, a.name]),
  );
  const original = new Map(data.entries.map((e) => [e.id, e.amount]));
  for (const e of cash) {
    if (
      !accounts.has(e.account) ||
      e.amount >= 0 ||
      bill(e) ||
      e.refund ||
      e.locked ||
      e.internal ||
      e.amount !== original.get(e.id)
    )
      continue;
    result.push({
      id: e.id,
      kind: "bank",
      date: e.date,
      name: e.name,
      amount: -e.amount,
      label: "Conta · " + accounts.get(e.account),
      source: e.source && "b:" + e.account + ":" + e.source,
      project: e.project,
    });
  }
  for (const l of data.lines || []) {
    if (
      !cards.has(l.card) ||
      l.amount >= 0 ||
      net.get(l.id) !== l.amount ||
      (l.kind && l.kind !== "purchase")
    )
      continue;
    result.push({
      id: l.id,
      kind: "card",
      date: l.date,
      name: l.name,
      amount: -l.amount,
      label:
        "Cartão · " +
        cards.get(l.card) +
        (l.count > 1
          ? " · Parcela " +
            l.position +
            "/" +
            l.count +
            " · Fatura " +
            l.due.slice(0, 7).split("-").reverse().join("/")
          : ""),
      source: l.source && "c:" + l.card + ":" + l.source,
    });
  }
  return result.sort((a, b) => b.date.localeCompare(a.date));
}
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const related = [
  [
    /\b(passage(ns|m)|voos?|aere[ao]s?)\b/,
    /\b(lata[mn]|gol|azul|decolar|airlines|aereas|passagens|voos?)\b/,
  ],
  [
    /\b(hotel|hospedagem|pousada|hospedar)\b/,
    /\b(booking|airbnb|hotel|pousada|hospedagem)\b/,
  ],
  [
    /\b(alugar|locacao|aluguel)\b.*\b(carro|veiculo)\b/,
    /\b(localiza|movida|unidas|rentacar)\b/,
  ],
];
export function reason(t: Task, e: Expense) {
  const a = normalize(t.name),
    b = normalize(e.name);
  const words = a
    .split(" ")
    .filter(
      (w) =>
        w.length >= 4 &&
        !/^(comprar|pagar|fazer|para|reservar|compra|pagamento|taxa|valor|viagem)$/.test(
          w,
        ),
    );
  const similar =
    words.some((w) => b.split(" ").includes(w)) ||
    related.some(([x, y]) => x.test(a) && y.test(b));
  const exact = totalsFor(t).remaining === e.amount || t.amount === e.amount;
  return exact && similar
    ? "Descrição e valor"
    : exact
      ? "Mesmo valor"
      : similar
        ? "Descrição semelhante"
        : "";
}
export function suggestions(
  goals: Goal[],
  user: string,
  items: Expense[],
  sources: Set<string>,
) {
  const used = new Set(goals.flatMap((g) => g.tasks?.flatMap(ids) || []));
  const fresh = items.filter(
    (e) => e.source && sources.has(e.source) && !used.has(e.id),
  );
  return goals
    .flatMap((g, index) =>
      g.owner && g.owner !== user
        ? []
        : (g.tasks || []).flatMap((task) => {
            if (totalsFor(task).complete) return [];
            return fresh
              .filter((e) => !e.project || e.project === g.id)
              .map((e) => ({ index, task, e, why: reason(task, e) }))
              .filter((r) => r.why);
          }),
    )
    .sort(
      (a, b) =>
        Number(b.why === "Descrição e valor") -
        Number(a.why === "Descrição e valor"),
    );
}
