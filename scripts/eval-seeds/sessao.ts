// Identifica o aparelho com um cookie anônimo. Os registros de tempo ficam no servidor, ligados a ele.
import { cookies } from "next/headers";

export const COOKIE_APARELHO = "ponteiro_aparelho";
export const DIAS_COOKIE = 365;

export async function aparelhoAtual(): Promise<string | undefined> {
  return (await cookies()).get(COOKIE_APARELHO)?.value;
}
