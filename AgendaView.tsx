import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Calendar as CalendarIcon,
  CalendarPlus,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Edit3,
  ExternalLink,
  FileSignature,
  FileText,
  HardHat,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  PenTool,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  DEFAULT_SERVICE_DURATION_MINUTES,
  EMPLOYEE_ARRIVAL_AFTER_MINUTES,
  EMPLOYEE_ARRIVAL_BEFORE_MINUTES,
  EMPLOYEE_CLIENT_NOSHOW_MINUTES,
  EMPLOYEE_NOSHOW_MINUTES,
  SUPPORT_WHATSAPP_NUMBER,
  buildEmployeeSupportCancellationWhatsappUrl,
  buildSupportCancellationWhatsappUrl,
  buildSupportRescheduleWhatsappUrl,
  buildWhatsappReminderUrl,
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  formatDurationMinutes,
  formatTimeRangeWithDuration,
  getClientInitialInspectionBlock,
  getClientNoShowWindowInfo,
  getEmployeeArrivalWindowInfo,
  getEmployeeNoShowWindowInfo,
  toWhatsappBusinessHref,
} from '../constants';
import {
  getCachedGoogleCalendarToken,
  getCurrentGoogleCalendarUser,
  initGoogleCalendarAuth,
  signInWithGoogleCalendar,
  signOutGoogleCalendar,
  syncAppointmentWithGoogleCalendar,
} from '../googleCalendar';
import { saveMediaBlob } from '../mediaStore';
import { DigitalSignaturePad } from './DigitalSignaturePad';
import { GoogleSignInButton } from './GoogleSignInButton';
import { LiveCameraModal } from './LiveCameraModal';
import { RequestMediaLightbox, RequestMediaThumb } from './MediaViewer';
import {
  CLIENT_AGENDA_FUNCTION_OPTIONS,
  EMPLOYEE_AGENDA_FUNCTION_OPTIONS,
  isClientCategoryAllowed,
  isEmployeeCategoryAllowed,
} from '../utils/agendaPermissions';
import type {
  Appointment,
  AppointmentStatus,
  AppointmentType,
  EmployeeMaterialNote,
  Inspection,
  InspectionScheduleAlteration,
  InspectionSignature,
  MaterialCatalogItem,
  ServiceCatalogItem,
  ServiceRequestMedia,
  UserPublic,
  UserRole,
} from '../types';

interface AgendaViewProps {
  userRole: UserRole;
  currentUserId: string;
  currentUser?: UserPublic;
  appointments: Appointment[];
  users: UserPublic[];
  employees: UserPublic[];
  inspections: Inspection[];
  employeeMaterialNotes?: EmployeeMaterialNote[];
  catalog?: ServiceCatalogItem[];
  preselectedClientId?: string | null;
  onClearPreselectedClient?: () => void;
  onOpenInspection?: (inspectionId: string) => void;
  onRefresh: () => Promise<void>;
}

type CalendarMode = 'mensal' | 'semanal' | 'anual';

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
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

const CUSTOM_CATEGORY_PRESETS = [
  'Compromisso Livre',
  'Reunião',
  'Orçamento',
  'Compra / Entrega',
  'Visita Externa',
  'Manutenção Interna',
  'Lembrete Pessoal',
  'Administrativo',
] as const;

function isCustomApt(apt: Pick<Appointment, 'isCustom' | 'clientId' | 'type'>): boolean {
  return (
    Boolean(apt.isCustom) ||
    !apt.clientId ||
    (apt.type !== 'Vistoria Inicial' &&
      apt.type !== 'Vistoria de Serviço' &&
      apt.type !== 'Serviço Normal' &&
      apt.type !== 'Chamado de Emergência')
  );
}

function canRegisterMaterialCompletion(apt: Appointment): boolean {
  return (
    apt.type === 'Vistoria de Serviço' ||
    apt.type === 'Serviço Normal' ||
    apt.type === 'Chamado de Emergência'
  );
}

function hasArrivalCheckin(apt: Appointment): boolean {
  return Boolean(apt.arrivalCheckinEmployeeSignature && apt.arrivalCheckinPhoto);
}

function isArrivalConfirmed(apt: Appointment): boolean {
  if (apt.status === 'Concluído') return true;
  return Boolean(apt.arrivalEmployeeSignature && apt.arrivalClientSignature);
}

function renderSavedArrivalBox(label: string, sig?: InspectionSignature | null) {
  if (!sig) return null;
  return (
    <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-2 space-y-1">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold text-[#161918] dark:text-[#F8FAF9]">{label}</p>
        {sig.signedAt && (
          <span className="text-[10px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
            {formatDateTimeBR(sig.signedAt)}
          </span>
        )}
      </div>
      {sig.mode === 'draw' ? (
        <img
          src={sig.data}
          alt={label}
          className="h-9 rounded border border-[#EEF2F0] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-1 object-contain"
        />
      ) : (
        <p className="font-serif italic text-xs text-[#161918] dark:text-[#F8FAF9]">{sig.data}</p>
      )}
      <p className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">{sig.signerName}</p>
    </div>
  );
}

function getAptLatestAlteration(
  apt: Appointment,
  linkedInsp?: Inspection | null,
): InspectionScheduleAlteration | null {
  const aptAlts = apt.scheduleAlterations ?? [];
  if (aptAlts.length > 0) return aptAlts[aptAlts.length - 1];
  const inspAlts = linkedInsp?.scheduleAlterations ?? [];
  if (inspAlts.length > 0) return inspAlts[inspAlts.length - 1];
  return null;
}

function buildAppointmentAlterationWhatsappMessage(
  apt: Appointment,
  alt: InspectionScheduleAlteration,
): string {
  const teamText =
    alt.newEmployeeNames.length > 0
      ? `\nFuncionário(s): ${alt.newEmployeeNames.join(', ')}`
      : '';
  const reasonText = alt.reason ? `\nMotivo: ${alt.reason}` : '';
  const protoText = apt.protocol ? ` (${apt.protocol})` : '';
  return `Olá, ${apt.clientName}! Tudo bem?\n\nInformamos que houve uma alteração no seu agendamento de ${apt.type}${protoText} — "${apt.title}":\n• Nova Data: ${formatDateBR(alt.newDate)}\n• Novo Horário: ${alt.newTime}${teamText}${reasonText}\n\nJá registrei minha assinatura digital como Administrador confirmando esta alteração. Por favor, acesse o portal na aba "Agenda" e faça sua assinatura digital confirmando o novo agendamento.`;
}

