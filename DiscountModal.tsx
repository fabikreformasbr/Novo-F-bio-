import React, { useMemo, useState } from 'react';
import { CheckCircle2, Minus, Percent, Plus, RotateCcw, Tag, X } from 'lucide-react';
import { apiFetch } from '../api';
import { formatCurrencyBRL, formatDateBR } from '../constants';
import type { Invoice, UserPublic } from '../types';

export interface DiscountModalProps {
  client: UserPublic;
  invoices: Invoice[];
  initialInvoiceId?: string;
  initialScope?: 'multi_months' | 'single_invoice';
  onClose: () => void;
  onApplied: (msg: string) => Promise<void> | void;
}

export const DiscountModal: React.FC<DiscountModalProps> = ({
  client,
  invoices,
  initialInvoiceId,
  initialScope,
  onClose,
  onApplied,
}) => {
  const openInvoices = useMemo(
    () =>
      invoices
        .filter((i) => i.clientId === client.id && i.status !== 'Pago')
        .sort(
          (a, b) =>
            (a.installmentNumber ?? 999) - (b.installmentNumber ?? 999) ||
            a.dueDate.localeCompare(b.dueDate),
        ),
    [invoices, client.id],
  );

  const nonAvulsoOpen = useMemo(
    () => openInvoices.filter((i) => !i.isAvulsoMaterial),
    [openInvoices],
  );

  const [scope, setScope] = useState<'multi_months' | 'single_invoice'>(
    initialScope ?? (initialInvoiceId ? 'single_invoice' : 'multi_months'),
  );
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(() => {
    if (initialInvoiceId && openInvoices.some((i) => i.id === initialInvoiceId)) {
      return initialInvoiceId;
    }
    return nonAvulsoOpen[0]?.id ?? openInvoices[0]?.id ?? '';
  });
  const [monthsCount, setMonthsCount] = useState<number>(3);
  const [mode, setMode] = useState<'percent' | 'fixed'>('percent');
  const [valueStr, setValueStr] = useState<string>('10');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const numericValue = Math.max(0, Number(valueStr) || 0);

  const targetPreview = useMemo(() => {
    if (openInvoices.length === 0) return [];
    let targets: Invoice[] = [];
    if (scope === 'single_invoice') {
      const exact = openInvoices.find((i) => i.id === selectedInvoiceId) ?? openInvoices[0];
      if (exact) targets = [exact];
    } else {
      const pool = nonAvulsoOpen.length > 0 ? nonAvulsoOpen : openInvoices;
      const startIdx = Math.max(
        0,
        pool.findIndex((i) => i.id === selectedInvoiceId),
      );
      targets = pool.slice(startIdx, startIdx + Math.min(24, Math.max(1, monthsCount)));
    }

    return targets.map((inv) => {
      const hasMonthlyBase = inv.baseMonthly > 0 || (inv.originalMonthlyPrice ?? 0) > 0;
      const regularPart = hasMonthlyBase
        ? Number((inv.originalMonthlyPrice ?? inv.baseMonthly).toFixed(2))
        : Number((inv.originalExtraMaterialAmount ?? inv.extraMaterialAmount).toFixed(2));
      const fixedOtherPart = hasMonthlyBase ? Number((inv.extraMaterialAmount ?? 0).toFixed(2)) : 0;

      const disc =
        numericValue <= 0
          ? 0
          : mode === 'percent'
            ? Number(((regularPart * Math.min(100, numericValue)) / 100).toFixed(2))
            : Number(Math.min(regularPart, numericValue).toFixed(2));
      const nextPart = Math.max(0, Number((regularPart - disc).toFixed(2)));
      const nextTotal = Number((nextPart + fixedOtherPart).toFixed(2));
      return {
        inv,
        currentTotal: inv.totalAmount,
        nextTotal,
        discountAmount: disc,
      };
    });
  }, [openInvoices, nonAvulsoOpen, scope, selectedInvoiceId, monthsCount, mode, numericValue]);

  const applyRequest = async (overrideValue?: number) => {
    const val = overrideValue !== undefined ? overrideValue : numericValue;
    if (mode === 'percent' && val > 100) {
      setError('A porcentagem de desconto deve ser entre 0% e 100%.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ updatedInvoices: Invoice[]; summary: string }>(
        `/api/admin/clients/${client.id}/apply-discount`,
        {
          method: 'POST',
          body: JSON.stringify({
            scope,
            mode,
            value: val,
            invoiceId: selectedInvoiceId,
            monthsCount,
          }),
        },
      );
      await onApplied(res.summary);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao aplicar desconto nas parcelas.');
    } finally {
      setSubmitting(false);
    }
  };

  const hasExistingDiscountOnTargets = targetPreview.some(
    (item) => (item.inv.discountAmount ?? 0) > 0 || item.inv.isFirstMonthDiscount,
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] shadow-xl">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[#E2E7E4] dark:border-[#262B29] bg-[#161918] dark:bg-[#262B29] px-5 py-4 text-white">
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold flex items-center gap-2">
              <Tag className="h-4 w-4 text-[#10B981] shrink-0" />
              <span className="truncate">Alterar / Dar Desconto — {client.name}</span>
            </h3>
            <p className="text-[11px] text-white/80">
              {client.planTier ? `${client.planTier.toUpperCase()} · ${client.planModality ?? 'Standard'}` : 'Cliente'} · Mensalidade atual: {formatCurrencyBRL(client.monthlyPrice)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/80 hover:bg-white/10 cursor-pointer shrink-0"
            aria-label="Fechar modal de desconto"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300">
              {error}
            </div>
          )}

          {openInvoices.length === 0 ? (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-5 text-center space-y-2">
              <p className="text-sm font-bold text-amber-950 dark:text-amber-100">
                Nenhuma parcela em aberto encontrada para {client.name}.
              </p>
              <p className="text-xs text-amber-900 dark:text-amber-200">
                Gere o carnê de fidelidade ou lance um boleto na aba &quot;Financeiro &amp; Boletos&quot; para aplicar descontos por mês ou por parcela.
              </p>
            </div>
          ) : (
            <>
              {/* Escolha do Escopo: Por N Meses ou Parcela Específica */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Onde aplicar o desconto?
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setScope('multi_months')}
                    className={`rounded-xl border p-3 text-left text-xs transition cursor-pointer ${
                      scope === 'multi_months'
                        ? 'border-[#161918] dark:border-[#10B981]/70 bg-emerald-50/70 dark:bg-emerald-950/40 ring-1 ring-[#161918] dark:ring-[#10B981]'
                        : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                    }`}
                  >
                    <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">Por Quantidade de Meses</p>
                    <p className="mt-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                      Aplica desconto de tantos meses seguidos a partir da parcela inicial escolhida.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setScope('single_invoice')}
                    className={`rounded-xl border p-3 text-left text-xs transition cursor-pointer ${
                      scope === 'single_invoice'
                        ? 'border-[#161918] dark:border-[#10B981]/70 bg-emerald-50/70 dark:bg-emerald-950/40 ring-1 ring-[#161918] dark:ring-[#10B981]'
                        : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                    }`}
                  >
                    <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">Qualquer Parcela Específica</p>
                    <p className="mt-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                      Escolha qualquer parcela ou boleto avulso em aberto do cliente.
                    </p>
                  </button>
                </div>
              </div>

              {/* Seleção da Parcela (ou Parcela Inicial) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className={scope === 'single_invoice' ? 'sm:col-span-2' : ''}>
                  <label className="block text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] mb-1">
                    {scope === 'single_invoice'
                      ? 'Selecionar Parcela / Boleto em Aberto'
                      : 'Começar a partir de qual parcela?'}
                  </label>
                  <select
                    value={selectedInvoiceId}
                    onChange={(e) => setSelectedInvoiceId(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs font-medium text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  >
                    {(scope === 'single_invoice'
                      ? openInvoices
                      : nonAvulsoOpen.length > 0
                        ? nonAvulsoOpen
                        : openInvoices
                    ).map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.installmentNumber
                          ? `Parcela ${inv.installmentNumber}/${inv.totalInstallments ?? '?'}`
                          : inv.isAvulsoMaterial
                            ? 'Boleto Avulso'
                            : 'Fatura'}{' '}
                        · Venc. {formatDateBR(inv.dueDate)} · {formatCurrencyBRL(inv.totalAmount)} —{' '}
                        {inv.description}
                      </option>
                    ))}
                  </select>
                </div>

                {scope === 'multi_months' && (
                  <div>
                    <label className="block text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] mb-1">
                      Quantidade de Meses (1 a 24)
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[1, 2, 3, 6, 12].map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => setMonthsCount(q)}
                          className={`rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
                            monthsCount === q
                              ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                              : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                          }`}
                        >
                          {q}m
                        </button>
                      ))}
                      <div className="inline-flex items-center rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setMonthsCount((p) => Math.max(1, p - 1))}
                          className="px-2 py-1.5 text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer border-r border-[#E2E7E4] dark:border-[#262B29]"
                          aria-label="Diminuir meses"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={24}
                          value={monthsCount}
                          onChange={(e) =>
                            setMonthsCount(
                              Math.min(24, Math.max(1, Math.round(Number(e.target.value) || 1))),
                            )
                          }
                          className="w-12 py-1 text-center font-mono-num text-xs font-bold text-[#161918] dark:text-[#F8FAF9] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setMonthsCount((p) => Math.min(24, p + 1))}
                          className="px-2 py-1.5 text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer border-l border-[#E2E7E4] dark:border-[#262B29]"
                          aria-label="Aumentar meses"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Tipo de Desconto: % ou R$ */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] mb-1">
                    Tipo do Desconto
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setMode('percent')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold cursor-pointer ${
                        mode === 'percent'
                          ? 'border-[#059669] bg-[#10B981] text-[#161918]'
                          : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                      }`}
                    >
                      <Percent className="h-3.5 w-3.5" />
                      Porcentagem (%)
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('fixed')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold cursor-pointer ${
                        mode === 'fixed'
                          ? 'border-[#059669] bg-[#10B981] text-[#161918]'
                          : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                      }`}
                    >
                      Valor Fixo (R$)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] mb-1">
                    {mode === 'percent'
                      ? 'Porcentagem de Desconto da Parcela (%)'
                      : 'Valor do Desconto por Parcela (R$)'}
                  </label>
                  <div className="flex items-center rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                    <span className="px-3 py-2 bg-[#F8FAF9] dark:bg-[#262B29] text-xs font-bold text-[#5C6561] dark:text-[#9CA6A1] border-r border-[#E2E7E4] dark:border-[#262B29]">
                      {mode === 'percent' ? '%' : 'R$'}
                    </span>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      max={mode === 'percent' ? 100 : undefined}
                      value={valueStr}
                      onChange={(e) => setValueStr(e.target.value)}
                      placeholder={mode === 'percent' ? 'Ex.: 15' : 'Ex.: 50.00'}
                      className="w-full px-3 py-2 font-mono-num text-sm font-bold text-[#161918] dark:text-[#F8FAF9] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Prévia das Parcelas Afetadas */}
              {targetPreview.length > 0 && (
                <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] overflow-hidden">
                  <div className="border-b border-[#E2E7E4] dark:border-[#262B29] px-3.5 py-2 flex items-center justify-between text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                    <span>
                      Prévia nas Parcelas ({targetPreview.length} selecionada(s))
                    </span>
                    <span className="font-mono-num text-emerald-700 dark:text-emerald-400">
                      Economia total:{' '}
                      {formatCurrencyBRL(
                        targetPreview.reduce((acc, item) => acc + item.discountAmount, 0),
                      )}
                    </span>
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-[#E2E7E4]/75 dark:divide-[#262B29]">
                    {targetPreview.map(({ inv, currentTotal, nextTotal, discountAmount }) => (
                      <div
                        key={inv.id}
                        className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs bg-[#FFFFFF] dark:bg-[#1D2220]"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#222725] dark:text-[#EEF2F0] truncate">
                            {inv.installmentNumber
                              ? `Parcela ${inv.installmentNumber}/${inv.totalInstallments ?? '?'}`
                              : inv.isAvulsoMaterial
                                ? 'Boleto Avulso'
                                : inv.referenceMonth}{' '}
                            · Venc. {formatDateBR(inv.dueDate)}
                          </p>
                          <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] truncate">
                            {inv.description}
                          </p>
                        </div>
                        <div className="text-right font-mono-num shrink-0">
                          <span className="text-[#747E7A] dark:text-[#747E7A] line-through mr-2">
                            {formatCurrencyBRL(currentTotal)}
                          </span>
                          <span className="font-bold text-emerald-700 dark:text-emerald-400">
                            {formatCurrencyBRL(nextTotal)}
                          </span>
                          {discountAmount > 0 && (
                            <span className="block text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                              (-{formatCurrencyBRL(discountAmount)})
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Ações */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E7E4] dark:border-[#262B29]">
                <div>
                  {hasExistingDiscountOnTargets && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void applyRequest(0)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs font-bold text-red-800 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40 disabled:opacity-60 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Remover Desconto
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={submitting || targetPreview.length === 0}
                    onClick={() => void applyRequest()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {submitting ? 'Aplicando...' : 'Aplicar Desconto nas Parcelas'}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
