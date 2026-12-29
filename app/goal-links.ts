import type { Data, Entry, Goal, Task } from "./finance";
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
export const linkedId = (t: Task) => t.bankExpense || t.cardExpense;
export const contribution = (t: Task) =>
  t.completed ? (linkedId(t) ? t.actual : t.amount) || 0 : 0;
export function link(t: Task, e?: Expense): Task {
  return {
    ...t,
    bankExpense: e?.kind === "bank" ? e.id : undefined,
    cardExpense: e?.kind === "card" ? e.id : undefined,
    actual: e?.amount,
    completed: e?.date || "",
  };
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
        (l.count > 1 ? " · Parcela " + l.position + "/" + l.count : ""),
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
  const exact = t.amount === e.amount;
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
  const used = new Set(goals.flatMap((g) => g.tasks?.map(linkedId) || []));
  const fresh = items.filter(
    (e) => e.source && sources.has(e.source) && !used.has(e.id),
  );
  return goals
    .flatMap((g, index) =>
      g.owner && g.owner !== user
        ? []
        : (g.tasks || []).flatMap((task) => {
            if (task.completed || linkedId(task)) return [];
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
