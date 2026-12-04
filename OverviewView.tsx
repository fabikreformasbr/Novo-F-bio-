import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Download,
  FileSignature,
  Lock,
  Receipt,
  ShieldAlert,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  PLAN_META,
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  getCurrentLocalDateInfo,
  getLocalMonthKey,
  isUserCreditsActive,
} from '../constants';
import { downloadOwnClientFullPdfBackup } from '../utils/clientDataExport';
import {
  getAdminRoleDisplayLabel,
  getAreaActionLabel,
  getAreaLabel,
  getEffectiveAreaActionsForUser,
  hasAdminAreaAccess,
  isAreaManagerUser,
  isDirectorUser,
} from '../utils/adminPermissions';
import { DigitalSignaturePad } from './DigitalSignaturePad';
import { ClientOrganizationArea } from './ClientOrganizationArea';
import { EmployeeDashboardAreas } from './EmployeeDashboardAreas';
import { RegistrationsDashboardArea } from './RegistrationsDashboardArea';
import { ReviewsDashboardArea } from './ReviewsDashboardArea';
import { WarehouseDashboardArea } from './WarehouseDashboardArea';
import { ResizableAreaSquare, ResizableDashboardArea } from './ResizableDashboardArea';
import type { AdminAreaKey, DashboardBootstrap, InspectionSignature } from '../types';

