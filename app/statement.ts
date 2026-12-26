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
export async function parseStatement(
  file: File,
  reader?: (f: File) => Promise<string>,
) {
  if (file.size > 10000000) throw Error("Use um extrato de até 10 MB.");
  const pdf = file.name.toLowerCase().endsWith(".pdf");
  if (pdf && !reader) throw Error("Leitor de PDF indisponível");
  const raw = pdf ? await reader!(file) : await file.text();
  const fmt = pdf
    ? "pdf"
    : file.name.toLowerCase().endsWith(".ofx")
      ? "ofx"
      : "csv";
  let ignored = 0;
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .filter((l) => l.trim());
  const rows: Item[] = [];
  function add(date: string, name: string, amount: string, key = "") {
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
    if (!cents) throw Error("O extrato tem um lançamento zerado.");
    rows.push({ date, name, amount: cents, source: key ? "ofx:" + key : "" });
  }
  if (pdf) {
    const years = new Set(raw.match(/\b20\d{2}\b/g) || []);
    for (const line of lines) {
      const head = line.match(/^(\d\d\/\d\d(?:\/(?:20\d\d|\d\d))?)\s+(.+)$/);
      if (!head || /^saldo\b/i.test(head[2])) continue;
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
        ignored++;
        continue;
      }
      add(
        date,
        fields[1],
        /[Dd-]/.test(fields[3]) && !value.startsWith("-") ? "-" + value : value,
      );
    }
    if (!rows.length)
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
        tag("MEMO") || tag("NAME"),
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
      /^(descricao|historico|titulo|description|title)$/,
      /^(valor|amount)$/,
    ].map((re) => names.findIndex((h) => re.test(h)));
    if (Math.min(d, n, v) < 0)
      throw Error("Use o cabeçalho Data;Descrição;Valor no CSV.");
    for (const line of lines) {
      const cols = fields(line, sep);
      if (cols.length !== names.length)
        throw Error("Confira os separadores das colunas do CSV.");
      add(cols[d] || "", cols[n], cols[v]);
    }
  }
  if (!rows.length || rows.length > 500)
    throw Error("Selecione de 1 a 500 registros por arquivo.");
  const digest = await hash(raw);
  rows.forEach((r, i) => {
    if (!r.source) r.source = fmt + ":" + digest + ":" + i;
  });
  return { rows, fmt, digest, header: raw.slice(0, 700), ignored };
}
