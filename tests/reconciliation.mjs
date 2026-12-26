import assert from "node:assert/strict";
import {
  bankAnalysis,
  cardAnalysis,
  classifyCard,
  occurrenceKeys,
  isSalary,
} from "../app/reconciliation.ts";
assert.ok(isSalary("SALARIO"));
assert.equal(classifyCard("Recebimento de pagamento", -5000, true), "payment");
assert.equal(classifyCard("ESTORNO Loja", 5000, true), "refund");
assert.equal(classifyCard("Loja", -5000, true), "refund");
assert.equal(classifyCard("Loja", -5000, false), "purchase");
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
