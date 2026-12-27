import type { Data, Entry } from "./finance";
import type { Line } from "./cycle";

export type CardKind = "purchase" | "refund" | "payment" | "credit";
export const labels: Record<CardKind, string> = {
  purchase: "Compra",
  refund: "Estorno",
  payment: "Pagamento da fatura",
  credit: "Outro crédito",
};
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const refundWords =
  /\b(estorno|estornado|reembolso|devolucao|refund|chargeback|reversal|cancelamento|cancelada|cancelado)\b/;
export const isSalary = (s: string) => normalize(s) === "salario";
export const isPayment = (s: string) =>
  /\b(recebimento de pagamento|pagamento (?:recebido|de fatura|da fatura|efetuado)|(?:pagamento|pgto|pagto) (?:de |da )?fatura|payment received|invoice payment)\b/.test(
    normalize(s),
  );
export function classifyCard(name: string, amount: number): CardKind {
  if (amount < 0) return "purchase";
  if (refundWords.test(normalize(name))) return "refund";
  if (/\b(?:cashback|bonus|bonificacao)\b/.test(normalize(name)))
    return "credit";
  return isPayment(name) ? "payment" : "refund";
}
export function kindOf(l: Line): CardKind {
  return (
    l.kind ||
    (l.amount < 0 ? "purchase" : isPayment(l.name) ? "payment" : "refund")
  );
}
function merchant(s: string) {
  return normalize(s)
    .replace(refundWords, "")
    .trim()
    .replace(/^(?:de |da |do |compra |pix |debito |cartao )+/, "")
    .replace(/\s+(?:parcela|parc) \d+ (?:de )?\d+$/, "")
    .trim();
}
type Row = {
  id: string;
  name: string;
  date: string;
  amount: number;
  scope: string;
  role: "charge" | "refund" | "candidate" | "other";
  link?: string;
  due?: string;
};
function reconcile(rows: Row[]) {
  const net = new Map(rows.map((x) => [x.id, x.amount]));
  const matches = new Map<string, string>();
  const charges = rows.filter((x) => x.role === "charge");
  // Explicit links have priority even when the refund was posted to another account.
  const refunds = rows
    .filter((x) => x.role === "refund" || x.role === "candidate")
    .sort(
      (a, b) =>
        Number(!!b.link) - Number(!!a.link) ||
        Number(a.role === "candidate") - Number(b.role === "candidate") ||
        a.date.localeCompare(b.date) ||
        a.id.localeCompare(b.id),
    );
  for (const r of refunds) {
    if (r.role !== "candidate") net.set(r.id, 0);
    let purchase: Row | undefined;
    if (r.link)
      purchase = charges.find(
        (p) => p.id === r.link && (!r.due || net.get(p.id) === -r.amount),
      );
    else {
      const name = merchant(r.name);
      const candidates = charges.filter(
        (p) =>
          p.scope === r.scope &&
          p.date <= r.date &&
          (!p.due || !r.due || p.due <= r.due) &&
          net.get(p.id) === -r.amount,
      );
      const named = name
        ? candidates.filter((p) => merchant(p.name) === name)
        : [];
      // Never guess between unrelated purchases that happen to cost the same.
      if (r.role === "candidate") {
        if (
          named.length === 1 &&
          normalize(named[0].name) === normalize(r.name)
        )
          purchase = named[0];
      } else if (named.length)
        purchase = named.sort(
          (a, b) =>
            b.date.localeCompare(a.date) ||
            (b.due || "").localeCompare(a.due || "") ||
            a.id.localeCompare(b.id),
        )[0];
      else if (!name && candidates.length === 1) purchase = candidates[0];
    }
    if (!purchase) continue;
    net.set(r.id, 0);
    net.set(purchase.id, Math.min(0, net.get(purchase.id)! + r.amount));
    matches.set(r.id, purchase.id);
  }
  return {
    net,
    matches,
    refunds: new Set(
      refunds
        .filter((r) => r.role === "refund" || matches.has(r.id))
        .map((r) => r.id),
    ),
  };
}
export function bankAnalysis(entries: Entry[]) {
  return reconcile(
    entries
      .filter((e) => !e.state || e.state === "posted")
      .map((e) => ({
        ...e,
        scope: e.account,
        link: e.refund,
        due: undefined,
        role:
          e.internal || e.locked
            ? "other"
            : e.amount < 0
              ? "charge"
              : e.refund || refundWords.test(normalize(e.name))
                ? "refund"
                : e.origin === "import" &&
                    !isSalary(e.category) &&
                    !isPayment(e.name) &&
                    !/(?:^| )(pix|salario|transferencia|ted|doc|deposito|rendimento)(?: |$)/.test(
                      normalize(e.name),
                    )
                  ? "candidate"
                  : "other",
      })),
  );
}
export type Reviews = Record<string, string>;
export function refundCandidate(refund: Line, p: Line) {
  return (
    kindOf(refund) === "refund" &&
    kindOf(p) === "purchase" &&
    p.card === refund.card &&
    p.amount === -refund.amount &&
    p.date <= refund.date &&
    p.due <= refund.due
  );
}
export function cardAnalysis(lines: Line[], rules: Reviews = {}) {
  const result = reconcile(
    lines.map((l) => ({
      ...l,
      scope: l.card,
      link: rules["refund:" + l.id]
        ? lines.some(
            (p) => p.id === rules["refund:" + l.id] && refundCandidate(l, p),
          )
          ? rules["refund:" + l.id]
          : "none"
        : undefined,
      role:
        kindOf(l) === "purchase"
          ? "charge"
          : kindOf(l) === "refund"
            ? "refund"
            : "other",
    })),
  );
  const adjustment = new Map<string, number>();
  const payments = new Map<string, string[]>();
  for (const l of lines) {
    if (l.amount > 0) result.net.set(l.id, 0);
    if (kindOf(l) === "refund" && !result.matches.has(l.id))
      adjustment.set(l.id, l.amount);
    if (kindOf(l) !== "payment") continue;
    const key = [l.card, l.date, l.amount, normalize(l.name)].join(":");
    payments.set(key, [...(payments.get(key) || []), l.id]);
  }
  return {
    ...result,
    adjustment,
    repeated: new Set(
      [...payments.values()].filter((ids) => ids.length > 1).flat(),
    ),
  };
}
// Keep each occurrence in the bank file, including repeated OFX identifiers.
// Stable keys still prevent accidental reimport of the exact same lines.
export function occurrenceKeys(sources: string[]) {
  const seen = new Map<string, number>();
  const reserved = new Set(sources);
  return sources.map((source) => {
    let n = (seen.get(source) || 0) + 1;
    while (n > 1 && reserved.has(source + "#" + n)) n++;
    seen.set(source, n);
    return n === 1 ? source : source + "#" + n;
  });
}

