import assert from "node:assert/strict";
import { transfers } from "../app/transfers.ts";
import { totals } from "../app/periods.ts";
const out = {
  id: "a",
  name: "PIX ENVIADO ANA LÚCIA SILVA",
  date: "2026-12-31",
  amount: -350000,
  account: "a",
  category: "Salário",
};
const into = {
  ...out,
  id: "b",
  account: "b",
  amount: 350000,
  date: "2027-01-01",
  name: "Transferência recebida pelo Pix - Ana Lucia da Silva - •••.000.000-•• - BANCO",
};
const data = {
  user: "me",
  name: "Ana",
  personal: { fullName: "Ana Lúcia da Silva" },
  accounts: ["a", "b"].map((id) => ({ id, owner: "me" })),
  entries: [
    out,
    into,
    { ...out, id: "salary", name: "Salário", amount: 500000 },
    { ...out, id: "rent", name: "Aluguel", amount: -150000 },
  ],
};
const x = transfers(data);
assert.equal(x.ids.size, 2);
assert.equal(x.pairs[0].reason, "exact");
const net = data.entries.filter((e) => !x.ids.has(e.id));
assert.deepEqual(totals(net, "2026"), {
  inflow: 500000,
  outflow: 150000,
  result: 350000,
  linked: 0,
});
assert.equal(totals(net, "2027").inflow, 0);
assert.equal(totals(data.entries, "2026").outflow, 500000);
for (const edit of [
  { account: "a" },
  { date: "2027-01-04" },
  { amount: 350001 },
  { state: "planned" },
  { state: "cancelled" },
  { name: "Estorno Pix Ana Lucia Silva" },
  { name: "Pix pagamento de fatura" },
  { refund: "a" },
  { name: "Salário" },
]) {
  assert.equal(
    transfers({ ...data, entries: [out, { ...into, ...edit }] }).ids.size,
    0,
  );
}
assert.equal(
  transfers({
    ...data,
    accounts: [data.accounts[0], { id: "b", owner: "another" }],
  }).ids.size,
  0,
);
assert.equal(transfers({ ...data, entries: [out] }).ids.size, 0);
const repeated = { ...data, entries: [out, into, { ...into, id: "c" }] };
const options = transfers(repeated);
assert.equal(options.ids.size, 0);
assert.equal(options.pairs.length, 2);
const selected = transfers({
  ...repeated,
  transferRules: { [options.pairs[0].key]: true },
});
assert.equal(selected.ids.size, 2);
assert.equal(selected.pairs.length, 1);
const short = { ...out, name: "Pix enviado Ana L" };
const sample = { ...data, entries: [short, into] };
const pending = transfers(sample);
assert.equal(pending.ids.size, 0);
const key = pending.pairs[0].key;
assert.equal(
  transfers({ ...sample, transferRules: { [key]: false } }).pairs[0].reason,
  "ignored",
);
const again = {
  ...sample,
  transferRules: { [key]: true },
  entries: [
    { ...short, id: "another", amount: -123 },
    { ...into, id: "new", amount: 123 },
  ],
};
assert.equal(transfers(again).ids.size, 2);
assert.equal(
  transfers({ ...again, personal: { fullName: "Ana Lemos" } }).ids.size,
  0,
);
assert.equal(
  transfers({
    ...data,
    entries: [
      { ...out, name: "Pix Caio" },
      { ...into, name: "Pix João" },
    ],
  }).pairs.length,
  0,
);
const manual = transfers({
  ...data,
  entries: [out, into].map((e) => ({ ...e, internal: true, transfer: "t" })),
});
assert.equal(manual.pairs.length, 1);
assert.equal(manual.ids.size, 2);
console.log(
  "OK transferências, salário, escopo, virada do ano, pares únicos e decisões",
);
