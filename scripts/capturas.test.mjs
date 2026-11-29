import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { acharNavegador, argsDoNavegador, capturas, parseRoteiro, parseRotas, slug } from "./capturas.mjs";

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

// Retro 2026-11-29 (2): os ACs que só aparecem depois de interagir (edição aberta, aviso, desfazer) não saíam nas capturas.
test("roteiro: passos válidos, e erros de formato apontam o roteiro e o passo", () => {
  const ok = parseRoteiro(JSON.stringify([{ nome: "editar", rota: ".", passos: [{ clicar: "Corrigir" }, { limpar: true }, { digitar: "Novo" }, { tecla: "Enter" }, { esperar: 300 }, { ver: "Salvo" }] }]));
  assert.equal(ok.ok, true, ok.error);
  assert.equal(ok.roteiros[0].rota, "/");
  assert.equal(ok.roteiros[0].passos.length, 6);
  const erro = (json) => parseRoteiro(JSON.stringify(json)).error;
  assert.match(parseRoteiro("{nao é json").error, /JSON/);
  assert.match(erro({ nome: "x" }), /lista/);
  assert.match(erro([{ rota: "." , passos: [] }]), /nome/);
  assert.match(erro([{ nome: "a", rota: "C:/x", passos: [] }]), /Rota inválida/);
  assert.match(erro([{ nome: "a", rota: ".", passos: [{ arrastar: "x" }] }]), /"a".*passo 1/);
  assert.match(erro([{ nome: "a", rota: ".", passos: [{ tecla: "F13" }] }]), /tecla/);
  assert.match(erro([{ nome: "a", rota: ".", passos: [] }, { nome: "a", rota: ".", passos: [] }]), /repetido/);
});

test("roteiro de verdade: clica, digita, aperta Enter e fotografa o estado depois (pula sem navegador)", { skip: !acharNavegador() && "sem Chrome/Edge" }, async () => {
  const server = createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html lang="pt-BR"><body>
      <p id="t">Ligar pro contador</p><button id="b">Corrigir</button>
      <form id="f" hidden><input id="i" value="Ligar pro contador"></form><p id="s"></p>
      <script>
        b.onclick = () => { f.hidden = false; i.focus(); };
        f.onsubmit = (e) => { e.preventDefault(); s.textContent = "Salvo: " + i.value; f.hidden = true; };
      </script></body></html>`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const saida = mkdtempSync(join(tmpdir(), "esteira-cap-rot-"));
  const roteiro = join(saida, "roteiro.json");
  writeFileSync(roteiro, JSON.stringify([
    { nome: "editar-salvo", rota: ".", passos: [{ clicar: "Corrigir" }, { limpar: true }, { digitar: "Novo texto" }, { tecla: "Enter" }, { ver: "Salvo: Novo texto" }] },
    { nome: "quebrado", rota: ".", passos: [{ clicar: "Botão que não existe" }] },
  ]));
  try {
    const r = await capturas({ url: base, saida, roteiro, telas: "celular" });
    const salvo = r.capturas.find((c) => c.roteiro === "editar-salvo");
    assert.ok(salvo && existsSync(salvo.arquivo), JSON.stringify(r));
    assert.ok(salvo.arquivo.endsWith("editar-salvo.celular.png"));
    assert.deepEqual(salvo.erros, [], "o ver confirmou o estado depois da interação");
    const quebrado = r.capturas.find((c) => c.roteiro === "quebrado");
    assert.ok(existsSync(quebrado.arquivo), "fotografa mesmo com o passo falhando, para ver onde parou");
    assert.match(quebrado.erros.join(" "), /passo 1.*Botão que não existe/);
    assert.equal(r.ok, false, "passo que falha reprova as capturas");
    assert.ok(r.avisos.some((a) => a.includes("quebrado")));
  } finally {
    server.close();
  }
});

// Retro 2026-11-29 (3): o localStorage de um roteiro vazava para o próximo (o "desmarcar" saía invertido).
test("cada captura começa sem o localStorage e o sessionStorage da anterior (pula sem navegador)", { skip: !acharNavegador() && "sem Chrome/Edge" }, async () => {
  const server = createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html lang="pt-BR"><body>
      <p id="s"></p><button id="b">Marcar</button>
      <script>
        s.textContent = (localStorage.getItem("feita") || sessionStorage.getItem("feita")) ? "herdou estado" : "limpo";
        b.onclick = () => { localStorage.setItem("feita", "1"); sessionStorage.setItem("feita", "1"); s.textContent = "marcada"; };
      </script></body></html>`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const saida = mkdtempSync(join(tmpdir(), "esteira-cap-iso-"));
  const roteiro = join(saida, "roteiro.json");
  writeFileSync(roteiro, JSON.stringify([
    { nome: "marcar", rota: ".", passos: [{ clicar: "Marcar" }, { ver: "marcada" }] },
    { nome: "depois", rota: ".", passos: [{ ver: "limpo" }] },
  ]));
  try {
    const r = await capturas({ url: base, saida, roteiro, telas: "desktop,celular" });
    assert.equal(r.ok, true, JSON.stringify(r.capturas.map((c) => [c.roteiro, c.tela, c.erros])));
    assert.ok(r.capturas.filter((c) => c.roteiro === "depois").length === 2);
  } finally {
    server.close();
  }
});
