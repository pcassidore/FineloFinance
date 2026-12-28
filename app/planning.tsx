import { useState, type FormEvent } from "react";
import { forecast, limitSource, type Card } from "./cycle";
import {
  coverage,
  type settlement,
  type matchPayments,
  type cardAnalysis,
} from "./reconciliation";
import { client, dateKey, type Data } from "./finance";
import { parseMoney } from "./statement";
import "./planning.css";

type Props = {
  changeSource: (card: Card, merchant?: string, useExtra?: boolean) => void;
  savingShop: string;
  shopError: string;
  data: Data;
  visible: Card[];
  ledger: ReturnType<typeof settlement>;
  links: ReturnType<typeof matchPayments>;
  analysis: ReturnType<typeof cardAnalysis>;
  money: (v: number) => string;
  title: (id: string) => string;
  done: (next: Data) => Promise<void>;
  review: () => void;
  visit: (month: string) => void;
};
const monthName = (month: string) =>
  new Date(month + "-01T12:00:00Z").toLocaleDateString("pt-BR", {
    month: "short",
    year: "numeric",
  });
function LimitForm({
  card,
  data,
  done,
}: Pick<Props, "data" | "done"> & { card: Card }) {
  const [editing, edit] = useState(false),
    [error, warn] = useState(""),
    [busy, save] = useState(false);
  if (card.owner !== data.user) return null;
  if (!editing)
    return (
      <button className="link" onClick={() => edit(true)}>
        {card.limit ? "Editar limite" : "Informar limite"}
      </button>
    );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    warn("");
    save(true);
    try {
      const limit = parseMoney(
        String(new FormData(e.currentTarget).get("limit")),
      );
      if (limit <= 0) throw Error("Informe um limite maior que zero.");
      if (data.user !== "demo") {
        const result = await client!
          .from("credit_cards")
          .update({ base_limit: limit / 100 })
          .eq("id", card.id)
          .eq("group_id", data.group)
          .eq("owner_id", data.user)
          .eq("base_limit", card.limit / 100)
          .select("id")
          .single();
        if (result.error)
          throw Error(
            "Não foi possível alterar o limite. Atualize a página e confira o cartão.",
          );
      }
      await done({
        ...data,
        cards: data.cards?.map((c) => (c.id === card.id ? { ...c, limit } : c)),
      });
      edit(false);
    } catch (err) {
      warn(err instanceof Error ? err.message : "Confira o limite.");
    } finally {
      save(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <label>
        Limite total (R$)
        <input
          inputMode="decimal"
          required
          name="limit"
          defaultValue={
            card.limit ? (card.limit / 100).toFixed(2).replace(".", ",") : ""
          }
        />
      </label>
      <button className="primary" disabled={busy}>
        Salvar limite
      </button>
      <button
        type="button"
        className="link"
        disabled={busy}
        onClick={() => {
          edit(false);
          warn("");
        }}
      >
        Cancelar
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

export function Planning({
  changeSource,
  savingShop,
  shopError,
  data,
  visible,
  ledger,
  links,
  money,
  title,
  analysis,
  done,
  review,
  visit,
}: Props) {
  const today = dateKey();
  const [range, change] = useState(6);
  const history = coverage(data, visible, ledger, links);
  return (
    <div className="cardCenter projection">
      <header>
        <h2>Limites e projeções</h2>
        <label>
          Horizonte
          <select value={range} onChange={(e) => change(+e.target.value)}>
            <option value={3}>3 meses</option>
            <option value={6}>6 meses</option>
            <option value={12}>12 meses</option>
            <option value={0}>Até a última parcela</option>
          </select>
        </label>
      </header>
      <p>
        Posição de {today.split("-").reverse().join("/")}. As projeções começam
        no próximo vencimento e incluem apenas compras conhecidas. O limite
        estimado depende das faturas importadas e dos pagamentos conciliados.
      </p>
      {visible.map((card) => {
        const plan = forecast(
          card,
          ledger,
          analysis.net,
          today,
          analysis.matches,
        );
        const rows = plan.schedule.slice(
          0,
          range ||
            Math.max(
              1,
              plan.schedule.reduce(
                (last, r, i) => (r.registered || r.extra ? i + 1 : last),
                0,
              ),
            ),
        );
        const max = Math.max(1, ...rows.map((r) => r.pending));
        const pct = card.limit ? Math.round((100 * plan.used) / card.limit) : 0;
        return (
          <article key={card.id}>
            <header>
              <h3>
                {card.name} · {title(card.owner)}
              </h3>
              {money(0) !== money(100) && (
                <LimitForm {...{ card, data, done }} />
              )}
            </header>
            <div className="limitStats">
              <div>
                <small>Disponível estimado</small>
                <strong>
                  {card.limit
                    ? money(Math.max(0, plan.available))
                    : "Sem limite informado"}
                </strong>
                {card.limit > 0 && (
                  <small>
                    {plan.available < 0
                      ? "Excedido em " + money(-plan.available)
                      : "de " + money(card.limit)}
                  </small>
                )}
              </div>
              <div>
                <small>Limite principal comprometido</small>
                <strong>{money(plan.used)}</strong>
                <small>
                  {card.limit ? pct + "% do limite" : "Saldo em aberto"}
                </small>
              </div>
              <div>
                <small>Parcelas após a fatura atual</small>
                <strong>{money(plan.future)}</strong>
                <small>
                  A partir de {monthName(plan.schedule[1].due.slice(0, 7))} ·
                  até a última parcela
                </small>
              </div>
            </div>
            {card.limit > 0 && (
              <div className="limitTrack">
                <i
                  style={{
                    width: Math.min(100, (plan.used * 100) / card.limit) + "%",
                  }}
                />
              </div>
            )}
            {/\bnubank\b/i.test(card.name) && (
              <details>
                <summary>Limite por loja no NuPay</summary>
                <p>
                  Marque as lojas que usam o limite adicional. As demais usam o
                  principal. A regra inclui as parcelas e só vale para compras
                  identificadas como NuPay.
                </p>
                {["iFood", "Uber"].map((shop) => (
                  <label
                    key={shop}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      marginBlock: 10,
                    }}
                  >
                    <input
                      type="checkbox"
                      disabled={!!savingShop || card.owner !== data.user}
                      checked={limitSource(card, shop + " - NuPay") === "nupay"}
                      onChange={(e) =>
                        changeSource(card, shop.toLowerCase(), e.target.checked)
                      }
                    />
                    {shop} · limite adicional
                  </label>
                ))}
                {card.owner !== data.user ? (
                  <small>
                    Somente o titular pode alterar estas preferências pessoais.
                  </small>
                ) : (
                  <>
                    {shopError === card.id && (
                      <p role="alert">
                        Não foi possível confirmar a gravação. Recarregue e
                        confira a preferência.
                      </p>
                    )}
                    {savingShop === card.id ? (
                      <small role="status">Salvando preferências…</small>
                    ) : data.user === "demo" ? (
                      <small>Demonstração · salvo neste navegador.</small>
                    ) : data.cards?.find((c) => c.id === card.id)
                        ?.nuPayMerchants ? (
                      <small role="status">
                        Preferências salvas na sua conta.
                      </small>
                    ) : (
                      <button
                        className="secondary"
                        disabled={!!savingShop}
                        onClick={() => changeSource(card)}
                      >
                        Salvar preferências na conta
                      </button>
                    )}
                  </>
                )}
              </details>
            )}
            {plan.additional > 0 && (
              <div className="cardFigures">
                {plan.pixUsed > 0 && (
                  <span>
                    Pix no Crédito · limite adicional em uso
                    <b>{money(plan.pixUsed)}</b>
                  </span>
                )}
                {plan.nuPayUsed > 0 && (
                  <span>
                    NuPay · limite adicional em uso
                    <b>{money(plan.nuPayUsed)}</b>
                  </span>
                )}
                <span>
                  Total em aberto nas faturas e projeções
                  <b>{money(plan.used + plan.additional)}</b>
                </span>
                <small>
                  Esses valores entram nas faturas sem consumir o limite
                  principal. O saldo disponível dos limites adicionais é
                  desconhecido.
                </small>
                {plan.prorated && (
                  <small>
                    O pagamento parcial foi distribuído proporcionalmente entre
                    os limites para esta estimativa.
                  </small>
                )}
              </div>
            )}
            <div className="cardFigures">
              <span>
                Parcelas na fatura atual · vence em{" "}
                {plan.schedule[0].due.split("-").reverse().join("/")}
                <b>{money(plan.currentParts)}</b>
              </span>
              <span>
                Total de parcelas em aberto, incluindo a atual
                <b>{money(plan.currentParts + plan.future)}</b>
              </span>
            </div>
            {plan.schedule.some((r) => r.confirmed) && (
              <p>
                Parcelas conferidas com o banco ·{" "}
                {plan.schedule
                  .filter((r) => r.confirmed)
                  .map((r) => monthName(r.due.slice(0, 7)))
                  .join(", ")}
              </p>
            )}
            {plan.overdue > 0 && (
              <p>
                Há {money(plan.overdue)} em faturas vencidas sem quitação
                registrada. Confira os pagamentos.
              </p>
            )}
            {plan.gaps.length > 0 && (
              <p>
                Histórico de parcelas incompleto em{" "}
                {plan.gaps.map(monthName).join(", ")}. Importe as faturas para
                conferir.
              </p>
            )}
            <h3>Próximas faturas</h3>
            <p>
              Saldo a pagar após créditos e pagamentos. As barras mostram a
              parte registrada e a prevista para cada vencimento.
            </p>
            <div className="forecastKey">
              <span>Registrado</span>
              <span>Previsto</span>
            </div>
            {rows.map((r) => {
              const recorded = Math.max(0, r.posted - r.paid);
              const m = r.due.slice(0, 7);
              return (
                <details key={m}>
                  <summary>
                    <span>{r.due.split("-").reverse().join("/")}</span>
                    <span className="limitTrack">
                      <i style={{ width: (100 * recorded) / max + "%" }} />
                      <i
                        style={{
                          width: (100 * (r.pending - recorded)) / max + "%",
                        }}
                      />
                    </span>
                    <b>
                      {r.balance < 0
                        ? "Crédito " + money(-r.balance)
                        : r.registered || r.extra
                          ? money(r.pending)
                          : "Sem previsão"}
                    </b>
                  </summary>
                  <div className="cardFigures">
                    <span>
                      Compras menos créditos<b>{money(r.posted)}</b>
                    </span>
                    <span>
                      Pagamentos conciliados<b>{money(r.paid)}</b>
                    </span>
                    <span>
                      Parcelas já registradas nas compras<b>{money(r.parts)}</b>
                    </span>
                    <span>
                      {r.confirmed
                        ? "Parcelas informadas pelo banco"
                        : "Parcelas estimadas adicionais"}
                      <b>{money(r.extra)}</b>
                    </span>
                    {r.pixPending > 0 && (
                      <span>
                        Do saldo a pagar, Pix no Crédito
                        <b>{money(r.pixPending)}</b>
                      </span>
                    )}
                    {r.nuPayPending > 0 && (
                      <span>
                        Do saldo a pagar, NuPay no limite adicional
                        <b>{money(r.nuPayPending)}</b>
                      </span>
                    )}
                    {r.confirmed && (
                      <span>
                        Diferença sobre as estimativas abaixo
                        <b>{money(r.rounding)}</b>
                      </span>
                    )}
                    {r.estimates.map((x, i) => (
                      <span key={i}>
                        {x.name} · parcela {x.position}/{x.count}
                        <b>{money(x.amount)}</b>
                      </span>
                    ))}
                  </div>
                  <button className="link" onClick={() => visit(m)}>
                    Abrir faturas do mês
                  </button>
                </details>
              );
            })}
            {plan.estimated > 0 && (
              <p>
                As estimativas usam o último valor registrado. Totais informados
                pelo banco substituem a estimativa enquanto as parcelas
                previstas forem as mesmas. Uma parcela estornada interrompe a
                estimativa até outro lançamento. As estimativas não alteram a
                Visão Geral.
              </p>
            )}
          </article>
        );
      })}
      <article>
        <h3>Histórico incompleto ou a conferir</h3>
        <p>
          Por mês de pagamento. Débitos sem par aparecem por titular e podem
          pertencer a outro cartão. A ausência de alertas não garante que todas
          as compras foram importadas.
        </p>
        {!history.length ? (
          <p>Nenhum pagamento sem vínculo identificado.</p>
        ) : (
          <>
            <div className="cardFigures">
              {history.map(([m, h]) => (
                <span key={m}>
                  <button className="link" onClick={() => visit(m)}>
                    {monthName(m)}
                  </button>
                  <b>
                    {[
                      h.bank ? "Débito sem par · " + money(h.bank) : "",
                      h.payment
                        ? "Pagamento sem fatura · " + money(h.payment)
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" / ")}
                  </b>
                </span>
              ))}
            </div>
            <button className="secondary" onClick={review}>
              Abrir Central de Conciliação
            </button>
          </>
        )}
      </article>
    </div>
  );
}