function renderScheduleAlterationBanner(opts: {
  apt: Appointment;
  linkedInsp?: Inspection | null;
  isAdmin: boolean;
  isClient: boolean;
  isEmployee?: boolean;
  currentUserId?: string;
  compact?: boolean;
  onClientSignClick?: () => void;
  onEmployeeSignClick?: () => void;
}) {
  const {
    apt,
    linkedInsp,
    isAdmin,
    isClient,
    isEmployee = false,
    currentUserId = '',
    compact,
    onClientSignClick,
    onEmployeeSignClick,
  } = opts;
  const latestAlt = getAptLatestAlteration(apt, linkedInsp);
  if (!latestAlt) return null;
  const clientWhatsapp = isAdmin ? apt.clientWhatsapp?.trim() || '' : '';
  const waMsg = buildAppointmentAlterationWhatsappMessage(apt, latestAlt);
  const needsEmpSign = Boolean(latestAlt.requiresEmployeeSignature);
  const pendingClient = !latestAlt.clientSignature;
  const pendingEmp = Boolean(needsEmpSign && !latestAlt.employeeSignature);
  const allAltSigned = !pendingClient && !pendingEmp;
  const canEmpSignAlt =
    isEmployee &&
    pendingEmp &&
    Boolean(
      (!latestAlt.previousEmployeeIds?.length && !latestAlt.newEmployeeIds.length && !apt.assignedEmployeeIds?.length) ||
        latestAlt.previousEmployeeIds?.includes(currentUserId) ||
        latestAlt.newEmployeeIds.includes(currentUserId) ||
        apt.assignedEmployeeIds?.includes(currentUserId),
    );

  return (
    <div
      className={`rounded-lg border-2 p-3 space-y-2.5 ${
        allAltSigned
          ? 'border-emerald-300 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40'
          : 'border-amber-400 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/40'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
          <FileSignature className="h-4 w-4 text-[#047857] dark:text-[#10B981] shrink-0" />
          Alteração de Agendamento
        </span>
        <span
          className={`rounded px-2 py-0.5 text-[10px] font-bold ${
            allAltSigned
              ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
              : 'bg-[#10B981] text-[#161918] border border-[#059669]'
          }`}
        >
          {allAltSigned
            ? needsEmpSign
              ? 'Assinada por Admin, Cliente e Funcionário ✓'
              : 'Assinada pelo Admin e Cliente ✓'
            : pendingClient && pendingEmp
              ? 'Assinada pelo Admin · Aguardando Cliente e Funcionário'
              : pendingEmp
                ? 'Assinada pelo Admin · Aguardando Funcionário'
                : 'Assinada pelo Admin · Aguardando Cliente'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
        <div className="rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-2 space-y-0.5">
          <p className="font-bold text-[#5C6561] dark:text-[#9CA6A1]">Anterior</p>
          <p className="font-mono-num text-[#262B29] dark:text-[#D5DDD9]">
            {formatDateBR(latestAlt.previousDate)}
            {latestAlt.previousTime ? ` às ${latestAlt.previousTime}` : ''}
          </p>
          <p className="text-[#4B5450] dark:text-[#BCC7C2]">
            Técnico(s):{' '}
            {latestAlt.previousEmployeeNames?.length
              ? latestAlt.previousEmployeeNames.join(', ')
              : 'Nenhum definido'}
          </p>
        </div>
        <div className="rounded border border-[#161918]/30 dark:border-[#10B981]/40 bg-[#FFFFFF] dark:bg-[#1D2220] p-2 space-y-0.5">
          <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">Novo Agendamento</p>
          <p className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
            {formatDateBR(latestAlt.newDate)} às {latestAlt.newTime}
          </p>
          <p className="text-[#222725] dark:text-[#EEF2F0]">
            Técnico(s):{' '}
            <strong>
              {latestAlt.newEmployeeNames.length > 0
                ? formatTeamWithPhones(
                    latestAlt.newEmployeeNames,
                    latestAlt.newEmployeePhones,
                  )
                : 'Nenhum definido'}
            </strong>
            {latestAlt.newEmployeeNames.length > 1 &&
              latestAlt.newSignatureEmployeeName &&
              ` · Assina: ${latestAlt.newSignatureEmployeeName}`}
          </p>
          {latestAlt.reason && (
            <p className="text-[#4B5450] dark:text-[#BCC7C2]">Motivo: {latestAlt.reason}</p>
          )}
        </div>
      </div>

      {!compact && (
        <div
          className={`grid grid-cols-1 gap-2 ${
            needsEmpSign ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
          }`}
        >
          {renderSavedArrivalBox('Assinatura Admin (Alteração)', latestAlt.adminSignature)}
          {latestAlt.clientSignature ? (
            renderSavedArrivalBox('Assinatura Cliente (Alteração)', latestAlt.clientSignature)
          ) : (
            <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5 flex flex-col justify-between gap-2 text-[11px]">
              <p className="font-bold text-amber-900 dark:text-amber-200">Assinatura do Cliente</p>
              <p className="text-[#4B5450] dark:text-[#BCC7C2]">
                {isAdmin
                  ? 'Envie o aviso pelo WhatsApp Business para o cliente entrar na Agenda e assinar.'
                  : isClient
                    ? 'Assine confirmando a alteração de data, horário e funcionário.'
                    : 'Aguardando assinatura do cliente.'}
              </p>
            </div>
          )}
          {needsEmpSign && (
            latestAlt.employeeSignature ? (
              renderSavedArrivalBox('Assinatura Funcionário (Alteração)', latestAlt.employeeSignature)
            ) : (
              <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5 space-y-1 text-[11px]">
                <p className="font-bold text-amber-900 dark:text-amber-200">Assinatura do Funcionário</p>
                <p className="text-[#4B5450] dark:text-[#BCC7C2]">
                  {canEmpSignAlt
                    ? 'Você já havia registrado chegada/recebimento no local — assine confirmando esta alteração.'
                    : 'Aguardando assinatura do funcionário.'}
                </p>
              </div>
            )
          )}
        </div>
      )}

      {isAdmin && !latestAlt.clientSignature && (
        clientWhatsapp ? (
          <a
            href={toWhatsappBusinessHref(clientWhatsapp, waMsg)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-[#25D366] px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#1EB958] transition"
          >
            <MessageCircle className="h-4 w-4" />
            <span>Pedir Assinatura via WhatsApp Business ({clientWhatsapp})</span>
          </a>
        ) : (
          <p className="text-[11px] font-medium text-rose-700 dark:text-rose-400">
            Cliente sem número de WhatsApp cadastrado.
          </p>
        )
      )}

      {isAdmin && latestAlt.clientSignature && clientWhatsapp && !compact && (
        <div className="flex justify-end">
          <a
            href={toWhatsappBusinessHref(
              clientWhatsapp,
              `Olá, ${apt.clientName}! Confirmamos sua assinatura na alteração do agendamento "${apt.title}" para ${formatDateBR(latestAlt.newDate)} às ${latestAlt.newTime}.`,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/45"
          >
            <MessageCircle className="h-3.5 w-3.5 text-[#25D366]" />
            WhatsApp Business ({clientWhatsapp})
          </a>
        </div>
      )}

      {isClient && !latestAlt.clientSignature && onClientSignClick && (
        <button
          type="button"
          onClick={onClientSignClick}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
        >
          <PenTool className="h-3.5 w-3.5 text-[#10B981]" />
          Assinar e Confirmar Alteração
        </button>
      )}

      {canEmpSignAlt && onEmployeeSignClick && (
        <button
          type="button"
          onClick={onEmployeeSignClick}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
        >
          <PenTool className="h-3.5 w-3.5 text-[#10B981]" />
          Assinar Alteração (Funcionário no Local)
        </button>
      )}
    </div>
  );
}

function renderPendingCancellationBanner(opts: {
  apt: Appointment;
  isAdmin: boolean;
  isClient: boolean;
  isEmployee: boolean;
  currentUserId: string;
  compact?: boolean;
  onSignClick?: () => void;
  onFinalizeNoClientClick?: () => void;
}) {
  const {
    apt,
    isAdmin,
    isClient,
    isEmployee,
    currentUserId,
    compact,
    onSignClick,
    onFinalizeNoClientClick,
  } = opts;
  if (!apt.cancellationPending || !apt.cancellationAdminSignature || apt.status === 'Cancelado') {
    return null;
  }
  const requiresEmp = Boolean(apt.cancellationRequiresEmployeeSignature);
  const clientSigned = Boolean(apt.cancellationClientSignature);
  const empSigned = Boolean(apt.cancellationEmployeeSignature);
  const canEmpSign =
    isEmployee &&
    requiresEmp &&
    !empSigned &&
    (!apt.assignedEmployeeIds?.length || apt.assignedEmployeeIds.includes(currentUserId));
  const clientWhatsapp = isAdmin ? apt.clientWhatsapp?.trim() || '' : '';

  return (
    <div className="rounded-lg border-2 border-rose-400 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/40 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-900 dark:text-rose-200">
          <Ban className="h-4 w-4 shrink-0" />
          Cancelamento Iniciado — Aguardando Assinaturas
        </span>
        <span className="rounded bg-rose-700 px-2 py-0.5 text-[10px] font-bold text-white">
          {requiresEmp && !clientSigned && !empSigned
            ? 'Aguardando Cliente e Funcionário'
            : !clientSigned
              ? 'Aguardando Cliente'
              : 'Aguardando Funcionário'}
        </span>
      </div>

      <p className="text-[11px] text-rose-950 dark:text-rose-300 bg-[#FFFFFF] dark:bg-[#1D2220] rounded border border-rose-200 dark:border-rose-900/60 px-2.5 py-1.5">
        <strong>Motivo:</strong> {apt.cancellationReason || 'Cancelamento solicitado.'}
      </p>

      {!compact && (
        <div
          className={`grid grid-cols-1 gap-2 ${
            requiresEmp ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
          }`}
        >
          {renderSavedArrivalBox('Assinatura Admin (Cancelamento)', apt.cancellationAdminSignature)}
          {apt.cancellationClientSignature ? (
            renderSavedArrivalBox('Assinatura Cliente (Cancelamento)', apt.cancellationClientSignature)
          ) : (
            <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5 space-y-1 text-[11px]">
              <p className="font-bold text-amber-900 dark:text-amber-200">Assinatura do Cliente</p>
              <p className="text-[#4B5450] dark:text-[#BCC7C2]">
                {isClient
                  ? 'Assine abaixo para confirmar o cancelamento.'
                  : 'Aguardando assinatura do cliente.'}
              </p>
            </div>
          )}
          {requiresEmp && (
            apt.cancellationEmployeeSignature ? (
              renderSavedArrivalBox(
                'Assinatura Funcionário (Cancelamento)',
                apt.cancellationEmployeeSignature,
              )
            ) : (
              <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5 space-y-1 text-[11px]">
                <p className="font-bold text-amber-900 dark:text-amber-200">Assinatura do Funcionário</p>
                <p className="text-[#4B5450] dark:text-[#BCC7C2]">
                  {canEmpSign
                    ? 'Como você já registrou chegada/recebimento no local, assine confirmando o cancelamento.'
                    : 'Aguardando assinatura do funcionário no local.'}
                </p>
              </div>
            )
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {isClient && !clientSigned && onSignClick && (
          <button
            type="button"
            onClick={onSignClick}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-800 cursor-pointer"
          >
            <PenTool className="h-3.5 w-3.5" />
            Assinar e Confirmar Cancelamento
          </button>
        )}
        {canEmpSign && onSignClick && (
          <button
            type="button"
            onClick={onSignClick}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-800 cursor-pointer"
          >
            <PenTool className="h-3.5 w-3.5" />
            Assinar Cancelamento (Funcionário)
          </button>
        )}
        {isAdmin && !clientSigned && clientWhatsapp && (
          <a
            href={toWhatsappBusinessHref(
              clientWhatsapp,
              `Olá, ${apt.clientName}! Assinei como Administrador o cancelamento de "${apt.title}" (${formatDateBR(apt.date)} às ${apt.time}). Acesse sua Agenda no aplicativo para assinar e concluir.`,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1EB958]"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            Cobrar Assinatura no WhatsApp Business
          </a>
        )}
        {isAdmin && onFinalizeNoClientClick && (
          <button
            type="button"
            onClick={onFinalizeNoClientClick}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-rose-800 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/40 cursor-pointer"
          >
            Concluir sem Assinatura (Provas WhatsApp Business)
          </button>
        )}
      </div>
    </div>
  );
}

function renderAppointmentTimeLog(apt: Appointment, linkedInsp?: Inspection | null) {
  const checkinAt = apt.arrivalCheckinAt || apt.arrivalCheckinEmployeeSignature?.signedAt;
  const arrivedAt = apt.arrivalRequestedAt || apt.arrivalEmployeeSignature?.signedAt;
  const enteredAt = apt.startedAt || apt.arrivalClientSignature?.signedAt;
  const cancelledAt = apt.cancelledAt;
  const inspConcludedAt =
    linkedInsp?.concludedAt ||
    linkedInsp?.adminSignature?.signedAt ||
    (linkedInsp?.status === 'Assinada' ? linkedInsp.signature?.signedAt : undefined);
  const completedAt = apt.completedAt;

  if (!checkinAt && !arrivedAt && !enteredAt && !cancelledAt && !inspConcludedAt && !completedAt) {
    return null;
  }

  return (
    <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/90 dark:bg-[#262B29]/90 px-2.5 py-2 text-[11px] text-[#262B29] dark:text-[#D5DDD9] space-y-1">
      <p className="font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1">
        <Clock className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
        Registro de Horários
      </p>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono-num">
        {checkinAt && (
          <span>
            <strong>Chegou no local:</strong> {formatDateTimeBR(checkinAt)}
          </span>
        )}
        {arrivedAt && (
          <span>
            <strong>Recebido no local (Técnico):</strong> {formatDateTimeBR(arrivedAt)}
          </span>
        )}
        {enteredAt && (
          <span>
            <strong>Entrou no imóvel:</strong> {formatDateTimeBR(enteredAt)}
          </span>
        )}
        {cancelledAt && (
          <span className="text-red-700 dark:text-red-400">
            <strong>Cancelou em:</strong> {formatDateTimeBR(cancelledAt)}
            {apt.cancelledByName ? ` (${apt.cancelledByName})` : ''}
          </span>
        )}
        {inspConcludedAt && (
          <span className="text-emerald-800 dark:text-emerald-300">
            <strong>Vistoria encerrou em:</strong> {formatDateTimeBR(inspConcludedAt)}
          </span>
        )}
        {completedAt && (!inspConcludedAt || completedAt !== inspConcludedAt) && (
          <span className="text-emerald-800 dark:text-emerald-300">
            <strong>Atendimento encerrou em:</strong> {formatDateTimeBR(completedAt)}
          </span>
        )}
      </div>
    </div>
  );
}

export const AgendaView: React.FC<AgendaViewProps> = ({
  userRole,
  currentUserId,
  currentUser,
  appointments,
  users,
  employees,
  inspections,
  employeeMaterialNotes = [],
  catalog = [],
  preselectedClientId,
  onClearPreselectedClient,
  onOpenInspection,
  onRefresh,
}) => {
  const isAdmin = userRole === 'admin';
  const isEmployee = userRole === 'employee';
  const isClient = userRole === 'client';
  const isStaff = isAdmin || isEmployee;
  const currentClientUser = isClient
    ? currentUser || users.find((u) => u.id === currentUserId)
    : undefined;
  const currentEmployeeUser = isEmployee
    ? currentUser || employees.find((e) => e.id === currentUserId)
    : undefined;
  const currentEmployeeName =
    currentEmployeeUser?.name ||
    employees.find((e) => e.id === currentUserId)?.name ||
    'Técnico Fabik Premium';

  const availableNonAdminCategoryOptions = useMemo(
    () => (isEmployee ? EMPLOYEE_AGENDA_FUNCTION_OPTIONS : CLIENT_AGENDA_FUNCTION_OPTIONS),
    [isEmployee],
  );
  const canCreateAppointment = true;

  const isAssignedEmployeeForApt = (apt: Appointment): boolean => {
    if (!isEmployee) return false;
    return !apt.assignedEmployeeIds?.length || apt.assignedEmployeeIds.includes(currentUserId);
  };

  const isBlockedByArrivalForEmployee = (apt: Appointment): boolean =>
    !isCustomApt(apt) &&
    isEmployee &&
    (apt.status === 'Agendado' || apt.status === 'Em Andamento') &&
    !isArrivalConfirmed(apt);

  const isOwnCustomApt = (apt: Appointment): boolean =>
    isCustomApt(apt) && (isAdmin || apt.createdByUserId === currentUserId);

  const getClientNotesForAppointment = (apt: Appointment): EmployeeMaterialNote[] => {
    if (!canRegisterMaterialCompletion(apt)) return [];
    return employeeMaterialNotes.filter((n) => {
      if (n.status === 'Cancelada pelo Admin' || n.financialDecision === 'cancelled') return false;
      if (n.usageScope !== 'Cliente / Obra' && !n.clientId) return false;
      if (n.appointmentId && n.appointmentId === apt.id) return true;
      if (apt.serviceRequestId && n.serviceRequestId === apt.serviceRequestId) return true;
      if (apt.inspectionId && n.inspectionId === apt.inspectionId) return true;
      if (!n.appointmentId && !n.serviceRequestId && !n.inspectionId && n.clientId === apt.clientId) {
        return true;
      }
      return false;
    });
  };

  const canUserGiveMaterialNote = (apt: Appointment): boolean => {
    if (!canRegisterMaterialCompletion(apt)) return false;
    if (isBlockedByArrivalForEmployee(apt)) return false;
    if (isEmployee) {
      return (
        !apt.assignedEmployeeIds?.length ||
        apt.assignedEmployeeIds.includes(currentUserId)
      );
    }
    if (isAdmin) {
      return (
        apt.type !== 'Vistoria de Serviço' &&
        (!apt.assignedEmployeeIds || apt.assignedEmployeeIds.length === 0)
      );
    }
    return false;
  };

  const isInspectionType = (type: AppointmentType) =>
    type === 'Vistoria Inicial' || type === 'Vistoria de Serviço';

  const isInspectionApt = (apt: Appointment) => isInspectionType(apt.type);

  const [mode, setMode] = useState<CalendarMode>('mensal');
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [selectedDay, setSelectedDay] = useState<string>(() => toIsoDate(new Date()));
  const [expandedCancelIds, setExpandedCancelIds] = useState<Set<string>>(() => new Set());
  const [expandedWeekAptIds, setExpandedWeekAptIds] = useState<Set<string>>(() => new Set());
  const [expandedListAptIds, setExpandedListAptIds] = useState<Set<string>>(() => new Set());
  const [listStatusFilter, setListStatusFilter] = useState<'Todos' | AppointmentStatus>('Todos');

  const toggleSetId = (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    id: string,
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const initialPreselectedClient = preselectedClientId
    ? users.find((u) => u.id === preselectedClientId)
    : undefined;
  const initialPreselectedInsp = preselectedClientId
    ? inspections.find((i) => i.clientId === preselectedClientId)
    : undefined;

  const [editingApt, setEditingApt] = useState<Appointment | null>(null);
  const [showForm, setShowForm] = useState<boolean>(() => Boolean(preselectedClientId && isAdmin));

  // Form state (Admin only)
  const [formMode, setFormMode] = useState<'free' | 'client'>(() =>
    preselectedClientId ? 'client' : 'free',
  );
  const [formClientId, setFormClientId] = useState<string>(
    preselectedClientId || '',
  );
  const [formCustomContactName, setFormCustomContactName] = useState<string>('');
  const [formCustomContactWhatsapp, setFormCustomContactWhatsapp] = useState<string>('');
  const [formType, setFormType] = useState<AppointmentType>(() =>
    preselectedClientId ? 'Vistoria Inicial' : 'Compromisso Livre',
  );
  const [formTitle, setFormTitle] = useState<string>(() =>
    initialPreselectedClient
      ? `Vistoria Inicial — ${initialPreselectedClient.name}`
      : '',
  );
  const [formDate, setFormDate] = useState(() => toIsoDate(new Date()));
  const [formTime, setFormTime] = useState('10:00');
  const [formDurationMinutes, setFormDurationMinutes] = useState<string>('60');
  const [formAddress, setFormAddress] = useState<string>(
    () => initialPreselectedClient?.address || '',
  );
  const [formProtocol, setFormProtocol] = useState<string>(
    () => initialPreselectedInsp?.protocol || '',
  );
  const [formStatus, setFormStatus] = useState<AppointmentStatus>('Agendado');
  const [formNotes, setFormNotes] = useState('');
  const [formEmployeeIds, setFormEmployeeIds] = useState<string[]>([]);
  const [formSignatureEmployeeId, setFormSignatureEmployeeId] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [alterReason, setAlterReason] = useState('');
  const [alterSubmitting, setAlterSubmitting] = useState(false);
  const [alterSavedResult, setAlterSavedResult] = useState<Appointment | null>(null);
  const [signingAlterationApt, setSigningAlterationApt] = useState<Appointment | null>(null);
  const [alterClientSigning, setAlterClientSigning] = useState(false);

  // Google Calendar (Google Agenda) Auth & Sync
  const [gcalUserEmail, setGcalUserEmail] = useState<string | null>(
    () => getCurrentGoogleCalendarUser()?.email ?? null,
  );
  const [gcalToken, setGcalToken] = useState<string | null>(() =>
    getCachedGoogleCalendarToken(),
  );
  const [gcalLoggingIn, setGcalLoggingIn] = useState(false);
  const [gcalSyncing, setGcalSyncing] = useState(false);
  const [gcalModalApt, setGcalModalApt] = useState<Appointment | null>(null);
  const [gcalModalError, setGcalModalError] = useState<string | null>(null);
  const [formMarkGoogleCalendar, setFormMarkGoogleCalendar] = useState(false);

  useEffect(() => {
    const unsub = initGoogleCalendarAuth((user, token) => {
      setGcalUserEmail(user?.email ?? null);
      setGcalToken(token);
    });
    return unsub;
  }, []);

  // Catálogo de materiais + Baixa com Nota e 2 Assinaturas Digitais
  const [materialCatalog, setMaterialCatalog] = useState<MaterialCatalogItem[]>([]);
  const [completingApt, setCompletingApt] = useState<Appointment | null>(null);
  const [matSearchQuery, setMatSearchQuery] = useState('');
  const [selectedMatId, setSelectedMatId] = useState<string>('');
  const [selectedMatQty, setSelectedMatQty] = useState<string>('1');
  const [usedMaterials, setUsedMaterials] = useState<Array<{ materialId: string; quantity: number }>>([]);
  const [completionNotes, setCompletionNotes] = useState<string>('');
  const [empSignature, setEmpSignature] = useState<InspectionSignature | null>(null);
  const [cliSignature, setCliSignature] = useState<InspectionSignature | null>(null);
  const [activeSigStep, setActiveSigStep] = useState<'employee' | 'client' | null>('employee');
  const [completingSaving, setCompletingSaving] = useState(false);
  const [completingError, setCompletingError] = useState<string | null>(null);
  const [viewingReceiptApt, setViewingReceiptApt] = useState<Appointment | null>(null);

  // Confirmação de Chegada no Local (Etapa 1: Cheguei no Local | Etapa 2: Fui Recebido no Local)
  const [checkinArrivalApt, setCheckinArrivalApt] = useState<Appointment | null>(null);
  const [checkinPhoto, setCheckinPhoto] = useState<ServiceRequestMedia | null>(null);
  const [showCheckinCamera, setShowCheckinCamera] = useState(false);
  const [startingArrivalApt, setStartingArrivalApt] = useState<Appointment | null>(null);
  const [clientConfirmingArrivalApt, setClientConfirmingArrivalApt] =
    useState<Appointment | null>(null);
  const [arrivalSubmitting, setArrivalSubmitting] = useState(false);

  // Aba principal (Agenda Ativa vs Cancelamentos)
  const [agendaSectionTab, setAgendaSectionTab] = useState<'agenda' | 'cancelamentos'>('agenda');

  // Cancelamento em campo (Funcionário: ausência ou cliente não quis, com justificativa + foto ao vivo / Admin)
  const [cancellingApt, setCancellingApt] = useState<Appointment | null>(null);
  const [cancelReasonType, setCancelReasonType] = useState<'client_absent' | 'client_declined' | 'other'>('client_absent');
  const [cancelReasonText, setCancelReasonText] = useState('');
  const [cancelDoorPhoto, setCancelDoorPhoto] = useState<ServiceRequestMedia | null>(null);
  const [showCancelDoorCamera, setShowCancelDoorCamera] = useState(false);
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [signingCancelApt, setSigningCancelApt] = useState<Appointment | null>(null);
  const [signingCancelSubmitting, setSigningCancelSubmitting] = useState(false);
  const [finalizeNoClientApt, setFinalizeNoClientApt] = useState<Appointment | null>(null);
  const [finalizeNoClientNotes, setFinalizeNoClientNotes] = useState('');
  const [finalizeNoClientSubmitting, setFinalizeNoClientSubmitting] = useState(false);

  // Confirmação de Materiais para o Cliente (notas separadas no Almoxarifado)
  const [confirmMaterialsApt, setConfirmMaterialsApt] = useState<Appointment | null>(null);
  const [confirmingDeliveryNoteId, setConfirmingDeliveryNoteId] = useState<string | null>(null);
  const [confirmingClientReceiptNoteId, setConfirmingClientReceiptNoteId] = useState<string | null>(null);
  const [materialConfirmSubmitting, setMaterialConfirmSubmitting] = useState(false);
  const [materialLightboxMedia, setMaterialLightboxMedia] = useState<ServiceRequestMedia | null>(null);

  // Cancelamento após 20 min sem assinatura do funcionário + Renovação de agendamento cancelado
  const [nowMs, setNowMs] = useState(() => Date.now());
  const autoExpiredRefreshIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const newlyExpired = appointments.filter((apt) => {
      if (
        isCustomApt(apt) ||
        apt.status !== 'Agendado' ||
        apt.clientOutOfPlan ||
        hasArrivalCheckin(apt) ||
        apt.arrivalPending ||
        apt.arrivalEmployeeSignature ||
        apt.arrivalClientSignature
      ) {
        return false;
      }
      if (autoExpiredRefreshIdsRef.current.has(apt.id)) return false;
      return getEmployeeArrivalWindowInfo(apt.date, apt.time, nowMs).phase === 'expired';
    });
    if (newlyExpired.length === 0) return;
    for (const apt of newlyExpired) {
      autoExpiredRefreshIdsRef.current.add(apt.id);
    }
    void onRefresh();
  }, [appointments, nowMs, onRefresh]);
  const [clientNoShowCancelApt, setClientNoShowCancelApt] = useState<Appointment | null>(null);
  const [noShowCancelNotes, setNoShowCancelNotes] = useState('');
  const [postponingApt, setPostponingApt] = useState<Appointment | null>(null);
  const [postponeNotes, setPostponeNotes] = useState('');
  const [renewingApt, setRenewingApt] = useState<Appointment | null>(null);
  const [renewAptNotes, setRenewAptNotes] = useState('');
  const [clientActionSubmitting, setClientActionSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<MaterialCatalogItem[]>('/api/material-catalog')
      .then((list) => {
        if (!active) return;
        setMaterialCatalog(list || []);
        if (list && list.length > 0) {
          setSelectedMatId((prev) => prev || list[0].id);
        }
      })
      .catch(() => {
        // Silencioso
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredMaterialCatalog = useMemo(() => {
    const q = matSearchQuery.trim().toLowerCase();
    if (!q) return materialCatalog;
    return materialCatalog.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.unit.toLowerCase().includes(q),
    );
  }, [materialCatalog, matSearchQuery]);

  useEffect(() => {
    if (preselectedClientId && isAdmin) {
      const client = users.find((u) => u.id === preselectedClientId);
      const clientInsp = inspections.find((i) => i.clientId === preselectedClientId);
      setEditingApt(null);
      setFormMode('client');
      setFormClientId(preselectedClientId);
      setFormCustomContactName('');
      setFormCustomContactWhatsapp('');
      setFormType('Vistoria Inicial');
      setFormTitle(client ? `Vistoria Inicial — ${client.name}` : 'Vistoria Inicial');
      setFormAddress(client?.address || '');
      setFormProtocol(clientInsp?.protocol || '');
      setFormDurationMinutes('60');
      setFormStatus('Agendado');
      setFormNotes('');
      setFormEmployeeIds([]);
      setFormSignatureEmployeeId('');
      setError(null);
      setShowForm(true);
    }
  }, [preselectedClientId, isAdmin, users, inspections]);

  const selectedFormClient = useMemo(
    () => users.find((u) => u.id === formClientId) || null,
    [users, formClientId],
  );

  const createInitialBlock = useMemo(() => {
    if (formMode !== 'client' && !editingApt) {
      return { blocked: false, status: null, reason: '' as string };
    }
    if (!editingApt && formType === 'Vistoria Inicial' && formClientId) {
      return getClientInitialInspectionBlock(formClientId, inspections, appointments);
    }
    if (
      editingApt &&
      !isCustomApt(editingApt) &&
      formType === 'Vistoria Inicial' &&
      editingApt.type !== 'Vistoria Inicial' &&
      editingApt.clientId
    ) {
      return getClientInitialInspectionBlock(editingApt.clientId, inspections, appointments);
    }
    return { blocked: false, status: null, reason: '' as string };
  }, [formMode, editingApt, formType, formClientId, inspections, appointments]);

  const toggleFormEmployee = (empId: string) => {
    setFormEmployeeIds((prev) => {
      const next = prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId];
      setFormSignatureEmployeeId((currSig) => {
        if (next.length === 0) return '';
        if (next.length === 1) return next[0];
        return currSig && next.includes(currSig) ? currSig : next[0];
      });
      return next;
    });
  };

  // Compromissos nas próximas 1h30
  const upcoming90Min = useMemo(() => {
    const now = Date.now();
    return appointments.filter((apt) => {
      if (apt.status !== 'Agendado') return false;
      const dt = new Date(`${apt.date}T${apt.time}:00`);
      if (Number.isNaN(dt.getTime())) return false;
      const diffMin = (dt.getTime() - now) / 60000;
      return diffMin >= -5 && diffMin <= 90;
    });
  }, [appointments]);

  const openCreateModal = (clientId?: string, dateStr?: string) => {
    const startAsClient = Boolean(clientId && isAdmin);
    const cid = startAsClient ? clientId || '' : '';
    const client = cid ? users.find((u) => u.id === cid) : undefined;
    const clientInsp = cid ? inspections.find((i) => i.clientId === cid) : undefined;
    const defaultNonAdminType = isEmployee
      ? 'Lembrete Pessoal'
      : availableNonAdminCategoryOptions[0]?.category || 'Acompanhamento de Serviço';
    setEditingApt(null);
    setFormMode(startAsClient ? 'client' : 'free');
    setFormClientId(cid);
    setFormCustomContactName('');
    setFormCustomContactWhatsapp('');
    setFormType(
      startAsClient
        ? 'Vistoria Inicial'
        : isAdmin
          ? 'Compromisso Livre'
          : defaultNonAdminType,
    );
    setFormTitle(
      startAsClient
        ? client
          ? `Vistoria Inicial — ${client.name}`
          : 'Vistoria Inicial'
        : '',
    );
    setFormDate(dateStr || selectedDay || toIsoDate(new Date()));
    setFormTime('10:00');
    setFormDurationMinutes('60');
    setFormAddress(
      client?.address || (isClient ? currentClientUser?.address || '' : ''),
    );
    setFormProtocol(clientInsp?.protocol || '');
    setFormStatus('Agendado');
    setFormNotes('');
    setFormEmployeeIds([]);
    setFormSignatureEmployeeId('');
    setFormMarkGoogleCalendar(false);
    setError(null);
    setShowForm(true);
  };

  const handleSwitchCreateMode = (nextMode: 'free' | 'client') => {
    if (!isAdmin) return;
    setError(null);
    setFormMode(nextMode);
    if (nextMode === 'client') {
      const cid = formClientId || users[0]?.id || '';
      const client = users.find((u) => u.id === cid);
      const insp = inspections.find((i) => i.clientId === cid);
      setFormClientId(cid);
      setFormType('Vistoria Inicial');
      if (!formTitle.trim() || formTitle === 'Compromisso Livre') {
        setFormTitle(client ? `Vistoria Inicial — ${client.name}` : 'Vistoria Inicial');
      }
      if (client) {
        setFormAddress(client.address);
      }
      setFormProtocol(insp?.protocol || '');
      setFormStatus('Agendado');
    } else {
      setFormType('Compromisso Livre');
      if (formTitle.startsWith('Vistoria Inicial')) {
        setFormTitle('');
      }
    }
  };

  const openEditModal = (apt: Appointment) => {
    if (isBlockedByArrivalForEmployee(apt)) {
      setFeedback(
        'Confirme e assine a chegada no local (Funcionário + Cliente) antes de alterar observações ou status. O Suporte via WhatsApp Business continua liberado.',
      );
      return;
    }
    const custom = isCustomApt(apt);
    setEditingApt(apt);
    setFormMode(custom ? 'free' : 'client');
    setFormClientId(apt.clientId);
    setFormCustomContactName(
      !apt.clientId &&
        !apt.clientName.startsWith('Compromisso Livre') &&
        !apt.clientName.startsWith('Compromisso Pessoal')
        ? apt.clientName
        : '',
    );
    setFormCustomContactWhatsapp(!apt.clientId ? apt.clientWhatsapp || '' : '');
    setFormType(apt.type);
    setFormTitle(apt.title);
    setFormDate(apt.date);
    setFormTime(apt.time);
    setFormDurationMinutes(
      String(apt.durationMinutes ?? DEFAULT_SERVICE_DURATION_MINUTES),
    );
    setFormAddress(apt.address);
    setFormProtocol(apt.protocol);
    setFormStatus(apt.status);
    setFormNotes(apt.notes);
    setFormEmployeeIds(apt.assignedEmployeeIds ?? []);
    setFormSignatureEmployeeId(apt.signatureEmployeeId || apt.assignedEmployeeIds?.[0] || '');
    setFormMarkGoogleCalendar(false);
    setAlterReason('');
    setAlterSavedResult(null);
    setError(null);
    setShowForm(true);
  };

  const handleClientChange = (cid: string) => {
    setFormClientId(cid);
    const client = users.find((u) => u.id === cid);
    const insp = inspections.find((i) => i.clientId === cid);
    if (client) {
      setFormAddress(client.address);
      if (formMode === 'client' && (!formTitle || formTitle.startsWith('Vistoria'))) {
        setFormTitle(`Vistoria Inicial — ${client.name}`);
      }
      setFormProtocol(insp?.protocol || '');
    } else {
      setFormProtocol('');
    }
  };

  const handleConnectGoogle = async () => {
    setGcalLoggingIn(true);
    setGcalModalError(null);
    setError(null);
    try {
      const res = await signInWithGoogleCalendar();
      setGcalToken(res.accessToken);
      setGcalUserEmail(res.user.email ?? null);
      setFeedback(
        `Conta Google (${res.user.email || 'conectada'}) vinculada para marcar agendamentos no Google Agenda!`,
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Não foi possível conectar ao Google Agenda.';
      setGcalModalError(msg);
      if (!gcalModalApt) {
        setError(msg);
      }
    } finally {
      setGcalLoggingIn(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    await signOutGoogleCalendar();
    setGcalToken(null);
    setGcalUserEmail(null);
    setFeedback('Conta Google desconectada.');
  };

  const openGoogleCalendarModal = (apt: Appointment) => {
    setGcalModalError(null);
    setGcalModalApt(apt);
  };

  const handleConfirmGoogleCalendarSync = async () => {
    if (!gcalModalApt) return;
    const activeToken = gcalToken || getCachedGoogleCalendarToken();
    if (!activeToken) {
      setGcalModalError('Conecte sua conta Google clicando em "Entrar com Google" abaixo.');
      return;
    }
    setGcalSyncing(true);
    setGcalModalError(null);
    try {
      const existingSync = gcalModalApt.googleCalendarSyncByUserId?.[currentUserId];
      const synced = await syncAppointmentWithGoogleCalendar({
        appointment: gcalModalApt,
        accessToken: activeToken,
        existingEventId: existingSync?.eventId,
      });
      await apiFetch<Appointment>(`/api/appointments/${gcalModalApt.id}/google-calendar-sync`, {
        method: 'POST',
        body: JSON.stringify({
          eventId: synced.eventId,
          htmlLink: synced.htmlLink,
          accountEmail: gcalUserEmail || getCurrentGoogleCalendarUser()?.email || '',
        }),
      });
      await onRefresh();
      const titleCopy = gcalModalApt.title;
      setGcalModalApt(null);
      setFeedback(
        synced.updated
          ? `Evento "${titleCopy}" atualizado no seu Google Agenda!`
          : `Agendamento "${titleCopy}" marcado no seu Google Agenda com sucesso!`,
      );
    } catch (err) {
      setGcalModalError(
        err instanceof Error ? err.message : 'Erro ao marcar agendamento no Google Agenda.',
      );
    } finally {
      setGcalSyncing(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const isClientMode =
      isAdmin && (!editingApt ? formMode === 'client' : !isCustomApt(editingApt));
    if (isClientMode && createInitialBlock.blocked) {
      setError(createInitialBlock.reason);
      return;
    }
    if (!formTitle.trim()) {
      setError('Informe o título ou assunto do agendamento.');
      return;
    }
    if (!isAdmin) {
      if (isEmployee) {
        if (
          (!editingApt || isOwnCustomApt(editingApt)) &&
          !isEmployeeCategoryAllowed(formType)
        ) {
          setError(
            'Colaboradores não podem agendar serviços, atendimentos ou vistorias — somente Lembrete Pessoal.',
          );
          return;
        }
      } else if (isClient) {
        if (
          (!editingApt || isOwnCustomApt(editingApt)) &&
          !isClientCategoryAllowed(formType)
        ) {
          setError('Selecione uma das funções disponíveis para o perfil de Cliente.');
          return;
        }
      }
    }
    if (isAdmin && isClientMode && !formClientId) {
      setError('Selecione um cliente cadastrado ou mude para "Agendamento Livre".');
      return;
    }
    if (
      !editingApt &&
      isAdmin &&
      isClientMode &&
      formType === 'Vistoria de Serviço' &&
      employees.length > 0 &&
      formEmployeeIds.length === 0
    ) {
      setError('Selecione pelo menos 1 funcionário para realizar a Vistoria de Serviço.');
      return;
    }
    const parsedDur = Number(formDurationMinutes);
    if (
      (isAdmin || !editingApt || isOwnCustomApt(editingApt)) &&
      (!Number.isFinite(parsedDur) || parsedDur < 15 || parsedDur > 1440)
    ) {
      setError('Informe uma duração válida entre 15 e 1440 minutos.');
      return;
    }

    // Se pediu para marcar no Google Agenda ao cadastrar, obtém o token imediatamente no gesto de clique antes dos awaits
    let activeGoogleToken =
      !editingApt && formMarkGoogleCalendar
        ? gcalToken || getCachedGoogleCalendarToken()
        : null;
    let activeGoogleEmail = gcalUserEmail || getCurrentGoogleCalendarUser()?.email || '';
    let gcalConnectError: string | null = null;
    if (!editingApt && formMarkGoogleCalendar && !activeGoogleToken) {
      try {
        const authRes = await signInWithGoogleCalendar();
        activeGoogleToken = authRes.accessToken;
        activeGoogleEmail = authRes.user.email ?? '';
        setGcalToken(authRes.accessToken);
        setGcalUserEmail(authRes.user.email ?? null);
      } catch (authErr) {
        gcalConnectError =
          authErr instanceof Error
            ? authErr.message
            : 'Não foi possível autorizar o Google Agenda.';
      }
    }

    setSaving(true);
    try {
      const safeDuration =
        Number.isFinite(parsedDur) && parsedDur >= 15
          ? Math.round(parsedDur)
          : DEFAULT_SERVICE_DURATION_MINUTES;
      if (editingApt) {
        const editingOwnCustom = isOwnCustomApt(editingApt);
        if (editingOwnCustom) {
          const endpoint = isAdmin
            ? `/api/admin/appointments/${editingApt.id}`
            : `/api/custom-appointments/${editingApt.id}`;
          await apiFetch(endpoint, {
            method: 'PUT',
            body: JSON.stringify(
              isAdmin
                ? {
                    clientId: formClientId,
                    clientName: formClientId
                      ? undefined
                      : formCustomContactName.trim() || 'Compromisso Livre (Admin)',
                    clientWhatsapp: formClientId ? undefined : formCustomContactWhatsapp.trim(),
                    type: formType.trim() || 'Compromisso Livre',
                    title: formTitle.trim(),
                    date: formDate,
                    time: formTime,
                    durationMinutes: safeDuration,
                    address: formAddress.trim(),
                    protocol: formProtocol.trim(),
                    status: formStatus,
                    notes: formNotes,
                    assignedEmployeeIds: formEmployeeIds,
                  }
                  : {
                      clientName: isEmployee ? undefined : formCustomContactName.trim() || undefined,
                      clientWhatsapp: isEmployee ? '' : formCustomContactWhatsapp.trim(),
                      type: isEmployee ? 'Lembrete Pessoal' : formType.trim() || 'Compromisso Livre',
                      title: formTitle.trim(),
                      date: formDate,
                      time: formTime,
                      durationMinutes: safeDuration,
                      address: formAddress.trim(),
                      protocol: isEmployee ? '' : formProtocol.trim(),
                      status: formStatus,
                      notes: formNotes,
                    },
            ),
          });
        } else {
          await apiFetch(`/api/admin/appointments/${editingApt.id}`, {
            method: 'PUT',
            body: JSON.stringify({
              type: isAdmin ? formType : undefined,
              title: isAdmin ? formTitle : undefined,
              durationMinutes: isAdmin ? safeDuration : undefined,
              address: isAdmin ? formAddress : undefined,
              protocol: isAdmin ? formProtocol : undefined,
              status: formStatus,
              notes: formNotes,
            }),
          });
        }
        await onRefresh();
        setShowForm(false);
        onClearPreselectedClient?.();
      } else {
        const isFreeMode = !isAdmin || formMode === 'free';
        const resolvedType = isEmployee
          ? 'Lembrete Pessoal'
          : (formType || '').trim() || (isFreeMode ? 'Compromisso Livre' : 'Vistoria Inicial');

        const created = isAdmin
          ? await apiFetch<Appointment>('/api/admin/appointments', {
              method: 'POST',
              body: JSON.stringify({
                isCustom: isFreeMode,
                clientId: formClientId,
                clientName:
                  isFreeMode && !formClientId
                    ? formCustomContactName.trim() || 'Compromisso Livre (Admin)'
                    : undefined,
                clientWhatsapp:
                  isFreeMode && !formClientId ? formCustomContactWhatsapp.trim() : undefined,
                type: resolvedType,
                title: formTitle.trim(),
                date: formDate,
                time: formTime,
                durationMinutes: safeDuration,
                address: formAddress.trim(),
                protocol: formProtocol.trim(),
                status: isFreeMode ? formStatus : 'Agendado',
                notes: formNotes,
                assignedEmployeeIds: formEmployeeIds,
                signatureEmployeeId:
                  !isFreeMode && isInspectionType(resolvedType)
                    ? formSignatureEmployeeId || formEmployeeIds[0] || ''
                    : undefined,
              }),
            })
          : await apiFetch<Appointment>('/api/custom-appointments', {
              method: 'POST',
              body: JSON.stringify({
                type: resolvedType,
                title: formTitle.trim(),
                date: formDate,
                time: formTime,
                durationMinutes: safeDuration,
                address: formAddress.trim(),
                protocol: isEmployee ? '' : formProtocol.trim(),
                status: formStatus,
                notes: formNotes,
                clientName: isEmployee ? undefined : formCustomContactName.trim() || undefined,
                clientWhatsapp: isEmployee ? '' : formCustomContactWhatsapp.trim(),
              }),
            });

        if (formMarkGoogleCalendar && activeGoogleToken) {
          try {
            const synced = await syncAppointmentWithGoogleCalendar({
              appointment: created,
              accessToken: activeGoogleToken,
            });
            await apiFetch(`/api/appointments/${created.id}/google-calendar-sync`, {
              method: 'POST',
              body: JSON.stringify({
                eventId: synced.eventId,
                htmlLink: synced.htmlLink,
                accountEmail: activeGoogleEmail,
              }),
            });
            setFeedback(
              `Agendamento "${created.title}" salvo e marcado no seu Google Agenda com sucesso!`,
            );
          } catch (gcalErr) {
            setFeedback(
              `Agendamento salvo na agenda, mas falhou ao enviar ao Google Agenda: ${
                gcalErr instanceof Error ? gcalErr.message : 'erro inesperado'
              }. Use "Marcar no Google Agenda" no compromisso para tentar novamente.`,
            );
          }
        } else if (formMarkGoogleCalendar && gcalConnectError) {
          setFeedback(
            `Agendamento salvo na agenda, mas o Google Agenda não foi conectado (${gcalConnectError}). Clique em "Marcar no Google Agenda" no compromisso quando desejar.`,
          );
        }

        const wasLeadFlow = Boolean(preselectedClientId && isAdmin);
        await onRefresh();
        setShowForm(false);
        onClearPreselectedClient?.();
        if (wasLeadFlow && created.inspectionId && onOpenInspection) {
          onOpenInspection(created.inspectionId);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar agendamento.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (apt: Appointment, status: AppointmentStatus) => {
    const endpoint =
      !isAdmin && isOwnCustomApt(apt)
        ? `/api/custom-appointments/${apt.id}`
        : `/api/admin/appointments/${apt.id}`;
    await apiFetch(endpoint, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
    await onRefresh();
  };

  const handleDelete = async (apt: Appointment) => {
    const endpoint = isAdmin
      ? `/api/admin/appointments/${apt.id}`
      : `/api/custom-appointments/${apt.id}`;
    await apiFetch(endpoint, { method: 'DELETE' });
    await onRefresh();
  };

  const handleAdminAlterSchedule = async (sig: InspectionSignature) => {
    if (!editingApt) return;
    setError(null);
    setFeedback(null);
    if (!formDate) {
      setError('Informe a nova data do agendamento.');
      return;
    }
    if (!formTime) {
      setError('Informe o novo horário do agendamento.');
      return;
    }
    if (
      editingApt.type === 'Vistoria de Serviço' &&
      employees.length > 0 &&
      formEmployeeIds.length === 0
    ) {
      setError('Selecione pelo menos 1 funcionário para realizar a Vistoria de Serviço.');
      return;
    }
    const parsedDur = Number(formDurationMinutes);
    const safeDuration =
      Number.isFinite(parsedDur) && parsedDur >= 15 && parsedDur <= 1440
        ? Math.round(parsedDur)
        : editingApt.durationMinutes ?? DEFAULT_SERVICE_DURATION_MINUTES;

    setAlterSubmitting(true);
    try {
      const res = await apiFetch<{ appointment: Appointment }>(
        `/api/admin/appointments/${editingApt.id}/alter-schedule`,
        {
          method: 'POST',
          body: JSON.stringify({
            date: formDate,
            time: formTime,
            durationMinutes: safeDuration,
            assignedEmployeeIds: formEmployeeIds,
            signatureEmployeeId:
              isInspectionType(editingApt.type) || Boolean(editingApt.inspectionId)
                ? formSignatureEmployeeId || formEmployeeIds[0] || ''
                : undefined,
            reason: alterReason.trim() || undefined,
            adminSignature: sig,
          }),
        },
      );
      setEditingApt(res.appointment);
      setAlterSavedResult(res.appointment);
      setAlterReason('');
      await onRefresh();
      setFeedback(
        'Alteração assinada pelo Administrador e salva! Utilize o botão WhatsApp Business para pedir a assinatura do cliente.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao alterar agendamento.');
    } finally {
      setAlterSubmitting(false);
    }
  };

  const handleClientSignAlteration = async (sig: InspectionSignature) => {
    if (!signingAlterationApt) return;
    setError(null);
    setFeedback(null);
    const linkedInsp = signingAlterationApt.inspectionId
      ? inspections.find((i) => i.id === signingAlterationApt.inspectionId)
      : inspections.find((i) => i.appointmentId === signingAlterationApt.id);
    const latestAlt = getAptLatestAlteration(signingAlterationApt, linkedInsp);
    setAlterClientSigning(true);
    try {
      await apiFetch(`/api/appointments/${signingAlterationApt.id}/sign-schedule-alteration`, {
        method: 'POST',
        body: JSON.stringify({
          ...sig,
          alterationId: latestAlt?.id,
        }),
      });
      await onRefresh();
      setSigningAlterationApt(null);
      setFeedback('Alteração de agendamento assinada e confirmada com sucesso!');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao assinar alteração de agendamento.',
      );
    } finally {
      setAlterClientSigning(false);
    }
  };

  const openCompleteModal = (apt: Appointment) => {
    if (isBlockedByArrivalForEmployee(apt)) {
      setFeedback(
        'Confirme e assine a chegada no local (Funcionário + Cliente) antes de dar baixa. O Suporte via WhatsApp Business continua liberado.',
      );
      return;
    }
    if (!canRegisterMaterialCompletion(apt)) {
      setFeedback(
        `A baixa com nota de material não é necessária na ${apt.type}; ela se aplica somente à Vistoria de Serviço e atendimentos de serviço.`,
      );
      return;
    }
    if (!canUserGiveMaterialNote(apt)) {
      setFeedback(
        'Quem realiza o serviço e dá baixa em campo é o funcionário selecionado.',
      );
      return;
    }
    setCompletingApt(apt);
    setMatSearchQuery('');
    setUsedMaterials([]);
    setSelectedMatQty('1');
    if (materialCatalog.length > 0 && !selectedMatId) {
      setSelectedMatId(materialCatalog[0].id);
    }
    setCompletionNotes(apt.notes || '');
    setEmpSignature(null);
    setCliSignature(null);
    setActiveSigStep('employee');
    setCompletingError(null);
  };

  const handleAddUsedMaterial = () => {
    if (!selectedMatId) return;
    const qty = Number(selectedMatQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setCompletingError('Informe uma quantidade maior que zero para o material.');
      return;
    }
    setCompletingError(null);
    setUsedMaterials((prev) => {
      const existingIdx = prev.findIndex((m) => m.materialId === selectedMatId);
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          quantity: Number((next[existingIdx].quantity + qty).toFixed(2)),
        };
        return next;
      }
      return [...prev, { materialId: selectedMatId, quantity: Number(qty.toFixed(2)) }];
    });
    setSelectedMatQty('1');
  };

  const handleFinalizeAppointmentCompletion = async () => {
    if (!completingApt) return;
    if (!empSignature || !cliSignature) {
      setCompletingError('Capture a assinatura do Funcionário e a assinatura do Cliente para concluir.');
      return;
    }
    setCompletingError(null);
    setCompletingSaving(true);
    try {
      const res = await apiFetch<{
        appointment: Appointment;
        receiptNumber: string;
      }>(`/api/appointments/${completingApt.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({
          materialsUsed: usedMaterials,
          notes: completionNotes,
          employeeSignature: empSignature,
          clientSignature: cliSignature,
        }),
      });
      setCompletingApt(null);
      await onRefresh();
      setFeedback(
        `Baixa concluída! Nota ${res.receiptNumber} assinada e enviada para os sistemas.${(res.appointment.materialsTotal ?? 0) > 0 ? (isEmployee ? ' Materiais encaminhados ao Administrador.' : ` Materiais: ${formatCurrencyBRL(res.appointment.materialsTotal ?? 0)} encaminhados ao Administrador para escolha de cobrança/cashback.`) : ''}`,
      );
    } catch (err) {
      setCompletingError(err instanceof Error ? err.message : 'Erro ao concluir atendimento.');
    } finally {
      setCompletingSaving(false);
    }
  };

  const handleCaptureCheckinPhoto = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const uploadedAt = new Date().toISOString();
    const photoId = `checkin-photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const dataUrl = await saveMediaBlob(photoId, file, undefined, uploadedAt);
    setCheckinPhoto({
      id: photoId,
      type: 'image',
      dataUrl,
      name: `Chegada no Local (${file.name})`,
      sizeBytes: file.size,
      uploadedAt,
    });
    setShowCheckinCamera(false);
  };

  const handleEmployeeCheckinArrival = async (sig: InspectionSignature) => {
    if (!checkinArrivalApt) return;
    if (!checkinPhoto) {
      setError('Tire uma foto ao vivo pela câmera no local antes de assinar "Cheguei no Local".');
      return;
    }
    const win = getEmployeeArrivalWindowInfo(
      checkinArrivalApt.date,
      checkinArrivalApt.time,
    );
    if (!win.canConfirm) {
      if (win.phase === 'before_window') {
        setError(
          `O registro de "Cheguei no Local" só libera ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} minutos antes do horário agendado (às ${win.windowStartFormatted}) e encerra ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} minutos depois (às ${win.windowEndFormatted}).`,
        );
      } else if (win.phase === 'expired') {
        setError(
          `O prazo encerrou às ${win.windowEndFormatted} (15 minutos após o horário agendado). O agendamento foi cancelado automaticamente.`,
        );
        setCheckinArrivalApt(null);
        setCheckinPhoto(null);
        await onRefresh();
      } else {
        setError('Horário do agendamento inválido para registrar chegada.');
      }
      return;
    }
    setError(null);
    setFeedback(null);
    setArrivalSubmitting(true);
    try {
      await apiFetch(`/api/appointments/${checkinArrivalApt.id}/checkin`, {
        method: 'POST',
        body: JSON.stringify({ photo: checkinPhoto, employeeSignature: sig }),
      });
      await onRefresh();
      setCheckinArrivalApt(null);
      setCheckinPhoto(null);
      setFeedback(
        'Cheguei no Local registrado com foto e assinatura! O botão "Fui Recebido no Local" foi liberado.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar "Cheguei no Local".');
      await onRefresh();
    } finally {
      setArrivalSubmitting(false);
    }
  };

  const handleEmployeeConfirmArrival = async (sig: InspectionSignature) => {
    if (!startingArrivalApt) return;
    const win = getEmployeeArrivalWindowInfo(
      startingArrivalApt.date,
      startingArrivalApt.time,
    );
    if (!win.canConfirm) {
      if (win.phase === 'before_window') {
        setError(
          `"Fui Recebido no Local" só libera ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} minutos antes do horário agendado (às ${win.windowStartFormatted}) e encerra ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} minutos depois (às ${win.windowEndFormatted}).`,
        );
      } else if (win.phase === 'expired') {
        setError(
          `O prazo encerrou às ${win.windowEndFormatted} (15 minutos após o horário agendado). Caso não tenha sido atendido, utilize "Cancelar (Porta Fechada)".`,
        );
        setStartingArrivalApt(null);
        await onRefresh();
      } else {
        setError(
          'Horário do agendamento inválido para confirmar recebimento no local.',
        );
      }
      return;
    }
    setError(null);
    setFeedback(null);
    setArrivalSubmitting(true);
    try {
      await apiFetch(`/api/appointments/${startingArrivalApt.id}/start`, {
        method: 'POST',
        body: JSON.stringify({ employeeSignature: sig }),
      });
      await onRefresh();
      setStartingArrivalApt(null);
      setFeedback(
        '"Fui Recebido no Local" assinado pelo funcionário! Agora o cliente deve assinar no aplicativo dele para liberar o atendimento.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao confirmar "Fui Recebido no Local".');
      await onRefresh();
    } finally {
      setArrivalSubmitting(false);
    }
  };

  const handleClientConfirmArrival = async (sig: InspectionSignature) => {
    if (!clientConfirmingArrivalApt) return;
    setError(null);
    setFeedback(null);
    setArrivalSubmitting(true);
    try {
      await apiFetch(`/api/appointments/${clientConfirmingArrivalApt.id}/confirm-arrival`, {
        method: 'POST',
        body: JSON.stringify({ clientSignature: sig }),
      });
      await onRefresh();
      setClientConfirmingArrivalApt(null);
      setFeedback(
        'Recebimento no local assinado com sucesso! O atendimento foi liberado para a equipe em campo.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao assinar recebimento no local.');
    } finally {
      setArrivalSubmitting(false);
    }
  };

  const handleClientCancelNoShow = async (sig: InspectionSignature) => {
    if (!clientNoShowCancelApt) return;
    setError(null);
    setFeedback(null);
    setClientActionSubmitting(true);
    try {
      await apiFetch(`/api/appointments/${clientNoShowCancelApt.id}/cancel-employee-noshow`, {
        method: 'POST',
        body: JSON.stringify({
          clientSignature: sig,
          notes: noShowCancelNotes.trim() || undefined,
        }),
      });
      await onRefresh();
      setClientNoShowCancelApt(null);
      setNoShowCancelNotes('');
      setFeedback(
        `Cancelamento assinado! Como o funcionário não assinou chegada após ${EMPLOYEE_NOSHOW_MINUTES} minutos, seu crédito foi devolvido e você já pode clicar em "Renovar Agendamento".`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao assinar cancelamento por ausência do funcionário.',
      );
    } finally {
      setClientActionSubmitting(false);
    }
  };

  const handleRenewCancelledApt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewingApt) return;
    setError(null);
    setFeedback(null);
    setClientActionSubmitting(true);
    try {
      await apiFetch(`/api/appointments/${renewingApt.id}/renew`, {
        method: 'POST',
        body: JSON.stringify({
          notes: renewAptNotes.trim() || undefined,
        }),
      });
      await onRefresh();
      setRenewingApt(null);
      setRenewAptNotes('');
      setFeedback(
        'Agendamento renovado! Sua nova solicitação já foi enviada para o Administrador definir a nova data e horário.',
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao renovar agendamento cancelado.',
      );
    } finally {
      setClientActionSubmitting(false);
    }
  };

  const handleClientPostponeApt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postponingApt) return;
    setError(null);
    setFeedback(null);
    setClientActionSubmitting(true);
    try {
      const res = await apiFetch<{
        withinFreeWindow: boolean;
        creditLost: boolean;
        isPrePlanInspection: boolean;
        newRequest: unknown;
      }>(`/api/appointments/${postponingApt.id}/postpone`, {
        method: 'POST',
        body: JSON.stringify({
          notes: postponeNotes.trim() || undefined,
        }),
      });
      await onRefresh();
      const postponedType = postponingApt.type;
      setPostponingApt(null);
      setPostponeNotes('');
      if (res.isPrePlanInspection) {
        setFeedback(
          'Vistoria adiada sem perda de crédito! O Administrador recebeu o aviso para remarcar.',
        );
      } else {
        setFeedback(
          postponedType === 'Chamado de Emergência'
            ? 'Agendamento de emergência adiado sem perda de crédito! O Administrador definirá a nova data e horário.'
            : 'Agendamento adiado sem perda de crédito! O Administrador definirá a nova data e horário.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao adiar agendamento.');
    } finally {
      setClientActionSubmitting(false);
    }
  };

  const handleCaptureCancelDoorPhoto = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const uploadedAt = new Date().toISOString();
    const photoId = `cancel-door-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const dataUrl = await saveMediaBlob(photoId, file, undefined, uploadedAt);
    setCancelDoorPhoto({
      id: photoId,
      type: 'image',
      dataUrl,
      name: `Porta/Local Fechado (${file.name})`,
      sizeBytes: file.size,
      uploadedAt,
    });
    setError(null);
  };

  const handleStaffCancelAppointment = async (sig: InspectionSignature) => {
    if (!cancellingApt) return;
    setError(null);
    setFeedback(null);
    const trimmed = cancelReasonText.trim();
    if (isEmployee) {
      if (trimmed.length < 5) {
        setError(
          'Justifique o motivo do cancelamento antes de assinar (mínimo de 5 caracteres).',
        );
        return;
      }
      if (!cancelDoorPhoto) {
        setError(
          'Tire uma foto ao vivo pela câmera no local (sem álbum/galeria) antes de assinar o cancelamento.',
        );
        return;
      }
    } else if (cancelReasonType === 'other' && !trimmed) {
      setError('Informe o motivo do cancelamento.');
      return;
    }
    setCancelSubmitting(true);
    try {
      const res = await apiFetch<{
        pending?: boolean;
        requiresEmployeeSignature?: boolean;
      }>(`/api/appointments/${cancellingApt.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({
          reasonType: isEmployee
            ? cancelReasonType === 'client_declined'
              ? 'client_declined'
              : 'client_absent'
            : cancelReasonType,
          reason: isEmployee
            ? trimmed
            : cancelReasonType === 'client_absent'
              ? trimmed ||
                `Cliente não atendeu / imóvel fechado após ${EMPLOYEE_CLIENT_NOSHOW_MINUTES} minutos do horário agendado.`
              : trimmed,
          photo: cancelDoorPhoto ?? undefined,
          signature: sig,
          adminSignature: isAdmin ? sig : undefined,
        }),
      });
      await onRefresh();
      setCancellingApt(null);
      setCancelReasonText('');
      setCancelDoorPhoto(null);
      setCancelReasonType('client_absent');
      setFeedback(
        isEmployee
          ? 'Cancelamento registrado com justificativa, foto ao vivo pela câmera e assinatura digital! Cliente e Administrador foram notificados.'
          : res?.pending
            ? `Cancelamento assinado pelo Administrador e enviado para confirmação do cliente${res.requiresEmployeeSignature ? ' e do funcionário' : ''}.`
            : 'Cancelamento registrado com assinatura digital e enviado para a aba Cancelamentos.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cancelar atendimento.');
    } finally {
      setCancelSubmitting(false);
    }
  };

  const handleConfirmPendingCancellation = async (sig: InspectionSignature) => {
    if (!signingCancelApt) return;
    setError(null);
    setFeedback(null);
    setSigningCancelSubmitting(true);
    try {
      const res = await apiFetch<{ finalized: boolean }>(
        `/api/appointments/${signingCancelApt.id}/confirm-cancellation`,
        {
          method: 'POST',
          body: JSON.stringify(
            isEmployee ? { employeeSignature: sig } : { clientSignature: sig },
          ),
        },
      );
      await onRefresh();
      setSigningCancelApt(null);
      setFeedback(
        res.finalized
          ? 'Cancelamento confirmado pelas assinaturas e transferido para Cancelamentos!'
          : 'Assinatura de cancelamento registrada! Aguardando a assinatura restante.',
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao confirmar assinatura de cancelamento.',
      );
    } finally {
      setSigningCancelSubmitting(false);
    }
  };

  const handleFinalizeNoClientCancellation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finalizeNoClientApt || !isAdmin) return;
    setError(null);
    setFeedback(null);
    setFinalizeNoClientSubmitting(true);
    try {
      await apiFetch(
        `/api/appointments/${finalizeNoClientApt.id}/finalize-cancellation-without-client`,
        {
          method: 'POST',
          body: JSON.stringify({
            reason: finalizeNoClientNotes.trim() || undefined,
          }),
        },
      );
      await onRefresh();
      setFinalizeNoClientApt(null);
      setFinalizeNoClientNotes('');
      setFeedback(
        'Cancelamento concluído com comprovação do WhatsApp Business e arquivado em Cancelamentos.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao concluir cancelamento com provas via WhatsApp Business.',
      );
    } finally {
      setFinalizeNoClientSubmitting(false);
    }
  };

  const handleEmployeeConfirmClientMaterials = async (
    noteId: string,
    sig: InspectionSignature,
  ) => {
    setError(null);
    setFeedback(null);
    setMaterialConfirmSubmitting(true);
    try {
      await apiFetch(`/api/employee-material-notes/${noteId}/confirm-delivery-employee`, {
        method: 'POST',
        body: JSON.stringify({ signature: sig }),
      });
      await onRefresh();
      setConfirmingDeliveryNoteId(null);
      setFeedback(
        'Materiais confirmados para o cliente! Agora o cliente já pode assinar o recebimento no aplicativo dele.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao confirmar materiais para o cliente.',
      );
    } finally {
      setMaterialConfirmSubmitting(false);
    }
  };

  const handleClientConfirmMaterialReceipt = async (
    noteId: string,
    sig: InspectionSignature,
  ) => {
    setError(null);
    setFeedback(null);
    setMaterialConfirmSubmitting(true);
    try {
      await apiFetch(`/api/employee-material-notes/${noteId}/confirm-client-receipt`, {
        method: 'POST',
        body: JSON.stringify({ signature: sig }),
      });
      await onRefresh();
      setConfirmingClientReceiptNoteId(null);
      setFeedback('Recebimento dos materiais assinado e confirmado com sucesso!');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao assinar recebimento dos materiais.',
      );
    } finally {
      setMaterialConfirmSubmitting(false);
    }
  };

  const pendingClientArrivals = useMemo(
    () =>
      isClient
        ? appointments.filter(
            (a) =>
              a.status === 'Agendado' &&
              a.arrivalPending &&
              Boolean(a.arrivalEmployeeSignature),
          )
        : [],
    [appointments, isClient],
  );

  const pendingClientMaterialAppointments = useMemo(() => {
    if (!isClient) return [];
    return appointments.filter((apt) => {
      if (apt.status === 'Cancelado') return false;
      if (!canRegisterMaterialCompletion(apt) || !isArrivalConfirmed(apt)) return false;
      const notes = employeeMaterialNotes.filter((n) => {
        if (n.status === 'Cancelada pelo Admin' || n.financialDecision === 'cancelled') return false;
        if (n.usageScope !== 'Cliente / Obra' && !n.clientId) return false;
        if (n.appointmentId && n.appointmentId === apt.id) return true;
        if (apt.serviceRequestId && n.serviceRequestId === apt.serviceRequestId) return true;
        if (apt.inspectionId && n.inspectionId === apt.inspectionId) return true;
        return false;
      });
      return notes.some(
        (n) => Boolean(n.employeeDeliverySignature) && !n.clientConfirmationSignature,
      );
    });
  }, [appointments, employeeMaterialNotes, isClient]);

  const cancelledAppointments = useMemo(
    () =>
      appointments
        .filter((a) => a.status === 'Cancelado')
        .sort((a, b) =>
          (b.cancelledAt || `${b.date}T${b.time}`).localeCompare(
            a.cancelledAt || `${a.date}T${a.time}`,
          ),
        ),
    [appointments],
  );

  const activeAppointmentsCount = useMemo(
    () => appointments.filter((a) => a.status !== 'Cancelado').length,
    [appointments],
  );

  const navigatePeriod = (dir: -1 | 1) => {
    const next = new Date(cursorDate);
    if (mode === 'mensal') {
      next.setMonth(next.getMonth() + dir);
    } else if (mode === 'semanal') {
      next.setDate(next.getDate() + dir * 7);
    } else {
      next.setFullYear(next.getFullYear() + dir);
    }
    setCursorDate(next);
  };

  // Monthly grid days
  const monthDays = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ dateStr: string; dayNum: number; inMonth: boolean }> = [];

    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(year, month, -i);
      cells.push({ dateStr: toIsoDate(d), dayNum: d.getDate(), inMonth: false });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      cells.push({ dateStr: toIsoDate(d), dayNum: day, inMonth: true });
    }
    while (cells.length % 7 !== 0) {
      const last = cells[cells.length - 1];
      const nextD = new Date(`${last.dateStr}T12:00:00`);
      nextD.setDate(nextD.getDate() + 1);
      cells.push({ dateStr: toIsoDate(nextD), dayNum: nextD.getDate(), inMonth: false });
    }
    return cells;
  }, [cursorDate]);

  // Weekly 7 days (Sun..Sat containing cursorDate)
  const weekDays = useMemo(() => {
    const base = new Date(cursorDate);
    const dayOfWeek = base.getDay();
    base.setDate(base.getDate() - dayOfWeek);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      return {
        dateStr: toIsoDate(d),
        label: WEEKDAYS_SHORT[d.getDay()],
        dayNum: d.getDate(),
        monthName: MONTH_NAMES[d.getMonth()].slice(0, 3),
      };
    });
  }, [cursorDate]);

  const appointmentsByDate = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const apt of appointments) {
      const list = map.get(apt.date) || [];
      list.push(apt);
      list.sort((a, b) => a.time.localeCompare(b.time));
      map.set(apt.date, list);
    }
    return map;
  }, [appointments]);

  const selectedDayAppointments = appointmentsByDate.get(selectedDay) || [];

  const statusBadgeClass = (status: AppointmentStatus) => {
    if (status === 'Concluído') return 'bg-emerald-50 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60';
    if (status === 'Cancelado') return 'bg-red-50 dark:bg-red-950/35 text-red-800 dark:text-red-300 border-red-200 dark:border-red-900/60';
    if (status === 'Em Andamento') return 'bg-sky-50 dark:bg-sky-950/35 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800/60';
    return 'bg-amber-50 dark:bg-amber-950/35 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/60';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
            {isAdmin
              ? 'Agenda Integrada (Vistorias, Serviços e Compromissos)'
              : isEmployee
                ? 'Agenda de Atendimentos e Compromissos'
                : 'Minha Agenda de Atendimentos e Compromissos'}
          </h2>
          <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
            {isAdmin
              ? 'Agende vistorias, serviços ou qualquer compromisso livre nas visões mensal, semanal e anual.'
              : isEmployee
                ? 'Consulte seus atendimentos atribuídos, crie apenas lembretes pessoais na sua agenda e sincronize com o Google Agenda.'
                : 'Acompanhe seus atendimentos Fabik Premium, organize compromissos nas funções de cliente e marque no Google Agenda.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal()}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10B981] px-4 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] shadow-sm transition hover:bg-[#059669] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>{isEmployee ? 'Novo Lembrete Pessoal' : 'Novo Agendamento'}</span>
        </button>
      </div>

      {feedback && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && !showForm && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Alerta imediato para o Cliente assinar recebimento do técnico na Agenda */}
      {isClient && pendingClientArrivals.length > 0 && (
        <div className="rounded-xl border-2 border-sky-400 dark:border-sky-800/60 bg-sky-50 dark:bg-sky-950/35 p-4 space-y-3">
          <div className="flex items-start gap-2.5 text-sky-950 dark:text-sky-300">
            <MapPin className="h-5 w-5 text-sky-700 dark:text-sky-300 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <h3 className="font-display text-sm font-bold">
                Técnico no Local — Assine o Recebimento ({pendingClientArrivals.length})
              </h3>
              <p className="text-xs text-sky-900 dark:text-sky-200">
                O funcionário já assinou confirmando que chegou ao imóvel e há responsável no local para recebê-lo. Assine confirmando o recebimento para liberar o atendimento (não precisa assinatura do Administrador).
              </p>
            </div>
          </div>
          <div className="space-y-2">
            {pendingClientArrivals.map((arrApt) => (
              <div
                key={arrApt.id}
                className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-xs space-y-0.5">
                  <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                    {arrApt.title} ({arrApt.type})
                  </p>
                  <p className="text-[#4B5450] dark:text-[#BCC7C2]">
                    Técnico:{' '}
                    <strong>
                      {arrApt.startedByEmployeeName ||
                        arrApt.assignedEmployeeNames?.[0] ||
                        'Equipe Técnica'}
                    </strong>{' '}
                    · {formatDateBR(arrApt.date)} às {arrApt.time}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setClientConfirmingArrivalApt(arrApt);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-800 whitespace-nowrap cursor-pointer"
                >
                  <PenTool className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                  Assinar Recebimento no Local
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Alerta para o Cliente assinar recebimento dos materiais levados após confirmação da chegada e do técnico */}
      {isClient && pendingClientMaterialAppointments.length > 0 && (
        <div className="rounded-xl border-2 border-emerald-400 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 p-4 space-y-3">
          <div className="flex items-start gap-2.5 text-[#161918] dark:text-[#F8FAF9]">
            <Package className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <h3 className="font-display text-sm font-bold">
                Materiais Confirmados em Campo — Assinar Recebimento ({pendingClientMaterialAppointments.length})
              </h3>
              <p className="text-xs text-emerald-900 dark:text-emerald-200">
                O técnico já confirmou os materiais separados do Almoxarifado no local. Confira a lista e assine o recebimento.
              </p>
            </div>
          </div>
          <div className="space-y-2">
            {pendingClientMaterialAppointments.map((matApt) => (
              <div
                key={matApt.id}
                className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-xs space-y-0.5">
                  <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                    {matApt.title} ({matApt.type})
                  </p>
                  <p className="text-[#4B5450] dark:text-[#BCC7C2]">
                    {formatDateBR(matApt.date)} às {matApt.time}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setConfirmingDeliveryNoteId(null);
                    setConfirmingClientReceiptNoteId(null);
                    setConfirmMaterialsApt(matApt);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap cursor-pointer"
                >
                  <Package className="h-3.5 w-3.5 text-[#10B981]" />
                  Confirmar Materiais
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Alerta visual de compromissos nas próximas 1h30 */}
      {upcoming90Min.length > 0 && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 p-4 space-y-3">
          <div className="flex items-center gap-2 text-amber-950 dark:text-amber-100">
            <AlertTriangle className="h-5 w-5 text-[#047857] dark:text-[#10B981] shrink-0" />
            <h3 className="text-sm font-bold">
              Alerta de Compromissos nas Próximas 1h30 ({upcoming90Min.length})
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {upcoming90Min.map((apt) => {
              const dt = new Date(`${apt.date}T${apt.time}:00`);
              const diffMin = Math.max(0, Math.round((dt.getTime() - Date.now()) / 60000));
              return (
                <div
                  key={apt.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-3"
                >
                  <div className="text-xs space-y-0.5">
                    <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                      {apt.time} ({diffMin === 0 ? 'Agora' : `em ${diffMin} min`}) · {apt.type}
                    </p>
                    <p className="text-[#262B29] dark:text-[#D5DDD9] font-medium">
                      {isCustomApt(apt) ? `${apt.title}${apt.clientName ? ` — ${apt.clientName}` : ''}` : apt.clientName}
                    </p>
                    {apt.address && <p className="text-[#5C6561] dark:text-[#9CA6A1]">{apt.address}</p>}
                  </div>
                  {isAdmin && apt.clientWhatsapp && (
                    <a
                      href={buildWhatsappReminderUrl({
                        whatsapp: apt.clientWhatsapp,
                        clientName: apt.clientName,
                        type: apt.type,
                        date: apt.date,
                        time: apt.time,
                        address: apt.address,
                        protocol: apt.protocol,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap shrink-0"
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-[#10B981]" />
                      Lembrar no WhatsApp Business
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Abas da Agenda: Agenda de Campo vs Cancelamentos */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-2">
        <button
          type="button"
          onClick={() => setAgendaSectionTab('agenda')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer ${
            agendaSectionTab === 'agenda'
              ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
              : 'text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
          }`}
        >
          <CalendarIcon className={`h-4 w-4 ${agendaSectionTab === 'agenda' ? 'text-[#10B981]' : ''}`} />
          <span>Agenda de Campo</span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-mono-num ${
              agendaSectionTab === 'agenda'
                ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#262B29] dark:text-[#D5DDD9]'
            }`}
          >
            {activeAppointmentsCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setAgendaSectionTab('cancelamentos')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer ${
            agendaSectionTab === 'cancelamentos'
              ? 'bg-red-700 text-white shadow-sm'
              : 'text-[#4B5450] dark:text-[#BCC7C2] hover:bg-red-50 dark:hover:bg-red-950/45 dark:bg-red-950/40 hover:text-red-800 dark:hover:text-red-300'
          }`}
        >
          <Ban className="h-4 w-4" />
          <span>Cancelamentos</span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-mono-num ${
              agendaSectionTab === 'cancelamentos'
                ? 'bg-[#FFFFFF] dark:bg-[#1D2220] text-red-700 dark:text-red-400'
                : cancelledAppointments.length > 0
                  ? 'bg-red-100 dark:bg-red-950/55 text-red-800 dark:text-red-200'
                  : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#262B29] dark:text-[#D5DDD9]'
            }`}
          >
            {cancelledAppointments.length}
          </span>
        </button>
      </div>

      {agendaSectionTab === 'cancelamentos' ? (
        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
            <div>
              <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
                <Ban className="h-4 w-4 text-red-600" />
                Histórico de Atendimentos Cancelados ({cancelledAppointments.length})
              </h3>
              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                Cancelamentos realizados pelo funcionário em campo, cliente ou administrador, com motivo, assinatura e renovação.
              </p>
            </div>
          </div>

          {cancelledAppointments.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
              <Ban className="mx-auto h-8 w-8 text-[#BCC7C2] dark:text-[#5C6561]" />
              <p className="mt-2">Nenhum atendimento cancelado registrado.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {cancelledAppointments.map((apt) => {
                const isExp = expandedCancelIds.has(apt.id);
                if (!isExp) {
                  return (
                    <button
                      key={apt.id}
                      type="button"
                      onClick={() => toggleSetId(setExpandedCancelIds, apt.id)}
                      className="text-left rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/30 dark:bg-red-950/40 p-3.5 hover:border-red-400 hover:bg-red-50/60 dark:hover:bg-red-950/45 transition cursor-pointer flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded border border-red-200 dark:border-red-900/60 bg-red-100 dark:bg-red-950/55 px-1.5 py-0.5 text-[10px] font-bold text-red-800 dark:text-red-300">
                            Cancelado
                          </span>
                          <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A]" />
                        </div>
                        <p className="mt-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {apt.title}
                        </p>
                        <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] truncate">
                          {apt.type} · {apt.clientName}
                        </p>
                      </div>
                      <p className="text-[11px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                        {formatDateBR(apt.date)} · {apt.time}
                      </p>
                    </button>
                  );
                }
                return (
                <div
                  key={apt.id}
                  className="col-span-full rounded-xl border-2 border-red-700 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-2.5 shadow-sm"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleSetId(setExpandedCancelIds, apt.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleSetId(setExpandedCancelIds, apt.id);
                      }
                    }}
                    className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-red-100 cursor-pointer hover:opacity-85 transition"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded border border-red-200 dark:border-red-900/60 bg-red-100 dark:bg-red-950/55 px-2 py-0.5 font-bold text-red-800 dark:text-red-300">
                        Cancelado
                      </span>
                      <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">{apt.type}</span>
                      <span className="font-mono-num text-[#4B5450] dark:text-[#BCC7C2]">
                        {formatDateBR(apt.date)} às{' '}
                        {formatTimeRangeWithDuration(apt.time, apt.durationMinutes)}
                      </span>
                      {apt.protocol && (
                        <span className="font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">{apt.protocol}</span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {apt.cancelledAt && (
                        <span className="text-[11px] font-mono-num text-red-800 dark:text-red-300">
                          Cancelado em {formatDateTimeBR(apt.cancelledAt)}
                          {apt.cancelledByName ? ` · por ${apt.cancelledByName}` : ''}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                        <ChevronUp className="h-3.5 w-3.5" />
                        Recolher
                      </span>
                    </div>
                  </div>

                  <div className="text-xs space-y-1">
                    <p className="text-sm font-bold text-[#161918] dark:text-[#F8FAF9] flex flex-wrap items-center gap-1.5">
                      <span>{apt.title} — {apt.clientName}</span>
                      {apt.clientOutOfPlan && (
                        <span className="rounded border border-amber-300 dark:border-amber-700/60 bg-amber-100 dark:bg-amber-950/55 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200">
                          Cliente fora do Plano atualmente
                        </span>
                      )}
                    </p>
                    <p className="text-[#4B5450] dark:text-[#BCC7C2]">{apt.address}</p>
                    {apt.cancellationReason && (
                      <p className="rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs font-semibold text-red-800 dark:text-red-300">
                        Motivo: {apt.cancellationReason}
                        {apt.creditForfeited
                          ? ' (Crédito utilizado perdido.)'
                          : apt.creditRefunded
                            ? ' (Crédito devolvido/preservado.)'
                            : ''}
                      </p>
                    )}
                  </div>

                  {apt.cancellationPhoto && (
                    <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5 flex items-center gap-3">
                      <RequestMediaThumb
                        media={apt.cancellationPhoto}
                        onClick={() => setMaterialLightboxMedia(apt.cancellationPhoto ?? null)}
                      />
                      <div className="text-xs space-y-0.5">
                        <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                          Foto da Porta / Local Fechado (Comprovação do Funcionário)
                        </p>
                        <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                          Clique na miniatura para ampliar o registro tirado ao vivo no local.
                        </p>
                      </div>
                    </div>
                  )}

                  {(apt.cancellationEmployeeSignature || apt.cancellationClientSignature) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {renderSavedArrivalBox(
                        'Assinatura de Cancelamento — Funcionário',
                        apt.cancellationEmployeeSignature,
                      )}
                      {renderSavedArrivalBox(
                        apt.cancellationEmployeeNoShow
                          ? 'Assinatura do Cliente (Técnico não compareceu · +20 min)'
                          : 'Assinatura de Cancelamento — Cliente',
                        apt.cancellationClientSignature,
                      )}
                    </div>
                  )}

                  {isClient && (
                    <div className="pt-1 flex flex-wrap items-center gap-2">
                      {!apt.renewedToRequestId ? (
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setRenewAptNotes(
                              `Renovação de agendamento cancelado (${formatDateBR(apt.date)} às ${apt.time})${apt.notes ? ` — ${apt.notes}` : ''}`,
                            );
                            setRenewingApt(apt);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Renovar Agendamento
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Agendamento Renovado
                        </span>
                      )}
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
      {/* Barra de controles: Mensal / Semanal / Anual + Navegação */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigatePeriod(-1)}
            className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] p-2 text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
            aria-label="Período anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const today = new Date();
              setCursorDate(today);
              setSelectedDay(toIsoDate(today));
            }}
            className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] px-3 py-1.5 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
          >
            Hoje
          </button>
          <button
            type="button"
            onClick={() => navigatePeriod(1)}
            className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] p-2 text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
            aria-label="Próximo período"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <h3 className="ml-2 font-display text-base sm:text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
            {mode === 'anual'
              ? `${cursorDate.getFullYear()}`
              : `${MONTH_NAMES[cursorDate.getMonth()]} ${cursorDate.getFullYear()}`}
          </h3>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-[#EEF2F0] dark:bg-[#262B29] p-1">
          {(
            [
              { id: 'mensal', label: 'Mensal' },
              { id: 'semanal', label: 'Semanal' },
              { id: 'anual', label: 'Anual' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                mode === m.id
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                  : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Visão MENSAL */}
      {mode === 'mensal' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
            <div className="grid grid-cols-7 border-b border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-center text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
              {WEEKDAYS_SHORT.map((day) => (
                <div key={day} className="py-2.5">
                  {day}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {monthDays.map((cell) => {
                const dayApts = appointmentsByDate.get(cell.dateStr) || [];
                const isSelected = cell.dateStr === selectedDay;
                const isToday = cell.dateStr === toIsoDate(new Date());
                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedDay(cell.dateStr)}
                    className={`min-h-[82px] sm:min-h-[96px] border-b border-r border-[#EEF2F0] dark:border-[#262B29] p-1.5 sm:p-2 text-left transition flex flex-col justify-between cursor-pointer ${
                      !cell.inMonth ? 'bg-[#F8FAF9]/70 dark:bg-[#262B29]/70 text-[#747E7A] dark:text-[#747E7A]' : 'bg-[#FFFFFF] dark:bg-[#1D2220]'
                    } ${isSelected ? 'ring-2 ring-inset ring-[#161918] dark:ring-[#10B981]' : 'hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'}`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                          isToday
                            ? 'bg-[#10B981] text-[#161918] border border-[#059669] font-bold'
                            : 'text-[#262B29] dark:text-[#D5DDD9]'
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      {dayApts.length > 0 && (
                        <span className="text-[10px] font-bold text-[#161918] dark:text-[#F8FAF9] tabular-nums">
                          {dayApts.length}
                        </span>
                      )}
                    </div>

                    <div className="mt-1 space-y-1">
                      {dayApts.slice(0, 2).map((a) => (
                        <div
                          key={a.id}
                          className={`truncate rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            a.status === 'Concluído'
                              ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                              : a.status === 'Cancelado'
                                ? 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#4B5450] dark:text-[#BCC7C2] line-through'
                                : a.status === 'Em Andamento'
                                  ? 'bg-sky-700 text-white'
                                  : 'bg-[#161918] dark:bg-[#262B29] text-white'
                          }`}
                        >
                          {a.time} {isCustomApt(a) ? a.title : a.type.split(' ')[0]}
                        </div>
                      ))}
                      {dayApts.length > 2 && (
                        <p className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
                          +{dayApts.length - 2} mais
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Detalhes do Dia Selecionado */}
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Dia {formatDateBR(selectedDay)}
                </h3>
                <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  {selectedDayAppointments.length}{' '}
                  {selectedDayAppointments.length === 1 ? 'compromisso' : 'compromissos'}
                </p>
              </div>
              {canCreateAppointment && (
                <button
                  type="button"
                  onClick={() => openCreateModal(undefined, selectedDay)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#10B981] px-2.5 py-1.5 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {isEmployee ? 'Lembrete' : 'Agendar'}
                </button>
              )}
            </div>

            {selectedDayAppointments.length === 0 ? (
              <div className="py-8 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                <CalendarIcon className="mx-auto h-8 w-8 text-[#BCC7C2] dark:text-[#5C6561]" />
                <p className="mt-2">Nenhum compromisso nesta data.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {selectedDayAppointments.map((apt) => {
                  const linkedInsp = apt.inspectionId
                    ? inspections.find((i) => i.id === apt.inspectionId)
                    : inspections.find((i) => i.appointmentId === apt.id);
                  const aptClientNotes = getClientNotesForAppointment(apt);
                  return (
                  <AppointmentCard
                    key={apt.id}
                    apt={apt}
                    linkedInsp={linkedInsp}
                    clientNotes={aptClientNotes}
                    isAdmin={isAdmin}
                    isEmployee={isEmployee}
                    isClient={isClient}
                    isOwnCustom={isOwnCustomApt(apt)}
                    nowMs={nowMs}
                    isAssignedEmployee={isAssignedEmployeeForApt(apt)}
                    isBlockedByArrival={isBlockedByArrivalForEmployee(apt)}
                    canGiveMaterialNote={canUserGiveMaterialNote(apt)}
                    statusBadgeClass={statusBadgeClass(apt.status)}
                    onEdit={() => openEditModal(apt)}
                    onStatusChange={(s) => handleStatusChange(apt, s)}
                    onDelete={() => handleDelete(apt)}
                    onMarkGoogleCalendar={() => openGoogleCalendarModal(apt)}
                    onOpenInspection={onOpenInspection}
                    onCompleteWithSignatures={() => openCompleteModal(apt)}
                    onViewReceipt={() => setViewingReceiptApt(apt)}
                    onEmployeeCheckinArrival={() => {
                      setError(null);
                      setCheckinPhoto(null);
                      setShowCheckinCamera(false);
                      setCheckinArrivalApt(apt);
                    }}
                    onEmployeeStartArrival={() => {
                      setError(null);
                      setStartingArrivalApt(apt);
                    }}
                    onClientConfirmArrival={() => {
                      setError(null);
                      setClientConfirmingArrivalApt(apt);
                    }}
                    onOpenConfirmMaterials={() => {
                      setError(null);
                      setConfirmingDeliveryNoteId(null);
                      setConfirmingClientReceiptNoteId(null);
                      setConfirmMaterialsApt(apt);
                    }}
                    onCancelAppointment={() => {
                      setError(null);
                      const noShow = getClientNoShowWindowInfo(
                        apt.date,
                        apt.time,
                        nowMs,
                      );
                      setCancelReasonType(
                        noShow.available ? 'client_absent' : 'client_declined',
                      );
                      setCancelReasonText('');
                      setCancelDoorPhoto(null);
                      setCancellingApt(apt);
                    }}
                    onClientPostpone={() => {
                      setError(null);
                      setPostponeNotes('');
                      setPostponingApt(apt);
                    }}
                    onClientCancelNoShow={() => {
                      setError(null);
                      setNoShowCancelNotes('');
                      setClientNoShowCancelApt(apt);
                    }}
                    onClientRenewAppointment={() => {
                      setError(null);
                      setRenewAptNotes(
                        `Renovação de agendamento cancelado (${formatDateBR(apt.date)} às ${apt.time})${apt.notes ? ` — ${apt.notes}` : ''}`,
                      );
                      setRenewingApt(apt);
                    }}
                    onClientSignAlteration={() => {
                      setError(null);
                      setSigningAlterationApt(apt);
                    }}
                    onSignPendingCancellation={() => {
                      setError(null);
                      setSigningCancelApt(apt);
                    }}
                    onFinalizeNoClientCancellation={() => {
                      setError(null);
                      setFinalizeNoClientNotes('');
                      setFinalizeNoClientApt(apt);
                    }}
                    currentUserId={currentUserId}
                    currentEmployeeName={currentEmployeeName}
                    onViewCancellationPhoto={(media) => setMaterialLightboxMedia(media)}
                  />
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Visão SEMANAL */}
      {mode === 'semanal' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-7 gap-3">
          {weekDays.map((wd) => {
            const dayApts = appointmentsByDate.get(wd.dateStr) || [];
            const isToday = wd.dateStr === toIsoDate(new Date());
            return (
              <div
                key={wd.dateStr}
                className={`rounded-xl border bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-col gap-3 min-h-[220px] ${
                  isToday ? 'border-[#10B981] ring-1 ring-[#10B981]' : 'border-[#E2E7E4] dark:border-[#262B29]'
                }`}
              >
                <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-2">
                  <div>
                    <p className="text-xs font-semibold text-[#5C6561] dark:text-[#9CA6A1]">{wd.label}</p>
                    <p className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9] tabular-nums">
                      {wd.dayNum} {wd.monthName}
                    </p>
                  </div>
                  {canCreateAppointment && (
                    <button
                      type="button"
                      onClick={() => openCreateModal(undefined, wd.dateStr)}
                      className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#161918] dark:hover:text-[#F8FAF9] cursor-pointer"
                      aria-label="Agendar neste dia"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="space-y-2 flex-1">
                  {dayApts.length === 0 ? (
                    <p className="text-xs text-[#747E7A] dark:text-[#747E7A]">Livre</p>
                  ) : (
                    dayApts.map((apt) => {
                      const blockedByArrival = isBlockedByArrivalForEmployee(apt);
                      const arrivalReady = isArrivalConfirmed(apt);
                      const aptClientNotes = getClientNotesForAppointment(apt);
                      const allEmpConfirmed =
                        aptClientNotes.length > 0 &&
                        aptClientNotes.every((n) => Boolean(n.employeeDeliverySignature));
                      const allClientConfirmed =
                        aptClientNotes.length > 0 &&
                        aptClientNotes.every((n) => Boolean(n.clientConfirmationSignature));
                      const canShowMaterialConfirm =
                        canRegisterMaterialCompletion(apt) && apt.status !== 'Cancelado';
                      const customApt = isCustomApt(apt);
                      const canInitiateArrival =
                        !customApt &&
                        apt.status === 'Agendado' &&
                        isAssignedEmployeeForApt(apt) &&
                        !apt.arrivalPending &&
                        !arrivalReady;
                      const weekArrivalWindow = getEmployeeArrivalWindowInfo(
                        apt.date,
                        apt.time,
                        nowMs,
                      );
                      const canClientSignArrival =
                        !customApt &&
                        isClient &&
                        apt.status === 'Agendado' &&
                        apt.arrivalPending &&
                        Boolean(apt.arrivalEmployeeSignature);
                      const weekNoShowInfo = getEmployeeNoShowWindowInfo(
                        apt.date,
                        apt.time,
                        nowMs,
                      );
                      const canClientCancelWeekNoShow =
                        !customApt &&
                        isClient &&
                        apt.status === 'Agendado' &&
                        !hasArrivalCheckin(apt) &&
                        !apt.arrivalEmployeeSignature &&
                        !apt.arrivalClientSignature &&
                        weekNoShowInfo.available;
                      const isWeekExpanded = expandedWeekAptIds.has(apt.id);
                      if (!isWeekExpanded) {
                        return (
                          <button
                            key={apt.id}
                            type="button"
                            onClick={() => toggleSetId(setExpandedWeekAptIds, apt.id)}
                            className="w-full text-left rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-2 text-xs hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-slate-100/70 dark:hover:bg-[#2D3331] transition cursor-pointer space-y-1"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] text-[11px]">
                                {apt.time}
                              </span>
                              <div className="flex items-center gap-1">
                                {(apt.scheduleAlterations ?? []).some(
                                  (a) =>
                                    !a.clientSignature ||
                                    (a.requiresEmployeeSignature && !a.employeeSignature),
                                ) && (
                                  <span className="rounded bg-[#161918] dark:bg-[#262B29] px-1 py-0.5 text-[9px] font-bold text-[#F8FAF9] border border-[#10B981]/60">
                                    Alterado
                                  </span>
                                )}
                                {apt.cancellationPending && (
                                  <span className="rounded bg-rose-100 dark:bg-rose-950/55 px-1 py-0.5 text-[9px] font-bold text-rose-800 dark:text-rose-300">
                                    Cancelamento Pendente
                                  </span>
                                )}
                                <span
                                  className={`rounded border px-1 py-0.5 text-[9px] font-semibold ${statusBadgeClass(apt.status)}`}
                                >
                                  {apt.status}
                                </span>
                                <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A]" />
                              </div>
                            </div>
                            <p className="font-semibold text-[#161918] dark:text-[#F8FAF9] truncate">{apt.title}</p>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] truncate">
                              {apt.clientName}
                              {apt.clientOutOfPlan ? ' · Fora do Plano' : ''}
                            </p>
                          </button>
                        );
                      }
                      return (
                      <div
                        key={apt.id}
                        className="rounded-lg border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5 text-xs space-y-1.5 shadow-sm"
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => toggleSetId(setExpandedWeekAptIds, apt.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleSetId(setExpandedWeekAptIds, apt.id);
                            }
                          }}
                          className="flex items-center justify-between gap-1 pb-1 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer hover:opacity-80"
                        >
                          <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {apt.time} · {formatDurationMinutes(apt.durationMinutes)}
                          </span>
                          <div className="flex items-center gap-1">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeClass(apt.status)}`}
                            >
                              {apt.status}
                            </span>
                            <ChevronUp className="h-3.5 w-3.5 text-[#5C6561] dark:text-[#9CA6A1]" />
                          </div>
                        </div>
                        <p className="font-semibold text-[#161918] dark:text-[#F8FAF9]">{apt.title}</p>
                        <p className="text-[#4B5450] dark:text-[#BCC7C2] flex flex-wrap items-center gap-1">
                          <span>{apt.clientName}</span>
                          {apt.clientOutOfPlan && (
                            <span className="rounded border border-amber-300 dark:border-amber-700/60 bg-amber-100 dark:bg-amber-950/55 px-1.5 py-0.5 text-[9px] font-bold text-amber-900 dark:text-amber-200">
                              Cliente fora do Plano atualmente
                            </span>
                          )}
                        </p>
                        {apt.assignedEmployeeNames && apt.assignedEmployeeNames.length > 0 && (
                          <p className="text-[11px] font-medium text-[#161918] dark:text-[#F8FAF9]">
                            Técnico(s):{' '}
                            {formatTeamWithPhones(
                              apt.assignedEmployeeNames,
                              apt.assignedEmployeePhones,
                            )}
                            {apt.assignedEmployeeNames.length > 1 && apt.signatureEmployeeName
                              ? ` · Assina: ${apt.signatureEmployeeName}`
                              : ''}
                          </p>
                        )}
                        {apt.protocol && (
                          <p className="font-mono-num text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                            {apt.protocol}
                          </p>
                        )}
                        {apt.status === 'Agendado' && apt.arrivalPending && (
                          <p className="rounded border border-sky-200 dark:border-sky-800/60 bg-sky-50 dark:bg-sky-950/35 px-2 py-1 text-[10px] font-semibold text-sky-900 dark:text-sky-200">
                            Chegada assinada pelo técnico{apt.arrivalRequestedAt ? ` (${formatDateTimeBR(apt.arrivalRequestedAt)})` : ''} — Aguardando cliente
                          </p>
                        )}
                        {(apt.arrivalRequestedAt || apt.startedAt || apt.cancelledAt || apt.completedAt) && (
                          <div className="rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1 text-[10px] text-[#4B5450] dark:text-[#BCC7C2] space-y-0.5 font-mono-num">
                            {apt.arrivalRequestedAt && (
                              <p>Chegou: {formatDateTimeBR(apt.arrivalRequestedAt)}</p>
                            )}
                            {apt.startedAt && (
                              <p>Entrou: {formatDateTimeBR(apt.startedAt)}</p>
                            )}
                            {apt.cancelledAt && (
                              <p className="text-red-700 dark:text-red-400">
                                Cancelou: {formatDateTimeBR(apt.cancelledAt)}
                              </p>
                            )}
                            {apt.completedAt && (
                              <p className="text-emerald-800 dark:text-emerald-300">
                                Encerrou: {formatDateTimeBR(apt.completedAt)}
                              </p>
                            )}
                          </div>
                        )}
                        {renderScheduleAlterationBanner({
                          apt,
                          linkedInsp: apt.inspectionId
                            ? inspections.find((i) => i.id === apt.inspectionId)
                            : inspections.find((i) => i.appointmentId === apt.id),
                          isAdmin,
                          isClient,
                          isEmployee,
                          currentUserId,
                          compact: true,
                          onClientSignClick: () => {
                            setError(null);
                            setSigningAlterationApt(apt);
                          },
                          onEmployeeSignClick: () => {
                            setError(null);
                            setSigningAlterationApt(apt);
                          },
                        })}
                        {renderPendingCancellationBanner({
                          apt,
                          isAdmin,
                          isClient,
                          isEmployee,
                          currentUserId,
                          compact: true,
                          onSignClick: () => {
                            setError(null);
                            setSigningCancelApt(apt);
                          },
                          onFinalizeNoClientClick: () => {
                            setError(null);
                            setFinalizeNoClientNotes('');
                            setFinalizeNoClientApt(apt);
                          },
                        })}
                        {blockedByArrival && (
                          <p className="rounded border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-2 py-1 text-[10px] font-medium text-amber-900 dark:text-amber-200">
                            Assine a chegada (Funcionário + Cliente) para liberar ações. Suporte via WhatsApp Business liberado.
                          </p>
                        )}
                        {canClientSignArrival && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setError(null);
                                setClientConfirmingArrivalApt(apt);
                              }}
                              className="inline-flex items-center gap-1 rounded bg-sky-700 px-2 py-1 text-[10px] font-bold text-white hover:bg-sky-800 cursor-pointer"
                            >
                              <PenTool className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                              Assinar Recebimento no Local
                            </button>
                          </div>
                        )}
                        {isClient && canShowMaterialConfirm && aptClientNotes.length > 0 && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setError(null);
                                setConfirmingDeliveryNoteId(null);
                                setConfirmingClientReceiptNoteId(null);
                                setConfirmMaterialsApt(apt);
                              }}
                              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-bold cursor-pointer ${
                                allClientConfirmed
                                  ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-800/60'
                                  : 'bg-[#161918] dark:bg-[#262B29] text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A]'
                              }`}
                            >
                              <Package className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                              {allClientConfirmed
                                ? 'Materiais Confirmados ✓'
                                : `Confirmar Materiais (${aptClientNotes.length})`}
                            </button>
                          </div>
                        )}
                        {canClientCancelWeekNoShow && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setError(null);
                                setNoShowCancelNotes('');
                                setClientNoShowCancelApt(apt);
                              }}
                              className="inline-flex items-center gap-1 rounded bg-red-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-red-700 cursor-pointer"
                            >
                              <PenTool className="h-3 w-3" />
                              Cancelar s/ Perder Crédito (+20 min)
                            </button>
                          </div>
                        )}
                        {isClient &&
                          !isOwnCustomApt(apt) &&
                          (apt.status === 'Agendado' || apt.status === 'Em Andamento') &&
                          !apt.clientOutOfPlan &&
                          !apt.cancellationPending && (
                            <div className="pt-1 flex flex-wrap items-center gap-1.5">
                              <a
                                href={buildSupportRescheduleWhatsappUrl({
                                  clientName: apt.clientName,
                                  serviceTitle: `${apt.type} — ${apt.title}`,
                                  date: apt.date,
                                  time: apt.time,
                                  protocol: apt.protocol,
                                  supportPhone: SUPPORT_WHATSAPP_NUMBER,
                                })}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded border border-[#25D366]/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1 text-[10px] font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45"
                              >
                                <MessageCircle className="h-3 w-3 text-[#25D366]" />
                                Suporte pra Remarcar
                              </a>
                              <a
                                href={buildSupportCancellationWhatsappUrl({
                                  clientName: apt.clientName,
                                  serviceTitle: `${apt.type} — ${apt.title}`,
                                  date: apt.date,
                                  time: apt.time,
                                  protocol: apt.protocol,
                                  supportPhone: SUPPORT_WHATSAPP_NUMBER,
                                })}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1 text-[10px] font-bold text-rose-800 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/45"
                              >
                                <MessageCircle className="h-3 w-3 text-[#25D366]" />
                                Suporte pra Cancelar
                              </a>
                            </div>
                          )}
                        {isClient && !isOwnCustomApt(apt) && apt.status === 'Cancelado' && (
                          <div className="pt-1">
                            {!apt.renewedToRequestId ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setError(null);
                                  setRenewAptNotes(
                                    `Renovação de agendamento cancelado (${formatDateBR(apt.date)} às ${apt.time})${apt.notes ? ` — ${apt.notes}` : ''}`,
                                  );
                                  setRenewingApt(apt);
                                }}
                                className="inline-flex items-center gap-1 rounded bg-[#161918] dark:bg-[#262B29] px-2 py-1 text-[10px] font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                              >
                                <RefreshCw className="h-3 w-3" />
                                Renovar Agendamento
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-100 dark:bg-emerald-950/55 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                                <CheckCircle2 className="h-3 w-3" />
                                Agendamento Renovado
                              </span>
                            )}
                          </div>
                        )}
                        {isClient && isOwnCustomApt(apt) && (
                          <div className="pt-1 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(apt)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3" />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(apt)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              Excluir
                            </button>
                          </div>
                        )}
                        {(() => {
                          const gcalSync = apt.googleCalendarSyncByUserId?.[currentUserId];
                          return (
                            <div className="pt-1 flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openGoogleCalendarModal(apt)}
                                className="inline-flex items-center gap-1 rounded border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1 text-[10px] font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                              >
                                <CalendarPlus className="h-3 w-3 text-[#4285F4]" />
                                {gcalSync ? 'Atualizar Google Agenda' : 'Marcar no Google Agenda'}
                              </button>
                              {gcalSync?.htmlLink && (
                                <a
                                  href={gcalSync.htmlLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  Abrir
                                </a>
                              )}
                            </div>
                          );
                        })()}
                        {isStaff && (
                          <div className="pt-1 flex flex-wrap items-center gap-2">
                            {canInitiateArrival && (() => {
                              const checkedIn = hasArrivalCheckin(apt);
                              const canReceive = checkedIn && weekArrivalWindow.canConfirm;
                              return (
                                <>
                                  {!checkedIn ? (
                                    <button
                                      type="button"
                                      disabled={!weekArrivalWindow.canConfirm}
                                      onClick={() => {
                                        if (!weekArrivalWindow.canConfirm) return;
                                        setError(null);
                                        setCheckinPhoto(null);
                                        setShowCheckinCamera(false);
                                        setCheckinArrivalApt(apt);
                                      }}
                                      title={
                                        weekArrivalWindow.canConfirm
                                          ? `Liberado até ${weekArrivalWindow.windowEndFormatted}`
                                          : weekArrivalWindow.phase === 'before_window'
                                            ? `Libera ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} min antes (${weekArrivalWindow.windowStartFormatted}) até ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} min depois (${weekArrivalWindow.windowEndFormatted})`
                                            : `Prazo encerrado às ${weekArrivalWindow.windowEndFormatted}`
                                      }
                                      className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-bold ${
                                        weekArrivalWindow.canConfirm
                                          ? 'bg-[#161918] dark:bg-[#262B29] text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer'
                                          : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#4B5450] dark:text-[#BCC7C2] cursor-not-allowed'
                                      }`}
                                    >
                                      {weekArrivalWindow.canConfirm ? (
                                        <Camera className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                                      ) : (
                                        <Lock className="h-3 w-3" />
                                      )}
                                      {weekArrivalWindow.canConfirm
                                        ? `Cheguei no Local (até ${weekArrivalWindow.windowEndFormatted})`
                                        : weekArrivalWindow.phase === 'before_window'
                                          ? `Cheguei no Local (${weekArrivalWindow.windowStartFormatted}–${weekArrivalWindow.windowEndFormatted})`
                                          : 'Prazo encerrado (cancelado)'}
                                    </button>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 rounded border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-2 py-1 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                                      <CheckCircle2 className="h-3 w-3" />
                                      Cheguei no Local ✓
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    disabled={!canReceive}
                                    onClick={() => {
                                      if (!canReceive) return;
                                      setError(null);
                                      setStartingArrivalApt(apt);
                                    }}
                                    title={
                                      !checkedIn
                                        ? 'Registre primeiro "Cheguei no Local" (foto + assinatura)'
                                        : !weekArrivalWindow.canConfirm
                                          ? `Libera entre ${weekArrivalWindow.windowStartFormatted} e ${weekArrivalWindow.windowEndFormatted}`
                                          : `Liberado até ${weekArrivalWindow.windowEndFormatted}`
                                    }
                                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-bold ${
                                      canReceive
                                        ? 'bg-sky-700 text-white hover:bg-sky-800 cursor-pointer'
                                        : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#4B5450] dark:text-[#BCC7C2] cursor-not-allowed'
                                    }`}
                                  >
                                    {canReceive ? (
                                      <MapPin className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                                    ) : (
                                      <Lock className="h-3 w-3" />
                                    )}
                                    Fui Recebido no Local
                                  </button>
                                </>
                              );
                            })()}
                            {canShowMaterialConfirm && (isAdmin || isAssignedEmployeeForApt(apt)) && (
                              <button
                                type="button"
                                disabled={!arrivalReady}
                                onClick={() => {
                                  if (!arrivalReady) return;
                                  setError(null);
                                  setConfirmingDeliveryNoteId(null);
                                  setConfirmingClientReceiptNoteId(null);
                                  setConfirmMaterialsApt(apt);
                                }}
                                title={
                                  !arrivalReady
                                    ? 'Confirme e assine a chegada no local (Funcionário + Cliente) primeiro'
                                    : undefined
                                }
                                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-bold ${
                                  !arrivalReady
                                    ? 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#5C6561] dark:text-[#9CA6A1] cursor-not-allowed'
                                    : allEmpConfirmed
                                      ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-800/60 cursor-pointer'
                                      : 'bg-[#161918] dark:bg-[#262B29] text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer'
                                }`}
                              >
                                {!arrivalReady ? (
                                  <Lock className="h-3 w-3" />
                                ) : (
                                  <Package className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                                )}
                                Confirmar Materiais para o Cliente
                                {aptClientNotes.length > 0 ? ` (${aptClientNotes.length})` : ''}
                              </button>
                            )}
                            {apt.inspectionId && onOpenInspection && (
                              <button
                                type="button"
                                disabled={blockedByArrival}
                                onClick={() => {
                                  if (blockedByArrival) return;
                                  onOpenInspection(apt.inspectionId!);
                                }}
                                title={
                                  blockedByArrival
                                    ? 'Assine a chegada no local (Funcionário + Cliente) para liberar'
                                    : undefined
                                }
                                className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                                  blockedByArrival
                                    ? 'text-[#747E7A] dark:text-[#747E7A] cursor-not-allowed'
                                    : 'text-[#161918] dark:text-[#F8FAF9] underline cursor-pointer'
                                }`}
                              >
                                {blockedByArrival && <Lock className="h-3 w-3" />}
                                {isEmployee ? 'Fazer Vistoria' : 'Abrir Vistoria'}
                              </button>
                            )}
                            {(isAdmin || !isInspectionApt(apt)) && (
                              <button
                                type="button"
                                disabled={blockedByArrival}
                                onClick={() => openEditModal(apt)}
                                title={
                                  blockedByArrival
                                    ? 'Assine a chegada no local (Funcionário + Cliente) para liberar'
                                    : undefined
                                }
                                className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                                  blockedByArrival
                                    ? 'text-[#747E7A] dark:text-[#747E7A] cursor-not-allowed'
                                    : 'text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer'
                                }`}
                              >
                                {blockedByArrival && <Lock className="h-3 w-3" />}
                                {isAdmin || isOwnCustomApt(apt) ? 'Editar' : 'Obs. / Status'}
                              </button>
                            )}
                            {!isAdmin && isOwnCustomApt(apt) && (
                              <button
                                type="button"
                                onClick={() => void handleDelete(apt)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                Excluir
                              </button>
                            )}
                            {!customApt &&
                              (apt.status === 'Agendado' || apt.status === 'Em Andamento') &&
                              !apt.cancellationPending &&
                              (isAdmin || isAssignedEmployeeForApt(apt)) &&
                              (() => {
                                const empArrWin = getEmployeeArrivalWindowInfo(
                                  apt.date,
                                  apt.time,
                                  nowMs,
                                );
                                const empCancelLocked =
                                  isEmployee &&
                                  !isAdmin &&
                                  apt.status === 'Agendado' &&
                                  !apt.arrivalCheckinEmployeeSignature &&
                                  !apt.arrivalEmployeeSignature &&
                                  !apt.arrivalClientSignature &&
                                  empArrWin.phase === 'before_window';
                                return (
                                  <button
                                    type="button"
                                    disabled={empCancelLocked}
                                    onClick={() => {
                                      if (empCancelLocked) return;
                                      setError(null);
                                      const noShow = getClientNoShowWindowInfo(
                                        apt.date,
                                        apt.time,
                                        nowMs,
                                      );
                                      setCancelReasonType(
                                        noShow.available ? 'client_absent' : 'client_declined',
                                      );
                                      setCancelReasonText('');
                                      setCancelDoorPhoto(null);
                                      setCancellingApt(apt);
                                    }}
                                    title={
                                      empCancelLocked
                                        ? `Libera na chegada ao local (${empArrWin.windowStartFormatted || ''})`
                                        : undefined
                                    }
                                    className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                                      empCancelLocked
                                        ? 'text-[#747E7A] dark:text-[#747E7A] cursor-not-allowed'
                                        : 'text-red-700 dark:text-red-400 hover:underline cursor-pointer'
                                    }`}
                                  >
                                    {empCancelLocked ? (
                                      <Lock className="h-3 w-3" />
                                    ) : (
                                      <Ban className="h-3 w-3" />
                                    )}
                                    {empCancelLocked
                                      ? `Cancelar (${empArrWin.windowStartFormatted || 'aguarde'})`
                                      : 'Cancelar'}
                                  </button>
                                );
                              })()}
                            {isEmployee &&
                              !customApt &&
                              (apt.status === 'Agendado' || apt.status === 'Em Andamento') &&
                              !apt.clientOutOfPlan &&
                              !apt.cancellationPending &&
                              isAssignedEmployeeForApt(apt) && (
                                <a
                                  href={buildEmployeeSupportCancellationWhatsappUrl({
                                    employeeName: currentEmployeeName,
                                    clientName: apt.clientName,
                                    serviceTitle: `${apt.type} — ${apt.title}`,
                                    date: apt.date,
                                    time: apt.time,
                                    protocol: apt.protocol,
                                    supportPhone: SUPPORT_WHATSAPP_NUMBER,
                                  })}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 dark:text-rose-400 hover:underline"
                                >
                                  <MessageCircle className="h-3 w-3 text-[#25D366]" />
                                  Suporte pra Cancelar
                                </a>
                              )}
                            {isAdmin && apt.clientWhatsapp && (
                              <a
                                href={buildWhatsappReminderUrl({
                                  whatsapp: apt.clientWhatsapp,
                                  clientName: apt.clientName,
                                  type: apt.type,
                                  date: apt.date,
                                  time: apt.time,
                                  address: apt.address,
                                  protocol: apt.protocol,
                                })}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                              >
                                WhatsApp Business
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Visão ANUAL */}
      {mode === 'anual' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {MONTH_NAMES.map((mName, monthIdx) => {
            const year = cursorDate.getFullYear();
            const prefix = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
            const monthApts = appointments.filter((a) => a.date.startsWith(prefix));
            const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
            const firstWeekday = new Date(year, monthIdx, 1).getDay();

            return (
              <div
                key={mName}
                className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      setCursorDate(new Date(year, monthIdx, 1));
                      setMode('mensal');
                    }}
                    className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
                  >
                    {mName}
                  </button>
                  <span className="text-xs font-semibold text-[#5C6561] dark:text-[#9CA6A1] tabular-nums">
                    {monthApts.length} {monthApts.length === 1 ? 'evento' : 'eventos'}
                  </span>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-[#747E7A] dark:text-[#747E7A]">
                  {WEEKDAYS_SHORT.map((w) => (
                    <span key={w}>{w[0]}</span>
                  ))}
                  {Array.from({ length: firstWeekday }, (_, i) => (
                    <span key={`empty-${i}`} />
                  ))}
                  {Array.from({ length: daysInMonth }, (_, i) => {
                    const dayNum = i + 1;
                    const dateStr = `${prefix}-${String(dayNum).padStart(2, '0')}`;
                    const hasApt = monthApts.some((a) => a.date === dateStr);
                    return (
                      <button
                        key={dateStr}
                        type="button"
                        onClick={() => {
                          setCursorDate(new Date(year, monthIdx, dayNum));
                          setSelectedDay(dateStr);
                          setMode('mensal');
                        }}
                        className={`h-6 w-6 mx-auto rounded-full text-[11px] tabular-nums transition cursor-pointer ${
                          hasApt
                            ? 'bg-[#10B981] font-bold text-[#161918] border border-[#059669]'
                            : 'text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                        }`}
                      >
                        {dayNum}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lista Completa Cronológica (útil em mobile e conferência rápida) */}
      <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4">
        {(() => {
          const statusCounts: Record<AppointmentStatus, number> = {
            Agendado: appointments.filter((a) => a.status === 'Agendado').length,
            'Em Andamento': appointments.filter((a) => a.status === 'Em Andamento').length,
            Concluído: appointments.filter((a) => a.status === 'Concluído').length,
            Cancelado: appointments.filter((a) => a.status === 'Cancelado').length,
          };
          const filteredBottomAppointments = [...appointments]
            .filter((a) => listStatusFilter === 'Todos' || a.status === listStatusFilter)
            .sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
          const filterOptions: Array<{
            id: 'Todos' | AppointmentStatus;
            label: string;
            count: number;
            activeClass: string;
          }> = [
            {
              id: 'Todos',
              label: 'Todos',
              count: appointments.length,
              activeClass: 'bg-[#161918] dark:bg-[#262B29] text-white border-[#161918] dark:border-[#10B981]/70',
            },
            {
              id: 'Agendado',
              label: 'Agendado',
              count: statusCounts.Agendado,
              activeClass: 'bg-amber-600 text-white border-amber-600',
            },
            {
              id: 'Em Andamento',
              label: 'Em Andamento',
              count: statusCounts['Em Andamento'],
              activeClass: 'bg-sky-700 text-white border-sky-700',
            },
            {
              id: 'Concluído',
              label: 'Concluído',
              count: statusCounts.Concluído,
              activeClass: 'bg-emerald-700 text-white border-emerald-700',
            },
            {
              id: 'Cancelado',
              label: 'Cancelado',
              count: statusCounts.Cancelado,
              activeClass: 'bg-red-700 text-white border-red-700',
            },
          ];

          return (
            <>
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Próximos e Recentes Compromissos ({filteredBottomAppointments.length})
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  {filterOptions.map((opt) => {
                    const active = listStatusFilter === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setListStatusFilter(opt.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                          active
                            ? opt.activeClass
                            : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                        }`}
                      >
                        <span>{opt.label}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-mono-num ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#262B29] dark:text-[#D5DDD9]'
                          }`}
                        >
                          {opt.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredBottomAppointments.length === 0 ? (
                <p className="text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                  {listStatusFilter === 'Todos'
                    ? 'Nenhum compromisso registrado.'
                    : `Nenhum compromisso com status "${listStatusFilter}".`}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredBottomAppointments.map((apt) => {
                const blockedByArrival = isBlockedByArrivalForEmployee(apt);
                const arrivalReady = isArrivalConfirmed(apt);
                const aptClientNotes = getClientNotesForAppointment(apt);
                const allEmpConfirmed =
                  aptClientNotes.length > 0 &&
                  aptClientNotes.every((n) => Boolean(n.employeeDeliverySignature));
                const allClientConfirmed =
                  aptClientNotes.length > 0 &&
                  aptClientNotes.every((n) => Boolean(n.clientConfirmationSignature));
                const canShowMaterialConfirm =
                  canRegisterMaterialCompletion(apt) && apt.status !== 'Cancelado';
                const customApt = isCustomApt(apt);
                const canInitiateArrival =
                  !customApt &&
                  apt.status === 'Agendado' &&
                  isAssignedEmployeeForApt(apt) &&
                  !apt.arrivalPending &&
                  !arrivalReady;
                const listArrivalWindow = getEmployeeArrivalWindowInfo(
                  apt.date,
                  apt.time,
                  nowMs,
                );
                const canClientSignArrival =
                  !customApt &&
                  isClient &&
                  apt.status === 'Agendado' &&
                  apt.arrivalPending &&
                  Boolean(apt.arrivalEmployeeSignature);
                const listNoShowInfo = getEmployeeNoShowWindowInfo(
                  apt.date,
                  apt.time,
                  nowMs,
                );
                const employeeDidNotSign =
                  !customApt &&
                  apt.status === 'Agendado' &&
                  !hasArrivalCheckin(apt) &&
                  !apt.arrivalEmployeeSignature &&
                  !apt.arrivalClientSignature;
                const canClientCancelListNoShow =
                  isClient && employeeDidNotSign && listNoShowInfo.available;
                const waitingListNoShowWindow =
                  isClient &&
                  employeeDidNotSign &&
                  !listNoShowInfo.available &&
                  listNoShowInfo.scheduledMs !== null &&
                  nowMs >= listNoShowInfo.scheduledMs;
                const canClientRenewList = isClient && apt.status === 'Cancelado';
                const isListExpanded = expandedListAptIds.has(apt.id);
                if (!isListExpanded) {
                  return (
                    <button
                      key={apt.id}
                      type="button"
                      onClick={() => toggleSetId(setExpandedListAptIds, apt.id)}
                      className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeClass(apt.status)}`}
                            >
                              {apt.status}
                            </span>
                            {(() => {
                              const latestAlt = getAptLatestAlteration(
                                apt,
                                apt.inspectionId
                                  ? inspections.find((i) => i.id === apt.inspectionId)
                                  : inspections.find((i) => i.appointmentId === apt.id),
                              );
                              if (
                                latestAlt &&
                                (!latestAlt.clientSignature ||
                                  (latestAlt.requiresEmployeeSignature && !latestAlt.employeeSignature))
                              ) {
                                return (
                                  <span className="rounded bg-[#161918] dark:bg-[#262B29] px-1.5 py-0.5 text-[9px] font-bold text-[#F8FAF9] border border-[#10B981]/60">
                                    Assinar Alteração
                                  </span>
                                );
                              }
                              return null;
                            })()}
                            {apt.cancellationPending && (
                              <span className="rounded bg-rose-100 dark:bg-rose-950/55 px-1.5 py-0.5 text-[9px] font-bold text-rose-800 dark:text-rose-300">
                                Cancelamento Pendente
                              </span>
                            )}
                          </div>
                          <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A]" />
                        </div>
                        <p className="mt-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {apt.title}
                        </p>
                        <p className="text-[11px] font-medium text-[#161918] dark:text-[#F8FAF9] truncate">
                          {apt.type}
                        </p>
                        <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] truncate">
                          {apt.clientName}
                          {apt.clientOutOfPlan ? ' · Cliente fora do Plano atualmente' : ''}
                        </p>
                      </div>
                      <p className="text-[11px] font-mono-num text-[#747E7A] dark:text-[#747E7A]">
                        {formatDateBR(apt.date)} · {apt.time}
                      </p>
                    </button>
                  );
                }
                return (
                <div
                  key={apt.id}
                  className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-3 shadow-sm"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleSetId(setExpandedListAptIds, apt.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleSetId(setExpandedListAptIds, apt.id);
                      }
                    }}
                    className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer hover:opacity-85 transition"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`rounded border px-2 py-0.5 font-semibold ${statusBadgeClass(apt.status)}`}
                      >
                        {apt.status}
                      </span>
                      <span className="font-semibold text-[#161918] dark:text-[#F8FAF9]">{apt.type}</span>
                      <span className="text-[#747E7A] dark:text-[#747E7A]">·</span>
                      <span className="font-mono-num font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                        {formatDateBR(apt.date)} às{' '}
                        {formatTimeRangeWithDuration(apt.time, apt.durationMinutes)}
                      </span>
                      {apt.protocol && (
                        <>
                          <span className="text-[#747E7A] dark:text-[#747E7A]">·</span>
                          <span className="font-mono-num text-[#4B5450] dark:text-[#BCC7C2]">
                            {apt.protocol}
                          </span>
                        </>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                      <ChevronUp className="h-3.5 w-3.5" />
                      Recolher
                    </span>
                  </div>
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1.5">
                    <p className="text-sm font-bold text-[#161918] dark:text-[#F8FAF9] flex flex-wrap items-center gap-1.5">
                      <span>{apt.title} — {apt.clientName}</span>
                      {apt.clientOutOfPlan && (
                        <span className="rounded border border-amber-300 dark:border-amber-700/60 bg-amber-100 dark:bg-amber-950/55 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200">
                          Cliente fora do Plano atualmente
                        </span>
                      )}
                    </p>
                    {apt.address && (
                      <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1] flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        <span>{apt.address}</span>
                      </p>
                    )}
                    {apt.assignedEmployeeNames && apt.assignedEmployeeNames.length > 0 && (
                      <p className="text-xs text-[#161918] dark:text-[#F8FAF9] font-medium flex items-center gap-1.5">
                        <HardHat className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981] shrink-0" />
                        <span>
                          Técnico(s):{' '}
                          {formatTeamWithPhones(
                            apt.assignedEmployeeNames,
                            apt.assignedEmployeePhones,
                          )}
                          {apt.assignedEmployeeNames.length > 1 && apt.signatureEmployeeName
                            ? ` · Responsável pela assinatura: ${apt.signatureEmployeeName}`
                            : ''}
                        </span>
                      </p>
                    )}
                    {hasArrivalCheckin(apt) && (
                      <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/30 p-2.5 space-y-2">
                        <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                          <Camera className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                          Cheguei no Local Registrado pelo Funcionário
                          {apt.arrivalCheckinAt ? ` (${formatDateTimeBR(apt.arrivalCheckinAt)})` : ''}
                        </p>
                        <div className="flex flex-col sm:flex-row sm:items-start gap-2.5">
                          {apt.arrivalCheckinPhoto && (
                            <RequestMediaThumb
                              media={apt.arrivalCheckinPhoto}
                              onClick={() => setMaterialLightboxMedia(apt.arrivalCheckinPhoto ?? null)}
                            />
                          )}
                          <div className="flex-1">
                            {renderSavedArrivalBox(
                              'Assinatura "Cheguei no Local" — Funcionário',
                              apt.arrivalCheckinEmployeeSignature,
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                    {apt.status === 'Agendado' && apt.arrivalPending && (
                      <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/40 p-2.5 space-y-1.5">
                        <p className="text-xs font-bold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
                          Fui Recebido no Local assinado pelo funcionário — Aguardando assinatura do cliente (não precisa Assinatura Admin)
                        </p>
                        {renderSavedArrivalBox(
                          'Assinatura "Fui Recebido no Local" — Funcionário',
                          apt.arrivalEmployeeSignature,
                        )}
                      </div>
                    )}
                    {waitingListNoShowWindow && (
                      <p className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-2.5 py-1.5 text-xs text-amber-950 dark:text-amber-100">
                        Aguardando chegada do funcionário — se não assinar até{' '}
                        <strong className="font-mono-num">
                          {listNoShowInfo.unlockTimeFormatted}
                        </strong>{' '}
                        (faltam {listNoShowInfo.minutesRemaining} min), você poderá assinar o cancelamento sem perder crédito.
                      </p>
                    )}
                    {canClientCancelListNoShow && (
                      <p className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-2.5 py-1.5 text-xs text-red-900 dark:text-red-200">
                        <strong>Passaram 20 minutos ({listNoShowInfo.unlockTimeFormatted}):</strong>{' '}
                        o funcionário não assinou a chegada. Você pode assinar o cancelamento abaixo para <strong>devolver seu crédito</strong> e renovar o agendamento.
                      </p>
                    )}
                    {apt.status === 'Cancelado' && (apt.cancellationReason || apt.cancellationClientSignature || apt.cancellationEmployeeSignature || apt.cancellationPhoto) && (
                      <div className="space-y-1.5">
                        {apt.cancellationReason && (
                          <p className="text-xs font-semibold text-red-700 dark:text-red-400">
                            {apt.cancellationReason}
                            {apt.creditForfeited
                              ? ' (Crédito utilizado perdido.)'
                              : apt.creditRefunded
                                ? ' (Crédito devolvido/preservado.)'
                                : ''}
                          </p>
                        )}
                        {apt.cancellationPhoto && (
                          <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/40 p-2 flex items-center gap-2.5">
                            <RequestMediaThumb
                              media={apt.cancellationPhoto}
                              onClick={() => setMaterialLightboxMedia(apt.cancellationPhoto ?? null)}
                            />
                            <span className="text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9]">
                              Foto da porta/local fechado (comprovação do funcionário)
                            </span>
                          </div>
                        )}
                        {apt.cancellationEmployeeSignature &&
                          renderSavedArrivalBox(
                            'Assinatura de Cancelamento — Funcionário',
                            apt.cancellationEmployeeSignature,
                          )}
                        {apt.cancellationClientSignature &&
                          renderSavedArrivalBox(
                            apt.cancellationEmployeeNoShow
                              ? 'Assinatura do Cliente (Técnico não compareceu · +20 min)'
                              : 'Assinatura de Cancelamento — Cliente',
                            apt.cancellationClientSignature,
                          )}
                      </div>
                    )}
                    {isArrivalConfirmed(apt) &&
                      (apt.arrivalEmployeeSignature || apt.arrivalClientSignature) && (
                        <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-sky-50/40 dark:bg-sky-950/40 p-2.5 space-y-1.5">
                          <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300" />
                            Chegada no Local Assinada (Funcionário e Cliente)
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {renderSavedArrivalBox(
                              'Funcionário (há responsável no local)',
                              apt.arrivalEmployeeSignature,
                            )}
                            {renderSavedArrivalBox(
                              'Cliente (recebeu o funcionário no local)',
                              apt.arrivalClientSignature,
                            )}
                          </div>
                        </div>
                      )}
                    {renderScheduleAlterationBanner({
                      apt,
                      linkedInsp: apt.inspectionId
                        ? inspections.find((i) => i.id === apt.inspectionId)
                        : inspections.find((i) => i.appointmentId === apt.id),
                      isAdmin,
                      isClient,
                      isEmployee,
                      currentUserId,
                      onClientSignClick: () => {
                        setError(null);
                        setSigningAlterationApt(apt);
                      },
                      onEmployeeSignClick: () => {
                        setError(null);
                        setSigningAlterationApt(apt);
                      },
                    })}
                    {renderPendingCancellationBanner({
                      apt,
                      isAdmin,
                      isClient,
                      isEmployee,
                      currentUserId,
                      onSignClick: () => {
                        setError(null);
                        setSigningCancelApt(apt);
                      },
                      onFinalizeNoClientClick: () => {
                        setError(null);
                        setFinalizeNoClientNotes('');
                        setFinalizeNoClientApt(apt);
                      },
                    })}
                    {renderAppointmentTimeLog(
                      apt,
                      apt.inspectionId
                        ? inspections.find((i) => i.id === apt.inspectionId)
                        : inspections.find((i) => i.appointmentId === apt.id),
                    )}
                    {blockedByArrival && (
                      <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                        <Lock className="h-3.5 w-3.5 shrink-0" />
                        Chegada pendente: assine a chegada (Funcionário + Cliente) para liberar vistoria, baixa e status. Suporte via WhatsApp Business liberado.
                      </p>
                    )}
                  </div>

                  {apt.clientOutOfPlan ? (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {(() => {
                        const gcalSync = apt.googleCalendarSyncByUserId?.[currentUserId];
                        return (
                          <>
                            <button
                              type="button"
                              onClick={() => openGoogleCalendarModal(apt)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                            >
                              <CalendarPlus className="h-3.5 w-3.5 text-[#4285F4]" />
                              {gcalSync ? 'Atualizar Google Agenda' : 'Marcar no Google Agenda'}
                            </button>
                            {gcalSync?.htmlLink && (
                              <a
                                href={gcalSync.htmlLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Abrir
                              </a>
                            )}
                          </>
                        );
                      })()}
                      {isStaff && apt.status === 'Concluído' && apt.receiptNumber && (
                        <button
                          type="button"
                          onClick={() => setViewingReceiptApt(apt)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                        >
                          <FileText className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                          Comprovante {apt.receiptNumber}
                        </button>
                      )}
                      {isStaff && apt.inspectionId && onOpenInspection && (
                        <button
                          type="button"
                          onClick={() => onOpenInspection(apt.inspectionId!)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer"
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" />
                          Ver Vistoria
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => openEditModal(apt)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Detalhes
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isClient &&
                        !customApt &&
                        (apt.status === 'Agendado' || apt.status === 'Em Andamento') &&
                        !apt.cancellationPending && (
                          <>
                            <a
                              href={buildSupportRescheduleWhatsappUrl({
                                clientName: apt.clientName,
                                serviceTitle: `${apt.type} — ${apt.title}`,
                                date: apt.date,
                                time: apt.time,
                                protocol: apt.protocol,
                                supportPhone: SUPPORT_WHATSAPP_NUMBER,
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#25D366]/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45"
                            >
                              <MessageCircle className="h-3.5 w-3.5 text-[#25D366]" />
                              Suporte pra Remarcar (WhatsApp Business)
                            </a>
                            <a
                              href={buildSupportCancellationWhatsappUrl({
                                clientName: apt.clientName,
                                serviceTitle: `${apt.type} — ${apt.title}`,
                                date: apt.date,
                                time: apt.time,
                                protocol: apt.protocol,
                                supportPhone: SUPPORT_WHATSAPP_NUMBER,
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-rose-800 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/45"
                            >
                              <MessageCircle className="h-3.5 w-3.5 text-[#25D366]" />
                              Suporte pra Cancelar (WhatsApp Business)
                            </a>
                          </>
                        )}
                      {isClient &&
                        !customApt &&
                        apt.status === 'Agendado' &&
                        !hasArrivalCheckin(apt) &&
                        !apt.arrivalPending &&
                        !apt.arrivalClientSignature && (
                          <button
                            type="button"
                            onClick={() => {
                              setError(null);
                              setPostponeNotes('');
                              setPostponingApt(apt);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-amber-100 dark:hover:bg-amber-950/45 cursor-pointer"
                          >
                            <Clock className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                            Adiar Agendamento
                          </button>
                        )}
                      {canClientCancelListNoShow && (
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setNoShowCancelNotes('');
                            setClientNoShowCancelApt(apt);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 cursor-pointer"
                        >
                          <PenTool className="h-3.5 w-3.5" />
                          Cancelar s/ Perder Crédito (Técnico +20 min)
                        </button>
                      )}
                      {!customApt && canClientRenewList && (
                        !apt.renewedToRequestId ? (
                          <button
                            type="button"
                            onClick={() => {
                              setError(null);
                              setRenewAptNotes(
                                `Renovação de agendamento cancelado (${formatDateBR(apt.date)} às ${apt.time})${apt.notes ? ` — ${apt.notes}` : ''}`,
                              );
                              setRenewingApt(apt);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Renovar Agendamento
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Agendamento Renovado
                          </span>
                        )
                      )}
                      {isClient && isOwnCustomApt(apt) && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(apt)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(apt)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-800/60 bg-red-50 dark:bg-red-950/35 px-3 py-1.5 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Excluir
                          </button>
                        </>
                      )}
                      {canInitiateArrival && (() => {
                        const checkedIn = hasArrivalCheckin(apt);
                        const canReceive = checkedIn && listArrivalWindow.canConfirm;
                        return (
                          <>
                            {!checkedIn ? (
                              <button
                                type="button"
                                disabled={!listArrivalWindow.canConfirm}
                                onClick={() => {
                                  if (!listArrivalWindow.canConfirm) return;
                                  setError(null);
                                  setCheckinPhoto(null);
                                  setShowCheckinCamera(false);
                                  setCheckinArrivalApt(apt);
                                }}
                                title={
                                  listArrivalWindow.canConfirm
                                    ? `Janela aberta até ${listArrivalWindow.windowEndFormatted}`
                                    : listArrivalWindow.phase === 'before_window'
                                      ? `Libera ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} min antes (${listArrivalWindow.windowStartFormatted}) até ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} min depois (${listArrivalWindow.windowEndFormatted})`
                                      : `Prazo encerrado às ${listArrivalWindow.windowEndFormatted}`
                                }
                                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                                  listArrivalWindow.canConfirm
                                    ? 'bg-[#161918] dark:bg-[#262B29] text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer'
                                    : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#4B5450] dark:text-[#BCC7C2] cursor-not-allowed'
                                }`}
                              >
                                {listArrivalWindow.canConfirm ? (
                                  <Camera className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                                ) : (
                                  <Lock className="h-3.5 w-3.5" />
                                )}
                                {listArrivalWindow.canConfirm
                                  ? `Cheguei no Local (até ${listArrivalWindow.windowEndFormatted})`
                                  : listArrivalWindow.phase === 'before_window'
                                    ? `Cheguei no Local (${listArrivalWindow.windowStartFormatted}–${listArrivalWindow.windowEndFormatted})`
                                    : 'Prazo encerrado (cancelado)'}
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-2.5 py-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Cheguei no Local ✓
                              </span>
                            )}
                            <button
                              type="button"
                              disabled={!canReceive}
                              onClick={() => {
                                if (!canReceive) return;
                                setError(null);
                                setStartingArrivalApt(apt);
                              }}
                              title={
                                !checkedIn
                                  ? 'Registre primeiro "Cheguei no Local" (foto + assinatura)'
                                  : !listArrivalWindow.canConfirm
                                    ? `Libera entre ${listArrivalWindow.windowStartFormatted} e ${listArrivalWindow.windowEndFormatted}`
                                    : `Janela aberta até ${listArrivalWindow.windowEndFormatted}`
                              }
                              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                                canReceive
                                  ? 'bg-sky-700 text-white hover:bg-sky-800 cursor-pointer'
                                  : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#4B5450] dark:text-[#BCC7C2] cursor-not-allowed'
                              }`}
                            >
                              {canReceive ? (
                                <MapPin className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                              ) : (
                                <Lock className="h-3.5 w-3.5" />
                              )}
                              Fui Recebido no Local
                            </button>
                          </>
                        );
                      })()}
                      {canClientSignArrival && (
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setClientConfirmingArrivalApt(apt);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800 cursor-pointer"
                        >
                          <PenTool className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                          Assinar Recebimento no Local
                        </button>
                      )}
                      {isStaff &&
                        canShowMaterialConfirm &&
                        (isAdmin || isAssignedEmployeeForApt(apt)) && (
                          <button
                            type="button"
                            disabled={!arrivalReady}
                            onClick={() => {
                              if (!arrivalReady) return;
                              setError(null);
                              setConfirmingDeliveryNoteId(null);
                              setConfirmingClientReceiptNoteId(null);
                              setConfirmMaterialsApt(apt);
                            }}
                            title={
                              !arrivalReady
                                ? 'Confirme e assine a chegada no local (Funcionário + Cliente) primeiro'
                                : undefined
                            }
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                              !arrivalReady
                                ? 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#5C6561] dark:text-[#9CA6A1] cursor-not-allowed'
                                : allEmpConfirmed
                                  ? 'border border-emerald-300 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-950/45 cursor-pointer'
                                  : 'bg-[#161918] dark:bg-[#262B29] text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer'
                            }`}
                          >
                            {!arrivalReady ? (
                              <Lock className="h-3.5 w-3.5" />
                            ) : (
                              <Package className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                            )}
                            Confirmar Materiais para o Cliente
                            {aptClientNotes.length > 0 ? ` (${aptClientNotes.length})` : ''}
                          </button>
                        )}
                      {isClient && canShowMaterialConfirm && aptClientNotes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setConfirmingDeliveryNoteId(null);
                            setConfirmingClientReceiptNoteId(null);
                            setConfirmMaterialsApt(apt);
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                            allClientConfirmed
                              ? 'border border-emerald-300 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-950/45'
                              : 'bg-[#161918] dark:bg-[#262B29] text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A]'
                          }`}
                        >
                          <Package className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                          {allClientConfirmed
                            ? 'Materiais Confirmados ✓'
                            : `Confirmar Materiais (${aptClientNotes.length})`}
                        </button>
                      )}
                      {isStaff && apt.inspectionId && onOpenInspection && (
                        <button
                          type="button"
                          disabled={blockedByArrival}
                          onClick={() => {
                            if (blockedByArrival) return;
                            onOpenInspection(apt.inspectionId!);
                          }}
                          title={
                            blockedByArrival
                              ? 'Assine a chegada no local (Funcionário + Cliente) para liberar'
                              : undefined
                          }
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                            blockedByArrival
                              ? 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#5C6561] dark:text-[#9CA6A1] cursor-not-allowed'
                              : 'bg-[#10B981] text-[#161918] border border-[#059669] hover:bg-[#059669] hover:text-[#F8FAF9] cursor-pointer'
                          }`}
                        >
                          {blockedByArrival ? (
                            <Lock className="h-3.5 w-3.5" />
                          ) : (
                            <ClipboardCheck className="h-3.5 w-3.5" />
                          )}
                          {isEmployee ? 'Fazer Vistoria' : 'Abrir Vistoria'}
                        </button>
                      )}
                      {isAdmin && apt.clientWhatsapp && (
                        <a
                          href={buildWhatsappReminderUrl({
                            whatsapp: apt.clientWhatsapp,
                            clientName: apt.clientName,
                            type: apt.type,
                            date: apt.date,
                            time: apt.time,
                            address: apt.address,
                            protocol: apt.protocol,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A]"
                        >
                          <MessageCircle className="h-3.5 w-3.5 text-[#10B981]" />
                          Lembrar no WhatsApp Business
                        </a>
                      )}
                      {isEmployee &&
                        !customApt &&
                        (apt.status === 'Agendado' || apt.status === 'Em Andamento') &&
                        !apt.clientOutOfPlan &&
                        !apt.cancellationPending &&
                        isAssignedEmployeeForApt(apt) && (
                          <a
                            href={buildEmployeeSupportCancellationWhatsappUrl({
                              employeeName: currentEmployeeName,
                              clientName: apt.clientName,
                              serviceTitle: `${apt.type} — ${apt.title}`,
                              date: apt.date,
                              time: apt.time,
                              protocol: apt.protocol,
                              supportPhone: SUPPORT_WHATSAPP_NUMBER,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-rose-800 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/45"
                          >
                            <MessageCircle className="h-3.5 w-3.5 text-[#25D366]" />
                            Suporte pra Cancelar (WhatsApp Business)
                          </a>
                        )}
                      {isStaff &&
                        (apt.status === 'Agendado' || apt.status === 'Em Andamento') &&
                        canRegisterMaterialCompletion(apt) &&
                        (isAdmin || isAssignedEmployeeForApt(apt)) &&
                        (canUserGiveMaterialNote(apt) ? (
                          <button
                            type="button"
                            onClick={() => openCompleteModal(apt)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 px-3 py-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer"
                          >
                            <PenTool className="h-3.5 w-3.5" />
                            Dar Baixa (Nota &amp; Assinaturas)
                          </button>
                        ) : blockedByArrival ? (
                          <button
                            type="button"
                            disabled
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-3 py-1.5 text-xs font-semibold text-[#747E7A] dark:text-[#747E7A] cursor-not-allowed"
                          >
                            <Lock className="h-3.5 w-3.5" />
                            Dar Baixa (Chegada Pendente)
                          </button>
                        ) : null)}
                      {isStaff && apt.status === 'Concluído' && apt.receiptNumber && (
                        <button
                          type="button"
                          onClick={() => setViewingReceiptApt(apt)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                        >
                          <FileText className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                          Comprovante {apt.receiptNumber}
                        </button>
                      )}
                      {isStaff && (isAdmin || (!isInspectionApt(apt) && !apt.inspectionId)) && (
                        <button
                          type="button"
                          disabled={blockedByArrival}
                          onClick={() => openEditModal(apt)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                            blockedByArrival
                              ? 'border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] text-[#747E7A] dark:text-[#747E7A] cursor-not-allowed'
                              : 'border-[#D4DDD8] dark:border-[#353D3A] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer'
                          }`}
                        >
                          {blockedByArrival ? (
                            <Lock className="h-3.5 w-3.5" />
                          ) : (
                            <Edit3 className="h-3.5 w-3.5" />
                          )}
                          {isAdmin
                            ? apt.status === 'Concluído' || apt.status === 'Cancelado'
                              ? 'Detalhes'
                              : 'Alterar'
                            : isOwnCustomApt(apt)
                              ? 'Editar'
                              : 'Obs. / Status'}
                        </button>
                      )}
                      {!isAdmin && isOwnCustomApt(apt) && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(apt)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-800/60 bg-red-50 dark:bg-red-950/35 px-3 py-1.5 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Excluir
                        </button>
                      )}
                      {isStaff &&
                        !customApt &&
                        (apt.status === 'Agendado' || apt.status === 'Em Andamento') &&
                        !apt.cancellationPending &&
                        (isAdmin || isAssignedEmployeeForApt(apt)) &&
                        (() => {
                          const empArrWin = getEmployeeArrivalWindowInfo(
                            apt.date,
                            apt.time,
                            nowMs,
                          );
                          const empCancelLocked =
                            isEmployee &&
                            !isAdmin &&
                            apt.status === 'Agendado' &&
                            !apt.arrivalCheckinEmployeeSignature &&
                            !apt.arrivalEmployeeSignature &&
                            !apt.arrivalClientSignature &&
                            empArrWin.phase === 'before_window';
                          return (
                            <button
                              type="button"
                              disabled={empCancelLocked}
                              onClick={() => {
                                if (empCancelLocked) return;
                                setError(null);
                                const noShow = getClientNoShowWindowInfo(
                                  apt.date,
                                  apt.time,
                                  nowMs,
                                );
                                setCancelReasonType(
                                  noShow.available ? 'client_absent' : 'client_declined',
                                );
                                setCancelReasonText('');
                                setCancelDoorPhoto(null);
                                setCancellingApt(apt);
                              }}
                              title={
                                empCancelLocked
                                  ? `Libera na janela de chegada (${empArrWin.windowStartFormatted || ''})`
                                  : undefined
                              }
                              className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold ${
                                empCancelLocked
                                  ? 'border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] text-[#747E7A] dark:text-[#747E7A] cursor-not-allowed'
                                  : 'border-red-300 dark:border-red-800/60 bg-red-50 dark:bg-red-950/35 text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/45 cursor-pointer'
                              }`}
                            >
                              {empCancelLocked ? (
                                <Lock className="h-3.5 w-3.5" />
                              ) : (
                                <Ban className="h-3.5 w-3.5" />
                              )}
                              {empCancelLocked
                                ? `Cancelar (libera ${empArrWin.windowStartFormatted || ''})`
                                : 'Cancelar Atendimento'}
                            </button>
                          );
                        })()}
                      {(() => {
                        const gcalSync = apt.googleCalendarSyncByUserId?.[currentUserId];
                        return (
                          <>
                            <button
                              type="button"
                              onClick={() => openGoogleCalendarModal(apt)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                            >
                              <CalendarPlus className="h-3.5 w-3.5 text-[#4285F4]" />
                              {gcalSync ? 'Atualizar Google Agenda' : 'Marcar no Google Agenda'}
                            </button>
                            {gcalSync?.htmlLink && (
                              <a
                                href={gcalSync.htmlLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Abrir
                              </a>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  )}
                  </div>
                </div>
                );
                  })}
                </div>
              )}
            </>
          );
        })()}
      </div>
        </>
      )}

      {/* Modal Criar / Alterar Agendamento (Livre para todos + completo para Admin + campo para Colaborador) */}
      {showForm && (() => {
        const liveEditingApt = editingApt
          ? appointments.find((a) => a.id === editingApt.id) ?? alterSavedResult ?? editingApt
          : null;
        const editingLinkedInsp = liveEditingApt
          ? liveEditingApt.inspectionId
            ? inspections.find((i) => i.id === liveEditingApt.inspectionId)
            : inspections.find((i) => i.appointmentId === liveEditingApt.id)
          : null;
        const canAdminAlterExisting =
          isAdmin &&
          Boolean(liveEditingApt) &&
          !liveEditingApt!.clientOutOfPlan &&
          liveEditingApt!.status !== 'Concluído' &&
          liveEditingApt!.status !== 'Cancelado';

        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-2xl rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl max-h-[92vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
              <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                {liveEditingApt
                  ? isOwnCustomApt(liveEditingApt)
                    ? isEmployee
                      ? 'Editar Lembrete Pessoal'
                      : 'Editar Compromisso Livre'
                    : isAdmin
                      ? canAdminAlterExisting
                        ? 'Alterar Agendamento (Data, Horário e Funcionário)'
                        : 'Detalhes do Agendamento'
                      : 'Atualizar Atendimento de Campo'
                  : isEmployee
                    ? 'Novo Lembrete Pessoal'
                    : 'Novo Agendamento'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setAlterSavedResult(null);
                  onClearPreselectedClient?.();
                }}
                className="rounded-lg p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-sm text-red-800 dark:text-red-300">
                {error}
              </div>
            )}

            {liveEditingApt && isOwnCustomApt(liveEditingApt) ? (
              <form onSubmit={handleSave} className="space-y-4">
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/30 px-3 py-2 text-xs text-[#161918] dark:text-[#F8FAF9]">
                  {isAdmin ? (
                    <>
                      <strong>Compromisso Livre (Admin):</strong> você pode editar livremente data, horário, assunto, contato, local, equipe e status.
                    </>
                  ) : isEmployee ? (
                    <>
                      <strong>Lembrete Pessoal do Colaborador:</strong> funcionários não podem agendar serviços, atendimentos ou vistorias — somente lembretes pessoais.
                    </>
                  ) : (
                    <>
                      <strong>Agenda Pessoal do Cliente:</strong> limitado às funções da sua conta de cliente.
                    </>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    {isAdmin ? 'Categoria / Assunto *' : 'Função / Tipo Permitido *'}
                  </label>
                  {isAdmin ? (
                    <>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {CUSTOM_CATEGORY_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setFormType(preset)}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                              formType === preset
                                ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                                : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        required
                        value={formType}
                        onChange={(e) => setFormType(e.target.value)}
                        placeholder="Ou digite qualquer categoria personalizada..."
                        className="mt-2 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                      />
                    </>
                  ) : (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {availableNonAdminCategoryOptions.map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setFormType(opt.category)}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                            formType.toLowerCase() === opt.category.toLowerCase()
                              ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                              : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    {isAdmin ? 'Título / O que será feito *' : isEmployee ? 'Título do Lembrete Pessoal *' : 'Título / Descrição *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder={
                      isAdmin
                        ? 'Ex.: Reunião com fornecedor, Compra de material, Lembrete...'
                        : isEmployee
                          ? 'Ex.: Lembrar de separar EPI, Revisar ferramentas, Compromisso pessoal...'
                          : 'Ex.: Receber material no imóvel, Acompanhar serviço...'
                    }
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>

                {isAdmin && (
                  <div>
                    <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                      Cliente Cadastrado (opcional)
                    </label>
                    <select
                      value={formClientId}
                      onChange={(e) => handleClientChange(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    >
                      <option value="">— Sem cliente cadastrado (Compromisso Livre) —</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.status})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {isAdmin && !formClientId && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                        Nome do Contato / Pessoa / Empresa (opcional)
                      </label>
                      <input
                        type="text"
                        value={formCustomContactName}
                        onChange={(e) => setFormCustomContactName(e.target.value)}
                        placeholder="Ex.: Fornecedor Central, Arquiteta Ana..."
                        className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                        WhatsApp do Contato (opcional)
                      </label>
                      <input
                        type="text"
                        value={formCustomContactWhatsapp}
                        onChange={(e) => setFormCustomContactWhatsapp(e.target.value)}
                        placeholder="(31) 99999-9999"
                        className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">Data *</label>
                    <input
                      type="date"
                      required
                      value={formDate}
                      onChange={(e) => setFormDate(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">Horário *</label>
                    <input
                      type="time"
                      required
                      value={formTime}
                      onChange={(e) => setFormTime(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">Duração (min) *</label>
                    <input
                      type="number"
                      required
                      min={15}
                      max={1440}
                      step={15}
                      value={formDurationMinutes}
                      onChange={(e) => setFormDurationMinutes(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">Status</label>
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as AppointmentStatus)}
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    >
                      <option value="Agendado">Agendado</option>
                      {!isClient && !isEmployee && (
                        <option value="Em Andamento">Em Andamento</option>
                      )}
                      <option value="Concluído">Concluído</option>
                      <option value="Cancelado">Cancelado</option>
                    </select>
                  </div>
                </div>

                <div className={`grid grid-cols-1 ${!isClient && !isEmployee ? 'sm:grid-cols-2' : ''} gap-3`}>
                  <div>
                    <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                      {isClient
                        ? 'Endereço / Local no Imóvel (opcional)'
                        : isEmployee
                          ? 'Local (opcional)'
                          : 'Local / Endereço / Link (opcional)'}
                    </label>
                    <input
                      type="text"
                      value={formAddress}
                      onChange={(e) => setFormAddress(e.target.value)}
                      placeholder={
                        isClient
                          ? 'Ex.: Meu imóvel, portaria, apartamento...'
                          : isEmployee
                            ? 'Opcional — local do lembrete pessoal'
                            : 'Ex.: Endereço da obra, Almoxarifado...'
                      }
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                  </div>
                  {!isClient && !isEmployee && (
                    <div>
                      <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                        Referência / Protocolo (opcional)
                      </label>
                      <input
                        type="text"
                        value={formProtocol}
                        onChange={(e) => setFormProtocol(e.target.value)}
                        placeholder="Opcional"
                        className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {isAdmin && (
                  <div>
                    <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                      Funcionários Designados (opcional — deixe desmarcado se for só seu)
                    </label>
                    {employees.length === 0 ? (
                      <p className="mt-1 text-xs text-[#5C6561] dark:text-[#9CA6A1]">Nenhum funcionário cadastrado ainda.</p>
                    ) : (
                      <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-2.5">
                        {employees.map((emp) => {
                          const checked = formEmployeeIds.includes(emp.id);
                          return (
                            <label
                              key={emp.id}
                              className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition ${
                                checked
                                  ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] font-semibold text-[#161918] dark:text-[#F8FAF9]'
                                  : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleFormEmployee(emp.id)}
                                className="mt-0.5 h-3.5 w-3.5 accent-[#161918] dark:accent-[#10B981]"
                              />
                              <span className="min-w-0">
                                <span className="block truncate">{emp.name}</span>
                                <span className="block truncate text-[10px] font-normal text-[#5C6561] dark:text-[#9CA6A1]">
                                  {emp.specialty || 'Equipe Técnica'}
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">Observações</label>
                  <textarea
                    rows={2}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                  <button
                    type="button"
                    onClick={() => openGoogleCalendarModal(liveEditingApt)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                  >
                    <CalendarPlus className="h-4 w-4 text-[#4285F4]" />
                    {liveEditingApt.googleCalendarSyncByUserId?.[currentUserId]
                      ? 'Atualizar Google Agenda'
                      : 'Marcar no Google Agenda'}
                  </button>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setShowForm(false);
                        onClearPreselectedClient?.();
                      }}
                      className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-lg bg-[#10B981] px-5 py-2 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                    >
                      {saving ? 'Salvando...' : 'Salvar Alterações'}
                    </button>
                  </div>
                </div>
              </form>
            ) : isAdmin && liveEditingApt ? (
              <div className="space-y-4">
                {/* Resumo fixo atual */}
                <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#161918] dark:text-[#F8FAF9] text-sm">
                      Agendamento Fixo Atual · {liveEditingApt.title}
                    </span>
                    <span
                      className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(liveEditingApt.status)}`}
                    >
                      {liveEditingApt.status}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <span className="text-[#5C6561] dark:text-[#9CA6A1]">Data:</span>{' '}
                      <strong className="font-mono-num text-[#161918] dark:text-[#F8FAF9]">
                        {formatDateBR(liveEditingApt.date)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#5C6561] dark:text-[#9CA6A1]">Horário:</span>{' '}
                      <strong className="font-mono-num text-[#161918] dark:text-[#F8FAF9]">
                        {formatTimeRangeWithDuration(
                          liveEditingApt.time,
                          liveEditingApt.durationMinutes,
                        )}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#5C6561] dark:text-[#9CA6A1]">Cliente:</span>{' '}
                      <strong className="text-[#161918] dark:text-[#F8FAF9]">{liveEditingApt.clientName}</strong>
                      {liveEditingApt.clientOutOfPlan && (
                        <span className="ml-1.5 inline-block rounded border border-amber-300 dark:border-amber-700/60 bg-amber-100 dark:bg-amber-950/55 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200">
                          Cliente fora do Plano atualmente
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-[#262B29] dark:text-[#D5DDD9]">
                    <span className="text-[#5C6561] dark:text-[#9CA6A1]">Funcionário(s):</span>{' '}
                    <strong>
                      {liveEditingApt.assignedEmployeeNames?.length
                        ? formatTeamWithPhones(
                            liveEditingApt.assignedEmployeeNames,
                            liveEditingApt.assignedEmployeePhones,
                          )
                        : 'Nenhum designado'}
                    </strong>
                    {liveEditingApt.assignedEmployeeNames &&
                      liveEditingApt.assignedEmployeeNames.length > 1 &&
                      liveEditingApt.signatureEmployeeName &&
                      ` · Assina: ${liveEditingApt.signatureEmployeeName}`}
                  </p>
                </div>

                {/* Histórico + Botão WhatsApp Business imediato */}
                {renderScheduleAlterationBanner({
                  apt: liveEditingApt,
                  linkedInsp: editingLinkedInsp,
                  isAdmin: true,
                  isClient: false,
                })}

                {canAdminAlterExisting ? (
                  <div className="rounded-xl border-2 border-[#161918]/25 dark:border-[#10B981]/35 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-4">
                    <div className="space-y-0.5">
                      <h4 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                        <FileSignature className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                        Nova Data, Horário e Funcionário(s)
                      </h4>
                      <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                        Após definir as alterações, assine digitalmente abaixo. O sistema registrará sua assinatura e liberará o botão do WhatsApp Business para pedir a assinatura do cliente.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                          Nova Data *
                        </label>
                        <input
                          type="date"
                          required
                          value={formDate}
                          onChange={(e) => setFormDate(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                          Novo Horário *
                        </label>
                        <input
                          type="time"
                          required
                          value={formTime}
                          onChange={(e) => setFormTime(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                          Duração (min)
                        </label>
                        <input
                          type="number"
                          min={15}
                          max={1440}
                          step={15}
                          value={formDurationMinutes}
                          onChange={(e) => setFormDurationMinutes(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                        Funcionários Designados (selecione 1 ou mais)
                      </label>
                      {employees.length === 0 ? (
                        <p className="mt-1 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                          Nenhum funcionário cadastrado ainda.
                        </p>
                      ) : (
                        <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-2.5">
                          {employees.map((emp) => {
                            const checked = formEmployeeIds.includes(emp.id);
                            return (
                              <label
                                key={emp.id}
                                className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition ${
                                  checked
                                    ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] font-semibold text-[#161918] dark:text-[#F8FAF9]'
                                    : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleFormEmployee(emp.id)}
                                  className="mt-0.5 h-3.5 w-3.5 accent-[#161918] dark:accent-[#10B981]"
                                />
                                <span className="min-w-0">
                                  <span className="block truncate">{emp.name}</span>
                                  <span className="block truncate text-[10px] font-mono-num font-normal text-[#161918] dark:text-[#F8FAF9]">
                                    {emp.whatsapp}
                                  </span>
                                  <span className="block truncate text-[10px] font-normal text-[#5C6561] dark:text-[#9CA6A1]">
                                    {emp.specialty || 'Equipe Técnica'}
                                  </span>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {(isInspectionType(liveEditingApt.type) ||
                      Boolean(liveEditingApt.inspectionId)) &&
                      formEmployeeIds.length > 1 && (
                        <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-1.5">
                          <label className="block text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                            Funcionário Responsável pela Assinatura *
                          </label>
                          <select
                            value={
                              formEmployeeIds.includes(formSignatureEmployeeId)
                                ? formSignatureEmployeeId
                                : formEmployeeIds[0] || ''
                            }
                            onChange={(e) => setFormSignatureEmployeeId(e.target.value)}
                            className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm font-medium text-[#222725] dark:text-[#EEF2F0] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                          >
                            {formEmployeeIds.map((empId) => {
                              const emp = employees.find((item) => item.id === empId);
                              if (!emp) return null;
                              return (
                                <option key={emp.id} value={emp.id}>
                                  {emp.name}
                                  {emp.specialty ? ` — ${emp.specialty}` : ''}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      )}

                    <div>
                      <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                        Motivo da Alteração (opcional)
                      </label>
                      <input
                        type="text"
                        value={alterReason}
                        onChange={(e) => setAlterReason(e.target.value)}
                        placeholder="Ex.: Ajuste de rota ou pedido do cliente via WhatsApp"
                        className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                      />
                    </div>

                    <DigitalSignaturePad
                      defaultSignerName="Administrador Fabik"
                      declarationText={`Confirmo como Administrador a alteração do agendamento "${liveEditingApt.title}" (${liveEditingApt.clientName}) para ${formatDateBR(formDate)} às ${formTime}, e envio para confirmação e assinatura digital do cliente.`}
                      submitLabel="Assinar e Salvar Alteração"
                      submitting={alterSubmitting}
                      onCancel={() => {
                        setShowForm(false);
                        setAlterSavedResult(null);
                      }}
                      onConfirm={(sig) => void handleAdminAlterSchedule(sig)}
                    />
                  </div>
                ) : (
                  <p className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                    Agendamento com status <strong>{liveEditingApt.status}</strong> possui data, horário e equipe travados.
                  </p>
                )}

                {canAdminAlterExisting && (
                  <details className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-3.5">
                    <summary className="cursor-pointer text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                      Ajustes Gerais (Título, Endereço, Status e Observações — sem mudar data/hora/equipe)
                    </summary>
                    <form onSubmit={handleSave} className="mt-3 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                            Categoria *
                          </label>
                          <select
                            value={formType}
                            onChange={(e) => setFormType(e.target.value as AppointmentType)}
                            className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                          >
                            <option value="Vistoria Inicial">Vistoria Inicial</option>
                            <option value="Vistoria de Serviço">Vistoria de Serviço</option>
                            <option value="Serviço Normal">Serviço Normal</option>
                            <option value="Chamado de Emergência">Chamado de Emergência</option>
                          </select>
                          {createInitialBlock.blocked && (
                            <p className="mt-1 rounded border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 px-2 py-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                              {createInitialBlock.reason}
                            </p>
                          )}
                        </div>
                        {(() => {
                          const inspArrivalLocked =
                            (isInspectionType(liveEditingApt.type) ||
                              Boolean(liveEditingApt.inspectionId)) &&
                            !(
                              liveEditingApt.arrivalEmployeeSignature &&
                              liveEditingApt.arrivalClientSignature
                            );
                          return (
                            <div>
                              <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                                Status
                              </label>
                              <select
                                value={formStatus}
                                onChange={(e) => setFormStatus(e.target.value as AppointmentStatus)}
                                className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                              >
                                <option value="Agendado">Agendado</option>
                                <option value="Em Andamento" disabled={inspArrivalLocked}>
                                  Em Andamento
                                </option>
                                <option value="Concluído" disabled={inspArrivalLocked}>
                                  Concluído
                                </option>
                              </select>
                            </div>
                          );
                        })()}
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                          Título / Descrição Curta *
                        </label>
                        <input
                          type="text"
                          required
                          value={formTitle}
                          onChange={(e) => setFormTitle(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                            Endereço *
                          </label>
                          <input
                            type="text"
                            required
                            value={formAddress}
                            onChange={(e) => setFormAddress(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                            Protocolo Vinculado
                          </label>
                          <input
                            type="text"
                            value={formProtocol}
                            onChange={(e) => setFormProtocol(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                          Observações
                        </label>
                        <textarea
                          rows={2}
                          value={formNotes}
                          onChange={(e) => setFormNotes(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        />
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="submit"
                          disabled={saving || createInitialBlock.blocked}
                          className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer"
                        >
                          {saving ? 'Salvando...' : 'Salvar Ajustes Gerais'}
                        </button>
                      </div>
                    </form>
                  </details>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                  <button
                    type="button"
                    onClick={() => openGoogleCalendarModal(liveEditingApt)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                  >
                    <CalendarPlus className="h-4 w-4 text-[#4285F4]" />
                    {liveEditingApt.googleCalendarSyncByUserId?.[currentUserId]
                      ? 'Atualizar Google Agenda'
                      : 'Marcar no Google Agenda'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowForm(false);
                      setAlterSavedResult(null);
                    }}
                    className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            ) : (
            <form onSubmit={handleSave} className="space-y-4">
              {isAdmin ? (
                <>
                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] p-1">
                    <button
                      type="button"
                      onClick={() => handleSwitchCreateMode('free')}
                      className={`rounded-lg px-3 py-2 text-xs font-bold transition cursor-pointer ${
                        formMode === 'free'
                          ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                          : 'text-[#262B29] dark:text-[#D5DDD9] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                      }`}
                    >
                      Agendamento Livre (O que quiser)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchCreateMode('client')}
                      className={`rounded-lg px-3 py-2 text-xs font-bold transition cursor-pointer ${
                        formMode === 'client'
                          ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                          : 'text-[#262B29] dark:text-[#D5DDD9] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                      }`}
                    >
                      Atendimento de Cliente
                    </button>
                  </div>

                  {formMode === 'free' ? (
                    <>
                      <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/25 px-3 py-2 text-xs text-[#161918] dark:text-[#F8FAF9]">
                        Agende qualquer compromisso: reunião, orçamento, compra de material, visita externa, lembrete pessoal ou tarefa com ou sem cliente/funcionário.
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                          Categoria / Tipo do Compromisso *
                        </label>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {CUSTOM_CATEGORY_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setFormType(preset)}
                              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                                formType === preset
                                  ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                                  : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          required
                          value={formType}
                          onChange={(e) => setFormType(e.target.value)}
                          placeholder="Ou digite qualquer categoria que quiser..."
                          className="mt-2 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                          Título / O que você quer agendar *
                        </label>
                        <input
                          type="text"
                          required
                          value={formTitle}
                          onChange={(e) => setFormTitle(e.target.value)}
                          placeholder="Ex.: Reunião com fornecedor, Comprar materiais, Visita livre, Lembrete..."
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                          Vincular Cliente Cadastrado (opcional)
                        </label>
                        <select
                          value={formClientId}
                          onChange={(e) => handleClientChange(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        >
                          <option value="">— Sem cliente cadastrado (Compromisso Livre) —</option>
                          {users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name} ({u.status})
                            </option>
                          ))}
                        </select>
                      </div>

                      {!formClientId && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                              Pessoa / Empresa / Local (opcional)
                            </label>
                            <input
                              type="text"
                              value={formCustomContactName}
                              onChange={(e) => setFormCustomContactName(e.target.value)}
                              placeholder="Ex.: Fornecedor ABC, Banco, Escritório..."
                              className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                              WhatsApp do Contato (opcional)
                            </label>
                            <input
                              type="text"
                              value={formCustomContactWhatsapp}
                              onChange={(e) => setFormCustomContactWhatsapp(e.target.value)}
                              placeholder="(31) 99999-9999"
                              className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                            />
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">Data *</label>
                          <input
                            type="date"
                            required
                            value={formDate}
                            onChange={(e) => setFormDate(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">Horário *</label>
                          <input
                            type="time"
                            required
                            value={formTime}
                            onChange={(e) => setFormTime(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                            Duração (min) *
                          </label>
                          <input
                            type="number"
                            required
                            min={15}
                            max={1440}
                            step={15}
                            value={formDurationMinutes}
                            onChange={(e) => setFormDurationMinutes(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">Status</label>
                          <select
                            value={formStatus}
                            onChange={(e) => setFormStatus(e.target.value as AppointmentStatus)}
                            className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                          >
                            <option value="Agendado">Agendado</option>
                            <option value="Em Andamento">Em Andamento</option>
                            <option value="Concluído">Concluído</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                            Local / Endereço / Link (opcional)
                          </label>
                          <input
                            type="text"
                            value={formAddress}
                            onChange={(e) => setFormAddress(e.target.value)}
                            placeholder="Opcional — endereço, local ou link da reunião"
                            className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                            Referência / Protocolo (opcional)
                          </label>
                          <input
                            type="text"
                            value={formProtocol}
                            onChange={(e) => setFormProtocol(e.target.value)}
                            placeholder="Opcional"
                            className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                          Funcionários Designados (opcional — deixe desmarcado se for só seu)
                        </label>
                        {employees.length === 0 ? (
                          <p className="mt-1 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Nenhum funcionário cadastrado ainda.
                          </p>
                        ) : (
                          <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-2.5">
                            {employees.map((emp) => {
                              const checked = formEmployeeIds.includes(emp.id);
                              return (
                                <label
                                  key={emp.id}
                                  className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition ${
                                    checked
                                      ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] font-semibold text-[#161918] dark:text-[#F8FAF9]'
                                      : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleFormEmployee(emp.id)}
                                    className="mt-0.5 h-3.5 w-3.5 accent-[#161918] dark:accent-[#10B981]"
                                  />
                                  <span className="min-w-0">
                                    <span className="block truncate">{emp.name}</span>
                                    <span className="block truncate text-[10px] font-mono-num font-normal text-[#161918] dark:text-[#F8FAF9]">
                                      {emp.whatsapp}
                                    </span>
                                    <span className="block truncate text-[10px] font-normal text-[#5C6561] dark:text-[#9CA6A1]">
                                      {emp.specialty || 'Equipe Técnica'}
                                    </span>
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                          Cliente / Interessado *
                        </label>
                        <select
                          required
                          value={formClientId}
                          onChange={(e) => handleClientChange(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        >
                          {users.length === 0 && (
                            <option value="">Nenhum cliente cadastrado</option>
                          )}
                          {users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name} ({u.status})
                            </option>
                          ))}
                        </select>
                      </div>

                      {selectedFormClient && (
                        <div className="rounded-lg border border-[#161918]/20 dark:border-[#10B981]/30 bg-emerald-50/50 dark:bg-emerald-950/25 p-3 text-xs space-y-1">
                          <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                            Dados salvos de {selectedFormClient.name}
                          </p>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[#262B29] dark:text-[#D5DDD9]">
                            <span className="inline-flex items-center gap-1 font-mono-num">
                              <Phone className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9]" />
                              {selectedFormClient.whatsapp}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Mail className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9]" />
                              {selectedFormClient.email}
                            </span>
                          </div>
                          <p className="flex items-start gap-1 text-[#262B29] dark:text-[#D5DDD9]">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#161918] dark:text-[#F8FAF9]" />
                            <span>{selectedFormClient.address}</span>
                          </p>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                            Categoria *
                          </label>
                          <select
                            value={formType}
                            onChange={(e) => setFormType(e.target.value as AppointmentType)}
                            className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                          >
                            <option value="Vistoria Inicial">Vistoria Inicial</option>
                            <option value="Vistoria de Serviço">Vistoria de Serviço</option>
                            <option value="Serviço Normal">Serviço Normal</option>
                            <option value="Chamado de Emergência">Chamado de Emergência</option>
                          </select>
                          {createInitialBlock.blocked && (
                            <p className="mt-1.5 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                              {createInitialBlock.reason}
                            </p>
                          )}
                        </div>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                          Título / Descrição Curta *
                        </label>
                        <input
                          type="text"
                          required
                          value={formTitle}
                          onChange={(e) => setFormTitle(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">Data *</label>
                          <input
                            type="date"
                            required
                            value={formDate}
                            onChange={(e) => setFormDate(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">Horário *</label>
                          <input
                            type="time"
                            required
                            value={formTime}
                            onChange={(e) => setFormTime(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                            Duração (min) *
                          </label>
                          <input
                            type="number"
                            required
                            min={15}
                            max={1440}
                            step={15}
                            value={formDurationMinutes}
                            onChange={(e) => setFormDurationMinutes(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                          />
                        </div>
                      </div>
                      <p className="text-[11px] font-mono-num text-[#4B5450] dark:text-[#BCC7C2]">
                        Janela prevista:{' '}
                        <strong className="text-[#161918] dark:text-[#F8FAF9]">
                          {formatTimeRangeWithDuration(
                            formTime,
                            Number(formDurationMinutes) || DEFAULT_SERVICE_DURATION_MINUTES,
                          )}
                        </strong>{' '}
                        · Após agendar, data, horário e equipe ficam fixos e só alteram com assinatura digital.
                      </p>

                      <div>
                        <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">Endereço *</label>
                        <input
                          type="text"
                          required
                          value={formAddress}
                          onChange={(e) => setFormAddress(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                          Protocolo Vinculado (opcional)
                        </label>
                        <input
                          type="text"
                          value={formProtocol}
                          onChange={(e) => setFormProtocol(e.target.value)}
                          placeholder="#VST-2026-001 (gerado automaticamente em Vistorias)"
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        />
                      </div>

                      {/* Seleção de 1 ou mais funcionários para ir ao local */}
                      <div>
                        <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                          Funcionários Designados (selecione 1 ou mais)
                        </label>
                        {employees.length === 0 ? (
                          <p className="mt-1 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Nenhum funcionário cadastrado ainda.
                          </p>
                        ) : (
                          <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-2.5">
                            {employees.map((emp) => {
                              const checked = formEmployeeIds.includes(emp.id);
                              return (
                                <label
                                  key={emp.id}
                                  className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition ${
                                    checked
                                      ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] font-semibold text-[#161918] dark:text-[#F8FAF9]'
                                      : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleFormEmployee(emp.id)}
                                    className="mt-0.5 h-3.5 w-3.5 accent-[#161918] dark:accent-[#10B981]"
                                  />
                                  <span className="min-w-0">
                                    <span className="block truncate">{emp.name}</span>
                                    <span className="block truncate text-[10px] font-mono-num font-normal text-[#161918] dark:text-[#F8FAF9]">
                                      {emp.whatsapp}
                                    </span>
                                    <span className="block truncate text-[10px] font-normal text-[#5C6561] dark:text-[#9CA6A1]">
                                      {emp.specialty || 'Equipe Técnica'}
                                    </span>
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {isInspectionType(formType) && formEmployeeIds.length > 1 && (
                        <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-1.5">
                          <label className="block text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                            Funcionário Responsável pela Assinatura da Vistoria *
                          </label>
                          <select
                            value={
                              formEmployeeIds.includes(formSignatureEmployeeId)
                                ? formSignatureEmployeeId
                                : formEmployeeIds[0] || ''
                            }
                            onChange={(e) => setFormSignatureEmployeeId(e.target.value)}
                            className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm font-medium text-[#222725] dark:text-[#EEF2F0] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                          >
                            {formEmployeeIds.map((empId) => {
                              const emp = employees.find((item) => item.id === empId);
                              if (!emp) return null;
                              return (
                                <option key={emp.id} value={emp.id}>
                                  {emp.name}
                                  {emp.specialty ? ` — ${emp.specialty}` : ''}
                                </option>
                              );
                            })}
                          </select>
                          <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Somente o funcionário escolhido acima terá a assinatura técnica liberada após a vistoria.
                          </p>
                        </div>
                      )}
                    </>
                  )}
                </>
              ) : !liveEditingApt ? (
                <>
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/25 px-3 py-2 text-xs text-[#161918] dark:text-[#F8FAF9] space-y-1">
                    {isEmployee ? (
                      <>
                        <p>
                          <strong>Lembrete Pessoal do Colaborador:</strong> funcionários não podem agendar atendimentos, serviços ou vistorias — somente lembretes pessoais na própria agenda.
                        </p>
                      </>
                    ) : (
                      <p>
                        <strong>Agenda Pessoal do Cliente:</strong> limitada às funções da sua conta (Acompanhamento de Serviço, Recebimento no Imóvel, Meu Plano, Meus Boletos e Avaliações).
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                      {isEmployee ? 'Tipo *' : 'Função / Tipo Permitido *'}
                    </label>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {availableNonAdminCategoryOptions.map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setFormType(opt.category)}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                            formType.toLowerCase() === opt.category.toLowerCase()
                              ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                              : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {availableNonAdminCategoryOptions.find(
                      (o) => o.category.toLowerCase() === formType.toLowerCase(),
                    )?.description && (
                      <p className="mt-1.5 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                        {
                          availableNonAdminCategoryOptions.find(
                            (o) => o.category.toLowerCase() === formType.toLowerCase(),
                          )?.description
                        }
                      </p>
                    )}
                  </div>

                  {!isEmployee &&
                    availableNonAdminCategoryOptions.find(
                      (o) => o.category.toLowerCase() === formType.toLowerCase(),
                    )?.supportsCatalogPick &&
                    catalog.length > 0 && (
                      <div>
                        <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                          Serviço do Catálogo (opcional — preenche o título)
                        </label>
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value) {
                              setFormTitle(e.target.value);
                            }
                          }}
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        >
                          <option value="">— Selecionar um serviço existente do Catálogo —</option>
                          {catalog.map((item) => (
                              <option key={item.id} value={item.name}>
                                {item.category} · {item.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}

                  <div>
                    <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                      {isEmployee ? 'Título do Lembrete Pessoal *' : 'Título / Descrição *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder={
                        isEmployee
                          ? 'Ex.: Lembrar de separar EPI, Revisar ferramentas, Compromisso pessoal...'
                          : 'Ex.: Receber técnico no imóvel, Lembrete de manutenção na cozinha...'
                      }
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">Data *</label>
                      <input
                        type="date"
                        required
                        value={formDate}
                        onChange={(e) => setFormDate(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">Horário *</label>
                      <input
                        type="time"
                        required
                        value={formTime}
                        onChange={(e) => setFormTime(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                        Duração (min) *
                      </label>
                      <input
                        type="number"
                        required
                        min={15}
                        max={1440}
                        step={15}
                        value={formDurationMinutes}
                        onChange={(e) => setFormDurationMinutes(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">Status</label>
                      <select
                        value={formStatus}
                        onChange={(e) => setFormStatus(e.target.value as AppointmentStatus)}
                        className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                      >
                        <option value="Agendado">Agendado</option>
                        <option value="Concluído">Concluído</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                      {isClient
                        ? 'Endereço / Local no Imóvel (opcional)'
                        : 'Local (opcional)'}
                    </label>
                    <input
                      type="text"
                      value={formAddress}
                      onChange={(e) => setFormAddress(e.target.value)}
                      placeholder={
                        isClient
                          ? 'Ex.: Meu imóvel, apartamento, portaria...'
                          : 'Opcional — local do lembrete pessoal'
                      }
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                  </div>
                </>
              ) : (
                editingApt && (
                  <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 text-xs space-y-1">
                    <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">{editingApt.title}</p>
                    <p className="text-[#4B5450] dark:text-[#BCC7C2]">
                      {editingApt.clientName} · {formatDateBR(editingApt.date)} às {editingApt.time}
                    </p>
                    {editingApt.address && (
                      <p className="text-[#5C6561] dark:text-[#9CA6A1]">{editingApt.address}</p>
                    )}
                    {editingApt.assignedEmployeeNames &&
                      editingApt.assignedEmployeeNames.length > 0 && (
                        <p className="font-medium text-[#161918] dark:text-[#F8FAF9]">
                          Técnico(s):{' '}
                          {formatTeamWithPhones(
                            editingApt.assignedEmployeeNames,
                            editingApt.assignedEmployeePhones,
                          )}
                        </p>
                      )}
                    <div className="pt-2">
                      <label className="block text-xs font-medium text-[#262B29] dark:text-[#D5DDD9]">
                        Status do Atendimento
                      </label>
                      <select
                        value={formStatus}
                        onChange={(e) => setFormStatus(e.target.value as AppointmentStatus)}
                        className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                      >
                        <option value="Agendado">Agendado</option>
                        <option value="Em Andamento">Em Andamento</option>
                        <option value="Concluído">Concluído</option>
                      </select>
                    </div>
                  </div>
                )
              )}

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Observações
                </label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              {!liveEditingApt && (
                <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/90 dark:bg-[#262B29]/90 p-3.5 space-y-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formMarkGoogleCalendar}
                      onChange={(e) => setFormMarkGoogleCalendar(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#161918] dark:accent-[#10B981]"
                    />
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                        <CalendarPlus className="h-4 w-4 text-[#4285F4]" />
                        Marcar também no Google Agenda ao salvar
                      </span>
                      <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                        Cria automaticamente o evento no seu Google Calendar junto com este agendamento.
                      </p>
                    </div>
                  </label>
                  {formMarkGoogleCalendar && (
                    <div className="pl-6">
                      {gcalToken ? (
                        <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-3 py-1.5 text-xs text-emerald-900 dark:text-emerald-200">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                          <span>
                            Conta conectada: <strong>{gcalUserEmail || 'Google Agenda'}</strong>
                          </span>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <GoogleSignInButton
                            onClick={() => void handleConnectGoogle()}
                            disabled={gcalLoggingIn}
                            label={gcalLoggingIn ? 'Conectando...' : 'Conectar com Google'}
                          />
                          <span className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                            Ou clique em &quot;Salvar Agendamento&quot; para conectar e salvar na hora.
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                <div>
                  {liveEditingApt && (
                    <button
                      type="button"
                      onClick={() => openGoogleCalendarModal(liveEditingApt)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                    >
                      <CalendarPlus className="h-4 w-4 text-[#4285F4]" />
                      {liveEditingApt.googleCalendarSyncByUserId?.[currentUserId]
                        ? 'Atualizar Google Agenda'
                        : 'Marcar no Google Agenda'}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowForm(false);
                      onClearPreselectedClient?.();
                    }}
                    className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving || createInitialBlock.blocked}
                    className="rounded-lg bg-[#10B981] px-5 py-2 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {saving ? 'Salvando...' : 'Salvar Agendamento'}
                  </button>
                </div>
              </div>
            </form>
            )}
          </div>
        </div>
        );
      })()}
      {/* Modal Baixa de Atendimento com Materiais, Nota/Comprovante e 2 Assinaturas Digitais (SEM form externo) */}
      {isStaff && completingApt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-2xl rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Dar Baixa no Atendimento — Nota &amp; Duas Assinaturas
                </h3>
                <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  {completingApt.title} · Cliente: <strong>{completingApt.clientName}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompletingApt(null)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {completingError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                {completingError}
              </div>
            )}

            {/* 1. Seleção de Materiais */}
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                <Package className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                <span>1. Materiais Utilizados no Serviço (Opcional — gera cobrança / abate cofres)</span>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#747E7A] dark:text-[#747E7A]" />
                <input
                  type="text"
                  value={matSearchQuery}
                  onChange={(e) => {
                    const nextQ = e.target.value;
                    setMatSearchQuery(nextQ);
                    const q = nextQ.trim().toLowerCase();
                    const nextFiltered = q
                      ? materialCatalog.filter(
                          (m) =>
                            m.name.toLowerCase().includes(q) ||
                            m.category.toLowerCase().includes(q) ||
                            m.unit.toLowerCase().includes(q),
                        )
                      : materialCatalog;
                    if (
                      nextFiltered.length > 0 &&
                      !nextFiltered.some((m) => m.id === selectedMatId)
                    ) {
                      setSelectedMatId(nextFiltered[0].id);
                    }
                  }}
                  placeholder="Pesquisar material por nome ou categoria..."
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] pl-9 pr-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-7">
                  <label className="block text-[11px] font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                    Material Cadastrado ({filteredMaterialCatalog.length})
                  </label>
                  <select
                    value={selectedMatId}
                    onChange={(e) => setSelectedMatId(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-2 text-xs"
                  >
                    {filteredMaterialCatalog.length === 0 ? (
                      <option value="">Nenhum material encontrado</option>
                    ) : (
                      filteredMaterialCatalog.map((m) => (
                        <option key={m.id} value={m.id}>
                          [{m.category}] {m.name}{' '}
                          {!isEmployee ? `(${formatCurrencyBRL(m.unitPrice)}/${m.unit})` : `(${m.unit})`}
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                    Qtd.
                  </label>
                  <input
                    type="number"
                    min="0.1"
                    step="0.5"
                    value={selectedMatQty}
                    onChange={(e) => setSelectedMatQty(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-2 text-xs font-mono-num"
                  />
                </div>
                <div className="sm:col-span-3">
                  <button
                    type="button"
                    onClick={handleAddUsedMaterial}
                    className="w-full inline-flex items-center justify-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#10B981]" />
                    Adicionar
                  </button>
                </div>
              </div>

              {usedMaterials.length > 0 && (
                <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] divide-y divide-[#EEF2F0] dark:divide-[#262B29]">
                  {usedMaterials.map((entry) => {
                    const item = materialCatalog.find((m) => m.id === entry.materialId);
                    if (!item) return null;
                    const subtotal = Number((item.unitPrice * entry.quantity).toFixed(2));
                    return (
                      <div
                        key={entry.materialId}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <span>
                          <strong>{entry.quantity} {item.unit}</strong> × {item.name}
                          {!isEmployee && (
                            <>
                              {' '}
                              <span className="text-[#747E7A] dark:text-[#747E7A]">
                                ({formatCurrencyBRL(item.unitPrice)})
                              </span>
                            </>
                          )}
                        </span>
                        <div className="flex items-center gap-3">
                          {!isEmployee && (
                            <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                              {formatCurrencyBRL(subtotal)}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setUsedMaterials((prev) =>
                                prev.filter((x) => x.materialId !== entry.materialId),
                              )
                            }
                            className="text-red-600 hover:text-red-800 dark:text-red-300 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                  Observações da Execução
                </label>
                <textarea
                  rows={2}
                  value={completionNotes}
                  onChange={(e) => setCompletionNotes(e.target.value)}
                  placeholder="Descreva o serviço executado e observações técnicas..."
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs"
                />
              </div>
            </div>

            {/* 2. Prévia da Nota / Comprovante de Serviço */}
            {(() => {
              const totalMat = usedMaterials.reduce((acc, entry) => {
                const item = materialCatalog.find((m) => m.id === entry.materialId);
                return acc + (item ? item.unitPrice * entry.quantity : 0);
              }, 0);
              return (
                <div className="rounded-xl border border-[#161918]/25 dark:border-[#10B981]/35 bg-emerald-50/40 dark:bg-emerald-950/40 p-4 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                      <FileText className="h-4 w-4 text-[#161918] dark:text-[#F8FAF9]" />
                      2. Prévia da Nota / Comprovante de Serviço
                    </span>
                    {!isEmployee && (
                      <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                        Total Materiais: {formatCurrencyBRL(totalMat)}
                      </span>
                    )}
                  </div>
                  <p className="text-[#262B29] dark:text-[#D5DDD9]">
                    • Consumo do plano: <strong>1 crédito de atendimento</strong> ({completingApt.type}) · Data: {formatDateBR(completingApt.date)} às {completingApt.time}
                  </p>
                  <p className="text-[#4B5450] dark:text-[#BCC7C2]">
                    • Após as 2 assinaturas (Funcionário e Cliente), a Nota Fiscal vai para o Administrador definir a regra conforme o plano: <strong>Standard</strong> (parcelado até 50% dos meses restantes) ou <strong>Plus Cashback</strong> (4 opções entre boleto ou desconto no cashback).
                  </p>
                </div>
              );
            })()}

            {/* 3. Duas Assinaturas Digitais Obrigatórias */}
            <div className="space-y-3">
              <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                3. Assinaturas Digitais Obrigatórias (Funcionário e Cliente)
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  className={`rounded-lg border p-3 text-xs ${
                    empSignature
                      ? 'border-emerald-300 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35'
                      : activeSigStep === 'employee'
                        ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] ring-1 ring-[#161918] dark:ring-[#10B981]'
                        : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                      Assinatura do Funcionário
                    </span>
                    {empSignature ? (
                      <span className="text-emerald-800 dark:text-emerald-300 font-bold">Assinado ✓</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveSigStep('employee')}
                        className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] underline cursor-pointer"
                      >
                        Assinar agora
                      </button>
                    )}
                  </div>
                  {empSignature && (
                    <div className="mt-2 flex items-center justify-between gap-2">
                      {empSignature.mode === 'draw' ? (
                        <img
                          src={empSignature.data}
                          alt="Assinatura Funcionário"
                          className="h-10 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-1"
                        />
                      ) : (
                        <span className="font-serif italic text-sm text-[#161918] dark:text-[#F8FAF9]">
                          {empSignature.data}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEmpSignature(null);
                          setActiveSigStep('employee');
                        }}
                        className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] underline cursor-pointer"
                      >
                        Refazer
                      </button>
                    </div>
                  )}
                </div>

                <div
                  className={`rounded-lg border p-3 text-xs ${
                    cliSignature
                      ? 'border-emerald-300 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35'
                      : activeSigStep === 'client'
                        ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] ring-1 ring-[#161918] dark:ring-[#10B981]'
                        : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                      Assinatura do Cliente
                    </span>
                    {cliSignature ? (
                      <span className="text-emerald-800 dark:text-emerald-300 font-bold">Assinado ✓</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveSigStep('client')}
                        className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] underline cursor-pointer"
                      >
                        Assinar agora
                      </button>
                    )}
                  </div>
                  {cliSignature && (
                    <div className="mt-2 flex items-center justify-between gap-2">
                      {cliSignature.mode === 'draw' ? (
                        <img
                          src={cliSignature.data}
                          alt="Assinatura Cliente"
                          className="h-10 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-1"
                        />
                      ) : (
                        <span className="font-serif italic text-sm text-[#161918] dark:text-[#F8FAF9]">
                          {cliSignature.data}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setCliSignature(null);
                          setActiveSigStep('client');
                        }}
                        className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] underline cursor-pointer"
                      >
                        Refazer
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {activeSigStep === 'employee' && !empSignature && (
                <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4">
                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] mb-2">
                    Coletar Assinatura do Funcionário:
                  </p>
                  <DigitalSignaturePad
                    defaultSignerName={
                      completingApt.assignedEmployeeNames?.[0] || 'Técnico Fabik Premium'
                    }
                    declarationText="Confirmo que executei presencialmente o serviço descrito e utilizei exatamente os materiais listados nesta Nota de Serviço."
                    submitLabel="Salvar Assinatura do Funcionário"
                    submitVariant="primary"
                    onConfirm={(sig) => {
                      setEmpSignature(sig);
                      setActiveSigStep(cliSignature ? null : 'client');
                    }}
                  />
                </div>
              )}

              {activeSigStep === 'client' && !cliSignature && (
                <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4">
                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] mb-2">
                    Coletar Assinatura do Cliente ({completingApt.clientName}):
                  </p>
                  <DigitalSignaturePad
                    defaultSignerName={completingApt.clientName}
                    declarationText="Declaro que conferi a execução do serviço e os materiais aplicados listados nesta Nota/Comprovante de Serviço."
                    submitLabel="Salvar Assinatura do Cliente"
                    submitVariant="primary"
                    onConfirm={(sig) => {
                      setCliSignature(sig);
                      setActiveSigStep(empSignature ? null : 'employee');
                    }}
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#EEF2F0] dark:border-[#262B29]">
              <button
                type="button"
                onClick={() => setCompletingApt(null)}
                className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={completingSaving || !empSignature || !cliSignature}
                onClick={handleFinalizeAppointmentCompletion}
                className="inline-flex items-center gap-2 rounded-lg bg-[#10B981] px-5 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                {completingSaving
                  ? 'Finalizando...'
                  : 'Concluir Baixa e Gerar Comprovante'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Visualizar Comprovante / Nota de Serviço Salva */}
      {viewingReceiptApt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Nota / Comprovante de Serviço {viewingReceiptApt.receiptNumber}
                </h3>
                <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1] flex flex-wrap items-center gap-1.5">
                  <span>{viewingReceiptApt.title} · {viewingReceiptApt.clientName}</span>
                  {viewingReceiptApt.clientOutOfPlan && (
                    <span className="rounded border border-amber-300 dark:border-amber-700/60 bg-amber-100 dark:bg-amber-950/55 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200">
                      Cliente fora do Plano atualmente
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingReceiptApt(null)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="text-xs space-y-2">
              <p>
                <strong>Data/Hora Agendada:</strong> {formatDateBR(viewingReceiptApt.date)} às{' '}
                {formatTimeRangeWithDuration(
                  viewingReceiptApt.time,
                  viewingReceiptApt.durationMinutes,
                )}
              </p>
              {renderAppointmentTimeLog(
                viewingReceiptApt,
                viewingReceiptApt.inspectionId
                  ? inspections.find((i) => i.id === viewingReceiptApt.inspectionId)
                  : inspections.find((i) => i.appointmentId === viewingReceiptApt.id),
              )}
              <p>
                <strong>Observações:</strong> {viewingReceiptApt.notes || 'Sem observações.'}
              </p>
              <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-1">
                <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">Materiais Aplicados</p>
                {viewingReceiptApt.materialsUsed && viewingReceiptApt.materialsUsed.length > 0 ? (
                  viewingReceiptApt.materialsUsed.map((m) => (
                    <div key={m.materialId} className="flex justify-between font-mono-num">
                      <span>
                        {m.quantity} {m.unit} × {m.name}
                      </span>
                      {!isEmployee && <span>{formatCurrencyBRL(m.subtotal)}</span>}
                    </div>
                  ))
                ) : (
                  <p className="text-[#5C6561] dark:text-[#9CA6A1]">Nenhum material adicional lançado.</p>
                )}
                {!isEmployee && (
                  <div className="pt-1 border-t border-[#E2E7E4] dark:border-[#262B29] flex justify-between font-bold text-[#161918] dark:text-[#F8FAF9]">
                    <span>Total Materiais:</span>
                    <span className="font-mono-num">
                      {formatCurrencyBRL(viewingReceiptApt.materialsTotal ?? 0)}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] p-3">
                  <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] mb-1">
                    Assinatura do Funcionário
                  </p>
                  {viewingReceiptApt.employeeSignature?.mode === 'draw' ? (
                    <img
                      src={viewingReceiptApt.employeeSignature.data}
                      alt="Assinatura Funcionário"
                      className="h-12 object-contain"
                    />
                  ) : (
                    <p className="font-serif italic text-base text-[#161918] dark:text-[#F8FAF9]">
                      {viewingReceiptApt.employeeSignature?.data || '—'}
                    </p>
                  )}
                  <p className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1] mt-1">
                    {viewingReceiptApt.employeeSignature?.signerName}
                  </p>
                </div>

                <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] p-3">
                  <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] mb-1">
                    Assinatura do Cliente
                  </p>
                  {viewingReceiptApt.clientSignature?.mode === 'draw' ? (
                    <img
                      src={viewingReceiptApt.clientSignature.data}
                      alt="Assinatura Cliente"
                      className="h-12 object-contain"
                    />
                  ) : (
                    <p className="font-serif italic text-base text-[#161918] dark:text-[#F8FAF9]">
                      {viewingReceiptApt.clientSignature?.data || '—'}
                    </p>
                  )}
                  <p className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1] mt-1">
                    {viewingReceiptApt.clientSignature?.signerName}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Modal Funcionário Etapa 1: Cheguei no Local (Foto ao Vivo + Assinatura do Funcionário) */}
      {isEmployee && checkinArrivalApt && (() => {
        const checkinWindow = getEmployeeArrivalWindowInfo(
          checkinArrivalApt.date,
          checkinArrivalApt.time,
          nowMs,
        );
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
                  <Camera className="h-5 w-5 text-[#047857] dark:text-[#10B981]" />
                  Cheguei no Local (Etapa 1)
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setCheckinArrivalApt(null);
                    setCheckinPhoto(null);
                  }}
                  className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                Atendimento: <strong>{checkinArrivalApt.title}</strong> ({checkinArrivalApt.type}) — Cliente:{' '}
                <strong>{checkinArrivalApt.clientName}</strong>.
              </p>
              <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-xs text-amber-950 dark:text-amber-100">
                <strong>Janela permitida:</strong> de{' '}
                <strong className="font-mono-num">{checkinWindow.windowStartFormatted || '—'}</strong> ({EMPLOYEE_ARRIVAL_BEFORE_MINUTES} min antes) até{' '}
                <strong className="font-mono-num">{checkinWindow.windowEndFormatted || '—'}</strong> ({EMPLOYEE_ARRIVAL_AFTER_MINUTES} min depois do horário agendado).{' '}
                {checkinWindow.canConfirm
                  ? `Faltam ${checkinWindow.minutesRemaining} min — após esse horário o agendamento é cancelado automaticamente.`
                  : checkinWindow.phase === 'before_window'
                    ? `Libera em ${checkinWindow.minutesUntilOpen} min.`
                    : 'Prazo encerrado — agendamento cancelado automaticamente.'}
              </div>

              {checkinWindow.canConfirm ? (
                <div className="space-y-4">
                  <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                          1. Foto tirada na hora no local (Obrigatória)
                        </p>
                        <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                          Tire uma foto ao vivo pela câmera comprovando sua chegada no endereço.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCheckinCamera(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                      >
                        <Camera className="h-3.5 w-3.5 text-[#10B981]" />
                        {checkinPhoto ? 'Refazer Foto' : 'Tirar Foto Agora'}
                      </button>
                    </div>
                    {checkinPhoto && (
                      <div className="flex items-center gap-3 rounded border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-2">
                        <RequestMediaThumb
                          media={checkinPhoto}
                          onClick={() => setMaterialLightboxMedia(checkinPhoto)}
                        />
                        <div className="text-xs text-emerald-900 dark:text-emerald-200">
                          <p className="font-bold">Foto registrada na hora ✓</p>
                          <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                            {checkinPhoto.uploadedAt ? formatDateTimeBR(checkinPhoto.uploadedAt) : ''}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {checkinPhoto ? (
                    <DigitalSignaturePad
                      defaultSignerName={currentEmployeeName}
                      declarationText="Confirmo que cheguei ao endereço do imóvel na data e horário agendados (assinatura exclusiva do funcionário)."
                      submitLabel="Assinar Cheguei no Local"
                      submitting={arrivalSubmitting}
                      onCancel={() => {
                        setCheckinArrivalApt(null);
                        setCheckinPhoto(null);
                      }}
                      onConfirm={handleEmployeeCheckinArrival}
                    />
                  ) : (
                    <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
                      Tire a foto ao vivo acima para liberar sua assinatura digital de "Cheguei no Local".
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 p-3 space-y-2 text-xs text-rose-900 dark:text-rose-200">
                  <p className="font-bold flex items-center gap-1.5">
                    <Lock className="h-4 w-4 shrink-0" />
                    {checkinWindow.phase === 'before_window'
                      ? `Registro bloqueado até ${checkinWindow.windowStartFormatted}`
                      : `Prazo encerrado às ${checkinWindow.windowEndFormatted}`}
                  </p>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setCheckinArrivalApt(null);
                        setCheckinPhoto(null);
                      }}
                      className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                    >
                      Fechar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Modal Funcionário Etapa 2: Fui Recebido no Local (só após Cheguei no Local; assinatura do Funcionário + envio para Cliente) */}
      {isEmployee && startingArrivalApt && (() => {
        const arrivalNoShowInfo = getClientNoShowWindowInfo(
          startingArrivalApt.date,
          startingArrivalApt.time,
          nowMs,
        );
        const arrivalWindow = getEmployeeArrivalWindowInfo(
          startingArrivalApt.date,
          startingArrivalApt.time,
          nowMs,
        );
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Fui Recebido no Local (Etapa 2)
                </h3>
                <button
                  type="button"
                  onClick={() => setStartingArrivalApt(null)}
                  className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                Atendimento: <strong>{startingArrivalApt.title}</strong> ({startingArrivalApt.type}) — Cliente:{' '}
                <strong>{startingArrivalApt.clientName}</strong>.
              </p>
              <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-xs text-amber-950 dark:text-amber-100">
                <strong>Janela permitida para "Fui Recebido no Local":</strong> de{' '}
                <strong className="font-mono-num">{arrivalWindow.windowStartFormatted || '—'}</strong> ({EMPLOYEE_ARRIVAL_BEFORE_MINUTES} min antes) até{' '}
                <strong className="font-mono-num">{arrivalWindow.windowEndFormatted || '—'}</strong> ({EMPLOYEE_ARRIVAL_AFTER_MINUTES} min depois do horário agendado).{' '}
                {arrivalWindow.canConfirm
                  ? `Faltam ${arrivalWindow.minutesRemaining} min.`
                  : arrivalWindow.phase === 'before_window'
                    ? `Libera em ${arrivalWindow.minutesUntilOpen} min.`
                    : 'Prazo encerrado.'}
              </div>
              <p className="text-xs text-sky-900 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/35 border border-sky-200 dark:border-sky-800/60 rounded-lg p-2.5">
                Após sua assinatura, o cliente receberá o aviso no sistema dele para assinar que recebeu você no local (não precisa assinatura do Administrador). Enquanto "Fui Recebido no Local" não estiver assinado pelos dois, apenas o WhatsApp fica liberado.
              </p>
              {arrivalWindow.canConfirm ? (
                <DigitalSignaturePad
                  defaultSignerName={currentEmployeeName}
                  declarationText="Confirmo que fui recebido no imóvel por pessoa responsável para acompanhar e autorizar o início do atendimento."
                  submitLabel="Assinar Fui Recebido no Local"
                  submitting={arrivalSubmitting}
                  onCancel={() => setStartingArrivalApt(null)}
                  onConfirm={handleEmployeeConfirmArrival}
                />
              ) : (
                <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 p-3 space-y-2 text-xs text-rose-900 dark:text-rose-200">
                  <p className="font-bold flex items-center gap-1.5">
                    <Lock className="h-4 w-4 shrink-0" />
                    {arrivalWindow.phase === 'before_window'
                      ? `Assinatura bloqueada até ${arrivalWindow.windowStartFormatted}`
                      : arrivalWindow.phase === 'expired'
                        ? `Prazo encerrado às ${arrivalWindow.windowEndFormatted} — cancelamento automático`
                        : 'Horário inválido para confirmar chegada'}
                  </p>
                  <p>
                    {arrivalWindow.phase === 'before_window'
                      ? `Você só pode confirmar que chegou no local entre ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} minutos antes (${arrivalWindow.windowStartFormatted}) e ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} minutos depois (${arrivalWindow.windowEndFormatted}) do horário agendado.`
                      : 'Sem confirmação de chegada dentro da janela permitida, o atendimento é cancelado automaticamente.'}
                  </p>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setStartingArrivalApt(null)}
                      className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                    >
                      Fechar
                    </button>
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/40 p-3.5 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold text-red-900 dark:text-red-200">
                      Cliente não atendeu / Imóvel fechado?
                    </p>
                    <p className="text-[11px] text-red-800 dark:text-red-300">
                      {arrivalNoShowInfo.available
                        ? `Passaram ${EMPLOYEE_CLIENT_NOSHOW_MINUTES} min (${arrivalNoShowInfo.unlockTimeFormatted}): tire uma foto da porta fechada pela câmera e assine para cancelar.`
                        : `Para evitar cancelamento sem presença no local, este botão só libera ${EMPLOYEE_CLIENT_NOSHOW_MINUTES} min após o horário agendado${arrivalNoShowInfo.unlockTimeFormatted ? ` (às ${arrivalNoShowInfo.unlockTimeFormatted} · faltam ${arrivalNoShowInfo.minutesRemaining} min)` : ''}.`}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!arrivalNoShowInfo.available}
                    onClick={() => {
                      const targetApt = startingArrivalApt;
                      setStartingArrivalApt(null);
                      setError(null);
                      setCancelReasonType('client_absent');
                      setCancelReasonText('');
                      setCancelDoorPhoto(null);
                      setCancellingApt(targetApt);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold shrink-0 ${
                      arrivalNoShowInfo.available
                        ? 'bg-red-600 text-white hover:bg-red-700 cursor-pointer'
                        : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#5C6561] dark:text-[#9CA6A1] cursor-not-allowed'
                    }`}
                  >
                    {arrivalNoShowInfo.available ? (
                      <Camera className="h-3.5 w-3.5" />
                    ) : (
                      <Lock className="h-3.5 w-3.5" />
                    )}
                    {arrivalNoShowInfo.available
                      ? 'Cancelar (Porta Fechada)'
                      : `Cancelar (+${EMPLOYEE_CLIENT_NOSHOW_MINUTES} min · ${arrivalNoShowInfo.unlockTimeFormatted || 'aguarde'})`}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal Cliente Assinar Recebimento do Técnico no Local */}
      {isClient && clientConfirmingArrivalApt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                Confirmar Recebimento do Técnico no Local
              </h3>
              <button
                type="button"
                onClick={() => setClientConfirmingArrivalApt(null)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
              Atendimento: <strong>{clientConfirmingArrivalApt.title}</strong> · Técnico:{' '}
              <strong>
                {clientConfirmingArrivalApt.startedByEmployeeName ||
                  clientConfirmingArrivalApt.assignedEmployeeNames?.[0] ||
                  'Equipe Técnica'}
              </strong>
              .
            </p>
            <DigitalSignaturePad
              defaultSignerName={clientConfirmingArrivalApt.clientName}
              declarationText="Confirmo que recebi o funcionário da equipe Fabik Premium no local para a realização do serviço solicitado."
              submitLabel="Assinar e Liberar Atendimento"
              submitting={arrivalSubmitting}
              onCancel={() => setClientConfirmingArrivalApt(null)}
              onConfirm={handleClientConfirmArrival}
            />
          </div>
        </div>
      )}

      {/* Modal Cliente Assina Cancelamento após 20 min sem assinatura do Técnico */}
      {isClient && clientNoShowCancelApt && (() => {
        const noShowInfo = getEmployeeNoShowWindowInfo(
          clientNoShowCancelApt.date,
          clientNoShowCancelApt.time,
          nowMs,
        );
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Cancelar sem Perder Crédito — Técnico Não Compareceu (+20 min)
                  </h3>
                  <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">{clientNoShowCancelApt.title}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setClientNoShowCancelApt(null)}
                  className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 p-3 text-xs text-emerald-950 dark:text-emerald-100 space-y-1">
                <p>
                  Horário combinado:{' '}
                  <strong className="font-mono-num">
                    {formatDateBR(clientNoShowCancelApt.date)} às {clientNoShowCancelApt.time}
                  </strong>{' '}
                  (tolerância encerrada às{' '}
                  <strong className="font-mono-num">{noShowInfo.unlockTimeFormatted}</strong>).
                </p>
                <p>
                  Como o funcionário não registrou nem assinou a chegada após {EMPLOYEE_NOSHOW_MINUTES} minutos, ao assinar abaixo o agendamento será cancelado,{' '}
                  <strong>seu crédito retornará imediatamente</strong> e você poderá{' '}
                  <strong>renovar o agendamento</strong>.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                  Observação opcional
                </label>
                <input
                  type="text"
                  value={noShowCancelNotes}
                  onChange={(e) => setNoShowCancelNotes(e.target.value)}
                  placeholder="Ex.: Aguardei no local até 13:20 e o funcionário não compareceu."
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}

              <DigitalSignaturePad
                defaultSignerName={clientNoShowCancelApt.clientName}
                declarationText={`Declaro que aguardei mais de ${EMPLOYEE_NOSHOW_MINUTES} minutos após o horário combinado (${formatDateBR(clientNoShowCancelApt.date)} às ${clientNoShowCancelApt.time}) e o funcionário não compareceu nem assinou chegada no local. Solicito o cancelamento com retorno do crédito.`}
                submitLabel="Assinar Cancelamento e Devolver Crédito"
                submitVariant="danger"
                submitting={clientActionSubmitting}
                onCancel={() => setClientNoShowCancelApt(null)}
                onConfirm={(sig) => handleClientCancelNoShow(sig)}
              />
            </div>
          </div>
        );
      })()}

      {/* Modal Cliente Renovar Agendamento Cancelado */}
      {isClient && renewingApt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
                  <RefreshCw className="h-5 w-5 text-[#047857] dark:text-[#10B981]" />
                  Renovar Agendamento
                </h3>
                <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">{renewingApt.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setRenewingApt(null)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 p-3 text-xs text-emerald-950 dark:text-emerald-100 space-y-1">
              <p>
                Ao confirmar a renovação, uma nova solicitação será enviada imediatamente ao Administrador para definir a nova data e horário do atendimento.
              </p>
            </div>

            <form onSubmit={handleRenewCancelledApt} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                  Observações / Sugestão de novo dia e horário
                </label>
                <textarea
                  rows={3}
                  value={renewAptNotes}
                  onChange={(e) => setRenewAptNotes(e.target.value)}
                  placeholder="Informe sua disponibilidade para o novo agendamento..."
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  disabled={clientActionSubmitting}
                  onClick={() => setRenewingApt(null)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={clientActionSubmitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className="h-4 w-4" />
                  {clientActionSubmitting ? 'Enviando...' : 'Confirmar Renovação do Agendamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal Confirmar Materiais para o Cliente (Almoxarifado -> Agenda de Campo) */}
      {confirmMaterialsApt && (() => {
        const aptNotes = getClientNotesForAppointment(confirmMaterialsApt);
        const arrivalOk = isArrivalConfirmed(confirmMaterialsApt);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-2xl rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
                    <Package className="h-5 w-5 text-[#047857] dark:text-[#10B981]" />
                    Confirmar Materiais para o Cliente
                  </h3>
                  <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                    {confirmMaterialsApt.title} ({confirmMaterialsApt.type}) · Cliente:{' '}
                    <strong>{confirmMaterialsApt.clientName}</strong> ·{' '}
                    {formatDateBR(confirmMaterialsApt.date)} às {confirmMaterialsApt.time}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmMaterialsApt(null)}
                  className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {!arrivalOk && (
                <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 p-3 text-xs text-amber-950 dark:text-amber-100 flex items-start gap-2">
                  <Lock className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    Para confirmar ou assinar o recebimento dos materiais, primeiro é obrigatório confirmar a chegada no local com assinatura do <strong>Funcionário e do Cliente</strong>.
                  </span>
                </div>
              )}

              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}

              {aptNotes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] p-6 text-center text-xs text-[#4B5450] dark:text-[#BCC7C2] space-y-1">
                  <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Nenhuma nota de material do cliente gerada no Almoxarifado para este atendimento.
                  </p>
                  <p>
                    Gere uma nota na aba <strong>Almoxarifado → Gerar Notas de Cliente ao Almoxarifado</strong> para que os materiais separados apareçam aqui e no aplicativo do cliente.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {aptNotes.map((note) => {
                    const empConfirmed = Boolean(note.employeeDeliverySignature);
                    const cliConfirmed = Boolean(note.clientConfirmationSignature);
                    return (
                      <div
                        key={note.id}
                        className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E7E4] dark:border-[#262B29] pb-2">
                          <div>
                            <p className="font-mono-num text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                              {note.noteNumber}
                              {note.serviceName ? ` · ${note.serviceName}` : ''}
                            </p>
                            <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                              Gerada por {note.createdByName || note.employeeName} em{' '}
                              {formatDateTimeBR(note.createdAt)}
                            </p>
                          </div>
                          {!isEmployee && (
                            <span className="font-mono-num text-sm font-extrabold text-[#161918] dark:text-[#F8FAF9]">
                              {formatCurrencyBRL(note.totalAmount)}
                            </span>
                          )}
                        </div>

                        {note.media && note.media.length > 0 && (
                          <div className="space-y-1">
                            <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                              Fotos do Atendimento ({note.media.length}):
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {note.media.map((med, idx) => (
                                <RequestMediaThumb
                                  key={med.id || `${note.id}-m-${idx}`}
                                  media={med}
                                  sizeClass="h-14 w-14"
                                  borderClass="border-[#D4DDD8] dark:border-[#353D3A]"
                                  onClick={() => setMaterialLightboxMedia(med)}
                                />
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] divide-y divide-[#EEF2F0] dark:divide-[#262B29]">
                          {note.items.map((item) => (
                            <div
                              key={item.materialId}
                              className="px-3 py-2 flex items-center justify-between text-xs"
                            >
                              <span>
                                <strong>
                                  {item.quantity} {item.unit}
                                </strong>{' '}
                                × {item.name}
                              </span>
                              {!isEmployee && (
                                <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  {formatCurrencyBRL(item.subtotal)}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>

                        {note.notes && (
                          <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                            <strong>Obs.:</strong> {note.notes}
                          </p>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {renderSavedArrivalBox(
                            'Separação no Almoxarifado (Funcionário)',
                            note.employeeSignature,
                          )}
                          {renderSavedArrivalBox(
                            'Assinatura Almoxarifado / Admin',
                            note.adminSignature,
                          )}
                          {renderSavedArrivalBox(
                            'Confirmado p/ Cliente no Local (Técnico)',
                            note.employeeDeliverySignature,
                          )}
                          {renderSavedArrivalBox(
                            'Recebimento dos Materiais (Cliente)',
                            note.clientConfirmationSignature,
                          )}
                        </div>

                        {isStaff && !empConfirmed && arrivalOk && (
                          confirmingDeliveryNoteId === note.id ? (
                            <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2">
                              <DigitalSignaturePad
                                defaultSignerName={currentEmployeeName}
                                declarationText={`Confirmo que conferi e estou entregando ao cliente ${confirmMaterialsApt.clientName} os materiais separados da nota ${note.noteNumber} no local do atendimento.`}
                                submitLabel="Assinar e Confirmar Materiais p/ Cliente"
                                submitting={materialConfirmSubmitting}
                                onCancel={() => setConfirmingDeliveryNoteId(null)}
                                onConfirm={(sig) =>
                                  void handleEmployeeConfirmClientMaterials(note.id, sig)
                                }
                              />
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmingDeliveryNoteId(note.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                            >
                              <PenTool className="h-3.5 w-3.5 text-[#10B981]" />
                              Assinar Confirmação dos Materiais para o Cliente
                            </button>
                          )
                        )}

                        {isClient && !cliConfirmed && arrivalOk && (
                          empConfirmed ? (
                            confirmingClientReceiptNoteId === note.id ? (
                              <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2">
                                <DigitalSignaturePad
                                  defaultSignerName={confirmMaterialsApt.clientName}
                                  declarationText={`Confirmo que conferi e recebi no local os materiais descritos na nota ${note.noteNumber} para realização do serviço agendado.`}
                                  submitLabel="Assinar Recebimento dos Materiais"
                                  submitting={materialConfirmSubmitting}
                                  onCancel={() => setConfirmingClientReceiptNoteId(null)}
                                  onConfirm={(sig) =>
                                    void handleClientConfirmMaterialReceipt(note.id, sig)
                                  }
                                />
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmingClientReceiptNoteId(note.id)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer"
                              >
                                <PenTool className="h-3.5 w-3.5" />
                                Assinar Recebimento dos Materiais
                              </button>
                            )
                          ) : (
                            <p className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-[11px] font-medium text-amber-900 dark:text-amber-200">
                              Aguardando o técnico confirmar estes materiais em campo para liberar sua assinatura de recebimento.
                            </p>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Modal Cancelar Atendimento em Campo (Funcionário: justificativa obrigatória + foto na hora pela câmera sem álbum / Admin) */}
      {isStaff && cancellingApt && (() => {
        const empWindow = getClientNoShowWindowInfo(
          cancellingApt.date,
          cancellingApt.time,
          nowMs,
        );
        const empArrWindow = getEmployeeArrivalWindowInfo(
          cancellingApt.date,
          cancellingApt.time,
          nowMs,
        );
        const isEmpDeclined = cancelReasonType === 'client_declined';
        const empAlreadyAtDoor =
          cancellingApt.status === 'Em Andamento' ||
          Boolean(cancellingApt.arrivalCheckinEmployeeSignature) ||
          Boolean(cancellingApt.arrivalEmployeeSignature) ||
          Boolean(cancellingApt.arrivalClientSignature);
        const empLocked =
          isEmployee &&
          !isAdmin &&
          (isEmpDeclined
            ? !empAlreadyAtDoor && empArrWindow.phase === 'before_window'
            : cancellingApt.status === 'Agendado' &&
              !cancellingApt.arrivalClientSignature &&
              !empWindow.available);
        const empJustificationMissing =
          isEmployee && cancelReasonText.trim().length < 5;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-red-800 dark:text-red-300 flex items-center gap-2">
                    <Ban className="h-5 w-5" />
                    {isEmployee
                      ? 'Cancelar Atendimento — Justificativa e Foto na Hora'
                      : 'Cancelar Atendimento'}
                  </h3>
                  <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                    {cancellingApt.title} · Cliente: <strong>{cancellingApt.clientName}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCancellingApt(null);
                    setCancelDoorPhoto(null);
                  }}
                  className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {isEmployee ? (
                <>
                  <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 p-3 text-xs text-red-900 dark:text-red-200 space-y-1">
                    <p className="font-bold">
                      Justificativa + Foto Exclusiva pela Câmera na Hora (Sem Álbum)
                    </p>
                    <p>
                      Selecione o motivo (<strong>falta de presença do cliente</strong> ou{' '}
                      <strong>cliente não quis</strong>), escreva a justificativa obrigatória, tire uma{' '}
                      <strong>foto na hora pela câmera</strong> (álbum desativado) e registre sua{' '}
                      <strong>assinatura digital</strong>. O crédito do cliente é preservado.
                    </p>
                  </div>

                  <div className="space-y-2 text-xs">
                    <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">Motivo do cancelamento *</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setCancelReasonType('client_absent')}
                        className={`rounded-lg border px-3 py-2 text-left font-semibold cursor-pointer ${
                          cancelReasonType !== 'client_declined'
                            ? 'border-red-500 bg-red-50 dark:bg-red-950/35 text-red-900 dark:text-red-200'
                            : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                        }`}
                      >
                        Falta de presença do cliente (+{EMPLOYEE_CLIENT_NOSHOW_MINUTES} min)
                      </button>
                      <button
                        type="button"
                        onClick={() => setCancelReasonType('client_declined')}
                        className={`rounded-lg border px-3 py-2 text-left font-semibold cursor-pointer ${
                          isEmpDeclined
                            ? 'border-red-500 bg-red-50 dark:bg-red-950/35 text-red-900 dark:text-red-200'
                            : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                        }`}
                      >
                        Cliente não quis / desistiu no local
                      </button>
                    </div>
                  </div>

                  {empLocked && (
                    <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 p-3 text-xs text-amber-950 dark:text-amber-100 font-semibold flex items-center gap-2">
                      <Lock className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" />
                      <span>
                        {isEmpDeclined
                          ? `A opção "Cliente não quis" libera na janela de chegada (${empArrWindow.windowStartFormatted || ''}).`
                          : `Para "Falta de presença do cliente", aguarde completar ${EMPLOYEE_CLIENT_NOSHOW_MINUTES} min após o horário agendado (libera às ${empWindow.unlockTimeFormatted || ''} · faltam ${empWindow.minutesRemaining} min). Se o cliente recusou no local, selecione "Cliente não quis".`}
                      </span>
                    </div>
                  )}

                  <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                        <Camera className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                        Foto ao Vivo no Local (Câmera na Hora — Sem Álbum) *
                      </p>
                      <button
                        type="button"
                        disabled={empLocked}
                        onClick={() => setShowCancelDoorCamera(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-50 cursor-pointer"
                      >
                        <Camera className="h-3.5 w-3.5 text-[#10B981]" />
                        {cancelDoorPhoto ? 'Tirar Nova Foto' : 'Abrir Câmera e Fotografar'}
                      </button>
                    </div>
                    {cancelDoorPhoto ? (
                      <div className="flex items-center gap-3 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-2">
                        <RequestMediaThumb
                          media={cancelDoorPhoto}
                          onClick={() => setMaterialLightboxMedia(cancelDoorPhoto)}
                        />
                        <div className="text-xs">
                          <p className="font-bold text-emerald-900 dark:text-emerald-200">
                            Foto ao vivo registrada pela câmera!
                          </p>
                          <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                            Clique na foto para ampliar ou conclua sua justificativa e assinatura abaixo.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-amber-800 dark:text-amber-300 font-medium">
                        Obrigatório tirar a foto na hora pela câmera (não é permitido escolher do álbum) para liberar a assinatura.
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <div className="space-y-2 text-xs">
                  <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">Motivo do cancelamento:</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCancelReasonType('client_absent')}
                      className={`rounded-lg border px-3 py-2 text-left font-semibold cursor-pointer ${
                        cancelReasonType === 'client_absent'
                          ? 'border-red-500 bg-red-50 dark:bg-red-950/35 text-red-900 dark:text-red-200'
                          : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                      }`}
                    >
                      Cliente ausente / sem responsável no local
                    </button>
                    <button
                      type="button"
                      onClick={() => setCancelReasonType('other')}
                      className={`rounded-lg border px-3 py-2 text-left font-semibold cursor-pointer ${
                        cancelReasonType === 'other'
                          ? 'border-red-500 bg-red-50 dark:bg-red-950/35 text-red-900 dark:text-red-200'
                          : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                      }`}
                    >
                      Outro motivo técnico / operacional
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] mb-1">
                  {isEmployee
                    ? 'Justificativa obrigatória do motivo * (mínimo 5 caracteres)'
                    : cancelReasonType === 'client_absent'
                      ? 'Observações adicionais (opcional)'
                      : 'Descreva o motivo do cancelamento *'}
                </label>
                <textarea
                  rows={2}
                  value={cancelReasonText}
                  onChange={(e) => setCancelReasonText(e.target.value)}
                  placeholder={
                    isEmployee
                      ? isEmpDeclined
                        ? 'Ex.: Cliente abriu o imóvel, informou que não quer mais realizar o serviço hoje e pediu cancelamento.'
                        : 'Ex.: Cheguei no endereço, toquei o interfone 3 vezes e aguardei 15 min sem ninguém responder.'
                      : cancelReasonType === 'client_absent'
                        ? 'Ex.: Cheguei no endereço, toquei o interfone e aguardei 15 min sem retorno.'
                        : 'Informe o motivo do cancelamento...'
                  }
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}

              {isEmployee && (empLocked || !cancelDoorPhoto || empJustificationMissing) ? (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2.5 text-xs text-amber-950 dark:text-amber-100">
                  <span>
                    {empLocked
                      ? `Assinatura bloqueada até liberar o prazo desta opção.`
                      : !cancelDoorPhoto
                        ? 'Tire a foto ao vivo pela câmera acima (sem álbum) para liberar a assinatura.'
                        : 'Escreva a justificativa do motivo acima (mínimo 5 caracteres) para liberar a assinatura.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCancellingApt(null);
                      setCancelDoorPhoto(null);
                    }}
                    className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] cursor-pointer shrink-0"
                  >
                    Fechar
                  </button>
                </div>
              ) : (
                <DigitalSignaturePad
                  defaultSignerName={isEmployee ? currentEmployeeName : 'Administrador Fabik'}
                  declarationText={
                    isEmployee
                      ? isEmpDeclined
                        ? `Confirmo que estive no local agendado, o cliente recusou/desistiu do atendimento, registrei a justificativa e a foto ao vivo pela câmera e assino o cancelamento.`
                        : `Confirmo que estive no endereço no horário agendado, aguardei ${EMPLOYEE_CLIENT_NOSHOW_MINUTES} minutos, registrei foto ao vivo pela câmera e justificativa, e assino o cancelamento por falta de presença do cliente.`
                      : 'Confirmo as informações de cancelamento registradas acima e assino para transferir este atendimento para a aba Cancelamentos.'
                  }
                  submitLabel="Assinar e Cancelar Atendimento"
                  submitVariant="danger"
                  submitting={cancelSubmitting}
                  onCancel={() => {
                    setCancellingApt(null);
                    setCancelDoorPhoto(null);
                  }}
                  onConfirm={(sig) => void handleStaffCancelAppointment(sig)}
                />
              )}
            </div>
          </div>
        );
      })()}

      {/* Modal Cliente Adiar Agendamento (sem perda de crédito em nenhuma situação) */}
      {isClient && postponingApt && (() => {
        const isPrePlan =
          !postponingApt.serviceRequestId &&
          postponingApt.type === 'Vistoria Inicial';

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-md rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Adiar Agendamento
                  </h3>
                  <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                    {postponingApt.title} · {formatDateBR(postponingApt.date)} às {postponingApt.time}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPostponingApt(null)}
                  className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {isPrePlan ? (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 p-3 text-xs text-emerald-950 dark:text-emerald-100">
                  <strong>Sem perda de crédito em nenhuma situação:</strong> você não perde créditos ao adiar esta {postponingApt.type} e pode remarcar normalmente.
                </div>
              ) : (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 p-3 text-xs text-emerald-950 dark:text-emerald-100">
                  <strong>Sem perda de crédito em nenhuma situação:</strong> seu crédito utilizado será preservado e o pedido voltará ao Administrador para definir a nova data e horário.
                </div>
              )}

              <form onSubmit={handleClientPostponeApt} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] mb-1">
                    Sugestão de nova data / horário ou observação (opcional)
                  </label>
                  <textarea
                    rows={3}
                    value={postponeNotes}
                    onChange={(e) => setPostponeNotes(e.target.value)}
                    placeholder="Ex.: Preciso adiar para amanhã no período da tarde..."
                    className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>

                {error && (
                  <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                    {error}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={clientActionSubmitting}
                    onClick={() => setPostponingApt(null)}
                    className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="submit"
                    disabled={clientActionSubmitting}
                    className="rounded-lg bg-[#10B981] px-4 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer disabled:opacity-60"
                  >
                    {clientActionSubmitting ? 'Adiando...' : 'Confirmar Adiamento'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Modal Cliente ou Funcionário Assinar e Confirmar Alteração de Agendamento */}
      {(isClient || isEmployee) && signingAlterationApt && (() => {
        const linkedInsp = signingAlterationApt.inspectionId
          ? inspections.find((i) => i.id === signingAlterationApt.inspectionId)
          : inspections.find((i) => i.appointmentId === signingAlterationApt.id);
        const latestAlt = getAptLatestAlteration(signingAlterationApt, linkedInsp);
        if (!latestAlt) return null;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
                    <FileSignature className="h-5 w-5 text-[#047857] dark:text-[#10B981]" />
                    Confirmar e Assinar Alteração ({isEmployee ? 'Funcionário' : 'Cliente'})
                  </h3>
                  <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                    {signingAlterationApt.title} · {signingAlterationApt.type}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSigningAlterationApt(null)}
                  className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-1">
                  <p className="font-bold text-[#5C6561] dark:text-[#9CA6A1]">Agendamento Anterior</p>
                  <p className="font-mono-num text-[#262B29] dark:text-[#D5DDD9]">
                    {formatDateBR(latestAlt.previousDate)}
                    {latestAlt.previousTime ? ` às ${latestAlt.previousTime}` : ''}
                  </p>
                  <p className="text-[#4B5450] dark:text-[#BCC7C2]">
                    Técnico(s):{' '}
                    {latestAlt.previousEmployeeNames?.length
                      ? latestAlt.previousEmployeeNames.join(', ')
                      : 'Nenhum'}
                  </p>
                </div>
                <div className="rounded-lg border border-[#161918]/30 dark:border-[#10B981]/40 bg-emerald-50/40 dark:bg-emerald-950/40 p-3 space-y-1">
                  <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">Novo Agendamento</p>
                  <p className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                    {formatDateBR(latestAlt.newDate)} às {latestAlt.newTime}
                  </p>
                  <p className="text-[#222725] dark:text-[#EEF2F0]">
                    Técnico(s):{' '}
                    <strong>
                      {latestAlt.newEmployeeNames.length > 0
                        ? formatTeamWithPhones(
                            latestAlt.newEmployeeNames,
                            latestAlt.newEmployeePhones,
                          )
                        : 'Nenhum'}
                    </strong>
                  </p>
                  {latestAlt.reason && (
                    <p className="text-[#4B5450] dark:text-[#BCC7C2]">Motivo: {latestAlt.reason}</p>
                  )}
                </div>
              </div>

              {renderSavedArrivalBox('Assinatura do Administrador', latestAlt.adminSignature)}

              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}

              <DigitalSignaturePad
                defaultSignerName={isEmployee ? currentEmployeeName : signingAlterationApt.clientName}
                declarationText={
                  isEmployee
                    ? `Confirmo como funcionário designado que tomei ciência da alteração do atendimento "${signingAlterationApt.title}" para ${formatDateBR(latestAlt.newDate)} às ${latestAlt.newTime}.`
                    : `Confirmo e concordo com a alteração do agendamento "${signingAlterationApt.title}" para ${formatDateBR(latestAlt.newDate)} às ${latestAlt.newTime}${latestAlt.newEmployeeNames.length > 0 ? ` com técnico(s) ${latestAlt.newEmployeeNames.join(', ')}` : ''}.`
                }
                submitLabel="Assinar e Confirmar Alteração"
                submitting={alterClientSigning}
                onCancel={() => setSigningAlterationApt(null)}
                onConfirm={(sig) => void handleClientSignAlteration(sig)}
              />
            </div>
          </div>
        );
      })()}

      {/* Modal Cliente ou Funcionário Assinar e Confirmar Cancelamento Pendente */}
      {(isClient || isEmployee) && signingCancelApt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-rose-200 dark:border-rose-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-rose-900 dark:text-rose-200 flex items-center gap-2">
                  <Ban className="h-5 w-5" />
                  Confirmar Cancelamento ({isEmployee ? 'Funcionário no Local' : 'Cliente'})
                </h3>
                <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                  {signingCancelApt.title} · {formatDateBR(signingCancelApt.date)} às{' '}
                  {signingCancelApt.time}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSigningCancelApt(null)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {signingCancelApt.cancellationReason && (
              <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 px-3 py-2 text-xs text-rose-950 dark:text-rose-200">
                <strong>Motivo:</strong> {signingCancelApt.cancellationReason}
              </div>
            )}

            {signingCancelApt.cancellationAdminSignature &&
              renderSavedArrivalBox(
                'Assinatura do Administrador',
                signingCancelApt.cancellationAdminSignature,
              )}

            {error && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                {error}
              </div>
            )}

            <DigitalSignaturePad
              defaultSignerName={isEmployee ? currentEmployeeName : signingCancelApt.clientName}
              declarationText={
                isEmployee
                  ? `Confirmo como funcionário presente no local que o cancelamento de "${signingCancelApt.title}" (${formatDateBR(signingCancelApt.date)} às ${signingCancelApt.time}) foi alinhado e encerrado.`
                  : `Confirmo o cancelamento do atendimento "${signingCancelApt.title}" (${formatDateBR(signingCancelApt.date)} às ${signingCancelApt.time}).`
              }
              submitLabel="Assinar e Confirmar Cancelamento"
              submitVariant="danger"
              submitting={signingCancelSubmitting}
              onCancel={() => setSigningCancelApt(null)}
              onConfirm={(sig) => void handleConfirmPendingCancellation(sig)}
            />
          </div>
        </div>
      )}

      {/* Modal Admin: Concluir Cancelamento sem Assinatura (Provas WhatsApp Business) */}
      {isAdmin && finalizeNoClientApt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-rose-200 dark:border-rose-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-rose-900 dark:text-rose-200">
                  Concluir sem Assinatura (Provas WhatsApp Business)
                </h3>
                <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">{finalizeNoClientApt.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setFinalizeNoClientApt(null)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleFinalizeNoClientCancellation} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] mb-1">
                  Observação das provas registradas no WhatsApp Business (opcional)
                </label>
                <textarea
                  rows={2}
                  value={finalizeNoClientNotes}
                  onChange={(e) => setFinalizeNoClientNotes(e.target.value)}
                  placeholder="Ex.: Cliente confirmou o cancelamento pelo WhatsApp Business..."
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-xs"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={finalizeNoClientSubmitting}
                  onClick={() => setFinalizeNoClientApt(null)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={finalizeNoClientSubmitting}
                  className="rounded-lg bg-rose-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-60 cursor-pointer"
                >
                  {finalizeNoClientSubmitting ? 'Concluindo...' : 'Concluir Cancelamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {gcalModalApt && (() => {
        const existingGcal = gcalModalApt.googleCalendarSyncByUserId?.[currentUserId];
        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
                  <CalendarPlus className="h-5 w-5 text-[#4285F4]" />
                  {existingGcal ? 'Atualizar no Google Agenda' : 'Marcar no Google Agenda'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    if (gcalSyncing) return;
                    setGcalModalApt(null);
                    setGcalModalError(null);
                  }}
                  className="rounded-lg p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-sm text-[#161918] dark:text-[#F8FAF9]">{gcalModalApt.title}</span>
                  <span className="rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-0.5 font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                    {gcalModalApt.type}
                  </span>
                </div>
                <p className="font-mono-num text-[#262B29] dark:text-[#D5DDD9]">
                  <strong>Data:</strong> {formatDateBR(gcalModalApt.date)} ·{' '}
                  <strong>Horário:</strong>{' '}
                  {formatTimeRangeWithDuration(gcalModalApt.time, gcalModalApt.durationMinutes)}
                </p>
                {gcalModalApt.address && (
                  <p className="text-[#4B5450] dark:text-[#BCC7C2]">
                    <strong>Local:</strong> {gcalModalApt.address}
                  </p>
                )}
                {gcalModalApt.clientName && (
                  <p className="text-[#4B5450] dark:text-[#BCC7C2]">
                    <strong>Contato / Cliente:</strong> {gcalModalApt.clientName}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 space-y-2.5">
                <p className="text-xs font-bold text-[#262B29] dark:text-[#D5DDD9]">Conta Google</p>
                {gcalToken ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      {gcalUserEmail || 'Conta Google conectada'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleConnectGoogle()}
                        disabled={gcalLoggingIn || gcalSyncing}
                        className="text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
                      >
                        Trocar conta
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDisconnectGoogle()}
                        disabled={gcalSyncing}
                        className="text-xs font-semibold text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                      >
                        Desconectar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                      Entre com sua conta Google para autorizar a marcação deste compromisso no seu Google Agenda.
                    </p>
                    <GoogleSignInButton
                      onClick={() => void handleConnectGoogle()}
                      disabled={gcalLoggingIn}
                      label={gcalLoggingIn ? 'Conectando...' : 'Entrar com Google'}
                    />
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-sky-50 dark:bg-sky-950/35 px-3 py-2 text-xs text-sky-900 dark:text-sky-200">
                {existingGcal
                  ? 'Ao confirmar, os dados atualizados deste agendamento serão sincronizados com o evento já existente no seu Google Calendar.'
                  : 'Ao confirmar, este compromisso será adicionado à sua agenda principal do Google Calendar.'}
              </div>

              {existingGcal?.htmlLink && (
                <a
                  href={existingGcal.htmlLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir evento já salvo no Google Agenda
                </a>
              )}

              {gcalModalError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {gcalModalError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                <button
                  type="button"
                  disabled={gcalSyncing}
                  onClick={() => {
                    setGcalModalApt(null);
                    setGcalModalError(null);
                  }}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!gcalToken || gcalSyncing}
                  onClick={() => void handleConfirmGoogleCalendarSync()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-5 py-2 text-sm font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <CalendarPlus className="h-4 w-4 text-[#10B981]" />
                  {gcalSyncing
                    ? 'Enviando...'
                    : existingGcal
                      ? 'Confirmar Atualização'
                      : 'Confirmar no Google Agenda'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      <LiveCameraModal
        open={showCheckinCamera}
        title="Foto de Chegada no Local (Cheguei no Local)"
        subtitle="Tire uma foto na hora pela câmera mostrando que você chegou ao imóvel (álbum desativado)."
        allowVideo={false}
        allowGallery={false}
        maxCount={1}
        onClose={() => setShowCheckinCamera(false)}
        onConfirm={handleCaptureCheckinPhoto}
      />

      <LiveCameraModal
        open={showCancelDoorCamera}
        title="Foto ao Vivo no Local (Sem Álbum)"
        subtitle="Tire uma foto na hora exclusivamente pela câmera para justificar o cancelamento (não é possível pegar do álbum)."
        allowVideo={false}
        allowGallery={false}
        maxCount={1}
        onClose={() => setShowCancelDoorCamera(false)}
        onConfirm={handleCaptureCancelDoorPhoto}
      />

      <RequestMediaLightbox
        media={materialLightboxMedia}
        onClose={() => setMaterialLightboxMedia(null)}
      />
    </div>
  );
};

interface AppointmentCardProps {
  apt: Appointment;
  linkedInsp?: Inspection | null;
  clientNotes: EmployeeMaterialNote[];
  isAdmin: boolean;
  isEmployee: boolean;
  isClient: boolean;
  isOwnCustom: boolean;
  nowMs: number;
  isAssignedEmployee: boolean;
  isBlockedByArrival: boolean;
  canGiveMaterialNote: boolean;
  statusBadgeClass: string;
  onEdit: () => void;
  onStatusChange: (status: AppointmentStatus) => void;
  onDelete: () => void;
  onMarkGoogleCalendar: () => void;
  onOpenInspection?: (inspectionId: string) => void;
  onCompleteWithSignatures: () => void;
  onViewReceipt: () => void;
  onEmployeeCheckinArrival: () => void;
  onEmployeeStartArrival: () => void;
  onClientConfirmArrival: () => void;
  onOpenConfirmMaterials: () => void;
  onCancelAppointment: () => void;
  onClientPostpone: () => void;
  onClientCancelNoShow: () => void;
  onClientRenewAppointment: () => void;
  onClientSignAlteration: () => void;
  onSignPendingCancellation: () => void;
  onFinalizeNoClientCancellation: () => void;
  currentUserId: string;
  currentEmployeeName: string;
  onViewCancellationPhoto: (media: ServiceRequestMedia) => void;
}

const AppointmentCard: React.FC<AppointmentCardProps> = ({
  apt,
  linkedInsp,
  clientNotes,
  isAdmin,
  isEmployee,
  isClient,
  isOwnCustom,
  nowMs,
  isAssignedEmployee,
  isBlockedByArrival,
  canGiveMaterialNote,
  statusBadgeClass,
  onEdit,
  onDelete,
  onMarkGoogleCalendar,
  onOpenInspection,
  onCompleteWithSignatures,
  onViewReceipt,
  onEmployeeCheckinArrival,
  onEmployeeStartArrival,
  onClientConfirmArrival,
  onOpenConfirmMaterials,
  onCancelAppointment,
  onClientPostpone,
  onClientCancelNoShow,
  onClientRenewAppointment,
  onClientSignAlteration,
  onSignPendingCancellation,
  onFinalizeNoClientCancellation,
  currentUserId,
  currentEmployeeName,
  onViewCancellationPhoto,
}) => {
  const isStaff = isAdmin || isEmployee;
  const isInspection =
    apt.type === 'Vistoria Inicial' || apt.type === 'Vistoria de Serviço';
  const checkedIn = hasArrivalCheckin(apt);
  const arrivalConfirmed = isArrivalConfirmed(apt);
  const canShowMaterialConfirm =
    canRegisterMaterialCompletion(apt) && apt.status !== 'Cancelado';
  const allEmpConfirmed =
    clientNotes.length > 0 &&
    clientNotes.every((n) => Boolean(n.employeeDeliverySignature));
  const allClientConfirmed =
    clientNotes.length > 0 &&
    clientNotes.every((n) => Boolean(n.clientConfirmationSignature));
  const customApt = isCustomApt(apt);
  const canInitiateArrival =
    !customApt &&
    isEmployee &&
    apt.status === 'Agendado' &&
    isAssignedEmployee &&
    !apt.arrivalPending &&
    !arrivalConfirmed;
  const cardArrivalWindow = getEmployeeArrivalWindowInfo(apt.date, apt.time, nowMs);
  const canClientSignArrival =
    !customApt &&
    isClient &&
    apt.status === 'Agendado' &&
    apt.arrivalPending &&
    Boolean(apt.arrivalEmployeeSignature);
  const cardNoShowInfo = getEmployeeNoShowWindowInfo(apt.date, apt.time, nowMs);
  const employeeDidNotSign =
    !customApt &&
    apt.status === 'Agendado' &&
    !checkedIn &&
    !apt.arrivalEmployeeSignature &&
    !apt.arrivalClientSignature;
  const canClientCancelNoShow =
    isClient && employeeDidNotSign && cardNoShowInfo.available;
  const waitingNoShowWindow =
    isClient &&
    employeeDidNotSign &&
    !cardNoShowInfo.available &&
    cardNoShowInfo.scheduledMs !== null &&
    nowMs >= cardNoShowInfo.scheduledMs;

  const [expanded, setExpanded] = useState(false);

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        className="w-full text-left rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-3 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-slate-100/70 dark:hover:bg-[#2D3331] transition cursor-pointer space-y-1"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
            <Clock className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
            {formatTimeRangeWithDuration(apt.time, apt.durationMinutes)}
          </span>
          <div className="flex items-center gap-1.5">
            {(() => {
              const latestAlt = getAptLatestAlteration(apt, linkedInsp);
              if (
                latestAlt &&
                (!latestAlt.clientSignature ||
                  (latestAlt.requiresEmployeeSignature && !latestAlt.employeeSignature))
              ) {
                return (
                  <span className="rounded bg-[#161918] dark:bg-[#262B29] px-1.5 py-0.5 text-[9px] font-bold text-[#F8FAF9] border border-[#10B981]/60">
                    Alteração Pendente
                  </span>
                );
              }
              return null;
            })()}
            {apt.cancellationPending && (
              <span className="rounded bg-rose-100 dark:bg-rose-950/55 px-1.5 py-0.5 text-[9px] font-bold text-rose-800 dark:text-rose-300">
                Cancelamento Pendente
              </span>
            )}
            <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass}`}>
              {apt.status}
            </span>
            <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A]" />
          </div>
        </div>
        <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">{apt.title}</p>
        <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] truncate">
          {apt.type} · {apt.clientName}
        </p>
      </button>
    );
  }

  return (
    <div className="rounded-lg border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 space-y-2 shadow-sm">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setExpanded(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded(false);
          }
        }}
        className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer hover:opacity-80"
      >
        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
          <Clock className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
          {formatTimeRangeWithDuration(apt.time, apt.durationMinutes)}
        </span>
        <div className="flex items-center gap-1.5">
          <span className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass}`}>
            {apt.status}
          </span>
          <span className="inline-flex items-center gap-0.5 rounded bg-[#EEF2F0] dark:bg-[#262B29] px-1.5 py-0.5 text-[10px] font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
            <ChevronUp className="h-3.5 w-3.5" />
            Recolher
          </span>
        </div>
      </div>

      <div>
        <p className="text-xs font-semibold text-[#5C6561] dark:text-[#9CA6A1]">{apt.type}</p>
        <p className="text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">{apt.title}</p>
        <p className="text-xs text-[#262B29] dark:text-[#D5DDD9]">{apt.clientName}</p>
      </div>

      {apt.address && <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">{apt.address}</p>}
      {apt.protocol && (
        <p className="text-xs font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">Protocolo: {apt.protocol}</p>
      )}
      {apt.assignedEmployeeNames && apt.assignedEmployeeNames.length > 0 && (
        <p className="text-xs font-medium text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
          <HardHat className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981] shrink-0" />
          <span>
            Técnico(s):{' '}
            {formatTeamWithPhones(apt.assignedEmployeeNames, apt.assignedEmployeePhones)}
            {apt.assignedEmployeeNames.length > 1 && apt.signatureEmployeeName
              ? ` · Assina: ${apt.signatureEmployeeName}`
              : ''}
          </span>
        </p>
      )}

      {checkedIn && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/30 p-2.5 space-y-2">
          <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1">
            <Camera className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            Cheguei no Local Registrado pelo Funcionário
            {apt.arrivalCheckinAt ? ` (${formatDateTimeBR(apt.arrivalCheckinAt)})` : ''}
          </p>
          <div className="flex flex-col sm:flex-row sm:items-start gap-2.5">
            {apt.arrivalCheckinPhoto && (
              <RequestMediaThumb
                media={apt.arrivalCheckinPhoto}
                onClick={() => onViewCancellationPhoto(apt.arrivalCheckinPhoto!)}
              />
            )}
            <div className="flex-1">
              {renderSavedArrivalBox(
                'Assinatura "Cheguei no Local" — Funcionário',
                apt.arrivalCheckinEmployeeSignature,
              )}
            </div>
          </div>
        </div>
      )}

      {apt.status === 'Agendado' && apt.arrivalPending && (
        <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/40 p-2.5 space-y-1.5">
          <p className="text-[11px] font-bold text-sky-900 dark:text-sky-200 flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
            Fui Recebido no Local assinado pelo funcionário — Aguardando assinatura do cliente (sem Admin)
          </p>
          {renderSavedArrivalBox(
            'Assinatura "Fui Recebido no Local" — Funcionário',
            apt.arrivalEmployeeSignature,
          )}
        </div>
      )}

      {waitingNoShowWindow && (
        <p className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-2 text-[11px] text-amber-950 dark:text-amber-100">
          Aguardando chegada do técnico — caso não assine até{' '}
          <strong className="font-mono-num">{cardNoShowInfo.unlockTimeFormatted}</strong> (faltam{' '}
          {cardNoShowInfo.minutesRemaining} min), você poderá assinar o cancelamento sem perder crédito.
        </p>
      )}

      {canClientCancelNoShow && (
        <p className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 p-2 text-[11px] text-red-900 dark:text-red-200">
          <strong>Passaram {EMPLOYEE_NOSHOW_MINUTES} min ({cardNoShowInfo.unlockTimeFormatted}):</strong>{' '}
          o funcionário não assinou a chegada. Assine abaixo para cancelar e <strong>recuperar seu crédito</strong>.
        </p>
      )}

      {apt.status === 'Cancelado' && (apt.cancellationReason || apt.cancellationClientSignature || apt.cancellationEmployeeSignature || apt.cancellationPhoto) && (
        <div className="space-y-1.5">
          {apt.cancellationReason && (
            <p className="text-[11px] font-semibold text-red-700 dark:text-red-400">
              {apt.cancellationReason}
              {apt.creditForfeited
                ? ' (Crédito utilizado perdido.)'
                : apt.creditRefunded
                  ? ' (Crédito devolvido/preservado.)'
                  : ''}
            </p>
          )}
          {apt.cancellationPhoto && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/40 p-2 flex items-center gap-2">
              <RequestMediaThumb
                media={apt.cancellationPhoto}
                onClick={() => onViewCancellationPhoto(apt.cancellationPhoto!)}
              />
              <span className="text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9]">
                Foto da porta fechada (comprovação no local)
              </span>
            </div>
          )}
          {apt.cancellationEmployeeSignature &&
            renderSavedArrivalBox(
              'Assinatura de Cancelamento — Funcionário',
              apt.cancellationEmployeeSignature,
            )}
          {apt.cancellationClientSignature &&
            renderSavedArrivalBox(
              apt.cancellationEmployeeNoShow
                ? 'Assinatura do Cliente (Técnico não compareceu · +20 min)'
                : 'Assinatura de Cancelamento — Cliente',
              apt.cancellationClientSignature,
            )}
        </div>
      )}

      {arrivalConfirmed && (apt.arrivalEmployeeSignature || apt.arrivalClientSignature) && (
        <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-sky-50/40 dark:bg-sky-950/40 p-2.5 space-y-1.5">
          <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
            Chegada no Local Assinada (Funcionário e Cliente)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {renderSavedArrivalBox(
              'Funcionário (há responsável no local)',
              apt.arrivalEmployeeSignature,
            )}
            {renderSavedArrivalBox(
              'Cliente (recebeu o funcionário no local)',
              apt.arrivalClientSignature,
            )}
          </div>
        </div>
      )}

      {renderScheduleAlterationBanner({
        apt,
        linkedInsp,
        isAdmin,
        isClient,
        isEmployee,
        currentUserId,
        onClientSignClick: onClientSignAlteration,
        onEmployeeSignClick: onClientSignAlteration,
      })}

      {renderPendingCancellationBanner({
        apt,
        isAdmin,
        isClient,
        isEmployee,
        currentUserId,
        onSignClick: onSignPendingCancellation,
        onFinalizeNoClientClick: onFinalizeNoClientCancellation,
      })}

      {renderAppointmentTimeLog(apt, linkedInsp)}

      {isBlockedByArrival && (
        <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          Chegada pendente: assine a chegada (Funcionário + Cliente) para liberar vistoria, baixa e status. Suporte via WhatsApp Business liberado.
        </p>
      )}

      {(canClientSignArrival ||
        (isClient && isOwnCustom) ||
        (isClient &&
          !customApt &&
          (apt.status === 'Agendado' || apt.status === 'Em Andamento') &&
          !apt.clientOutOfPlan &&
          !apt.cancellationPending) ||
        (isClient && canShowMaterialConfirm && clientNotes.length > 0) ||
        canClientCancelNoShow ||
        (isClient && !customApt && apt.status === 'Cancelado')) && (
        <div className="pt-2 border-t border-[#EEF2F0] dark:border-[#262B29] flex flex-wrap items-center gap-2">
          {isClient &&
            !customApt &&
            (apt.status === 'Agendado' || apt.status === 'Em Andamento') &&
            !apt.clientOutOfPlan &&
            !apt.cancellationPending && (
              <>
                <a
                  href={buildSupportRescheduleWhatsappUrl({
                    clientName: apt.clientName,
                    serviceTitle: `${apt.type} — ${apt.title}`,
                    date: apt.date,
                    time: apt.time,
                    protocol: apt.protocol,
                    supportPhone: SUPPORT_WHATSAPP_NUMBER,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded border border-[#25D366]/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45"
                >
                  <MessageCircle className="h-3 w-3 text-[#25D366]" />
                  Suporte pra Remarcar (WhatsApp Business)
                </a>
                <a
                  href={buildSupportCancellationWhatsappUrl({
                    clientName: apt.clientName,
                    serviceTitle: `${apt.type} — ${apt.title}`,
                    date: apt.date,
                    time: apt.time,
                    protocol: apt.protocol,
                    supportPhone: SUPPORT_WHATSAPP_NUMBER,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-[11px] font-bold text-rose-800 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/45"
                >
                  <MessageCircle className="h-3 w-3 text-[#25D366]" />
                  Suporte pra Cancelar (WhatsApp Business)
                </a>
              </>
            )}
          {isClient &&
            !customApt &&
            apt.status === 'Agendado' &&
            !checkedIn &&
            !apt.arrivalPending &&
            !apt.arrivalClientSignature && (
              <button
                type="button"
                onClick={onClientPostpone}
                className="inline-flex items-center gap-1.5 rounded border border-amber-400 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-1.5 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-amber-100 dark:hover:bg-amber-950/45 cursor-pointer"
              >
                <Clock className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                Adiar Agendamento
              </button>
            )}
          {canClientSignArrival && (
            <button
              type="button"
              onClick={onClientConfirmArrival}
              className="inline-flex items-center gap-1.5 rounded bg-sky-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-sky-800 cursor-pointer"
            >
              <PenTool className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
              Assinar Recebimento no Local
            </button>
          )}
          {isClient && canShowMaterialConfirm && clientNotes.length > 0 && (
            <button
              type="button"
              onClick={onOpenConfirmMaterials}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-[11px] font-bold cursor-pointer ${
                allClientConfirmed
                  ? 'border border-emerald-300 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-950/45'
                  : 'bg-[#161918] dark:bg-[#262B29] text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A]'
              }`}
            >
              <Package className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
              {allClientConfirmed
                ? 'Materiais Confirmados ✓'
                : `Confirmar Materiais (${clientNotes.length})`}
            </button>
          )}
          {canClientCancelNoShow && (
            <button
              type="button"
              onClick={onClientCancelNoShow}
              className="inline-flex items-center gap-1.5 rounded bg-red-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-red-700 cursor-pointer"
            >
              <PenTool className="h-3 w-3" />
              Cancelar s/ Perder Crédito (Técnico +20 min)
            </button>
          )}
          {isClient && !customApt && apt.status === 'Cancelado' && (
            !apt.renewedToRequestId ? (
              <button
                type="button"
                onClick={onClientRenewAppointment}
                className="inline-flex items-center gap-1.5 rounded bg-[#10B981] px-3 py-1.5 text-[11px] font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                Renovar Agendamento
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 rounded border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-2.5 py-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                Agendamento Renovado
              </span>
            )
          )}
          {isClient && isOwnCustom && (
            <>
              <button
                type="button"
                onClick={onEdit}
                className="inline-flex items-center gap-1 rounded border border-[#D4DDD8] dark:border-[#353D3A] px-2 py-1 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
              >
                <Edit3 className="h-3 w-3" />
                Editar
              </button>
              <button
                type="button"
                onClick={onDelete}
                className="ml-auto inline-flex items-center gap-1 rounded border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-2 py-1 text-[11px] font-bold text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                Excluir
              </button>
            </>
          )}
        </div>
      )}

      {(() => {
        const gcalSync = apt.googleCalendarSyncByUserId?.[currentUserId];
        return (
          <div className="pt-2 border-t border-[#EEF2F0] dark:border-[#262B29] flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onMarkGoogleCalendar}
              className="inline-flex items-center gap-1 rounded border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
            >
              <CalendarPlus className="h-3 w-3 text-[#4285F4]" />
              {gcalSync ? 'Atualizar Google Agenda' : 'Marcar no Google Agenda'}
            </button>
            {gcalSync?.htmlLink && (
              <a
                href={gcalSync.htmlLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                <ExternalLink className="h-3 w-3" />
                Abrir no Google Agenda
              </a>
            )}
          </div>
        );
      })()}

      {isStaff && (
        <div className="pt-2 border-t border-[#EEF2F0] dark:border-[#262B29] flex flex-wrap items-center gap-2">
          {canInitiateArrival && (() => {
            const canReceive = checkedIn && cardArrivalWindow.canConfirm;
            return (
              <>
                {!checkedIn ? (
                  <button
                    type="button"
                    disabled={!cardArrivalWindow.canConfirm}
                    onClick={() => {
                      if (!cardArrivalWindow.canConfirm) return;
                      onEmployeeCheckinArrival();
                    }}
                    title={
                      cardArrivalWindow.canConfirm
                        ? `Janela aberta até ${cardArrivalWindow.windowEndFormatted}`
                        : cardArrivalWindow.phase === 'before_window'
                          ? `Libera ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} min antes (${cardArrivalWindow.windowStartFormatted}) até ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} min depois (${cardArrivalWindow.windowEndFormatted})`
                          : `Prazo encerrado às ${cardArrivalWindow.windowEndFormatted}`
                    }
                    className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-bold ${
                      cardArrivalWindow.canConfirm
                        ? 'bg-[#161918] dark:bg-[#262B29] text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer'
                        : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#4B5450] dark:text-[#BCC7C2] cursor-not-allowed'
                    }`}
                  >
                    {cardArrivalWindow.canConfirm ? (
                      <Camera className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                    ) : (
                      <Lock className="h-3 w-3" />
                    )}
                    {cardArrivalWindow.canConfirm
                      ? `Cheguei no Local (até ${cardArrivalWindow.windowEndFormatted})`
                      : cardArrivalWindow.phase === 'before_window'
                        ? `Cheguei no Local (${cardArrivalWindow.windowStartFormatted}–${cardArrivalWindow.windowEndFormatted})`
                        : 'Prazo encerrado (cancelado)'}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-2.5 py-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    Cheguei no Local ✓
                  </span>
                )}
                <button
                  type="button"
                  disabled={!canReceive}
                  onClick={() => {
                    if (!canReceive) return;
                    onEmployeeStartArrival();
                  }}
                  title={
                    !checkedIn
                      ? 'Registre primeiro "Cheguei no Local" (foto + assinatura)'
                      : !cardArrivalWindow.canConfirm
                        ? `Libera entre ${cardArrivalWindow.windowStartFormatted} e ${cardArrivalWindow.windowEndFormatted}`
                        : `Janela aberta até ${cardArrivalWindow.windowEndFormatted}`
                  }
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-bold ${
                    canReceive
                      ? 'bg-sky-700 text-white hover:bg-sky-800 cursor-pointer'
                      : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#4B5450] dark:text-[#BCC7C2] cursor-not-allowed'
                  }`}
                >
                  {canReceive ? (
                    <MapPin className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                  ) : (
                    <Lock className="h-3 w-3" />
                  )}
                  Fui Recebido no Local
                </button>
              </>
            );
          })()}
          {canShowMaterialConfirm && (isAdmin || isAssignedEmployee) && (
            <button
              type="button"
              disabled={!arrivalConfirmed}
              onClick={() => {
                if (!arrivalConfirmed) return;
                onOpenConfirmMaterials();
              }}
              title={
                !arrivalConfirmed
                  ? 'Confirme e assine a chegada no local (Funcionário + Cliente) primeiro'
                  : undefined
              }
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-bold ${
                !arrivalConfirmed
                  ? 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#5C6561] dark:text-[#9CA6A1] cursor-not-allowed'
                  : allEmpConfirmed
                    ? 'border border-emerald-300 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-950/45 cursor-pointer'
                    : 'bg-[#161918] dark:bg-[#262B29] text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer'
              }`}
            >
              {!arrivalConfirmed ? (
                <Lock className="h-3 w-3" />
              ) : (
                <Package className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
              )}
              Confirmar Materiais para o Cliente
              {clientNotes.length > 0 ? ` (${clientNotes.length})` : ''}
            </button>
          )}
          {apt.inspectionId && onOpenInspection && (
            <button
              type="button"
              disabled={isBlockedByArrival}
              onClick={() => {
                if (isBlockedByArrival) return;
                onOpenInspection(apt.inspectionId!);
              }}
              title={
                isBlockedByArrival
                  ? 'Assine a chegada no local (Funcionário + Cliente) para liberar'
                  : undefined
              }
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-bold ${
                isBlockedByArrival
                  ? 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#5C6561] dark:text-[#9CA6A1] cursor-not-allowed'
                  : 'bg-[#10B981] text-[#161918] border border-[#059669] hover:bg-[#059669] hover:text-[#F8FAF9] cursor-pointer'
              }`}
            >
              {isBlockedByArrival ? (
                <Lock className="h-3 w-3" />
              ) : (
                <ClipboardCheck className="h-3 w-3" />
              )}
              {isEmployee ? 'Fazer Vistoria' : 'Abrir Vistoria'}
            </button>
          )}
          {isAdmin && apt.clientWhatsapp && (
            <a
              href={buildWhatsappReminderUrl({
                whatsapp: apt.clientWhatsapp,
                clientName: apt.clientName,
                type: apt.type,
                date: apt.date,
                time: apt.time,
                address: apt.address,
                protocol: apt.protocol,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded bg-[#161918] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A]"
            >
              <MessageCircle className="h-3 w-3 text-[#10B981]" />
              WhatsApp Business
            </a>
          )}
          {isEmployee &&
            !customApt &&
            (apt.status === 'Agendado' || apt.status === 'Em Andamento') &&
            !apt.clientOutOfPlan &&
            !apt.cancellationPending &&
            isAssignedEmployee && (
              <a
                href={buildEmployeeSupportCancellationWhatsappUrl({
                  employeeName: currentEmployeeName,
                  clientName: apt.clientName,
                  serviceTitle: `${apt.type} — ${apt.title}`,
                  date: apt.date,
                  time: apt.time,
                  protocol: apt.protocol,
                  supportPhone: SUPPORT_WHATSAPP_NUMBER,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-bold text-rose-800 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/45"
              >
                <MessageCircle className="h-3 w-3 text-[#25D366]" />
                Suporte pra Cancelar (WhatsApp Business)
              </a>
            )}
          {(apt.status === 'Agendado' || apt.status === 'Em Andamento') &&
            canRegisterMaterialCompletion(apt) &&
            (isAdmin || isAssignedEmployee) &&
            (canGiveMaterialNote ? (
              <button
                type="button"
                onClick={onCompleteWithSignatures}
                className="inline-flex items-center gap-1 rounded border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 px-2 py-1 text-[11px] font-bold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer"
              >
                <PenTool className="h-3 w-3" />
                Dar Baixa (Nota &amp; Assinaturas)
              </button>
            ) : isBlockedByArrival ? (
              <button
                type="button"
                disabled
                className="inline-flex items-center gap-1 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-1 text-[11px] font-semibold text-[#747E7A] dark:text-[#747E7A] cursor-not-allowed"
              >
                <Lock className="h-3 w-3" />
                Dar Baixa (Chegada Pendente)
              </button>
            ) : null)}
          {apt.status === 'Concluído' && apt.receiptNumber && (
            <button
              type="button"
              onClick={onViewReceipt}
              className="inline-flex items-center gap-1 rounded border border-[#D4DDD8] dark:border-[#353D3A] px-2 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
            >
              <FileText className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
              {apt.receiptNumber}
            </button>
          )}
          {(isAdmin || (!isInspection && !apt.inspectionId)) && (
            <button
              type="button"
              disabled={isBlockedByArrival}
              onClick={onEdit}
              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold ${
                isBlockedByArrival
                  ? 'border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] text-[#747E7A] dark:text-[#747E7A] cursor-not-allowed'
                  : 'border-[#D4DDD8] dark:border-[#353D3A] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer'
              }`}
            >
              {isBlockedByArrival ? <Lock className="h-3 w-3" /> : <Edit3 className="h-3 w-3" />}
              {isAdmin
                ? apt.status === 'Concluído' || apt.status === 'Cancelado'
                  ? 'Detalhes'
                  : 'Alterar'
                : isOwnCustom
                  ? 'Editar'
                  : 'Obs. / Status'}
            </button>
          )}
          {!customApt &&
            (apt.status === 'Agendado' || apt.status === 'Em Andamento') &&
            !apt.cancellationPending &&
            (isAdmin || isAssignedEmployee) &&
            (() => {
              const cardArrWin = getEmployeeArrivalWindowInfo(apt.date, apt.time, nowMs);
              const cardEmpLocked =
                isEmployee &&
                !isAdmin &&
                apt.status === 'Agendado' &&
                !apt.arrivalCheckinEmployeeSignature &&
                !apt.arrivalEmployeeSignature &&
                !apt.arrivalClientSignature &&
                cardArrWin.phase === 'before_window';
              return (
                <button
                  type="button"
                  disabled={cardEmpLocked}
                  onClick={() => {
                    if (cardEmpLocked) return;
                    onCancelAppointment();
                  }}
                  title={
                    cardEmpLocked
                      ? `Libera na janela de chegada (${cardArrWin.windowStartFormatted || ''})`
                      : undefined
                  }
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-bold ${
                    cardEmpLocked
                      ? 'border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] text-[#747E7A] dark:text-[#747E7A] cursor-not-allowed'
                      : 'border-red-300 dark:border-red-800/60 bg-red-50 dark:bg-red-950/35 text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/45 cursor-pointer'
                  }`}
                >
                  {cardEmpLocked ? <Lock className="h-3 w-3" /> : <Ban className="h-3 w-3" />}
                  {cardEmpLocked
                    ? `Cancelar (${cardArrWin.windowStartFormatted || 'aguarde'})`
                    : 'Cancelar'}
                </button>
              );
            })()}
          {(isAdmin || isOwnCustom) && (
            <button
              type="button"
              onClick={onDelete}
              className="ml-auto rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-red-50 dark:hover:bg-red-950/45 dark:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300 cursor-pointer"
              aria-label="Excluir agendamento"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
