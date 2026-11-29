// Leitura dos casos de eval (evals/<caso>/case.yaml e evals/<caso>/graders/*.md) para os testes.
// YAML mínimo, só com o que os casos usam: escalar, string entre aspas, mapa { a: b } e bloco `|`.
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const RAIZ = fileURLToPath(new URL("..", import.meta.url));

function valorYaml(bruto, chave) {
  const v = bruto.replace(/\s+#.*$/, "").trim();
  if (v.startsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  if (v.startsWith('"')) {
    if (chave === "pattern") throw new Error(`use aspas simples nos padrões (YAML com aspas duplas interpreta \\): ${v}`);
    return JSON.parse(v);
  }
  if (v.startsWith("{")) {
    return Object.fromEntries(v.slice(1, -1).split(",").map((par) => par.split(":").map((x) => x.trim())));
  }
  return /^\d+(\.\d+)?$/.test(v) ? Number(v) : v;
}

export const casosDeEval = () =>
  readdirSync(join(RAIZ, "evals")).filter((c) => {
    const dir = join(RAIZ, "evals", c);
    return statSync(dir).isDirectory() && (existsSync(join(dir, "case.yaml")) || existsSync(join(dir, "prompt.md")));
  });

export function gradersDoCaso(caso) {
  const dir = join(RAIZ, "evals", caso);
  const graders = [];
  const yaml = join(dir, "case.yaml");
  if (existsSync(yaml)) {
    let dentro = false;
    let atual = null;
    let bloco = null;
    for (const linha of readFileSync(yaml, "utf8").split(/\r?\n/)) {
      if (/^graders:/.test(linha)) { dentro = true; continue; }
      if (dentro && /^\S/.test(linha)) dentro = false;
      if (!dentro) continue;
      if (bloco && (/^ {6}/.test(linha) || linha.trim() === "")) { atual[bloco] += `${linha.slice(6)}\n`; continue; }
      bloco = null;
      const item = linha.match(/^  - name:\s*(.+)$/);
      if (item) { atual = { name: item[1].trim() }; graders.push(atual); continue; }
      const chave = linha.match(/^    ([a-z_]+):\s*(.*)$/);
      if (!chave || !atual) continue;
      if (chave[2].trim() === "|") { bloco = chave[1]; atual[bloco] = ""; }
      else atual[chave[1]] = valorYaml(chave[2], chave[1]);
    }
  }
  const pasta = join(dir, "graders");
  if (existsSync(pasta)) {
    for (const arq of readdirSync(pasta).filter((a) => a.endsWith(".md"))) {
      const [, fm, corpo] = readFileSync(join(pasta, arq), "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
      const g = { name: arq.replace(/\.md$/, "") };
      for (const l of fm.split(/\r?\n/)) {
        const m = l.match(/^([a-z_]+):\s*(.*)$/);
        if (m) g[m[1]] = valorYaml(m[2], m[1]);
      }
      if (corpo.trim() && g.criteria === undefined) g.criteria = corpo;
      graders.push(g);
    }
  }
  return graders;
}

// O --threshold do job de evals no CI: a nota mínima de cada caso.
export function thresholdDoCi() {
  const ci = readFileSync(join(RAIZ, ".github", "workflows", "ci.yml"), "utf8");
  return Number(ci.match(/--threshold\s+([\d.]+)/)[1]);
}
