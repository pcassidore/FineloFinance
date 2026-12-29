import assert from "node:assert/strict";
import { compare, readInvoice, ofxCycle } from "../app/comparison.ts";
const p = readInvoice(`FATURA 13 JAN 2028
TRANSAÇÕES DE 06 DEZ A 06 JAN
29 DEZ LOJA R$ 2,02
Total a pagar: R$ 2,01
29 DEZ LOJA R$ 5,55
02 JAN •••• 1234 Estorno de Mercado −R$ 21,00
04 JAN Pagamento em 04 JAN −R$ 1.020,00
05 JAN incompleto`);
assert.equal(p.start, "2027-12-06");
assert.equal(p.end, "2028-01-06");
assert.equal(p.skipped, 1);
assert.equal(p.rows[0].date, "2027-12-29");
assert.equal(p.rows[3].amount, 102000);
const [a, b, c, d] = p.rows;
const result = compare(p.rows, [
  { ...b, amount: -554 },
  { ...a, name: "Pix no Crédito - Loja", amount: -201 },
  { ...c, name: "Mercado", date: "2028-01-03" },
  { ...d, name: "Pagamento recebido" },
]);
assert.equal(result.exact, 1);
assert.deepEqual(
  result.issues.map((x) => x.label),
  ["Valor", "Valor", "Data"],
);
assert.equal(result.delta, -2);
assert.equal(compare([a, a], [a]).issues.length, 1);
assert.equal(compare([a], [{ ...a, amount: 202 }]).issues.length, 2);
assert.equal(
  compare([a, b], [{ ...a, amount: -300 }]).issues[0].label,
  "Par incerto",
);
assert.equal(
  compare([a], [{ ...a, date: "2027-12-31", amount: -203 }]).issues[0].label,
  "Data e valor",
);
assert.equal(compare([a], [{ ...a, name: "Outro" }]).issues.length, 2);
assert.equal(ofxCycle("Banco_2028-01-13.ofx", "<DTEND>20280106"), p.cycle);
assert.equal(ofxCycle("Banco_2028-02-13.ofx", "<DTEND>20280106"), null);
assert.notEqual(ofxCycle("outro.ofx", "<DTEND>20280206"), p.cycle);
assert.equal(readInvoice("extrato de conta"), undefined);
console.log("Conferência de faturas OK");
