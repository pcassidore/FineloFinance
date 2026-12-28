import assert from "node:assert/strict";
import { forecast } from "../app/cycle.ts";
import {
  coverage,
  cardAnalysis,
  settlement,
  matchPayments,
} from "../app/reconciliation.ts";
const card = { name: "Teste", id: "a", owner: "u", due: 12, limit: 50000 };
const first = {
  id: "one",
  card: "a",
  name: "Loja 1/3",
  date: "2026-12-08",
  due: "2027-01-12",
  position: 1,
  count: 3,
  amount: -10000,
};
const second = {
  ...first,
  id: "two",
  name: "Loja 2/3",
  due: "2027-02-12",
  position: 2,
  amount: -10001,
};
const third = {
  ...first,
  id: "three",
  name: "Loja 3/3",
  due: "2027-03-12",
  position: 3,
};
function project(lines, rules = {}, today = "2026-12-27") {
  return forecast(
    card,
    settlement(lines, rules),
    cardAnalysis(lines, rules).net,
    today,
  );
}
const plan = project([first, second]);
assert.equal(plan.available, 19998);
assert.equal(plan.currentParts, 10000);
assert.equal(plan.future, 20002);
assert.equal(project([first, second], {}, "2027-01-12").currentParts, 10000);
const rolled = project([first, second], {}, "2027-01-13");
assert.equal(rolled.currentParts, 10001);
assert.equal(rolled.future, 10001);
assert.equal(project([first, second, third]).future, 20001);
assert.equal(plan.schedule[2].extra, 10001);
assert.equal(plan.schedule.length, 12);
assert.equal(project([first, second, third]).estimated, 0);
assert.deepEqual(project([first, third]).gaps, ["2027-02"]);
assert.equal(project([first, { ...first, id: "dup" }, second]).used, 60002);
assert.equal(project([first, { ...second, card: "b" }]).used, 30000);
const refund = { ...first, id: "r", kind: "refund", amount: 10000 };
assert.equal(project([first, refund]).used, 0);
assert.equal(project([first, refund]).future, 0);
assert.equal(project([first, refund]).currentParts, 0);
const pay = { ...refund, kind: "payment", id: "p", amount: 9000 };
assert.equal(project([first, pay], { "invoice:p": first.due }).used, 21000);
assert.equal(project([first, pay]).used, 30000);
assert.equal(project([first], {}, "2027-02-12").overdue, 10000);
assert.deepEqual(project([first], {}, "2027-03-01").gaps, ["2027-02"]);
const bank = {
  id: "e",
  name: "Pagamento de fatura",
  amount: -9000,
  date: pay.date,
  account: "acct",
};
const data = {
  entries: [bank],
  accounts: [{ id: "acct", owner: "u" }],
  cards: [card],
  lines: [first, pay],
};
const links = matchPayments(data);
assert.deepEqual(coverage(data, [card], settlement(data.lines), links), [
  ["2026-12", { bank: 0, payment: 9000 }],
]);
assert.deepEqual(
  coverage(
    data,
    [card],
    settlement(data.lines, { "invoice:p": first.due }),
    links,
  ),
  [],
);
assert.deepEqual(
  coverage(data, [card], settlement([]), matchPayments({ ...data, lines: [] })),
  [["2026-12", { bank: 9000, payment: 0 }]],
);
assert.deepEqual(coverage(data, [], settlement(data.lines), links), []);
console.log(
  "OK limites, estimativas, pagamentos, estornos, histórico e isolamento por cartão",
);
const nubank = { ...card, name: "Nubank" };
const pix = {
  ...first,
  id: "pix",
  name: "Pix no Crédito - Loja",
  count: 1,
  amount: -1598,
};
const regular = { ...first, count: 1 };
function simulate(lines, rules = {}) {
  const a = cardAnalysis(lines, rules);
  return forecast(
    nubank,
    settlement(lines, rules),
    a.net,
    "2026-12-27",
    a.matches,
  );
}
const mixed = simulate([pix, regular]);
assert.equal(mixed.used, 10000);
assert.equal(mixed.additional, 1598);
assert.equal(mixed.schedule[0].pending, 11598);
assert.equal(mixed.schedule[0].pixPending, 1598);
assert.equal(project([pix]).used, 1598);
assert.equal(simulate([{ ...pix, name: "NuPay - Loja" }]).additional, 0);
const splitPix = simulate([
  { ...pix, name: "PIX NO CREDITO – Loja 1/3", count: 3 },
]);
assert.equal(splitPix.used, 0);
assert.equal(splitPix.additional, 4794);
assert.equal(splitPix.currentParts, 1598);
assert.equal(splitPix.future, 3196);
const reversed = simulate(
  [pix, regular, { ...refund, name: "Estorno", amount: 1598 }],
  { "refund:r": "pix" },
);
assert.equal(reversed.additional, 0);
assert.equal(reversed.used, 10000);
const partial = simulate([pix, regular, { ...pay, amount: 5799 }], {
  "invoice:p": pix.due,
});
assert.equal(partial.additional, 799);
assert.equal(partial.used, 5000);
assert.equal(partial.prorated, true);
const paid = simulate([pix, regular, { ...pay, amount: 11598 }], {
  "invoice:p": pix.due,
});
assert.equal(paid.additional + paid.used, 0);
console.log(
  "OK Pix no Crédito, limite principal, parcelas, encargos, estorno e pagamentos",
);
const base = project([first]);
const adjusted = {
  ...card,
  installmentForecast: {
    [second.due]: { signature: base.schedule[1].signature, total: 9998 },
  },
};
function adjustedPlan(lines) {
  return forecast(
    adjusted,
    settlement(lines),
    cardAnalysis(lines).net,
    "2026-12-27",
  );
}
assert.equal(adjustedPlan([first]).future, 19998);
assert.equal(adjustedPlan([first]).used, 29998);
assert.equal(adjustedPlan([first]).schedule[1].rounding, -2);
assert.equal(adjustedPlan([first, second]).future, 20002);
assert.equal(adjustedPlan([first, refund]).future, 0);
assert.equal(adjustedPlan([first, { ...first, id: "another" }]).future, 40000);
const configured = {
  ...nubank,
  nuPayMerchants: { ifood: "additional", uber: "principal" },
};
const delivery = { ...first, name: "iFood Delivery - NuPay - 1/2", count: 2 };
const ride = { ...regular, id: "ride", name: "Uber - NuPay", amount: -2500 };
function byShop(lines, rules = {}) {
  const a = cardAnalysis(lines, rules);
  return forecast(
    configured,
    settlement(lines, rules),
    a.net,
    "2026-12-27",
    a.matches,
  );
}
const combined = byShop([delivery, ride, pix]);
assert.equal(combined.used, 2500);
assert.equal(combined.nuPayUsed, 20000);
assert.equal(combined.pixUsed, 1598);
assert.equal(combined.schedule[0].pending, 14098);
assert.equal(combined.schedule[1].nuPayPending, 10000);
assert.equal(combined.future, 10000);
assert.equal(simulate([delivery]).nuPayUsed, 20000);
assert.equal(project([delivery]).nuPayUsed, 0);
assert.equal(byShop([{ ...delivery, name: "iFood Club" }]).used, 20000);
assert.equal(byShop([{ ...delivery, name: "NuPay * IFOOD" }]).nuPayUsed, 20000);
const canceled = byShop([delivery, ride, refund], { "refund:r": delivery.id });
assert.equal(canceled.used, 2500);
assert.equal(canceled.nuPayUsed, 0);
assert.equal(canceled.future, 0);
const returned = byShop([delivery, ride, { ...refund, amount: 2500 }], {
  "refund:r": "ride",
});
assert.equal(returned.nuPayUsed, 20000);
assert.equal(returned.used, 0);
const proportional = byShop([delivery, ride, pix, { ...pay, amount: 7049 }], {
  "invoice:p": delivery.due,
});
assert.equal(proportional.used, 1250);
assert.equal(proportional.pixUsed, 799);
assert.equal(proportional.nuPayUsed, 15000);
console.log(
  "OK NuPay por cartão e estabelecimento, parcelas, estornos e limites mistos",
);
const splitCard = {
  ...configured,
  history: [{ item_id: delivery.id, kind: "split", reported: 2500 }],
};
const divided = (lines, rule = {}) => {
  const a = cardAnalysis(lines, rule);
  return forecast(
    splitCard,
    settlement(lines, rule),
    a.net,
    "2026-12-27",
    a.matches,
  );
};
assert.equal(divided([delivery]).nuPayUsed, 5000);
assert.equal(divided([delivery]).used, 15000);
assert.equal(divided([delivery]).future, 10000);
assert.equal(
  divided([delivery, refund], { "refund:r": delivery.id }).additional,
  0,
);
splitCard.history.unshift({
  item_id: delivery.id,
  kind: "auto",
  reported: 10000,
});
assert.equal(divided([delivery]).nuPayUsed, 20000);
console.log("OK divisão, estorno e restauração");