interface OverviewViewProps {
  data: DashboardBootstrap;
  onNavigateTab: (tab: string) => void;
  onRefresh?: () => Promise<void>;
  onAccountCancelled?: () => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  data,
  onNavigateTab,
  onRefresh,
  onAccountCancelled,
}) => {
  const { user, users, inspections, appointments, invoices } = data;
  const isAdmin = user.role === 'admin';
  const isEmployee = user.role === 'employee';
  const [expandedItemIds, setExpandedItemIds] = useState<Set<string>>(() => new Set());
  const [receivableScope, setReceivableScope] = useState<'geral' | 'plano' | 'material'>('geral');
  const [receivedScope, setReceivedScope] = useState<'geral' | 'plano' | 'material'>('geral');
  const [overdueScope, setOverdueScope] = useState<'geral' | 'plano' | 'material'>('geral');
  const [downloadingDossier, setDownloadingDossier] = useState(false);
  const [downloadedDossierForSentAt, setDownloadedDossierForSentAt] = useState<string | null>(null);
  const [showSignDossierModal, setShowSignDossierModal] = useState(false);
  const [signingDossier, setSigningDossier] = useState(false);
  const [dossierError, setDossierError] = useState<string | null>(null);
  const [dossierSuccessMsg, setDossierSuccessMsg] = useState<string | null>(null);
  const [dateInfo, setDateInfo] = useState(() => getCurrentLocalDateInfo());

  useEffect(() => {
    const timer = setInterval(() => {
      const next = getCurrentLocalDateInfo();
      setDateInfo((prev) =>
        prev.monthKey === next.monthKey && prev.todayIso === next.todayIso
          ? prev
          : next,
      );
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const toggleItem = (id: string) => {
    setExpandedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Employee / Colaborador Overview
  if (isEmployee) {
    const { monthKey: currentMonthKey, todayIso, monthLabel: currentMonthLabel } = dateInfo;

    return (
      <div className="space-y-6">
        <div className="space-y-2.5">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
              Painel do Funcionário
            </h2>
            <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
              Seja bem-vindo, <span className="font-semibold text-[#161918] dark:text-[#F8FAF9]">{user.name}</span>. Muito obrigado por fazer parte da família Fabik! O aplicativo é feito pro seu conforto! Usufrua dele!
            </p>
          </div>

          <blockquote className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/90 dark:bg-[#262B29]/90 px-4 py-3 text-[11px] leading-relaxed text-[#5C6561] dark:text-[#9CA6A1] space-y-1">
            <p className="italic">
              <span className="font-semibold not-italic text-[#4B5450] dark:text-[#BCC7C2]">12</span> Descobri que não há nada melhor para o homem do que ser feliz e praticar o bem enquanto vive.
            </p>
            <p className="italic">
              <span className="font-semibold not-italic text-[#4B5450] dark:text-[#BCC7C2]">13</span> Descobri também que poder comer, beber e ser recompensado pelo seu trabalho é um presente de Deus.
            </p>
            <p className="italic">
              <span className="font-semibold not-italic text-[#4B5450] dark:text-[#BCC7C2]">14</span> Sei que tudo o que Deus faz permanecerá para sempre; a isso nada se pode acrescentar, e disso nada se pode tirar. Deus assim faz para que os homens o temam.
            </p>
            <footer className="pt-0.5 text-[10px] font-semibold text-[#161918] dark:text-[#F8FAF9] not-italic">
              Eclesiastes 3:12-14
            </footer>
          </blockquote>
        </div>

        <EmployeeDashboardAreas
          data={data}
          currentMonthKey={currentMonthKey}
          currentMonthLabel={currentMonthLabel}
          todayIso={todayIso}
          expandedItemIds={expandedItemIds}
          onToggleExpand={toggleItem}
          onNavigateTab={onNavigateTab}
        />
      </div>
    );
  }

  // Client Overview
  if (!isAdmin) {
    const isActiveOrCanceling =
      user.status === 'Assinante Ativo' || user.status === 'Cancelamento Solicitado';
    const creditsUnlocked = isUserCreditsActive(user);

    const servicesRemaining = creditsUnlocked
      ? Math.max(0, user.servicesLimitMonth - user.servicesUsedMonth)
      : 0;
    const emergenciesRemaining = creditsUnlocked
      ? Math.max(0, user.emergenciesLimitMonth - user.emergenciesUsedMonth)
      : 0;
    const pendingInspection = inspections.find(
      (i) => i.status === 'Aguardando Assinatura',
    );
    const openInvoices = invoices.filter((i) => i.status !== 'Pago');
    const firstOpenInv = openInvoices[0];
    const hasFirstOpenDiscount = Boolean(
      firstOpenInv?.isFirstMonthDiscount && (firstOpenInv.discountAmount ?? 0) > 0,
    );
    const upcomingAppointments = appointments
      .filter((a) => a.status === 'Agendado' || a.status === 'Em Andamento')
      .slice(0, 3);

    const dossierSentAtRef = user.dossierSentToClientAt || user.dossierAdminSignedAt || '';
    const dossierSentKey = dossierSentAtRef || 'sent';
    const hasDownloadedClientDossier =
      downloadedDossierForSentAt === dossierSentKey ||
      Boolean(
        user.dossierClientDownloadedAt &&
          (!dossierSentAtRef || user.dossierClientDownloadedAt >= dossierSentAtRef),
      );

    const handleDownloadClientDossier = async () => {
      setDossierError(null);
      setDossierSuccessMsg(null);
      setDownloadingDossier(true);
      try {
        await downloadOwnClientFullPdfBackup();
        setDownloadedDossierForSentAt(dossierSentKey);
        setDossierSuccessMsg(
          'Dossiê Completo em PDF baixado! Agora a assinatura digital está liberada.',
        );
        if (onRefresh) {
          await onRefresh();
        }
      } catch (err) {
        setDossierError(
          err instanceof Error ? err.message : 'Erro ao baixar Dossiê em PDF.',
        );
      } finally {
        setDownloadingDossier(false);
      }
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
              Olá, {user.name.split(' ')[0]}
            </h2>
            <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
              {isActiveOrCanceling && !creditsUnlocked
                ? hasFirstOpenDiscount
                  ? `Aguardando pagamento do 1º boleto (-${formatCurrencyBRL(firstOpenInv?.discountAmount ?? 0)})`
                  : 'Aguardando pagamento do 1º boleto'
                : user.status}
              {user.planTier ? ` · ${PLAN_META[user.planTier].label} (${user.planModality})` : ''}
            </p>
          </div>

          {pendingInspection && (
            <button
              type="button"
              onClick={() => onNavigateTab('inspections')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#10B981] px-4 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSignature className="h-4 w-4" />
              Assinar Vistoria {pendingInspection.protocol}
            </button>
          )}
        </div>

        {dossierSuccessMsg && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200">
            <span className="font-semibold">{dossierSuccessMsg}</span>
            <button
              type="button"
              onClick={() => setDossierSuccessMsg(null)}
              className="text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {dossierError && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-xs text-red-800 dark:text-red-300">
            <span>{dossierError}</span>
            <button
              type="button"
              onClick={() => setDossierError(null)}
              className="text-red-700 dark:text-red-400 hover:text-red-900 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Dossiê de Encerramento enviado pelo Administrador aguardando assinatura do Cliente */}
        {user.dossierAdminSignature && !user.dossierClientSignature && (
          <div className="rounded-xl border-2 border-[#10B981] bg-amber-50 dark:bg-amber-950/35 p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <FileSignature className="h-5 w-5 text-[#161918] dark:text-[#F8FAF9]" />
                  <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Dossiê de Encerramento Aguardando Sua Assinatura
                  </h3>
                </div>
                <p className="text-xs text-[#262B29] dark:text-[#D5DDD9] leading-relaxed">
                  A equipe Fabik gerou e assinou o Dossiê Completo de encerramento do seu cadastro em{' '}
                  <strong>{formatDateTimeBR(user.dossierAdminSignature.signedAt)}</strong> (Assinado por{' '}
                  <strong>{user.dossierAdminSignature.signerName}</strong>).{' '}
                  <strong>É obrigatório baixar o PDF primeiro</strong> para conferir todos os registros
                  financeiros, vistorias, cofres e serviços e liberar sua assinatura digital.
                </p>
                {hasDownloadedClientDossier ? (
                  <p className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 px-2.5 py-1 text-[11px] font-bold text-emerald-900 dark:text-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    <span>
                      Dossiê PDF baixado
                      {user.dossierClientDownloadedAt
                        ? ` em ${formatDateTimeBR(user.dossierClientDownloadedAt)}`
                        : ''}{' '}
                      — Assinatura liberada!
                    </span>
                  </p>
                ) : (
                  <p className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                    <Lock className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981] shrink-0" />
                    <span>
                      Passo 1 obrigatório: baixe o Dossiê em PDF para liberar o botão de assinatura.
                    </span>
                  </p>
                )}
                <p className="text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                  Caso não haja assinatura nem contestação em até 5 dias, o encerramento poderá ser
                  concluído por decurso de prazo.
                </p>
              </div>
              <div className="flex flex-wrap sm:flex-col gap-2 shrink-0">
                <button
                  type="button"
                  disabled={downloadingDossier}
                  onClick={() => void handleDownloadClientDossier()}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold disabled:opacity-60 cursor-pointer whitespace-nowrap ${
                    hasDownloadedClientDossier
                      ? 'border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                      : 'bg-[#161918] dark:bg-[#262B29] text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A]'
                  }`}
                >
                  <Download className={`h-4 w-4 ${hasDownloadedClientDossier ? '' : 'text-[#10B981]'}`} />
                  {downloadingDossier
                    ? 'Gerando PDF...'
                    : hasDownloadedClientDossier
                      ? 'Baixar Dossiê Novamente (PDF)'
                      : '1. Baixar Dossiê (PDF)'}
                </button>
                <button
                  type="button"
                  disabled={!hasDownloadedClientDossier}
                  title={
                    hasDownloadedClientDossier
                      ? 'Assinar o Dossiê Digitalmente'
                      : 'Baixe o Dossiê em PDF primeiro para liberar a assinatura'
                  }
                  onClick={() => {
                    if (!hasDownloadedClientDossier) {
                      setDossierError(
                        'Baixe primeiro o Dossiê Completo em PDF antes de assinar digitalmente.',
                      );
                      return;
                    }
                    setDossierError(null);
                    setShowSignDossierModal(true);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold whitespace-nowrap transition ${
                    hasDownloadedClientDossier
                      ? 'bg-[#161918] dark:bg-[#262B29] text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer'
                      : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#E2E7E4] dark:bg-[#2D3331] text-[#5C6561] dark:text-[#9CA6A1] cursor-not-allowed'
                  }`}
                >
                  {hasDownloadedClientDossier ? (
                    <FileSignature className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                  ) : (
                    <Lock className="h-4 w-4" />
                  )}
                  2. Assinar Dossiê Digitalmente
                </button>
              </div>
            </div>
          </div>
        )}

        {user.dossierAdminSignature && user.dossierClientSignature && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border-2 border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 p-4 text-xs text-emerald-950 dark:text-emerald-100">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-emerald-900 dark:text-emerald-200">
                  Dossiê de Encerramento Assinado pelas Duas Partes
                </p>
                <p className="mt-0.5 text-emerald-800 dark:text-emerald-300">
                  Assinado por você (<strong>{user.dossierClientSignature.signerName}</strong> em{' '}
                  {formatDateTimeBR(user.dossierClientSignature.signedAt)}) e pelo Administrador.
                  Baixe abaixo o Dossiê Assinado em PDF — após o download, seu cadastro será
                  encerrado automaticamente e você irá para a página de login.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={downloadingDossier}
              onClick={async () => {
                setDossierError(null);
                setDownloadingDossier(true);
                try {
                  await downloadOwnClientFullPdfBackup();
                  await apiFetch('/api/client/finalize-self-cancellation', {
                    method: 'POST',
                  });
                  onAccountCancelled?.();
                } catch (err) {
                  setDossierError(
                    err instanceof Error
                      ? err.message
                      : 'Erro ao baixar Dossiê Assinado em PDF e encerrar cadastro.',
                  );
                } finally {
                  setDownloadingDossier(false);
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-[#10B981]" />
              {downloadingDossier
                ? 'Gerando PDF e encerrando...'
                : 'Baixar PDF Assinado e Encerrar'}
            </button>
          </div>
        )}

        {isActiveOrCanceling && !creditsUnlocked && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border-2 border-[#10B981] bg-amber-50 dark:bg-amber-950/35 p-4 text-sm text-amber-950 dark:text-amber-100">
            <div>
              <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                {hasFirstOpenDiscount
                  ? `Pague o boleto do 1º mês (com ${formatCurrencyBRL(firstOpenInv?.discountAmount ?? 0)} de desconto) para liberar seus créditos!`
                  : 'Pague o boleto do 1º mês para liberar seus créditos!'}
              </p>
              <p className="mt-0.5 text-xs text-[#262B29] dark:text-[#D5DDD9]">
                Sua assinatura só passa a valer e os {user.servicesLimitMonth} créditos mensais só são liberados após a confirmação do pagamento do 1º boleto.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('invoices')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Receipt className="h-4 w-4 text-[#10B981]" />
              <span>Abrir Meus Boletos</span>
            </button>
          </div>
        )}

        {/* 3 Cards Obrigatórios para Assinante Ativo */}
        {isActiveOrCanceling ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#5C6561] dark:text-[#9CA6A1]">
                  Serviços Disponíveis no Mês
                </span>
                <Wrench className="h-4 w-4 text-[#161918] dark:text-[#F8FAF9]" />
              </div>
              <p className="font-display text-3xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                {servicesRemaining}{' '}
                <span className="text-base font-medium text-[#747E7A] dark:text-[#747E7A]">
                  / {user.servicesLimitMonth}
                </span>
              </p>
              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                {creditsUnlocked
                  ? `${user.servicesUsedMonth} utilizado(s) · não acumulam para o próximo mês`
                  : 'Bloqueados até pagamento do 1º boleto'}
              </p>
            </div>

            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#5C6561] dark:text-[#9CA6A1]">
                  Chamados de Emergência Disponíveis
                </span>
                <ShieldAlert className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
              </div>
              <p className="font-display text-3xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                {emergenciesRemaining}{' '}
                <span className="text-base font-medium text-[#747E7A] dark:text-[#747E7A]">
                  / {user.emergenciesLimitMonth}
                </span>
              </p>
              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                {creditsUnlocked
                  ? 'Renovam todo mês sem acúmulo · atendimento prioritário'
                  : 'Bloqueados até pagamento do 1º boleto'}
              </p>
            </div>

            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#161918] dark:bg-[#262B29] p-5 text-white space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white/80">
                  Carteira Plus Cashback (R$)
                </span>
                <Wallet className="h-4 w-4 text-[#10B981]" />
              </div>
              <p className="font-display text-3xl font-extrabold text-[#047857] dark:text-[#10B981] font-mono-num">
                {formatCurrencyBRL(user.cashbackBalance)}
              </p>
              <p className="text-xs text-white/80">
                {user.planModality === 'Plus Cashback'
                  ? `+${formatCurrencyBRL(user.monthlyCashback)}/mês pago para materiais`
                  : 'Modalidade Standard ativa'}
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
              Acompanhamento do Seu Imóvel ({user.status})
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4">
                <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">1. Pré-Cadastro</p>
                <p className="mt-1 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                  Cadastro inicial ativo no portal Fabik Premium.
                </p>
              </div>
              <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4">
                <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">2. Vistoria Inicial</p>
                <p className="mt-1 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                  {pendingInspection
                    ? `Protocolo ${pendingInspection.protocol} aguardando sua assinatura digital.`
                    : 'Mapeamento Técnico dos cômodos pela equipe Fabik.'}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateTab('inspections')}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] underline cursor-pointer"
                >
                  Ver Minhas Vistorias <ArrowRight className="h-3 w-3" />
                </button>
              </div>
              <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4">
                <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">3. Proposta Sob Medida</p>
                <p className="mt-1 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                  Após a vistoria inicial, a equipe Fabik envia sua proposta personalizada de planos.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateTab('plan')}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] underline cursor-pointer"
                >
                  Ir para Meu Plano <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                Próximos Agendamentos
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab('agenda')}
                className="text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
              >
                Ver agenda completa
              </button>
            </div>
            {upcomingAppointments.length === 0 ? (
              <p className="text-sm text-[#5C6561] dark:text-[#9CA6A1]">Nenhum atendimento agendado.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {upcomingAppointments.map((apt) => {
                  const key = `cli-apt-${apt.id}`;
                  const isExpanded = expandedItemIds.has(key);
                  if (!isExpanded) {
                    return (
                      <button
                        key={apt.id}
                        type="button"
                        onClick={() => toggleItem(key)}
                        className="text-left rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-3 hover:border-[#161918] dark:hover:border-[#10B981] transition cursor-pointer flex flex-col justify-between gap-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-num text-[10px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {formatDateBR(apt.date)} · {apt.time}
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] line-clamp-1">{apt.title}</p>
                        <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] truncate">{apt.type}</p>
                      </button>
                    );
                  }
                  return (
                    <div
                      key={apt.id}
                      className="col-span-full rounded-lg border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 space-y-2"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleItem(key)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleItem(key);
                          }
                        }}
                        className="flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">{apt.title}</span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9]">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>
                      <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                        {apt.type} {apt.protocol ? `· ${apt.protocol}` : ''} · {formatDateBR(apt.date)} às {apt.time}
                      </p>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => onNavigateTab('agenda')}
                          className="rounded bg-[#161918] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                        >
                          Abrir Agenda
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                Boletos Pendentes
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab('invoices')}
                className="text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
              >
                Abrir Meus Boletos
              </button>
            </div>
            {openInvoices.length === 0 ? (
              <p className="text-sm text-[#5C6561] dark:text-[#9CA6A1]">Nenhuma fatura em aberto.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {openInvoices.map((inv) => {
                  const key = `cli-inv-${inv.id}`;
                  const isExpanded = expandedItemIds.has(key);
                  if (!isExpanded) {
                    return (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => toggleItem(key)}
                        className="text-left rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-3 hover:border-[#161918] dark:hover:border-[#10B981] transition cursor-pointer flex flex-col justify-between gap-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-num text-[10px] font-semibold text-[#5C6561] dark:text-[#9CA6A1]">
                            Venc. {formatDateBR(inv.dueDate)}
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] line-clamp-1">
                          {inv.description}
                        </p>
                        <p className="font-mono-num text-xs font-extrabold text-[#161918] dark:text-[#F8FAF9]">
                          {formatCurrencyBRL(inv.totalAmount)}
                        </p>
                      </button>
                    );
                  }
                  return (
                    <div
                      key={inv.id}
                      className="col-span-full rounded-lg border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 space-y-2"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleItem(key)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleItem(key);
                          }
                        }}
                        className="flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">{inv.description}</span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9]">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono-num text-[#4B5450] dark:text-[#BCC7C2]">
                          Vencimento: {formatDateBR(inv.dueDate)} ·{' '}
                          <strong className="text-[#161918] dark:text-[#F8FAF9]">
                            {formatCurrencyBRL(inv.totalAmount)}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => onNavigateTab('invoices')}
                          className="rounded bg-[#161918] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                        >
                          Pagar / Ver
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        {/* Modal de Assinatura Digital do Dossiê pelo Cliente */}
        {showSignDossierModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Assinar Dossiê de Encerramento
                  </h3>
                  <p className="mt-0.5 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                    Confira os dados no PDF antes de registrar sua assinatura digital.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSignDossierModal(false)}
                  className="rounded-lg p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#262B29] dark:text-[#D5DDD9]">
                    Assinatura do Administrador:{' '}
                    <strong>{user.dossierAdminSignature?.signerName || 'Fabik Reformas'}</strong>
                  </span>
                  <button
                    type="button"
                    disabled={downloadingDossier}
                    onClick={() => void handleDownloadClientDossier()}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                      hasDownloadedClientDossier
                        ? 'border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] text-[#161918] dark:text-[#F8FAF9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                        : 'bg-[#161918] dark:bg-[#262B29] text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A]'
                    }`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    {downloadingDossier
                      ? 'Baixando...'
                      : hasDownloadedClientDossier
                        ? 'Baixar PDF Novamente'
                        : '1. Baixar PDF Obrigatório'}
                  </button>
                </div>
                {hasDownloadedClientDossier ? (
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    <span>Dossiê PDF baixado e conferido. Assinatura liberada abaixo.</span>
                  </p>
                ) : (
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span>Baixe o Dossiê Completo em PDF primeiro para liberar a assinatura.</span>
                  </p>
                )}
              </div>

              {!hasDownloadedClientDossier ? (
                <div className="space-y-3">
                  <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-3.5 text-xs text-amber-950 dark:text-amber-100 flex items-start gap-2">
                    <Lock className="h-4 w-4 shrink-0 mt-0.5 text-[#047857] dark:text-[#10B981]" />
                    <span>
                      Para sua segurança, é obrigatório baixar o Dossiê Completo em PDF acima antes de registrar sua assinatura digital.
                    </span>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setShowSignDossierModal(false)}
                      className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                    >
                      Fechar
                    </button>
                  </div>
                </div>
              ) : (
                <DigitalSignaturePad
                  defaultSignerName={user.name}
                  declarationText="Declaro que baixei e conferi o Dossiê Completo de encerramento do meu cadastro (dados, vistorias, cofres, boletos, serviços e apontamentos) e registro minha assinatura digital de ciência."
                  submitLabel="Confirmar Minha Assinatura no Dossiê"
                  submitVariant="primary"
                  submitting={signingDossier}
                  onCancel={() => setShowSignDossierModal(false)}
                  onConfirm={async (clientSignature: InspectionSignature) => {
                    setDossierError(null);
                    setSigningDossier(true);
                    try {
                      await apiFetch('/api/client/dossier-sign', {
                        method: 'POST',
                        body: JSON.stringify({ clientSignature }),
                      });
                      setShowSignDossierModal(false);
                      setDossierSuccessMsg(
                        'Sua assinatura digital foi registrada no Dossiê com sucesso.',
                      );
                      if (onRefresh) {
                        await onRefresh();
                      }
                    } catch (err) {
                      setDossierError(
                        err instanceof Error ? err.message : 'Erro ao registrar assinatura no Dossiê.',
                      );
                    } finally {
                      setSigningDossier(false);
                    }
                  }}
                />
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Admin Overview — Todas as áreas e quadradinhos do painel exibem apenas dados do mês atual
  const {
    monthKey: currentMonthKey,
    todayIso,
    monthLabel: currentMonthLabel,
  } = dateInfo;

  const currentMonthInvoices = invoices.filter((inv) => {
    const dueMonth = inv.dueDate ? getLocalMonthKey(inv.dueDate) : '';
    const refMonth = dueMonth || getLocalMonthKey(inv.referenceMonth);
    return refMonth === currentMonthKey;
  });

  const monthReceivableInvoices = currentMonthInvoices.filter((inv) => inv.status !== 'Pago');
  const monthReceivedInvoices = currentMonthInvoices.filter((inv) => inv.status === 'Pago');

  const activeClientIds = new Set(
    users
      .filter((u) => u.role === 'client' && u.status === 'Assinante Ativo')
      .map((u) => u.id),
  );

  const monthOverdueInvoices = currentMonthInvoices.filter((inv) => {
    if (inv.status === 'Pago') return false;
    if (!activeClientIds.has(inv.clientId)) return false;
    return inv.status === 'Vencido' || (Boolean(inv.dueDate) && inv.dueDate < todayIso);
  });

  const overdueClientsCount = new Set(
    monthOverdueInvoices.map((inv) => inv.clientId),
  ).size;

  const sumByScope = (
    list: typeof invoices,
    scope: 'geral' | 'plano' | 'material',
  ): number =>
    Number(
      list
        .reduce((acc, inv) => {
          if (scope === 'plano') return acc + Number(inv.baseMonthly || 0);
          if (scope === 'material') return acc + Number(inv.extraMaterialAmount || 0);
          return acc + Number(inv.totalAmount || 0);
        }, 0)
        .toFixed(2),
    );

  const monthReceivableValue = sumByScope(monthReceivableInvoices, receivableScope);
  const monthReceivedValue = sumByScope(monthReceivedInvoices, receivedScope);
  const monthOverdueValue = sumByScope(monthOverdueInvoices, overdueScope);

  const isAreaManager = isAreaManagerUser(user);
  const showFinanceBlock = hasAdminAreaAccess(user, 'invoices');
  const showClientsBlock =
    hasAdminAreaAccess(user, 'clients') ||
    hasAdminAreaAccess(user, 'inspections') ||
    hasAdminAreaAccess(user, 'proposals');
  const showReviewsBlock = hasAdminAreaAccess(user, 'reviews');
  const showRegistrationsBlock =
    isDirectorUser(user) || hasAdminAreaAccess(user, 'registrations');
  const showWarehouseBlock = hasAdminAreaAccess(user, 'materials');
  const managerShortcutTabs = (
    ['agenda', 'inspections', 'requests', 'employees', 'reports', 'cancelled'] as AdminAreaKey[]
  ).filter((tab) => hasAdminAreaAccess(user, tab));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
            {isAreaManager ? `Painel · ${user.areaName || 'Gestor de Área'}` : 'Painel de Controle'}
          </h2>
          <span className="text-xs font-semibold text-[#5C6561] dark:text-[#9CA6A1]">
            {getAdminRoleDisplayLabel(user)}
          </span>
        </div>
        <p className="text-sm text-[#4B5450] dark:text-[#BCC7C2]">
          {isAreaManager ? (
            <>
              Exibindo exclusivamente os dados e módulos liberados para sua área em{' '}
              <span className="font-semibold capitalize">{currentMonthLabel}</span>.
            </>
          ) : (
            <>
              Visão consolidada de <span className="font-semibold capitalize">{currentMonthLabel}</span> (Financeiro e Clientes exclusivos do mês atual; Avaliações do ano de <span className="font-semibold">{currentMonthKey.slice(0, 4)}</span>; Cadastros e Almoxarifado em tempo real).
            </>
          )}
        </p>

        {isAreaManager && (
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 px-4 py-3 text-xs text-[#262B29] dark:text-[#D5DDD9] space-y-1">
            <p>
              <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">Áreas Liberadas: </span>
              {(user.allowedAreas ?? []).length > 0
                ? (user.allowedAreas ?? []).map(getAreaLabel).join(' · ')
                : 'Painel de Controle'}
            </p>
            <p>
              <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">Funções Habilitadas: </span>
              {getEffectiveAreaActionsForUser(user).length > 0
                ? getEffectiveAreaActionsForUser(user).map(getAreaActionLabel).join(' · ')
                : 'Somente consulta nas áreas liberadas'}
            </p>
            {managerShortcutTabs.length > 0 && (
              <div className="pt-1.5 flex flex-wrap items-center gap-2">
                {managerShortcutTabs.map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => onNavigateTab(tab)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                  >
                    <span>{getAreaLabel(tab)}</span>
                    <ArrowRight className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      {/* Área: Financeiro Rápido */}
      {showFinanceBlock && (
      <ResizableDashboardArea
        areaId="financeiro-rapido"
        title="Financeiro Rápido"
        subtitle={`Dados exclusivos de ${currentMonthLabel} (clientes ativos)`}
        icon={<Wallet className="h-4 w-4" />}
        defaultSquareIds={['adm-month-receivable', 'adm-month-received', 'adm-month-overdue']}
        headerAction={
          <button
            type="button"
            onClick={() => onNavigateTab('invoices')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
          >
            <span>Abrir Financeiro</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        }
      >
        {(orderedSquareIds) => (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {orderedSquareIds.map((squareId) => {
              if (squareId === 'adm-month-receivable') {
                const isRecExpanded = expandedItemIds.has(squareId);
                return (
                  <ResizableAreaSquare
                    key={squareId}
                    squareId={squareId}
                    isExpanded={isRecExpanded}
                    onToggleExpand={() => toggleItem(squareId)}
                    collapsedClassName="border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/25 hover:border-amber-400 hover:bg-amber-50/70 dark:hover:bg-amber-950/45"
                    expandedClassName="rounded-xl border-2 border-amber-400 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/25 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    {!isRecExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                            A Receber Esse Mês
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#5C6561] dark:text-[#9CA6A1] shrink-0" />
                        </div>
                        <p className="font-display text-lg sm:text-xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num truncate">
                          {formatCurrencyBRL(monthReceivableValue)}
                        </p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-[#4B5450] dark:text-[#BCC7C2]">
                          <span className="truncate">
                            {monthReceivableInvoices.length} boleto(s)
                          </span>
                          <Receipt className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981] shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              A Receber Esse Mês
                            </span>
                            <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] capitalize">
                              Boletos do mês atual ({currentMonthLabel}) em aberto ·{' '}
                              {monthReceivableInvoices.length} boleto(s)
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                            Recolher
                            <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        <div className="inline-flex self-start rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-1 gap-1">
                          {(
                            [
                              { id: 'geral', label: 'Geral' },
                              { id: 'plano', label: 'Plano' },
                              { id: 'material', label: 'Material' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReceivableScope(opt.id);
                              }}
                              className={`rounded-md px-3 py-1 text-xs font-bold transition cursor-pointer ${
                                receivableScope === opt.id
                                  ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                                  : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        <div>
                          <p className="font-display text-3xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                            {formatCurrencyBRL(monthReceivableValue)}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            {receivableScope === 'geral'
                              ? 'Valor total dos boletos do mês (Plano + Material)'
                              : receivableScope === 'plano'
                                ? 'Apenas o valor das mensalidades de plano nos boletos do mês'
                                : 'Apenas o valor de materiais cobrados nos boletos do mês'}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-amber-200/70 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                          <span className="font-mono-num">
                            Plano: {formatCurrencyBRL(sumByScope(monthReceivableInvoices, 'plano'))} · Mat.:{' '}
                            {formatCurrencyBRL(sumByScope(monthReceivableInvoices, 'material'))}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('invoices');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Ver Boletos</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        </div>
                      </>
                    )}
                  </ResizableAreaSquare>
                );
              }

              if (squareId === 'adm-month-received') {
                const isPaidExpanded = expandedItemIds.has(squareId);
                return (
                  <ResizableAreaSquare
                    key={squareId}
                    squareId={squareId}
                    isExpanded={isPaidExpanded}
                    onToggleExpand={() => toggleItem(squareId)}
                    collapsedClassName="border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 hover:border-emerald-400 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/45"
                    expandedClassName="rounded-xl border-2 border-emerald-400 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    {!isPaidExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                            Recebido Esse Mês
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#5C6561] dark:text-[#9CA6A1] shrink-0" />
                        </div>
                        <p className="font-display text-lg sm:text-xl font-extrabold text-emerald-800 dark:text-emerald-300 font-mono-num truncate">
                          {formatCurrencyBRL(monthReceivedValue)}
                        </p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-[#4B5450] dark:text-[#BCC7C2]">
                          <span className="truncate">
                            {monthReceivedInvoices.length} boleto(s)
                          </span>
                          <Wallet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Recebido Esse Mês
                            </span>
                            <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] capitalize">
                              Boletos do mês atual ({currentMonthLabel}) pagos ·{' '}
                              {monthReceivedInvoices.length} boleto(s)
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                            Recolher
                            <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        <div className="inline-flex self-start rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-1 gap-1">
                          {(
                            [
                              { id: 'geral', label: 'Geral' },
                              { id: 'plano', label: 'Plano' },
                              { id: 'material', label: 'Material' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReceivedScope(opt.id);
                              }}
                              className={`rounded-md px-3 py-1 text-xs font-bold transition cursor-pointer ${
                                receivedScope === opt.id
                                  ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                                  : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        <div>
                          <p className="font-display text-3xl font-extrabold text-emerald-800 dark:text-emerald-300 font-mono-num">
                            {formatCurrencyBRL(monthReceivedValue)}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            {receivedScope === 'geral'
                              ? 'Valor total já pago nos boletos do mês (Plano + Material)'
                              : receivedScope === 'plano'
                                ? 'Apenas o valor das mensalidades de plano já pagas no mês'
                                : 'Apenas o valor de materiais já pagos nos boletos do mês'}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-200/70 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                          <span className="font-mono-num">
                            Plano: {formatCurrencyBRL(sumByScope(monthReceivedInvoices, 'plano'))} · Mat.:{' '}
                            {formatCurrencyBRL(sumByScope(monthReceivedInvoices, 'material'))}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('invoices');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Ver Financeiro</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        </div>
                      </>
                    )}
                  </ResizableAreaSquare>
                );
              }

              const isOverdueExpanded = expandedItemIds.has(squareId);
              return (
                <ResizableAreaSquare
                  key={squareId}
                  squareId={squareId}
                  isExpanded={isOverdueExpanded}
                  onToggleExpand={() => toggleItem(squareId)}
                  collapsedClassName="border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/40 hover:border-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-950/45"
                  expandedClassName="rounded-xl border-2 border-rose-400 dark:border-rose-800/60 bg-rose-50/40 dark:bg-rose-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                >
                  {!isOverdueExpanded ? (
                    <>
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                          Faturas Atrasadas
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 text-[#5C6561] dark:text-[#9CA6A1] shrink-0" />
                      </div>
                      <p className="font-display text-lg sm:text-xl font-extrabold text-rose-700 dark:text-rose-400 font-mono-num truncate">
                        {formatCurrencyBRL(monthOverdueValue)}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-[#4B5450] dark:text-[#BCC7C2]">
                        <span className="truncate">
                          {monthOverdueInvoices.length} boleto(s)
                        </span>
                        <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                            Faturas Atrasadas
                          </span>
                          <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] capitalize">
                            Boletos de {currentMonthLabel} vencidos e em aberto (apenas clientes Ativos) ·{' '}
                            {monthOverdueInvoices.length} boleto(s) · {overdueClientsCount} cliente(s)
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      <div className="inline-flex self-start rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-1 gap-1">
                        {(
                          [
                            { id: 'geral', label: 'Geral' },
                            { id: 'plano', label: 'Plano' },
                            { id: 'material', label: 'Material' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOverdueScope(opt.id);
                            }}
                            className={`rounded-md px-3 py-1 text-xs font-bold transition cursor-pointer ${
                              overdueScope === opt.id
                                ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                                : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      <div>
                        <p className="font-display text-3xl font-extrabold text-rose-700 dark:text-rose-400 font-mono-num">
                          {formatCurrencyBRL(monthOverdueValue)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                          {overdueScope === 'geral'
                            ? 'Valor total das faturas atrasadas do mês atual (Plano + Material)'
                            : overdueScope === 'plano'
                              ? 'Apenas o valor das mensalidades de plano em faturas atrasadas do mês atual'
                              : 'Apenas o valor de materiais em faturas atrasadas do mês atual'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-rose-200/70 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                        <span className="font-mono-num">
                          Plano: {formatCurrencyBRL(sumByScope(monthOverdueInvoices, 'plano'))} · Mat.:{' '}
                          {formatCurrencyBRL(sumByScope(monthOverdueInvoices, 'material'))}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigateTab('invoices');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <span>Ver Boletos</span>
                          <ArrowRight className="h-3 w-3 text-[#10B981]" />
                        </button>
                      </div>
                    </>
                  )}
                </ResizableAreaSquare>
              );
            })}
          </div>
        )}
      </ResizableDashboardArea>
      )}

      {/* Área: Organização de Clientes */}
      {showClientsBlock && (
        <ClientOrganizationArea
          data={data}
          currentMonthKey={currentMonthKey}
          currentMonthLabel={currentMonthLabel}
          expandedItemIds={expandedItemIds}
          onToggleExpand={toggleItem}
          onNavigateTab={onNavigateTab}
        />
      )}

      {/* Área: Avaliações (dados do ano atual) */}
      {showReviewsBlock && (
        <ReviewsDashboardArea
          data={data}
          currentMonthKey={currentMonthKey}
          expandedItemIds={expandedItemIds}
          onToggleExpand={toggleItem}
          onNavigateTab={onNavigateTab}
          onRefresh={onRefresh}
        />
      )}

      {/* Área: Cadastros */}
      {showRegistrationsBlock && (
        <RegistrationsDashboardArea
          data={data}
          expandedItemIds={expandedItemIds}
          onToggleExpand={toggleItem}
          onNavigateTab={onNavigateTab}
        />
      )}

      {/* Área: Almoxarifado */}
      {showWarehouseBlock && (
        <WarehouseDashboardArea
          data={data}
          expandedItemIds={expandedItemIds}
          onToggleExpand={toggleItem}
          onNavigateTab={onNavigateTab}
        />
      )}
      </div>
    </div>
  );
};
