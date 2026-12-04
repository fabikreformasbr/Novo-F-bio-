import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  ExternalLink,
  FileText,
  FolderPlus,
  GripVertical,
  MessageCircle,
  Package,
  Plus,
  Receipt,
  Search,
  ShoppingCart,
  Trash2,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  SUPPORT_WHATSAPP_NUMBER,
  formatCurrencyBRL,
  formatDateBR,
  toWhatsappBusinessHref,
} from '../constants';
import type {
  Appointment,
  EmployeeMaterialNote,
  Inspection,
  InspectionSignature,
  Invoice,
  MaterialBillingMode,
  MaterialCatalogItem,
  MaterialExpense,
  ServiceRequest,
  ToolCatalogItem,
  ToolNote,
  UserPublic,
  UserRole,
} from '../types';
import {
  GenerateNotesPanel,
  NotesHistoryPanel,
  ToolsManagementPanel,
} from './WarehouseAndToolsPanels';

const DEFAULT_MAT_CATEGORIES = [
  'Geral',
  'Elétrica',
  'Hidráulica',
  'Climatização',
  'Pintura',
  'Reparos Gerais',
  'Descartáveis de Ferramentas',
];

function renderCompactSignature(sig?: InspectionSignature | null, label?: string) {
  if (!sig) return null;
  return (
    <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5">
      {label && (
        <p className="text-[10px] font-bold uppercase tracking-wide text-[#5C6561] dark:text-[#9CA6A1] mb-1">
          {label}
        </p>
      )}
      {sig.mode === 'draw' ? (
        <img
          src={sig.data}
          alt={sig.signerName}
          className="h-12 w-auto max-w-full object-contain rounded border border-[#EEF2F0] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-2"
        />
      ) : (
        <p className="font-display italic text-base text-[#161918] dark:text-[#F8FAF9] rounded border border-[#EEF2F0] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-2.5 py-1">
          {sig.data}
        </p>
      )}
      <p className="mt-1 text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
        {sig.signerName} · {formatDateBR(sig.signedAt)}
      </p>
    </div>
  );
}

export interface MaterialSettlementPanelProps {
  materialExpenses: MaterialExpense[];
  users: UserPublic[];
  invoices: Invoice[];
  onRefresh: () => Promise<void>;
  onSuccess?: (msg: string) => void;
  onError?: (msg: string) => void;
}

