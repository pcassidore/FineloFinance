// Authenticated UI path on the isolated test server. Block all real external requests.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: process.env.CHROME_CHANNEL });
  try {
    const page = await b.newPage();
    page.setDefaultTimeout(12000);
    const user = { id: "test", display_name: "Ana", email: "ana@example.org" };
    const prefs = { "cardReview:g": { "duplicate:past": "valid" } };
    const amounts = [149466, 3599, 149470];
    let writes = 0;
    await page.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.hostname === "127.0.0.1") return route.continue();
      if (url.hostname !== "finelo-test.invalid") return route.abort();
      const path = url.pathname.split("/").pop();
      let result = [];
      switch (path) {
        case "token":
          result = {
            user,
            expires_in: 3600,
            access_token: "fixture",
            refresh_token: "fixture",
            token_type: "bearer",
          };
          break;
        case "user":
          result = user;
          break;
        case "users":
          result = [user];
          break;
        case "user_preferences":
          result = req.headers().accept?.includes("object")
            ? { preferences: prefs }
            : [{ preferences: prefs }];
          break;
        case "financial_groups":
          result = [{ id: "g", created_by: user.id, name: "Grupo" }];
          break;
        case "group_members":
          result = [{ user_id: user.id, users: user }];
          break;
        case "credit_cards":
          result = [
            {
              id: "c",
              owner_id: user.id,
              name: "Cartão",
              due_day: 12,
              automatic_closing: true,
              base_limit: 0,
            },
          ];
          break;
        case "card_invoices":
          result = [{ id: "i", due_date: "2026-12-12" }];
          break;
        case "card_purchases":
          result = amounts.map((n, i) => ({
            id: String(i),
            description: i === 2 ? "Pagamento recebido" : "Compra",
            purchased_on: i === 1 ? "2026-12-05" : "2026-12-04",
            is_credit: i === 2,
            line_kind: i === 2 ? "payment" : "purchase",
            installment_count: 1,
          }));
          break;
        case "installments":
          result = amounts.map((n, i) => ({
            id: "l" + i,
            card_id: "c",
            invoice_id: "i",
            purchase_id: String(i),
            position: 1,
            amount: n / 100,
          }));
          break;
        case "confirm_card_review": {
          const { item, action_name, choice, expected, receipt } =
            req.postDataJSON();
          assert.equal(item, "l2");
          assert.equal(action_name, "invoice");
          assert.equal(choice, "2026-12-12");
          assert.equal(expected, null);
          result = receipt;
          if (++writes > 1) {
            prefs["cardReview:g"]["invoice:l2"] = choice;
            prefs["cardHistory:g"] = [
              {
                key: "invoice:l2",
                value: choice,
                receipt,
                at: new Date().toISOString(),
                previous: null,
              },
            ];
          }
          break;
        }
      }
      await route.fulfill({
        json: result,
        headers: {
          "access-control-allow-origin": "*",
          "content-range": Array.isArray(result) ? "0-0/" + result.length : "*",
        },
      });
    });
    await page.goto("http://127.0.0.1:3214/");
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    await page.locator("[name=email]").fill(user.email);
    await page.locator("[name=password]").fill("fixture123");
    await click("Entrar");
    const open = async () => {
      await click("Cartões");
      await click("Central de Conciliação");
    };
    await open();
    const box = page.locator(".advance");
    await box.waitFor();
    assert.match(await box.innerText(), /Provável pagamento antecipado/);
    for (const number of ["1.494,66", "0,04", "35,99", "35,95"])
      assert.ok((await box.innerText()).includes(number));
    await click("Confirmar fatura");
    await page.getByText("Não verificado", { exact: true }).waitFor();
    assert.equal(await page.getByText(/Gravação verificada/).count(), 0);
    await click("Confirmar fatura");
    await page.getByText(/Gravação verificada no Supabase/).waitFor();
    await page.reload();
    await open();
    await page.getByText("Confirmado", { exact: true }).waitFor();
    await click("Histórico · 1");
    await page.getByText(/Fatura de 12.12.2026/).waitFor();
    assert.equal(writes, 2);
    console.log(
      "OK sessão simulada, leitura divergente, nova tentativa, histórico persistente e pagamento antecipado",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
