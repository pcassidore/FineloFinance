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
      const years = async () => {
        await click("Mês a mês");
        assert.equal(await p.locator("button.yearRow").count(), 12);
        await check();
        await click("Ano inteiro");
        await check();
        await p.locator("button.yearRow").nth(10).click();
        assert.equal(
          await p
            .locator(".periodSwitch button")
            .first()
            .getAttribute("aria-pressed"),
          "true",
        );
      };
      await years();
      await tab("Movimentações");
      await years();
      await p.locator(".summaryLink").click();
      await p.getByText("Maior gasto individual", { exact: false }).waitFor();
      await check();
      await click("Fechar resumo");
      const raw =
        "<OFX><CREDITCARDMSGSRSV1><CCSTMTRS><STMTTRN><DTPOSTED>20261008<TRNAMT>0.00<STMTTRN><DTPOSTED>20261008<TRNAMT>-32.55<FITID>ABC<MEMO>Loja 2/3";
      await click("Importar extrato");
      await file(raw);
      await click("Fechar importação");
      await click("Importar extrato");
      await file(raw);
      await click("Abrir em Cartões");
      await field("due").fill("12");
      assert.equal(await field("boundary").inputValue(), "next");
      await click("Salvar cartão");
      await p.getByText(/1 zerados ignorados/).waitFor();
      await p.getByText(/Conf.*cartão, os valores/).click();
      await click("Importar selecionados");
      await p.getByText("Loja 2/3", { exact: true }).waitFor();
      assert.equal((await snap()).lines[0].due, "2026-12-12");
      assert.equal((await snap()).entries.length, 48);
      await years();
      await click("Nova compra");
      await field("name").fill("Compra teste");
      await field("amount").fill("100,00");
      await field("parts").fill("3");
      await field("date").fill("2026-12-05");
      await p.getByText(/Primeira fatura · 12.01.2027/).waitFor();
      await field("date").fill("2026-10-08");
      await p.getByText(/Primeira fatura · 12.11.2026/).waitFor();
      await click("Salvar compra");
      await p.getByText("Compra teste", { exact: true }).waitFor();
      assert.equal((await snap()).lines.length, 4);
      await click("Limites e projeções");
      await p.getByText("Parcelas após a fatura atual").waitFor();
      await p.getByText(/Total de parcelas em aberto/).waitFor();
      await click("Informar limite");
      await p.getByLabel("Limite total (R$)").fill("1.500,00");
      await check();
      await click("Salvar limite");
      await p.getByText("Editar limite").waitFor();
      assert.equal((await snap()).cards[0].limit, 150000);
      await click("Conciliação de limites");
      await p.getByText("Ler limite adicional de um PDF").click();
      const content =
        "BT /F1 12 Tf 20 720 Td (Utilizado Disponivel) Tj 0 -20 Td (Limite adicional de NuPay) Tj 250 0 Td (R$ 123,45) Tj 100 0 Td (R$ 0,00) Tj -350 0 Td (Limite adicional de pix e boleto) Tj 245 0 Td (R$ 215,00) Tj 100 0 Td (R$ 500,00) Tj ET";
      const objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        "<< /Length " +
          content.length +
          " >>\nstream\n" +
          content +
          "\nendstream",
      ];
      let pdf = "%PDF-1.4\n",
        xref = "xref\n0 6\n0000000000 65535 f \n";
      objects.forEach((obj, i) => {
        xref += String(pdf.length).padStart(10, "0") + " 00000 n \n";
        pdf += i + 1 + " 0 obj\n" + obj + "\nendobj\n";
      });
      pdf +=
        xref +
        "trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n" +
        pdf.length +
        "\n%%EOF";
      await p.getByLabel("PDF da fatura").setInputFiles({
        name: "teste.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(pdf),
      });
      await click("Comparar uso de Pix e boleto");
      assert.equal(await p.getByLabel("Valor no banco").inputValue(), "215,00");
      await click("Comparar uso de NuPay");
      assert.equal(await p.getByLabel("Valor no banco").inputValue(), "123,45");
      assert.equal(
        await p.locator(".limitCenter select").first().inputValue(),
        "nupay",
      );
      await p.locator(".limitCenter select").first().selectOption("main");
      await p.getByLabel("Valor no banco").fill("600,00");
      await click("Registrar conferência");
      await p.getByText("Registro salvo no histórico.").waitFor();
      await p.getByText("Dividir compra entre limites").click();
      await p.getByLabel("Compra ou parcela").selectOption({ index: 1 });
      await p.getByLabel("Adicional NuPay").fill("5,00");
      await check();
      await click("Salvar divisão");
      assert.equal((await snap()).cards[0].history[0].reported, 500);
      await p.getByLabel("Compra ou parcela").selectOption({ index: 1 });
      await click("Restaurar regra automática");
      assert.equal((await snap()).cards[0].history.length, 3);
      await click("Limites e projeções");
      await p.getByLabel("Horizonte").selectOption("12");
      await p.getByText("Limite por loja no NuPay").click();
      const shop = p.getByLabel("iFood · limite adicional");
      assert.ok(await shop.isChecked());
      await shop.uncheck();
      assert.ok(!(await shop.isChecked()));
      await shop.check();
      await p.getByText("Limite por loja no NuPay").click();
      assert.equal(
        await p.locator(".projection details:has(.limitTrack) summary").count(),
        12,
      );
      await p
        .locator(".projection details:has(.limitTrack) summary")
        .first()
        .click();
      await check();
      await click("Faturas");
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
      const pay = row("Recebimento de pagamento", "5.00", "pay");
      await click("Importar fatura");
      await file(
        "<OFX><CCSTMTRS>" +
          row("Mercado", "-50.00", "m") +
          row("Mercado", "50.00", "r") +
          pay +
          pay,
      );
      await p.getByText(/Conf.*cartão, os valores/).click();
      assert.equal(
        await p.getByLabel("Tipo de Recebimento de pagamento").count(),
        2,
      );
      assert.equal(await p.locator("dialog .duplicateWarning").count(), 2);
      assert.equal(
        await p.locator("dialog input[type=checkbox]:not(:checked)").count(),
        0,
      );
      await click("Importar selecionados");
      await p.getByText("Compra estornada", { exact: false }).waitFor();
      assert.equal(await p.locator(".movement s").count(), 2);
      const dueStats = await p.locator(".flowStats b").allTextContents();
      assert.ok(dueStats[1].includes("33,33") && dueStats[2].includes("33,33"));
      await click("Mês anterior");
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
      assert.ok(totals[1].includes("0,00"));
      assert.ok(totals[2].includes("0,00"));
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
      await p.evaluate(() => {
        const d = JSON.parse(localStorage.getItem("finelo:demo:v1"));
        const date = d.entries[0].date;
        const account = d.accounts.find((a) => a.owner === d.user).id;
        d.entries = [
          {
            ...d.entries[0],
            account,
            amount: -8000,
            name: "Pagamento de fatura Nubank",
            category: "Cartão",
          },
        ];
        const line = {
          ...d.lines[0],
          date,
          due: date,
          amount: -8000,
          kind: "purchase",
          name: "Café",
        };
        d.lines = [
          line,
          {
            ...line,
            id: "pay",
            amount: 8000,
            name: "Recebimento de pagamento",
            kind: "payment",
          },
        ];
        localStorage.setItem("finelo:demo:v1", JSON.stringify(d));
      });
      await p.reload();
      await click("Explorar demonstração");
      await p.getByText("Consumo sem dupla contagem").waitFor();
      assert.ok((await p.locator(".summary").innerText()).includes("80,00"));
      assert.ok(
        (
          await p
            .getByText("Consumo sem dupla contagem")
            .locator("..")
            .innerText()
        ).includes("80,00"),
      );
      await tab("Movimentações");
      await p.getByText(/Conciliado com Nubank/).waitFor();
      await tab("Cartões");
      await p.getByText(/Conciliado com /).waitFor();
      assert.ok(
        (await p.locator(".flowStats b").last().innerText()).includes("0,00"),
      );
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
