import type { Budget, Data, Entry } from "./finance";
export function monthlyPlan(
  data: Data,
  month: string,
  shared: boolean,
  cash: Entry[],
  net: Map<string, number>,
  bill: (e: Entry) => boolean,
  previous: string[],
) {
  const categories = new Map(Object.entries(data.categories));
  const fallback =
    [...categories].find(([, name]) => name === "Outros")?.[0] || "";
  const idOf = (name: string) =>
    [...categories].find(([, label]) => label === name)?.[0] ?? fallback;
  const budgets = (data.budgets || []).filter(
    (b) =>
      b.month === month &&
      b.shared === shared &&
      (shared || b.owner === data.user),
  );
  const amounts = new Map<string, number>(),
    seen = new Set<string>(),
    missing = new Set<string>();
  function record(date: string, category: string, amount: number) {
    const m = date.slice(0, 7);
    if (m !== month && !previous.includes(m)) return;
    seen.add(m);
    if (amount >= 0) return;
    const k = m + category;
    amounts.set(k, (amounts.get(k) || 0) - amount);
  }
  const accounts = new Set(
    data.accounts
      .filter((a) => shared || a.owner === data.user)
      .map((a) => a.id),
  );
  const cards = new Set(
    data.cards?.filter((c) => shared || c.owner === data.user).map((c) => c.id),
  );
  for (const e of cash) {
    if (!accounts.has(e.account)) continue;
    if (bill(e)) {
      if (!(e as Entry & { linked?: number }).linked)
        missing.add(e.date.slice(0, 7));
      continue;
    }
    record(e.date, e.categoryId || idOf(e.category), e.amount);
  }
  for (const l of data.lines || [])
    if (cards.has(l.card)) record(l.due, idOf(l.category), net.get(l.id) ?? 0);
  const enough =
    previous.length === 3 &&
    previous.every((m) => seen.has(m) && !missing.has(m));
  if (!categories.has("")) categories.set("", "Outros");
  const rows = [...categories]
    .map(([id, name]) => {
      const plan = budgets.find((b) => b.category === id);
      const spent = amounts.get(month + id) || 0;
      const suggestion = enough
        ? Math.round(
            previous.reduce((n, m) => n + (amounts.get(m + id) || 0), 0) / 3,
          )
        : 0;
      return { id, name, plan, spent, suggestion };
    })
    .filter(
      (r) =>
        r.plan ||
        r.spent ||
        r.suggestion ||
        (!/^salário$/i.test(r.name) && (r.id || fallback === "")),
    )
    .sort(
      (a, b) =>
        Number(!!b.plan) - Number(!!a.plan) ||
        b.spent - a.spent ||
        a.name.localeCompare(b.name, "pt-BR"),
    );
  const planned = rows.filter((r) => r.plan);
  const limit = planned.reduce((s, r) => s + r.plan!.limit, 0);
  const used = planned.reduce((s, r) => s + r.spent, 0);
  const outside = rows.reduce((s, r) => s + (r.plan ? 0 : r.spent), 0);
  return {
    rows,
    limit,
    used,
    outside,
    enough,
    missing: missing.has(month),
    planned,
  };
}
export function copyPlan(
  all: Budget[],
  plans: Budget[],
  month: string,
  user: string,
) {
  return plans
    .filter(
      (p) =>
        !all.some(
          (b) =>
            b.month === month &&
            b.shared === p.shared &&
            b.category === p.category &&
            (b.shared || b.owner === user),
        ),
    )
    .map((p) => ({
      ...p,
      id: crypto.randomUUID(),
      owner: user,
      month,
      history: [],
    }));
}
