/**
 * O push que só apaga (PK-50): a pessoa leu a conversa em outro aparelho, e o
 * aviso dela sai da bandeja deste. Usado pelo service worker.
 */
export interface PushDeFechar { tipo: "fechar"; conversas: string[] }

export function ehFechar(payload: unknown): payload is PushDeFechar {
  const p = payload as Partial<PushDeFechar> | null;
  return p?.tipo === "fechar" && Array.isArray(p.conversas);
}

export async function fecharAvisos(
  registro: Pick<ServiceWorkerRegistration, "getNotifications">, conversas: string[],
): Promise<void> {
  for (const n of await registro.getNotifications()) {
    const conversa = (n.data as { conversa?: string } | null)?.conversa;
    if (conversa && conversas.includes(conversa)) n.close();
  }
}
