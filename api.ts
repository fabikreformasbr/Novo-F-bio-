import { handleLocalApi, restoreSessionUser } from './localStore';
import type { FidelityMonths, Invoice, PlanModality, PlanTier, UserPublic } from './types';

let authTokenMemory: string | null = null;

export function setAuthToken(token: string | null): void {
  authTokenMemory = token;
}

export function getAuthToken(): string | null {
  return authTokenMemory;
}

export { restoreSessionUser };

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const method = options.method || 'GET';
  let parsedBody: Record<string, unknown> | undefined;

  if (typeof options.body === 'string' && options.body.trim().length > 0) {
    parsedBody = JSON.parse(options.body) as Record<string, unknown>;
  }

  const result = await handleLocalApi(path, method, parsedBody);
  return result as T;
}

export interface DadosClienteAsaas {
  clientId: string;
  name: string;
  email: string;
  documentNumber?: string | null;
}

export interface DetalhesPlanoCarne {
  tier: PlanTier;
  modality: PlanModality;
  fidelityMonths: FidelityMonths;
  monthlyPrice?: number;
  startDateIso?: string;
  replaceOpenCarne?: boolean;
  applyPromo?: boolean;
}

/**
 * Gera o carnê completo de fidelidade (6, 12 ou 24 parcelas com vencimentos de 30 em 30 dias).
 * Estrutura centralizada pronta para integração futura direta com Asaas + Supabase.
 */
export async function gerarCarneFidelidade(
  dadosCliente: DadosClienteAsaas,
  detalhesPlano: DetalhesPlanoCarne,
): Promise<{ invoices: Invoice[]; client: UserPublic }> {
  return apiFetch<{ invoices: Invoice[]; client: UserPublic }>(
    `/api/admin/clients/${dadosCliente.clientId}/generate-carne`,
    {
      method: 'POST',
      body: JSON.stringify({
        clientName: dadosCliente.name,
        clientEmail: dadosCliente.email,
        documentNumber: dadosCliente.documentNumber,
        tier: detalhesPlano.tier,
        modality: detalhesPlano.modality,
        fidelityMonths: detalhesPlano.fidelityMonths,
        monthlyPrice: detalhesPlano.monthlyPrice,
        startDateIso: detalhesPlano.startDateIso,
        replaceOpenCarne: Boolean(detalhesPlano.replaceOpenCarne),
        applyPromo: detalhesPlano.applyPromo !== false,
      }),
    },
  );
}

/**
 * Gera cobrança Pix Copia e Cola (simulada para testes) e agenda compensação em 5 segundos para status 'Pago'.
 * Estrutura centralizada pronta para substituição por webhook/endpoint Asaas + Supabase.
 */
export async function gerarCobrancaPix(
  parcelaId: string,
  dadosCliente: DadosClienteAsaas,
  valorFinal: number,
  options?: {
    onConfirmed?: (result: { invoice: Invoice; client: UserPublic | null }) => void | Promise<void>;
    delayMs?: number;
  },
): Promise<{
  invoice: Invoice;
  pixCode: string;
  amount: number;
  confirmNow: () => Promise<{ invoice: Invoice; client: UserPublic | null }>;
  cancelAutoConfirm: () => void;
}> {
  const generated = await apiFetch<{
    invoice: Invoice;
    pixCode: string;
    amount: number;
  }>(`/api/invoices/${parcelaId}/pix-code`, {
    method: 'POST',
    body: JSON.stringify({
      clientId: dadosCliente.clientId,
      clientName: dadosCliente.name,
      clientEmail: dadosCliente.email,
      documentNumber: dadosCliente.documentNumber,
      valorFinal,
    }),
  });

  const confirmNow = async () => {
    const confirmed = await apiFetch<{ invoice: Invoice; client: UserPublic | null }>(
      `/api/invoices/${parcelaId}/pix-confirm`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    );
    return confirmed;
  };

  let timerId: ReturnType<typeof setTimeout> | null = null;
  const delay = options?.delayMs ?? 5000;
  if (delay > 0 && options?.onConfirmed) {
    timerId = setTimeout(async () => {
      try {
        const res = await confirmNow();
        await options.onConfirmed?.(res);
      } catch {
        // Silencioso caso usuário feche ou já tenha sido pago
      }
    }, delay);
  }

  return {
    ...generated,
    confirmNow,
    cancelAutoConfirm: () => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
    },
  };
}
