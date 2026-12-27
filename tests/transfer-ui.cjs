const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL,
  });
  try {
    for (const width of [1366, 390, 320]) {
      const p = await browser.newPage({
        viewport: { width, height: 850 },
        colorScheme: width === 390 ? "dark" : "light",
      });
      p.setDefaultTimeout(8000);
      const click = (name) =>
        p.getByRole("button", { name, exact: true }).click();
      const bank = async () => {
        if (width < 961) await click("Menu");
        await click("Movimentações");
      };
      const check = async () =>
        assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
      await p.goto(process.env.FINELO_URL || "http://127.0.0.1:3000");
      await click("Explorar demonstração");
      await p.locator(".summary").waitFor();
      await p.evaluate(() => {
        const k = "finelo:demo:v1",
          d = {
            name: "Ana",
            user: "demo",
            group: "demo",
            accounts: ["Nubank", "Itaú"].map((name, i) => ({
              name,
              id: String(i),
              owner: "demo",
              date: "2020-01-01",
              opening: 0,
            })),
            categories: {},
            goals: [],
          };
        d.personal = { fullName: "Ana Silva" };
        const row = (id, name, amount, account = "1") => ({
          id,
          name,
          amount,
          account,
          date: new Date().toLocaleDateString("sv-SE"),
          category: "Outros",
          origin: "import",
          shared: false,
        });
        d.entries = [
          row("s", "Salário", 500000),
          row("e", "Aluguel", -150000),
          row("a", "Pix enviado Ana Silva", -300000),
          row("b", "Transferência recebida pelo Pix - Ana Silva", 300000, "0"),
          row("c", "Pix enviado Ana S", -50000),
          row("d", "Pix recebido Ana Silva", 50000, "0"),
        ];
        localStorage.setItem(k, JSON.stringify(d));
      });
      const reload = async () => {
        await p.reload();
        await click("Explorar demonstração");
        await p.locator(".summary").waitFor();
      };
      await reload();
      assert.match(await p.locator(".summary").innerText(), /5\.500,00/);
      await bank();
      await click("Entre contas (1)");
      await check();
      await click("Sim, entre minhas contas");
      await p.getByText("Nome confirmado").waitFor();
      assert.match(
        await p.locator(".transferPanel h2").innerText(),
        /3\.500,00/,
      );
      await click("Consolidado");
      const flows = () => p.locator(".flowStats").innerText();
      assert.match(await flows(), /5\.000,00/);
      assert.match(await flows(), /1\.500,00/);
      await click("Fluxo bruto");
      assert.match(await flows(), /8\.500,00/);
      assert.match(await flows(), /5\.000,00/);
      await check();
      await reload();
      assert.match(await p.locator(".summary").innerText(), /1\.500,00/);
      await bank();
      await click("Entre contas");
      await click("Desfazer decisão");
      await click("Não, manter no consolidado");
      await p.getByText("Mantida no consolidado").waitFor();
      await click("Consolidado");
      assert.match(await flows(), /5\.500,00/);
      console.log(
        "OK",
        width,
        "saldo, fluxo bruto, confirmação, persistência, desfazer e rejeitar",
      );
      await p.close();
    }
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
