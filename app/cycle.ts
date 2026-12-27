import type { CardKind } from "./reconciliation";
export type Card = {
  id: string;
  name: string;
  owner: string;
  due: number;
  closing?: number;
  nextOnClosing?: boolean;
  limit: number;
};
export type Line = {
  kind?: CardKind;
  card: string;
  date: string;
  due: string;
  amount: number;
  name: string;
  category: string;
  position: number;
  count: number;
  source?: string;
  id: string;
};
export function offset(month: string, step: number) {
  const d = new Date(month + "-01T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + step);
  return d.toISOString().slice(0, 7);
}
function atDay(month: string, day: number) {
  const d = new Date(offset(month, 1) + "-01T12:00:00Z");
  d.setUTCDate(0);
  d.setUTCDate(Math.min(day, d.getUTCDate()));
  return d.toISOString().slice(0, 10);
}
export function cycle(card: Pick<Card, "due" | "closing">, month: string) {
  const due = atDay(month, card.due);
  const d = new Date(due + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - 7);
  const closing = card.closing
    ? atDay(offset(month, card.closing > card.due ? -1 : 0), card.closing)
    : d.toISOString().slice(0, 10);
  return { due, closing };
}
export function pastCutoff(
  card: Card,
  date: string,
  closing: string,
  purchase = true,
) {
  return (
    date > closing || (purchase && !!card.nextOnClosing && date === closing)
  );
}
export function invoice(card: Card, date: string, part = 1, purchase = true) {
  let m = date.slice(0, 7);
  // For early due days even next month's closing can have passed.
  while (pastCutoff(card, date, cycle(card, m).closing, purchase))
    m = offset(m, 1);
  return cycle(card, offset(m, part - 1));
}
export function schedule(
  card: Card,
  date: string,
  cents: number,
  count: number,
) {
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > 120 ||
    cents < count ||
    !Number.isSafeInteger(cents)
  )
    throw Error("Confira o valor e o número de parcelas (1 a 120).");
  const base = Math.floor(cents / count);
  return Array.from({ length: count }, (_, i) => ({
    ...invoice(card, date, i + 1),
    position: i + 1,
    amount: base + (i >= count - (cents % count) ? 1 : 0),
  }));
}
export function installment(name: string) {
  const found = name.match(
    /(?:parc(?:ela)?\.?\s*|\s|^)(\d{1,3})\s*(?:\/|de)\s*(\d{1,3})(?:\s|$)/i,
  );
  if (!found || +found[1] < 1 || +found[2] < +found[1] || +found[2] > 120)
    return { position: 1, count: 1 };
  return { position: +found[1], count: +found[2] };
}
