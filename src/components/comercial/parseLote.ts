export type LinhaLote = Record<string, string | boolean>;

const SIM = ["true", "1", "sim", "s", "x", "yes"];

// CSV com cabeçalho, separado por vírgula ou ponto e vírgula, com aspas.
function parseCsv(texto: string): LinhaLote[] {
  const sep = texto.split("\n")[0].includes(";") ? ";" : ",";
  const linhas: string[][] = [[]];
  let campo = "", aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linhas[linhas.length - 1].push(campo); campo = ""; }
    else if (c === "\n") { linhas[linhas.length - 1].push(campo); campo = ""; linhas.push([]); }
    else if (c !== "\r") campo += c;
  }
  linhas[linhas.length - 1].push(campo);
  const [cabecalho, ...resto] = linhas.filter((l) => l.some((v) => v.trim()));
  return resto.map((l) => Object.fromEntries(cabecalho.map((k, i) => [k.trim().toLowerCase(), (l[i] ?? "").trim()])));
}

export function parseLote(bruto: string): LinhaLote[] {
  const texto = bruto.trim().replace(/^```(json|csv)?\s*|\s*```$/g, "");
  let linhas: LinhaLote[];
  if (texto.startsWith("[")) {
    const json = JSON.parse(texto);
    if (!Array.isArray(json) || json.some((x) => typeof x !== "object" || !x)) throw new Error("O JSON precisa ser uma lista de leads.");
    linhas = json;
  } else linhas = parseCsv(texto);

  const validos: Record<string, string[]> = {
    canal_principal: ["whatsapp", "instagram"],
    contato_tipo: ["dono", "atendente", "desconhecido"],
    prioridade: ["a", "b", "c"],
    variante: ["a", "b"],
  };
  return linhas.map((l, i) => {
    const out: LinhaLote = {};
    for (const [k, v] of Object.entries(l)) if (v !== null && v !== "") out[k] = String(v);
    for (const s of ["s1", "s2", "s3", "s4", "s5"]) out[s] = SIM.includes(String(l[s] ?? "").toLowerCase());
    for (const [campo, opcoes] of Object.entries(validos)) {
      if (out[campo] === undefined) continue;
      const v = String(out[campo]).toLowerCase();
      if (!opcoes.includes(v)) throw new Error(`Linha ${i + 1}: ${campo} "${out[campo]}" inválido. Use ${opcoes.join(", ")}.`);
      out[campo] = v;
    }
    return out;
  });
}
