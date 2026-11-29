#!/usr/bin/env node
// Copia o trace de cada execução do `claude plugin eval` (rodado com --keep-temp) para uma pasta do artifact.
// node .github/scripts/eval-traces.mjs <eval-results.json> <pasta de saída>
// O repo é público: o valor de SEGREDO_1/SEGREDO_2 (as credenciais do CI) é trocado por <redigido> se aparecer.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [resultados, saida] = process.argv.slice(2);
const j = JSON.parse(readFileSync(resultados, "utf8"));
const segredos = [process.env.SEGREDO_1, process.env.SEGREDO_2].filter((s) => s && s.length >= 8);
mkdirSync(saida, { recursive: true });
let copiados = 0;
for (const c of j.cases ?? []) {
  for (const [braco, execucoes] of Object.entries(c.arms ?? {})) {
    (execucoes ?? []).forEach((r, i) => {
      if (!r.tracePath || !existsSync(r.tracePath)) {
        console.log(`${c.name} (${braco} #${i + 1}): sem trace`);
        return;
      }
      let texto = readFileSync(r.tracePath, "utf8");
      for (const s of segredos) texto = texto.split(s).join("<redigido>");
      writeFileSync(join(saida, `${c.name}.${braco}.${i + 1}.jsonl`), texto);
      copiados++;
    });
  }
}
console.log(`${copiados} trace(s) copiados para ${saida}`);
