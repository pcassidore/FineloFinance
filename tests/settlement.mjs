import assert from "node:assert/strict";
import {
  paymentTiming,
  settlement,
  cardAnalysis,
  matchPayments,
} from "../app/reconciliation.ts";
import { totals } from "../app/periods.ts";
const line = {
  card: "a",
  name: "Loja",
  date: "2026-11-08",
  due: "2026-12-12",
  amount: -20000,
  id: "buy",
  kind: "purchase",
  position: 1,
  count: 3,
};
const pay = {
  ...line,
  name: "Recebimento de pagamento",
  date: "2026-12-08",
  due: "2027-01-12",
  id: "pay",
  amount: 20000,
  kind: "payment",
};
const partial = { ...pay, amount: 10000 };
const ledger = (rows, rules) => settlement(rows, rules, () => "2026-12-05");
assert.equal(ledger([pay]).applied.size, 0);
assert.equal(ledger([line, pay]).applied.get("pay"), line.due);
assert.equal(ledger([line, pay], { "invoice:pay": "none" }).applied.size, 0);
assert.equal(ledger([line, { ...pay, date: "2026-12-04" }]).applied.size, 0);
assert.equal(ledger([line, partial]).applied.size, 0);
assert.equal(
  ledger([line, partial], { "invoice:pay": line.due }).bills[0].paid,
  10000,
);
assert.equal(
  ledger([line, { ...pay, card: "b" }], { "invoice:pay": line.due }).applied
    .size,
  0,
);
assert.equal(ledger([line, pay, { ...pay, id: "p2" }]).applied.size, 0);
assert.equal(ledger([line, { ...line, id: "other" }]).duplicates.length, 1);
const refund = {
  ...pay,
  name: "Estorno de compra (teste)",
  id: "refund",
  kind: "refund",
};
const rows = [line, refund];
const first = cardAnalysis(rows);
assert.equal(first.net.get("refund"), 0);
const metrics = rows.map((l) => ({
  date: l.due,
  amount: first.net.get(l.id),
  balanceEffect: l.amount,
}));
assert.deepEqual(totals(metrics, "2027", true), {
  inflow: 0,
  outflow: 0,
  result: -20000,
  linked: 0,
});
const linked = cardAnalysis(rows, { "refund:refund": "buy" });
assert.equal(linked.net.get("buy"), 0);
const reversed = metrics.map((m, i) => ({
  ...m,
  amount: linked.net.get(rows[i].id),
}));
for (const period of ["2026", "2027", ""]) {
  const summary = totals(reversed, period, true);
  assert.equal(summary.inflow, 0);
  assert.equal(summary.outflow, 0);
}
assert.equal(totals(reversed, "", true).result, 0);
assert.equal(
  cardAnalysis([line, { ...refund, card: "b" }], { "refund:refund": "buy" })
    .matches.size,
  0,
);
const bank = {
  id: "e",
  date: pay.date,
  account: "a",
  amount: -20000,
  category: "Cartão",
  name: "Pagamento de fatura",
};
const d = {
  entries: [bank, { ...bank, id: "e2" }],
  lines: [pay],
  accounts: [{ id: "a", owner: "u" }],
  cards: [{ id: "a", name: "Teste", owner: "u" }],
};
assert.equal(matchPayments(d).card.size, 0);
assert.equal(
  matchPayments({ ...d, cardReview: { "bank:pay": "e2" } }).card.get("pay").id,
  "e2",
);
console.log(
  "OK fatura anterior, parcial, sem ciclo, estornos entre anos e pagamentos ambíguos",
);
const advance = { ...pay, date: "2026-12-04", amount: 15005 };
const prior = { ...pay, id: "prior", amount: 5000, date: "2026-12-01" };
const after = { ...line, id: "later", date: "2026-12-05", amount: -1000 };
const items = [
  line,
  prior,
  after,
  advance,
  { ...after, id: "another", card: "b" },
];
const allocation = ledger(items, {
  "invoice:prior": line.due,
  "invoice:pay": line.due,
});
const timing = (a) =>
  paymentTiming(a, allocation.bills[0], items, allocation.applied);
assert.deepEqual(timing(advance), {
  atDate: 15000,
  later: 1000,
  gap: 5,
  early: true,
  remaining: 995,
  near: true,
});
assert.equal(timing({ ...advance, amount: 15006 }).near, false);
assert.equal(timing({ ...advance, amount: 14996 }).gap, -4);
assert.equal(timing({ ...advance, date: "2026-12-05" }).early, false);
console.log(
  "OK pagamento antecipado, limite de centavos e pagamentos anteriores",
);
