import React, { useMemo } from 'react';
import {
  ArrowRight,
  Ban,
  CalendarClock,
  CalendarX2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileCheck2,
  FilePlus2,
  FileX2,
  PhoneIncoming,
  Send,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import {
  PLAN_META,
  formatCurrencyBRL,
  formatDateBR,
  getLocalMonthKey,
  isInspectionConcluded,
} from '../constants';
import {
  ResizableAreaSquare,
  ResizableDashboardArea,
  ResizableSquareGroup,
} from './ResizableDashboardArea';
import type {
  CancellationAuditLog,
  ClientCancellationPhase,
  DashboardBootstrap,
  UnregisteredLead,
  UserPublic,
} from '../types';

interface ClientOrganizationAreaProps {
  data: DashboardBootstrap;
  currentMonthKey: string;
  currentMonthLabel: string;
  expandedItemIds: Set<string>;
  onToggleExpand: (id: string) => void;
  onNavigateTab: (tab: string) => void;
}

type CardTone = 'neutral' | 'sky' | 'amber' | 'emerald' | 'rose';

interface SquareEntryItem {
  key: string;
  primary: string;
  secondary?: string;
  badge?: string;
}

interface OrgSquareDefinition {
  id: string;
  title: string;
  shortHint: string;
  description: string;
  tone: CardTone;
  icon: React.ReactNode;
  targetTab: 'clients' | 'inspections' | 'proposals' | 'cancelled';
  targetTabLabel: string;
  items: SquareEntryItem[];
}

const TONE_STYLES: Record<
  CardTone,
  {
    collapsed: string;
    expanded: string;
    countText: string;
    recolherBorder: string;
    badge: string;
    divider: string;
  }
> = {
  neutral: {
    collapsed: 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/60 dark:bg-[#262B29]/60 hover:border-[#161918] dark:hover:border-[#10B981] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]',
    expanded: 'rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 sm:p-4 flex flex-col gap-3 shadow-sm',
    countText: 'text-[#161918] dark:text-[#F8FAF9]',
    recolherBorder: 'border-[#D4DDD8] dark:border-[#353D3A]',
    badge: 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]',
    divider: 'border-[#E2E7E4] dark:border-[#262B29]',
  },
  sky: {
    collapsed: 'border-sky-200 dark:border-sky-800/60 bg-sky-50/40 dark:bg-sky-950/40 hover:border-sky-400 hover:bg-sky-50/70 dark:hover:bg-sky-950/45',
    expanded: 'rounded-xl border-2 border-sky-400 dark:border-sky-800/60 bg-sky-50/25 dark:bg-sky-950/40 p-3.5 sm:p-4 flex flex-col gap-3 shadow-sm',
    countText: 'text-sky-900 dark:text-sky-200',
    recolherBorder: 'border-sky-300',
    badge: 'bg-sky-100 dark:bg-sky-950/55 text-sky-900 dark:text-sky-200',
    divider: 'border-sky-200/70',
  },
  amber: {
    collapsed: 'border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/25 hover:border-amber-400 hover:bg-amber-50/70 dark:hover:bg-amber-950/45',
    expanded: 'rounded-xl border-2 border-amber-400 dark:border-amber-800/60 bg-amber-50/25 dark:bg-amber-950/40 p-3.5 sm:p-4 flex flex-col gap-3 shadow-sm',
    countText: 'text-amber-800 dark:text-amber-300',
    recolherBorder: 'border-amber-300',
    badge: 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200',
    divider: 'border-amber-200/70',
  },
  emerald: {
    collapsed: 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 hover:border-emerald-400 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/45',
    expanded: 'rounded-xl border-2 border-emerald-400 dark:border-emerald-800/60 bg-emerald-50/25 dark:bg-emerald-950/40 p-3.5 sm:p-4 flex flex-col gap-3 shadow-sm',
    countText: 'text-emerald-800 dark:text-emerald-300',
    recolherBorder: 'border-emerald-300',
    badge: 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200',
    divider: 'border-emerald-200/70',
  },
  rose: {
    collapsed: 'border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/40 hover:border-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-950/45',
    expanded: 'rounded-xl border-2 border-rose-400 dark:border-rose-800/60 bg-rose-50/25 dark:bg-rose-950/40 p-3.5 sm:p-4 flex flex-col gap-3 shadow-sm',
    countText: 'text-rose-700 dark:text-rose-400',
    recolherBorder: 'border-rose-300',
    badge: 'bg-rose-100 dark:bg-rose-950/55 text-rose-800 dark:text-rose-300',
    divider: 'border-rose-200/70',
  },
};

function getLeadPhone(lead: UnregisteredLead): string {
  return lead.whatsapp || lead.cellphone || lead.phone || '';
}

function isLeadToContact(lead: UnregisteredLead): boolean {
  return (
    lead.status === 'Recém Chegados' ||
    lead.status === 'Aguardando Contato' ||
    lead.status === 'Contatado' ||
    lead.status === 'Sem Retorno'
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

function getActivePlanSignedMonthKey(u: UserPublic): string {
  const activeContract = (u.contracts ?? []).find(
    (c) => c.status === 'Assinado - Ativo',
  );
  return getLocalMonthKey(
    activeContract?.signedAt ||
      activeContract?.createdAt ||
      u.fidelityStartDate ||
      u.createdAt,
  );
}

export const ClientOrganizationArea: React.FC<ClientOrganizationAreaProps> = ({
  data,
  currentMonthKey,
  currentMonthLabel,
  expandedItemIds,
  onToggleExpand,
  onNavigateTab,
}) => {
  const { users, inspections, appointments, unregisteredLeads = [], cancellationLogs = [] } = data;

  const groups = useMemo(() => {
    const clients = users.filter((u) => u.role === 'client');
    const clientById = new Map(clients.map((u) => [u.id, u]));
    const clientLogs = cancellationLogs.filter((l) => l.targetRole === 'client');

    // --- Grupo 1: Interessados sem Cadastro (Mês Atual apenas) ---
    const leadsToContact = unregisteredLeads.filter(
      (l) =>
        isLeadToContact(l) &&
        getLocalMonthKey(l.updatedAt || l.lastContactedAt || l.createdAt) === currentMonthKey,
    );
    const leadsCancelled = unregisteredLeads.filter(
      (l) =>
        l.status === 'Cancelado' &&
        getLocalMonthKey(l.cancelledAt || l.updatedAt || l.createdAt) === currentMonthKey,
    );
    const cancelledRegisteredInteressados = clientLogs.filter(
      (l) =>
        resolveLogPhase(l) === 'interessados' &&
        getLocalMonthKey(l.cancelledAt) === currentMonthKey,
    );

    // --- Grupo 2: Interessados Cadastrados (Mês Atual apenas) ---
    const pendingScheduleClients = clients.filter(
      (u) =>
        u.status === 'Interessado' &&
        getLocalMonthKey(u.createdAt) === currentMonthKey,
    );
    const initialInspections = inspections.filter(
      (i) => !i.clientOutOfPlan && i.category === 'Vistoria Inicial',
    );
    const initialInProgress = initialInspections.filter(
      (i) =>
        !isInspectionConcluded(i) &&
        getLocalMonthKey(i.date || i.createdAt) === currentMonthKey,
    );
    const initialConcluded = initialInspections.filter(
      (i) =>
        isInspectionConcluded(i) &&
        getLocalMonthKey(
          i.concludedAt ||
            i.adminSignature?.signedAt ||
            i.signature?.signedAt ||
            i.date ||
            i.createdAt,
        ) === currentMonthKey,
    );

    const clientsWithLiveInitial = new Set<string>();
    for (const insp of initialInspections) {
      clientsWithLiveInitial.add(insp.clientId);
    }
    for (const apt of appointments) {
      if (
        !apt.clientOutOfPlan &&
        apt.type === 'Vistoria Inicial' &&
        (apt.status === 'Agendado' || apt.status === 'Em Andamento')
      ) {
        clientsWithLiveInitial.add(apt.clientId);
      }
    }

    const cancelledInitialToReschedule = appointments.filter(
      (apt) =>
        !apt.clientOutOfPlan &&
        apt.status === 'Cancelado' &&
        apt.type === 'Vistoria Inicial' &&
        clientById.has(apt.clientId) &&
        !clientsWithLiveInitial.has(apt.clientId) &&
        getLocalMonthKey(apt.cancelledAt || apt.date) === currentMonthKey,
    );

    const cancelledInitialLostClient = clientLogs.filter(
      (l) =>
        resolveLogPhase(l) === 'vistoria' &&
        getLocalMonthKey(l.cancelledAt) === currentMonthKey,
    );

    // --- Grupo 3: Planos de Assinatura (Mês Atual apenas) ---
    const createPlanPostInspection = initialConcluded.filter((i) => !i.proposal);
    const sentPlansNoReply = initialInspections.filter((insp) => {
      if (!insp.proposal) return false;
      const client = clientById.get(insp.clientId);
      if (
        client?.status === 'Assinante Ativo' ||
        client?.status === 'Cancelamento Solicitado'
      ) {
        return false;
      }
      return (
        getLocalMonthKey(insp.proposalSentAt || insp.date || insp.createdAt) ===
        currentMonthKey
      );
    });
    const signedPlanClients = clients.filter(
      (u) =>
        u.status === 'Assinante Ativo' &&
        getActivePlanSignedMonthKey(u) === currentMonthKey,
    );

    const cancellingLiveClients = clients.filter(
      (u) =>
        u.status === 'Cancelamento Solicitado' &&
        getLocalMonthKey(
          u.cancellationRequestedAt ||
            u.dossierSentToClientAt ||
            u.dossierAdminSignedAt ||
            u.createdAt,
        ) === currentMonthKey,
    );
    const cancelledPlanLogs = clientLogs.filter((l) => {
      const phase = resolveLogPhase(l);
      return (
        (phase === 'plano' || phase === 'assinante') &&
        getLocalMonthKey(l.cancelledAt) === currentMonthKey
      );
    });

    const semCadastroSquares: OrgSquareDefinition[] = [
      {
        id: 'sem-cad-pra-contatar',
        title: 'Pra Contatar',
        shortHint: 'aguardando contato',
        description: 'Interessados sem cadastro aguardando primeiro contato ou retorno.',
        tone: 'amber',
        icon: <PhoneIncoming className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />,
        targetTab: 'clients',
        targetTabLabel: 'Abrir Interessados',
        items: leadsToContact.map((l) => ({
          key: l.id,
          primary: l.name || getLeadPhone(l) || 'Contato sem nome',
          secondary: [l.companyFantasyName, getLeadPhone(l), l.status]
            .filter(Boolean)
            .join(' · '),
          badge: l.personType === 'PJ' ? 'CNPJ' : 'CPF',
        })),
      },
      {
        id: 'sem-cad-cancelados',
        title: 'Cancelados',
        shortHint: 'sem cadastro',
        description: 'Contatos de interessados sem cadastro que foram cancelados.',
        tone: 'rose',
        icon: <Ban className="h-3.5 w-3.5 text-rose-600" />,
        targetTab: 'clients',
        targetTabLabel: 'Abrir Interessados',
        items: leadsCancelled.map((l) => ({
          key: l.id,
          primary: l.name || getLeadPhone(l) || 'Contato sem nome',
          secondary: [getLeadPhone(l), l.cancellationReason].filter(Boolean).join(' · '),
          badge: l.cancelledAt ? formatDateBR(l.cancelledAt.slice(0, 10)) : 'Cancelado',
        })),
      },
      {
        id: 'sem-cad-cancelados-cadastrados',
        title: 'Cancelados Cadastrados',
        shortHint: 'cadastro cancelado',
        description: 'Interessados que chegaram a ser cadastrados e cancelaram antes da vistoria.',
        tone: 'rose',
        icon: <UserX className="h-3.5 w-3.5 text-rose-600" />,
        targetTab: 'cancelled',
        targetTabLabel: 'Abrir Cancelados',
        items: cancelledRegisteredInteressados.map((l) => ({
          key: l.id,
          primary: l.targetName,
          secondary: [l.targetCompanyFantasyName, l.targetWhatsapp, l.reason]
            .filter(Boolean)
            .join(' · '),
          badge: formatDateBR(l.cancelledAt.slice(0, 10)),
        })),
      },
    ];

    const cadastradosSquares: OrgSquareDefinition[] = [
      {
        id: 'cad-marcar-vistoria',
        title: 'Marcar Vistorias Iniciais Pendentes',
        shortHint: 'agendar vistoria',
        description: 'Interessados cadastrados aguardando agendamento da Vistoria Inicial.',
        tone: 'neutral',
        icon: <CalendarClock className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9]" />,
        targetTab: 'clients',
        targetTabLabel: 'Abrir Interessados',
        items: pendingScheduleClients.map((u) => ({
          key: u.id,
          primary: u.name,
          secondary: [u.companyFantasyName, u.whatsapp, u.address]
            .filter(Boolean)
            .join(' · '),
          badge: u.personType === 'PJ' ? 'CNPJ' : 'CPF',
        })),
      },
      {
        id: 'cad-vistoria-andamento',
        title: 'Vistorias Iniciais em Andamento',
        shortHint: 'em preenchimento',
        description: 'Vistorias iniciais agendadas, em campo ou aguardando assinaturas.',
        tone: 'sky',
        icon: <ClipboardCheck className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300" />,
        targetTab: 'inspections',
        targetTabLabel: 'Abrir Vistorias',
        items: initialInProgress.map((i) => ({
          key: i.id,
          primary: i.clientName,
          secondary: `${i.protocol} · ${formatDateBR(i.date)}`,
          badge: i.status,
        })),
      },
      {
        id: 'cad-vistoria-concluida',
        title: 'Vistorias Iniciais Concluídas',
        shortHint: 'assinadas',
        description: 'Vistorias iniciais concluídas e assinadas por todas as partes.',
        tone: 'emerald',
        icon: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />,
        targetTab: 'inspections',
        targetTabLabel: 'Abrir Vistorias',
        items: initialConcluded.map((i) => ({
          key: i.id,
          primary: i.clientName,
          secondary: `${i.protocol} · ${formatDateBR(i.date)}`,
          badge: i.proposal ? 'Com Plano' : 'Concluída',
        })),
      },
      {
        id: 'cad-vistoria-cancelada-remarcar',
        title: 'Vistorias Iniciais Canceladas pra Remarcar',
        shortHint: 'reagendar visita',
        description: 'Vistorias iniciais canceladas de clientes ainda ativos que precisam ser remarcadas.',
        tone: 'amber',
        icon: <CalendarX2 className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />,
        targetTab: 'inspections',
        targetTabLabel: 'Abrir Vistorias',
        items: cancelledInitialToReschedule.map((a) => ({
          key: a.id,
          primary: a.clientName,
          secondary: [a.protocol, formatDateBR(a.date), a.cancellationReason]
            .filter(Boolean)
            .join(' · '),
          badge: 'Pra Remarcar',
        })),
      },
      {
        id: 'cad-vistoria-cancelada-perdida',
        title: 'Vistorias Iniciais Canceladas (perdemos o cliente)',
        shortHint: 'cliente encerrado',
        description: 'Clientes encerrados definitivamente durante a fase de Vistoria Inicial.',
        tone: 'rose',
        icon: <UserX className="h-3.5 w-3.5 text-rose-600" />,
        targetTab: 'cancelled',
        targetTabLabel: 'Abrir Cancelados',
        items: cancelledInitialLostClient.map((l) => ({
          key: l.id,
          primary: l.targetName,
          secondary: [l.targetWhatsapp, l.reason].filter(Boolean).join(' · '),
          badge: formatDateBR(l.cancelledAt.slice(0, 10)),
        })),
      },
    ];

    const planosSquares: OrgSquareDefinition[] = [
      {
        id: 'plano-criar',
        title: 'Criar Planos Pós Vistorias Iniciais',
        shortHint: 'montar proposta',
        description: 'Vistorias iniciais concluídas aguardando criação e envio do plano.',
        tone: 'amber',
        icon: <FilePlus2 className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />,
        targetTab: 'proposals',
        targetTabLabel: 'Abrir Planos',
        items: createPlanPostInspection.map((i) => ({
          key: i.id,
          primary: i.clientName,
          secondary: `${i.protocol} · ${i.counts.totalRooms} cômodos · ${formatDateBR(i.date)}`,
          badge: 'Criar Plano',
        })),
      },
      {
        id: 'plano-enviados-sem-resposta',
        title: 'Planos Enviados Sem Resposta',
        shortHint: 'aguardando cliente',
        description: 'Propostas de plano enviadas aguardando aprovação/assinatura do cliente.',
        tone: 'sky',
        icon: <Send className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300" />,
        targetTab: 'proposals',
        targetTabLabel: 'Abrir Planos',
        items: sentPlansNoReply.map((i) => ({
          key: i.id,
          primary: i.clientName,
          secondary: `${i.protocol}${
            i.proposalSentAt ? ` · Enviado em ${formatDateBR(i.proposalSentAt.slice(0, 10))}` : ''
          }`,
          badge: 'Enviado',
        })),
      },
      {
        id: 'plano-assinados',
        title: 'Planos Assinados',
        shortHint: 'assinantes ativos',
        description: 'Clientes com plano assinado e assinatura ativa na plataforma.',
        tone: 'emerald',
        icon: <FileCheck2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />,
        targetTab: 'proposals',
        targetTabLabel: 'Abrir Planos',
        items: signedPlanClients.map((u) => ({
          key: u.id,
          primary: u.name,
          secondary: `${
            u.planTier ? PLAN_META[u.planTier].label : 'Plano Ativo'
          }${u.planModality ? ` (${u.planModality})` : ''} · ${formatCurrencyBRL(u.monthlyPrice)}/mês`,
          badge: 'Ativo',
        })),
      },
      {
        id: 'plano-cancelados',
        title: 'Planos Cancelados',
        shortHint: 'em encerramento / perdidos',
        description: 'Planos cancelados, recusados após envio ou solicitações de cancelamento.',
        tone: 'rose',
        icon: <FileX2 className="h-3.5 w-3.5 text-rose-600" />,
        targetTab: 'cancelled',
        targetTabLabel: 'Abrir Cancelados',
        items: [
          ...cancellingLiveClients.map((u) => ({
            key: `live-${u.id}`,
            primary: u.name,
            secondary: [
              u.planTier ? PLAN_META[u.planTier].label : undefined,
              u.closureStatus || 'Cancelamento Solicitado',
            ]
              .filter(Boolean)
              .join(' · '),
            badge: 'Em Encerramento',
          })),
          ...cancelledPlanLogs.map((l) => ({
            key: `log-${l.id}`,
            primary: l.targetName,
            secondary: [l.targetWhatsapp, l.reason].filter(Boolean).join(' · '),
            badge:
              resolveLogPhase(l) === 'assinante'
                ? `Assinante · ${formatDateBR(l.cancelledAt.slice(0, 10))}`
                : `Plano · ${formatDateBR(l.cancelledAt.slice(0, 10))}`,
          })),
        ],
      },
    ];

    return [
      {
        groupId: 'sem-cadastro',
        label: 'Interessados sem Cadastro',
        gridClassName: 'grid grid-cols-2 sm:grid-cols-3 gap-2',
        squares: semCadastroSquares,
      },
      {
        groupId: 'cadastrados',
        label: 'Interessados Cadastrados',
        gridClassName: 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2',
        squares: cadastradosSquares,
      },
      {
        groupId: 'planos',
        label: 'Planos de Assinatura',
        gridClassName: 'grid grid-cols-2 sm:grid-cols-4 gap-2',
        squares: planosSquares,
      },
    ];
  }, [users, inspections, appointments, unregisteredLeads, cancellationLogs, currentMonthKey]);

  return (
    <ResizableDashboardArea
      areaId="organizacao-clientes"
      title="Organização de Clientes"
      subtitle={`Dados exclusivos de ${currentMonthLabel} (reinicia no dia 1 do próximo mês)`}
      icon={<Users className="h-4 w-4" />}
      hasOrganizableSquares={true}
      headerAction={
        <button
          type="button"
          onClick={() => onNavigateTab('clients')}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
        >
          <span>Abrir Interessados</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      }
    >
      <div className="space-y-3">
        {groups.map((group) => {
          const squareMap = new Map(group.squares.map((sq) => [sq.id, sq]));
          const defaultIds = group.squares.map((sq) => sq.id);
          return (
            <div key={group.groupId} className="space-y-1.5">
              <div className="flex items-center gap-2">
                <UserCheck className="h-3 w-3 text-[#161918] dark:text-[#F8FAF9] shrink-0" />
                <h4 className="text-[11px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                  {group.label}
                </h4>
              </div>

              <ResizableSquareGroup groupId={group.groupId} defaultSquareIds={defaultIds}>
                {(orderedSquareIds) => (
                  <div className={group.gridClassName}>
                    {orderedSquareIds.map((squareId) => {
                      const sq = squareMap.get(squareId);
                      if (!sq) return null;
                      const toneStyle = TONE_STYLES[sq.tone];
                      const isExpanded = expandedItemIds.has(sq.id);

                      return (
                        <ResizableAreaSquare
                          key={sq.id}
                          squareId={sq.id}
                          compact={true}
                          isExpanded={isExpanded}
                          onToggleExpand={() => onToggleExpand(sq.id)}
                          collapsedClassName={toneStyle.collapsed}
                          expandedClassName={toneStyle.expanded}
                        >
                          {!isExpanded ? (
                            <>
                              <div className="flex items-start justify-between gap-1">
                                <span className="text-[10.5px] font-bold text-[#161918] dark:text-[#F8FAF9] leading-tight line-clamp-2">
                                  {sq.title}
                                </span>
                                <ChevronDown className="h-3 w-3 text-[#747E7A] dark:text-[#747E7A] shrink-0 mt-0.5" />
                              </div>
                              <p
                                className={`font-display text-lg sm:text-xl font-extrabold font-mono-num leading-none ${toneStyle.countText}`}
                              >
                                {sq.items.length}
                              </p>
                              <div className="flex items-center justify-between gap-1 text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
                                <span className="truncate">{sq.shortHint}</span>
                                <span className="shrink-0">{sq.icon}</span>
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                                      {sq.title}
                                    </span>
                                    <span
                                      className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] font-bold ${toneStyle.badge}`}
                                    >
                                      {sq.items.length}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                    {sq.description}
                                  </p>
                                </div>
                                <span
                                  className={`inline-flex items-center gap-1 rounded-lg border ${toneStyle.recolherBorder} bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0`}
                                >
                                  Recolher
                                  <ChevronUp className="h-3.5 w-3.5" />
                                </span>
                              </div>

                              {sq.items.length === 0 ? (
                                <p className="rounded-lg border border-[#E2E7E4]/85 dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2.5 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                                  Nenhum registro nesta etapa no momento.
                                </p>
                              ) : (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="max-h-56 overflow-y-auto rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] divide-y divide-[#EEF2F0] dark:divide-[#262B29] cursor-default"
                                >
                                  {sq.items.map((item) => (
                                    <div
                                      key={item.key}
                                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                                    >
                                      <div className="min-w-0">
                                        <p className="font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                                          {item.primary}
                                        </p>
                                        {item.secondary && (
                                          <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] truncate">
                                            {item.secondary}
                                          </p>
                                        )}
                                      </div>
                                      {item.badge && (
                                        <span
                                          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${toneStyle.badge}`}
                                        >
                                          {item.badge}
                                        </span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              <div
                                className={`flex justify-end pt-2 border-t ${toneStyle.divider}`}
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onNavigateTab(sq.targetTab);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                                >
                                  <span>{sq.targetTabLabel}</span>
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
              </ResizableSquareGroup>
            </div>
          );
        })}
      </div>
    </ResizableDashboardArea>
  );
};
