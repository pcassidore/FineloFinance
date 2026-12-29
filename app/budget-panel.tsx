import { useState } from "react";
import {
  client,
  dateKey,
  shift,
  type Budget,
  type Data,
  type Entry,
} from "./finance";
import { copyPlan, monthlyPlan } from "./budget";
import { isBillDebit } from "./reconciliation";
import { parseMoney } from "./statement";
import "./budget.css";
const label = (m: string) => m.split("-").reverse().join("/");
const format = (n: number) =>
  (n / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
export function BudgetPanel({
  data,
  month,
  cash,
  net,
  money,
  done,
  open,
  masked,
  shared,
  scope,
}: {
  shared: boolean;
  scope: (v: boolean) => void;
  data: Data;
  month: string;
  cash: (Entry & { linked: number })[];
  net: Map<string, number>;
  money: (n: number) => string;
  done: (next: Data) => Promise<void>;
  open?: () => void;
  masked: boolean;
}) {
  const [edit, select] = useState<string>(),
    [amount, set] = useState(""),
    [busy, saving] = useState(false),
    [message, notify] = useState(""),
    [target, to] = useState(shift(month, 1));
  const now = dateKey().slice(0, 7);
  const previous = [-3, -2, -1].map((i) => shift(month > now ? now : month, i));
  const { planned, rows, limit, used, outside, enough, missing } = monthlyPlan(
    data,
    month,
    shared,
    cash,
    net,
    isBillDebit,
    previous,
  );
  const all = data.budgets || [];
  const copies =
    target > month
      ? copyPlan(
          all,
          planned.map((r) => r.plan!),
          target,
          data.user,
        )
      : [];
  const exceeded = planned.filter((r) => r.spent > r.plan!.limit);
  async function save(changes: Budget[], old?: Budget) {
    if (busy || !changes.length) return;
    saving(true);
    notify("");
    try {
      if (data.user !== "demo") {
        const table = client!.from("monthly_budgets");
        const result = old
          ? await table
              .update({ limit_amount: changes[0].limit / 100 })
              .eq("id", old.id)
              .eq("limit_amount", old.limit / 100)
              .select("id")
          : await table
              .insert(
                changes.map((b) => ({
                  id: b.id,
                  group_id: data.group,
                  month_start: b.month + "-01",
                  category_id: b.category || null,
                  shared: b.shared,
                  limit_amount: b.limit / 100,
                })),
              )
              .select("id");
        if (result.error || result.data?.length !== changes.length)
          throw Error();
      }
      await done({
        ...data,
        budgets: [...all.filter((b) => b.id !== old?.id), ...changes],
      });
      select(undefined);
      notify("Orçamento salvo · " + label(changes[0].month));
    } catch {
      notify(
        "Não foi possível confirmar a gravação. Atualize a página e confira os limites antes de tentar novamente.",
      );
    } finally {
      saving(false);
    }
  }
  function meter(spent: number, max: number) {
    const ratio = max ? (100 * spent) / max : spent ? 100 : 0;
    return (
      <div className="planTrack" aria-hidden>
        <div
          className={spent > max ? "over" : ratio >= 80 ? "near" : ""}
          style={{ width: Math.min(100, ratio) + "%" }}
        />
      </div>
    );
  }
  return (
    <section className="panel budgetPanel">
      <header>
        <h2>Orçamento mensal</h2>
        {open && (
          <button className="link" onClick={open}>
            Ver planejamento →
          </button>
        )}
      </header>
      <div className="planScope">
        {["Individual", "Casal"].map((name, i) => (
          <button
            key={name}
            disabled={busy}
            aria-pressed={shared === !!i}
            onClick={() => {
              scope(!!i);
              select(undefined);
              notify("");
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <small>
        {shared
          ? "Todas as contas e cartões deste espaço. O limite é compartilhado."
          : "Suas contas e cartões. Limites pessoais."}
      </small>
      {planned.length ? (
        <>
          <div className="planFigures">
            {[
              ["Planejado", limit],
              ["Realizado", used],
              [
                used > limit ? "Excedido" : "Disponível",
                Math.abs(limit - used),
              ],
            ].map(([name, value]) => (
              <div key={name}>
                <small>{name}</small>
                <strong>{money(Number(value))}</strong>
              </div>
            ))}
          </div>
          {meter(used, limit)}
          {exceeded.length > 0 && (
            <p className="planWarn">
              Acima do limite · {exceeded.map((r) => r.name).join(", ")}
            </p>
          )}
        </>
      ) : (
        <p>Você ainda não definiu limites para {label(month)}.</p>
      )}
      <small>
        Gastos em categorias sem limite · {money(outside)}. Consumo total ·{" "}
        {money(outside + used)}.
      </small>
      {missing && (
        <p role="status">
          Pagamento sem conciliação. O consumo pode estar incompleto.
        </p>
      )}
      {!open && (
        <>
          <p>
            Compras no cartão entram no mês da fatura. Pagamentos de fatura e
            transferências internas ficam fora. O disponível considera apenas
            categorias com limite.
          </p>
          <small>
            {enough
              ? "Sugestões pela média de " +
                label(previous[0]) +
                " a " +
                label(previous[2]) +
                ". Confira se os extratos estão completos."
              : "Para sugerir limites, precisamos de três meses anteriores com lançamentos e sem pagamentos de fatura pendentes de conciliação."}
          </small>
          {masked && <p>Exiba os valores para editar os limites.</p>}
          {message && <p role="status">{message}</p>}
          {rows.map(({ id, name, plan, spent, suggestion }) => {
            const editable = !masked && (!plan || plan.owner === data.user);
            const remaining = (plan?.limit || 0) - spent;
            return (
              <article key={id}>
                <header>
                  <strong>{name}</strong>
                  {editable ? (
                    <button
                      disabled={busy}
                      className="link"
                      onClick={() => {
                        select(id);
                        set(
                          plan
                            ? format(plan.limit)
                            : suggestion
                              ? format(suggestion)
                              : "",
                        );
                        notify("");
                      }}
                    >
                      {plan ? "Editar limite" : "Definir limite"}
                    </button>
                  ) : plan && plan.owner !== data.user ? (
                    <small>Gerenciado pelo parceiro</small>
                  ) : null}
                </header>
                <div>
                  Realizado · {money(spent)}{" "}
                  {plan && " de " + money(plan.limit)}
                </div>
                {plan && (
                  <>
                    {meter(spent, plan.limit)}
                    <strong className={remaining < 0 ? "planWarn" : ""}>
                      {remaining < 0
                        ? "Excedido"
                        : remaining === 0
                          ? "Limite atingido"
                          : "Disponível"}{" "}
                      · {money(Math.abs(remaining))}
                    </strong>
                  </>
                )}
                {!!suggestion && (
                  <small>Média sugerida · {money(suggestion)}</small>
                )}
                {editable && edit === id && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const value = Number(amount.replace(/\D/g, ""));
                      if (!value || value > 99999999999999) {
                        notify("Informe um limite maior que zero.");
                        return;
                      }
                      if (plan?.limit === value) {
                        select(undefined);
                        return;
                      }
                      const history = plan
                        ? [
                            ...plan.history,
                            {
                              at: new Date().toISOString(),
                              before: plan.limit / 100,
                              after: value / 100,
                            },
                          ]
                        : [];
                      save(
                        [
                          {
                            id: plan?.id || crypto.randomUUID(),
                            owner: data.user,
                            month,
                            category: id,
                            limit: value,
                            shared,
                            history,
                          },
                        ],
                        plan,
                      );
                    }}
                  >
                    <label>
                      Limite de {name} (R$)
                      <input
                        autoFocus
                        required
                        inputMode="numeric"
                        value={amount}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => {
                          const n = e.target.value
                            .replace(/\D/g, "")
                            .replace(/^0+/, "");
                          if (n.length <= 14) set(n ? format(Number(n)) : "");
                        }}
                        onPaste={(e) => {
                          e.preventDefault();
                          try {
                            const v = parseMoney(
                              e.clipboardData.getData("text"),
                            );
                            if (v > 0) set(format(v));
                          } catch {
                            set("");
                          }
                        }}
                      />
                    </label>
                    {!!suggestion && (
                      <button
                        type="button"
                        className="link"
                        onClick={() => set(format(suggestion))}
                      >
                        Usar média
                      </button>
                    )}
                    <button className="primary" disabled={busy}>
                      Salvar limite
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => select(undefined)}
                    >
                      Cancelar
                    </button>
                  </form>
                )}
                {!!plan?.history.length && (
                  <details>
                    <summary>Histórico de limites</summary>
                    {plan.history
                      .slice()
                      .reverse()
                      .map((h, i) => (
                        <p key={i}>
                          {new Date(h.at).toLocaleString("pt-BR")} ·{" "}
                          {money(Math.round(h.before * 100))} →{" "}
                          {money(Math.round(h.after * 100))}
                        </p>
                      ))}
                  </details>
                )}
              </article>
            );
          })}
          {!!planned.length && !masked && (
            <article>
              <strong>Repetir em outro mês</strong>
              <small>Os limites existentes no destino serão preservados.</small>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (target > month) save(copies);
                }}
              >
                <label>
                  Mês de destino
                  <input
                    type="month"
                    required
                    min={shift(month, 1)}
                    value={target}
                    onChange={(e) => to(e.target.value)}
                  />
                </label>
                <button disabled={busy || !copies.length} className="primary">
                  Copiar limites ({copies.length})
                </button>
              </form>
              {target > month && !copies.length && (
                <small>Todos os limites já existem neste mês.</small>
              )}
            </article>
          )}
        </>
      )}
    </section>
  );
}
