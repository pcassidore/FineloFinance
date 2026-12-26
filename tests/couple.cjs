// Teste de interface. As regras de autorização reais são exercitadas em database.mjs.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
async function run() {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL,
  });
  let pending = false,
    accepted = false;
  const users = ["Ana", "Bia"].map((display_name, index) => ({
    id: String(index),
    display_name,
    email: display_name.toLowerCase() + "@example.org",
  }));
  const groups = users.map((u) => ({
    id: "group" + u.id,
    created_by: u.id,
    name: "Grupo " + u.display_name,
  }));
  try {
    async function session(index) {
      const user = users[index],
        p = await browser.newPage({
          viewport: { width: index ? 390 : 1280, height: 860 },
        });
      p.setDefaultTimeout(12000);
      p.on("dialog", (d) => d.accept());
      p.on("pageerror", console.error);
      await p.route("**/*", (route) => {
        const host = new URL(route.request().url()).hostname;
        return ["127.0.0.1", "localhost"].includes(host)
          ? route.continue()
          : route.abort();
      });
      await p.route("https://finelo-test.invalid/**", async (route) => {
        const req = route.request(),
          url = new URL(req.url()),
          path = url.pathname.split("/").pop();
        let result = [];
        const body = req.postData() ? req.postDataJSON() : {};
        switch (path) {
          case "token":
            result = {
              user,
              expires_in: 3600,
              access_token: "testtoken",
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
          case "financial_groups":
            result = accepted && index ? groups : [groups[index]];
            break;
          case "group_members":
            result = (
              accepted && url.searchParams.get("group_id") === "eq.group0"
                ? users
                : [user]
            ).map((users) => ({ user_id: users.id, users }));
            break;
          case "list_couple_invites":
            result = pending
              ? [
                  {
                    invite_id: "test",
                    sent: !index,
                    group_id: "group0",
                    creator: "Ana",
                    group_name: "Grupo Ana",
                    email: users[1].email,
                    expires_at: "2030-01-01",
                  },
                ]
              : [];
            break;
          case "invite_partner":
            assert.equal(body.address, users[1].email);
            pending = true;
            break;
          case "respond_couple_invite":
            assert.equal(body.invitation, "test");
            accepted = body.accept;
            pending = false;
            result = "group0";
            break;
          case "revoke_group_member":
            assert.equal(body.target, "1");
            accepted = false;
            break;
        }
        await route.fulfill({
          json: result,
          headers: {
            "access-control-allow-origin": "*",
            "content-range": Array.isArray(result)
              ? "0-0/" + result.length
              : "*",
          },
        });
      });
      await p.goto(process.env.FINELO_URL || "http://127.0.0.1:3214/", {
        timeout: 90000,
      });
      const btn = (name) => p.getByRole("button", { name, exact: true });
      await p.locator("[name=email]").fill(user.email);
      await p.locator("[name=password]").fill("ficticio123");
      assert.ok(
        await btn("Entrar").isEnabled(),
        "Use o servidor com as variáveis fictícias",
      );
      await btn("Entrar").click();
      if (index) await btn("Menu").click();
      await btn("Casal").click();
      return { p, btn };
    }
    const a = await session(0);
    await a.p.locator("input[type=email]").fill(users[1].email);
    await a.btn("Criar convite").click();
    await a.btn("Cancelar convite").waitFor();
    const b = await session(1);
    await b.btn("Aceitar convite").click();
    await b.p.getByText("Grupo do casal", { exact: true }).waitFor();
    assert.equal(await b.p.locator("select").inputValue(), "group0");
    assert.equal(await b.p.evaluate(() => document.body.scrollWidth), 390);
    await b.p.reload();
    await b.p.getByText("Grupo do casal", { exact: true }).waitFor();
    await a.btn("Atualizar").click();
    await a.btn("Remover acesso").click();
    await a.btn("Criar convite").waitFor();
    assert.equal(accepted, false);
    await b.p.reload();
    await b.p.getByText("Meu grupo", { exact: true }).waitFor();
    console.log(
      "OK duas sessões simuladas, convite, aceite, persistência e revogação",
    );
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
