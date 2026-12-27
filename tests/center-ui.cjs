const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: process.env.CHROME_CHANNEL });
  try {
    for (const width of [1366, 390, 320]) {
      const p = await b.newPage({
        viewport: { width, height: 900 },
        colorScheme: width === 390 ? "dark" : "light",
      });
      p.setDefaultTimeout(8500);
      const click = (name) =>
        p.getByRole("button", { name, exact: true }).click();
      const check = async () =>
        assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
      const enter = async () => {
        await click("Explorar demonstração");
        if (width < 961) await click("Menu");
        await click("Cartões");
        await click("Mês a mês");
        await p.locator("button.yearRow").nth(11).click();
      };
      await p.goto(process.env.FINELO_URL || "http://127.0.0.1:3000/");
      await p.evaluate(() => {
        const year = new Date().getFullYear();
        const date = year + "-12-04",
          due = year + "-12-12";
        const d = {
          name: "Ana",
          user: "demo",
          group: "demo",
          accounts: [
            {
              id: "a",
              name: "Banco",
              owner: "demo",
              opening: 0,
              date: "2020-01-01",
            },
          ],
          cards: [
            { id: "c", name: "Cartão", owner: "demo", due: 12, limit: 0 },
          ],
          entries: [],
          lines: [],
          goals: [],
          categories: {},
        };
        for (const amount of [-1200, -1200, -3500])
          d.entries.push({
            id: "e" + d.entries.length,
            amount,
            account: "a",
            state: "posted",
            date,
            name: "Pagamento de fatura",
            category: "Cartão",
          });
        for (const [name, amount, kind] of [
          ["Loja virtual", -10132, "purchase"],
          ["Estorno de compra (teste)", 10132, "refund"],
          ["Café", -3500, "purchase"],
          ["Café", -3500, "purchase"],
          ["Recebimento de pagamento", 1200, "payment"],
        ])
          d.lines.push({
            id: "l" + d.lines.length,
            date,
            due,
            amount,
            kind,
            card: "c",
            category: "Outros",
            name,
            position: 1,
            count: name === "Loja virtual" ? 3 : 1,
          });
        localStorage.setItem("finelo:demo:v1", JSON.stringify(d));
      });
      await enter();
      const stats = () => p.locator(".flowStats b").allTextContents();
      assert.ok((await stats())[1].includes("171,32")); // Unlinked credit only affects the invoice balance.
      assert.ok((await stats())[2].includes("70,00"));
      await click("Central de Conciliação");
      await check();
      await p.getByLabel("Débito bancário").selectOption("e0");
      await click("Confirmar débito");
      await p.getByText(/Débito conciliado/).waitFor();
      await p.getByLabel("Fatura de destino").selectOption({ index: 1 });
      await click("Confirmar fatura");
      await p.getByText(/Abate a fatura de/).waitFor();
      await click("Estornos · 1");
      await p.getByLabel("Compra ou parcela").selectOption("l0");
      await click("Confirmar compra");
      await p.getByText(/Abate .*Loja virtual.*Parcela 1/).waitFor();
      await check();
      await click("Duplicidades · 1");
      await click("Marcar para contestação");
      await p.getByText("Conferir com o banco", { exact: true }).waitFor();
      await check();
      await click("Débitos sem par · 2");
      await check();
      await p.reload();
      await enter();
      assert.ok((await stats())[1].includes("70,00"));
      assert.ok((await stats())[2].includes("58,00"));
      await click("Central de Conciliação");
      await click("Histórico · 4");
      await check();
      await click("Pagamentos · 1");
      await p.getByText(/Pagamento antecipado/).waitFor();
      await click("Desfazer decisão · Fatura de destino");
      await click("Desfazer decisão · Débito bancário");
      await click("Estornos · 1");
      await click("Desfazer decisão · Compra ou parcela");
      await click("Duplicidades · 1");
      await click("Desfazer decisão");
      await click("Histórico · 8");
      await check();
      await click("Faturas");
      assert.ok((await stats())[2].includes("70,00"));
      assert.equal(
        await p.evaluate(
          () =>
            Object.keys(
              JSON.parse(localStorage.getItem("finelo:demo:v1")).cardReview,
            ).length,
        ),
        0,
      );
      console.log(
        "OK",
        width,
        "Central, estorno parcelado, débito, quitação parcial, contestação e desfazer",
      );
      await p.close();
    }
  } finally {
    await b.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
