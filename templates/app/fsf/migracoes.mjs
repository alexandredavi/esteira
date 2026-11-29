#!/usr/bin/env node
// Checagem de migrações da fábrica: as migrações em ./drizzle são só aditivas.
// Instalado por /fsf:dev (ensure.mjs tests) em scripts/fsf/migracoes.mjs; roda no CI.
//
// Por quê: o deploy migra antes do build, e um rollback da Vercel volta o código, não o banco.
// O código anterior precisa continuar funcionando com o banco novo. Por isso falha (exit 1) quando
// uma migração:
//   - apaga ou renomeia tabela, coluna ou schema (DROP TABLE, DROP COLUMN, DROP SCHEMA, RENAME, TRUNCATE);
//   - muda o tipo de uma coluna (ALTER COLUMN … TYPE) ou a torna obrigatória (SET NOT NULL);
//   - acrescenta coluna NOT NULL sem DEFAULT numa tabela existente (o código anterior não preenche).
// Índices e restrições podem ser criados e apagados: não perdem dado nem quebram o código anterior.
//
// Remoção de verdade (a coluna já não é usada desde uma story anterior) é uma decisão humana:
// a primeira linha da migração diz `-- fsf: destrutiva — <motivo>`, a spec registra a decisão,
// e o PR mostra a migração para quem aprova o merge. A checagem passa e lista o arquivo.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// A marca antiga (`-- esteira: destrutiva`), de antes do nome Fantastic Software Factory, continua valendo.
const MARCA = /^\s*--\s*(?:fsf|esteira):\s*destrutiva\s*[—-]\s*\S/i;

const REGRAS = [
  { re: /\bDROP\s+TABLE\b/i, motivo: "apaga uma tabela" },
  { re: /\bDROP\s+COLUMN\b/i, motivo: "apaga uma coluna" },
  { re: /\bDROP\s+SCHEMA\b/i, motivo: "apaga um schema" },
  { re: /\bTRUNCATE\b/i, motivo: "apaga os dados de uma tabela" },
  { re: /\bRENAME\b/i, motivo: "renomeia tabela ou coluna (o código anterior usa o nome antigo)" },
  { re: /\bALTER\s+COLUMN\s+"?[\w]+"?\s+(?:SET\s+DATA\s+)?TYPE\b/i, motivo: "muda o tipo de uma coluna" },
  { re: /\bALTER\s+COLUMN\s+"?[\w]+"?\s+SET\s+NOT\s+NULL\b/i, motivo: "torna obrigatória uma coluna que já existe" },
];

/** Comandos de um arquivo do drizzle-kit, sem os comentários. */
export function comandos(sql) {
  return sql
    .split(/-->\s*statement-breakpoint/i)
    .flatMap((parte) => parte.split(/;\s*(?:\r?\n|$)/))
    .map((c) => c.replace(/--[^\n]*$/gm, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** Problemas de um arquivo de migração. Puro e testável. */
export function analisarSql(sql) {
  const destrutivaAprovada = MARCA.test(sql.split(/\r?\n/).find((l) => l.trim()) ?? "");
  const problemas = [];
  for (const c of comandos(sql)) {
    for (const r of REGRAS) if (r.re.test(c)) problemas.push({ comando: c, motivo: r.motivo });
    if (/\bALTER\s+TABLE\b.*\bADD\s+(?:COLUMN\s+)?/i.test(c) && /\bNOT\s+NULL\b/i.test(c) && !/\bDEFAULT\b/i.test(c) && !/\bADD\s+CONSTRAINT\b/i.test(c)) {
      problemas.push({ comando: c, motivo: "coluna nova NOT NULL sem DEFAULT numa tabela existente" });
    }
  }
  return { destrutivaAprovada, problemas };
}

export function checarMigracoes(cwd = process.cwd()) {
  const pasta = join(cwd, "drizzle");
  if (!existsSync(pasta)) return { ok: true, arquivos: 0, falhas: [], aprovadas: [] };
  const arquivos = readdirSync(pasta).filter((n) => n.endsWith(".sql")).sort();
  const falhas = [];
  const aprovadas = [];
  for (const nome of arquivos) {
    const r = analisarSql(readFileSync(join(pasta, nome), "utf8"));
    if (!r.problemas.length) continue;
    (r.destrutivaAprovada ? aprovadas : falhas).push({ arquivo: `drizzle/${nome}`, problemas: r.problemas });
  }
  return { ok: falhas.length === 0, arquivos: arquivos.length, falhas, aprovadas };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const r = checarMigracoes();
  const linhas = [`Migrações (${r.arquivos} em ./drizzle): ${r.ok ? "OK, só aditivas" : "FALHOU"}`];
  for (const f of r.falhas) for (const p of f.problemas) linhas.push(`  ✖ ${f.arquivo}: ${p.motivo} — ${p.comando}`);
  for (const f of r.aprovadas) linhas.push(`  ! ${f.arquivo}: destrutiva aprovada na própria migração (${f.problemas.map((p) => p.motivo).join("; ")})`);
  if (!r.ok) linhas.push("", "Migração só acrescenta: crie a coluna nova, migre os dados e deixe a remoção para outra story (regra do /fsf:dev).");
  console.log(linhas.join("\n"));
  process.exit(r.ok ? 0 : 1);
}
