import type { CardKind } from "./reconciliation";
export type Card = {
  id: string;
  name: string;
  owner: string;
  due: number;
  closing?: number;
  nextOnClosing?: boolean;
  limit: number;
  installmentForecast?: Record<string, { signature: string; total: number }>;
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

type InvoiceLedger = ReturnType<typeof import("./reconciliation").settlement>;
// Only this Nubank statement prefix identifies use of the separate Pix line.
export function isAdditionalPix(card: Card, name: string) {
  return (
    /\bnubank\b/i.test(card.name) &&
    /^\s*pix\s+no\s+credito\s*[-–—]\s*\S/i.test(
      name.normalize("NFD").replace(/[\u0300-\u036f]/g, ""),
    )
  );
}

export function forecast(
  card: Card,
  ledger: InvoiceLedger,
  net: Map<string, number>,
  today: string,
  matches: ReadonlyMap<string, string> = new Map(),
) {
  const months = new Map<
    string,
    {
      due: string;
      registered: boolean;
      pix: number;
      posted: number;
      paid: number;
      parts: number;
      estimates: {
        sourceId: string;
        name: string;
        position: number;
        count: number;
        amount: number;
      }[];
    }
  >();
  function get(m: string) {
    let row = months.get(m);
    if (!row) {
      row = {
        due: cycle(card, m).due,
        registered: false,
        pix: 0,
        posted: 0,
        paid: 0,
        parts: 0,
        estimates: [],
      };
      months.set(m, row);
    }
    return row;
  }
  for (const b of ledger.bills) {
    if (b.card !== card.id) continue;
    const row = get(b.due.slice(0, 7));
    row.registered = true;
    row.posted += b.original - b.credits;
    row.paid += b.paid;
  }
  // Refunds follow the original payment method even when the credit has a generic label.
  const pixIds = new Set(
    ledger.rows
      .filter(
        (l) =>
          l.card === card.id && l.amount < 0 && isAdditionalPix(card, l.name),
      )
      .map((l) => l.id),
  );
  for (const l of ledger.rows) {
    if (l.card !== card.id) continue;
    if (pixIds.has(l.id) || pixIds.has(matches.get(l.id) ?? ""))
      get(l.due.slice(0, 7)).pix -= l.amount;
  }
  // Same merchant can have multiple identical plans. Keep one track per occurrence.
  const groups = new Map<string, Line[][]>();
  const gaps = new Set<string>();
  const rows = ledger.rows.filter(
    (l) => l.card === card.id && l.amount < 0 && l.count > 1,
  );
  for (const line of rows.sort(
    (a, b) => a.position - b.position || a.amount - b.amount,
  )) {
    const m = line.due.slice(0, 7);
    get(m).parts -= net.get(line.id) ?? line.amount;
    const merchant = line.name
      .normalize("NFD")
      .toLowerCase()
      .replace(
        /(?:parc(?:ela)?\.?\s*|\s|^)\d{1,3}\s*(?:\/|de)\s*\d{1,3}(?=\s|$)/g,
        " ",
      )
      .replace(/[^a-z0-9]/g, "");
    const key = JSON.stringify([
      merchant,
      line.count,
      offset(m, 1 - line.position),
    ]);
    const tracks = groups.get(key) ?? [];
    const choices = tracks.filter(
      (t) => t[t.length - 1].position < line.position,
    );
    const track = choices.sort(
      (a, b) =>
        Math.abs(a[a.length - 1].amount - line.amount) -
        Math.abs(b[b.length - 1].amount - line.amount),
    )[0];
    if (track) track.push(line);
    else tracks.push([line]);
    groups.set(key, tracks);
  }
  for (const tracks of groups.values())
    for (const track of tracks) {
      const last = track[track.length - 1];
      const start = offset(last.due.slice(0, 7), 1 - last.position);
      for (let i = 1; i < last.position; i++)
        if (!track.some((l) => l.position === i))
          gaps.add(offset(start, i - 1));
      if (net.get(last.id) === 0) continue;
      for (let i = last.position + 1; i <= last.count; i++) {
        const m = offset(start, i - 1);
        if (cycle(card, m).due < today) {
          gaps.add(m);
          continue;
        }
        get(m).estimates.push({
          sourceId: last.id,
          name: last.name,
          position: i,
          count: last.count,
          amount: -last.amount,
        });
      }
    }
  const current = today.slice(0, 7);
  const first = cycle(card, current).due < today ? offset(current, 1) : current;
  const last = [offset(first, 11), ...months.keys()].sort().pop()!;
  for (let m = first; m <= last; m = offset(m, 1)) get(m);
  let additional = 0,
    prorated = false,
    used = 0,
    currentParts = 0,
    future = 0,
    overdue = 0,
    estimated = 0;
  const schedule = [...months.values()]
    .sort((a, b) => a.due.localeCompare(b.due))
    .map((row) => {
      const automatic = row.estimates.reduce((n, x) => n + x.amount, 0);
      // The bank total only covers the exact set of unposted installments reviewed.
      // A new import, refund or plan change invalidates the snapshot automatically.
      const signature = row.estimates
        .map((x) => [x.sourceId, x.position, x.count, x.amount].join(":"))
        .sort()
        .join("|");
      const snapshot = card.installmentForecast?.[row.due];
      const confirmed =
        !!signature &&
        snapshot?.signature === signature &&
        Number.isSafeInteger(snapshot.total) &&
        snapshot.total > 0;
      const extra = confirmed ? snapshot.total : automatic;
      const rounding = extra - automatic;
      const balance = row.posted - row.paid + extra;
      const pending = Math.max(0, balance);
      const extraPix = row.estimates.reduce(
        (n, x) => n + (isAdditionalPix(card, x.name) ? x.amount : 0),
        0,
      );
      const gross = row.posted + extra;
      const pix = Math.max(0, Math.min(gross, row.pix + extraPix));
      // No split is provided for partial payments. Estimate both balances proportionally.
      const split = pending > 0 && row.paid > 0 && pix > 0 && pix < gross;
      if (split) prorated = true;
      const pixPending = split
        ? Math.round(pending * (pix / gross))
        : Math.min(pending, pix);
      additional += pixPending;
      used += pending - pixPending;
      estimated += extra;
      if (row.due < today) overdue += pending;
      else if (row.due.startsWith(first))
        currentParts = Math.min(pending, row.parts + extra);
      else future += Math.min(pending, row.parts + extra);
      return {
        ...row,
        extra,
        balance,
        pending,
        pixPending,
        signature,
        confirmed,
        rounding,
      };
    })
    .filter((r) => r.due >= today);
  return {
    used,
    additional,
    prorated,
    available: card.limit - used,
    currentParts,
    future,
    estimated,
    overdue,
    schedule,
    gaps: [...gaps].sort(),
  };
}
