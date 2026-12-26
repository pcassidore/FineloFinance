function clean(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
const banks: Record<string, string> = {
  "341": "Itaú",
  "260": "Nubank",
  "033": "Santander",
  "001": "Banco do Brasil",
  "237": "Bradesco",
  "077": "Inter",
  "104": "Caixa",
  "336": "C6 Bank",
  "748": "Sicredi",
  "756": "Sicoob",
};
export function detectBank(file: string, text: string) {
  const code = text.match(/<BANKID>\s*0*(\d{3})\b/i)?.[1];
  if (code && banks[code]) return banks[code];
  for (const part of [file, text.slice(0, 700)]) {
    const s = " " + clean(part) + " ";
    const names = [
      ...Object.values(banks),
      "Mercado Pago",
      "PicPay",
      "PagBank",
      "Banco PAN",
    ].filter((b) => s.includes(" " + clean(b) + " "));
    if (names.length === 1) return names[0];
    if (/\bnu pagamentos\b/.test(s)) return "Nubank";
  }
  return "";
}
const rules: [string, RegExp][] = [
  [
    "Alimentação",
    /\b(ifood|i food|uber eats|rappi|restaur\w*|lanch\w*|padaria|mercad[o]s?|supermerc\w*|atacadao|assai|carrefour|pizz\w*|burger|mcdonald\w*|cafe|hortifruti|acougue|sorveteria|alimentacao)\b/,
  ],
  [
    "Transporte",
    /\b(uber|99app|99pop|99|taxi|posto|combustivel|gasolina|metro|onibus|estacion\w*|pedagio|sem parar|bilhete unico|transporte)\b/,
  ],
  [
    "Saúde",
    /\b(farm\w*|drog\w*|hospital|laboratorio|clinica|medic\w*|odont\w*|unimed|saude|dentista)\b/,
  ],
  [
    "Lazer",
    /\b(netflix|spotify|disney|hbo|cinema|cinemark|show|ingresso\w*|teatro|prime video|steam|playstation|lazer|entretenimento)\b/,
  ],
  [
    "Moradia",
    /\b(aluguel|condominio|sabesp|enel|energia|saneamento|copel|cemig|moradia)\b/,
  ],
  ["Salário", /\b(salario|folha de pagamento|remuneracao)\b/],
];
export function cluster(name: string) {
  const n = clean(name);
  if (/\bmercado (pago|livre)\b/.test(n)) return "";
  return rules.find(([, rule]) => rule.test(n))?.[0] || "";
}
