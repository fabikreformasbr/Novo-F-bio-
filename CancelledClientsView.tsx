import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Download,
  FileSignature,
  MessageCircle,
  MessageSquare,
  PhoneCall,
  RotateCcw,
  Search,
  UserX,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  PLAN_META,
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  toWhatsappBusinessHref,
} from '../constants';
import { downloadCancellationTermPdf } from '../utils/clientDataExport';
import { sanitizeAddressDisplay } from '../utils/documentValidator';
import { CancellationDossierModal } from './CancellationDossierModal';
import { RequestMediaLightbox, RequestMediaThumb } from './MediaViewer';
import type {
  Appointment,
  CancellationAuditLog,
  ClientCancellationPhase,
  InspectionSignature,
  ServiceRequestMedia,
  UnregisteredLead,
  UserPublic,
} from '../types';

interface CancelledClientsViewProps {
  adminName: string;
  users: UserPublic[];
  unregisteredLeads: UnregisteredLead[];
  cancellationLogs: CancellationAuditLog[];
  appointments: Appointment[];
  onRefresh: () => Promise<void>;
}

function formatTeamWithPhones(names?: string[], phones?: string[]): string {
  if (!names || names.length === 0) return '';
  return names
    .map((name, idx) => {
      const phone = phones?.[idx]?.trim();
      return phone ? `${name} (${phone})` : name;
    })
    .join(', ');
}

type PhaseFilter = 'all' | ClientCancellationPhase;

const PHASE_LABELS: Record<ClientCancellationPhase, string> = {
  sem_cadastro: 'Fase Sem Cadastro',
  interessados: 'Fase Interessados Cadastrados',
  vistoria: 'Fase Vistoria',
  plano: 'Fase Plano',
  assinante: 'Fase Cliente Ativo',
};

const PHASE_BADGE_CLASSES: Record<ClientCancellationPhase, string> = {
  sem_cadastro: 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#222725] dark:text-[#EEF2F0] border-[#D4DDD8] dark:border-[#353D3A]',
  interessados: 'bg-sky-100 dark:bg-sky-950/55 text-sky-900 dark:text-sky-200 border-sky-200 dark:border-sky-800/60',
  vistoria: 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/60',
  plano: 'bg-purple-100 dark:bg-purple-950/55 text-purple-900 dark:text-purple-200 border-purple-200 dark:border-purple-800/60',
  assinante: 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60',
};

function getLeadDisplayPhone(lead: UnregisteredLead): string {
  return lead.whatsapp || lead.cellphone || lead.phone || '';
}

function toTelHref(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return `tel:${digits || phone}`;
}

