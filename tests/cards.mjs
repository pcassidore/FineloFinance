import assert from "node:assert/strict";
import { invoice, cycle, schedule, installment } from "../app/cycle.ts";
import {
  limitTable,
  pdfLimit,
  parseStatement,
  identify,
} from "../app/statement.ts";
const card = { due: 12 };
const next = { ...card, nextOnClosing: true };
assert.equal(invoice(next, "2026-12-04").due, "2026-12-12");
assert.equal(invoice(next, "2026-12-05").due, "2027-01-12");
assert.equal(invoice(next, "2026-12-05", 1, false).due, "2026-12-12");
assert.equal(invoice(next, "2026-12-05", 2).due, "2027-02-12");
assert.equal(invoice({ ...next, closing: 9 }, "2026-12-09").due, "2027-01-12");
assert.deepEqual(
  schedule(next, "2026-12-05", 100, 2).map((p) => p.due),
  ["2027-01-12", "2027-02-12"],
);
assert.equal(
  invoice({ due: 3, closing: 26, nextOnClosing: true }, "2026-12-26").due,
  "2027-02-03",
);
assert.deepEqual(invoice(card, "2026-10-08"), {
  closing: "2026-11-05",
  due: "2026-11-12",
});
assert.equal(invoice(card, "2026-10-05").due, "2026-10-12");
assert.equal(invoice(card, "2026-10-08", 3).due, "2027-01-12");
assert.equal(invoice({ ...card, closing: 9 }, "2026-10-08").due, "2026-10-12");
assert.equal(invoice({ due: 2 }, "2026-12-31").due, "2027-02-02");
assert.equal(cycle({ due: 31 }, "2028-02").closing, "2028-02-22");
assert.equal(cycle({ due: 3, closing: 26 }, "2027-01").closing, "2026-12-26");
assert.deepEqual(
  schedule(card, "2026-10-08", 10000, 3).map((p) => p.amount),
  [3333, 3333, 3334],
);
assert.deepEqual(installment("Loja - Parcela 02/10"), {
  position: 2,
  count: 10,
});
const raw =
  "<OFX><CREDITCARDMSGSRSV1><CCSTMTRS><STMTTRN><DTPOSTED>20261008<TRNAMT>0.00<STMTTRN><DTPOSTED>20261008<TRNAMT>-32.55<FITID>ABC<MEMO>Loja";
const batch = await parseStatement(new File([raw], "Nubank_2026-05-12.ofx"));
assert.equal(batch.kind, "card");
assert.equal(batch.rows.length, 1);
assert.equal(batch.zero, 1);
assert.equal(identify("extrato.ofx", "<BANKACCTFROM>"), "bank");
assert.equal(identify("extrato.ofx", raw + "<BANKACCTFROM>"), "mixed");
assert.equal(identify("teste.csv", "date,title,amount"), "card");
const csv = await parseStatement(
  new File(
    [
      "Data;Descrição;Valor;Parcela;Total de parcelas\n08/10/2026;Loja;9,99;2;6",
    ],
    "extrato.csv",
  ),
);
assert.equal(csv.kind, "card");
assert.deepEqual(installment(csv.rows[0].name), { position: 2, count: 6 });
console.log(
  "OK faturas, parcelas, centavos, anos, OFX e separação dos extratos",
);
assert.equal(pdfLimit("Limite adicional utilizado R$ 123,45"), 12345);
assert.equal(pdfLimit("Limite adicional usado\nR$ 1.200,55"), 120055);
assert.equal(pdfLimit("Limite adicional disponível R$ 123,45"), undefined);
assert.equal(
  pdfLimit(
    "Limite adicional utilizado 10,00\nLimite adicional utilizado 11,00",
  ),
  undefined,
);
const header = "Utilizado Disponível\nLimite total R$ 555,00 R$ 777,00\n";
assert.equal(
  pdfLimit(
    header +
      "Limite adicional de Pix e boleto R$ 111,00 R$ 9,90\nLimite adicional de NuPay R$ 123,45 R$ 0,00",
  ),
  12345,
);
assert.equal(
  pdfLimit(
    header +
      "Limite adicional de NuPay Pix e boleto R$ 123,45 R$ 111,00 R$ 0,00 R$ 9,90",
  ),
  undefined,
);
assert.equal(
  pdfLimit("Disponível Utilizado\nLimite adicional NuPay R$ 0,00 R$ 123,45"),
  12345,
);
assert.equal(
  pdfLimit(header + "Limite adicional de Pix e boleto R$ 50,00 R$ 0,00"),
  undefined,
);
const table = limitTable(
  "Data de emissão da fatura (05/04/2025)\nUtilizado Disponível\nPré-aprovado -R$ 9,12 R$ 800,00\nLimite adicional de NuPay R$ 50,00 R$ 100,00\nLimite adicional de pix e boleto R$ 120,00 R$ 200,00",
);
assert.equal(table.date, "05/04/2025");
assert.deepEqual(
  table.cells.map((c) => [c.used, c.available]),
  [
    [-912, 80000],
    [5000, 10000],
    [12000, 20000],
  ],
);
const balance = await parseStatement(
  new File([], "fatura.ofx"),
  undefined,
  "<OFX><CCSTMTRS><STMTTRN><DTPOSTED>20260101<TRNAMT>-9.99<MEMO>Loja</STMTTRN><LEDGERBAL><BALAMT>-10.00</LEDGERBAL>",
);
assert.equal(balance.ledgerBalance, -1000);
assert.equal(balance.rows.length, 1);