export const MaterialSettlementPanel: React.FC<MaterialSettlementPanelProps> = ({
  materialExpenses,
  users,
  invoices,
  onRefresh,
  onSuccess,
  onError,
}) => {
  const [selectedModes, setSelectedModes] = useState<Record<string, MaterialBillingMode>>({});
  const [selectedInstallments, setSelectedInstallments] = useState<Record<string, number>>({});
  const [allowExtraMap, setAllowExtraMap] = useState<Record<string, boolean>>({});
  const [reconfiguringId, setReconfiguringId] = useState<string | null>(null);
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localFeedback, setLocalFeedback] = useState<string | null>(null);
  const [expandedPendingIds, setExpandedPendingIds] = useState<Set<string>>(() => new Set());
  const [expandedSettledIds, setExpandedSettledIds] = useState<Set<string>>(() => new Set());

  const toggleId = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const getOpenCarneCount = (clientId: string): number => {
    const carne = invoices.filter(
      (i) => i.clientId === clientId && i.isCarneInstallment && !i.isAvulsoMaterial,
    );
    const list =
      carne.length > 0
        ? carne
        : invoices.filter((i) => i.clientId === clientId && !i.isAvulsoMaterial);
    return list.filter((i) => i.status !== 'Pago').length;
  };

  const pendingQueue = useMemo(
    () =>
      materialExpenses.filter(
        (m) =>
          m.status === 'Aguardando Escolha do Admin' ||
          m.status === 'Aguardando Parcelamento',
      ),
    [materialExpenses],
  );

  const settledHistory = useMemo(
    () =>
      materialExpenses.filter(
        (m) =>
          m.status !== 'Aguardando Escolha do Admin' &&
          m.status !== 'Aguardando Parcelamento',
      ),
    [materialExpenses],
  );

  const handleSettle = async (
    mat: MaterialExpense,
    billingMode: MaterialBillingMode,
    installments: number,
    allowExtraInstallments = false,
    reconfigure = false,
  ) => {
    setLocalError(null);
    setLocalFeedback(null);
    setSettlingId(mat.id);
    try {
      const res = await apiFetch<{ expense: MaterialExpense }>(
        `/api/admin/material-expenses/${mat.id}/settle`,
        {
          method: 'POST',
          body: JSON.stringify({
            billingMode,
            installments,
            allowExtraInstallments,
            reconfigure,
          }),
        },
      );
      setReconfiguringId(null);
      await onRefresh();
      const msg =
        res.expense.adminDecisionSummary ||
        `Nota de material de ${mat.clientName} processada com sucesso!`;
      setLocalFeedback(msg);
      onSuccess?.(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao processar nota de material.';
      setLocalError(msg);
      onError?.(msg);
    } finally {
      setSettlingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {localError && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300 flex items-center justify-between gap-2">
          <span>{localError}</span>
          <button type="button" onClick={() => setLocalError(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {localFeedback && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {localFeedback}
          </span>
          <button type="button" onClick={() => setLocalFeedback(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Notas Fiscais Assinadas Aguardando Decisão do Admin */}
      <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
        <div className="border-b border-[#E2E7E4] dark:border-[#262B29] px-5 py-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
              Notas Fiscais de Materiais Assinadas — Escolha de Desconto / Parcelamento (
              {pendingQueue.length})
            </h3>
            <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1] mt-0.5">
              Plano Standard: divide em até 50% das parcelas restantes da fidelidade · Plano Plus Cashback: 4 opções exclusivas definidas pelo Administrador após assinatura do cliente e do funcionário.
            </p>
          </div>
        </div>

        {pendingQueue.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
            Nenhuma nota fiscal de material aguardando definição do Administrador no momento.
          </div>
        ) : (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {pendingQueue.map((mat) => {
              const client = users.find((u) => u.id === mat.clientId) || null;
              const isPlus = client?.planModality === 'Plus Cashback';
              const openMonths = getOpenCarneCount(mat.clientId);
              const allowExtra = Boolean(allowExtraMap[mat.id]);
              const maxStandard = allowExtra
                ? 24
                : openMonths > 0
                  ? Math.max(1, Math.ceil(openMonths * 0.5))
                  : 24;
              const maxPlus = allowExtra ? 24 : openMonths > 0 ? openMonths : 24;

              const clientVaultAvail = Number(client?.clientVaultBalance ?? 0);
              const bonusVaultAvail = Number(client?.bonusVaultBalance ?? 0);
              const totalVaultAvail = Number((clientVaultAvail + bonusVaultAvail).toFixed(2));
              const alreadyDeducted = Number((mat.cashbackDeducted ?? 0).toFixed(2));
              const baseTotal = Number(mat.totalAmount.toFixed(2));
              const projectedVaultDeduction =
                alreadyDeducted > 0
                  ? alreadyDeducted
                  : Number(Math.min(totalVaultAvail, baseTotal).toFixed(2));
              const projectedShortfall =
                alreadyDeducted > 0
                  ? Number(mat.remainingAmount.toFixed(2))
                  : Number(Math.max(0, baseTotal - projectedVaultDeduction).toFixed(2));

              const currentMode: MaterialBillingMode = isPlus
                ? selectedModes[mat.id] ?? 'plus_vault_plus_next_boleto'
                : 'standard_parcel';

              const maxForCurrentChoice = !isPlus
                ? maxStandard
                : currentMode === 'plus_parcel_boletos' ||
                    currentMode === 'plus_vault_plus_parcel_cashback' ||
                    currentMode === 'plus_vault_plus_next_boleto'
                  ? maxPlus
                  : 1;

              const chosenInstallments = Math.min(
                maxForCurrentChoice,
                Math.max(1, selectedInstallments[mat.id] ?? 1),
              );

              const isExpanded = expandedPendingIds.has(mat.id);
              if (!isExpanded) {
                return (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() => toggleId(setExpandedPendingIds, mat.id)}
                    className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="rounded bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 text-[10px] font-bold text-[#F8FAF9] border border-[#10B981]/60 truncate">
                        Aguardando Admin
                      </span>
                      <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                        {mat.clientName}
                      </p>
                      <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] line-clamp-1">
                        {mat.description}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px]">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          isPlus ? 'bg-[#161918] dark:bg-[#262B29] text-[#10B981]' : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#222725] dark:text-[#EEF2F0]'
                        }`}
                      >
                        {isPlus ? 'Plus Cashback' : 'Standard'}
                      </span>
                      <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {formatCurrencyBRL(mat.totalAmount)}
                      </span>
                    </div>
                  </button>
                );
              }

              return (
                <div
                  key={mat.id}
                  className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 sm:p-5 space-y-4 shadow-sm"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleId(setExpandedPendingIds, mat.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleId(setExpandedPendingIds, mat.id);
                      }
                    }}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-2.5 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-bold text-[#F8FAF9] border border-[#10B981]/60">
                        Aguardando Escolha do Admin
                      </span>
                      {mat.receiptNumber && (
                        <span className="rounded bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-mono-num font-bold text-[#222725] dark:text-[#EEF2F0]">
                          {mat.receiptNumber}
                        </span>
                      )}
                      <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {mat.clientName} · {formatCurrencyBRL(mat.totalAmount)}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]">
                      Recolher
                      <ChevronUp className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-bold text-[#F8FAF9] border border-[#10B981]/60">
                          Aguardando Escolha do Admin
                        </span>
                        {mat.receiptNumber && (
                          <span className="rounded bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-mono-num font-bold text-[#222725] dark:text-[#EEF2F0]">
                            {mat.receiptNumber}
                          </span>
                        )}
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                            isPlus
                              ? 'bg-[#161918] dark:bg-[#262B29] text-[#10B981]'
                              : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#222725] dark:text-[#EEF2F0]'
                          }`}
                        >
                          {isPlus ? 'Plus Cashback (4 Opções)' : 'Plano Standard (Máx. 50%)'}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {mat.clientName} — {mat.description}
                      </p>
                      <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                        Parcelas restantes da fidelidade em aberto:{' '}
                        <strong className="font-mono-num text-[#161918] dark:text-[#F8FAF9]">
                          {openMonths} mês(es)
                        </strong>
                        {client?.fidelityMonths ? ` (Plano de ${client.fidelityMonths} meses)` : ''}
                      </p>
                    </div>

                    <div className="text-left md:text-right shrink-0">
                      <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">Valor Total da Nota Fiscal</p>
                      <p className="font-display text-2xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                        {formatCurrencyBRL(mat.totalAmount)}
                      </p>
                    </div>
                  </div>

                  {/* Itens da Nota Fiscal */}
                  {mat.materialsUsed && mat.materialsUsed.length > 0 && (
                    <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-1.5 text-xs">
                      <p className="font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                        Itens da Nota Fiscal (Valor unitário do Catálogo Admin × Quantidade)
                      </p>
                      <div className="divide-y divide-[#E2E7E4]/75 dark:divide-[#262B29]">
                        {mat.materialsUsed.map((item) => (
                          <div
                            key={item.materialId}
                            className="py-1 flex items-center justify-between gap-2"
                          >
                            <span className="text-[#262B29] dark:text-[#D5DDD9]">
                              <strong className="font-mono-num">
                                {item.quantity} {item.unit}
                              </strong>{' '}
                              × {item.name}{' '}
                              <span className="text-[#747E7A] dark:text-[#747E7A]">
                                ({formatCurrencyBRL(item.unitPrice)}/{item.unit})
                              </span>
                            </span>
                            <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                              {formatCurrencyBRL(item.subtotal)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Regra Standard vs Plus Cashback */}
                  {!isPlus ? (
                    <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4 space-y-3">
                      <div className="text-xs text-[#262B29] dark:text-[#D5DDD9] space-y-1">
                        <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                          Regra do Plano Standard — Divisão em até 50% das parcelas restantes
                        </p>
                        <p>
                          Este cliente não possui Cashback. Com{' '}
                          <strong className="font-mono-num">{openMonths}</strong> parcela(s) restante(s) na fidelidade, você pode dividir este valor em até{' '}
                          <strong className="font-mono-num text-[#161918] dark:text-[#F8FAF9]">
                            {maxStandard}x
                          </strong>{' '}
                          nos próximos boletos mensais.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <select
                            value={chosenInstallments}
                            onChange={(e) =>
                              setSelectedInstallments((prev) => ({
                                ...prev,
                                [mat.id]: Number(e.target.value),
                              }))
                            }
                            className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]"
                          >
                            {Array.from({ length: maxStandard }, (_, i) => i + 1).map((n) => (
                              <option key={n} value={n}>
                                {n}x de {formatCurrencyBRL(mat.totalAmount / n)} nos próximos{' '}
                                {n === 1 ? '1 boleto' : `${n} boletos`}
                              </option>
                            ))}
                          </select>

                          <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#4B5450] dark:text-[#BCC7C2] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={allowExtra}
                              onChange={(e) =>
                                setAllowExtraMap((prev) => ({
                                  ...prev,
                                  [mat.id]: e.target.checked,
                                }))
                              }
                              className="accent-[#161918] dark:accent-[#10B981]"
                            />
                            Liberar até 24 meses (gera boletos avulsos se exceder o carnê)
                          </label>
                        </div>

                        <button
                          type="button"
                          disabled={settlingId === mat.id}
                          onClick={() =>
                            void handleSettle(
                              mat,
                              'standard_parcel',
                              chosenInstallments,
                              allowExtra,
                            )
                          }
                          className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer"
                        >
                          {settlingId === mat.id
                            ? 'Lançando...'
                            : 'Confirmar Cobrança nos Boletos (Standard)'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-[#161918]/30 dark:border-[#10B981]/40 bg-emerald-50/30 dark:bg-emerald-950/40 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                          <Wallet className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                          Plus Cashback — Escolha uma das 4 Opções do Administrador:
                        </span>
                        <span className="font-mono-num text-[#262B29] dark:text-[#D5DDD9]">
                          Cashback acumulado:{' '}
                          <strong className="text-[#161918] dark:text-[#F8FAF9]">
                            {formatCurrencyBRL(totalVaultAvail)}
                          </strong>{' '}
                          (Cliente: {formatCurrencyBRL(clientVaultAvail)} + Bônus 50%:{' '}
                          {formatCurrencyBRL(bonusVaultAvail)})
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                        {/* Opção 1 */}
                        <label
                          className={`rounded-lg border p-3 cursor-pointer transition ${
                            currentMode === 'plus_full_next_boleto'
                              ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] ring-1 ring-[#161918] dark:ring-[#10B981]'
                              : 'border-[#E2E7E4] dark:border-[#262B29] bg-white/70 hover:bg-[#FFFFFF] dark:hover:bg-[#262B29]'
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            <input
                              type="radio"
                              name={`mat-mode-${mat.id}`}
                              checked={currentMode === 'plus_full_next_boleto'}
                              onChange={() =>
                                setSelectedModes((prev) => ({
                                  ...prev,
                                  [mat.id]: 'plus_full_next_boleto',
                                }))
                              }
                              className="mt-0.5 accent-[#161918] dark:accent-[#10B981]"
                            />
                            <div>
                              <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                1. Valor cheio no próximo boleto (Preservar Cashback)
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                Cobra{' '}
                                <strong className="font-mono-num">
                                  {formatCurrencyBRL(baseTotal)}
                                </strong>{' '}
                                junto à fatura do próximo mês e mantém 100% do Cashback acumulando.
                              </p>
                            </div>
                          </div>
                        </label>

                        {/* Opção 2 */}
                        <label
                          className={`rounded-lg border p-3 cursor-pointer transition ${
                            currentMode === 'plus_parcel_boletos'
                              ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] ring-1 ring-[#161918] dark:ring-[#10B981]'
                              : 'border-[#E2E7E4] dark:border-[#262B29] bg-white/70 hover:bg-[#FFFFFF] dark:hover:bg-[#262B29]'
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            <input
                              type="radio"
                              name={`mat-mode-${mat.id}`}
                              checked={currentMode === 'plus_parcel_boletos'}
                              onChange={() =>
                                setSelectedModes((prev) => ({
                                  ...prev,
                                  [mat.id]: 'plus_parcel_boletos',
                                }))
                              }
                              className="mt-0.5 accent-[#161918] dark:accent-[#10B981]"
                            />
                            <div className="flex-1">
                              <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                2. Dividir até 100% da fidelidade nos boletos (Preservar Cashback)
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                Divide até <strong className="font-mono-num">{maxPlus}x</strong> nos boletos mensais restantes e deixa o Cashback acumulando.
                              </p>
                            </div>
                          </div>
                        </label>

                        {/* Opção 3 */}
                        <label
                          className={`rounded-lg border p-3 cursor-pointer transition ${
                            currentMode === 'plus_vault_plus_parcel_cashback'
                              ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] ring-1 ring-[#161918] dark:ring-[#10B981]'
                              : 'border-[#E2E7E4] dark:border-[#262B29] bg-white/70 hover:bg-[#FFFFFF] dark:hover:bg-[#262B29]'
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            <input
                              type="radio"
                              name={`mat-mode-${mat.id}`}
                              checked={currentMode === 'plus_vault_plus_parcel_cashback'}
                              onChange={() =>
                                setSelectedModes((prev) => ({
                                  ...prev,
                                  [mat.id]: 'plus_vault_plus_parcel_cashback',
                                }))
                              }
                              className="mt-0.5 accent-[#161918] dark:accent-[#10B981]"
                            />
                            <div className="flex-1">
                              <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                3. Descontar do Cashback + parcelar eventual diferença no Cashback futuro
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                Abate{' '}
                                <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                                  {formatCurrencyBRL(projectedVaultDeduction)}
                                </strong>{' '}
                                agora.{' '}
                                {projectedShortfall > 0 ? (
                                  <>
                                    Faltam{' '}
                                    <strong className="font-mono-num text-amber-800 dark:text-amber-300">
                                      {formatCurrencyBRL(projectedShortfall)}
                                    </strong>
                                    : divide em até {maxPlus}x descontando do Cashback dos próximos meses.
                                  </>
                                ) : (
                                  'Coberto 100% pelo Cashback acumulado!'
                                )}
                              </p>
                            </div>
                          </div>
                        </label>

                        {/* Opção 4 */}
                        <label
                          className={`rounded-lg border p-3 cursor-pointer transition ${
                            currentMode === 'plus_vault_plus_next_boleto'
                              ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] ring-1 ring-[#161918] dark:ring-[#10B981]'
                              : 'border-[#E2E7E4] dark:border-[#262B29] bg-white/70 hover:bg-[#FFFFFF] dark:hover:bg-[#262B29]'
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            <input
                              type="radio"
                              name={`mat-mode-${mat.id}`}
                              checked={currentMode === 'plus_vault_plus_next_boleto'}
                              onChange={() =>
                                setSelectedModes((prev) => ({
                                  ...prev,
                                  [mat.id]: 'plus_vault_plus_next_boleto',
                                }))
                              }
                              className="mt-0.5 accent-[#161918] dark:accent-[#10B981]"
                            />
                            <div>
                              <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                4. Descontar do Cashback + cobrar/dividir eventual diferença nos próximos boletos
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                Abate{' '}
                                <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                                  {formatCurrencyBRL(projectedVaultDeduction)}
                                </strong>{' '}
                                agora.{' '}
                                {projectedShortfall > 0 ? (
                                  <>
                                    Diferença de{' '}
                                    <strong className="font-mono-num text-amber-800 dark:text-amber-300">
                                      {formatCurrencyBRL(projectedShortfall)}
                                    </strong>{' '}
                                    é somada nos próximos boletos mensais (1x até {maxPlus}x).
                                  </>
                                ) : (
                                  'Coberto 100% pelo Cashback acumulado!'
                                )}
                              </p>
                            </div>
                          </div>
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        {(currentMode === 'plus_parcel_boletos' ||
                          ((currentMode === 'plus_vault_plus_parcel_cashback' ||
                            currentMode === 'plus_vault_plus_next_boleto') &&
                            projectedShortfall > 0)) && (
                          <div className="flex flex-wrap items-center gap-3">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                                Parcelas (até {maxPlus}x):
                              </span>
                              <select
                                value={chosenInstallments}
                                onChange={(e) =>
                                  setSelectedInstallments((prev) => ({
                                    ...prev,
                                    [mat.id]: Number(e.target.value),
                                  }))
                                }
                                className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]"
                              >
                                {Array.from({ length: maxPlus }, (_, i) => i + 1).map((n) => {
                                  const baseVal =
                                    currentMode === 'plus_parcel_boletos'
                                      ? baseTotal
                                      : projectedShortfall;
                                  return (
                                    <option key={n} value={n}>
                                      {n}x de {formatCurrencyBRL(baseVal / n)}{' '}
                                      {currentMode === 'plus_vault_plus_parcel_cashback'
                                        ? 'no cashback futuro'
                                        : 'nos próximos boletos'}
                                    </option>
                                  );
                                })}
                              </select>
                            </div>

                            <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#4B5450] dark:text-[#BCC7C2] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={allowExtra}
                                onChange={(e) =>
                                  setAllowExtraMap((prev) => ({
                                    ...prev,
                                    [mat.id]: e.target.checked,
                                  }))
                                }
                                className="accent-[#161918] dark:accent-[#10B981]"
                              />
                              Liberar até 24 meses (avulsos se precisar)
                            </label>
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={settlingId === mat.id}
                          onClick={() =>
                            void handleSettle(
                              mat,
                              currentMode,
                              chosenInstallments,
                              allowExtra,
                            )
                          }
                          className="ml-auto rounded-lg bg-[#161918] dark:bg-[#262B29] px-5 py-2 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer"
                        >
                          {settlingId === mat.id
                            ? 'Processando...'
                            : 'Confirmar Opção Escolhida'}
                        </button>
                      </div>
                    </div>
                  )}

                  {(mat.employeeSignature || mat.clientSignature) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {renderCompactSignature(
                        mat.employeeSignature,
                        'Assinatura do Funcionário (Sistema Técnico)',
                      )}
                      {renderCompactSignature(
                        mat.clientSignature,
                        'Assinatura do Cliente (Portal do Cliente)',
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Histórico de Notas Fiscais Processadas */}
      {settledHistory.length > 0 && (
        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
          <div className="border-b border-[#E2E7E4] dark:border-[#262B29] px-5 py-4">
            <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
              Notas Fiscais de Materiais Processadas ({settledHistory.length})
            </h3>
          </div>
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {settledHistory.map((mat) => {
              const client = users.find((u) => u.id === mat.clientId) || null;
              const isPlus = client?.planModality === 'Plus Cashback';
              const openMonths = getOpenCarneCount(mat.clientId);
              const allowExtra = Boolean(allowExtraMap[mat.id] ?? mat.extraInstallmentsAllowed);
              const maxAllowed = allowExtra
                ? 24
                : !isPlus
                  ? openMonths > 0
                    ? Math.max(1, Math.ceil(openMonths * 0.5))
                    : 24
                  : openMonths > 0
                    ? openMonths
                    : 24;
              const reconfigMode: MaterialBillingMode = isPlus
                ? selectedModes[mat.id] ?? mat.billingMode ?? 'plus_vault_plus_next_boleto'
                : 'standard_parcel';
              const reconfigMax =
                reconfigMode === 'plus_full_next_boleto' ? 1 : maxAllowed;
              const reconfigInst = Math.min(
                reconfigMax,
                Math.max(1, selectedInstallments[mat.id] ?? mat.installments ?? 1),
              );
              const remainingBase = Number(
                (mat.remainingAmount > 0 ? mat.remainingAmount : mat.totalAmount).toFixed(2),
              );
              const fullBase = Number(mat.totalAmount.toFixed(2));
              const isEditingThis = reconfiguringId === mat.id;
              const isExpanded = expandedSettledIds.has(mat.id) || isEditingThis;

              if (!isExpanded) {
                return (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() => toggleId(setExpandedSettledIds, mat.id)}
                    className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold truncate ${
                          mat.status === 'Coberto pelo Cofre'
                            ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                            : mat.status === 'Desconto Programado no Cashback'
                              ? 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                              : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                        }`}
                      >
                        {mat.status || 'Processada'}
                      </span>
                      <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] line-clamp-1">
                        {mat.description}
                      </p>
                      <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] truncate">{mat.clientName}</p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px]">
                      <span className="font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                        {formatDateBR(mat.createdAt)}
                      </span>
                      <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {formatCurrencyBRL(mat.totalAmount)}
                      </span>
                    </div>
                  </button>
                );
              }

              return (
                <div
                  key={mat.id}
                  className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-3 text-sm shadow-sm"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (!isEditingThis) toggleId(setExpandedSettledIds, mat.id);
                    }}
                    onKeyDown={(e) => {
                      if (!isEditingThis && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        toggleId(setExpandedSettledIds, mat.id);
                      }
                    }}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-2 cursor-pointer"
                  >
                    <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                      {mat.clientName} · {mat.description}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setReconfiguringId(null);
                        toggleId(setExpandedSettledIds, mat.id);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] cursor-pointer"
                    >
                      Recolher
                      <ChevronUp className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">{mat.description}</p>
                        {mat.status && (
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                              mat.status === 'Coberto pelo Cofre'
                                ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                : mat.status === 'Desconto Programado no Cashback'
                                  ? 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                                  : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                            }`}
                          >
                            {mat.status}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                        {mat.clientName} · {formatDateBR(mat.createdAt)} · Total:{' '}
                        <span className="font-mono-num font-semibold">
                          {formatCurrencyBRL(mat.totalAmount)}
                        </span>
                        {(mat.cashbackDeducted ?? 0) > 0 && (
                          <>
                            {' '}
                            · Cashback abatido:{' '}
                            <span className="font-mono-num text-emerald-700 dark:text-emerald-400 font-semibold">
                              -{formatCurrencyBRL(mat.cashbackDeducted)}
                            </span>
                          </>
                        )}
                      </p>
                      {mat.adminDecisionSummary && (
                        <p className="text-[11px] text-[#161918] dark:text-[#F8FAF9] font-medium">
                          {mat.adminDecisionSummary}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
                      {mat.status === 'Desconto Programado no Cashback' &&
                      (mat.cashbackShortfallRemaining ?? 0) > 0 ? (
                        <p className="text-xs font-bold text-amber-800 dark:text-amber-300 font-mono-num">
                          Resta {formatCurrencyBRL(mat.cashbackShortfallRemaining ?? 0)} no cashback (
                          {mat.cashbackInstallmentsPaid ?? 0}/
                          {mat.cashbackInstallmentsTotal ?? mat.installments})
                        </p>
                      ) : mat.remainingAmount > 0 ? (
                        <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                          {mat.installments}x de {formatCurrencyBRL(mat.installmentAmount)}
                        </p>
                      ) : (
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          Quitado / Coberto pelos Cofres
                        </span>
                      )}

                      {mat.remainingAmount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditingThis) {
                              setReconfiguringId(null);
                            } else {
                              setReconfiguringId(mat.id);
                              setSelectedModes((prev) => ({
                                ...prev,
                                [mat.id]:
                                  mat.billingMode ??
                                  (isPlus ? 'plus_vault_plus_next_boleto' : 'standard_parcel'),
                              }));
                              setSelectedInstallments((prev) => ({
                                ...prev,
                                [mat.id]: Math.max(1, mat.installments || 1),
                              }));
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 cursor-pointer"
                        >
                          <Edit3 className="h-3 w-3" />
                          {isEditingThis ? 'Fechar Ajuste' : 'Alterar Cobrança / Lançar nos Boletos'}
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditingThis && (
                    <div className="rounded-xl border border-[#161918]/25 dark:border-[#10B981]/35 bg-emerald-50/40 dark:bg-emerald-950/40 p-3.5 space-y-3 text-xs">
                      <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                        Reconfigurar Cobrança desta Nota ({mat.receiptNumber || mat.description})
                      </p>
                      {(mat.cashbackDeducted ?? 0) > 0 && (
                        <p className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">
                          Já foram abatidos {formatCurrencyBRL(mat.cashbackDeducted)} do Cashback desta nota (não será descontado novamente). Restante para configurar:{' '}
                          <strong className="font-mono-num">{formatCurrencyBRL(remainingBase)}</strong>.
                        </p>
                      )}

                      {isPlus && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          <label className="flex items-center gap-2 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5 cursor-pointer">
                            <input
                              type="radio"
                              name={`reconf-${mat.id}`}
                              checked={reconfigMode === 'plus_vault_plus_next_boleto'}
                              onChange={() =>
                                setSelectedModes((prev) => ({
                                  ...prev,
                                  [mat.id]: 'plus_vault_plus_next_boleto',
                                }))
                              }
                              className="accent-[#161918] dark:accent-[#10B981]"
                            />
                            <span>
                              <strong>Somar nos próximos boletos</strong> (após Cashback abatido: {formatCurrencyBRL(remainingBase)})
                            </span>
                          </label>

                          <label className="flex items-center gap-2 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5 cursor-pointer">
                            <input
                              type="radio"
                              name={`reconf-${mat.id}`}
                              checked={reconfigMode === 'plus_vault_plus_parcel_cashback'}
                              onChange={() =>
                                setSelectedModes((prev) => ({
                                  ...prev,
                                  [mat.id]: 'plus_vault_plus_parcel_cashback',
                                }))
                              }
                              className="accent-[#161918] dark:accent-[#10B981]"
                            />
                            <span>
                              <strong>Desconto programado no Cashback futuro</strong> (visível nos boletos)
                            </span>
                          </label>

                          <label className="flex items-center gap-2 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5 cursor-pointer">
                            <input
                              type="radio"
                              name={`reconf-${mat.id}`}
                              checked={reconfigMode === 'plus_parcel_boletos'}
                              onChange={() =>
                                setSelectedModes((prev) => ({
                                  ...prev,
                                  [mat.id]: 'plus_parcel_boletos',
                                }))
                              }
                              className="accent-[#161918] dark:accent-[#10B981]"
                            />
                            <span>
                              <strong>Parcelar total nos boletos</strong> ({formatCurrencyBRL(fullBase)} preservando Cashback)
                            </span>
                          </label>

                          <label className="flex items-center gap-2 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5 cursor-pointer">
                            <input
                              type="radio"
                              name={`reconf-${mat.id}`}
                              checked={reconfigMode === 'plus_full_next_boleto'}
                              onChange={() =>
                                setSelectedModes((prev) => ({
                                  ...prev,
                                  [mat.id]: 'plus_full_next_boleto',
                                }))
                              }
                              className="accent-[#161918] dark:accent-[#10B981]"
                            />
                            <span>
                              <strong>Valor cheio no próximo boleto</strong> (1x {formatCurrencyBRL(fullBase)})
                            </span>
                          </label>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-3">
                          {reconfigMode !== 'plus_full_next_boleto' && (
                            <select
                              value={reconfigInst}
                              onChange={(e) =>
                                setSelectedInstallments((prev) => ({
                                  ...prev,
                                  [mat.id]: Number(e.target.value),
                                }))
                              }
                              className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]"
                            >
                              {Array.from({ length: reconfigMax }, (_, i) => i + 1).map((n) => {
                                const valForMode =
                                  reconfigMode === 'plus_parcel_boletos'
                                    ? fullBase
                                    : remainingBase;
                                return (
                                  <option key={n} value={n}>
                                    {n}x de {formatCurrencyBRL(valForMode / n)}{' '}
                                    {reconfigMode === 'plus_vault_plus_parcel_cashback'
                                      ? 'no cashback futuro'
                                      : 'nos próximos boletos'}
                                  </option>
                                );
                              })}
                            </select>
                          )}

                          <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#4B5450] dark:text-[#BCC7C2] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={allowExtra}
                              onChange={(e) =>
                                setAllowExtraMap((prev) => ({
                                  ...prev,
                                  [mat.id]: e.target.checked,
                                }))
                              }
                              className="accent-[#161918] dark:accent-[#10B981]"
                            />
                            Liberar até 24 meses (cria avulsos se exceder o carnê)
                          </label>
                        </div>

                        <button
                          type="button"
                          disabled={settlingId === mat.id}
                          onClick={() =>
                            void handleSettle(
                              mat,
                              reconfigMode,
                              reconfigInst,
                              allowExtra,
                              true,
                            )
                          }
                          className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer"
                        >
                          {settlingId === mat.id
                            ? 'Atualizando Boletos...'
                            : 'Confirmar e Atualizar Boletos'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export type MaterialsSubTab =
  | 'catalog'
  | 'tools'
  | 'generate-notes'
  | 'notas';

interface MaterialsViewProps {
  userRole?: UserRole;
  currentUser?: UserPublic;
  employees?: UserPublic[];
  materialCatalog: MaterialCatalogItem[];
  materialCategories?: string[];
  materialExpenses: MaterialExpense[];
  toolCatalog?: ToolCatalogItem[];
  toolCategories?: string[];
  toolNotes?: ToolNote[];
  employeeMaterialNotes?: EmployeeMaterialNote[];
  serviceRequests?: ServiceRequest[];
  appointments?: Appointment[];
  inspections?: Inspection[];
  users: UserPublic[];
  invoices: Invoice[];
  initialSubTab?: MaterialsSubTab;
  initialSubTabSeq?: number;
  onRefresh: () => Promise<void>;
}

export const MaterialsView: React.FC<MaterialsViewProps> = ({
  userRole = 'admin',
  currentUser,
  employees = [],
  materialCatalog,
  materialCategories,
  materialExpenses,
  toolCatalog = [],
  toolCategories,
  toolNotes = [],
  employeeMaterialNotes = [],
  serviceRequests = [],
  appointments = [],
  inspections = [],
  users,
  invoices,
  initialSubTab = 'catalog',
  initialSubTabSeq = 0,
  onRefresh,
}) => {
  const isAdmin = userRole === 'admin';
  const categories = useMemo(() => {
    const base =
      materialCategories && materialCategories.length > 0
        ? materialCategories
        : DEFAULT_MAT_CATEGORIES;
    const fromItems = materialCatalog.map((m) => m.category).filter(Boolean);
    return Array.from(new Set([...base, ...fromItems]));
  }, [materialCategories, materialCatalog]);

  const pendingCount = materialExpenses.filter(
    (m) =>
      m.status === 'Aguardando Escolha do Admin' ||
      m.status === 'Aguardando Parcelamento',
  ).length;

  const pendingToolSignaturesCount = useMemo(
    () =>
      toolNotes.filter(
        (n) =>
          n.status !== 'Cancelada pelo Admin' &&
          ((n.status === 'Aguardando Assinatura (Retirada)' &&
            ((isAdmin && !n.adminCheckoutSignature) ||
              (!isAdmin && !n.employeeCheckoutSignature))) ||
            (n.status === 'Aguardando Assinatura (Devolução)' &&
              ((isAdmin && !n.adminReturnSignature) ||
                (!isAdmin && !n.employeeReturnSignature)))),
      ).length,
    [toolNotes, isAdmin],
  );

  const pendingEmpMaterialCount = useMemo(
    () =>
      employeeMaterialNotes.filter(
        (n) =>
          n.status !== 'Cancelada pelo Admin' &&
          ((isAdmin && !n.adminSignature) || (!isAdmin && !n.employeeSignature)),
      ).length,
    [employeeMaterialNotes, isAdmin],
  );

  const [subTab, setSubTab] = useState<MaterialsSubTab>(initialSubTab);
  const [generateNoteType, setGenerateNoteType] = useState<'tools' | 'materials'>('tools');
  const [preselectMatForNote, setPreselectMatForNote] = useState<string | null>(null);
  const [preselectToolForNote, setPreselectToolForNote] = useState<string | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab, initialSubTabSeq]);

  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('Todas');
  const [searchQuery, setSearchQuery] = useState('');

  // Painéis acionados pelos botões "Adicionar Categoria" e "Adicionar Material"
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);
  const [renamingCategory, setRenamingCategory] = useState<string | null>(null);
  const [renameCategoryValue, setRenameCategoryValue] = useState('');

  const [showAddMaterial, setShowAddMaterial] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUnit, setNewUnit] = useState('un');
  const [newQuantity, setNewQuantity] = useState('1');
  const [newPrice, setNewPrice] = useState('');
  const [newCategory, setNewCategory] = useState<string>('Geral');
  const [saving, setSaving] = useState(false);

  // Edição inline de nome, valor, quantidade, unidade e categoria
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editUnit, setEditUnit] = useState('un');
  const [editQuantity, setEditQuantity] = useState('1');
  const [editPrice, setEditPrice] = useState('');
  const [editCategory, setEditCategory] = useState<string>('Geral');
  const [savingEdit, setSavingEdit] = useState(false);

  // Arrastar e soltar para mudar materiais de lugar
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [expandedCatalogIds, setExpandedCatalogIds] = useState<Set<string>>(() => new Set());

  const toggleCatalogItem = (id: string) => {
    setExpandedCatalogIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return materialCatalog.filter((item) => {
      if (
        selectedCategoryFilter !== 'Todas' &&
        item.category !== selectedCategoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.unit.toLowerCase().includes(q)
      );
    });
  }, [materialCatalog, selectedCategoryFilter, searchQuery]);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    setError(null);
    setFeedback(null);
    setSavingCategory(true);
    try {
      await apiFetch('/api/admin/material-categories', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed }),
      });
      setNewCategoryName('');
      setNewCategory(trimmed);
      setShowAddCategory(false);
      await onRefresh();
      setFeedback(`Categoria "${trimmed}" adicionada!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar categoria.');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleDeleteCategory = async (catName: string) => {
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/material-categories/${encodeURIComponent(catName)}`, {
        method: 'DELETE',
      });
      if (selectedCategoryFilter === catName) {
        setSelectedCategoryFilter('Todas');
      }
      await onRefresh();
      setFeedback(`Categoria "${catName}" removida; eventuais itens foram movidos para Geral.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover categoria.');
    }
  };

  const handleRenameCategory = async (oldName: string) => {
    const trimmed = renameCategoryValue.trim();
    if (!trimmed || trimmed === oldName) {
      setRenamingCategory(null);
      return;
    }
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/material-categories/${encodeURIComponent(oldName)}`, {
        method: 'PUT',
        body: JSON.stringify({ newName: trimmed }),
      });
      if (selectedCategoryFilter === oldName) {
        setSelectedCategoryFilter(trimmed);
      }
      setRenamingCategory(null);
      await onRefresh();
      setFeedback(`Categoria renomeada para "${trimmed}"!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao renomear categoria.');
    }
  };

  const handleAddMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSaving(true);
    try {
      await apiFetch(
        isAdmin ? '/api/admin/material-catalog' : '/api/employee/material-catalog',
        {
          method: 'POST',
          body: JSON.stringify({
            name: newName,
            unit: newUnit,
            quantity: Number(newQuantity) || 1,
            unitPrice: Number(newPrice),
            category: newCategory,
          }),
        },
      );
      setNewName('');
      setNewQuantity('1');
      setNewPrice('');
      setShowAddMaterial(false);
      await onRefresh();
      setFeedback(
        'Material salvo! Disponível com valor e quantidade atualizados no Almoxarifado e nas Notas.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar material.');
    } finally {
      setSaving(false);
    }
  };

  const handleStartEdit = (item: MaterialCatalogItem) => {
    setEditingId(item.id);
    setEditName(item.name);
    setEditUnit(item.unit);
    setEditQuantity(String(item.quantity ?? 1));
    setEditPrice(String(item.unitPrice));
    setEditCategory(item.category);
    setError(null);
  };

  const handleSaveEdit = async (id: string) => {
    setError(null);
    setFeedback(null);
    setSavingEdit(true);
    try {
      await apiFetch(`/api/admin/material-catalog/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editName,
          unit: editUnit,
          quantity: Number(editQuantity) || 1,
          unitPrice: Number(editPrice),
          category: editCategory,
        }),
      });
      setEditingId(null);
      await onRefresh();
      setFeedback('Nome, quantidade, valor e categoria atualizados com sucesso!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar material.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/material-catalog/${id}`, { method: 'DELETE' });
      await onRefresh();
      setFeedback('Material excluído do sistema.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover material.');
    }
  };

  const persistNewOrder = async (
    orderedIds: string[],
    moveMeta?: { moveItemId: string; newCategory: string },
  ) => {
    setError(null);
    setReordering(true);
    try {
      await apiFetch('/api/admin/material-catalog/reorder', {
        method: 'PUT',
        body: JSON.stringify({
          orderedIds,
          ...(moveMeta ?? {}),
        }),
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao mudar material de lugar.');
    } finally {
      setReordering(false);
    }
  };

  const handleMoveStep = async (itemId: string, direction: 'up' | 'down') => {
    const visibleIds = filteredCatalog.map((m) => m.id);
    const visIdx = visibleIds.indexOf(itemId);
    if (visIdx === -1) return;
    const targetVisIdx = direction === 'up' ? visIdx - 1 : visIdx + 1;
    if (targetVisIdx < 0 || targetVisIdx >= visibleIds.length) return;

    const fullIds = materialCatalog.map((m) => m.id);
    const fromFull = fullIds.indexOf(itemId);
    const toFull = fullIds.indexOf(visibleIds[targetVisIdx]);
    if (fromFull === -1 || toFull === -1) return;

    const next = [...fullIds];
    next.splice(fromFull, 1);
    next.splice(toFull, 0, itemId);
    await persistNewOrder(next);
  };

  const handleDropOnItem = async (targetId: string) => {
    if (!draggingId || draggingId === targetId) {
      setDraggingId(null);
      return;
    }
    const fullIds = materialCatalog.map((m) => m.id);
    const fromIdx = fullIds.indexOf(draggingId);
    const toIdx = fullIds.indexOf(targetId);
    setDraggingId(null);
    if (fromIdx === -1 || toIdx === -1) return;

    const next = [...fullIds];
    next.splice(fromIdx, 1);
    next.splice(toIdx, 0, draggingId);

    const draggedItem = materialCatalog.find((m) => m.id === draggingId);
    const targetItem = materialCatalog.find((m) => m.id === targetId);
    const moveMeta =
      draggedItem && targetItem && draggedItem.category !== targetItem.category
        ? { moveItemId: draggedItem.id, newCategory: targetItem.category }
        : undefined;

    await persistNewOrder(next, moveMeta);
  };

  const handleQuickMoveCategory = async (itemId: string, newCategory: string) => {
    await persistNewOrder(
      materialCatalog.map((m) => m.id),
      { moveItemId: itemId, newCategory },
    );
    setFeedback(`Material movido para a categoria "${newCategory}".`);
  };

  const resolvedCurrentUser: UserPublic = currentUser ?? {
    id: 'admin-1',
    name: 'Administrador',
    email: '',
    whatsapp: '',
    address: '',
    role: userRole,
    status: 'Assinante Ativo',
    documentType: null,
    documentNumber: null,
    planTier: null,
    planModality: null,
    fidelityMonths: null,
    monthlyPrice: 0,
    monthlyCashback: 0,
    cashbackBalance: 0,
    servicesLimitMonth: 0,
    servicesUsedMonth: 0,
    emergenciesLimitMonth: 0,
    emergenciesUsedMonth: 0,
    createdAt: new Date().toISOString(),
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
            Almoxarifado, Materiais, Ferramentas &amp; Notas
          </h2>
          <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
            {isAdmin
              ? 'Gerencie a lista completa do almoxarifado (materiais, descartáveis de ferramentas e ferramentas), notas com assinatura e histórico separado.'
              : 'Selecione os materiais prontos do catálogo (incluindo descartáveis de ferramentas), acompanhe suas ferramentas e emita notas separadas.'}
          </p>
        </div>

        {subTab === 'catalog' && isAdmin && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowAddCategory((prev) => !prev);
                setShowAddMaterial(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 cursor-pointer"
            >
              <FolderPlus className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
              Adicionar Categoria
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAddMaterial((prev) => !prev);
                setShowAddCategory(false);
                if (selectedCategoryFilter !== 'Todas') {
                  setNewCategory(selectedCategoryFilter);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Adicionar Material
            </button>
          </div>
        )}
      </div>

      {isAdmin && pendingCount > 0 && subTab !== 'notas' && (
        <div className="rounded-xl border border-[#10B981] bg-amber-50 dark:bg-amber-950/35 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-950 dark:text-amber-100">
            <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
              Existem {pendingCount} Nota(s) Fiscal(is) de Materiais assinada(s) aguardando sua escolha de cobrança/cashback!
            </p>
            <p>
              Clique ao lado para definir o parcelamento (Standard até 50% ou Plus Cashback 4 opções).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('notas')}
            className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap cursor-pointer"
          >
            Ver Notas Pendentes ({pendingCount})
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-[#E2E7E4] dark:border-[#262B29] pb-3">
        <button
          type="button"
          onClick={() => setSubTab('catalog')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'catalog'
              ? 'bg-[#161918] dark:bg-[#262B29] text-white'
              : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
          }`}
        >
          <Package className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
          Materiais ({materialCatalog.length})
        </button>

        <button
          type="button"
          onClick={() => setSubTab('tools')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'tools'
              ? 'bg-[#161918] dark:bg-[#262B29] text-white'
              : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
          }`}
        >
          <Wrench className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
          Ferramentas ({toolCatalog.length})
          {pendingToolSignaturesCount > 0 && (
            <span className="rounded bg-[#161918] dark:bg-[#262B29] px-1.5 py-0.5 text-[10px] font-extrabold text-[#F8FAF9] border border-[#10B981]/60">
              {pendingToolSignaturesCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('generate-notes')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'generate-notes'
              ? 'bg-[#161918] dark:bg-[#262B29] text-white'
              : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
          }`}
        >
          <ShoppingCart className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
          Gerar Notas — Almoxarifado
          {(pendingEmpMaterialCount + pendingToolSignaturesCount) > 0 && (
            <span className="rounded bg-[#161918] dark:bg-[#262B29] px-1.5 py-0.5 text-[10px] font-extrabold text-[#F8FAF9] border border-[#10B981]/60">
              {pendingEmpMaterialCount + pendingToolSignaturesCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('notas')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'notas'
              ? 'bg-[#161918] dark:bg-[#262B29] text-white'
              : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
          }`}
        >
          <Receipt className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
          Notas e históricos
          {((isAdmin ? pendingCount : 0) + pendingToolSignaturesCount + pendingEmpMaterialCount) > 0 && (
            <span className="rounded bg-[#161918] dark:bg-[#262B29] px-1.5 py-0.5 text-[10px] font-extrabold text-[#F8FAF9] border border-[#10B981]/60">
              {(isAdmin ? pendingCount : 0) + pendingToolSignaturesCount + pendingEmpMaterialCount}
            </span>
          )}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {feedback && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {subTab === 'catalog' && (
        <div className="space-y-5">
          {/* Formulário: Adicionar Categoria */}
          {showAddCategory && (
            <form
              onSubmit={handleAddCategory}
              className="rounded-xl border border-[#161918] dark:border-[#10B981]/70 bg-emerald-50/40 dark:bg-emerald-950/40 p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
                  <FolderPlus className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                  Nova Categoria de Materiais
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddCategory(false)}
                  className="text-[#747E7A] dark:text-[#747E7A] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  required
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Ex.: Drywall & Gesso, Serralheria, Iluminação..."
                  className="flex-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={savingCategory}
                  className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer"
                >
                  {savingCategory ? 'Salvando...' : 'Salvar Categoria'}
                </button>
              </div>
            </form>
          )}

          {/* Formulário: Adicionar Material */}
          {showAddMaterial && (
            <form
              onSubmit={handleAddMaterial}
              className="rounded-xl border border-[#10B981] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-sm space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
                  <Plus className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                  Adicionar Novo Material
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddMaterial(false)}
                  className="text-[#747E7A] dark:text-[#747E7A] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-4">
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                    Nome do Material *
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ex.: Disjuntor Bipolar 32A"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                    Categoria *
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                    Quantidade *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={newQuantity}
                    onChange={(e) => setNewQuantity(e.target.value)}
                    placeholder="1"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                    Unidade *
                  </label>
                  <input
                    type="text"
                    required
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    placeholder="un / m / kit"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                    Valor (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                    placeholder="0,00"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddMaterial(false)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#10B981] px-5 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Salvando...' : 'Salvar Material'}
                </button>
              </div>
            </form>
          )}

          {/* Filtro por Categorias + Lupinha de Pesquisa */}
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
            <div className="border-b border-[#E2E7E4] dark:border-[#262B29] p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Lista Organizada de Materiais ({filteredCatalog.length})
                  </h3>
                  <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                    {isAdmin
                      ? 'Use as setas ou arraste os itens pela alça lateral para mudar os materiais de lugar e manter tudo organizado.'
                      : 'Os materiais já vêm prontos do Administrador. Se precisar alterar ou incluir algum material, fale com o suporte pelo WhatsApp abaixo da pesquisa.'}
                  </p>
                </div>

                <div className="flex flex-col items-stretch sm:items-end gap-2 w-full sm:w-72 shrink-0">
                  <div className="relative w-full">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Pesquisar material ou categoria..."
                      className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] pl-9 pr-3 py-2 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:bg-white focus:outline-none"
                    />
                  </div>

                  {!isAdmin && (
                    <a
                      href={toWhatsappBusinessHref(
                        SUPPORT_WHATSAPP_NUMBER,
                        `Olá! Sou ${resolvedCurrentUser.name} (Fabik Reformas) e gostaria de solicitar alteração ou inclusão de material no almoxarifado.`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A]"
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-[#10B981]" />
                      Solicitar Alteração (WhatsApp Business)
                      <ExternalLink className="h-3 w-3 opacity-80" />
                    </a>
                  )}
                </div>
              </div>

              {/* Abas de Categoria */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedCategoryFilter('Todas')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                    selectedCategoryFilter === 'Todas'
                      ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                      : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                  }`}
                >
                  Todas ({materialCatalog.length})
                </button>
                {categories.map((cat) => {
                  const count = materialCatalog.filter((m) => m.category === cat).length;
                  const active = selectedCategoryFilter === cat;
                  const isRenamingThis = renamingCategory === cat;
                  return (
                    <div key={cat} className="inline-flex items-center">
                      {isRenamingThis ? (
                        <div className="inline-flex items-center gap-1 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1">
                          <input
                            type="text"
                            value={renameCategoryValue}
                            onChange={(e) => setRenameCategoryValue(e.target.value)}
                            className="w-28 text-xs border-b border-[#D4DDD8] dark:border-[#353D3A] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleRenameCategory(cat)}
                            className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] cursor-pointer"
                          >
                            OK
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingCategory(null)}
                            className="text-[11px] text-[#747E7A] dark:text-[#747E7A] cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSelectedCategoryFilter(cat)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition inline-flex items-center gap-1.5 ${
                            active
                              ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                              : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                          }`}
                        >
                          <span>
                            {cat} ({count})
                          </span>
                          {isAdmin && cat !== 'Geral' && (
                            <>
                              <span
                                role="button"
                                tabIndex={0}
                                title={`Renomear categoria ${cat}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRenamingCategory(cat);
                                  setRenameCategoryValue(cat);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setRenamingCategory(cat);
                                    setRenameCategoryValue(cat);
                                  }
                                }}
                                className={`rounded p-0.5 ${
                                  active
                                    ? 'text-white/75 hover:text-[#10B981]'
                                    : 'text-[#747E7A] dark:text-[#747E7A] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                                }`}
                              >
                                <Edit3 className="h-3 w-3" />
                              </span>
                              <span
                                role="button"
                                tabIndex={0}
                                title={`Excluir categoria ${cat}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleDeleteCategory(cat);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    void handleDeleteCategory(cat);
                                  }
                                }}
                                className={`rounded p-0.5 ${
                                  active
                                    ? 'text-white/75 hover:text-red-300'
                                    : 'text-[#747E7A] dark:text-[#747E7A] hover:text-red-600'
                                }`}
                              >
                                <X className="h-3 w-3" />
                              </span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {filteredCatalog.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                Nenhum material encontrado nesta categoria ou pesquisa.
              </div>
            ) : (
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredCatalog.map((item, idx) => {
                  const isEditing = editingId === item.id;
                  const isExpanded = expandedCatalogIds.has(item.id) || isEditing;
                  const isFirst = idx === 0;
                  const isLast = idx === filteredCatalog.length - 1;

                  if (!isExpanded) {
                    return (
                      <div
                        key={item.id}
                        draggable={isAdmin}
                        onDragStart={() => isAdmin && setDraggingId(item.id)}
                        onDragOver={(e) => isAdmin && e.preventDefault()}
                        onDrop={() => isAdmin && void handleDropOnItem(item.id)}
                        onDragEnd={() => setDraggingId(null)}
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleCatalogItem(item.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleCatalogItem(item.id);
                          }
                        }}
                        className={`rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2 ${
                          draggingId === item.id ? 'bg-amber-50/70 dark:bg-amber-950/40 opacity-60' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-0.5 text-[10px] font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                            {item.category}
                          </span>
                          <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] line-clamp-1">{item.name}</p>
                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px]">
                          <span className="font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                            {item.quantity ?? 1} {item.unit}
                          </span>
                          {isAdmin && (
                            <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                              {formatCurrencyBRL(item.unitPrice)} / {item.unit}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={item.id}
                      draggable={isAdmin && !isEditing}
                      onDragStart={() => isAdmin && setDraggingId(item.id)}
                      onDragOver={(e) => isAdmin && e.preventDefault()}
                      onDrop={() => isAdmin && void handleDropOnItem(item.id)}
                      onDragEnd={() => setDraggingId(null)}
                      className={`col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-3 text-sm transition shadow-sm ${
                        draggingId === item.id ? 'bg-amber-50/70 dark:bg-amber-950/40 opacity-60' : ''
                      }`}
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          if (!isEditing) toggleCatalogItem(item.id);
                        }}
                        onKeyDown={(e) => {
                          if (!isEditing && (e.key === 'Enter' || e.key === ' ')) {
                            e.preventDefault();
                            toggleCatalogItem(item.id);
                          }
                        }}
                        className="flex items-center justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-2 cursor-pointer"
                      >
                        <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {item.name} · {item.category}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingId(null);
                            toggleCatalogItem(item.id);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] cursor-pointer"
                        >
                          Recolher
                          <ChevronUp className="h-4 w-4" />
                        </button>
                      </div>
                      {isEditing ? (
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                          <div className="sm:col-span-3">
                            <label className="block text-[10px] font-semibold text-[#5C6561] dark:text-[#9CA6A1]">
                              Nome
                            </label>
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="mt-0.5 w-full rounded border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-semibold text-[#5C6561] dark:text-[#9CA6A1]">
                              Categoria
                            </label>
                            <select
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value)}
                              className="mt-0.5 w-full rounded border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1.5 text-xs"
                            >
                              {categories.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-semibold text-[#5C6561] dark:text-[#9CA6A1]">
                              Quantidade
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={editQuantity}
                              onChange={(e) => setEditQuantity(e.target.value)}
                              className="mt-0.5 w-full rounded border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-mono-num"
                            />
                          </div>
                          <div className="sm:col-span-1">
                            <label className="block text-[10px] font-semibold text-[#5C6561] dark:text-[#9CA6A1]">
                              Unid.
                            </label>
                            <input
                              type="text"
                              value={editUnit}
                              onChange={(e) => setEditUnit(e.target.value)}
                              className="mt-0.5 w-full rounded border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1.5 text-xs"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-semibold text-[#5C6561] dark:text-[#9CA6A1]">
                              Valor (R$)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={editPrice}
                              onChange={(e) => setEditPrice(e.target.value)}
                              className="mt-0.5 w-full rounded border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-mono-num"
                            />
                          </div>
                          <div className="sm:col-span-2 flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => void handleSaveEdit(item.id)}
                              className="rounded bg-[#161918] dark:bg-[#262B29] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                            >
                              Salvar
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1.5 text-xs text-[#4B5450] dark:text-[#BCC7C2] cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {isAdmin && (
                              <>
                                <span
                                  title="Arraste para mudar de lugar"
                                  className="cursor-grab text-[#BCC7C2] dark:text-[#5C6561] hover:text-slate-600 shrink-0"
                                >
                                  <GripVertical className="h-4 w-4" />
                                </span>

                                <div className="flex flex-col gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={isFirst || reordering}
                                    onClick={() => void handleMoveStep(item.id, 'up')}
                                    title="Mover para cima"
                                    className="rounded p-0.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-slate-200 dark:hover:bg-[#2D3331] dark:bg-[#2D3331] hover:text-[#161918] dark:hover:text-[#F8FAF9] disabled:opacity-25 cursor-pointer"
                                  >
                                    <ArrowUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isLast || reordering}
                                    onClick={() => void handleMoveStep(item.id, 'down')}
                                    title="Mover para baixo"
                                    className="rounded p-0.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-slate-200 dark:hover:bg-[#2D3331] dark:bg-[#2D3331] hover:text-[#161918] dark:hover:text-[#F8FAF9] disabled:opacity-25 cursor-pointer"
                                  >
                                    <ArrowDown className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </>
                            )}

                            <div className="min-w-0">
                              <p className="font-bold text-[#161918] dark:text-[#F8FAF9] truncate">{item.name}</p>
                              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                                Qtd. referência:{' '}
                                <strong className="font-mono-num text-[#262B29] dark:text-[#D5DDD9]">
                                  {item.quantity ?? 1} {item.unit}
                                </strong>{' '}
                                · Categoria:{' '}
                                {isAdmin ? (
                                  <select
                                    aria-label={`Categoria de ${item.name}`}
                                    value={item.category}
                                    disabled={reordering}
                                    onChange={(e) =>
                                      void handleQuickMoveCategory(item.id, e.target.value)
                                    }
                                    className="ml-1 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-1.5 py-0.5 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] cursor-pointer"
                                  >
                                    {categories.map((cat) => (
                                      <option key={cat} value={cat}>
                                        {cat}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <strong className="text-[#161918] dark:text-[#F8FAF9]">{item.category}</strong>
                                )}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            {isAdmin && (
                              <>
                                <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  {formatCurrencyBRL(item.unitPrice)} / {item.unit}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(item)}
                                  title="Alterar nome, quantidade ou valor"
                                  className="inline-flex items-center gap-1 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:border-[#161918] dark:hover:border-[#10B981] hover:text-[#161918] dark:hover:text-[#F8FAF9] cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(item.id)}
                                  title="Excluir material"
                                  className="rounded p-1.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-red-50 dark:hover:bg-red-950/45 dark:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300 cursor-pointer"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'tools' && (
        <ToolsManagementPanel
          userRole={userRole}
          currentUser={resolvedCurrentUser}
          employees={employees}
          toolCatalog={toolCatalog}
          toolCategories={toolCategories}
          toolNotes={toolNotes}
          panelScope="catalog-and-possession"
          onRefresh={onRefresh}
        />
      )}

      {subTab === 'generate-notes' && (
        <GenerateNotesPanel
          userRole={userRole}
          currentUser={resolvedCurrentUser}
          employees={employees}
          users={users}
          materialCatalog={materialCatalog}
          materialCategories={categories}
          employeeMaterialNotes={employeeMaterialNotes}
          toolCatalog={toolCatalog}
          toolCategories={toolCategories}
          toolNotes={toolNotes}
          serviceRequests={serviceRequests}
          appointments={appointments}
          inspections={inspections}
          activeNoteType={generateNoteType}
          onChangeNoteType={setGenerateNoteType}
          preselectedMaterialId={preselectMatForNote}
          onClearPreselectedMaterial={() => setPreselectMatForNote(null)}
          preselectedToolId={preselectToolForNote}
          onClearPreselectedTool={() => setPreselectToolForNote(null)}
          onRefresh={onRefresh}
        />
      )}

      {subTab === 'notas' && (
        <NotesHistoryPanel
          userRole={userRole}
          currentUser={resolvedCurrentUser}
          employees={employees}
          materialExpenses={materialExpenses}
          employeeMaterialNotes={employeeMaterialNotes}
          toolNotes={toolNotes}
          users={users}
          invoices={invoices}
          onRefresh={onRefresh}
          renderAdminSettlement={
            isAdmin
              ? () => (
                  <MaterialSettlementPanel
                    materialExpenses={materialExpenses}
                    users={users}
                    invoices={invoices}
                    onRefresh={onRefresh}
                  />
                )
              : undefined
          }
        />
      )}
    </div>
  );
};
