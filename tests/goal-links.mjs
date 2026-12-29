import assert from "node:assert/strict";
import {
  expenses,
  suggestions,
  link,
  contribution,
  reason,
} from "../app/goal-links.ts";
import { isBillDebit } from "../app/reconciliation.ts";
const task = { id: "t", name: "Comprar passagens", amount: 120000 };
const goals = [
  { id: "g", tasks: [task, { ...task, id: "done", completed: "2026-10-02" }] },
];
const bank = {
  id: "1",
  account: "a",
  category: "Outros",
  date: "2026-11-10",
  amount: -120000,
  name: "Loja",
  source: "x",
};
const card = {
  id: "2",
  name: "LATAM Airlines",
  card: "c",
  date: bank.date,
  kind: "purchase",
  amount: -121000,
  source: "y",
};
const cash = [
  bank,
  { ...bank, id: "3", name: "Pagamento de fatura" },
  { ...bank, id: "4", internal: true },
  { ...bank, id: "5", account: "b" },
  { ...bank, id: "6", amount: 1000 },
];
const data = {
  user: "u",
  accounts: [
    { id: "a", owner: "u" },
    { id: "b", owner: "partner" },
  ],
  cards: [{ id: "c", owner: "u" }],
  entries: cash,
  lines: [card, { ...card, id: "7" }],
};
const items = expenses(
  data,
  cash,
  new Map([
    ["2", -121000],
    ["7", 0],
  ]),
  isBillDebit,
);
assert.equal(items.length, 2);
const sources = new Set(items.map((e) => e.source));
const matches = suggestions(goals, "u", items, sources);
assert.equal(matches.length, 2);
assert.equal(
  reason(
    task,
    items.find((e) => e.kind === "card"),
  ),
  "Descrição semelhante",
);
const linked = link(
  task,
  items.find((e) => e.kind === "card"),
);
assert.equal(contribution(linked), 121000);
assert.equal(contribution(link(linked)), 0);
assert.equal(
  suggestions([...goals, { tasks: [linked] }], "u", items, sources).length,
  1,
);
assert.equal(suggestions(goals, "u", items, new Set()).length, 0);
assert.equal(
  suggestions([{ ...goals[0], owner: "partner" }], "u", items, sources).length,
  0,
);
console.log("Sugestões, estornos, escopo, valores e desvinculação OK");
