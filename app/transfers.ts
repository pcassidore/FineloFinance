import type { Data, Entry } from "./finance";

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const clean = (s: string) =>
  norm(s)
    .replace(/\b(da|das|do|dos|de|e)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
function party(e: Entry) {
  const name = norm(e.name);
  if (
    e.internal ||
    e.locked ||
    e.refund ||
    !e.amount ||
    (e.state && e.state !== "posted") ||
    /\b(estorno|reembolso|devolucao|cancelamento|fatura|salario|folha|compra|cashback|boleto|qrs|qrcode)\b/.test(
      name,
    )
  )
    return;
  const pattern =
    /^(?:(?:envio|recebimento|pagamento|credito|debito) (?:de |via )?)?(?:pix|transferencia|transf|ted|doc)\b/;
  if (!pattern.test(name) && !/^transferencia/.test(norm(e.category))) return;
  return clean(
    name
      .replace(pattern, "")
      .replace(
        /^(?: (?:enviad[oa]|recebid[oa]|efetuad[oa]|realizad[oa]|feita|via|por|pelo|pela|para|de|do|da|a|pix|transf|transferencia|ted|doc|remetente|destinatario|pagamento|credito|debito|favorecido|chave|cpf|cnpj|entre|contas|mesma|titularidade|propria|titular))+\b/,
        "",
      )
      .split(/\d|\b(?:agencia|cpf|cnpj|banco|ag|conta|instituicao)\b/)[0],
  ).slice(0, 140);
}
function closeName(a: string, b: string) {
  const x = a.split(" "),
    y = b.split(" ");
  if (x[0] === y[0] || x.some((w) => w.length >= 4 && y.includes(w)))
    return true;
  const short = x[0].length < y[0].length ? x[0] : y[0],
    long = short === x[0] ? y[0] : x[0];
  if (short.length >= 3 && long.startsWith(short)) return true;
  if (short.length < 4 || long.length - short.length > 1) return false;
  let i = 0;
  while (i < short.length && short[i] === long[i]) i++;
  return (
    short.slice(i + Number(short.length === long.length)) === long.slice(i + 1)
  );
}
export type Pair = {
  out: Entry;
  into: Entry;
  key: string;
  reason: "manual" | "exact" | "saved" | "check" | "ignored";
  single?: boolean;
  gap: number;
};
export function transfers(data: Data) {
  const pairs: Pair[] = [],
    ids = new Set<string>();
  const own = new Set(
    data.accounts.filter((a) => a.owner === data.user).map((a) => a.id),
  );
  const holder = clean(data.personal?.fullName?.trim() || data.name);
  const rules = data.transferRules || {};
  const incoming = new Map<number, { e: Entry; n: string }[]>();
  const outgoing: { e: Entry; n: string }[] = [];
  const manual = new Map<string, Entry>();
  const refunded = new Set(data.entries.map((e) => e.refund).filter(Boolean));
  for (const e of data.entries) {
    if (e.internal) {
      ids.add(e.id);
      if (!e.transfer) continue;
      const other = manual.get(e.transfer);
      if (other)
        pairs.push({
          out: e.amount < 0 ? e : other,
          into: e.amount > 0 ? e : other,
          reason: "manual",

          key: e.transfer,
          gap: 0,
        });
      else manual.set(e.transfer, e);
      continue;
    }
    if (!own.has(e.account) || refunded.has(e.id)) continue;
    const n = party(e);
    if (n === undefined) continue;
    if (e.amount < 0) outgoing.push({ e, n });
    else {
      const bucket = incoming.get(e.amount) || [];
      bucket.push({ e, n });
      incoming.set(e.amount, bucket);
    }
  }
  const candidates: Pair[] = [];
  for (const { e: out, n } of outgoing) {
    for (const { e: into, n: m } of incoming.get(-out.amount) || []) {
      if (out.account === into.account) continue;
      const gap =
        Math.abs(Date.parse(out.date) - Date.parse(into.date)) / 86400000;
      if (!(gap <= 3)) continue;
      const names = [...new Set([n, m].filter(Boolean))].sort();
      if (!holder || !names.length || !names.some((v) => closeName(v, holder)))
        continue;
      const exact = holder.includes(" ") && names.every((v) => v === holder);
      const alias = "names:" + holder.slice(0, 100) + ":" + names.join("|");
      const singleKey = [
        "pair",
        out.id,
        into.id,
        out.amount,
        out.date,
        into.date,
      ].join(":");
      const single = exact || typeof rules[singleKey] === "boolean";
      const key = single ? singleKey : alias;
      const reason =
        rules[key] === false
          ? "ignored"
          : rules[key] === true
            ? "saved"
            : exact
              ? "exact"
              : "check";
      candidates.push({
        out,
        into,
        key,
        reason,
        single,
        gap,
      });
    }
  }
  const rank = (p: Pair) =>
    p.reason === "saved" && p.single
      ? -1
      : p.reason === "exact"
        ? 0
        : p.reason === "saved"
          ? 1
          : 2;
  // Equally plausible counterparts require an explicit choice of the pair.
  const slots = new Map<string, number>();
  function slotsFor(p: Pair) {
    return [p.out.id, p.into.id].map((id) => [id, rank(p), p.gap].join(":"));
  }
  for (const p of candidates)
    if (p.reason !== "ignored")
      for (const slot of slotsFor(p))
        slots.set(slot, (slots.get(slot) || 0) + 1);
  candidates.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      a.gap - b.gap ||
      a.out.date.localeCompare(b.out.date) ||
      a.out.id.localeCompare(b.out.id) ||
      a.into.id.localeCompare(b.into.id),
  );
  const used = new Set<string>();
  for (const p of candidates) {
    if (used.has(p.out.id) || used.has(p.into.id)) continue;
    if (p.reason !== "ignored") {
      if (slotsFor(p).some((slot) => slots.get(slot)! > 1)) {
        p.reason = "check";
        p.single = true;
        p.key = [
          "pair",
          p.out.id,
          p.into.id,
          p.out.amount,
          p.out.date,
          p.into.date,
        ].join(":");
      }
      if (p.reason !== "check") {
        ids.add(p.out.id);
        ids.add(p.into.id);
        used.add(p.out.id);
        used.add(p.into.id);
      }
    }
    pairs.push(p);
  }
  return {
    ids,
    pairs: pairs
      .filter(
        (p) =>
          !["ignored", "check"].includes(p.reason) ||
          (!used.has(p.out.id) && !used.has(p.into.id)),
      )
      .sort((a, b) => b.out.date.localeCompare(a.out.date)),
  };
}
