export function parseMoney(raw: string) {
  const s = raw.trim().replace(/^R\$\s*/, "");
  if (!/^-?(?:\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)$/.test(s))
    throw Error("Confira o valor em reais. Use até duas casas decimais.");
  const value = Math.round(
    Number(s.replace(/\.(?=\d{3}(?:\.|,|$))/g, "").replace(",", ".")) * 100,
  );
  if (!Number.isSafeInteger(value) || Math.abs(value) > 99999999999999)
    throw Error("Valor fora do limite.");
  return value;
}
export type Item = {
  name: string;
  amount: number;
  date: string;
  source: string;
  categoryId?: string;
};
function fields(row: string, sep: string) {
  const parts = [""];
  let quote = false;
  for (let i = 0; i < row.length; i++) {
    const c = row[i];
    if (c === '"') {
      if (quote && row[i + 1] === '"') {
        parts[parts.length - 1] += '"';
        i++;
      } else quote = !quote;
    } else if (c === sep && !quote) parts.push("");
    else parts[parts.length - 1] += c;
  }
  if (quote) throw Error("Confira as aspas no CSV.");
  return parts.map((s) => s.trim());
}
export async function hash(s: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(s),
  );
  return Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
export type FileKind = "bank" | "card" | "unknown" | "mixed";
export function identify(file: string, raw: string): FileKind {
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  const body = normalize(raw),
    head = body.slice(0, 1800),
    name = normalize(file).replace(/[_-]/g, " ");
  const card =
    /<(?:creditcardmsgsrs|ccstmt|ccacct|accttype>\s*creditcard)/.test(body) ||
    /\bfatura\b|cartao de credito|credit card/.test(name) ||
    /total (?:da )?fatura|fatura (?:do cartao|com vencimento|atual)|limite de credito|pagamento minimo|^date,title,amount/m.test(
      head,
    ) ||
    /(?:^|\n)fatura\b|(?:^|[,;])parcela(?:s| atual)?[,;\r\n]|<accttype>\s*credit\b/.test(
      head,
    );
  const bank =
    /<(?:bankacctfrom|bankmsg[s]?rs|stmtrs|accttype>\s*(checking|savings))/.test(
      body,
    ) ||
    /extrato (?:de )?conta|saldo anterior|saldo em conta|conta corrente/.test(
      head,
    ) ||
    /data,valor,identificador,descri/.test(head);
  if (card && bank) return "mixed";
  return card ? "card" : bank ? "bank" : "unknown";
}
export async function readSource(
  file: File,
  reader?: (f: File) => Promise<string>,
) {
  if (file.size > 10000000) throw Error("Use um extrato de até 10 MB.");
  if (file.name.toLowerCase().endsWith(".pdf")) {
    if (!reader) throw Error("Leitor de PDF indisponível");
    return reader(file);
  }
  const raw = await file.text();
  return raw.includes("\uFFFD")
    ? new TextDecoder("windows-1252").decode(await file.arrayBuffer())
    : raw;
}
export function pdfLimit(text: string) {
  const values = new Set<number>();
  const normalized = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\S\n]+/g, " ");
  // Nubank: only accept one clearly labelled row with both currency cells.
  // Overlapping rows can interleave the amounts during PDF text extraction.
  let header = -20,
    usedFirst = true;
  const table = normalized
    .toLowerCase()
    .split("\n")
    .map((l) => l.trim());
  for (const [index, line] of table.entries()) {
    if (
      /^(?:limites? )?(?:utilizado disponivel|disponivel utilizado)$/.test(line)
    ) {
      header = index;
      usedFirst = line.indexOf("utilizado") < line.indexOf("disponivel");
      continue;
    }
    if (index - header > 10 || !/^limite adicional\b/.test(line)) continue;
    if (
      /pix|boleto/.test(line) &&
      !/nu ?pay|limite adicional.*limite adicional/.test(line)
    )
      continue;
    const row = line.match(
      /^limite adicional(?: (?:de |do |para )?nu ?pay)?\s*(?:r\$ *)?([\d.]+,\d{2}) +(?:r\$ *)?([\d.]+,\d{2})$/,
    );
    if (!row) return undefined;
    values.add(parseMoney(row[usedFirst ? 1 : 2]));
  }
  for (const m of normalized.matchAll(
    /(?:^|\n) *(?:valor (?:do )?)?limite adicional(?: (?:do )?nupay)? (?:utilizado|em uso|usado)(?: (?:no )?nupay)? *[:\-]? *(?:\n *)?(?:R\$ *)?((?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}) *(?=\n|$)/gi,
  ))
    values.add(parseMoney(m[1]));
  return values.size === 1 ? [...values][0] : undefined;
}
export function limitTable(text: string) {
  const rows = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/\r?\n/)
    .map((x) => x.trim().replace(/\s+/g, " "));
  const date = text.match(
    /data de emiss.o da fatura\s*\((\d\d\/\d\d\/\d{4})\)/i,
  )?.[1];
  const cells: { name: string; used: number; available: number }[] = [];
  const heads = rows.filter((r) =>
    /^(utilizado disponivel|disponivel utilizado)$/.test(r),
  );
  if (heads.length !== 1) return;
  const header = heads[0],
    first = header.startsWith("utilizado");
  const toCents = (v: string) =>
    parseMoney(v.replace(/[−–]/g, "-").replace(/r\$ */, ""));
  for (const row of rows.slice(
    rows.indexOf(header) + 1,
    rows.indexOf(header) + 11,
  )) {
    if (row.startsWith("valor maximo")) break;
    const m = row.match(
      /^(limite total|pre-aprovado|nu limite garantido|limite adicional (?:de |do )?(?:nupay|pix e boleto)) ([-−–]?r\$ *[\d.]+,\d{2}) ([-−–]?r\$ *[\d.]+,\d{2})$/,
    );
    if (!m) {
      if (row.startsWith("limite adicional")) return;
      continue;
    }
    const name = m[1].includes("nupay")
      ? "NuPay"
      : m[1].includes("pix")
        ? "Pix e boleto"
        : m[1] === "pre-aprovado"
          ? "Pré-aprovado"
          : m[1] === "limite total"
            ? "Limite total"
            : "Nu Limite Garantido";
    if (cells.some((c) => c.name === name)) return;
    cells.push({
      name,
      used: toCents(m[first ? 2 : 3]),
      available: toCents(m[first ? 3 : 2]),
    });
  }
  if (cells.length) return { date, cells };
}
export type Batch = Awaited<ReturnType<typeof parseStatement>>;
export async function parseStatement(
  file: File,
  reader?: (f: File) => Promise<string>,
  source?: string,
) {
  const pdf = file.name.toLowerCase().endsWith(".pdf");
  const raw = source ?? (await readSource(file, reader));
  const fmt = pdf
    ? "pdf"
    : file.name.toLowerCase().endsWith(".ofx")
      ? "ofx"
      : "csv";
  let ignored = 0,
    zero = 0;
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .filter((l) => l.trim());
  const rows: Item[] = [];
  function add(date: string, name: string, amount: string, key = "") {
    if (amount && parseMoney(amount) === 0) {
      zero++;
      return;
    }
    date = date.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, "$3-$2-$1");
    if (
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      !name?.trim() ||
      name.length > 200 ||
      !amount
    )
      throw Error(
        "Confira data, descrição e valor no registro " +
          (rows.length + 1) +
          ".",
      );
    const cents = parseMoney(amount);

    rows.push({ date, name, amount: cents, source: key ? "ofx:" + key : "" });
  }
  if (pdf) {
    const years = new Set(raw.match(/\b20\d{2}\b/g) || []);
    for (const line of lines) {
      const head = line.match(/^(\d\d\/\d\d(?:\/(?:20\d\d|\d\d))?)\s+(.+)$/);
      if (!head || /^(?:saldo|limite adicional)\b/i.test(head[2])) continue;
      let date = head[1];
      if (date.length === 5 && years.size === 1) date += "/" + [...years][0];
      if (date.length === 8) date = date.slice(0, 6) + "20" + date.slice(6);
      const fields = head[2]
        .replace(/[−–]/g, "-")
        .match(
          /^(.+?)\s+(?:R\$\s*)?([+-]?\s*(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})\s*([CD+-]?)(?:\s+(?:R\$\s*)?[+-]?[\d.]+,\d{2}\s*[CD+-]?)?$/i,
        );
      if (date.length !== 10 || !fields || /\bsaldo\b/i.test(fields[1])) {
        ignored++;
        continue;
      }
      const value = fields[2].replace(/[+\s]/g, "");
      if (!parseMoney(value)) {
        zero++;
        continue;
      }
      add(
        date,
        fields[1],
        /[Dd-]/.test(fields[3]) && !value.startsWith("-") ? "-" + value : value,
      );
    }
    if (!rows.length && !zero && limitTable(raw))
      throw Error(
        "Limites identificados. Use Cartões → Conciliação de limites → Ler limite adicional de um PDF. Para importar as compras deste formato, use o OFX.",
      );
    if (!rows.length && !zero)
      throw Error(
        "Não encontrei lançamentos com data, descrição e valor. Confira se o PDF tem texto selecionável e datas com ano.",
      );
  } else if (fmt === "ofx") {
    for (const block of raw.split(/<STMTTRN>/i).slice(1)) {
      const part = block.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0];
      const tag = (key: string) =>
        part
          .match(new RegExp("<" + key + ">([^<\\r\\n]+)", "i"))?.[1]
          ?.trim() || "";
      add(
        tag("DTPOSTED")
          .slice(0, 8)
          .replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3"),
        tag("MEMO") || tag("NAME") || "Lançamento OFX",
        tag("TRNAMT"),
        tag("FITID"),
      );
    }
  } else {
    const header = lines.shift() || "",
      sep = header.includes(";") ? ";" : ",";
    const names = fields(header, sep).map((n) =>
      n
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, ""),
    );
    const [d, n, v] = [
      /^(data|date)$/,
      /^(descricao|historico|titulo|description|title|estabelecimento)$/,
      /^(valor|amount)$/,
    ].map((re) => names.findIndex((h) => re.test(h)));
    if (Math.min(d, n, v) < 0)
      throw Error("Use o cabeçalho Data;Descrição;Valor no CSV.");
    const position = names.findIndex((n) =>
      /^(parcela|parcela atual|numero da parcela)$/.test(n),
    );
    const count = names.findIndex((n) =>
      /^(parcelas|total de parcelas|total parcelas)$/.test(n),
    );
    for (const line of lines) {
      const cols = fields(line, sep);
      if (cols.length !== names.length)
        throw Error("Confira os separadores das colunas do CSV.");
      const part = cols[position]?.trim();
      const suffix =
        part && /^\d+\s*(\/|de)\s*\d+$/i.test(part)
          ? part
          : part && /^\d+$/.test(part) && /^\d+$/.test(cols[count])
            ? part + "/" + cols[count]
            : "";
      add(
        cols[d] || "",
        suffix ? cols[n] + " · Parcela " + suffix : cols[n],
        cols[v],
      );
    }
  }
  if (!rows.length && zero)
    throw Error("O arquivo contém apenas valores zerados. Nada foi importado.");
  if (!rows.length || rows.length > 500)
    throw Error("Selecione de 1 a 500 registros por arquivo.");
  const ledgerAmount =
    fmt === "ofx" && identify(file.name, raw) === "card"
      ? raw.match(/<LEDGERBAL>\s*<BALAMT>\s*(-?\d+(?:\.\d{1,2})?)\s*</i)?.[1]
      : undefined;
  const digest = await hash(raw);
  rows.forEach((r, i) => {
    if (!r.source) r.source = fmt + ":" + digest + ":" + i;
  });
  return {
    rows,
    fmt,
    digest,
    additionalUsed: pdf ? pdfLimit(raw) : undefined,
    ledgerBalance:
      ledgerAmount === undefined ? undefined : parseMoney(ledgerAmount),
    header: raw.slice(0, 700),
    ignored,
    zero,
    filename: file.name,
    kind: identify(file.name, raw),
  };
}