// Some OFX exporters reuse the purchase FITID on a later reversal.
export function importKeys(
  rows: { source: string; amount: number }[],
  saved: { source?: string; amount: number }[],
) {
  const prior = new Map(saved.map((x) => [x.source, x.amount]));
  const keys = occurrenceKeys(rows.map((r) => r.source));
  return occurrenceKeys(
    keys.map((key, i) =>
      key.startsWith("ofx:") && (prior.get(key) ?? 0) * rows[i].amount < 0
        ? key + "#opposite"
        : key,
    ),
  );
}
type NamedAmount = { name: string; date: string; amount: number };
export function resembles(a: NamedAmount, b: NamedAmount) {
  if (a.date !== b.date || a.amount !== b.amount) return false;
  const party = normalize(a.name);
  if (
    !party ||
    /^(pix|transferencia|pagamento|debito|compra|lancamento ofx)$/.test(party)
  )
    return false;
  return party === normalize(b.name);
}
export function isBillDebit(e: Entry) {
  return (
    e.amount < 0 &&
    !e.internal &&
    !e.refund &&
    (!e.state || e.state === "posted") &&
    (e.locked ||
      /\b(?:pagamento|pagto|pgto|pag|debito|pg)\b.*\bfatura\b|\bfatura\b.*\b(?:paga|pagamento|cartao)\b|^(?:pagamento|pgto|pagto|pag) (?:do |de )?cartao\b/.test(
        normalize(e.name),
      ) ||
      normalize(e.category) === "pagamento de fatura")
  );
}
type Candidate = { entry: Entry; line: Line; distance: number };
// Match whole ledgers before applying month, account or card filters.
export function matchPayments(
  data: Pick<Data, "entries" | "accounts" | "cards" | "lines" | "cardReview">,
) {
  const entries = data.entries.filter(isBillDebit);
  const lines = (data.lines || []).filter(
    (l) => kindOf(l) === "payment" && l.amount > 0,
  );
  const cards = new Map(data.cards?.map((c) => [c.id, c]));
  const accounts = new Map(data.accounts.map((a) => [a.id, a]));
  const bank = new Map<string, Line>(),
    card = new Map<string, Entry>();
  const candidates: Candidate[] = [];
  for (const e of entries) {
    const owner = accounts.get(e.account)?.owner;
    if (!owner) continue;
    const named = (data.cards || []).filter(
      (c) =>
        c.owner === owner &&
        normalize(c.name).length >= 3 &&
        normalize(e.name).includes(normalize(c.name)),
    );
    for (const l of lines) {
      if (
        cards.get(l.card)?.owner !== owner ||
        e.amount !== -l.amount ||
        (named.length && !named.some((c) => c.id === l.card))
      )
        continue;
      const distance =
        Math.abs(Date.parse(e.date) - Date.parse(l.date)) / 86400000;
      if (distance <= 35) candidates.push({ entry: e, line: l, distance });
    }
  }
  const rules = data.cardReview || {};
  for (const c of candidates) {
    if (rules["bank:" + c.line.id] === c.entry.id && !bank.has(c.entry.id)) {
      bank.set(c.entry.id, c.line);
      card.set(c.line.id, c.entry);
    }
  }
  const free = candidates.filter(
    (c) => !bank.has(c.entry.id) && !rules["bank:" + c.line.id],
  );
  // Only mutually unique closest matches. Never reuse a repeated credit.
  for (const c of free) {
    if (
      free.some(
        (x) =>
          x !== c &&
          x.distance <= c.distance &&
          (x.entry.id === c.entry.id || x.line.id === c.line.id),
      )
    )
      continue;
    bank.set(c.entry.id, c.line);
    card.set(c.line.id, c.entry);
  }
  return { bank, card, candidates };
}
export function settlement(
  lines: Line[],
  rules: Reviews = {},
  closing?: (l: Line) => string,
) {
  const bills = new Map<
    string,
    {
      card: string;
      due: string;
      original: number;
      credits: number;
      paid: number;
      closing: string;
      firstPurchase: string;
    }
  >();
  const key = (card: string, due: string) => card + ":" + due;
  const payments = lines.filter((l) => kindOf(l) === "payment");
  for (const l of lines) {
    if (kindOf(l) === "payment") continue;
    const k = key(l.card, l.due);
    const bill = bills.get(k) || {
      card: l.card,
      due: l.due,
      original: 0,
      credits: 0,
      paid: 0,
      firstPurchase: "",
      closing: closing?.(l) || l.due,
    };
    if (l.amount < 0) {
      bill.original -= l.amount;
      if (!bill.firstPurchase || bill.firstPurchase > l.date)
        bill.firstPurchase = l.date;
    } else bill.credits += l.amount;
    bills.set(k, bill);
  }
  const applied = new Map<string, string>();
  function assign(l: Line, b: NonNullable<ReturnType<typeof bills.get>>) {
    b.paid += l.amount;
    applied.set(l.id, b.due);
  }
  for (const l of payments) {
    const b = bills.get(key(l.card, rules["invoice:" + l.id]));
    if (b?.original && b.firstPurchase <= l.date) assign(l, b);
  }
  // Only a unique full payment close to the due date of a closed cycle is automatic.
  const options = payments
    .filter((l) => !rules["invoice:" + l.id])
    .flatMap((l) =>
      [...bills.values()]
        .filter(
          (b) =>
            b.card === l.card &&
            b.original - b.credits - b.paid === l.amount &&
            b.firstPurchase <= l.date &&
            l.date >= b.closing &&
            Date.parse(l.date) - Date.parse(b.due) <= 35 * 86400000,
        )
        .map((b) => ({ l, b })),
    );
  for (const x of options)
    if (!options.some((y) => x !== y && (x.b === y.b || x.l === y.l)))
      assign(x.l, x.b);
  const rows = lines.map((l) =>
    kindOf(l) === "payment" ? { ...l, due: applied.get(l.id) || l.date } : l,
  );
  const groups = new Map<string, Line[]>();
  for (const l of lines) {
    if (!normalize(l.name)) continue;
    const k = JSON.stringify([
      l.card,
      l.date,
      l.amount,
      kindOf(l),
      normalize(l.name),
      l.position,
      l.count,
    ]);
    const group = groups.get(k) || [];
    group.push(l);
    groups.set(k, group);
  }
  const duplicates = [...groups.values()]
    .filter((g) => g.length > 1)
    .map((g) => g.sort((a, b) => a.id.localeCompare(b.id)));
  return { rows, bills: [...bills.values()], applied, duplicates };
}
// Use the statement date, not the final balance of the cycle, for advances.
export function paymentTiming(
  payment: Line,
  bill: { card: string; due: string; closing: string },
  lines: Line[],
  applied: Map<string, string>,
) {
  if (payment.card !== bill.card || kindOf(payment) !== "payment") return;
  let atDate = 0,
    later = 0,
    hasPurchase = false;
  for (const l of lines) {
    if (l.id === payment.id || l.card !== bill.card) continue;
    const isPayment = kindOf(l) === "payment";
    if ((isPayment ? applied.get(l.id) : l.due) !== bill.due) continue;
    if (l.date <= payment.date) {
      if (kindOf(l) === "purchase") hasPurchase = true;
      atDate -= l.amount;
    } else later -= l.amount;
  }
  if (!hasPurchase) return;
  const gap = payment.amount - atDate;
  const early = payment.date < bill.closing;
  return {
    atDate,
    later,
    gap,
    early,
    remaining: later - gap,
    near: atDate > 0 && Math.abs(gap) <= 5,
  };
}
export function coverage(
  data: Data,
  visible: NonNullable<Data["cards"]>,
  ledger: ReturnType<typeof settlement>,
  links: ReturnType<typeof matchPayments>,
) {
  const missing = new Map<string, { bank: number; payment: number }>();
  function record(date: string, key: "bank" | "payment", amount: number) {
    const month = date.slice(0, 7);
    const row = missing.get(month) ?? { bank: 0, payment: 0 };
    row[key] += amount;
    missing.set(month, row);
  }
  for (const entry of data.entries) {
    if (!isBillDebit(entry) || links.bank.has(entry.id)) continue;
    const owner = data.accounts.find((a) => a.id === entry.account)?.owner;
    if (visible.some((c) => c.owner === owner))
      record(entry.date, "bank", -entry.amount);
  }
  for (const line of ledger.rows) {
    if (
      kindOf(line) === "payment" &&
      !ledger.applied.has(line.id) &&
      visible.some((c) => c.id === line.card)
    )
      record(line.date, "payment", line.amount);
  }
  return [...missing].sort(([a], [b]) => b.localeCompare(a));
}
