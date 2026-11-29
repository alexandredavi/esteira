import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { analisarSql, checarMigracoes, comandos } from "../templates/app/fsf/migracoes.mjs";

const SCRIPT = fileURLToPath(new URL("../templates/app/fsf/migracoes.mjs", import.meta.url));

// A migração real da story 8 do Pauta (fsf-dryrun, drizzle/0000_easy_talos.sql).
const PAUTA_0000 = `CREATE TABLE "aparelhos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tarefas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"aparelho_id" uuid NOT NULL,
	"texto" text NOT NULL,
	"dia" date NOT NULL,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tarefas_texto_tamanho" CHECK (char_length("tarefas"."texto") between 1 and 200)
);
--> statement-breakpoint
ALTER TABLE "tarefas" ADD CONSTRAINT "tarefas_aparelho_id_aparelhos_id_fk" FOREIGN KEY ("aparelho_id") REFERENCES "public"."aparelhos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tarefas_aparelho_dia_idx" ON "tarefas" USING btree ("aparelho_id","dia","criada_em");`;

const motivos = (sql) => analisarSql(sql).problemas.map((p) => p.motivo);

test("a migração real do Pauta (tabelas, FK com NOT NULL e índice) é aditiva", () => {
  assert.equal(comandos(PAUTA_0000).length, 4);
  assert.deepEqual(motivos(PAUTA_0000), []);
});

test("acrescentar coluna nullable, com DEFAULT, tabela, índice ou restrição passa", () => {
  assert.deepEqual(motivos(`ALTER TABLE "tarefas" ADD COLUMN "feita_em" timestamp with time zone;`), []);
  assert.deepEqual(motivos(`ALTER TABLE "tarefas" ADD COLUMN "ordem" integer DEFAULT 0 NOT NULL;`), []);
  assert.deepEqual(motivos(`ALTER TABLE "tarefas" ADD CONSTRAINT "x" CHECK (1 = 1);--> statement-breakpoint\nDROP INDEX "velho_idx";`), []);
  assert.deepEqual(motivos(`ALTER TABLE "tarefas" DROP CONSTRAINT "tarefas_texto_tamanho";`), []);
});

test("apagar, renomear, truncar e mudar tipo falham", () => {
  assert.deepEqual(motivos(`DROP TABLE "tarefas" CASCADE;`), ["apaga uma tabela"]);
  assert.deepEqual(motivos(`ALTER TABLE "tarefas" DROP COLUMN "dia";`), ["apaga uma coluna"]);
  assert.deepEqual(motivos(`ALTER TABLE "tarefas" RENAME COLUMN "texto" TO "titulo";`), ["renomeia tabela ou coluna (o código anterior usa o nome antigo)"]);
  assert.deepEqual(motivos(`ALTER TABLE "tarefas" RENAME TO "itens";`), ["renomeia tabela ou coluna (o código anterior usa o nome antigo)"]);
  assert.deepEqual(motivos(`ALTER TABLE "tarefas" ALTER COLUMN "texto" SET DATA TYPE varchar(200);`), ["muda o tipo de uma coluna"]);
  assert.deepEqual(motivos(`ALTER TABLE "tarefas" ALTER COLUMN "dia" SET NOT NULL;`), ["torna obrigatória uma coluna que já existe"]);
  assert.deepEqual(motivos(`TRUNCATE "tarefas";`), ["apaga os dados de uma tabela"]);
  assert.deepEqual(motivos(`DROP SCHEMA "x";`), ["apaga um schema"]);
});

test("coluna nova NOT NULL sem DEFAULT numa tabela existente falha", () => {
  assert.deepEqual(motivos(`ALTER TABLE "tarefas" ADD COLUMN "origem" date NOT NULL;`), ["coluna nova NOT NULL sem DEFAULT numa tabela existente"]);
});

test("comentário com DROP não conta; a marca de destrutiva só vale na primeira linha", () => {
  assert.deepEqual(motivos(`-- antes: DROP TABLE "x"\nALTER TABLE "tarefas" ADD COLUMN "a" text;`), []);
  const marcada = `-- fsf: destrutiva — a coluna dia não é lida desde a #16\nALTER TABLE "tarefas" DROP COLUMN "dia";`;
  assert.equal(analisarSql(marcada).destrutivaAprovada, true);
  assert.equal(analisarSql(`-- esteira: destrutiva — marca de antes do nome novo\nDROP TABLE "x";`).destrutivaAprovada, true);
  assert.equal(analisarSql(`ALTER TABLE "tarefas" DROP COLUMN "dia";\n-- fsf: destrutiva — tarde demais`).destrutivaAprovada, false);
  assert.equal(analisarSql(`-- fsf: destrutiva\nDROP TABLE "x";`).destrutivaAprovada, false, "sem motivo não vale");
});

function repo(arquivos) {
  const dir = mkdtempSync(join(tmpdir(), "fsf-migracoes-"));
  mkdirSync(join(dir, "drizzle", "meta"), { recursive: true });
  for (const [nome, sql] of Object.entries(arquivos)) writeFileSync(join(dir, "drizzle", nome), sql);
  return dir;
}

test("checarMigracoes: sem pasta drizzle passa; destrutiva sem marca falha; com marca passa e é listada", () => {
  assert.deepEqual(checarMigracoes(mkdtempSync(join(tmpdir(), "fsf-sem-drizzle-"))), { ok: true, arquivos: 0, falhas: [], aprovadas: [] });
  const ruim = checarMigracoes(repo({ "0000_a.sql": PAUTA_0000, "0001_b.sql": `ALTER TABLE "tarefas" DROP COLUMN "dia";` }));
  assert.equal(ruim.ok, false);
  assert.deepEqual(ruim.falhas.map((f) => f.arquivo), ["drizzle/0001_b.sql"]);
  const aprovada = checarMigracoes(repo({ "0001_b.sql": `-- fsf: destrutiva — sem uso desde a #16\nALTER TABLE "tarefas" DROP COLUMN "dia";` }));
  assert.equal(aprovada.ok, true);
  assert.deepEqual(aprovada.aprovadas.map((f) => f.arquivo), ["drizzle/0001_b.sql"]);
});

test("CLI: exit 1 com o motivo quando há migração destrutiva, exit 0 quando aditiva", () => {
  const ruim = spawnSync(process.execPath, [SCRIPT], { cwd: repo({ "0001_b.sql": `ALTER TABLE "tarefas" RENAME COLUMN "texto" TO "titulo";` }), encoding: "utf8" });
  assert.equal(ruim.status, 1);
  assert.match(ruim.stdout, /FALHOU[\s\S]*drizzle\/0001_b\.sql: renomeia/);
  const bom = spawnSync(process.execPath, [SCRIPT], { cwd: repo({ "0000_a.sql": PAUTA_0000 }), encoding: "utf8" });
  assert.equal(bom.status, 0);
  assert.match(bom.stdout, /OK, só aditivas/);
});
