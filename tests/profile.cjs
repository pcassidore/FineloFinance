const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
async function run() {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL,
  });
  try {
    for (const width of [1366, 390, 320]) {
      const p = await browser.newPage({
        viewport: { width, height: 900 },
        colorScheme: "dark",
        locale: "pt-BR",
      });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(8000);
      const btn = (name) => p.getByRole("button", { name, exact: true });
      const checkTheme = async (theme) =>
        p.locator("html[data-theme=" + theme + "]").waitFor();
      const fit = async () =>
        assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
      const snap = async (name) => {
        if (!process.env.FINELO_PREVIEW) return;
        await p.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all(
            document.getAnimations().map((a) => a.finished.catch(() => {})),
          );
        });
        await p.screenshot({
          path: path.join(
            process.env.FINELO_PREVIEW,
            name + "-" + width + ".png",
          ),
          fullPage: true,
        });
      };
      async function demo() {
        await p.locator(".auth,.shell").first().waitFor();
        if (await p.locator(".auth").isVisible())
          await btn("Explorar demonstração").click();
        await btn("Abrir perfil").waitFor();
      }
      await p.goto(process.env.FINELO_URL || "http://localhost:3000/");
      await demo();
      await checkTheme("dark");
      await fit();
      assert.match(
        await p
          .locator(".plot svg")
          .evaluate((e) => getComputedStyle(e).animationName),
        /reveal/,
      );
      await snap("finelo-escuro");
      await btn("Mês anterior").click();
      await btn("Próximo mês").click();
      await p.emulateMedia({ colorScheme: "light" });
      await checkTheme("light");
      await btn("Abrir perfil").click();
      await btn("Escuro").click();
      await checkTheme("dark");
      await fit();
      await p.getByLabel("Nome de exibição").fill("Pat");
      await p.getByLabel("Nome completo").fill("Patrick Exemplo");
      await p.getByLabel("Pronomes").fill("Ele/dele");
      const file = p.locator("input[type=file]");
      await file.setInputFiles({
        name: "bad.png",
        mimeType: "image/png",
        buffer: Buffer.from("bad"),
      });
      await p.getByText(/Escolha uma imagem/).waitFor();
      await file.setInputFiles("app/icon.png");
      await btn("Remover").waitFor();
      await btn("Salvar alterações").click();
      await p.getByText("Perfil atualizado.").waitFor();
      await fit();
      await snap("finelo-perfil");
      await p.reload();
      await demo();
      await checkTheme("dark");
      await btn("Abrir perfil").click();
      assert.equal(await p.getByLabel("Pronomes").inputValue(), "Ele/dele");
      assert.equal(await p.getByLabel("Nome de exibição").inputValue(), "Pat");
      assert.equal(
        await p.locator(".upload img").evaluate((e) => e.naturalWidth),
        256,
      );
      await btn("Remover").click();
      await btn("Salvar alterações").click();
      await btn("Adicionar foto").waitFor();
      await btn("Claro").click();
      await checkTheme("light");
      await btn("Sistema").click();
      await p.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
      await checkTheme("dark");
      if (width < 961) await btn("Menu").click();
      await btn("Visão geral").click();
      assert.equal(
        await p
          .locator(".plot svg")
          .evaluate((e) => getComputedStyle(e).animationName),
        "none",
      );
      assert.equal(await p.locator(".topAvatar img").count(), 0);
      assert.deepEqual(errors, []);
      console.log("OK temas, perfil, foto e animação", width);
      await p.close();
    }
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
