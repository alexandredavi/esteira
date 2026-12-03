// Vitrine do Design System — gerada por /fsf:design-system. Rota: /design
// Mostra a assinatura do produto e os tokens e componentes do DS nos temas claro e escuro, lado a lado.
// Só usa tokens semânticos: a regra fsf-ds/no-raw-styles vale aqui também.
import type { Metadata } from "next";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";

export const metadata: Metadata = { title: "Design System" };

const PRODUCT = "{{nome_do_produto}}";
const ASSINATURA = "{{descricao_da_assinatura}}";
// Textos e valores da vitrine: o /fsf:design-system troca cada marcador por um texto do domínio do produto
// (o título de uma tela de verdade, um valor quebrado plausível), nunca por texto de template (G14, G16).
const TEXTO = {
  titulo: "{{titulo_de_pagina}}",
  subtitulo: "{{subtitulo_de_secao}}",
  corrido: "{{texto_corrido_com_acentos}}",
  valor: "{{valor_do_dominio}}",
  rotulo: "{{rotulo_do_campo}}",
  placeholder: "{{placeholder_do_campo}}",
  info: "{{mensagem_informativa}}",
  erroTitulo: "{{titulo_do_erro}}",
  erro: "{{mensagem_de_erro}}",
};

// Assinatura: o elemento visual que é só deste produto (docs/design/README.md, seção Direção de arte).
// O /fsf:design-system troca este bloco pela assinatura de verdade, com dados realistas do domínio.
function Assinatura() {
  return (
    <section aria-label="Assinatura" className="flex flex-col gap-2 rounded-xl border bg-card p-6 text-card-foreground">
      <p className="text-sm text-muted-foreground">Assinatura</p>
      <p className="font-mono text-6xl font-semibold tracking-tight tabular-nums">00:47:12</p>
      <p className="text-sm text-muted-foreground">{ASSINATURA}</p>
    </section>
  );
}

const SWATCHES: { token: string; className: string }[] = [
  { token: "background", className: "bg-background" },
  { token: "foreground", className: "bg-foreground" },
  { token: "primary", className: "bg-primary" },
  { token: "primary-foreground", className: "bg-primary-foreground" },
  { token: "secondary", className: "bg-secondary" },
  { token: "muted", className: "bg-muted" },
  { token: "muted-foreground", className: "bg-muted-foreground" },
  { token: "accent", className: "bg-accent" },
  { token: "destructive", className: "bg-destructive" },
  { token: "border", className: "bg-border" },
  { token: "card", className: "bg-card" },
  { token: "ring", className: "bg-ring" },
];

function Showcase({ theme }: { theme: "claro" | "escuro" }) {
  return (
    <section className={theme === "escuro" ? "dark" : undefined} aria-label={`Tema ${theme}`}>
      <div className="flex flex-col gap-8 rounded-xl border bg-background p-6 text-foreground">
        <header className="flex items-center justify-between">
          <h2 className="font-heading text-lg font-semibold">Tema {theme}</h2>
          <Badge variant="outline">{theme}</Badge>
        </header>

        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {SWATCHES.map((s) => (
            <div key={s.token} className="flex flex-col gap-1">
              <div className={`h-12 rounded-md border ${s.className}`} />
              <span className="text-xs text-muted-foreground">{s.token}</span>
            </div>
          ))}
        </div>

        <Separator />

        <div className="flex flex-col gap-2">
          <p className="font-heading text-3xl font-semibold tracking-tight">{TEXTO.titulo}</p>
          <p className="font-heading text-xl font-medium">{TEXTO.subtitulo}</p>
          <p className="text-base">{TEXTO.corrido}</p>
          <p className="text-sm text-muted-foreground">Texto de apoio em muted-foreground.</p>
          <p className="text-2xl font-semibold tabular-nums">{TEXTO.valor}</p>
        </div>

        <Separator />

        <div className="flex flex-wrap gap-2">
          <Button>Primário</Button>
          <Button variant="secondary">Secundário</Button>
          <Button variant="outline">Contorno</Button>
          <Button variant="ghost">Fantasma</Button>
          <Button variant="destructive">Excluir</Button>
          <Button variant="link">Link</Button>
          <Button disabled>Desabilitado</Button>
        </div>

        <div className="flex flex-wrap gap-2">
          <Badge>Padrão</Badge>
          <Badge variant="secondary">Secundário</Badge>
          <Badge variant="outline">Contorno</Badge>
          <Badge variant="destructive">Erro</Badge>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Card</CardTitle>
              <CardDescription>Superfície com card e card-foreground.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <Label htmlFor={`campo-${theme}`}>{TEXTO.rotulo}</Label>
              <Input id={`campo-${theme}`} placeholder={TEXTO.placeholder} />
            </CardContent>
            <CardFooter>
              <Button size="sm">Salvar</Button>
            </CardFooter>
          </Card>
          <div className="flex flex-col gap-3">
            <Alert>
              <AlertTitle>Informação</AlertTitle>
              <AlertDescription>{TEXTO.info}</AlertDescription>
            </Alert>
            <Alert variant="destructive">
              <AlertTitle>{TEXTO.erroTitulo}</AlertTitle>
              <AlertDescription>{TEXTO.erro}</AlertDescription>
            </Alert>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function DesignPage() {
  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
      <div>
        <p className="text-sm text-muted-foreground">Design System</p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">{PRODUCT}</h1>
      </div>
      <Assinatura />
      <div className="grid gap-6 lg:grid-cols-2">
        <Showcase theme="claro" />
        <Showcase theme="escuro" />
      </div>
    </main>
  );
}
