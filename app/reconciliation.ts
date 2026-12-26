import type { Entry } from "./finance";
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
  /\b(estorno|estornado|reembolso|devolucao|refund|chargeback|reversal)\b/;
export const isSalary = (s: string) => normalize(s) === "salario";
export const isPayment = (s: string) =>
  /\b(recebimento de pagamento|pagamento (?:recebido|de fatura|da fatura|efetuado)|pagto fatura|payment received|invoice payment)\b/.test(
    normalize(s),
  );
export function classifyCard(
  name: string,
  amount: number,
  purchasePositive: boolean,
): CardKind {
  if (isPayment(name)) return "payment";
  if (refundWords.test(normalize(name))) return "refund";
  return amount > 0 === purchasePositive ? "purchase" : "refund";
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
    if (r.link) purchase = charges.find((p) => p.id === r.link);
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
export function cardAnalysis(lines: Line[]) {
  const result = reconcile(
    lines.map((l) => ({
      ...l,
      scope: l.card,
      role:
        kindOf(l) === "purchase"
          ? "charge"
          : kindOf(l) === "refund"
            ? "refund"
            : "other",
    })),
  );
  const payments = new Map<string, string[]>();
  for (const l of lines) {
    if (l.amount > 0) result.net.set(l.id, 0);
    if (kindOf(l) !== "payment") continue;
    const key = [l.card, l.date, l.amount].join(":");
    payments.set(key, [...(payments.get(key) || []), l.id]);
  }
  return {
    ...result,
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
