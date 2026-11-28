#!/usr/bin/env node
// Capturas de tela das rotas do app, para a autocrítica visual do DS e do protótipo.
//
// node capturas.mjs --rotas "design,timer?estado=vazio" [--url http://localhost:3000] [--saida .esteira/capturas] [--telas desktop,celular]
// (rotas sem a barra inicial, por causa do Git Bash no Windows; "." é a raiz)
// → JSON { ok, base, pasta, capturas: [{ rota, tela, arquivo, status, erros }], avisos }; exit 1 se não der para capturar.
//
// Sem --url, sobe o app já buildado (`next start`, precisa do `npm run build` antes) numa porta livre e derruba no fim.
// Usa o Chrome ou o Edge da máquina em modo headless, pelo protocolo do DevTools (WebSocket nativo do Node):
// nenhuma dependência nova no produto. ESTEIRA_BROWSER=<caminho> força um navegador.
// A captura é da página inteira (até 4000 px de altura), depois de o JS rodar.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { list, parseArgs, print, run } from "./lib.mjs";

export const TELAS = {
  desktop: { width: 1440, height: 900, mobile: false },
  celular: { width: 390, height: 844, mobile: true },
};
const ALTURA_MAX = 4000;

/** "/timer?estado=vazio" → "timer--estado-vazio"; "/" → "inicio". */
export function slug(rota) {
  const s = String(rota)
    .replace(/^\/+/, "")
    .replace(/^(?=[?#]|$)/, "inicio")
    .replace(/\?/g, "--")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return s || "inicio";
}

/**
 * Valida a lista de rotas do próprio app. A barra inicial é opcional ("design" = "/design") e "." é a raiz:
 * no Git Bash do Windows, um argumento que começa com "/" vira caminho de disco antes de chegar ao Node.
 */
export function parseRotas(valor) {
  const brutas = list(valor);
  if (brutas.length === 0) return { ok: false, error: "Passe --rotas com ao menos uma rota (ex.: --rotas design)." };
  const ruins = brutas.filter((r) => /^[A-Za-z]:[\\/]/.test(r) || r.startsWith("//") || /^[a-z]+:\/\//i.test(r));
  if (ruins.length) {
    return { ok: false, error: `Rota inválida: ${ruins.join(", ")}. Use caminhos do app sem a barra inicial, como design ou timer?estado=vazio (a raiz é ".").` };
  }
  const rotas = brutas.map((r) => (/^\.(?:[?#]|$)/.test(r) ? `/${r.slice(1)}` : r.startsWith("/") ? r : `/${r}`));
  return { ok: true, rotas };
}

export function candidatos(platform, env) {
  if (platform === "win32") {
    const bases = [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter(Boolean);
    return bases.flatMap((b) => [
      join(b, "Google", "Chrome", "Application", "chrome.exe"),
      join(b, "Microsoft", "Edge", "Application", "msedge.exe"),
      join(b, "Chromium", "Application", "chrome.exe"),
    ]);
  }
  if (platform === "darwin") {
    return [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
    ];
  }
  return ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"];
}

/** Acha um navegador Chromium. Funções injetáveis para teste. */
export function acharNavegador({ platform = process.platform, env = process.env, exists = existsSync, which } = {}) {
  if (env.ESTEIRA_BROWSER) return exists(env.ESTEIRA_BROWSER) ? env.ESTEIRA_BROWSER : null;
  const achar = which ?? ((nome) => {
    const r = run("which", [nome], process.cwd());
    return r.ok && r.out ? r.out.split("\n")[0] : null;
  });
  for (const c of candidatos(platform, env)) {
    if (c.includes("/") || c.includes("\\")) { if (exists(c)) return c; }
    else { const p = achar(c); if (p) return p; }
  }
  return null;
}

export function argsDoNavegador({ platform = process.platform, env = process.env, userDataDir }) {
  const args = [
    "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${userDataDir}`,
    "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--hide-scrollbars",
    "--disable-extensions", "--mute-audio",
  ];
  // Runners de CI no Linux nem sempre têm o sandbox do Chrome disponível.
  if (platform === "linux" && env.CI) args.push("--no-sandbox");
  args.push("about:blank");
  return args;
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function comPrazo(promessa, ms, mensagem) {
  let t;
  try {
    return await Promise.race([promessa, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(mensagem)), ms); })]);
  } finally { clearTimeout(t); }
}

function portaLivre() {
  return new Promise((res, rej) => {
    const s = createServer();
    s.unref();
    s.on("error", rej);
    s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => res(port)); });
  });
}

function matar(proc) {
  if (!proc || proc.exitCode !== null) return;
  if (process.platform === "win32") run("taskkill", ["/pid", String(proc.pid), "/T", "/F"], process.cwd());
  else { try { process.kill(-proc.pid, "SIGKILL"); } catch { try { proc.kill("SIGKILL"); } catch {} } }
}

function iniciar(cmd, args, opts) {
  const proc = spawn(cmd, args, { ...opts, detached: process.platform !== "win32", stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let saida = "";
  const guardar = (d) => { saida = (saida + d.toString()).slice(-4000); };
  proc.stdout.on("data", guardar);
  proc.stderr.on("data", guardar);
  return { proc, saida: () => saida };
}

async function subirApp(cwd) {
  const next = join(cwd, "node_modules", "next", "dist", "bin", "next");
  if (!existsSync(next)) throw new Error("Next.js não encontrado em node_modules. Rode npm ci (ou npm install).");
  if (!existsSync(join(cwd, ".next", "BUILD_ID"))) throw new Error("O app ainda não foi buildado. Rode npm run build antes das capturas.");
  const porta = await portaLivre();
  const app = iniciar(process.execPath, [next, "start", "-p", String(porta), "-H", "127.0.0.1"], { cwd, env: { ...process.env, PORT: String(porta) } });
  const base = `http://127.0.0.1:${porta}`;
  for (let i = 0; i < 120; i++) {
    if (app.proc.exitCode !== null) throw new Error(`O next start parou antes de responder:\n${app.saida()}`);
    try { await fetch(base, { signal: AbortSignal.timeout(2000) }); return { base, app }; } catch {}
    await esperar(500);
  }
  matar(app.proc);
  throw new Error(`O next start não respondeu em 60 s:\n${app.saida()}`);
}

async function conectarDevTools(userDataDir, nav) {
  const arquivo = join(userDataDir, "DevToolsActivePort");
  for (let i = 0; i < 60; i++) {
    if (nav.proc.exitCode !== null) throw new Error(`O navegador fechou ao abrir:\n${nav.saida()}`);
    if (existsSync(arquivo)) {
      const [porta, caminho] = readFileSync(arquivo, "utf8").split(/\r?\n/);
      if (porta && caminho) return `ws://127.0.0.1:${porta}${caminho}`;
    }
    await esperar(250);
  }
  throw new Error("O navegador não abriu o DevTools em 15 s.");
}

async function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await comPrazo(new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("Falha ao conectar no DevTools.")); }), 10000, "DevTools não respondeu.");
  let id = 0;
  const pendentes = new Map();
  const ouvintes = new Set();
  ws.onmessage = (ev) => {
    const m = JSON.parse(typeof ev.data === "string" ? ev.data : ev.data.toString());
    if (m.id && pendentes.has(m.id)) {
      const { res, rej } = pendentes.get(m.id);
      pendentes.delete(m.id);
      if (m.error) rej(new Error(m.error.message)); else res(m.result);
    } else for (const l of ouvintes) l(m);
  };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    const i = ++id;
    pendentes.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const ouvir = (fn) => { ouvintes.add(fn); return () => ouvintes.delete(fn); };
  return { send, ouvir, fechar: () => ws.close() };
}

async function capturar({ base, rotas, telas, pasta, navegador }) {
  const userDataDir = mkdtempSync(join(tmpdir(), "esteira-capturas-"));
  const nav = iniciar(navegador, argsDoNavegador({ userDataDir }), {});
  const capturas = [];
  let conexao;
  try {
    conexao = await cdp(await conectarDevTools(userDataDir, nav));
    const { send, ouvir } = conexao;
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    await send("Page.enable", {}, sessionId);
    await send("Network.enable", {}, sessionId);
    await send("Runtime.enable", {}, sessionId);

    for (const tela of telas) {
      const t = TELAS[tela];
      await send("Emulation.setDeviceMetricsOverride", { width: t.width, height: t.height, deviceScaleFactor: 1, mobile: t.mobile }, sessionId);
      for (const rota of rotas) {
        let status = null;
        const erros = [];
        const parar = ouvir((m) => {
          if (m.sessionId !== sessionId) return;
          if (m.method === "Network.responseReceived" && m.params.type === "Document" && status === null) status = m.params.response.status;
          if (m.method === "Runtime.exceptionThrown") erros.push(m.params.exceptionDetails?.exception?.description?.split("\n")[0] ?? m.params.exceptionDetails?.text ?? "erro de JavaScript");
          if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") erros.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300));
        });
        const carregou = new Promise((res) => {
          const p = ouvir((m) => { if (m.sessionId === sessionId && m.method === "Page.loadEventFired") { p(); res(); } });
        });
        const nav2 = await send("Page.navigate", { url: base + rota }, sessionId);
        if (nav2.errorText) { parar(); capturas.push({ rota, tela, arquivo: null, status, erros: [nav2.errorText] }); continue; }
        await comPrazo(carregou, 30000, `A rota ${rota} não terminou de carregar em 30 s.`);
        // Fontes, hidratação e animações de entrada.
        await send("Runtime.evaluate", { expression: "document.fonts ? document.fonts.ready.then(() => true) : true", awaitPromise: true }, sessionId);
        await esperar(700);
        const { cssContentSize } = await send("Page.getLayoutMetrics", {}, sessionId);
        const altura = Math.min(ALTURA_MAX, Math.max(t.height, Math.ceil(cssContentSize?.height ?? t.height)));
        const { data } = await send("Page.captureScreenshot", {
          format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: t.width, height: altura, scale: 1 },
        }, sessionId);
        parar();
        const arquivo = join(pasta, `${slug(rota)}.${tela}.png`);
        writeFileSync(arquivo, Buffer.from(data, "base64"));
        capturas.push({ rota, tela, arquivo, status, erros });
      }
    }
  } finally {
    conexao?.fechar();
    matar(nav.proc);
    await esperar(300);
    try { rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
  return capturas;
}

export async function capturas({ cwd = process.cwd(), rotas: rotasArg, url, saida, telas: telasArg } = {}) {
  const r = parseRotas(rotasArg);
  if (!r.ok) return r;
  const telas = telasArg ? list(telasArg) : Object.keys(TELAS);
  const desconhecidas = telas.filter((t) => !TELAS[t]);
  if (desconhecidas.length) return { ok: false, error: `Tela desconhecida: ${desconhecidas.join(", ")}. Use ${Object.keys(TELAS).join(" ou ")}.` };
  const navegador = acharNavegador();
  if (!navegador) return { ok: false, error: "Nenhum Chrome, Edge ou Chromium encontrado. Instale um deles ou aponte ESTEIRA_BROWSER para o executável." };

  const pasta = resolve(cwd, saida ?? join(".esteira", "capturas"));
  mkdirSync(pasta, { recursive: true });
  let app = null;
  try {
    let base = url ? String(url).replace(/\/+$/, "") : null;
    if (!base) ({ base, app } = await subirApp(cwd));
    const lista = await capturar({ base, rotas: r.rotas, telas, pasta, navegador });
    const avisos = [];
    for (const c of lista) {
      if (c.status && c.status >= 400) avisos.push(`${c.rota} (${c.tela}) respondeu HTTP ${c.status}.`);
      if (c.erros.length) avisos.push(`${c.rota} (${c.tela}) teve ${c.erros.length} erro(s) no console.`);
    }
    return { ok: lista.every((c) => c.arquivo), base, pasta, navegador, capturas: lista, avisos };
  } catch (e) {
    return { ok: false, error: e.message };
  } finally {
    if (app) matar(app.proc);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const a = parseArgs(process.argv.slice(2));
  const r = await capturas({ cwd: process.cwd(), rotas: a.rotas, url: a.url, saida: a.saida, telas: a.telas });
  print(r, r.ok ? 0 : 1);
  // Garante a saída mesmo se algum handle do navegador ficar pendurado.
  setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref();
}
