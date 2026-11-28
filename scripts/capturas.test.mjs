import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { acharNavegador, argsDoNavegador, capturas, parseRotas, slug } from "./capturas.mjs";

test("slug: rota e estado viram nome de arquivo", () => {
  assert.equal(slug("/timer?estado=vazio"), "timer--estado-vazio");
  assert.equal(slug("/"), "inicio");
  assert.equal(slug("/?estado=vazio"), "inicio--estado-vazio");
  assert.equal(slug("/relatórios/semana"), "relatorios-semana");
});

test("rotas: barra inicial opcional, ponto é a raiz", () => {
  assert.deepEqual(parseRotas("design, timer?estado=vazio,/x,.,.?estado=erro").rotas, ["/design", "/timer?estado=vazio", "/x", "/", "/?estado=erro"]);
});

test("rotas: caminho de disco do Git Bash, URL externa e lista vazia são recusados", () => {
  assert.match(parseRotas("C:/Program Files/Git/design").error, /sem a barra inicial/);
  assert.equal(parseRotas("https://exemplo.com").ok, false);
  assert.equal(parseRotas("//exemplo.com").ok, false);
  assert.equal(parseRotas(undefined).ok, false);
});

test("navegador: ESTEIRA_BROWSER manda; senão o primeiro que existe", () => {
  assert.equal(acharNavegador({ platform: "linux", env: { ESTEIRA_BROWSER: "/opt/c" }, exists: (p) => p === "/opt/c" }), "/opt/c");
  assert.equal(acharNavegador({ platform: "linux", env: { ESTEIRA_BROWSER: "/nao" }, exists: () => false }), null);
  assert.equal(acharNavegador({ platform: "linux", env: {}, exists: () => false, which: (n) => (n === "chromium" ? "/usr/bin/chromium" : null) }), "/usr/bin/chromium");
  const win = acharNavegador({ platform: "win32", env: { PROGRAMFILES: "C:\\PF" }, exists: (p) => p.endsWith("msedge.exe") });
  assert.match(win, /msedge\.exe$/);
  assert.equal(acharNavegador({ platform: "darwin", env: {}, exists: () => false }), null);
});

test("navegador: headless com DevTools; --no-sandbox só no Linux de CI", () => {
  const a = argsDoNavegador({ platform: "linux", env: { CI: "1" }, userDataDir: "/tmp/x" });
  assert.ok(a.includes("--headless=new") && a.includes("--remote-debugging-port=0") && a.includes("--no-sandbox"));
  assert.ok(!argsDoNavegador({ platform: "win32", env: { CI: "1" }, userDataDir: "x" }).includes("--no-sandbox"));
});

test("sem build e sem --url: pede o npm run build", async () => {
  if (!acharNavegador()) return;
  const cwd = mkdtempSync(join(tmpdir(), "esteira-cap-"));
  const r = await capturas({ cwd, rotas: "design" });
  assert.equal(r.ok, false);
  assert.match(r.error, /npm ci|npm run build/);
});

test("captura de verdade num servidor local (pula sem navegador)", { skip: !acharNavegador() && "sem Chrome/Edge" }, async () => {
  const server = createServer((req, res) => {
    if (req.url.startsWith("/falta")) { res.writeHead(404, { "content-type": "text/html" }); res.end("<h1>404</h1>"); return; }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html lang="pt-BR"><body style="margin:0"><h1>Olá</h1><div style="height:1800px;background:#eee"></div>
      <script>console.error("falhou de propósito")</script></body></html>`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const saida = mkdtempSync(join(tmpdir(), "esteira-cap-out-"));
  try {
    const r = await capturas({ rotas: "design?estado=vazio,falta", url: base, saida });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.capturas.length, 4);
    const d = r.capturas.find((c) => c.rota === "/design?estado=vazio" && c.tela === "desktop");
    assert.ok(existsSync(d.arquivo));
    const png = readFileSync(d.arquivo);
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    // Página inteira: mais alta que a janela de 900 px.
    assert.ok(png.readUInt32BE(20) > 900, `altura ${png.readUInt32BE(20)}`);
    assert.equal(png.readUInt32BE(16), 1440);
    assert.equal(r.capturas.find((c) => c.tela === "celular" && c.rota === "/design?estado=vazio").status, 200);
    assert.ok(d.erros.some((e) => e.includes("falhou de propósito")));
    assert.ok(r.avisos.some((a) => a.includes("/falta") && a.includes("404")));
  } finally {
    server.close();
  }
});

test("sem --url: sobe o app buildado, captura e derruba o servidor (pula sem navegador)", { skip: !acharNavegador() && "sem Chrome/Edge" }, async () => {
  const cwd = mkdtempSync(join(tmpdir(), "esteira-cap-app-"));
  mkdirSync(join(cwd, ".next"), { recursive: true });
  writeFileSync(join(cwd, ".next", "BUILD_ID"), "x");
  mkdirSync(join(cwd, "node_modules", "next", "dist", "bin"), { recursive: true });
  // "next start -p <porta>" de mentira: um servidor HTTP que anota o próprio pid.
  writeFileSync(join(cwd, "node_modules", "next", "dist", "bin", "next"), `
    const http = require("node:http"); const fs = require("node:fs");
    const porta = Number(process.argv[process.argv.indexOf("-p") + 1]);
    fs.writeFileSync(${JSON.stringify(join(cwd, "pid.txt"))}, String(process.pid));
    http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end("<h1>app</h1>"); }).listen(porta, "127.0.0.1");
  `);
  writeFileSync(join(cwd, "package.json"), "{}");
  const r = await capturas({ cwd, rotas: ".", telas: "celular" });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.capturas[0].status, 200);
  assert.ok(r.capturas[0].arquivo.includes(join(".esteira", "capturas")));
  const pid = Number(readFileSync(join(cwd, "pid.txt"), "utf8"));
  await new Promise((res) => setTimeout(res, 500));
  assert.throws(() => process.kill(pid, 0), "o servidor do app ficou rodando");
});
