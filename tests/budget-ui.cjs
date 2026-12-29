const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL,
  });
  try {
    for (const width of [1366, 390, 320]) {
      const p = await browser.newPage({
        viewport: { width, height: 820 },
        colorScheme: width === 390 ? "dark" : "light",
      });
      p.setDefaultTimeout(5000);
      const click = (name) =>
        p.getByRole("button", { name, exact: true }).click();
      const tab = async (name) => {
        if (width < 961) await click("Menu");
        await click(name);
      };
      const check = async () =>
        assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
      const sample = () =>
        p.evaluate(() => JSON.parse(localStorage.getItem("finelo:demo:v1")));
      await p.goto(process.env.FINELO_URL || "http://127.0.0.1:3000");
      await click("Explorar demonstração");
      await click("Ver planejamento →");
      const food = p
        .locator(".budgetPanel article")
        .filter({ hasText: "Alimentação" });
      await food.getByText("Definir limite").click();
      const input = food.getByRole("textbox");
      assert.equal(await input.inputValue(), "286,40");
      await input.fill("20000");
      await click("Salvar limite");
      await food.getByText(/Excedido/).waitFor();
      await click("Editar limite");
      await food.getByRole("textbox").fill("50000");
      await click("Salvar limite");
      await click("Copiar limites (1)");
      await check();
      const budgets = (await sample()).budgets;
      assert.equal(budgets.length, 2);
      assert.equal(budgets[0].history[0].before, 200);
      await tab("Visão geral");
      await p
        .locator(".budgetPanel")
        .getByText(/213,60/)
        .waitFor();
      await tab("Planejamento");
      await click("Próximo mês");
      await food
        .getByText(/500,00/)
        .first()
        .waitFor();
      await tab("Metas");
      await click("Nova meta");
      const dlg = p.locator("dialog[open]");
      await dlg.locator("[name=name]").fill("Teste viagem");
      await dlg.locator("[name=amount]").fill("500000");
      await click("+ Adicionar tarefa");
      await dlg.getByLabel("Tarefa 1", { exact: true }).fill("Passagens");
      await dlg.getByLabel(/Valor da tarefa/).fill("125000");
      await dlg.getByLabel("Concluir tarefa 1").check();
      await dlg.getByText(/25%/).waitFor();
      await click("Salvar");
      await click("Teste viagem");
      await dlg.getByLabel("Concluir tarefa 1").uncheck();
      await click("Salvar");
      assert.equal((await sample()).goals.at(-1).current, 0);
      await check();
      const upload = (raw) =>
        dlg
          .locator("input[type=file]")
          .first()
          .setInputFiles({
            name: "Nubank_2026-10-12.ofx",
            mimeType: "application/octet-stream",
            buffer: Buffer.from(raw),
          });
      await tab("Movimentações");
      await click("Importar extrato");
      await upload(
        "<OFX><BANKACCTFROM><STMTTRN><DTPOSTED>20261008<TRNAMT>-1250.00<FITID>Trip1<MEMO>Loja Teste",
      );
      await click("Importar selecionados");
      await click("Revisar vínculo");
      await click("Fechar");
      assert.equal((await sample()).goals.at(-1).current, 0);
      await click("Revisar vínculo");
      await click("Confirmar vínculos e salvar");
      await dlg.waitFor({ state: "hidden" });
      const a = await sample();
      assert.equal(a.goals.at(-1).current, 125000);
      assert.equal(a.entries.length, 49);
      assert.equal(a.goals.at(-1).tasks[0].payments[0].id, a.entries[0].id);
      await tab("Metas");
      await click("Teste viagem");
      await click("Desvincular pagamento");
      await click("Confirmar vínculos e salvar");
      await dlg.waitFor({ state: "hidden" });
      assert.equal((await sample()).goals.at(-1).current, 0);
      await click("Teste viagem");
      await dlg.getByLabel(/Valor da tarefa/).fill("254090");
      await dlg.getByLabel(/Pago manualmente/).fill("10000");
      await dlg.getByText("Pagamento parcial", { exact: true }).waitFor();
      await click("Salvar");
      await dlg.waitFor({ state: "hidden" });
      assert.equal((await sample()).goals.at(-1).current, 10000);
      await click("Teste viagem");
      await click("Vincular movimentação");
      await dlg.getByLabel("Buscar despesa").fill("Loja Teste");
      await dlg.locator(".expenseChoices button").first().click();
      await click("Confirmar vínculos e salvar");
      await dlg.waitFor({ state: "hidden" });
      assert.equal((await sample()).goals.at(-1).current, 125000);
      await tab("Cartões");
      await click("Importar fatura");
      await upload(
        "<OFX><CREDITCARDMSGSRSV1><CCSTMTRS><STMTTRN><DTPOSTED>20261008<TRNAMT>-1290.90<FITID>Flight1<MEMO>Latam Airlines",
      );
      await dlg.locator("[name=due]").fill("12");
      await click("Salvar cartão");
      await p.getByText(/Conf.*cartão, os valores/).click();
      await click("Importar selecionados");
      await click("Revisar vínculo");
      await click("Confirmar vínculos e salvar");
      await dlg.waitFor({ state: "hidden" });
      const b = await sample();
      assert.equal(b.goals.at(-1).current, 254090);
      assert.equal(b.goals.at(-1).tasks[0].payments[1].id, b.lines[0].id);
      assert.equal(b.lines.length, 1);
      assert.ok(b.goals.at(-1).tasks[0].completed);
      await tab("Metas");
      await click("Teste viagem");
      await dlg
        .getByRole("button", { name: "Desvincular pagamento" })
        .first()
        .click();
      await dlg.getByText("Pagamento parcial", { exact: true }).waitFor();
      await click("Confirmar vínculos e salvar");
      await dlg.waitFor({ state: "hidden" });
      const last = (await sample()).goals.at(-1);
      assert.equal(last.current, 129090);
      assert.equal(last.tasks[0].payments.length, 1);
      assert.equal(last.tasks[0].completed, "");
      await check();
      console.log("Planejamento, metas e vínculos de conta e cartão OK", width);
      await p.close();
    }
  } finally {
    await browser.close();
  }
})();
