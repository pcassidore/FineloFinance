import { useState } from "react";
import { compare, readInvoice, ofxCycle, type Entry } from "./comparison";
import { parseStatement, readSource, type Batch } from "./statement";
import { readPDF } from "./pdf-statement";
import type { Line } from "./cycle";

type Invoice = NonNullable<ReturnType<typeof readInvoice>>;
const br = (s: string) => s.split("-").reverse().join("/");
export function InvoiceCheck({
  invoice,
  batch,
  saved,
  money,
}: {
  invoice?: Invoice;
  batch?: Batch;
  saved: Line[];
  money: (n: number) => string;
}) {
  const [second, set] = useState<{ pdf?: Invoice; ofx?: Batch }>({});
  const [error, warn] = useState("");
  const [busy, reading] = useState(false);
  const pdf = invoice || second.pdf,
    ofx = batch || second.ofx;
  async function load(file?: File) {
    set({});
    warn("");
    if (!file) return;
    reading(true);
    try {
      if (batch) {
        if (!/\.pdf$/i.test(file.name)) throw Error("Escolha o PDF da fatura.");
        const result = readInvoice(await readSource(file, readPDF));
        if (!result)
          throw Error(
            "Formato não reconhecido. Use a fatura do Nubank em PDF com texto.",
          );
        set({ pdf: result });
      } else {
        const result = await parseStatement(file);
        if (result.fmt !== "ofx" || result.kind !== "card")
          throw Error("Escolha um OFX de cartão de crédito.");
        set({ ofx: result });
      }
    } catch (e) {
      warn((e as Error).message);
    } finally {
      reading(false);
    }
  }
  function report(p: Invoice) {
    if (!p.rows.length || p.rows.length > 500)
      return <p role="alert">Não foi possível conferir as linhas deste PDF.</p>;
    if (ofx) {
      const cycle = ofxCycle(ofx.filename, ofx.header);
      if (!cycle)
        return (
          <p role="alert">
            Não foi possível confirmar o mês do OFX. Use o arquivo original do
            Nubank.
          </p>
        );
      if (cycle !== p.cycle)
        return (
          <p role="alert">
            Faturas diferentes. PDF de {br(p.cycle)} e OFX de {br(cycle)}.
            Escolha o mesmo mês.
          </p>
        );
    }
    const rows =
      ofx?.rows ||
      saved.filter(
        (l) =>
          l.source?.startsWith("ofx:") &&
          (l.kind === "payment"
            ? (l.date >= p.start && l.date < p.end) ||
              p.rows.some(
                (r) =>
                  r.amount > 0 &&
                  /^pagamento em /i.test(r.name) &&
                  r.date === l.date,
              )
            : l.due.startsWith(p.cycle)),
      );
    if (!rows.length)
      return (
        <p>
          Sem OFX salvo para esta fatura. Selecione o arquivo para comparar.
        </p>
      );
    const { exact, issues, delta } = compare(p.rows, rows);
    function detail(label: string, r: Entry) {
      return (
        <div>
          {label} · {br(r.date)} · <b>{money(r.amount)}</b> · {r.name}
        </div>
      );
    }
    return (
      <>
        <small>
          {ofx
            ? "OFX selecionado"
            : "Lançamentos salvos do OFX, incluindo edições"}{" "}
          · {rows.length} registros
        </small>
        <strong role="status">
          {exact} pares iguais · {issues.length} itens para revisar
        </strong>
        <span>Diferença líquida (PDF − OFX) · {money(delta)}</span>
        {(p.skipped > 0 || !!ofx?.ignored) && (
          <p role="alert">
            Leitura parcial. Confira as linhas ignoradas nos arquivos.
          </p>
        )}
        {issues.length > 0 && (
          <div
            style={{
              maxHeight: 280,
              overflowY: "auto",
              overflowWrap: "anywhere",
            }}
          >
            {issues.map((item, i) => (
              <div
                key={i}
                style={{ paddingBlock: 8, borderTop: "1px solid currentColor" }}
              >
                <strong>{item.label}</strong>
                {item.pdf && detail("PDF", item.pdf)}
                {item.ofx && detail("OFX", item.ofx)}
              </div>
            ))}
          </div>
        )}
      </>
    );
  }
  return (
    <section className="routeBox" aria-label="Conferência de fatura">
      <strong>PDF × OFX{pdf && " · " + br(pdf.cycle)}</strong>
      <label>
        {batch
          ? "Conferir com o PDF do Nubank (opcional)"
          : "Comparar com o OFX original (opcional)"}
        <input
          disabled={busy}
          type="file"
          accept={batch ? ".pdf" : ".ofx"}
          onChange={(e) => load(e.target.files?.[0])}
        />
      </label>
      {busy ? (
        <span>Lendo arquivo…</span>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : (
        pdf && report(pdf)
      )}
      <small>
        Use o mesmo cartão e mês. A conferência não altera os lançamentos.
      </small>
    </section>
  );
}
