import { useRef, useState, useEffect } from "react";
import { client, type Data, type Entry } from "./finance";
import { cluster } from "./classify";
import {
  ShoppingCart,
  Car,
  Pill,
  Play,
  BriefcaseBusiness,
  House,
  Wallet,
} from "lucide-react";
export const icons: Record<string, typeof Wallet> = {
  Alimentação: ShoppingCart,
  Transporte: Car,
  Saúde: Pill,
  Lazer: Play,
  Entretenimento: Play,
  Salário: BriefcaseBusiness,
  Moradia: House,
};
export function suggestion(data: Data, name: string) {
  const s = cluster(name);
  return (
    Object.keys(data.categories).find(
      (k) => !data.parents?.[k] && data.categories[k] === s,
    ) || ""
  );
}
export const keyFor = (e: Entry) => e.transfer || e.id;
export function Review({
  data,
  list,
  month,
  checked,
  set,
  done,
  money,
}: {
  data: Data;
  list: Entry[];
  month: string;
  checked: string[];
  set: (s: string[]) => void;
  done: (d: Data) => Promise<void>;
  money: (n: number) => string;
}) {
  const [decision, decide] = useState("");
  const [action, show] = useState(""),
    [destination, move] = useState(""),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const owned = data.accounts.filter((a) => a.owner === data.user);
  const eligible = list.filter(
    (e) => !e.locked && owned.some((a) => a.id === e.account),
  );
  const all = [...new Set(eligible.map(keyFor))];
  const picked = eligible.filter((e) => checked.includes(keyFor(e)));
  const selected = [...new Map(picked.map((e) => [keyFor(e), e])).values()];
  const guesses = selected.filter(
    (e) => !e.categoryId && e.origin === "import" && suggestion(data, e.name),
  );
  const selectedIds = new Set(selected.map(keyFor));
  const linked = data.entries.filter(
    (e) => e.refund && selectedIds.has(e.refund) && !selectedIds.has(e.id),
  );
  const parents = new Set(linked.map((e) => e.refund));
  const needsChoice = action === "Excluir" && linked.length > 0;
  const include = needsChoice && decision === "include";
  const review =
    action === "Categorizar"
      ? guesses
      : needsChoice && decision === "keep"
        ? selected.filter((e) => !parents.has(e.id))
        : selected;
  const blocked = (needsChoice && !decision) || !review.length;
  function describe(e: Entry) {
    return [
      e.date.split("-").reverse().join("/"),
      owned.find((a) => a.id === e.account)?.name,
      e.name,
      money(e.amount),
    ].join(" · ");
  }

  const hasTransfer = selected.some((e) => e.transfer);
  useEffect(() => {
    if (action) dialog.current?.showModal();
    else dialog.current?.close();
    warn("");
    decide("");
  }, [action]);
  async function apply() {
    if (busy || blocked) return;
    wait(true);
    warn("");
    const pairs = review.flatMap((e) => (e.transfer ? [e.transfer] : []));
    const ids = review.filter((e) => !e.transfer).map((e) => e.id);
    const suggestions =
      action === "Categorizar"
        ? Object.fromEntries(
            guesses.map((e) => [e.id, suggestion(data, e.name)]),
          )
        : null;
    const dest = action === "Mover" ? destination : null;
    const extra = include ? linked.map((e) => e.id) : [];
    const keys = new Set([...review.map(keyFor), ...extra]);
    const next = structuredClone(data);
    try {
      if (!review.length || (action === "Mover" && !dest))
        throw Error("Confira a seleção.");
      if (
        dest &&
        review.some((e) => e.date < owned.find((a) => a.id === dest)!.date)
      )
        throw Error(
          "Há lançamentos anteriores à abertura da conta de destino.",
        );
      if (
        dest &&
        review.some(
          (e) =>
            e.source &&
            data.entries.some(
              (x) =>
                x.account === dest && x.id !== e.id && x.source === e.source,
            ),
        )
      )
        throw Error("A conta de destino já contém um desses lançamentos.");
      if (data.user !== "demo") {
        const args = { g: data.group, period: month, ids, pairs };
        const { error } =
          action === "Excluir"
            ? await client!.rpc("delete_reviewed_month", {
                ...args,
                linked: extra,
              })
            : await client!.rpc("review_month", {
                ...args,
                destination: dest,
                suggestions,
              });
        if (error) {
          if (error.code === "23505")
            throw Error(
              "A conta de destino já contém um lançamento com o mesmo identificador.",
            );
          if (
            error.message.includes("estorno") ||
            error.message.includes("Estorno")
          )
            throw Error(
              "Os estornos vinculados mudaram. Atualize o extrato e confira a seleção.",
            );
          if (error.code === "23503")
            throw Error(
              "Um lançamento tem vínculos pendentes. Confira os registros associados antes de excluir.",
            );
          if (error.code === "42501")
            throw Error(
              "Confira se todos os lançamentos pertencem à sua conta.",
            );
          if (error.code === "P0001")
            throw Error(
              error.message + " Atualize o extrato e tente novamente.",
            );
          throw Error(
            "Operação não concluída (" +
              (error.code || "conexão") +
              "). Atualize o extrato antes de tentar novamente.",
          );
        }
      }
      next.entries = next.entries.flatMap((e) => {
        if (!keys.has(keyFor(e))) return [e];
        if (dest) return [{ ...e, account: dest }];
        if (suggestions)
          return [
            {
              ...e,
              categoryId: suggestions[e.id],
              category: data.categories[suggestions[e.id]],
            },
          ];
        return [];
      });
      await done(next);
      set([]);
      show("");
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  if (!all.length) return null;
  return (
    <div className="bulk">
      <label className="check">
        <input
          type="checkbox"
          checked={selected.length === all.length}
          onChange={(e) => set(e.target.checked ? all : [])}
        />
        Selecionar todos do mês ({all.length})
      </label>
      <button
        className="link"
        onClick={() =>
          set(eligible.filter((e) => e.origin === "import").map(keyFor))
        }
      >
        Só importados
      </button>
      <small>
        Somente seus registros nos filtros atuais. Transferências contam uma
        vez.
      </small>
      {selected.length > 0 && (
        <div className="bulkActions">
          <strong>{selected.length} selecionados</strong>
          <button className="link" onClick={() => set([])}>
            Limpar seleção
          </button>
          {!!guesses.length && (
            <button className="secondary" onClick={() => show("Categorizar")}>
              Revisar categorias ({guesses.length})
            </button>
          )}
          {!hasTransfer && owned.filter((a) => !a.archived).length > 0 && (
            <button
              className="secondary"
              onClick={() => {
                move("");
                show("Mover");
              }}
            >
              Mover para conta
            </button>
          )}
          <button className="secondary danger" onClick={() => show("Excluir")}>
            Excluir selecionados
          </button>
        </div>
      )}
      <dialog
        className="editor"
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) show("");
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void apply();
          }}
        >
          <h2>
            {action} · {month.split("-").reverse().join("/")}
          </h2>
          <strong>
            {review.length + (include ? linked.length : 0)} movimentações
          </strong>
          {action === "Mover" && linked.length > 0 && (
            <p>
              O estorno fora da seleção permanecerá na conta e na data
              originais. O vínculo com a despesa será mantido.
            </p>
          )}
          {needsChoice && (
            <div className="linkedRefunds">
              <strong>Estornos fora da seleção ({linked.length})</strong>
              {linked.map((r) => (
                <div key={r.id}>
                  <p>
                    Despesa ·{" "}
                    {describe(selected.find((x) => x.id === r.refund)!)}
                  </p>
                  <p>Estorno · {describe(r)}</p>
                </div>
              ))}
              {selected.length > parents.size && (
                <label className="check">
                  <input
                    type="radio"
                    name="refundChoice"
                    checked={decision === "keep"}
                    onChange={() => decide("keep")}
                  />
                  Manter as despesas vinculadas e seus estornos. Excluir somente
                  os demais ({selected.length - parents.size}).
                </label>
              )}
              <label className="check">
                <input
                  type="radio"
                  name="refundChoice"
                  checked={include}
                  onChange={() => decide("include")}
                />
                Excluir também os estornos listados acima, inclusive os de
                outros meses.
              </label>
            </div>
          )}
          {action === "Excluir" && (
            <p>
              Esta ação é permanente. Os comprovantes e rateios vinculados serão
              excluídos.{" "}
              {hasTransfer && "Transferências serão removidas das duas contas."}
            </p>
          )}
          {action === "Mover" && (
            <label>
              Conta de destino
              <select
                required
                value={destination}
                onChange={(e) => move(e.target.value)}
              >
                <option value="">Selecione</option>
                {owned
                  .filter((a) => !a.archived)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} {a.digits}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <div className="reviewList">
            {action &&
              review.map((e) => (
                <p key={e.id}>
                  {e.date.slice(8)} ·{" "}
                  {owned.find((a) => a.id === e.account)?.name} · {e.name} ·{" "}
                  {money(e.amount)}{" "}
                  {action === "Categorizar" &&
                    " → " + data.categories[suggestion(data, e.name)]}
                </p>
              ))}
          </div>
          {error && <span role="alert">{error}</span>}
          <button
            className={action === "Excluir" ? "primary destructive" : "primary"}
            disabled={busy || blocked}
          >
            {include
              ? "Confirmar exclusão de " +
                (review.length + linked.length) +
                " registros"
              : action === "Excluir"
                ? "Confirmar exclusão"
                : action === "Mover"
                  ? "Confirmar mudança"
                  : "Aplicar sugestões"}
          </button>
          <button type="button" disabled={busy} onClick={() => show("")}>
            Cancelar
          </button>
        </form>
      </dialog>
    </div>
  );
}
