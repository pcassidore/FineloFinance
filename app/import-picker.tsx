import { readInvoice } from "./comparison";
import { useState } from "react";
import { readPDF } from "./pdf-statement";
import { identify, parseStatement, readSource, type Batch } from "./statement";
export type Route = (kind: "bank" | "card", batch: Batch) => void;
export function ImportPicker({
  card = false,
  onInvoice,
  route,
  close,
}: {
  card?: boolean;
  onInvoice?: (value: ReturnType<typeof readInvoice>) => void;
  route: Route;
  close: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, warn] = useState("");
  const [input, set] = useState<{ file: File; raw: string; kind: string }>();
  async function load(file: File, raw: string, kind: "bank" | "card") {
    setBusy(true);
    warn("");
    try {
      const batch = await parseStatement(file, undefined, raw);
      if (
        batch.kind === "mixed" ||
        (batch.kind !== "unknown" && batch.kind !== kind)
      )
        throw Error("O tipo do arquivo diverge da aba selecionada.");
      route(kind, { ...batch, kind });
    } catch (e) {
      warn((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p>
        Escolha um arquivo OFX, CSV ou PDF com texto. A importação só será feita
        após a revisão.
      </p>
      <label>
        Arquivo do banco
        <input
          type="file"
          disabled={busy}
          accept=".csv,.ofx,.pdf"
          onChange={async (ev) => {
            const file = ev.target.files?.[0];
            set(undefined);
            onInvoice?.(undefined);
            warn("");
            if (!file) return;
            try {
              setBusy(true);
              const raw = await readSource(file, readPDF),
                kind = identify(file.name, raw);
              if (kind === "mixed")
                throw Error(
                  "Este arquivo contém sinais de conta e cartão. Exporte os extratos separadamente.",
                );
              if (onInvoice && /\.pdf$/i.test(file.name) && kind !== "bank") {
                const invoice = readInvoice(raw);
                if (invoice) {
                  onInvoice(invoice);
                  return;
                }
              }
              if (kind === (card ? "card" : "bank"))
                await load(file, raw, kind);
              else set({ file, raw, kind });
            } catch (e) {
              warn((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      {busy && <p role="status">Lendo arquivo…</p>}
      {input && (
        <div className="routeBox">
          <strong>
            {input.kind === "unknown"
              ? "O arquivo não identifica o tipo de extrato. Qual é a origem?"
              : input.kind === "card"
                ? "Esta é uma fatura de cartão. Ela não pode entrar no saldo da conta."
                : "Este é um extrato de conta. Ele não pode entrar na fatura."}
          </strong>
          {input.kind !== "bank" && (
            <button
              type="button"
              disabled={busy}
              className="primary"
              onClick={() => load(input.file, input.raw, "card")}
            >
              Abrir em Cartões
            </button>
          )}
          {input.kind !== "card" && (
            <button
              type="button"
              disabled={busy}
              className="secondary"
              onClick={() => load(input.file, input.raw, "bank")}
            >
              Abrir em Movimentações
            </button>
          )}
          <button type="button" onClick={close}>
            Fechar importação
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
