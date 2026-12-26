import assert from "node:assert/strict";
import { parseMoney, parseStatement } from "../app/statement.ts";
assert.equal(parseMoney("-1.234,56"), -123456);
assert.equal(parseMoney("12.34"), 1234);
assert.throws(() => parseMoney("11,999"));
const ofx = new File(
  [
    "<OFX><BANKTRANLIST><STMTTRN><DTPOSTED>20261215120000[-3:BRT]<TRNAMT>-8.90<FITID>457<NAME>Loja</STMTTRN></BANKTRANLIST></OFX>",
  ],
  "conta.ofx",
);
assert.deepEqual((await parseStatement(ofx)).rows, [
  { name: "Loja", date: "2026-12-15", source: "ofx:457", amount: -890 },
]);
const csv = new File(
  ['Data;Descrição;Valor\n28/02/2026;"Feira; mercado";-1.230,30'],
  "conta.csv",
);
const row = (await parseStatement(csv)).rows[0];
assert.equal(row.amount, -123030);
assert.equal(row.name, "Feira; mercado");
assert.equal((await parseStatement(csv)).rows[0].source, row.source);
await assert.rejects(
  parseStatement(
    new File(["Data;Descrição;Valor\n31/02/2026;Data inválida;1"], "bad.csv"),
  ),
);
console.log("OK valores, CSV, OFX, identificadores e datas inválidas");
