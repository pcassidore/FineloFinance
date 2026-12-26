const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL,
    headless: true,
  });
  try {
    for (const width of [1366, 390, 320]) {
      const p = await browser.newPage({
        viewport: { width, height: 880 },
        locale: "pt-BR",
      });
      p.setDefaultTimeout(7500);
      const btn = (name) => p.getByRole("button", { name, exact: true });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(process.env.FINELO_URL || "http://127.0.0.1:3000/");
      async function enterDemo() {
        await p.locator(".auth,.shell").first().waitFor();
        if (await p.locator(".auth").isVisible())
          await btn("Explorar demonstração").click();
      }
      await enterDemo();
      await btn("Novo lançamento").waitFor();
      await p.evaluate(() => document.fonts.ready);

      console.log(
        width,
        await p.locator(".total b").allTextContents(),
        await p.evaluate(() => document.body.scrollWidth),
      );
      assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
      const total = () => p.locator(".total0 b").innerText();
      const before = await total();
      await btn("Novo lançamento").click();
      await p.locator("[name=name]").fill("Café");
      await p.locator("[name=amount]").fill("12,50");
      await btn("Salvar").click();
      await p.getByText("Café").waitFor();
      const after = await total();
      assert.notEqual(after, before);
      await p.reload();
      await enterDemo();
      await p.getByText("Café").waitFor();
      assert.equal(await total(), after);
      await btn("Mês anterior").click();
      await btn("Próximo mês").click();
      await btn("Ocultar valores").click();
      assert.match(await total(), /••/);
      await btn("Mostrar valores").click();
      await p.locator(".demo").click();
      await btn("Criar uma conta").click();
      await p.locator("input[name=name]").waitFor();

      await btn("Voltar para o login").click();
      await btn("Explorar demonstração").click();
      if (width < 961) await btn("Menu").click();
      await btn("Metas").click();
      await btn("Nova meta").click();
      await p.locator("[name=name]").fill("Viagem");
      await p.locator("[name=amount]").fill("500");
      await btn("Salvar").click();
      await p.getByText("Viagem", { exact: true }).waitFor();
      if (width < 961) await btn("Menu").click();
      await btn("Casal").click();
      await p.getByText("Finanças a dois").waitFor();
      assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
      assert.equal(await p.locator('input[type="email"]').count(), 0);
      await p.locator(".couple").getByRole("button").click();
      await btn("Entrar").waitFor();
      assert.deepEqual(errors, []);
      console.log("OK", width);
      await p.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
