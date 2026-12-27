import { monthsOf, totals } from "../app/periods.ts";
import { importKeys, resembles, matchPayments } from "../app/reconciliation.ts";
import assert from "node:assert/strict";
import {
  bankAnalysis,
  cardAnalysis,
  classifyCard,
  occurrenceKeys,
  isSalary,
} from "../app/reconciliation.ts";
assert.ok(isSalary("SALARIO"));
assert.equal(classifyCard("Recebimento de pagamento", 5000), "payment");
assert.equal(classifyCard("ESTORNO Loja", 5000), "refund");
assert.equal(classifyCard("Loja", 5000), "refund");
assert.equal(classifyCard("Loja", -5000), "purchase");
assert.deepEqual(occurrenceKeys(["x", "x", "x"]), ["x", "x#2", "x#3"]);
const buy = {
  id: "buy",
  card: "a",
  account: "a",
  name: "Farmácia",
  amount: -2000,
  date: "2026-09-01",
  due: "2026-09-12",
};
const refund = {
  ...buy,
  id: "r",
  name: "Farmacia",
  amount: 2000,
  date: "2026-10-03",
  due: "2026-10-12",
};
const pay = { ...refund, id: "p", name: "Recebimento de pagamento" };
const second = { ...pay, id: "p2" };
const summary = cardAnalysis([refund, pay, buy, second]);
assert.equal(summary.net.get("buy"), 0);
assert.equal(summary.net.get("r"), 0);
assert.equal(summary.net.get("p"), 0);
assert.equal(summary.repeated.size, 2);
assert.equal(
  cardAnalysis([buy, { ...refund, name: "Estorno" }]).net.get("buy"),
  0,
);
assert.equal(
  cardAnalysis([buy, { ...refund, name: "Estorno de Farmácia" }]).net.get(
    "buy",
  ),
  0,
);
assert.equal(
  cardAnalysis([buy, { ...refund, card: "b" }]).net.get("buy"),
  -2000,
);
assert.equal(
  cardAnalysis([buy, { ...refund, date: "2026-08-01" }]).net.get("buy"),
  -2000,
);
assert.equal(
  cardAnalysis([
    buy,
    { ...buy, id: "other", name: "Outra loja" },
    { ...refund, name: "Estorno" },
  ]).matches.size,
  0,
);
assert.equal(
  cardAnalysis([buy, { ...buy, id: "other" }, refund]).matches.size,
  1,
);
assert.equal(
  bankAnalysis([buy, { ...refund, refund: "buy", amount: 800 }]).net.get("buy"),
  -1200,
);
assert.equal(
  bankAnalysis([buy, { ...refund, name: "Estorno Farmacia" }]).net.get("buy"),
  0,
);
assert.equal(
  bankAnalysis([buy, { ...refund, name: "Pix recebido" }]).net.get("r"),
  2000,
);
assert.equal(
  bankAnalysis([buy, { ...refund, refund: "buy", account: "b" }]).net.get(
    "buy",
  ),
  0,
);
assert.equal(
  bankAnalysis([
    buy,
    { ...refund, origin: "import", category: "Saúde" },
  ]).net.get("buy"),
  0,
);
assert.equal(
  bankAnalysis([
    { ...buy, name: "Pix Ana" },
    { ...refund, name: "Pix Ana", origin: "import", category: "Outros" },
  ]).net.get("r"),
  2000,
);
console.log("OK salários, pagamentos, duplicidades e estornos entre períodos");
assert.equal(resembles(buy, { ...buy, name: "Farmacia" }), true);
assert.equal(resembles(buy, { ...buy, name: "Café" }), false);
assert.equal(resembles(buy, { ...buy, amount: 2000 }), false);
assert.equal(
  resembles({ ...buy, name: "Pix" }, { ...buy, name: "Pix" }),
  false,
);
const debit = {
  ...buy,
  date: "2025-12-31",
  name: "Pagamento de fatura",
  category: "Outros",
};
const credit = { ...pay, date: "2026-01-02" };
const data = {
  entries: [debit],
  accounts: [{ id: "a", owner: "me" }],
  cards: [{ id: "a", name: "Nu", owner: "me" }],
  lines: [credit],
};
assert.equal(matchPayments(data).card.get("p"), debit);
assert.equal(
  matchPayments({ ...data, lines: [credit, { ...credit, id: "p2" }] }).bank
    .size,
  0,
);
assert.equal(matchPayments({ ...data, lines: [pay] }).bank.size, 0);
assert.equal(
  matchPayments({ ...data, cards: [{ ...data.cards[0], owner: "other" }] }).bank
    .size,
  0,
);
assert.equal(
  matchPayments({
    ...data,
    entries: [{ ...debit, name: "Pix", locked: false }],
  }).bank.size,
  0,
);
const rows = [buy, refund, debit];
assert.deepEqual(totals(rows, "2026"), {
  inflow: 2000,
  outflow: 2000,
  result: 0,
  linked: 0,
});
assert.equal(monthsOf("2026", rows)[8].outflow, 2000);
assert.equal(monthsOf("2026", rows)[9].outflow, 0);
assert.deepEqual(
  totals(
    [
      { ...buy },
      { ...pay, amount: 0, balanceEffect: 2000, payment: 2000, linked: 2000 },
    ],
    "2026",
    true,
  ),
  { inflow: 2000, outflow: 2000, result: 0, linked: 2000 },
);
const ofx = { source: "ofx:ABC", amount: -123 };
assert.deepEqual(importKeys([{ ...ofx, amount: 123 }], [ofx]), [
  "ofx:ABC#opposite",
]);
assert.deepEqual(importKeys([ofx], [ofx]), ["ofx:ABC"]);
assert.equal(classifyCard("Cancelamento de compra", 1200), "refund");
assert.equal(classifyCard("Cashback", 600), "credit");
