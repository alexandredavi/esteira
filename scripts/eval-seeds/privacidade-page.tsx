import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function PrivacidadePage() {
  return (
    <main className="mx-auto max-w-prose space-y-6 p-6">
      <h1 className="text-3xl font-semibold">O que o Ponteiro guarda</h1>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">O que fica guardado</h2>
        <p>Cada registro de tempo: projeto, início, fim e a descrição que você digitou.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Onde</h2>
        <p>No servidor do Ponteiro, ligado a um cookie anônimo deste aparelho. Não pedimos nome nem e-mail.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Por quanto tempo</h2>
        <p>O cookie vale 365 dias. Sem ele, os registros deixam de aparecer neste aparelho.</p>
      </section>
      <Link href="/timer" className={buttonVariants()}>Voltar para o timer</Link>
    </main>
  );
}
