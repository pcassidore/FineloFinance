const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL,
  });
  try {
    for (const width of [1280, 390, 320]) {
      const p = await browser.newPage({
        viewport: { width, height: 850 },
        colorScheme: width === 390 ? "dark" : "light",
      });
      p.setDefaultTimeout(8500);
      p.on("pageerror", (err) => console.error(err.message));
      const btn = (name) => p.getByRole("button", { name, exact: true }),
        click = (name) => btn(name).click();
      const field = (name) => p.locator("dialog[open] [name=" + name + "]");
      const tab = async (name) => {
        if (width < 961) await click("Menu");
        await click(name);
      };
      const save = async () => {
        await click("Salvar");
        await p.locator("dialog[open]").waitFor({ state: "hidden" });
      };
      const check = async () =>
        assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
      const data = () =>
        p.evaluate(() => JSON.parse(localStorage.getItem("finelo:demo:v1")));
      await p.goto(process.env.FINELO_URL || "http://127.0.0.1:3000/");
      await click("Explorar demonstração");
      await tab("Contas");
      await click("Nova conta");
      await field("name").fill("Conta teste");
      await field("amount").fill("-1.234,56");
      await field("digits").fill("0021");
      await save();
      await check();
      const a = (await data()).accounts.at(-1);
      assert.equal(a.opening, -123456);
      await p
        .locator("article")
        .filter({ hasText: "Conta teste" })
        .getByText("Ver extrato", { exact: false })
        .click();
      await click("Novo lançamento");
      await field("name").fill("Energia");
      await field("amount").fill("80,10");
      await field("state").selectOption("planned");
      await field("category").selectOption("new");
      await field("custom").fill("Luz");
      await field("parent").selectOption("Moradia");
      await save();
      await p.getByText("Energia", { exact: true }).waitFor();
      assert.equal((await data()).entries[0].state, "planned");
      await click("Editar Energia");
      await field("state").selectOption("posted");
      await save();
      await click("Estornar");
      await field("amount").fill("40");
      await save();
      let entries = (await data()).entries;
      assert.equal(entries[0].refund, entries[1].id);
      await click("Novo lançamento");
      await field("kind").selectOption("transfer");
      await field("destination").selectOption("0");
      await field("amount").fill("150");
      await save();
      entries = (await data()).entries;
      assert.equal(entries[0].amount + entries[1].amount, 0);
      await check();
      await click("Importar extrato");
      await p.locator("dialog[open] input[type=file]").setInputFiles({
        name: "teste.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          "Data;Descrição;Valor\n" +
            [
              "Pix;90,30",
              "Loja A;-90,30",
              "Loja B;-90,30",
              "Loja A;90,30",
              "Loja A;-90,30",
            ]
              .map((v) => a.date + ";" + v)
              .join("\n"),
        ),
      });
      await click("Abrir em Movimentações");
      const boxes = p.locator("dialog .previewLine input[type=checkbox]");
      await boxes.first().waitFor();
      assert.equal(await p.locator("dialog .duplicateWarning").count(), 1);
      for (let i = 1; i < 5; i++) {
        assert.ok(await boxes.nth(i).isChecked());
        await boxes.nth(i).uncheck();
      }
      await click("Importar selecionados");
      await p.getByText("Pix", { exact: true }).waitFor();
      assert.equal((await data()).entries[0].amount, 9030);
      await click("Editar Pix");
      await click("Excluir");
      await click("Confirmar exclusão");
      await p.getByText("Pix", { exact: true }).waitFor({ state: "hidden" });
      await check();
      console.log(
        "OK",
        width,
        "conta, extrato, previsão, pagamento, estorno, transferência, importação e exclusão",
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