function renderSignatureBox(
  title: string,
  sig: InspectionSignature | null | undefined,
  extraLine?: string,
) {
  if (!sig) return null;
  return (
    <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1.5">
      <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">{title}</p>
      {sig.mode === 'draw' ? (
        <img
          src={sig.data}
          alt={title}
          className="h-14 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-1 object-contain"
        />
      ) : (
        <p className="font-display text-base italic text-[#161918] dark:text-[#F8FAF9]">{sig.data}</p>
      )}
      <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
        {sig.signerName} ·{' '}
        <span className="font-mono-num">{formatDateTimeBR(sig.signedAt)}</span>
      </p>
      {extraLine && <p className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">{extraLine}</p>}
    </div>
  );
}

function resolveLogPhase(log: CancellationAuditLog): ClientCancellationPhase {
  if (log.cancellationPhase) return log.cancellationPhase;
  if (
    log.clientStatusAtCancellation === 'Assinante Ativo' ||
    log.clientStatusAtCancellation === 'Cancelamento Solicitado' ||
    (log.contracts ?? []).some(
      (c) =>
        c.status === 'Assinado - Ativo' ||
        c.status === 'Assinado - Pausado' ||
        c.status === 'Assinado - Cancelado',
    )
  ) {
    return 'assinante';
  }
  if (
    (log.inspectionsSummary ?? []).some((i) => Boolean(i.proposalSentAt)) ||
    (log.documentsApprovalStatus && log.documentsApprovalStatus !== 'not_submitted')
  ) {
    return 'plano';
  }
  if (
    log.clientStatusAtCancellation === 'Em Vistoria' ||
    (log.inspectionsSummary ?? []).length > 0 ||
    (log.cancelledInspections ?? []).length > 0
  ) {
    return 'vistoria';
  }
  return 'interessados';
}

type UnifiedCancelledEntry =
  | {
      entryKey: string;
      kind: 'log';
      phase: ClientCancellationPhase;
      sortDate: string;
      log: CancellationAuditLog;
    }
  | {
      entryKey: string;
      kind: 'lead';
      phase: 'sem_cadastro';
      sortDate: string;
      lead: UnregisteredLead;
    }
  | {
      entryKey: string;
      kind: 'vistoria_apt';
      phase: 'vistoria';
      sortDate: string;
      apt: Appointment;
      linkedClient: UserPublic | null;
    };

export const CancelledClientsView: React.FC<CancelledClientsViewProps> = ({
  adminName,
  users,
  unregisteredLeads,
  cancellationLogs,
  appointments,
  onRefresh,
}) => {
  const [phaseFilter, setPhaseFilter] = useState<PhaseFilter>('all');
  const [search, setSearch] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());
  const [lightboxMedia, setLightboxMedia] = useState<ServiceRequestMedia | null>(null);
  const [dossierTarget, setDossierTarget] = useState<UserPublic | null>(null);
  const [restoringLeadId, setRestoringLeadId] = useState<string | null>(null);
  const [downloadingLogId, setDownloadingLogId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Clientes com encerramento/cancelamento em andamento (Solicitado ou Dossiê iniciado)
  const inProgressClients = useMemo(
    () =>
      users.filter(
        (u) =>
          u.role === 'client' &&
          (u.status === 'Cancelamento Solicitado' || Boolean(u.dossierAdminSignature)),
      ),
    [users],
  );

  // Todos os itens cancelados unificados por fase
  const allEntries = useMemo<UnifiedCancelledEntry[]>(() => {
    const entries: UnifiedCancelledEntry[] = [];
    const archivedAptIds = new Set<string>();

    const clientLogs = cancellationLogs.filter((l) => l.targetRole === 'client');
    for (const log of clientLogs) {
      for (const ci of log.cancelledInspections ?? []) {
        archivedAptIds.add(ci.id);
      }
      entries.push({
        entryKey: `log-${log.id}`,
        kind: 'log',
        phase: resolveLogPhase(log),
        sortDate: log.cancelledAt,
        log,
      });
    }

    for (const lead of unregisteredLeads) {
      if (lead.status !== 'Cancelado') continue;
      entries.push({
        entryKey: `lead-${lead.id}`,
        kind: 'lead',
        phase: 'sem_cadastro',
        sortDate: lead.cancelledAt || lead.updatedAt || lead.createdAt,
        lead,
      });
    }

    for (const apt of appointments) {
      if (
        apt.status === 'Cancelado' &&
        (apt.type === 'Vistoria Inicial' || apt.type === 'Vistoria de Serviço') &&
        !archivedAptIds.has(apt.id)
      ) {
        const linkedClient = users.find((u) => u.id === apt.clientId) ?? null;
        entries.push({
          entryKey: `apt-${apt.id}`,
          kind: 'vistoria_apt',
          phase: 'vistoria',
          sortDate: apt.cancelledAt || `${apt.date}T${apt.time}`,
          apt,
          linkedClient,
        });
      }
    }

    return entries.sort((a, b) => b.sortDate.localeCompare(a.sortDate));
  }, [cancellationLogs, unregisteredLeads, appointments, users]);

  const countsByPhase = useMemo(() => {
    const counts: Record<PhaseFilter, number> = {
      all: allEntries.length,
      sem_cadastro: 0,
      interessados: 0,
      vistoria: 0,
      plano: 0,
      assinante: 0,
    };
    for (const entry of allEntries) {
      counts[entry.phase] += 1;
    }
    return counts;
  }, [allEntries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEntries.filter((entry) => {
      if (phaseFilter !== 'all' && entry.phase !== phaseFilter) return false;
      if (!q) return true;
      if (entry.kind === 'log') {
        const l = entry.log;
        return (
          l.targetName.toLowerCase().includes(q) ||
          (l.targetCompanyFantasyName ?? '').toLowerCase().includes(q) ||
          (l.targetCompanyName ?? '').toLowerCase().includes(q) ||
          (l.targetDocument ?? '').toLowerCase().includes(q) ||
          (l.targetCpf ?? '').toLowerCase().includes(q) ||
          (l.targetCnpj ?? '').toLowerCase().includes(q) ||
          l.targetEmail.toLowerCase().includes(q) ||
          (l.targetWhatsapp ?? '').toLowerCase().includes(q) ||
          (l.targetAddress ?? '').toLowerCase().includes(q) ||
          l.reason.toLowerCase().includes(q) ||
          (l.closureStatus ?? '').toLowerCase().includes(q) ||
          l.cancelledByAdminName.toLowerCase().includes(q)
        );
      }
      if (entry.kind === 'lead') {
        const lead = entry.lead;
        return (
          (lead.name ?? '').toLowerCase().includes(q) ||
          (lead.companyFantasyName ?? '').toLowerCase().includes(q) ||
          getLeadDisplayPhone(lead).toLowerCase().includes(q) ||
          (lead.email ?? '').toLowerCase().includes(q) ||
          (lead.address ?? '').toLowerCase().includes(q) ||
          (lead.cancellationReason ?? '').toLowerCase().includes(q)
        );
      }
      const apt = entry.apt;
      return (
        apt.clientName.toLowerCase().includes(q) ||
        (apt.protocol ?? '').toLowerCase().includes(q) ||
        apt.title.toLowerCase().includes(q) ||
        apt.address.toLowerCase().includes(q) ||
        (apt.cancellationReason ?? '').toLowerCase().includes(q) ||
        (apt.cancelledByName ?? '').toLowerCase().includes(q)
      );
    });
  }, [allEntries, phaseFilter, search]);

  const handleRestoreLead = async (lead: UnregisteredLead) => {
    setError(null);
    setFeedback(null);
    setRestoringLeadId(lead.id);
    try {
      await apiFetch(`/api/admin/unregistered-leads/${lead.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'Recém Chegados' }),
      });
      await onRefresh();
      setFeedback(
        `${lead.name || getLeadDisplayPhone(lead)} foi restaurado(a) para "Interessados sem Cadastro" (Recém Chegados).`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao restaurar contato cancelado.',
      );
    } finally {
      setRestoringLeadId(null);
    }
  };

  const handleDownloadTermFromLog = async (log: CancellationAuditLog) => {
    setError(null);
    setDownloadingLogId(log.id);
    try {
      const syntheticUser: UserPublic = {
        id: log.targetUserId,
        name: log.targetName,
        email: log.targetEmail,
        whatsapp: log.targetWhatsapp || '—',
        address: log.targetAddress || '—',
        role: log.targetRole,
        status: log.clientStatusAtCancellation || 'Interessado',
        closureStatus: log.closureStatus,
        communicationEvidences: log.communicationEvidences,
        documentType: log.targetCnpj ? 'CNPJ' : log.targetCpf ? 'CPF' : null,
        documentNumber: log.targetDocument ?? log.targetCpf ?? log.targetCnpj ?? null,
        personType: log.targetPersonType,
        cpf: log.targetCpf,
        cnpj: log.targetCnpj,
        companyName: log.targetCompanyName,
        companyFantasyName: log.targetCompanyFantasyName,
        companyAddress: log.targetCompanyAddress,
        planTier: log.planTier ?? null,
        planModality: log.planModality ?? null,
        fidelityMonths: log.fidelityMonths ?? null,
        monthlyPrice: log.monthlyPrice ?? 0,
        monthlyCashback: log.monthlyCashback ?? 0,
        cashbackBalance: log.cashbackBalance ?? 0,
        clientVaultBalance: log.clientVaultBalance ?? 0,
        bonusVaultBalance: log.bonusVaultBalance ?? 0,
        contracts: log.contracts,
        servicesLimitMonth: 0,
        servicesUsedMonth: 0,
        emergenciesLimitMonth: 0,
        emergenciesUsedMonth: 0,
        lastFullBackupAt: log.lastFullBackupAt,
        dossierAdminSignature: log.adminSignature,
        dossierAdminSignedAt: log.dossierAdminSignedAt,
        dossierSentToClientAt: log.dossierSentToClientAt,
        dossierClientSignature: log.clientSignature ?? null,
        dossierClientSignedAt: log.dossierClientSignedAt,
        createdAt: log.targetCreatedAt || log.cancelledAt,
      };
      await downloadCancellationTermPdf({
        user: syntheticUser,
        closureStatus: log.closureStatus,
        reason: log.reason,
        acceptedConditions: log.acceptedConditions,
        adminSignature: log.adminSignature,
        clientSignature: log.clientSignature ?? null,
        adminName: log.cancelledByAdminName || adminName,
        cancelledAtIso: log.cancelledAt,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao gerar Termo de Cancelamento em PDF.',
      );
    } finally {
      setDownloadingLogId(null);
    }
  };

  const phaseButtons: Array<{ id: PhaseFilter; label: string }> = [
    { id: 'all', label: 'Todos' },
    { id: 'sem_cadastro', label: 'Fase Sem Cadastro' },
    { id: 'interessados', label: 'Fase Interessados Cadastrados' },
    { id: 'vistoria', label: 'Fase Vistoria' },
    { id: 'plano', label: 'Fase Plano' },
    { id: 'assinante', label: 'Fase Cliente Ativo' },
  ];

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
            <UserX className="h-6 w-6 text-rose-700 dark:text-rose-400" />
            <span>Clientes Cancelados por Fase</span>
          </h2>
          <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
            Arquivo completo de todos os cancelamentos em todas as fases do cliente (Sem Cadastro, Interessados Cadastrados, Vistoria, Plano e Cliente Ativo), com todos os dados preenchidos, justificativas, fotos, evidências e assinaturas registrados.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200">
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback}
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Fila de Cancelamentos Solicitados / Dossiês em Andamento */}
      {inProgressClients.length > 0 && (
        <div className="rounded-xl border-2 border-amber-300 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-700 dark:text-amber-400 shrink-0" />
              <div>
                <h3 className="font-display text-sm sm:text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Cancelamentos em Andamento ({inProgressClients.length})
                </h3>
                <p className="text-xs text-amber-900 dark:text-amber-200">
                  Clientes que solicitaram cancelamento no portal ou estão com Dossiê em assinatura aguardando conclusão final.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {inProgressClients.map((client) => {
              const clientSigned = Boolean(client.dossierClientSignature);
              const adminSigned = Boolean(client.dossierAdminSignature);
              return (
                <div
                  key={client.id}
                  className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-red-100 dark:bg-red-950/55 px-1.5 py-0.5 text-[10px] font-bold text-red-800 dark:text-red-300">
                        {client.status}
                      </span>
                      {adminSigned && !clientSigned && (
                        <span className="rounded bg-amber-100 dark:bg-amber-950/55 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200">
                          Aguardando Assinatura do Cliente / Decurso
                        </span>
                      )}
                      {clientSigned && (
                        <span className="rounded bg-emerald-100 dark:bg-emerald-950/55 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900 dark:text-emerald-200">
                          Dossiê Assinado pelo Cliente
                        </span>
                      )}
                    </div>
                    <p className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                      {client.name}
                    </p>
                    <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] font-mono-num truncate">
                      {client.cpf || client.cnpj || client.documentNumber || 'Sem CPF/CNPJ'} · {client.whatsapp}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDossierTarget(client)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileSignature className="h-3.5 w-3.5 text-[#10B981]" />
                    <span>Abrir Dossiê / Concluir</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Botões de Filtro por Fase + Todos */}
      <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {phaseButtons.map((btn) => {
            const active = phaseFilter === btn.id;
            const count = countsByPhase[btn.id];
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setPhaseFilter(btn.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                    : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                }`}
              >
                <span>{btn.label}</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-mono-num ${
                    active
                      ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                      : count > 0
                        ? 'bg-rose-100 dark:bg-rose-950/55 text-rose-800 dark:text-rose-200'
                        : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#4B5450] dark:text-[#BCC7C2]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, CPF/CNPJ, telefone, e-mail, endereço, protocolo ou motivo do cancelamento..."
            className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] py-2 pl-10 pr-3.5 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
          />
        </div>
      </div>

      {/* Lista de Cancelados */}
      {filteredEntries.length === 0 ? (
        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-10 text-center space-y-2">
          <Ban className="mx-auto h-10 w-10 text-[#BCC7C2] dark:text-[#5C6561]" />
          <p className="text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
            Nenhum registro de cancelamento encontrado para{' '}
            {phaseFilter === 'all' ? 'os filtros selecionados' : PHASE_LABELS[phaseFilter]}.
          </p>
          <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
            Todos os cancelamentos realizados em Sem Cadastro, Interessados Cadastrados, Vistorias, Planos ou Cliente Ativo aparecerão aqui com os dados completos preenchidos.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredEntries.map((entry) => {
            const isExpanded = expandedKeys.has(entry.entryKey);
            const phaseLabel = PHASE_LABELS[entry.phase];
            const phaseBadgeClass = PHASE_BADGE_CLASSES[entry.phase];

            /* ================= TIPO 1: CANCELAMENTO DEFINITIVO COM DOSSIÊ (CADASTRADO) ================= */
            if (entry.kind === 'log') {
              const log = entry.log;
              if (!isExpanded) {
                return (
                  <button
                    key={entry.entryKey}
                    type="button"
                    onClick={() => toggleExpand(entry.entryKey)}
                    className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-rose-400 hover:bg-rose-50/20 dark:hover:bg-rose-950/45 transition cursor-pointer flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${phaseBadgeClass}`}
                        >
                          {phaseLabel}
                        </span>
                        <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      </div>
                      <h3 className="mt-1.5 font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                        {log.targetName}
                      </h3>
                      {log.targetCompanyFantasyName && (
                        <p className="text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] truncate">
                          {log.targetCompanyFantasyName}
                        </p>
                      )}
                      <p className="text-[11px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1] truncate">
                        {log.targetCpf || log.targetCnpj || log.targetDocument || log.targetEmail}
                      </p>
                      <p className="mt-1 text-[11px] text-rose-800 dark:text-rose-300 line-clamp-2">
                        Motivo: {log.reason}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] text-[#5C6561] dark:text-[#9CA6A1] pt-1 border-t border-[#EEF2F0] dark:border-[#262B29]">
                      <span className="font-semibold text-rose-700 dark:text-rose-400 truncate">
                        {log.closureStatus || 'Encerrado'}
                      </span>
                      <span className="font-mono-num shrink-0">
                        {formatDateBR(log.cancelledAt)}
                      </span>
                    </div>
                  </button>
                );
              }

              return (
                <div
                  key={entry.entryKey}
                  className="col-span-full rounded-xl border-2 border-rose-700 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 sm:p-6 space-y-5 shadow-sm"
                >
                  {/* Cabeçalho */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleExpand(entry.entryKey)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleExpand(entry.entryKey);
                      }
                    }}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E7E4] dark:border-[#262B29] pb-4 cursor-pointer hover:opacity-85 transition"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-bold ${phaseBadgeClass}`}
                        >
                          {phaseLabel}
                        </span>
                        <span className="rounded border border-rose-200 dark:border-rose-900/60 bg-rose-100 dark:bg-rose-950/55 px-2 py-0.5 text-[11px] font-bold text-rose-800 dark:text-rose-300">
                          {log.closureStatus || 'Cadastro Cancelado'}
                        </span>
                        {log.clientStatusAtCancellation && (
                          <span className="rounded bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-0.5 text-[10px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                            Status na saída: {log.clientStatusAtCancellation}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1.5 font-display text-xl font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {log.targetName}
                      </h3>
                      {log.targetCompanyFantasyName && (
                        <p className="text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                          {log.targetCompanyFantasyName}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 self-start">
                      <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-3 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                        <ChevronUp className="h-3.5 w-3.5" />
                        Recolher
                      </span>
                    </div>
                  </div>

                  {/* 1. Motivo, Encerramento & Metadados do Cancelamento */}
                  <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/40 p-4 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <p className="font-semibold text-rose-800 dark:text-rose-300">Data e Hora do Cancelamento</p>
                        <p className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {formatDateTimeBR(log.cancelledAt)}
                        </p>
                      </div>
                      <div>
                        <p className="font-semibold text-rose-800 dark:text-rose-300">Responsável pelo Encerramento</p>
                        <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">{log.cancelledByAdminName}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-rose-800 dark:text-rose-300">Status do Encerramento</p>
                        <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {log.closureStatus || 'Encerrado com Assinatura'}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1">
                      <p className="text-xs font-bold text-rose-900 dark:text-rose-200">
                        Motivo / Justificativa Registrada no Cancelamento
                      </p>
                      <p className="text-sm text-[#222725] dark:text-[#EEF2F0] whitespace-pre-wrap">{log.reason}</p>
                    </div>

                    {log.lastFullBackupAt && (
                      <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] font-mono-num">
                        Último Dossiê Completo (PDF) gerado/baixado em:{' '}
                        <strong>{formatDateTimeBR(log.lastFullBackupAt)}</strong>
                      </p>
                    )}

                    {log.acceptedConditions.length > 0 && (
                      <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1.5">
                        <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                          Declarações e Condições Obrigatórias Confirmadas ({log.acceptedConditions.length})
                        </p>
                        <ul className="space-y-1 text-[11px] text-[#262B29] dark:text-[#D5DDD9] list-disc pl-4">
                          {log.acceptedConditions.map((cond, idx) => (
                            <li key={idx}>{cond}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* 2. Dados Cadastrais do Cliente */}
                  <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/70 dark:bg-[#262B29]/70 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                      Dados Cadastrais Registrados
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs text-[#262B29] dark:text-[#D5DDD9]">
                      <div>
                        <span className="text-[#5C6561] dark:text-[#9CA6A1] block">Tipo / Documento</span>
                        <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {log.targetPersonType === 'PJ' ? 'PJ (CNPJ)' : 'PF (CPF)'} ·{' '}
                          {log.targetCpf || log.targetCnpj || log.targetDocument || '—'}
                        </span>
                      </div>
                      {log.targetCpf && log.targetCnpj && (
                        <div>
                          <span className="text-[#5C6561] dark:text-[#9CA6A1] block">CNPJ / CPF Adicional</span>
                          <span className="font-mono-num font-semibold">
                            CPF: {log.targetCpf} · CNPJ: {log.targetCnpj}
                          </span>
                        </div>
                      )}
                      <div>
                        <span className="text-[#5C6561] dark:text-[#9CA6A1] block">WhatsApp / Telefone</span>
                        <span className="font-mono-num font-semibold">
                          {log.targetWhatsapp || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#5C6561] dark:text-[#9CA6A1] block">E-mail</span>
                        <span className="font-semibold break-all">{log.targetEmail}</span>
                      </div>
                      {log.targetCompanyName && (
                        <div>
                          <span className="text-[#5C6561] dark:text-[#9CA6A1] block">Razão Social</span>
                          <span className="font-semibold">{log.targetCompanyName}</span>
                        </div>
                      )}
                      {log.targetCompanyFantasyName && (
                        <div>
                          <span className="text-[#5C6561] dark:text-[#9CA6A1] block">Nome Fantasia</span>
                          <span className="font-semibold">{log.targetCompanyFantasyName}</span>
                        </div>
                      )}
                      <div className="sm:col-span-2">
                        <span className="text-[#5C6561] dark:text-[#9CA6A1] block">Endereço do Imóvel</span>
                        <span className="font-medium">
                          {log.targetAddress || '—'}
                        </span>
                      </div>
                      {log.targetCreatedAt && (
                        <div>
                          <span className="text-[#5C6561] dark:text-[#9CA6A1] block">Data do Cadastro Inicial</span>
                          <span className="font-mono-num font-semibold">
                            {formatDateTimeBR(log.targetCreatedAt)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 3. Assinaturas Digitais */}
                  <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/70 dark:bg-[#262B29]/70 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                      <FileSignature className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                      <span>Assinaturas Digitais do Dossiê e Encerramento</span>
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {renderSignatureBox(
                        'Assinatura do Administrador',
                        log.adminSignature,
                        log.dossierSentToClientAt
                          ? `Dossiê enviado ao cliente em ${formatDateTimeBR(log.dossierSentToClientAt)}`
                          : undefined,
                      )}
                      {log.clientSignature ? (
                        renderSignatureBox(
                          'Assinatura do Cliente no Dossiê',
                          log.clientSignature,
                          log.dossierClientSignedAt
                            ? `Confirmada em ${formatDateTimeBR(log.dossierClientSignedAt)}`
                            : undefined,
                        )
                      ) : (
                        <div className="rounded-lg border border-dashed border-amber-300 dark:border-amber-700/60 bg-amber-50/60 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200 flex flex-col justify-center">
                          <p className="font-bold">Sem Assinatura Digital do Cliente</p>
                          <p className="text-[11px] mt-0.5">
                            Encerramento concluído como: <strong>{log.closureStatus}</strong>
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 4. Dados de Vistorias, Plano, Contratos e Financeiro */}
                  {((log.inspectionsSummary && log.inspectionsSummary.length > 0) ||
                    (log.cancelledInspections && log.cancelledInspections.length > 0) ||
                    log.planTier ||
                    (log.contracts && log.contracts.length > 0) ||
                    log.financialSummary) && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {/* Vistorias */}
                      {((log.inspectionsSummary && log.inspectionsSummary.length > 0) ||
                        (log.cancelledInspections && log.cancelledInspections.length > 0)) && (
                        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-2.5">
                          <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                            <ClipboardCheck className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                            <span>Vistorias Registradas ({log.inspectionsSummary?.length ?? 0})</span>
                          </p>
                          {(log.inspectionsSummary ?? []).map((insp) => (
                            <div
                              key={insp.id}
                              className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                            >
                              <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                                {insp.protocol} · {insp.category}
                              </span>
                              <span className="rounded bg-[#FFFFFF] dark:bg-[#1D2220] border border-[#E2E7E4] dark:border-[#262B29] px-2 py-0.5 text-[11px] font-semibold">
                                {insp.status}
                              </span>
                            </div>
                          ))}

                          {(log.cancelledInspections ?? []).map((ci) => (
                            <div
                              key={ci.id}
                              className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/40 p-3 space-y-2 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono-num font-bold text-rose-900 dark:text-rose-200">
                                  {ci.protocol || '#VST'} · {ci.type} Cancelada
                                </span>
                                <span className="font-mono-num text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                  {formatDateBR(ci.date)} {ci.time}
                                </span>
                              </div>
                              {ci.cancellationReason && (
                                <p className="text-[#262B29] dark:text-[#D5DDD9]">
                                  <strong>Motivo:</strong> {ci.cancellationReason}
                                </p>
                              )}
                              {ci.cancellationPhoto && (
                                <div className="flex items-center gap-2">
                                  <RequestMediaThumb
                                    media={ci.cancellationPhoto}
                                    sizeClass="h-14 w-14"
                                    onClick={() => setLightboxMedia(ci.cancellationPhoto!)}
                                  />
                                  <span className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                    Foto registrada na vistoria cancelada (clique p/ ampliar)
                                  </span>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Plano, Cofres e Financeiro */}
                      {(log.planTier ||
                        (log.contracts && log.contracts.length > 0) ||
                        log.financialSummary) && (
                        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-2.5 text-xs">
                          <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                            <Wallet className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                            <span>Plano, Cofres e Resumo Financeiro</span>
                          </p>
                          {log.planTier ? (
                            <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-1">
                              <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                {PLAN_META[log.planTier].label} ({log.planModality || 'Standard'})
                                {log.fidelityMonths ? ` · ${log.fidelityMonths} meses` : ''}
                              </p>
                              <p className="font-mono-num text-[#262B29] dark:text-[#D5DDD9]">
                                Mensalidade: <strong>{formatCurrencyBRL(log.monthlyPrice ?? 0)}</strong> · Cofre Cliente:{' '}
                                <strong>{formatCurrencyBRL(log.clientVaultBalance ?? 0)}</strong> · Bônus:{' '}
                                <strong>{formatCurrencyBRL(log.bonusVaultBalance ?? 0)}</strong>
                              </p>
                            </div>
                          ) : (
                            <p className="text-[#5C6561] dark:text-[#9CA6A1]">
                              Nenhum plano ativo contratado antes do cancelamento.
                              {log.documentsApprovalStatus
                                ? ` · Docs: ${log.documentsApprovalStatus}`
                                : ''}
                            </p>
                          )}

                          {log.financialSummary && (
                            <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 grid grid-cols-2 gap-2 font-mono-num">
                              <div>
                                <span className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] block">Boletos Pagos</span>
                                <strong className="text-emerald-800 dark:text-emerald-300">
                                  {log.financialSummary.paidInvoicesCount} ({formatCurrencyBRL(log.financialSummary.totalPaidAmount)})
                                </strong>
                              </div>
                              <div>
                                <span className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] block">Boletos em Aberto</span>
                                <strong className="text-rose-800 dark:text-rose-300">
                                  {log.financialSummary.openInvoicesCount} ({formatCurrencyBRL(log.financialSummary.totalOpenAmount)})
                                </strong>
                              </div>
                              <div className="col-span-2">
                                <span className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] block">Despesas de Materiais</span>
                                <strong className="text-[#161918] dark:text-[#F8FAF9]">
                                  {log.financialSummary.materialExpensesCount} lançamento(s) ·{' '}
                                  {formatCurrencyBRL(log.financialSummary.materialExpensesTotal)}
                                </strong>
                              </div>
                            </div>
                          )}

                          {(log.contracts ?? []).length > 0 && (
                            <div className="space-y-1">
                              <p className="font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                                Contratos ({log.contracts?.length})
                              </p>
                              {(log.contracts ?? []).map((c) => (
                                <div
                                  key={c.contractId}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#E2E7E4] dark:border-[#262B29] px-2.5 py-1.5 text-[11px]"
                                >
                                  <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    {c.contractId} · {c.planLabel}
                                  </span>
                                  <span className="rounded bg-[#EEF2F0] dark:bg-[#262B29] px-1.5 py-0.5 font-semibold">
                                    {c.status}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 5. Auditoria de Comunicação (Seção 10) */}
                  {(log.communicationEvidences ?? []).length > 0 && (
                    <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/70 dark:bg-[#262B29]/70 p-4 space-y-2.5">
                      <p className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                        <MessageSquare className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                        <span>
                          Auditoria de Comunicação / Evidências Registradas ({log.communicationEvidences?.length})
                        </span>
                      </p>
                      <div className="space-y-2">
                        {(log.communicationEvidences ?? []).map((ev) => (
                          <div
                            key={ev.id}
                            className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="rounded bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 text-[10px] font-bold text-[#10B981]">
                                {ev.channel}
                              </span>
                              <span className="font-mono-num text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                                {formatDateTimeBR(ev.occurredAt)} · por {ev.recordedBy}
                              </span>
                            </div>
                            <p className="text-[#222725] dark:text-[#EEF2F0]">{ev.summary}</p>
                            {ev.attachmentRef && (
                              <div className="flex items-center gap-2 pt-1">
                                <RequestMediaThumb
                                  media={{
                                    id: ev.id,
                                    type: 'image',
                                    dataUrl: ev.attachmentRef,
                                    name: ev.attachmentName || 'Evidência anexada',
                                  }}
                                  sizeClass="h-12 w-12"
                                  onClick={() =>
                                    setLightboxMedia({
                                      id: ev.id,
                                      type: 'image',
                                      dataUrl: ev.attachmentRef!,
                                      name: ev.attachmentName || 'Evidência anexada',
                                    })
                                  }
                                />
                                <span className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                                  {ev.attachmentName || 'Anexo de evidência'}
                                </span>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Ações */}
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                    <button
                      type="button"
                      disabled={downloadingLogId === log.id}
                      onClick={() => void handleDownloadTermFromLog(log)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5 text-[#10B981]" />
                      <span>
                        {downloadingLogId === log.id
                          ? 'Gerando Termo PDF...'
                          : 'Baixar Termo de Cancelamento (PDF)'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            }

            /* ================= TIPO 2: INTERESSADO SEM CADASTRO CANCELADO ================= */
            if (entry.kind === 'lead') {
              const lead = entry.lead;
              const phone = getLeadDisplayPhone(lead);
              const displayTitle =
                lead.personType === 'PJ' && lead.companyFantasyName
                  ? lead.name
                    ? `${lead.name} — ${lead.companyFantasyName}`
                    : lead.companyFantasyName
                  : lead.name || phone || 'Contato sem nome';

              if (!isExpanded) {
                return (
                  <button
                    key={entry.entryKey}
                    type="button"
                    onClick={() => toggleExpand(entry.entryKey)}
                    className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-rose-400 hover:bg-rose-50/20 dark:hover:bg-rose-950/45 transition cursor-pointer flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${phaseBadgeClass}`}
                        >
                          {phaseLabel}
                        </span>
                        <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      </div>
                      <h3 className="mt-1.5 font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                        {displayTitle}
                      </h3>
                      <p className="text-[11px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1] truncate">
                        {phone || 'Sem telefone'}
                      </p>
                      {lead.cancellationReason && (
                        <p className="mt-1 text-[11px] text-rose-800 dark:text-rose-300 line-clamp-2">
                          Motivo: {lead.cancellationReason}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] text-[#5C6561] dark:text-[#9CA6A1] pt-1 border-t border-[#EEF2F0] dark:border-[#262B29]">
                      <span className="font-semibold text-rose-700 dark:text-rose-400">Justificativa Registrada</span>
                      <span className="font-mono-num">
                        {formatDateBR(lead.cancelledAt || lead.createdAt)}
                      </span>
                    </div>
                  </button>
                );
              }

              return (
                <div
                  key={entry.entryKey}
                  className="col-span-full rounded-xl border-2 border-rose-700 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4 shadow-sm"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleExpand(entry.entryKey)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleExpand(entry.entryKey);
                      }
                    }}
                    className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3 cursor-pointer hover:opacity-85 transition"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-bold ${phaseBadgeClass}`}
                        >
                          {phaseLabel}
                        </span>
                        <span className="rounded bg-rose-100 dark:bg-rose-950/55 px-2 py-0.5 text-[11px] font-bold text-rose-800 dark:text-rose-300">
                          Cancelado antes do Cadastro
                        </span>
                      </div>
                      <h3 className="mt-1.5 font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {displayTitle}
                      </h3>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] shrink-0">
                      <ChevronUp className="h-3.5 w-3.5" />
                      Recolher
                    </span>
                  </div>

                  <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/40 p-4 space-y-1.5 text-xs">
                    <p className="font-bold text-rose-900 dark:text-rose-200">
                      Justificativa do Cancelamento Registrada
                    </p>
                    <p className="text-sm text-[#222725] dark:text-[#EEF2F0]">
                      {lead.cancellationReason || 'Sem justificativa detalhada.'}
                    </p>
                    {lead.cancelledAt && (
                      <p className="text-[11px] text-rose-800 dark:text-rose-300 font-mono-num">
                        Cancelado em {formatDateTimeBR(lead.cancelledAt)}
                        {lead.cancelledByName ? ` · por ${lead.cancelledByName}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/70 dark:bg-[#262B29]/70 p-4 text-xs text-[#262B29] dark:text-[#D5DDD9]">
                    <div>
                      <span className="text-[#5C6561] dark:text-[#9CA6A1] block">Tipo</span>
                      <span className="font-semibold">
                        {lead.personType === 'PJ' ? 'Pessoa Jurídica (CNPJ)' : 'Pessoa Física (CPF)'}
                      </span>
                    </div>
                    {lead.companyFantasyName && (
                      <div>
                        <span className="text-[#5C6561] dark:text-[#9CA6A1] block">Nome Fantasia</span>
                        <span className="font-semibold">{lead.companyFantasyName}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-[#5C6561] dark:text-[#9CA6A1] block">WhatsApp / Telefone</span>
                      <span className="font-mono-num font-semibold">{phone || '—'}</span>
                    </div>
                    {lead.email && (
                      <div>
                        <span className="text-[#5C6561] dark:text-[#9CA6A1] block">E-mail</span>
                        <span className="font-semibold">{lead.email}</span>
                      </div>
                    )}
                    {lead.address && (
                      <div className="sm:col-span-2">
                        <span className="text-[#5C6561] dark:text-[#9CA6A1] block">Endereço</span>
                        <span className="font-medium">{sanitizeAddressDisplay(lead.address)}</span>
                      </div>
                    )}
                    {lead.notes && (
                      <div className="sm:col-span-3">
                        <span className="text-[#5C6561] dark:text-[#9CA6A1] block">Observações Anotadas</span>
                        <span>{lead.notes}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                    {phone && (
                      <>
                        <a
                          href={toWhatsappBusinessHref(
                            phone,
                            `Olá${lead.name ? `, ${lead.name}` : ''}! Aqui é da Fabik Premium. Podemos retomar o seu atendimento?`,
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 px-3 py-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 whitespace-nowrap"
                        >
                          <MessageCircle className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                          WhatsApp Business
                        </a>
                        <a
                          href={toTelHref(phone)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-[#222725] dark:text-[#EEF2F0] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] whitespace-nowrap"
                        >
                          <PhoneCall className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9]" />
                          Ligar
                        </a>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={restoringLeadId === lead.id}
                      onClick={() => void handleRestoreLead(lead)}
                      className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-[#10B981]" />
                      {restoringLeadId === lead.id
                        ? 'Restaurando...'
                        : 'Voltar p/ Interessados sem Cadastro'}
                    </button>
                  </div>
                </div>
              );
            }

            /* ================= TIPO 3: VISTORIA CANCELADA EM CAMPO / AGENDA ================= */
            const apt = entry.apt;
            const linkedClient = entry.linkedClient;
            const roleLabel =
              apt.cancelledByRole === 'employee'
                ? 'Funcionário'
                : apt.cancelledByRole === 'client'
                  ? 'Cliente'
                  : apt.cancelledByRole === 'admin'
                    ? 'Administrador'
                    : '';

            if (!isExpanded) {
              return (
                <button
                  key={entry.entryKey}
                  type="button"
                  onClick={() => toggleExpand(entry.entryKey)}
                  className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-rose-400 hover:bg-rose-50/20 dark:hover:bg-rose-950/45 transition cursor-pointer flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${phaseBadgeClass}`}
                      >
                        {phaseLabel}
                      </span>
                      <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                    </div>
                    <h3 className="mt-1.5 font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                      {apt.clientName}
                    </h3>
                    <p className="text-[11px] font-mono-num text-[#4B5450] dark:text-[#BCC7C2] truncate">
                      {apt.protocol || '#AGD'} · {apt.type} Cancelada
                    </p>
                    <p className="mt-1 text-[11px] text-rose-800 dark:text-rose-300 line-clamp-2">
                      Motivo: {apt.cancellationReason || 'Vistoria cancelada'}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-[#5C6561] dark:text-[#9CA6A1] pt-1 border-t border-[#EEF2F0] dark:border-[#262B29]">
                    <span className="font-semibold text-rose-700 dark:text-rose-400 truncate">
                      Vistoria Cancelada
                    </span>
                    <span className="font-mono-num">
                      {formatDateBR(apt.cancelledAt || apt.date)}
                    </span>
                  </div>
                </button>
              );
            }

            return (
              <div
                key={entry.entryKey}
                className="col-span-full rounded-xl border-2 border-rose-700 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 sm:p-6 space-y-4 shadow-sm"
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleExpand(entry.entryKey)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleExpand(entry.entryKey);
                    }
                  }}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E7E4] dark:border-[#262B29] pb-4 cursor-pointer hover:opacity-85 transition"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded border px-2 py-0.5 text-[11px] font-bold ${phaseBadgeClass}`}
                      >
                        {phaseLabel}
                      </span>
                      <span className="rounded bg-rose-100 dark:bg-rose-950/55 px-2 py-0.5 text-[11px] font-bold text-rose-800 dark:text-rose-300">
                        {apt.type} Cancelada
                      </span>
                      <span className="font-mono-num text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {apt.protocol || '#AGD'}
                      </span>
                    </div>
                    <h3 className="mt-1.5 font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                      {apt.clientName}
                    </h3>
                    <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">{apt.address}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-2.5 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] self-start">
                    <ChevronUp className="h-3.5 w-3.5" />
                    Recolher
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-1">
                    <p className="font-semibold text-[#5C6561] dark:text-[#9CA6A1]">Data/Hora Agendada</p>
                    <p className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                      {formatDateBR(apt.date)} às {apt.time}
                    </p>
                  </div>
                  <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/40 p-3 space-y-1">
                    <p className="font-semibold text-rose-800 dark:text-rose-300">Registro do Cancelamento</p>
                    <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                      {apt.cancelledAt ? formatDateTimeBR(apt.cancelledAt) : 'Não registrada'}
                    </p>
                    {apt.cancelledByName && (
                      <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                        Por: <strong>{apt.cancelledByName}</strong>
                        {roleLabel ? ` (${roleLabel})` : ''}
                      </p>
                    )}
                  </div>
                  <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-1">
                    <p className="font-semibold text-[#5C6561] dark:text-[#9CA6A1]">Técnico(s) Designado(s)</p>
                    <p className="font-medium text-[#222725] dark:text-[#EEF2F0]">
                      {apt.assignedEmployeeNames && apt.assignedEmployeeNames.length > 0
                        ? formatTeamWithPhones(apt.assignedEmployeeNames, apt.assignedEmployeePhones)
                        : 'Nenhum designado'}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/40 p-4 space-y-1">
                  <p className="text-xs font-bold text-rose-900 dark:text-rose-200">Motivo do Cancelamento</p>
                  <p className="text-sm text-[#222725] dark:text-[#EEF2F0]">
                    {apt.cancellationReason || 'Nenhum motivo detalhado informado.'}
                  </p>
                </div>

                {apt.cancellationPhoto && (
                  <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-2">
                    <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                      <Camera className="h-4 w-4 text-rose-700 dark:text-rose-400" />
                      Foto Registrada no Cancelamento
                    </p>
                    <div className="flex items-center gap-3">
                      <RequestMediaThumb
                        media={apt.cancellationPhoto}
                        sizeClass="h-20 w-20"
                        onClick={() => setLightboxMedia(apt.cancellationPhoto!)}
                      />
                      <span className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                        Clique na foto para ampliar.
                      </span>
                    </div>
                  </div>
                )}

                {(apt.cancellationEmployeeSignature || apt.cancellationClientSignature) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {renderSignatureBox(
                      'Assinatura de Cancelamento — Funcionário',
                      apt.cancellationEmployeeSignature,
                    )}
                    {renderSignatureBox(
                      apt.cancellationEmployeeNoShow
                        ? 'Assinatura do Cliente (Técnico ausente · +20 min)'
                        : 'Assinatura de Cancelamento — Cliente',
                      apt.cancellationClientSignature,
                    )}
                  </div>
                )}

                {linkedClient && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29] text-xs">
                    <span className="text-[#4B5450] dark:text-[#BCC7C2]">
                      Cadastro do cliente permanece ativo com status{' '}
                      <strong>{linkedClient.status}</strong>.
                    </span>
                    <button
                      type="button"
                      onClick={() => setDossierTarget(linkedClient)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-1.5 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 cursor-pointer"
                    >
                      <UserX className="h-3.5 w-3.5" />
                      <span>Cancelar Cadastro do Cliente (Dossiê)</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <RequestMediaLightbox
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
      />

      <CancellationDossierModal
        targetUser={dossierTarget}
        adminName={adminName}
        onClose={() => setDossierTarget(null)}
        onRefresh={onRefresh}
        onDeleted={async (deletedUser) => {
          await onRefresh();
          setFeedback(
            `Cancelamento de ${deletedUser.name} concluído e registrado permanentemente em Cancelados!`,
          );
          setDossierTarget(null);
        }}
      />
    </div>
  );
};
