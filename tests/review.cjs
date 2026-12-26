const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL,
  });
  try {
    const fixture = await browser.newPage();
    const now = new Date(),
      date = now.toLocaleDateString("pt-BR");
    await fixture.setContent(
      '<meta charset="utf-8"><h1>Itaú</h1><p>' +
        date +
        " FARMACIA -32,55 1.200,00</p><p>" +
        date +
        " SALDO 1.200,00</p><p>" +
        date +
        " NETFLIX 44,90 D</p>",
    );
    const pdf = await fixture.pdf();
    await fixture.close();
    for (const width of [1280, 390]) {
      const p = await browser.newPage({ viewport: { width, height: 880 } });
      p.setDefaultTimeout(10000);
      p.on("pageerror", (e) => console.error(e.message));
      p.on("console", (m) => {
        if (m.type() === "error") console.error(m.text().slice(0, 200));
      });
      const btn = (name) => p.getByRole("button", { name, exact: true });
      const click = (name) => btn(name).click();
      const tab = async (name) => {
        if (width < 961) await click("Menu");
        await click(name);
      };
      const field = (name) => p.locator("dialog[open] [name=" + name + "]");
      const data = () =>
        p.evaluate(() => JSON.parse(localStorage.getItem("finelo:demo:v1")));
      await p.goto(process.env.FINELO_URL || "http://127.0.0.1:3000");
      await click("Explorar demonstração");
      await tab("Movimentações");
      await click("Importar extrato");
      await p.locator("dialog[open] input[type=file]").setInputFiles({
        name: "extrato.pdf",
        mimeType: "application/pdf",
        buffer: pdf,
      });
      await click("Abrir em Movimentações");
      await p
        .getByText(/Banco sugerido|PDF sem|Não encontrei|worker|invalid/i)
        .first()
        .waitFor()
        .catch(async () =>
          console.log(await p.locator("dialog[open]").innerText()),
        );
      console.log((await p.locator("dialog[open]").innerText()).slice(0, 300));
      assert.equal(await field("account").inputValue(), "1");
      assert.equal(
        await p.getByLabel("Categoria de FARMACIA").inputValue(),
        "Saúde",
      );
      assert.equal(
        await p.getByLabel("Categoria de NETFLIX").inputValue(),
        "Lazer",
      );
      await p.getByText("Conferi a conta de destino e os valores").click();
      await click("Importar selecionados");
      await p.getByText("FARMACIA", { exact: true }).waitFor();
      assert.deepEqual(
        (await data()).entries.slice(0, 2).map((e) => e.amount),
        [-3255, -4490],
      );
      await click("Só importados");
      await click("Mover para conta");
      await p.getByLabel("Conta de destino").selectOption("2");
      await click("Confirmar mudança");
      await p.locator("dialog[open]").waitFor({ state: "hidden" });
      assert.equal((await data()).entries[0].account, "2");
      await click("Só importados");
      await click("Excluir selecionados");
      await click("Cancelar");
      assert.equal((await data()).entries.length, 50);
      await click("Excluir selecionados");
      await click("Confirmar exclusão");
      await p.locator("dialog[open]").waitFor({ state: "hidden" });
      assert.equal((await data()).entries.length, 48);
      // Add a refund outside the visible month, like an imported purchase refunded later.
      await p.evaluate(() => {
        const d = JSON.parse(localStorage.getItem("finelo:demo:v1"));
        const purchase = d.entries.find((e) => e.amount < 0);
        const another = d.entries.find(
          (e) => e.id !== purchase.id && e.amount < 0,
        );
        purchase.origin = another.origin = "import";
        d.entries.push({
          ...purchase,
          id: "refund",
          name: "Estorno externo",
          origin: "manual",
          amount: 10,
          date: "2099-01-01",
          refund: purchase.id,
          account: "1",
        });
        localStorage.setItem("finelo:demo:v1", JSON.stringify(d));
      });
      await p.reload();
      await click("Explorar demonstração");
      await tab("Movimentações");
      await click("Só importados");
      await click("Mover para conta");
      await p.getByText(/O estorno fora da seleção/).waitFor();
      await p.getByLabel("Conta de destino").selectOption("2");
      await click("Confirmar mudança");
      await p.locator("dialog[open]").waitFor({ state: "hidden" });
      const moved = await data();
      assert.equal(moved.entries.at(-1).account, "1");
      assert.equal(
        moved.entries.find((x) => x.id === moved.entries.at(-1).refund).account,
        "2",
      );
      await click("Só importados");
      await click("Excluir selecionados");
      assert.equal(await btn("Confirmar exclusão").isDisabled(), true);
      await p.getByLabel(/Manter as despesas/).check();
      await click("Confirmar exclusão");
      await p.locator("dialog[open]").waitFor({ state: "hidden" });
      assert.equal((await data()).entries.length, 48);
      await click("Só importados");
      await click("Excluir selecionados");
      assert.equal(await btn("Confirmar exclusão").isDisabled(), true);
      await p.getByLabel(/Excluir também os estornos/).check();
      await click("Confirmar exclusão de 2 registros");
      await p.locator("dialog[open]").waitFor({ state: "hidden" });
      assert.equal((await data()).entries.length, 46);
      await tab("Metas");
      await click("Nova meta");
      await field("name").fill("Férias");
      await field("amount").pressSequentially("10000");
      assert.equal(await field("amount").inputValue(), "100,00");
      await click("+ Adicionar tarefa");
      await p.getByLabel("Tarefa 1", { exact: true }).fill("Comprar passagem");
      await p.getByLabel("Prazo da tarefa 1").fill("2028-01-15");
      await field("deadline").fill("2028-01-19");
      await click("Salvar");
      await click("Férias");
      await field("amount").fill("");
      await field("amount").pressSequentially("110000");
      assert.equal(await field("amount").inputValue(), "1.100,00");
      await p.getByLabel("Concluir tarefa 1").check();
      await click("Salvar");
      await click("Férias");
      await p.getByText(/100,00.*→.*1\.100,00/).waitFor();
      assert.equal(await p.getByLabel("Concluir tarefa 1").isChecked(), true);
      assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
      console.log(
        "OK PDF, banco, categorias, seleção, mover, exclusão, tarefas, máscara e histórico",
        width,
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
