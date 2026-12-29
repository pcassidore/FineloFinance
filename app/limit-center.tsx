import { InvoiceCheck } from "./invoice-check";
import { readInvoice } from "./comparison";
import { useState } from "react";
import { allocation, forecast, type Card, type LimitEvent } from "./cycle";
import { client, type Data } from "./finance";
import { parseMoney, pdfLimit, limitTable } from "./statement";
import { readPDF } from "./pdf-statement";
import type { settlement, cardAnalysis } from "./reconciliation";
import { dateKey } from "./finance";
import "./planning.css";

const labels = {
  main: "Principal disponível",
  nupay: "Adicional utilizado · NuPay",
  pix: "Adicional utilizado · Pix",
  combined: "Adicionais utilizados · soma",
  split: "Divisão manual",
  auto: "Regra automática",
};
type Measure = Exclude<LimitEvent["kind"], "split" | "auto">;
const decimal = (n: number) => (n / 100).toFixed(2).replace(".", ",");
function cents(s: string) {
  try {
    return parseMoney(s);
  } catch {
    return -1;
  }
}
type Props = {
  data: Data;
  card: Card;
  ledger: ReturnType<typeof settlement>;
  analysis: ReturnType<typeof cardAnalysis>;
  money: (v: number) => string;
  done: (next: Data) => Promise<void>;
  pdf?: number;
};
export function LimitCenter({
  data,
  card,
  ledger,
  analysis,
  money,
  done,
  pdf,
}: Props) {
  const [documentPDF, setDocumentPDF] =
    useState<ReturnType<typeof readInvoice>>();
  const [table, setTable] = useState<ReturnType<typeof limitTable>>();
  const [field, choose] = useState<Measure | "">(
    pdf === undefined ? "main" : "",
  );
  const [value, setValue] = useState(pdf === undefined ? "" : decimal(pdf));
  const [message, notify] = useState(
    pdf === undefined
      ? ""
      : "Valor do PDF. Confira se inclui Pix ou somente NuPay.",
  );
  const [saving, busy] = useState(false);
  const [query, search] = useState(""),
    [id, select] = useState(""),
    [portion, setPortion] = useState("");
  const history = card.history || [];
  const compute = (c: Card) =>
    forecast(c, ledger, analysis.net, dateKey(), analysis.matches);
  const plan = compute(card);
  const values = {
    main: Math.max(0, plan.available),
    nupay: plan.nuPayUsed,
    pix: plan.pixUsed,
    combined: plan.additional,
  };
  const choices = ledger.rows
    .filter(
      (l) =>
        l.card === card.id &&
        l.amount < 0 &&
        analysis.net.get(l.id)! < 0 &&
        l.name.toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) => b.due.localeCompare(a.due) || b.date.localeCompare(a.date));
  const line = choices.find((l) => l.id === id);
  const part = line && allocation(card, line);
  const extra = cents(portion),
    reported = cents(value);
  const valid = line && extra >= 0 && extra <= -line.amount;
  const difference = (v: number) =>
    v === 0 ? "Conferido" : (v > 0 ? "+" : "") + money(v);
  function event(
    kind: LimitEvent["kind"],
    amount: number,
    base: number,
    item_id: string | null = null,
  ): LimitEvent {
    return {
      kind,
      reported: amount,
      calculated: base,
      item_id,
      id: Date.now(),
      created_at: new Date().toISOString(),
    };
  }
  const preview =
    valid && line
      ? compute({
          ...card,
          history: [event("split", extra, 0, line.id), ...history],
        })
      : null;
  async function save(e: LimitEvent) {
    if (saving) return;
    busy(true);
    notify("");
    try {
      if (data.user !== "demo") {
        const { error } = await client!
          .from("limit_history")
          .insert({
            group_id: data.group,
            card_id: card.id,
            kind: e.kind,
            item_id: e.item_id,
            reported: e.reported,
            calculated: e.calculated,
          })
          .select("id")
          .single();
        if (error) throw error;
      }
      await done({
        ...data,
        cards: data.cards?.map((c) =>
          c.id === card.id ? { ...c, history: [e, ...history] } : c,
        ),
      });
      notify("Registro salvo no histórico.");
      if (e.item_id) select("");
      else setValue("");
    } catch {
      notify(
        "Não foi possível confirmar. Confira o histórico antes de repetir.",
      );
    } finally {
      busy(false);
    }
  }
  async function extract(file: File) {
    busy(true);
    setValue("");
    setTable(undefined);
    setDocumentPDF(undefined);
    notify("Lendo PDF…");
    try {
      if (file.size > 10000000) throw Error("Use um PDF de até 10 MB.");
      const raw = await readPDF(file);
      setDocumentPDF(readInvoice(raw));
      const summary = limitTable(raw);
      setTable(summary);
      if (
        summary?.cells.some(
          (c) => c.name === "NuPay" || c.name === "Pix e boleto",
        )
      ) {
        choose("");
        notify("Confira a data do PDF antes de comparar com a posição atual.");
        return;
      }
      const amount = pdfLimit(raw);
      if (amount === undefined)
        throw Error(
          "Não foi possível separar o valor utilizado. Confira se há linhas sobrepostas e informe o valor do aplicativo.",
        );
      setValue(decimal(amount));
      choose("");
      notify(
        "Valor do PDF. Confira o cartão, a data e quais limites estão incluídos antes de registrar.",
      );
    } catch (e) {
      notify(e instanceof Error ? e.message : "Confira o arquivo.");
    } finally {
      busy(false);
    }
  }
  if (card.owner !== data.user)
    return <p>{card.name} · A conciliação está disponível para o titular.</p>;
  return (
    <article className="cardCenter projection limitCenter">
      <h3>{card.name} · Conciliação de limites</h3>
      <p>
        Compare os valores da mesma data. O registro preserva o cálculo atual e
        não modifica a fatura.
      </p>
      <div className="duo">
        <label>
          Indicador
          <select
            disabled={saving}
            value={field}
            onChange={(e) => {
              choose(e.target.value as Measure);
            }}
          >
            <option value="" disabled>
              Escolha o limite do PDF
            </option>
            {(Object.keys(values) as Measure[]).map((k) => (
              <option value={k} key={k}>
                {labels[k]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Valor no banco (R$)
          <input
            disabled={saving}
            inputMode="decimal"
            placeholder="0,00"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
      </div>
      <div className="cardFigures">
        <span>
          Estimativa do Finelo<b>{field ? money(values[field]) : "—"}</b>
        </span>
        <span>
          Banco menos Finelo
          <b>
            {field && reported >= 0
              ? difference(reported - values[field])
              : "—"}
          </b>
        </span>
      </div>
      <button
        className="primary"
        disabled={
          !field || saving || reported < 0 || (!card.limit && field === "main")
        }
        onClick={() => field && save(event(field, reported, values[field]))}
      >
        Registrar conferência
      </button>
      <details>
        <summary>Ler limite adicional de um PDF</summary>
        <p>
          Em tabelas, confira a coluna Utilizado do NuPay. Se o texto estiver
          sobreposto, informe o valor do aplicativo. O PDF é lido neste
          dispositivo, sem importar compras.
        </p>
        <input
          aria-label="PDF da fatura"
          disabled={saving}
          type="file"
          accept=".pdf"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void extract(f);
            e.target.value = "";
          }}
        />
      </details>
      <p role="status">{message}</p>
      {documentPDF && (
        <InvoiceCheck
          key={card.id}
          invoice={documentPDF}
          money={money}
          saved={(data.lines || []).filter((l) => l.card === card.id)}
        />
      )}
      {table && (
        <section>
          <h3>Limites do PDF · {table.date || "confira a emissão"}</h3>
          <p>
            Valores na emissão da fatura. A coluna Disponível é reproduzida como
            consta no documento.
          </p>
          {table.cells.map((c) => (
            <div key={c.name} className="cardFigures">
              <b>{c.name}</b>
              <span>
                Utilizado<b>{money(c.used)}</b>
              </span>
              <span>
                Disponível<b>{money(c.available)}</b>
              </span>
              {(c.name === "NuPay" || c.name === "Pix e boleto") && (
                <button
                  type="button"
                  className="link"
                  disabled={saving}
                  onClick={() => {
                    choose(c.name === "NuPay" ? "nupay" : "pix");
                    setValue(decimal(c.used));
                    notify(
                      "Valor do PDF selecionado. Confira a data antes de registrar.",
                    );
                  }}
                >
                  Comparar uso de {c.name}
                </button>
              )}
            </div>
          ))}
        </section>
      )}
      <details>
        <summary>Dividir compra entre limites</summary>
        <p>
          Escolha uma compra ou parcela. A proporção também vale para parcelas
          estimadas a partir dela. Cada parcela já importada tem sua própria
          divisão.
        </p>
        <label>
          Buscar compra
          <input
            type="search"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              select("");
            }}
          />
        </label>
        <label>
          Compra ou parcela
          <select
            value={id}
            onChange={(e) => {
              select(e.target.value);
              const x = choices.find((l) => l.id === e.target.value);
              if (x) setPortion(decimal(allocation(card, x).extra));
            }}
          >
            <option value="">Selecione</option>
            {choices.map((l) => (
              <option key={l.id} value={l.id}>
                {l.due.split("-").reverse().join("/")} · {l.name} · {l.position}
                /{l.count} · {money(-l.amount)}
              </option>
            ))}
          </select>
        </label>
        {line && part && (
          <>
            <label>
              Adicional {part.source === "pix" ? "Pix" : "NuPay"} (R$)
              <input
                inputMode="decimal"
                value={portion}
                onChange={(e) => setPortion(e.target.value)}
              />
            </label>
            {preview ? (
              <div className="cardFigures">
                <span>
                  Parte no limite principal<b>{money(-line.amount - extra)}</b>
                </span>
                <span>
                  Disponível após a divisão
                  <b>
                    {card.limit
                      ? money(Math.max(0, preview.available))
                      : "Sem limite cadastrado"}
                  </b>
                </span>
              </div>
            ) : (
              <p>Informe de zero a {money(-line.amount)}.</p>
            )}
            <button
              className="primary"
              disabled={saving || !valid}
              onClick={() => save(event("split", extra, part.extra, line.id))}
            >
              Salvar divisão
            </button>
            {part.manual && (
              <button
                className="secondary"
                disabled={saving}
                onClick={() =>
                  save(event("auto", part.automatic, part.extra, line.id))
                }
              >
                Restaurar regra automática
              </button>
            )}
          </>
        )}
      </details>
      <h3>Histórico de divergências e divisões</h3>
      {!history.length && <p>Nenhuma conferência registrada.</p>}
      {history.map((e) => {
        const item = ledger.rows.find((l) => l.id === e.item_id);
        return (
          <div className="cardFigures" key={e.id}>
            <small>
              {new Date(e.created_at).toLocaleString("pt-BR")} ·{" "}
              {labels[e.kind]}
            </small>
            {e.item_id ? (
              <span>
                {item?.name || "Compra indisponível"} · adicional
                <b>
                  {money(e.calculated)} → {money(e.reported)}
                </b>
              </span>
            ) : (
              <>
                <span>
                  Banco {money(e.reported)} · Finelo {money(e.calculated)}
                  <b>{difference(e.reported - e.calculated)}</b>
                </span>
              </>
            )}
          </div>
        );
      })}
    </article>
  );
}
