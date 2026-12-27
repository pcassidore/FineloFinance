import { useState } from "react";
import { client, type Data } from "./finance";
import type { Pair } from "./transfers";
import "./transfers.css";
const date = (s: string) => s.split("-").reverse().join("/");
const labels = {
  manual: "Cadastrada manualmente",
  exact: "Nome do titular",
  saved: "Nome confirmado",
  ignored: "Mantida no consolidado",
  check: "A confirmar",
};
export function TransferPanel({
  data,
  pairs,
  period,
  money,
  done,
}: {
  data: Data;
  pairs: Pair[];
  period: string;
  money: (n: number) => string;
  done: (d: Data) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false),
    [error, warn] = useState("");
  const account = (id: string) => {
    const a = data.accounts.find((a) => a.id === id);
    return a?.name + (a?.digits ? " • " + a.digits : "");
  };
  async function decide(key: string, accepted: boolean | null) {
    setSaving(true);
    warn("");
    try {
      const rules = { ...data.transferRules };
      if (accepted === null) delete rules[key];
      else rules[key] = accepted;
      if (data.user !== "demo") {
        const { error } = await client!.rpc("review_own_transfer", {
          g: data.group,
          decision_key: key,
          accepted,
        });
        if (error) throw error;
      }
      await done({ ...data, transferRules: rules });
    } catch {
      warn(
        "Não foi possível atualizar a confirmação. Confira sua conexão e tente novamente.",
      );
    } finally {
      setSaving(false);
    }
  }
  const visible = pairs.filter(
    (p) => p.out.date.startsWith(period) || p.into.date.startsWith(period),
  );
  const confirmed = visible.filter(
    (p) =>
      p.reason !== "check" &&
      p.reason !== "ignored" &&
      p.out.date.startsWith(period),
  );
  const pending = visible.filter((p) => p.reason === "check");
  return (
    <section className="transferPanel">
      <header>
        <div>
          <small>Transferido entre contas · por data de saída</small>
          <h2>{money(confirmed.reduce((n, p) => n - p.out.amount, 0))}</h2>
        </div>
        <b>
          {confirmed.length}{" "}
          {confirmed.length === 1 ? "transferência" : "transferências"}
        </b>
      </header>
      <p>
        Cada valor conta uma vez aqui. Os dois lançamentos continuam nos
        extratos e ficam fora das entradas e saídas consolidadas.
      </p>
      {pending.length > 0 && (
        <p className="paymentNote">
          Você transferiu entre suas próprias contas? Compare as datas, os
          valores e os nomes. Até confirmar, os valores ficam no consolidado.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {!visible.length && (
        <p>Nenhuma transferência identificada neste período.</p>
      )}
      {[...pending, ...visible.filter((p) => p.reason !== "check")].map((p) => (
        <article key={p.out.id + "-" + p.into.id}>
          <header>
            <strong>
              {account(p.out.account)} → {account(p.into.account)}
            </strong>
            <b>{money(-p.out.amount)}</b>
          </header>
          <small>
            {date(p.out.date)} · Saída · {p.out.name}
          </small>
          <small>
            {date(p.into.date)} · Entrada · {p.into.name}
          </small>
          <footer>
            <strong>
              {p.single && p.reason === "saved"
                ? "Par confirmado"
                : labels[p.reason]}
            </strong>
            {p.reason === "check" && (
              <small>
                {p.single
                  ? "Há mais de uma possibilidade. Decida apenas sobre este par."
                  : "Sua escolha valerá para esta combinação de nomes em outras datas neste espaço."}
              </small>
            )}
            {p.reason === "check" ? (
              <>
                <button
                  className="secondary"
                  disabled={saving}
                  onClick={() => decide(p.key, true)}
                >
                  Sim, entre minhas contas
                </button>
                <button
                  className="link"
                  disabled={saving}
                  onClick={() => decide(p.key, false)}
                >
                  Não, manter no consolidado
                </button>
              </>
            ) : (
              p.reason !== "manual" && (
                <button
                  className="link"
                  disabled={saving}
                  onClick={() =>
                    decide(p.key, p.reason === "exact" ? false : null)
                  }
                >
                  {p.reason === "exact"
                    ? "Não é transferência interna"
                    : "Desfazer decisão"}
                </button>
              )
            )}
          </footer>
        </article>
      ))}
    </section>
  );
}
