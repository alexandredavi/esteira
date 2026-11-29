// Toda etapa que abre PR pelo gate liga o Auto-fix do app desktop (instrucoes/auto-fix.md),
// e as etapas que mexem em src/ rodam os testes de aceite como o CI antes de abrir o gate.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const skills = readdirSync(new URL("skills/", root)).filter((s) => existsSync(new URL(`skills/${s}/SKILL.md`, root)));
const allowedTools = (s) => /^allowed-tools: (.*)$/m.exec(read(`skills/${s}/SKILL.md`))?.[1] ?? "";
const comGate = skills.filter((s) => read(`skills/${s}/SKILL.md`).includes("scripts/gate.mjs --stage"));

test("toda skill que chama o gate manda ler instrucoes/auto-fix.md depois dele e libera as ferramentas do app", () => {
  assert.ok(comGate.length >= 9, `só ${comGate.length} skills com gate`);
  assert.ok(existsSync(new URL("instrucoes/auto-fix.md", root)));
  for (const s of comGate) {
    const md = read(`skills/${s}/SKILL.md`);
    const gate = md.indexOf("scripts/gate.mjs --stage");
    const ref = md.indexOf("${CLAUDE_PLUGIN_ROOT}/instrucoes/auto-fix.md");
    assert.ok(ref > gate, `${s}: falta a referência ao auto-fix.md depois do gate`);
    const tools = allowedTools(s);
    for (const t of ["ToolSearch", "mcp__ccd_pr__get_status", "mcp__ccd_pr__bind_pr", "mcp__ccd_pr__set_monitor"]) {
      assert.ok(tools.split(" ").includes(t), `${s}: falta ${t} no allowed-tools`);
    }
    assert.doesNotMatch(tools, /set_auto_merge/, `${s}: o merge do gate é humano`);
  }
});

test("auto-fix.md: liga com auto_fix e address_comments, pula fora do app e trata commit antigo e Vercel", () => {
  const md = read("instrucoes/auto-fix.md");
  for (const trecho of ["select:mcp__ccd_pr__get_status,mcp__ccd_pr__bind_pr,mcp__ccd_pr__set_monitor", "auto_fix: true", "address_comments: true", "GITHUB_ACTIONS", "git rev-parse HEAD", "vercel[bot]", "Nunca mergeie"]) {
    assert.ok(md.includes(trecho), `falta: ${trecho}`);
  }
});

test("protótipo, dev, testes e design-system rodam os testes de aceite com CI=1 (next start) e liberam o comando", () => {
  for (const s of ["prototipo", "dev", "testes", "design-system"]) {
    assert.match(read(`skills/${s}/SKILL.md`), /CI=1 npm run test:e2e/, s);
    assert.ok(allowedTools(s).includes("Bash(CI=1 npm run test:e2e)"), `${s}: allowed-tools`);
  }
  assert.match(read("skills/prototipo/SKILL.md"), /npm run test --if-present/);
});

test("etapas que fazem build checam o node_modules próprio e liberam npm ci", () => {
  for (const s of ["prototipo", "dev", "testes", "design-system", "deploy"]) {
    const md = read(`skills/${s}/SKILL.md`);
    assert.match(md, /node_modules\/next\/package\.json/, s);
    assert.match(md, /`npm ci`/, s);
    assert.ok(allowedTools(s).includes("Bash(npm ci)"), `${s}: allowed-tools`);
  }
});
