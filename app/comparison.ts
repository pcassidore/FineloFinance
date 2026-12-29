export type Entry = { date: string; name: string; amount: number };
const months = "JAN FEV MAR ABR MAI JUN JUL AGO SET OUT NOV DEZ".split(" ");
export function readInvoice(raw: string) {
  const header = raw.match(/FATURA\s+\d{2}\s+([A-Z]{3})\s+(\d{4})/i);
  const month = months.indexOf(header?.[1].toUpperCase() || "") + 1;
  if (
    !header ||
    !month ||
    !/TRANSAÇÕES DE \d\d [A-Z]{3} A \d\d [A-Z]{3}/i.test(raw)
  )
    return;
  const cycle = header[2] + "-" + String(month).padStart(2, "0");
  const rows: Entry[] = [];
  let skipped = 0;
  for (const line of raw.slice(raw.search(/TRANSAÇÕES DE/i)).split("\n")) {
    const m = line.trim().match(/^(\d\d) ([A-Z]{3}) (.+)$/i);
    if (!m) continue;
    const mo = months.indexOf(m[2].toUpperCase()) + 1;
    const fields = m[3].match(/^(.+?)\s+([−–-]?)\s*R\$\s*([\d.]+,\d\d)$/);
    const d = new Date(
      Date.UTC(+header[2] - Number(mo > month), mo - 1, +m[1]),
    );
    if (!fields || !mo || d.getUTCDate() !== +m[1] || !+m[1]) {
      skipped++;
      continue;
    }
    const amount =
      Number(fields[3].replace(/[.,]/g, "")) * (fields[2] ? 1 : -1);
    if (!Number.isSafeInteger(amount) || !amount) {
      skipped++;
      continue;
    }
    rows.push({
      date: d.toISOString().slice(0, 10),
      name: fields[1].replace(/^•+\s*\d{4}\s*/, ""),
      amount,
    });
  }
  const span = raw.match(
    /TRANSAÇÕES DE (\d\d) ([A-Z]{3}) A (\d\d) ([A-Z]{3})/i,
  )!;
  function boundary(day: string, abbr: string) {
    const m = months.indexOf(abbr.toUpperCase()) + 1;
    return (
      String(+header![2] - Number(m > month)) +
      "-" +
      String(m).padStart(2, "0") +
      "-" +
      day
    );
  }
  return {
    cycle,
    rows,
    skipped,
    start: boundary(span[1], span[2]),
    end: boundary(span[3], span[4]),
  };
}
export function ofxCycle(filename: string, header: string) {
  const file = filename.match(/(\d{4}-\d\d)-\d\d\.ofx$/i)?.[1];
  const end = header.match(/<DTEND>\s*(\d{4})(\d\d)\d\d/i);
  const closing = end && end[1] + "-" + end[2];
  if (file && closing && file !== closing) return null;
  return file || closing;
}
function key(r: Entry) {
  const s = r.name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (
    r.amount > 0 &&
    /^(pagamento em \d\d [a-z]{3}|pagamento recebido|recebimento de pagamento)$/.test(
      s,
    )
  )
    return "pagamento";
  return s
    .replace(/^estorno (de )?/, "")
    .replace(/^pix no credito /, "")
    .replace(/^uber (pending|trip)$/, "uber trip");
}
export function compare(pdf: Entry[], ofx: Entry[]) {
  const left = new Set(pdf.map((_, i) => i)),
    right = new Set(ofx.map((_, i) => i));
  const a = pdf.map(key),
    b = ofx.map(key);
  const issues: { label: string; pdf?: Entry; ofx?: Entry }[] = [];
  let exact = 0;
  const eligible = (i: number, j: number) =>
    a[i] &&
    a[i] === b[j] &&
    Math.sign(pdf[i].amount) === Math.sign(ofx[j].amount) &&
    Math.abs(Date.parse(pdf[i].date) - Date.parse(ofx[j].date)) <= 3 * 86400000;
  for (const i of left) {
    const j = [...right].find(
      (j) =>
        pdf[i].date === ofx[j].date &&
        pdf[i].amount === ofx[j].amount &&
        eligible(i, j),
    );
    if (j !== undefined) {
      left.delete(i);
      right.delete(j);
      exact++;
    }
  }
  for (const level of [0, 1, 2]) {
    const fits = (i: number, j: number) =>
      eligible(i, j) &&
      (level === 2 ||
        (level === 1
          ? pdf[i].amount === ofx[j].amount
          : pdf[i].date === ofx[j].date &&
            Math.abs(pdf[i].amount - ofx[j].amount) === 1));
    for (const i of left) {
      const candidates = [...right].filter((j) => fits(i, j));
      const j = candidates[0];
      if (
        candidates.length !== 1 ||
        [...left].some((k) => k !== i && fits(k, j))
      )
        continue;
      left.delete(i);
      right.delete(j);
      issues.push({
        pdf: pdf[i],
        ofx: ofx[j],
        label:
          pdf[i].date === ofx[j].date
            ? "Valor"
            : pdf[i].amount === ofx[j].amount
              ? "Data"
              : "Data e valor",
      });
    }
  }
  for (const i of left)
    issues.push({
      pdf: pdf[i],
      label: [...right].some((j) => eligible(i, j))
        ? "Par incerto"
        : "Sem par no OFX",
    });
  for (const j of right)
    issues.push({
      ofx: ofx[j],
      label: [...left].some((i) => eligible(i, j))
        ? "Par incerto"
        : "Sem par no PDF",
    });
  const sum = (rows: Entry[]) => rows.reduce((n, r) => n + r.amount, 0);
  return { exact, issues, delta: sum(pdf) - sum(ofx) };
}
