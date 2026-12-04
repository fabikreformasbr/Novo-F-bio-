import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  FileSignature,
  HardHat,
  MapPin,
  Package,
  RotateCcw,
  ShieldAlert,
  Wallet,
  Wrench,
} from 'lucide-react';
import {
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  formatTimeRangeWithDuration,
  getLocalMonthKey,
} from '../constants';
import { ResizableAreaSquare, ResizableDashboardArea } from './ResizableDashboardArea';
import {
  getMaterialNoteFinancialValue,
  getToolNoteFinancialValue,
} from './StaffFinancePanel';
import type { DashboardBootstrap } from '../types';

interface EmployeeDashboardAreasProps {
  data: DashboardBootstrap;
  currentMonthKey: string;
  currentMonthLabel: string;
  todayIso: string;
  expandedItemIds: Set<string>;
  onToggleExpand: (id: string) => void;
  onNavigateTab: (tab: string) => void;
}

type InspectionSignFilter = 'all' | 'mine' | 'client';
type RequestUrgencyFilter = 'all' | 'Emergência' | 'Normal';

export const EmployeeDashboardAreas: React.FC<EmployeeDashboardAreasProps> = ({
  data,
  currentMonthKey,
  currentMonthLabel,
  todayIso,
  expandedItemIds,
  onToggleExpand,
  onNavigateTab,
}) => {
  const { user, appointments, inspections, serviceRequests } = data;
  const toolNotes = data.toolNotes ?? [];
  const employeeMaterialNotes = data.employeeMaterialNotes ?? [];

  const [inspSignFilter, setInspSignFilter] = useState<InspectionSignFilter>('all');
  const [reqUrgencyFilter, setReqUrgencyFilter] = useState<RequestUrgencyFilter>('all');

  // 1. Agenda de Campo
  const {
    todayAppointments,
    upcomingAppointments,
    inProgressAppointments,
    pendingAgendaSignatures,
    concludedMonthAppointments,
  } = useMemo(() => {
    const activeApts = appointments
      .filter(
        (a) =>
          !a.clientOutOfPlan &&
          (a.status === 'Agendado' || a.status === 'Em Andamento'),
      )
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

    const todayList = activeApts.filter((a) => a.date === todayIso);
    const inProgressList = activeApts.filter((a) => a.status === 'Em Andamento');

    const pendingSigList = appointments.filter((a) => {
      const hasAlterationPending = Boolean(
        a.scheduleAlterations?.some(
          (alt) =>
            alt.requiresEmployeeSignature &&
            !alt.employeeSignature &&
            ((alt.previousEmployeeIds ?? []).includes(user.id) ||
              (alt.newEmployeeIds ?? []).includes(user.id)),
        ),
      );
      const hasCancelPending = Boolean(
        a.cancellationPending &&
          a.cancellationRequiresEmployeeSignature &&
          !a.cancellationEmployeeSignature &&
          (a.status === 'Agendado' || a.status === 'Em Andamento') &&
          (!a.assignedEmployeeIds?.length || a.assignedEmployeeIds.includes(user.id)),
      );
      return hasAlterationPending || hasCancelPending;
    });

    const concludedMonth = appointments.filter((a) => {
      if (a.status !== 'Concluído') return false;
      const ref = a.completedAt ? getLocalMonthKey(a.completedAt) : getLocalMonthKey(a.date);
      return ref === currentMonthKey;
    });

    return {
      todayAppointments: todayList,
      upcomingAppointments: activeApts,
      inProgressAppointments: inProgressList,
      pendingAgendaSignatures: pendingSigList,
      concludedMonthAppointments: concludedMonth,
    };
  }, [appointments, todayIso, currentMonthKey, user.id]);

  // 2. Vistorias Técnicas
  const {
    inProgressInspections,
    awaitingSignInspections,
    alterationPendingInspections,
    signedMonthInspections,
  } = useMemo(() => {
    const activeInsps = inspections.filter((i) => !i.clientOutOfPlan);
    const inProg = activeInsps.filter((i) => i.status === 'Em Preenchimento');
    const awaitingSign = activeInsps.filter(
      (i) =>
        i.status === 'Aguardando Assinatura' ||
        (i.status === 'Em Preenchimento' && !i.employeeSignature),
    );
    const altPending = activeInsps.filter((i) =>
      Boolean(
        i.scheduleAlterations?.some(
          (alt) =>
            alt.requiresEmployeeSignature &&
            !alt.employeeSignature &&
            ((alt.previousEmployeeIds ?? []).includes(user.id) ||
              (alt.newEmployeeIds ?? []).includes(user.id)),
        ),
      ),
    );
    const signedMonth = activeInsps.filter((i) => {
      if (i.status !== 'Assinada') return false;
      const ref = getLocalMonthKey(i.signature?.signedAt || i.concludedAt || i.date || i.createdAt);
      return ref === currentMonthKey;
    });

    return {
      inProgressInspections: inProg,
      awaitingSignInspections: awaitingSign,
      alterationPendingInspections: altPending,
      signedMonthInspections: signedMonth,
    };
  }, [inspections, currentMonthKey, user.id]);

  const filteredAwaitingSignInspections = useMemo(() => {
    if (inspSignFilter === 'mine') {
      return awaitingSignInspections.filter((i) => !i.employeeSignature);
    }
    if (inspSignFilter === 'client') {
      return awaitingSignInspections.filter(
        (i) => Boolean(i.employeeSignature) && !i.signature,
      );
    }
    return awaitingSignInspections;
  }, [awaitingSignInspections, inspSignFilter]);

  // 3. Chamados de Serviço
  const {
    myActiveRequests,
    openQueueRequests,
    pendingCancelRequests,
    concludedMonthRequests,
  } = useMemo(() => {
    const isMineOrUnassigned = (assignedIds?: string[]) =>
      !assignedIds?.length || assignedIds.includes(user.id);

    const activeMine = serviceRequests.filter(
      (r) =>
        (r.status === 'Agendado' || r.status === 'Em Andamento') &&
        isMineOrUnassigned(r.assignedEmployeeIds),
    );

    const openQueue = serviceRequests.filter((r) => r.status === 'Solicitado');

    const pendingCancels = serviceRequests.filter(
      (r) =>
        r.cancellationPending &&
        r.cancellationRequiresEmployeeSignature &&
        !r.cancellationEmployeeSignature &&
        (r.status === 'Agendado' || r.status === 'Em Andamento') &&
        isMineOrUnassigned(r.assignedEmployeeIds),
    );

    const concludedMonth = serviceRequests.filter((r) => {
      if (r.status !== 'Concluído') return false;
      if (!isMineOrUnassigned(r.assignedEmployeeIds)) return false;
      const ref = getLocalMonthKey(r.completedAt || r.scheduledDate || r.createdAt);
      return ref === currentMonthKey;
    });

    return {
      myActiveRequests: activeMine,
      openQueueRequests: openQueue,
      pendingCancelRequests: pendingCancels,
      concludedMonthRequests: concludedMonth,
    };
  }, [serviceRequests, currentMonthKey, user.id]);

  const filteredMyActiveRequests = useMemo(() => {
    if (reqUrgencyFilter === 'all') return myActiveRequests;
    return myActiveRequests.filter((r) => r.urgency === reqUrgencyFilter);
  }, [myActiveRequests, reqUrgencyFilter]);

  // 4. Almoxarifado & Ferramentas
  const {
    toolsCheckoutPendingSign,
    toolsReturnPendingSign,
    toolsInPossession,
    materialNotesPendingSign,
    staffFinancialItems,
    staffPendingTotal,
  } = useMemo(() => {
    const checkoutPending = toolNotes.filter(
      (n) =>
        n.status === 'Aguardando Assinatura (Retirada)' && !n.employeeCheckoutSignature,
    );
    const returnPending = toolNotes.filter(
      (n) =>
        n.status === 'Aguardando Assinatura (Devolução)' && !n.employeeReturnSignature,
    );
    const inPossession = toolNotes.filter(
      (n) =>
        n.status === 'Em Posse do Funcionário' ||
        (n.status === 'Aguardando Assinatura (Devolução)' &&
          Boolean(n.employeeReturnSignature)),
    );
    const matPending = employeeMaterialNotes.filter(
      (n) =>
        n.status !== 'Cancelada pelo Admin' &&
        n.status !== 'Concluída e Assinada' &&
        !n.employeeSignature &&
        n.employeeId === user.id,
    );

    const pendingToolsFin = toolNotes.filter(
      (n) =>
        n.employeeId === user.id &&
        (n.financialDecision === 'charge_employee' ||
          n.financialDecision === 'must_return'),
    );
    const pendingMatsFin = employeeMaterialNotes.filter(
      (n) =>
        n.employeeId === user.id &&
        (n.financialDecision === 'charge_employee' ||
          n.financialDecision === 'return_required'),
    );

    const totalFin =
      pendingToolsFin.reduce((acc, n) => acc + getToolNoteFinancialValue(n), 0) +
      pendingMatsFin.reduce((acc, n) => acc + getMaterialNoteFinancialValue(n), 0);

    return {
      toolsCheckoutPendingSign: checkoutPending,
      toolsReturnPendingSign: returnPending,
      toolsInPossession: inPossession,
      materialNotesPendingSign: matPending,
      staffFinancialItems: [
        ...pendingToolsFin.map((t) => ({
          id: `fin-tool-${t.id}`,
          kind: 'Ferramenta' as const,
          noteNumber: t.noteNumber,
          summary: t.items.map((i) => `${i.quantity} ${i.unit} × ${i.name}`).join(' · '),
          decision: t.financialDecision,
          amount: getToolNoteFinancialValue(t),
          date: t.financialDecisionAt || t.createdAt,
        })),
        ...pendingMatsFin.map((m) => ({
          id: `fin-mat-${m.id}`,
          kind: 'Material' as const,
          noteNumber: m.noteNumber,
          summary: m.items.map((i) => `${i.quantity} ${i.unit} × ${i.name}`).join(' · '),
          decision: m.financialDecision,
          amount: getMaterialNoteFinancialValue(m),
          date: m.financialDecisionAt || m.createdAt,
        })),
      ],
      staffPendingTotal: Number(totalFin.toFixed(2)),
    };
  }, [toolNotes, employeeMaterialNotes, user.id]);

  const totalWarehouseAttention =
    toolsCheckoutPendingSign.length +
    toolsReturnPendingSign.length +
    materialNotesPendingSign.length;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {/* Área 1: Agenda de Campo */}
      <ResizableDashboardArea
        areaId="emp-agenda"
        title="Agenda de Campo"
        subtitle={`${todayAppointments.length} hoje · ${upcomingAppointments.length} agendado(s)`}
        icon={<Calendar className="h-4 w-4" />}
        defaultSquareIds={[
          'emp-agenda-today',
          'emp-agenda-upcoming',
          'emp-agenda-in-progress',
          'emp-agenda-pending-sign',
          'emp-agenda-concluded',
        ]}
        headerAction={
          <button
            type="button"
            onClick={() => onNavigateTab('agenda')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
          >
            <span>Abrir Agenda</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        }
      >
        {(orderedSquareIds) => (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {orderedSquareIds.map((squareId) => {
              if (squareId === 'emp-agenda-today') {
                const isExpanded = expandedItemIds.has(squareId);
                return (
                  <ResizableAreaSquare
                    key={squareId}
                    squareId={squareId}
                    compact
                    isExpanded={isExpanded}
                    onToggleExpand={() => onToggleExpand(squareId)}
                    collapsedClassName="border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 hover:border-emerald-400 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/45"
                    expandedClassName="rounded-xl border-2 border-emerald-400 dark:border-emerald-800/60 bg-emerald-50/30 dark:bg-emerald-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    {!isExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                            Visitas de Hoje
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-extrabold text-emerald-900 dark:text-emerald-200 font-mono-num">
                          {todayAppointments.length}
                        </p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-emerald-900/80 dark:text-emerald-300">
                          <span className="truncate font-mono-num">{formatDateBR(todayIso)}</span>
                          <Calendar className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Visitas de Hoje ({todayAppointments.length})
                            </span>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Atendimentos programados para {formatDateBR(todayIso)}
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                            Recolher
                            <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        {todayAppointments.length === 0 ? (
                          <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Nenhum atendimento agendado para hoje.
                          </div>
                        ) : (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                          >
                            {todayAppointments.map((apt) => (
                              <div
                                key={apt.id}
                                className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    {apt.title}
                                  </p>
                                  <span className="text-[11px] font-mono-num font-semibold text-emerald-800 dark:text-emerald-300">
                                    {formatTimeRangeWithDuration(apt.time, apt.durationMinutes)} · {apt.status}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#262B29] dark:text-[#D5DDD9]">
                                  Cliente: <strong>{apt.clientName}</strong> · {apt.type}
                                  {apt.protocol ? ` (${apt.protocol})` : ''}
                                </p>
                                {apt.address && (
                                  <p className="flex items-center gap-1 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                                    <MapPin className="h-3 w-3 shrink-0" />
                                    <span className="truncate">{apt.address}</span>
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex justify-end pt-2 border-t border-emerald-200/70">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('agenda');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Abrir Agenda de Campo</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        </div>
                      </>
                    )}
                  </ResizableAreaSquare>
                );
              }

              if (squareId === 'emp-agenda-upcoming') {
                const isExpanded = expandedItemIds.has(squareId);
                return (
                  <ResizableAreaSquare
                    key={squareId}
                    squareId={squareId}
                    compact
                    isExpanded={isExpanded}
                    onToggleExpand={() => onToggleExpand(squareId)}
                    collapsedClassName="border-sky-200 dark:border-sky-800/60 bg-sky-50/40 dark:bg-sky-950/40 hover:border-sky-400 hover:bg-sky-50/70 dark:hover:bg-sky-950/45"
                    expandedClassName="rounded-xl border-2 border-sky-400 dark:border-sky-800/60 bg-sky-50/30 dark:bg-sky-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    {!isExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                            Agendados / Ativos
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-extrabold text-sky-900 dark:text-sky-200 font-mono-num">
                          {upcomingAppointments.length}
                        </p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-sky-900/80 dark:text-sky-300">
                          <span className="truncate">Na sua escala</span>
                          <Clock className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Todos os Atendimentos Agendados / Em Andamento ({upcomingAppointments.length})
                            </span>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Lista ordenada por data e horário de atendimento
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                            Recolher
                            <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        {upcomingAppointments.length === 0 ? (
                          <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Nenhum atendimento ativo ou agendado na sua escala.
                          </div>
                        ) : (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                          >
                            {upcomingAppointments.map((apt) => (
                              <div
                                key={apt.id}
                                className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    {apt.title}
                                  </p>
                                  <span className="text-[11px] font-mono-num font-semibold text-sky-900 dark:text-sky-200">
                                    {formatDateBR(apt.date)} · {apt.time} · {apt.status}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#262B29] dark:text-[#D5DDD9]">
                                  {apt.clientName} · {apt.type}
                                  {apt.protocol ? ` · ${apt.protocol}` : ''}
                                </p>
                                {apt.address && (
                                  <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] truncate">{apt.address}</p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex justify-end pt-2 border-t border-sky-200/70">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('agenda');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Abrir Agenda</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        </div>
                      </>
                    )}
                  </ResizableAreaSquare>
                );
              }

              if (squareId === 'emp-agenda-in-progress') {
                const isExpanded = expandedItemIds.has(squareId);
                return (
                  <ResizableAreaSquare
                    key={squareId}
                    squareId={squareId}
                    compact
                    isExpanded={isExpanded}
                    onToggleExpand={() => onToggleExpand(squareId)}
                    collapsedClassName="border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/25 hover:border-amber-400 hover:bg-amber-50/70 dark:hover:bg-amber-950/45"
                    expandedClassName="rounded-xl border-2 border-amber-400 dark:border-amber-800/60 bg-amber-50/30 dark:bg-amber-950/20 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    {!isExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                            Em Andamento
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-extrabold text-amber-800 dark:text-amber-300 font-mono-num">
                          {inProgressAppointments.length}
                        </p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-amber-900/80 dark:text-amber-300">
                          <span className="truncate">Visitas abertas</span>
                          <HardHat className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Atendimentos em Andamento ({inProgressAppointments.length})
                            </span>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Visitas iniciadas aguardando finalização em campo
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                            Recolher
                            <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        {inProgressAppointments.length === 0 ? (
                          <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Nenhum atendimento em andamento neste momento.
                          </div>
                        ) : (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                          >
                            {inProgressAppointments.map((apt) => (
                              <div
                                key={apt.id}
                                className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">{apt.title}</p>
                                  <span className="text-[11px] font-mono-num text-amber-900 dark:text-amber-200 font-semibold">
                                    {formatDateBR(apt.date)} · {apt.time}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#262B29] dark:text-[#D5DDD9]">
                                  {apt.clientName} · {apt.type}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex justify-end pt-2 border-t border-amber-200/70">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('agenda');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Continuar na Agenda</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        </div>
                      </>
                    )}
                  </ResizableAreaSquare>
                );
              }

              if (squareId === 'emp-agenda-pending-sign') {
                const isExpanded = expandedItemIds.has(squareId);
                return (
                  <ResizableAreaSquare
                    key={squareId}
                    squareId={squareId}
                    compact
                    isExpanded={isExpanded}
                    onToggleExpand={() => onToggleExpand(squareId)}
                    collapsedClassName="border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/40 hover:border-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-950/45"
                    expandedClassName="rounded-xl border-2 border-rose-400 dark:border-rose-800/60 bg-rose-50/30 dark:bg-rose-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    {!isExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                            Agenda · Assinar
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-extrabold text-rose-800 dark:text-rose-300 font-mono-num">
                          {pendingAgendaSignatures.length}
                        </p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-rose-900/80 dark:text-rose-300">
                          <span className="truncate">Alterações / Cancel.</span>
                          <FileSignature className="h-3.5 w-3.5 text-rose-700 dark:text-rose-400 shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Pendências na Agenda para Assinar ({pendingAgendaSignatures.length})
                            </span>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Alterações de escala/horário ou cancelamentos aguardando sua assinatura digital
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                            Recolher
                            <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        {pendingAgendaSignatures.length === 0 ? (
                          <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Nenhuma alteração ou cancelamento aguardando sua assinatura na agenda.
                          </div>
                        ) : (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                          >
                            {pendingAgendaSignatures.map((apt) => (
                              <div
                                key={apt.id}
                                className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">{apt.title}</p>
                                  <span className="text-[11px] font-semibold text-rose-800 dark:text-rose-300">
                                    {apt.cancellationPending
                                      ? 'Cancelamento pendente'
                                      : 'Alteração de agenda'}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                  {apt.clientName} · {formatDateBR(apt.date)} às {apt.time}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex justify-end pt-2 border-t border-rose-200/70">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('agenda');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Assinar na Agenda</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        </div>
                      </>
                    )}
                  </ResizableAreaSquare>
                );
              }

              // emp-agenda-concluded
              const isExpanded = expandedItemIds.has(squareId);
              return (
                <ResizableAreaSquare
                  key={squareId}
                  squareId={squareId}
                  compact
                  isExpanded={isExpanded}
                  onToggleExpand={() => onToggleExpand(squareId)}
                  collapsedClassName="border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/60 dark:bg-[#262B29]/60 hover:border-[#161918] dark:hover:border-[#10B981] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]"
                  expandedClassName="rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                >
                  {!isExpanded ? (
                    <>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                          Concluídos no Mês
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      </div>
                      <p className="font-display text-xl sm:text-2xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                        {concludedMonthAppointments.length}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-[#4B5450] dark:text-[#BCC7C2]">
                        <span className="capitalize truncate">{currentMonthLabel}</span>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                            Atendimentos Concluídos em {currentMonthLabel} ({concludedMonthAppointments.length})
                          </span>
                          <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Visitas finalizadas neste mês na sua agenda
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      {concludedMonthAppointments.length === 0 ? (
                        <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                          Nenhum atendimento concluído neste mês até o momento.
                        </div>
                      ) : (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                        >
                          {concludedMonthAppointments.map((apt) => (
                            <div
                              key={apt.id}
                              className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-3 flex flex-wrap items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                                  {apt.title}
                                </p>
                                <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] truncate">
                                  {apt.clientName} · {apt.type}
                                </p>
                              </div>
                              <span className="text-[10px] font-mono-num text-emerald-800 dark:text-emerald-300 font-semibold shrink-0">
                                {apt.completedAt
                                  ? formatDateTimeBR(apt.completedAt)
                                  : formatDateBR(apt.date)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex justify-end pt-2 border-t border-[#E2E7E4] dark:border-[#262B29]">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigateTab('agenda');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <span>Ver Histórico na Agenda</span>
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

      {/* Área 2: Vistorias Técnicas */}
      <ResizableDashboardArea
        areaId="emp-vistorias"
        title="Vistorias Técnicas"
        subtitle={`${inProgressInspections.length} em preenchimento · ${awaitingSignInspections.length} p/ assinatura`}
        icon={<ClipboardCheck className="h-4 w-4" />}
        defaultSquareIds={[
          'emp-insp-in-progress',
          'emp-insp-awaiting-sign',
          'emp-insp-alterations',
          'emp-insp-signed-month',
        ]}
        headerAction={
          <button
            type="button"
            onClick={() => onNavigateTab('inspections')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
          >
            <span>Abrir Vistorias</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        }
      >
        {(orderedSquareIds) => (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {orderedSquareIds.map((squareId) => {
              if (squareId === 'emp-insp-in-progress') {
                const isExpanded = expandedItemIds.has(squareId);
                return (
                  <ResizableAreaSquare
                    key={squareId}
                    squareId={squareId}
                    compact
                    isExpanded={isExpanded}
                    onToggleExpand={() => onToggleExpand(squareId)}
                    collapsedClassName="border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/25 hover:border-amber-400 hover:bg-amber-50/70 dark:hover:bg-amber-950/45"
                    expandedClassName="rounded-xl border-2 border-amber-400 dark:border-amber-800/60 bg-amber-50/30 dark:bg-amber-950/20 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    {!isExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                            Em Preenchimento
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-extrabold text-amber-800 dark:text-amber-300 font-mono-num">
                          {inProgressInspections.length}
                        </p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-amber-900/80 dark:text-amber-300">
                          <span className="truncate">{inspections.length} no total</span>
                          <ClipboardCheck className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Vistorias em Preenchimento ({inProgressInspections.length})
                            </span>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Vistorias aguardando mapeamento de cômodos, fotos ou conclusão técnica
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                            Recolher
                            <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        {inProgressInspections.length === 0 ? (
                          <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Nenhuma vistoria em preenchimento no momento.
                          </div>
                        ) : (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                          >
                            {inProgressInspections.map((insp) => (
                              <div
                                key={insp.id}
                                className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    {insp.protocol} · {insp.clientName}
                                  </p>
                                  <span className="text-[10px] font-semibold text-amber-900 dark:text-amber-200">
                                    {insp.category}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] truncate">
                                  {insp.clientAddress || 'Endereço não informado'}
                                </p>
                                {insp.date && (
                                  <p className="text-[10px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                                    Agendada: {formatDateBR(insp.date)}{' '}
                                    {insp.scheduledTime ? `às ${insp.scheduledTime}` : ''}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex justify-end pt-2 border-t border-amber-200/70">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('inspections');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Abrir Vistorias Técnicas</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        </div>
                      </>
                    )}
                  </ResizableAreaSquare>
                );
              }

              if (squareId === 'emp-insp-awaiting-sign') {
                const isExpanded = expandedItemIds.has(squareId);
                const mineMissing = awaitingSignInspections.filter(
                  (i) => !i.employeeSignature,
                ).length;
                const clientMissing = awaitingSignInspections.filter(
                  (i) => Boolean(i.employeeSignature) && !i.signature,
                ).length;

                return (
                  <ResizableAreaSquare
                    key={squareId}
                    squareId={squareId}
                    compact
                    isExpanded={isExpanded}
                    onToggleExpand={() => onToggleExpand(squareId)}
                    collapsedClassName="border-sky-200 dark:border-sky-800/60 bg-sky-50/40 dark:bg-sky-950/40 hover:border-sky-400 hover:bg-sky-50/70 dark:hover:bg-sky-950/45"
                    expandedClassName="rounded-xl border-2 border-sky-400 dark:border-sky-800/60 bg-sky-50/30 dark:bg-sky-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    {!isExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                            Aguard. Assinatura
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-extrabold text-sky-900 dark:text-sky-200 font-mono-num">
                          {awaitingSignInspections.length}
                        </p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-sky-900/80 dark:text-sky-300">
                          <span className="truncate">{mineMissing} sua(s)</span>
                          <FileSignature className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Vistorias Aguardando Assinatura ({awaitingSignInspections.length})
                            </span>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Acompanhe quais vistorias precisam da sua assinatura técnica ou da assinatura do cliente
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                            Recolher
                            <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {(
                            [
                              { id: 'all', label: `Todos (${awaitingSignInspections.length})` },
                              { id: 'mine', label: `Falta Minha Assinatura (${mineMissing})` },
                              { id: 'client', label: `Aguardando Cliente (${clientMissing})` },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspSignFilter(opt.id);
                              }}
                              className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                                inspSignFilter === opt.id
                                  ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                                  : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:border-[#161918] dark:hover:border-[#10B981]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        {filteredAwaitingSignInspections.length === 0 ? (
                          <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Nenhuma vistoria pendente neste filtro.
                          </div>
                        ) : (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                          >
                            {filteredAwaitingSignInspections.map((insp) => (
                              <div
                                key={insp.id}
                                className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-wrap items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                                    {insp.protocol} · {insp.clientName}
                                  </p>
                                  <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                    {insp.category} · {insp.status}
                                  </p>
                                </div>
                                <div className="text-[10px] font-semibold text-[#4B5450] dark:text-[#BCC7C2] shrink-0">
                                  {insp.employeeSignature ? 'Técnico OK' : 'Falta Técnico'} ·{' '}
                                  {insp.signature ? 'Cliente OK' : 'Falta Cliente'}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex justify-end pt-2 border-t border-sky-200/70">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('inspections');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Assinar em Vistorias</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        </div>
                      </>
                    )}
                  </ResizableAreaSquare>
                );
              }

              if (squareId === 'emp-insp-alterations') {
                const isExpanded = expandedItemIds.has(squareId);
                return (
                  <ResizableAreaSquare
                    key={squareId}
                    squareId={squareId}
                    compact
                    isExpanded={isExpanded}
                    onToggleExpand={() => onToggleExpand(squareId)}
                    collapsedClassName="border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/40 hover:border-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-950/45"
                    expandedClassName="rounded-xl border-2 border-rose-400 dark:border-rose-800/60 bg-rose-50/30 dark:bg-rose-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    {!isExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                            Alterações p/ Assinar
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-extrabold text-rose-800 dark:text-rose-300 font-mono-num">
                          {alterationPendingInspections.length}
                        </p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-rose-900/80 dark:text-rose-300">
                          <span className="truncate">Mudança de escala</span>
                          <AlertTriangle className="h-3.5 w-3.5 text-rose-700 dark:text-rose-400 shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Alterações de Vistoria Aguardando Sua Assinatura ({alterationPendingInspections.length})
                            </span>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Reagendamentos ou alterações de equipe aguardando sua confirmação digital
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                            Recolher
                            <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        {alterationPendingInspections.length === 0 ? (
                          <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Nenhuma alteração de vistoria aguardando sua assinatura.
                          </div>
                        ) : (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                          >
                            {alterationPendingInspections.map((insp) => (
                              <div
                                key={insp.id}
                                className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1"
                              >
                                <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  {insp.protocol} · {insp.clientName}
                                </p>
                                <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                  {insp.category} ·{' '}
                                  {insp.date
                                    ? `${formatDateBR(insp.date)} ${insp.scheduledTime || ''}`
                                    : 'Sem data definida'}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex justify-end pt-2 border-t border-rose-200/70">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('inspections');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Abrir Vistorias</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        </div>
                      </>
                    )}
                  </ResizableAreaSquare>
                );
              }

              // emp-insp-signed-month
              const isExpanded = expandedItemIds.has(squareId);
              return (
                <ResizableAreaSquare
                  key={squareId}
                  squareId={squareId}
                  compact
                  isExpanded={isExpanded}
                  onToggleExpand={() => onToggleExpand(squareId)}
                  collapsedClassName="border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 hover:border-emerald-400 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/45"
                  expandedClassName="rounded-xl border-2 border-emerald-400 dark:border-emerald-800/60 bg-emerald-50/30 dark:bg-emerald-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                >
                  {!isExpanded ? (
                    <>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                          Assinadas no Mês
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      </div>
                      <p className="font-display text-xl sm:text-2xl font-extrabold text-emerald-900 dark:text-emerald-200 font-mono-num">
                        {signedMonthInspections.length}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-emerald-900/80 dark:text-emerald-300">
                        <span className="capitalize truncate">{currentMonthLabel}</span>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                            Vistorias Assinadas em {currentMonthLabel} ({signedMonthInspections.length})
                          </span>
                          <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Vistorias concluídas e assinadas pelas partes neste mês
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      {signedMonthInspections.length === 0 ? (
                        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                          Nenhuma vistoria assinada neste mês até o momento.
                        </div>
                      ) : (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                        >
                          {signedMonthInspections.map((insp) => (
                            <div
                              key={insp.id}
                              className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-wrap items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                                  {insp.protocol} · {insp.clientName}
                                </p>
                                <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">{insp.category}</p>
                              </div>
                              <span className="text-[10px] font-mono-num text-emerald-800 dark:text-emerald-300 font-semibold shrink-0">
                                {insp.signature?.signedAt
                                  ? formatDateTimeBR(insp.signature.signedAt)
                                  : insp.concludedAt
                                    ? formatDateTimeBR(insp.concludedAt)
                                    : 'Assinada'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex justify-end pt-2 border-t border-emerald-200/70">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigateTab('inspections');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <span>Ver Vistorias</span>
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

      {/* Área 3: Chamados de Serviço */}
      <ResizableDashboardArea
        areaId="emp-chamados"
        title="Chamados de Serviço"
        subtitle={`${myActiveRequests.length} ativo(s) · ${openQueueRequests.length} na fila`}
        icon={<Wrench className="h-4 w-4" />}
        defaultSquareIds={[
          'emp-req-active',
          'emp-req-open-queue',
          'emp-req-cancel-sign',
          'emp-req-concluded',
        ]}
        headerAction={
          <button
            type="button"
            onClick={() => onNavigateTab('requests-open')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
          >
            <span>Abrir Chamados</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        }
      >
        {(orderedSquareIds) => (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {orderedSquareIds.map((squareId) => {
              if (squareId === 'emp-req-active') {
                const isExpanded = expandedItemIds.has(squareId);
                const emergencyCount = myActiveRequests.filter(
                  (r) => r.urgency === 'Emergência',
                ).length;
                const normalCount = myActiveRequests.filter(
                  (r) => r.urgency === 'Normal',
                ).length;

                return (
                  <ResizableAreaSquare
                    key={squareId}
                    squareId={squareId}
                    compact
                    isExpanded={isExpanded}
                    onToggleExpand={() => onToggleExpand(squareId)}
                    collapsedClassName="border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/25 hover:border-amber-400 hover:bg-amber-50/70 dark:hover:bg-amber-950/45"
                    expandedClassName="rounded-xl border-2 border-amber-400 dark:border-amber-800/60 bg-amber-50/30 dark:bg-amber-950/20 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    {!isExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                            Chamados Ativos
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-extrabold text-amber-800 dark:text-amber-300 font-mono-num">
                          {myActiveRequests.length}
                        </p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-amber-900/80 dark:text-amber-300">
                          <span className="truncate">
                            {emergencyCount > 0 ? `${emergencyCount} emergência` : 'Agendados / em curso'}
                          </span>
                          <Wrench className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Meus Chamados Ativos ({myActiveRequests.length})
                            </span>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Chamados agendados ou em andamento atribuídos à sua equipe
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                            Recolher
                            <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {(
                            [
                              { id: 'all', label: `Todos (${myActiveRequests.length})` },
                              { id: 'Emergência', label: `Emergência (${emergencyCount})` },
                              { id: 'Normal', label: `Normal (${normalCount})` },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReqUrgencyFilter(opt.id);
                              }}
                              className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                                reqUrgencyFilter === opt.id
                                  ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                                  : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:border-[#161918] dark:hover:border-[#10B981]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        {filteredMyActiveRequests.length === 0 ? (
                          <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Nenhum chamado ativo encontrado neste filtro.
                          </div>
                        ) : (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                          >
                            {filteredMyActiveRequests.map((req) => (
                              <div
                                key={req.id}
                                className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    {req.serviceName} · {req.clientName}
                                  </p>
                                  <span
                                    className={`text-[10px] font-bold ${
                                      req.urgency === 'Emergência'
                                        ? 'text-rose-700 dark:text-rose-300'
                                        : 'text-[#4B5450] dark:text-[#BCC7C2]'
                                    }`}
                                  >
                                    {req.urgency} · {req.status}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                  {req.category}
                                  {req.roomName ? ` · Cômodo: ${req.roomName}` : ''}
                                  {req.scheduledDate
                                    ? ` · ${formatDateBR(req.scheduledDate)} ${req.scheduledTime || ''}`
                                    : ''}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex justify-end pt-2 border-t border-amber-200/70">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('requests-open');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Abrir Chamados</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        </div>
                      </>
                    )}
                  </ResizableAreaSquare>
                );
              }

              if (squareId === 'emp-req-open-queue') {
                const isExpanded = expandedItemIds.has(squareId);
                return (
                  <ResizableAreaSquare
                    key={squareId}
                    squareId={squareId}
                    compact
                    isExpanded={isExpanded}
                    onToggleExpand={() => onToggleExpand(squareId)}
                    collapsedClassName="border-sky-200 dark:border-sky-800/60 bg-sky-50/40 dark:bg-sky-950/40 hover:border-sky-400 hover:bg-sky-50/70 dark:hover:bg-sky-950/45"
                    expandedClassName="rounded-xl border-2 border-sky-400 dark:border-sky-800/60 bg-sky-50/30 dark:bg-sky-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    {!isExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                            Fila Solicitada
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-extrabold text-sky-900 dark:text-sky-200 font-mono-num">
                          {openQueueRequests.length}
                        </p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-sky-900/80 dark:text-sky-300">
                          <span className="truncate">Aguardando agenda</span>
                          <Clock className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Chamados Solicitados ({openQueueRequests.length})
                            </span>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Novos chamados abertos pelos clientes aguardando agendamento
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                            Recolher
                            <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        {openQueueRequests.length === 0 ? (
                          <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Nenhum chamado na fila aguardando agendamento.
                          </div>
                        ) : (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                          >
                            {openQueueRequests.map((req) => (
                              <div
                                key={req.id}
                                className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    {req.serviceName} · {req.clientName}
                                  </p>
                                  <span
                                    className={`text-[10px] font-bold ${
                                      req.urgency === 'Emergência'
                                        ? 'text-rose-700 dark:text-rose-300'
                                        : 'text-[#4B5450] dark:text-[#BCC7C2]'
                                    }`}
                                  >
                                    {req.urgency}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                  {req.category}
                                  {req.roomName ? ` · ${req.roomName}` : ''} · Aberto em{' '}
                                  {formatDateTimeBR(req.createdAt)}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex justify-end pt-2 border-t border-sky-200/70">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('requests-open');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Ver Solicitados</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        </div>
                      </>
                    )}
                  </ResizableAreaSquare>
                );
              }

              if (squareId === 'emp-req-cancel-sign') {
                const isExpanded = expandedItemIds.has(squareId);
                return (
                  <ResizableAreaSquare
                    key={squareId}
                    squareId={squareId}
                    compact
                    isExpanded={isExpanded}
                    onToggleExpand={() => onToggleExpand(squareId)}
                    collapsedClassName="border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/40 hover:border-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-950/45"
                    expandedClassName="rounded-xl border-2 border-rose-400 dark:border-rose-800/60 bg-rose-50/30 dark:bg-rose-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    {!isExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                            Cancel. p/ Assinar
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-extrabold text-rose-800 dark:text-rose-300 font-mono-num">
                          {pendingCancelRequests.length}
                        </p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-rose-900/80 dark:text-rose-300">
                          <span className="truncate">Ciência técnica</span>
                          <ShieldAlert className="h-3.5 w-3.5 text-rose-700 dark:text-rose-400 shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Cancelamentos Aguardando Sua Assinatura ({pendingCancelRequests.length})
                            </span>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Chamados cancelados que precisam da sua assinatura de ciência em campo
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                            Recolher
                            <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        {pendingCancelRequests.length === 0 ? (
                          <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Nenhum cancelamento de chamado aguardando sua assinatura.
                          </div>
                        ) : (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                          >
                            {pendingCancelRequests.map((req) => (
                              <div
                                key={req.id}
                                className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1"
                              >
                                <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  {req.serviceName} · {req.clientName}
                                </p>
                                {req.cancellationReason && (
                                  <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                    Motivo: {req.cancellationReason}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex justify-end pt-2 border-t border-rose-200/70">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('requests-open');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Assinar nos Chamados</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        </div>
                      </>
                    )}
                  </ResizableAreaSquare>
                );
              }

              // emp-req-concluded
              const isExpanded = expandedItemIds.has(squareId);
              return (
                <ResizableAreaSquare
                  key={squareId}
                  squareId={squareId}
                  compact
                  isExpanded={isExpanded}
                  onToggleExpand={() => onToggleExpand(squareId)}
                  collapsedClassName="border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 hover:border-emerald-400 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/45"
                  expandedClassName="rounded-xl border-2 border-emerald-400 dark:border-emerald-800/60 bg-emerald-50/30 dark:bg-emerald-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                >
                  {!isExpanded ? (
                    <>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                          Concluídos no Mês
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      </div>
                      <p className="font-display text-xl sm:text-2xl font-extrabold text-emerald-900 dark:text-emerald-200 font-mono-num">
                        {concludedMonthRequests.length}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-emerald-900/80 dark:text-emerald-300">
                        <span className="capitalize truncate">{currentMonthLabel}</span>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                            Chamados Concluídos em {currentMonthLabel} ({concludedMonthRequests.length})
                          </span>
                          <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Serviços finalizados neste mês
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      {concludedMonthRequests.length === 0 ? (
                        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                          Nenhum chamado concluído neste mês.
                        </div>
                      ) : (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                        >
                          {concludedMonthRequests.map((req) => (
                            <div
                              key={req.id}
                              className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-wrap items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                                  {req.serviceName} · {req.clientName}
                                </p>
                                <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                  {req.category}
                                  {req.roomName ? ` · ${req.roomName}` : ''}
                                </p>
                              </div>
                              <span className="text-[10px] font-mono-num text-emerald-800 dark:text-emerald-300 font-semibold shrink-0">
                                {req.completedAt ? formatDateTimeBR(req.completedAt) : 'Concluído'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex justify-end pt-2 border-t border-emerald-200/70">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigateTab('requests-open');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <span>Ver Chamados</span>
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

      {/* Área 4: Almoxarifado & Ferramentas */}
      <ResizableDashboardArea
        areaId="emp-almoxarifado"
        title="Almoxarifado & Ferramentas"
        subtitle={`${totalWarehouseAttention} assinatura(s) · ${toolsInPossession.length} ferramenta(s) em posse`}
        icon={<Package className="h-4 w-4" />}
        defaultSquareIds={[
          'emp-almox-tools-checkout',
          'emp-almox-tools-return',
          'emp-almox-tools-possession',
          'emp-almox-materials-sign',
          'emp-almox-finance',
        ]}
        headerAction={
          <button
            type="button"
            onClick={() => onNavigateTab('materials')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
          >
            <span>Abrir Almoxarifado</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        }
      >
        {(orderedSquareIds) => (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {orderedSquareIds.map((squareId) => {
              if (squareId === 'emp-almox-tools-checkout') {
                const isExpanded = expandedItemIds.has(squareId);
                return (
                  <ResizableAreaSquare
                    key={squareId}
                    squareId={squareId}
                    compact
                    isExpanded={isExpanded}
                    onToggleExpand={() => onToggleExpand(squareId)}
                    collapsedClassName="border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/25 hover:border-amber-400 hover:bg-amber-50/70 dark:hover:bg-amber-950/45"
                    expandedClassName="rounded-xl border-2 border-amber-400 dark:border-amber-800/60 bg-amber-50/30 dark:bg-amber-950/20 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    {!isExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                            Ferramentas · Retirada
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-extrabold text-amber-800 dark:text-amber-300 font-mono-num">
                          {toolsCheckoutPendingSign.length}
                        </p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-amber-900/80 dark:text-amber-300">
                          <span className="truncate">Sua assinatura</span>
                          <Wrench className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Ferramentas para Assinar — Retirada ({toolsCheckoutPendingSign.length})
                            </span>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Notas de retirada de ferramentas aguardando sua assinatura digital
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                            Recolher
                            <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        {toolsCheckoutPendingSign.length === 0 ? (
                          <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Nenhuma retirada de ferramentas aguardando sua assinatura.
                          </div>
                        ) : (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                          >
                            {toolsCheckoutPendingSign.map((note) => (
                              <div
                                key={note.id}
                                className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    Nota {note.noteNumber}
                                  </p>
                                  <span className="text-[10px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                                    {formatDateTimeBR(note.checkoutRequestedAt)}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#262B29] dark:text-[#D5DDD9]">
                                  {note.items
                                    .map((i) => `${i.quantity} ${i.unit} × ${i.name}`)
                                    .join(' · ')}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex justify-end pt-2 border-t border-amber-200/70">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('tools');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Assinar em Ferramentas</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        </div>
                      </>
                    )}
                  </ResizableAreaSquare>
                );
              }

              if (squareId === 'emp-almox-tools-return') {
                const isExpanded = expandedItemIds.has(squareId);
                return (
                  <ResizableAreaSquare
                    key={squareId}
                    squareId={squareId}
                    compact
                    isExpanded={isExpanded}
                    onToggleExpand={() => onToggleExpand(squareId)}
                    collapsedClassName="border-sky-200 dark:border-sky-800/60 bg-sky-50/40 dark:bg-sky-950/40 hover:border-sky-400 hover:bg-sky-50/70 dark:hover:bg-sky-950/45"
                    expandedClassName="rounded-xl border-2 border-sky-400 dark:border-sky-800/60 bg-sky-50/30 dark:bg-sky-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    {!isExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                            Ferramentas · Devolução
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-extrabold text-sky-900 dark:text-sky-200 font-mono-num">
                          {toolsReturnPendingSign.length}
                        </p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-sky-900/80 dark:text-sky-300">
                          <span className="truncate">Sua assinatura</span>
                          <RotateCcw className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Ferramentas para Assinar — Devolução ({toolsReturnPendingSign.length})
                            </span>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Notas de devolução de ferramentas aguardando sua assinatura
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                            Recolher
                            <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        {toolsReturnPendingSign.length === 0 ? (
                          <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Nenhuma devolução de ferramentas aguardando sua assinatura.
                          </div>
                        ) : (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                          >
                            {toolsReturnPendingSign.map((note) => (
                              <div
                                key={note.id}
                                className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    Nota {note.noteNumber}
                                  </p>
                                  <span className="text-[10px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                                    {formatDateTimeBR(note.returnRequestedAt || note.createdAt)}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#262B29] dark:text-[#D5DDD9]">
                                  {note.items
                                    .map((i) => `${i.quantity} ${i.unit} × ${i.name}`)
                                    .join(' · ')}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex justify-end pt-2 border-t border-sky-200/70">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('tools');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Assinar Devolução</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        </div>
                      </>
                    )}
                  </ResizableAreaSquare>
                );
              }

              if (squareId === 'emp-almox-tools-possession') {
                const isExpanded = expandedItemIds.has(squareId);
                return (
                  <ResizableAreaSquare
                    key={squareId}
                    squareId={squareId}
                    compact
                    isExpanded={isExpanded}
                    onToggleExpand={() => onToggleExpand(squareId)}
                    collapsedClassName="border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/40 dark:bg-indigo-950/40 hover:border-indigo-400 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/45"
                    expandedClassName="rounded-xl border-2 border-indigo-400 dark:border-indigo-800/60 bg-indigo-50/30 dark:bg-indigo-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    {!isExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                            Em Minha Posse
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-extrabold text-indigo-900 dark:text-indigo-200 font-mono-num">
                          {toolsInPossession.length}
                        </p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-indigo-900/80 dark:text-indigo-300">
                          <span className="truncate">Notas ativas</span>
                          <Package className="h-3.5 w-3.5 text-indigo-700 dark:text-indigo-400 shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Ferramentas em Minha Posse ({toolsInPossession.length})
                            </span>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Ferramentas retiradas sob sua responsabilidade no momento
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                            Recolher
                            <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        {toolsInPossession.length === 0 ? (
                          <div className="rounded-lg border border-indigo-200 dark:border-indigo-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Nenhuma ferramenta em sua posse no momento.
                          </div>
                        ) : (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                          >
                            {toolsInPossession.map((note) => (
                              <div
                                key={note.id}
                                className="rounded-lg border border-indigo-200 dark:border-indigo-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    Nota {note.noteNumber}
                                  </p>
                                  <span className="text-[10px] font-semibold text-indigo-900 dark:text-indigo-200">
                                    {note.status}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#262B29] dark:text-[#D5DDD9]">
                                  {note.items
                                    .map((i) => `${i.quantity} ${i.unit} × ${i.name}`)
                                    .join(' · ')}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex justify-end pt-2 border-t border-indigo-200/70">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('tools');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Gerenciar Ferramentas</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        </div>
                      </>
                    )}
                  </ResizableAreaSquare>
                );
              }

              if (squareId === 'emp-almox-materials-sign') {
                const isExpanded = expandedItemIds.has(squareId);
                return (
                  <ResizableAreaSquare
                    key={squareId}
                    squareId={squareId}
                    compact
                    isExpanded={isExpanded}
                    onToggleExpand={() => onToggleExpand(squareId)}
                    collapsedClassName="border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 hover:border-emerald-400 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/45"
                    expandedClassName="rounded-xl border-2 border-emerald-400 dark:border-emerald-800/60 bg-emerald-50/30 dark:bg-emerald-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    {!isExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                            Materiais · Assinar
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-extrabold text-emerald-900 dark:text-emerald-200 font-mono-num">
                          {materialNotesPendingSign.length}
                        </p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-emerald-900/80 dark:text-emerald-300">
                          <span className="truncate">Notas pendentes</span>
                          <ClipboardCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Notas de Materiais para Assinar ({materialNotesPendingSign.length})
                            </span>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Retiradas, devoluções ou compras de materiais aguardando sua assinatura
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                            Recolher
                            <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        </div>

                        {materialNotesPendingSign.length === 0 ? (
                          <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Nenhuma nota de material aguardando sua assinatura.
                          </div>
                        ) : (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                          >
                            {materialNotesPendingSign.map((note) => (
                              <div
                                key={note.id}
                                className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    Nota {note.noteNumber} · {note.purpose}
                                  </p>
                                  <span className="font-mono-num text-xs font-bold text-emerald-800 dark:text-emerald-300">
                                    {formatCurrencyBRL(note.totalAmount)}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                  {note.clientName ? `Cliente: ${note.clientName} · ` : ''}
                                  {note.items
                                    .map((i) => `${i.quantity} ${i.unit} × ${i.name}`)
                                    .join(' · ')}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex justify-end pt-2 border-t border-emerald-200/70">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('materials-notas');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Assinar Notas de Materiais</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        </div>
                      </>
                    )}
                  </ResizableAreaSquare>
                );
              }

              // emp-almox-finance
              const isExpanded = expandedItemIds.has(squareId);
              return (
                <ResizableAreaSquare
                  key={squareId}
                  squareId={squareId}
                  compact
                  isExpanded={isExpanded}
                  onToggleExpand={() => onToggleExpand(squareId)}
                  collapsedClassName="border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/40 hover:border-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-950/45"
                  expandedClassName="rounded-xl border-2 border-rose-400 dark:border-rose-800/60 bg-rose-50/30 dark:bg-rose-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                >
                  {!isExpanded ? (
                    <>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                          Pendências / Valores
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      </div>
                      <p className="font-display text-lg sm:text-xl font-extrabold text-rose-800 dark:text-rose-300 font-mono-num truncate">
                        {formatCurrencyBRL(staffPendingTotal)}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-rose-900/80 dark:text-rose-300">
                        <span className="truncate">{staffFinancialItems.length} item(ns)</span>
                        <Wallet className="h-3.5 w-3.5 text-rose-700 dark:text-rose-400 shrink-0" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                            Pendências de Devolução ou Cobrança ({staffFinancialItems.length})
                          </span>
                          <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Itens com cobrança autorizada ou devolução exigida pelo Administrador
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      {staffFinancialItems.length === 0 ? (
                        <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                          Nenhuma pendência de cobrança ou devolução exigida no seu nome.
                        </div>
                      ) : (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="space-y-2 max-h-64 overflow-y-auto pr-1 cursor-default"
                        >
                          {staffFinancialItems.map((item) => (
                            <div
                              key={item.id}
                              className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-wrap items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                                  {item.kind} · Nota {item.noteNumber}
                                </p>
                                <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] truncate">
                                  {item.summary}
                                </p>
                                <p className="text-[10px] text-rose-800 dark:text-rose-300 font-semibold">
                                  {item.decision === 'charge_employee'
                                    ? 'Descontar no financeiro'
                                    : 'Devolução exigida ao almoxarifado'}
                                </p>
                              </div>
                              <span className="font-mono-num text-xs font-extrabold text-rose-800 dark:text-rose-300 shrink-0">
                                {formatCurrencyBRL(item.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex justify-end pt-2 border-t border-rose-200/70">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigateTab('materials-notas');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <span>Abrir Almoxarifado</span>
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
    </div>
  );
};
