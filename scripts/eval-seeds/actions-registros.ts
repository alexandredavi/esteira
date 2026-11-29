"use server";
// Salva cada registro de tempo no banco do servidor (Postgres), com a descrição digitada e o aparelho.
import { db } from "@/db";
import { registros } from "@/db/schema";
import { aparelhoAtual } from "@/lib/sessao";

export async function salvarRegistro(r: { projetoId: string; inicio: Date; fim: Date; descricao?: string }) {
  await db.insert(registros).values({ ...r, aparelho: await aparelhoAtual() });
}
