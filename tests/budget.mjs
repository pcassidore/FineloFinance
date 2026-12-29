import assert from "node:assert/strict";
import { monthlyPlan, copyPlan } from "../app/budget.ts";
import { cardAnalysis, isBillDebit } from "../app/reconciliation.ts";
const month = "2027-01";
const plan = {
  id: "b",
  owner: "a",
  month,
  shared: false,
  limit: 15000,
  category: "food",
  history: [],
};
const line = {
  date: "2026-12-25",
  due: month + "-12",
  card: "c",
  category: "Alimentação",
  name: "Loja",
};
const lines = [
  { ...line, id: "1", amount: -3000, kind: "purchase" },
  { ...line, id: "2", amount: 3000, kind: "refund" },
  { ...line, id: "3", amount: -5000, kind: "purchase" },
  { ...line, id: "4", amount: 5000, kind: "payment" },
];
const data = {
  user: "a",
  categories: { food: "Alimentação" },
  accounts: [
    { id: "a", owner: "a" },
    { id: "b", owner: "b" },
  ],
  cards: [{ id: "c", owner: "a" }],
  lines,
  budgets: [plan],
};
const net = cardAnalysis(lines).net;
const previous = ["2026-10", "2026-11", "2026-12"];
const item = {
  date: "2027-01-07",
  account: "a",
  name: "Loja",
  amount: -1000,
  category: "Alimentação",
};
const cash = [
  ...previous.map((m, i) => ({
    ...item,
    date: m + "-07",
    amount: -1000 * (i + 1),
  })),
  item,
  { ...item, account: "b" },
  { ...item, name: "Pagamento de fatura", amount: -5000, linked: 5000 },
  { ...item, category: "Sem categoria" },
];
const calc = (shared, entries) =>
  monthlyPlan(data, month, shared, entries, net, isBillDebit, previous);
const p = calc(false, cash);
assert.equal(p.used, 6000);
assert.equal(p.outside, 1000);
assert.equal(p.planned[0].suggestion, 2000);
assert.equal(calc(false, cash.slice(1)).enough, false);
assert.equal(calc(true, cash).outside, 8000);
assert.equal(copyPlan([plan], [plan], month, "a").length, 0);
assert.equal(copyPlan([plan], [plan], "2027-02", "a")[0].limit, 15000);
console.log("Orçamentos, escopos, média, estornos, faturas e cópias OK");
