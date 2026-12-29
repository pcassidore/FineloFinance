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
      console.log("Planejamento e metas OK", width);
      await p.close();
    }
  } finally {
    await browser.close();
  }
})();
