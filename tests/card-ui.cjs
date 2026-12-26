const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL,
  });
  try {
    for (const width of [1366, 390, 320]) {
      const p = await browser.newPage({
        viewport: { width, height: 900 },
        colorScheme: width === 390 ? "dark" : "light",
      });
      p.setDefaultTimeout(8500);
      p.on("pageerror", (e) => console.error(e.message));
      const click = (name) =>
        p.getByRole("button", { name, exact: true }).click();
      const tab = async (name) => {
        if (width < 961) await click("Menu");
        await click(name);
      };
      const field = (name) => p.locator("dialog[open] [name=" + name + "]");
      const file = async (raw) =>
        p.locator("dialog[open] input[type=file]").setInputFiles({
          name: "Nubank_2026-05-12.ofx",
          mimeType: "application/octet-stream",
          buffer: Buffer.from(raw),
        });
      const snap = () =>
        p.evaluate(() => JSON.parse(localStorage.getItem("finelo:demo:v1")));
      const check = async () =>
        assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
      await p.goto(process.env.FINELO_URL || "http://127.0.0.1:3000/");
      await click("Explorar demonstração");
      await tab("Movimentações");
      await p.locator(".summaryLink").click();
      await p.getByText("Maior gasto individual", { exact: false }).waitFor();
      await check();
      await click("Fechar resumo");
      const raw =
        "<OFX><CREDITCARDMSGSRSV1><CCSTMTRS><STMTTRN><DTPOSTED>20261008<TRNAMT>0.00<STMTTRN><DTPOSTED>20261008<TRNAMT>32.55<FITID>ABC<MEMO>Loja 2/3";
      await click("Importar extrato");
      await file(raw);
      await click("Fechar importação");
      await click("Importar extrato");
      await file(raw);
      await click("Abrir em Cartões");
      await field("due").fill("12");
      await click("Salvar cartão");
      await p.getByText(/1 zerados ignorados/).waitFor();
      await p.getByText(/Conf.*cartão, os valores/).click();
      await click("Importar selecionados");
      await p.getByText("Loja 2/3", { exact: true }).waitFor();
      assert.equal((await snap()).lines[0].due, "2026-12-12");
      assert.equal((await snap()).entries.length, 48);
      await click("Nova compra");
      await field("name").fill("Compra teste");
      await field("amount").fill("100,00");
      await field("parts").fill("3");
      await field("date").fill("2026-10-08");
      await p.getByText(/Primeira fatura · 12.11.2026/).waitFor();
      await click("Salvar compra");
      await p.getByText("Compra teste", { exact: true }).waitFor();
      assert.equal((await snap()).lines.length, 4);
      await check();
      await p.locator(".summaryLink").click();
      await p.getByText("Maior gasto individual", { exact: false }).waitFor();
      await check();
      await click("Fechar resumo");
      const row = (name, amount, key) =>
        "<STMTTRN><DTPOSTED>20261011<TRNAMT>" +
        amount +
        "<FITID>" +
        key +
        "<MEMO>" +
        name;
      const pay = row("Recebimento de pagamento", "-5.00", "pay");
      await click("Importar fatura");
      await file(
        "<OFX><CCSTMTRS>" +
          row("Mercado", "50.00", "m") +
          row("Mercado", "-50.00", "r") +
          pay +
          pay,
      );
      await p.getByText(/Conf.*cartão, os valores/).click();
      assert.equal(
        await p.getByLabel("Tipo de Recebimento de pagamento").count(),
        2,
      );
      await click("Importar selecionados");
      await p.getByText("Compra estornada", { exact: false }).waitFor();
      assert.equal(
        await p.getByText(/Possível pagamento duplicado/).count(),
        2,
      );
      assert.equal(
        (await snap()).lines.filter((x) => x.kind === "payment").length,
        2,
      );
      assert.equal((await snap()).entries.length, 48);
      const totals = await p.locator(".flowStats b").allTextContents();
      assert.ok(totals[0].includes("10,00"));
      assert.ok(totals[1].includes("33,33"));
      assert.ok(totals[2].includes("23,33"));
      await click("Importar fatura");
      await file(
        "<OFX><BANKACCTFROM><STMTTRN><DTPOSTED>20261008<TRNAMT>-10<FITID>XYZ<MEMO>PIX",
      );
      await click("Abrir em Movimentações");
      await p.getByText(/Banco sugerido/).waitFor();
      await click("Fechar");
      assert.equal((await snap()).entries.length, 48);
      await p.evaluate(() => {
        const d = JSON.parse(localStorage.getItem("finelo:demo:v1"));
        const entry = d.entries[0];
        d.entries = [
          {
            ...entry,
            id: "s",
            name: "Pix entre contas",
            category: "Salário",
            amount: -600000,
          },
          {
            ...entry,
            id: "a",
            name: "Compra devolvida",
            category: "Lazer",
            amount: -10000,
          },
          { ...entry, id: "r", name: "Estorno", refund: "a", amount: 10000 },
          {
            ...entry,
            id: "b",
            name: "Feira local",
            category: "Alimentação",
            amount: -2500,
          },
        ];
        localStorage.setItem("finelo:demo:v1", JSON.stringify(d));
      });
      await p.reload();
      await click("Explorar demonstração");
      await tab("Movimentações");
      await p.locator(".summaryLink").click();
      await p.getByText(/Maior gasto individual.*Feira local/).waitFor();
      const accountTotals = await p.locator(".flowStats b").allTextContents();
      assert.ok(accountTotals[0].includes("0,00"));
      assert.ok(accountTotals[1].includes("6.025,00"));
      console.log(
        "OK",
        width,
        "fatura, parcelas, resumo, importação nas duas direções",
      );
      await p.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
