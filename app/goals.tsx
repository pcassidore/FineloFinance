import { linkedId, link, contribution, type Expense } from "./goal-links";
import { useRef, useState, useEffect, type FormEvent } from "react";
import { client, dateKey, type Data, type Task } from "./finance";
import { parseMoney } from "./statement";
import { X, Trash2 } from "lucide-react";

const format = (v: number) =>
  (v / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const paidTasks = (items: Task[]) =>
  items.reduce((n, t) => n + contribution(t), 0);
export function GoalForm({
  choices,
  suggestion,
  data,
  index,
  close,
  done,
  money,
}: {
  choices: Expense[];
  suggestion?: { id: string; e: Expense };
  data: Data;
  index: number;
  close: () => void;
  done: (next: Data) => Promise<void>;
  money: (n: number) => string;
}) {
  const goal = data.goals[index];
  const [tasks, set] = useState<Task[]>(() =>
    (goal?.tasks || []).map((t) =>
      suggestion?.id === t.id ? link(t, suggestion.e) : t,
    ),
  );
  const [picker, pick] = useState(""),
    [search, query] = useState("");
  const prior = (t: Task) => {
    const before = goal?.tasks?.find((x) => x.id === t.id);
    return before && linkedId(before);
  };
  const occupied = new Set([
    ...data.goals.flatMap((g, i) =>
      i === index ? [] : g.tasks?.map(linkedId) || [],
    ),
    ...tasks.map(linkedId),
  ]);
  const options = choices.filter(
    (e) =>
      !occupied.has(e.id) &&
      (!e.project || e.project === goal?.id) &&
      [e.name, e.label, e.date, money(e.amount)]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const changed = tasks.some((t) => prior(t) !== linkedId(t));
  const invalid = (t: Task) =>
    !!linkedId(t) &&
    !choices.some((e) => e.id === linkedId(t) && e.amount === t.actual);

  const [value, update] = useState(goal ? format(goal.target) : "");
  const [busy, save] = useState(false),
    [error, warn] = useState("");
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  function patch(id: string, changes: Partial<Task>) {
    set(tasks.map((t) => (t.id === id ? { ...t, ...changes } : t)));
  }
  const reserved = (goal?.current || 0) - paidTasks(goal?.tasks || []);
  const paid = paidTasks(tasks.filter((t) => readOnlyGoal() || !invalid(t))),
    progress = reserved + paid;
  const targetCents = Number(value.replace(/\D/g, ""));
  function readOnlyGoal() {
    return !!goal?.owner && goal.owner !== data.user;
  }
  const read = readOnlyGoal();
  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (read || busy) return;
    const f = new FormData(ev.currentTarget),
      name = String(f.get("name")).trim(),
      deadline = String(f.get("deadline"));
    save(true);
    warn("");
    try {
      if (tasks.some(invalid))
        throw Error(
          "Desvincule as despesas alteradas ou estornadas antes de salvar.",
        );
      const target = parseMoney(value);
      if (!name || target <= 0 || tasks.some((t) => !t.name.trim()))
        throw Error("Confira o nome, o valor e as tarefas.");
      const next = structuredClone(data);
      if (data.user === "demo") {
        const history = [...(goal?.history || [])];
        if (goal && goal.target !== target)
          history.push({
            before: goal.target / 100,
            after: target / 100,
            at: new Date().toISOString(),
          });
        next.goals[goal ? index : next.goals.length] = {
          ...goal,
          name,
          deadline,
          target,
          current: progress,
          tasks,
          history,
        };
      } else {
        const result = await client!.rpc("save_goal", {
          g: data.group,
          goal: goal?.id || null,
          title: name,
          amount: target / 100,
          due: deadline || null,
          tasks: tasks.map((t) => ({ ...t, previousExpense: prior(t) })),
        });
        if (result.error)
          throw Error(
            "Não foi possível salvar. Confira se a despesa já está vinculada ou se a meta mudou.",
          );
      }
      await done(next);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      save(false);
    }
  }
  return (
    <dialog
      ref={ref}
      className="editor"
      onCancel={(ev) => {
        ev.preventDefault();
        if (!busy) close();
      }}
    >
      <form onSubmit={submit}>
        <header>
          <h2>
            {read ? "Detalhes da meta" : goal ? "Editar meta" : "Nova meta"}
          </h2>
          <button
            type="button"
            aria-label="Fechar"
            disabled={busy}
            onClick={close}
          >
            <X />
          </button>
        </header>
        <label>
          Nome
          <input
            disabled={read}
            name="name"
            required
            maxLength={90}
            defaultValue={goal?.name}
          />
        </label>
        <div className="duo">
          <label>
            Valor da meta (R$)
            <input
              disabled={read}
              name="amount"
              inputMode="numeric"
              value={value}
              required
              placeholder="0,00"
              onFocus={(e) => e.target.select()}
              onChange={(ev) => {
                const raw = ev.target.value;
                const digits = raw.replace(/\D/g, "").replace(/^0+/, "");
                if (digits.length <= 14)
                  update(raw ? format(Number(digits)) : "");
              }}
              onPaste={(ev) => {
                ev.preventDefault();
                try {
                  const v = parseMoney(ev.clipboardData.getData("text"));
                  if (v > 0) update(format(v));
                } catch {
                  warn("Confira o valor colado.");
                }
              }}
            />
          </label>
          <label>
            Prazo da meta
            <input
              disabled={read}
              type="date"
              name="deadline"
              defaultValue={goal?.deadline || ""}
            />
          </label>
        </div>
        <header>
          <strong>
            Tarefas · {tasks.filter((t) => t.completed).length}/{tasks.length}
          </strong>
          {!read && (
            <button
              type="button"
              className="link"
              onClick={() =>
                set([...tasks, { id: crypto.randomUUID(), name: "" }])
              }
            >
              + Adicionar tarefa
            </button>
          )}
        </header>
        {tasks.map((t, i) => (
          <section key={t.id} className="pricedTask">
            <div className="taskLine">
              <input
                disabled={read || !!linkedId(t) || !!prior(t)}
                type="checkbox"
                aria-label={"Concluir tarefa " + (i + 1)}
                checked={!!t.completed}
                onChange={(e) =>
                  patch(t.id, { completed: e.target.checked ? dateKey() : "" })
                }
              />
              <input
                disabled={read}
                aria-label={"Tarefa " + (i + 1)}
                placeholder="Descrição da tarefa"
                maxLength={150}
                required
                value={t.name}
                onChange={(e) => patch(t.id, { name: e.target.value })}
              />
              <input
                disabled={read}
                aria-label={"Prazo da tarefa " + (i + 1)}
                type="date"
                value={t.due || ""}
                onChange={(e) => patch(t.id, { due: e.target.value })}
              />
              {!read && !linkedId(t) && !prior(t) && (
                <button
                  type="button"
                  aria-label={"Remover tarefa " + (i + 1)}
                  onClick={() => set(tasks.filter((x) => x.id !== t.id))}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
            {!read && (
              <div className="taskExpense">
                {linkedId(t) ? (
                  <>
                    <strong>
                      {invalid(t)
                        ? "Despesa alterada, estornada ou indisponível"
                        : prior(t)
                          ? "Despesa vinculada"
                          : "Confirme o vínculo ao salvar"}
                    </strong>
                    {choices
                      .filter((e) => e.id === linkedId(t))
                      .map((e) => (
                        <span key={e.id}>
                          {e.name} · {money(e.amount)} · {e.label} ·{" "}
                          {e.date.split("-").reverse().join("/")}
                        </span>
                      ))}
                    <button
                      className="link"
                      type="button"
                      onClick={() => patch(t.id, link(t))}
                    >
                      Desvincular e reabrir tarefa
                    </button>
                  </>
                ) : prior(t) ? (
                  <small>
                    Salve para desfazer o vínculo e reabrir a tarefa.
                  </small>
                ) : (
                  <>
                    <button
                      className="link"
                      type="button"
                      onClick={() => {
                        pick(picker === t.id ? "" : t.id);
                        query("");
                      }}
                    >
                      {picker === t.id
                        ? "Fechar busca"
                        : "Vincular movimentação"}
                    </button>
                    {picker === t.id && (
                      <>
                        <input
                          aria-label="Buscar despesa"
                          placeholder="Buscar por descrição, conta ou valor"
                          value={search}
                          onChange={(ev) => query(ev.target.value)}
                        />
                        <div className="expenseChoices">
                          {options.slice(0, 60).map((e) => (
                            <button
                              type="button"
                              key={e.id}
                              onClick={() => {
                                patch(t.id, link(t, e));
                                pick("");
                              }}
                            >
                              {e.name} · {money(e.amount)} ·{" "}
                              {e.date.split("-").reverse().join("/")} ·{" "}
                              {e.label}
                            </button>
                          ))}
                          {!options.length && (
                            <small>Nenhuma despesa disponível.</small>
                          )}
                          {options.length > 60 && (
                            <small>
                              Refine a busca para ver outras despesas.
                            </small>
                          )}
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            )}
            <label>
              Valor da tarefa {i + 1} (R$, opcional)
              <input
                disabled={read}
                inputMode="numeric"
                placeholder="Sem valor"
                value={t.amount ? format(t.amount) : ""}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const digits = e.target.value
                    .replace(/\D/g, "")
                    .replace(/^0+/, "");
                  if (digits.length <= 14)
                    patch(t.id, { amount: Number(digits) || null });
                }}
                onPaste={(e) => {
                  e.preventDefault();
                  try {
                    const amount = parseMoney(e.clipboardData.getData("text"));
                    if (amount <= 0) throw Error();
                    patch(t.id, { amount });
                  } catch {
                    warn("Confira o valor da tarefa.");
                  }
                }}
              />
            </label>
          </section>
        ))}
        <div className="routeBox">
          <strong>
            Progresso financeiro · {money(progress)}{" "}
            {targetCents > 0 &&
              " · " +
                Math.min(100, Math.floor((progress * 100) / targetCents)) +
                "%"}
          </strong>
          <small>
            Reservado · {money(reserved)}
            <br />
            Tarefas concluídas · {money(paid)}
          </small>
          <small>
            Conclua a tarefa quando pagar. Informe apenas valores que ainda não
            estão nas reservas. Isso não cria uma saída na conta.
          </small>
        </div>
        {goal && (
          <section>
            <strong>Histórico de valores</strong>
            {!goal.history?.length && <p>Nenhuma alteração de valor.</p>}
            {goal.history
              ?.slice()
              .reverse()
              .map((h, i) => (
                <p key={i}>
                  {new Date(h.at).toLocaleString("pt-BR")} ·{" "}
                  {money(Math.round(h.before * 100))} →{" "}
                  {money(Math.round(h.after * 100))}
                </p>
              ))}
          </section>
        )}
        {changed && (
          <p>
            O valor da despesa substitui o valor previsto no progresso da
            tarefa. Nenhum lançamento será criado. Ao desfazer o vínculo, o
            valor sai do progresso.
          </p>
        )}
        {error && <span role="alert">{error}</span>}
        {!read && (
          <button disabled={busy} className="primary">
            {busy
              ? "Salvando…"
              : changed
                ? "Confirmar vínculos e salvar"
                : "Salvar"}
          </button>
        )}
      </form>
    </dialog>
  );
}
