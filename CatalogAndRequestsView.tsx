import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CalendarPlus,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  DoorOpen,
  HardHat,
  Lock,
  MapPin,
  MessageCircle,
  PenTool,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  ShieldCheck,
  Star,
  Trash2,
  UserX,
  Video,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  DEFAULT_SERVICE_DURATION_MINUTES,
  EMPLOYEE_ARRIVAL_AFTER_MINUTES,
  EMPLOYEE_ARRIVAL_BEFORE_MINUTES,
  EMPLOYEE_CLIENT_NOSHOW_MINUTES,
  EMPLOYEE_NOSHOW_MINUTES,
  PLAN_META,
  SERVICE_CATEGORIES,
  SUPPORT_WHATSAPP_NUMBER,
  buildEmployeeSupportCancellationWhatsappUrl,
  buildSupportCancellationWhatsappUrl,
  buildSupportRescheduleWhatsappUrl,
  formatDateBR,
  formatDateTimeBR,
  formatDurationMinutes,
  formatTimeRangeWithDuration,
  getClientNoShowWindowInfo,
  getEmployeeArrivalWindowInfo,
  getEmployeeNoShowWindowInfo,
  getInspectionSelectableRooms,
  isUserCreditsActive,
  toWhatsappBusinessHref,
} from '../constants';
import {
  formatBytesCompact,
  makeIdbMediaRef,
  saveMediaBlob,
} from '../mediaStore';
import { compressImageToDataUrl } from '../utils/imageCompressor';
import { DigitalSignaturePad } from './DigitalSignaturePad';
import { LiveCameraModal } from './LiveCameraModal';
import { RequestMediaLightbox, RequestMediaThumb } from './MediaViewer';
import { ServiceReviewModal } from './ServiceReviewModal';
import type {
  Appointment,
  GlobalPlanPricingConfig,
  Inspection,
  InspectionSignature,
  PlanTier,
  ServiceCatalogItem,
  ServiceCategory,
  ServiceRequest,
  ServiceRequestMedia,
  ServiceRequestStatus,
  ServiceRequestUrgency,
  ServiceReview,
  UserPublic,
  UserRole,
} from '../types';

const REQUEST_STATUS_TABS: Array<{
  status: ServiceRequestStatus;
  label: string;
  hint: string;
}> = [
  {
    status: 'Solicitado',
    label: 'Solicitações',
    hint: 'Solicitações enviadas pelo cliente aguardando agendamento pela administração.',
  },
  {
    status: 'Agendado',
    label: 'Solicitações agendadas',
    hint: 'Agendadas pela administração e incluídas na agenda do cliente, do técnico e do administrador.',
  },
  {
    status: 'Em Andamento',
    label: 'Em andamento',
    hint: 'O funcionário confirmou a chegada no local e tanto o técnico quanto o cliente assinaram o recebimento.',
  },
  {
    status: 'Concluído',
    label: 'Concluído',
    hint: 'Atendimento finalizado com fotos e assinaturas confirmadas por técnico, cliente e administrador.',
  },
  {
    status: 'Cancelado',
    label: 'Canceladas',
    hint: 'Canceladas pelo cliente, pelo administrador ou pelo técnico por ausência do cliente no imóvel.',
  },
];

const MAX_REQUEST_MEDIA = 3;
const MAX_VIDEO_BYTES = 500 * 1024 * 1024;

interface PendingRequestMedia extends ServiceRequestMedia {
  file?: File;
}

function revokePendingMedia(items: PendingRequestMedia[]) {
  for (const item of items) {
    if (item.file && item.dataUrl.startsWith('blob:')) {
      URL.revokeObjectURL(item.dataUrl);
    }
  }
}

async function compressRequestImage(file: File): Promise<string> {
  return compressImageToDataUrl(file, { maxDimension: 1280, quality: 0.75 });
}

interface CatalogAndRequestsViewProps {
  userRole: UserRole;
  currentUser: UserPublic;
  catalog: ServiceCatalogItem[];
  serviceRequests: ServiceRequest[];
  inspections: Inspection[];
  appointments?: Appointment[];
  reviews?: ServiceReview[];
  users?: UserPublic[];
  employees: UserPublic[];
  planPricingConfig?: GlobalPlanPricingConfig;
  onOpenInspection?: (inspectionId: string) => void;
  onOpenReviews?: () => void;
  onRefresh: () => Promise<void>;
  initialSubTab?: 'catalog' | 'requests';
  initialSubTabSeq?: number;
}

export const CatalogAndRequestsView: React.FC<CatalogAndRequestsViewProps> = ({
  userRole,
  currentUser,
  catalog,
  serviceRequests,
  inspections,
  appointments = [],
  reviews = [],
  users = [],
  employees,
  planPricingConfig,
  onOpenInspection,
  onOpenReviews,
  onRefresh,
  initialSubTab = 'catalog',
  initialSubTabSeq = 0,
}) => {
  const isAdmin = userRole === 'admin';
  const isEmployee = userRole === 'employee';
  const isStaff = isAdmin || isEmployee;
  const creditsUnlocked = isUserCreditsActive(currentUser);
  const supportWhatsappNumber =
    (planPricingConfig?.supportWhatsapp || SUPPORT_WHATSAPP_NUMBER).trim() ||
    SUPPORT_WHATSAPP_NUMBER;
  const [subTab, setSubTab] = useState<'catalog' | 'requests'>(initialSubTab);

  useEffect(() => {
    if (initialSubTabSeq > 0) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab, initialSubTabSeq]);
  const [categoryFilter, setCategoryFilter] = useState<'Todas' | ServiceCategory>('Todas');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedCatalogIds, setExpandedCatalogIds] = useState<Set<string>>(() => new Set());
  const [expandedRequestIds, setExpandedRequestIds] = useState<Set<string>>(() => new Set());

  const toggleCatalogCard = (id: string) => {
    setExpandedCatalogIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleRequestCard = (id: string) => {
    setExpandedRequestIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Client request modal
  const [requestService, setRequestService] = useState<ServiceCatalogItem | null>(null);
  const [urgency, setUrgency] = useState<ServiceRequestUrgency>('Normal');
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [requestNotes, setRequestNotes] = useState('');
  const [requestMedia, setRequestMedia] = useState<PendingRequestMedia[]>([]);
  const [lightboxMedia, setLightboxMedia] = useState<ServiceRequestMedia | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  // Admin approve & schedule modal
  const [schedulingReq, setSchedulingReq] = useState<ServiceRequest | null>(null);
  const [schedDate, setSchedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [schedTime, setSchedTime] = useState('14:00');
  const [schedDurationMinutes, setSchedDurationMinutes] = useState<string>('60');
  const [schedEmployeeIds, setSchedEmployeeIds] = useState<string[]>([]);
  const [schedSignatureEmployeeId, setSchedSignatureEmployeeId] = useState<string>('');
  const [schedNotes, setSchedNotes] = useState('');

  // Filtro de status dentro da aba Solicitações
  const [requestStatusFilter, setRequestStatusFilter] = useState<ServiceRequestStatus>(() => {
    if (serviceRequests.some((r) => r.status === 'Solicitado')) return 'Solicitado';
    if (serviceRequests.some((r) => r.status === 'Agendado')) return 'Agendado';
    if (serviceRequests.some((r) => r.status === 'Em Andamento')) return 'Em Andamento';
    return 'Solicitado';
  });

  // Cancel confirmation modals (Admin signature, Client signature, WhatsApp evidence fallback, Client 20-min employee no-show, Renewal)
  const [nowMs, setNowMs] = useState(() => Date.now());
  const clientEmergenciesRemaining = !isStaff
    ? Math.max(0, currentUser.emergenciesLimitMonth - currentUser.emergenciesUsedMonth)
    : 0;
  const clientHasAvailableEmergency = Boolean(
    !isStaff && isUserCreditsActive(currentUser) && clientEmergenciesRemaining > 0,
  );
  const autoExpiredRefreshIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const newlyExpired = serviceRequests.filter((req) => {
      if (req.status !== 'Agendado') return false;
      const linkedApt =
        (req.appointmentId
          ? appointments.find((a) => a.id === req.appointmentId)
          : undefined) ?? appointments.find((a) => a.serviceRequestId === req.id);
      if (
        (req.arrivalCheckinEmployeeSignature && req.arrivalCheckinPhoto) ||
        req.arrivalPending ||
        req.arrivalEmployeeSignature ||
        req.arrivalClientSignature ||
        (linkedApt?.arrivalCheckinEmployeeSignature && linkedApt?.arrivalCheckinPhoto) ||
        linkedApt?.arrivalPending ||
        linkedApt?.arrivalEmployeeSignature ||
        linkedApt?.arrivalClientSignature
      ) {
        return false;
      }
      if (autoExpiredRefreshIdsRef.current.has(req.id)) return false;
      const schedDate = req.scheduledDate || linkedApt?.date;
      const schedTime = req.scheduledTime || linkedApt?.time;
      return getEmployeeArrivalWindowInfo(schedDate, schedTime, nowMs).phase === 'expired';
    });
    if (newlyExpired.length === 0) return;
    for (const req of newlyExpired) {
      autoExpiredRefreshIdsRef.current.add(req.id);
    }
    void onRefresh();
  }, [serviceRequests, appointments, nowMs, onRefresh]);

  const [cancellingReq, setCancellingReq] = useState<ServiceRequest | null>(null);
  const [cancellingReasonMode, setCancellingReasonMode] = useState<
    'default' | 'client_absent' | 'client_declined'
  >('default');
  const [adminCancelReason, setAdminCancelReason] = useState('');
  const [employeeCancelNotes, setEmployeeCancelNotes] = useState('');
  const [cancelDoorPhoto, setCancelDoorPhoto] = useState<ServiceRequestMedia | null>(null);
  const [showCancelDoorCamera, setShowCancelDoorCamera] = useState(false);
  const [clientSigningCancelReq, setClientSigningCancelReq] =
    useState<ServiceRequest | null>(null);
  const [finalizeNoSignReq, setFinalizeNoSignReq] = useState<ServiceRequest | null>(null);
  const [finalizeNoSignNotes, setFinalizeNoSignNotes] = useState('');
  const [clientNoShowCancelReq, setClientNoShowCancelReq] =
    useState<ServiceRequest | null>(null);
  const [noShowCancelNotes, setNoShowCancelNotes] = useState('');
  const [postponingReq, setPostponingReq] = useState<ServiceRequest | null>(null);
  const [postponeNotes, setPostponeNotes] = useState('');
  const [renewingReq, setRenewingReq] = useState<ServiceRequest | null>(null);
  const [renewNotes, setRenewNotes] = useState('');

  // Etapa 1 (Cheguei no Local) e Etapa 2 (Fui Recebido no Local)
  const [checkinReq, setCheckinReq] = useState<ServiceRequest | null>(null);
  const [checkinPhoto, setCheckinPhoto] = useState<ServiceRequestMedia | null>(null);
  const [showCheckinCamera, setShowCheckinCamera] = useState(false);
  const [startingArrivalReq, setStartingArrivalReq] =
    useState<ServiceRequest | null>(null);
  const [clientConfirmingArrivalReq, setClientConfirmingArrivalReq] =
    useState<ServiceRequest | null>(null);

  // Client review modal for concluded service request
  const [reviewingReq, setReviewingReq] = useState<ServiceRequest | null>(null);
  const [requestCameraOpen, setRequestCameraOpen] = useState(false);

  // Admin: Add / Edit Duration / Delete catalog service
  const [showAddServiceModal, setShowAddServiceModal] = useState(false);
  const [newSrvName, setNewSrvName] = useState('');
  const [newSrvCategory, setNewSrvCategory] = useState<ServiceCategory>('Elétrica');
  const [newSrvDuration, setNewSrvDuration] = useState<string>('60');
  const [newSrvDescription, setNewSrvDescription] = useState('');
  const [newSrvPlans, setNewSrvPlans] = useState<PlanTier[]>([
    'basico',
    'comfort',
    'corporativo',
  ]);
  const [savingNewService, setSavingNewService] = useState(false);
  const [durationDrafts, setDurationDrafts] = useState<Record<string, string>>({});
  const [savingDurationId, setSavingDurationId] = useState<string | null>(null);
  const [deletingService, setDeletingService] = useState<ServiceCatalogItem | null>(null);
  const [deletingServiceBusy, setDeletingServiceBusy] = useState(false);

  const getRequestSchedule = (
    req: ServiceRequest,
  ): { date?: string; time?: string; durationMinutes: number } => {
    const apt =
      (req.appointmentId
        ? appointments.find((a) => a.id === req.appointmentId)
        : undefined) ?? appointments.find((a) => a.serviceRequestId === req.id);
    const catItem = catalog.find((c) => c.id === req.serviceId);
    return {
      date: req.scheduledDate || apt?.date,
      time: req.scheduledTime || apt?.time,
      durationMinutes:
        req.durationMinutes ||
        apt?.durationMinutes ||
        catItem?.durationMinutes ||
        DEFAULT_SERVICE_DURATION_MINUTES,
    };
  };

  const renderSavedSignatureBox = (label: string, sig?: InspectionSignature | null) => {
    if (!sig) return null;
    return (
      <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-2.5 space-y-1">
        <p className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
          {label}
        </p>
        {sig.mode === 'draw' ? (
          <img
            src={sig.data}
            alt={label}
            className="h-12 w-auto max-w-full rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1 object-contain"
          />
        ) : (
          <p className="rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 font-serif italic text-sm text-[#161918] dark:text-[#F8FAF9]">
            {sig.data}
          </p>
        )}
        <p className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
          <strong className="text-[#262B29] dark:text-[#D5DDD9]">{sig.signerName}</strong> ·{' '}
          <span className="font-mono-num">{formatDateTimeBR(sig.signedAt)}</span>
        </p>
      </div>
    );
  };

  const buildClientSignReminderWhatsappUrl = (req: ServiceRequest): string | null => {
    if (!isAdmin) return null;
    const client = users.find((u) => u.id === req.clientId);
    const digits = (client?.whatsapp || '').replace(/\D/g, '');
    if (!digits) return null;
    const sched = getRequestSchedule(req);
    const schedText =
      sched.date && sched.time
        ? `${formatDateBR(sched.date)} às ${sched.time}`
        : 'horário agendado';
    const text = [
      `Olá, ${req.clientName}! Tudo bem?`,
      `Já assinamos no sistema o termo de cancelamento do serviço "${req.serviceName}"${req.roomName ? ` (${req.roomName})` : ''} (${schedText}).`,
      `Por favor, acesse o aplicativo Fabik Premium em "Catálogo & Chamados → Solicitações" e registre sua assinatura digital para confirmar o cancelamento.`,
    ].join('\n');
    return toWhatsappBusinessHref(client!.whatsapp, text);
  };

  const handleCaptureCheckinPhoto = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const uploadedAt = new Date().toISOString();
    const photoId = `checkin-req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const dataUrl = await saveMediaBlob(photoId, file, undefined, uploadedAt);
    setCheckinPhoto({
      id: photoId,
      type: 'image',
      dataUrl,
      name: `Chegada no Local (${file.name})`,
      sizeBytes: file.size,
      uploadedAt,
    });
    setError(null);
  };

  const handleCheckinRequestArrival = async (
    req: ServiceRequest,
    employeeSignature: InspectionSignature,
  ) => {
    const sched = getRequestSchedule(req);
    const win = getEmployeeArrivalWindowInfo(sched.date, sched.time);
    if (!win.canConfirm) {
      if (win.phase === 'before_window') {
        setError(
          `O registro "Cheguei no Local" só libera ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} minutos antes do horário agendado (às ${win.windowStartFormatted}) e encerra ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} minutos depois (às ${win.windowEndFormatted}).`,
        );
      } else if (win.phase === 'expired') {
        setError(
          `O prazo para registrar "Cheguei no Local" encerrou às ${win.windowEndFormatted} (15 minutos após o horário agendado). A solicitação foi cancelada automaticamente.`,
        );
        setCheckinReq(null);
        setCheckinPhoto(null);
        await onRefresh();
      } else {
        setError('Horário do agendamento inválido para registrar "Cheguei no Local".');
      }
      return;
    }
    if (!checkinPhoto) {
      setError('Tire uma foto ao vivo pela câmera no local antes de assinar "Cheguei no Local".');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch<{ request: ServiceRequest }>(
        `/api/service-requests/${req.id}/checkin`,
        {
          method: 'POST',
          body: JSON.stringify({
            photo: checkinPhoto,
            employeeSignature,
          }),
        },
      );
      await onRefresh();
      setCheckinReq(null);
      setCheckinPhoto(null);
      setFeedback(
        `"Cheguei no Local" registrado com foto ao vivo e sua assinatura! Agora o botão "Fui Recebido no Local" foi liberado para quando o responsável receber você.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar "Cheguei no Local".');
      await onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartRequestArrival = async (
    req: ServiceRequest,
    employeeSignature: InspectionSignature,
  ) => {
    const linkedApt =
      (req.appointmentId
        ? appointments.find((a) => a.id === req.appointmentId)
        : undefined) ?? appointments.find((a) => a.serviceRequestId === req.id);
    const hasCheckin = Boolean(
      (req.arrivalCheckinEmployeeSignature && req.arrivalCheckinPhoto) ||
        (linkedApt?.arrivalCheckinEmployeeSignature && linkedApt?.arrivalCheckinPhoto),
    );
    if (!hasCheckin) {
      setError(
        'Registre primeiro o botão "Cheguei no Local" (foto tirada na hora + assinatura do funcionário) para liberar "Fui Recebido no Local".',
      );
      return;
    }
    const sched = getRequestSchedule(req);
    const win = getEmployeeArrivalWindowInfo(sched.date, sched.time);
    if (!win.canConfirm) {
      if (win.phase === 'before_window') {
        setError(
          `A confirmação "Fui Recebido no Local" só libera ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} minutos antes do horário agendado (às ${win.windowStartFormatted}) e encerra ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} minutos depois (às ${win.windowEndFormatted}).`,
        );
      } else if (win.phase === 'expired') {
        setError(
          `O prazo de ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} min após o horário agendado encerrou às ${win.windowEndFormatted}. Se ninguém atendeu, utilize "Cancelar Atendimento".`,
        );
        setStartingArrivalReq(null);
        await onRefresh();
      } else {
        setError(
          'Horário do agendamento inválido para confirmar "Fui Recebido no Local".',
        );
      }
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch<{ request: ServiceRequest }>(
        `/api/service-requests/${req.id}/start`,
        {
          method: 'POST',
          body: JSON.stringify({ employeeSignature }),
        },
      );
      await onRefresh();
      setStartingArrivalReq(null);
      setFeedback(
        `Recebimento registrado e assinado! O cliente "${req.clientName}" recebeu no aplicativo dele para assinar confirmando que recebeu você no local.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao confirmar "Fui Recebido no Local".');
      await onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleClientConfirmArrival = async (clientSignature: InspectionSignature) => {
    if (!clientConfirmingArrivalReq) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch<{ request: ServiceRequest }>(
        `/api/service-requests/${clientConfirmingArrivalReq.id}/confirm-arrival`,
        {
          method: 'POST',
          body: JSON.stringify({ clientSignature }),
        },
      );
      await onRefresh();
      setRequestStatusFilter('Em Andamento');
      setFeedback(
        `Recebimento confirmado com sua assinatura e a do técnico! O atendimento "${clientConfirmingArrivalReq.serviceName}" agora está Em Andamento.`,
      );
      setClientConfirmingArrivalReq(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao assinar confirmação de chegada do funcionário.',
      );
    } finally {
      setSubmitting(false);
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
      name: `Comprovação no Local (${file.name})`,
      sizeBytes: file.size,
      uploadedAt,
    });
    setError(null);
  };

  const handleConfirmCancelRequest = async (signatureArg?: InspectionSignature) => {
    if (!cancellingReq) return;
    setError(null);
    const isEmployeeFieldCancel =
      cancellingReasonMode === 'client_absent' ||
      cancellingReasonMode === 'client_declined';

    if (isEmployeeFieldCancel) {
      if (employeeCancelNotes.trim().length < 5) {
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
      if (!signatureArg) {
        setError('Assinatura digital do funcionário obrigatória.');
        return;
      }
    }
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {};
      if (isEmployeeFieldCancel) {
        payload.reasonType = cancellingReasonMode;
        payload.reason = employeeCancelNotes.trim();
        payload.photo = cancelDoorPhoto;
        payload.signature = signatureArg;
      } else if (signatureArg) {
        payload.adminSignature = signatureArg;
        if (adminCancelReason.trim()) {
          payload.reason = adminCancelReason.trim();
        }
      }

      const res = await apiFetch<{ request: ServiceRequest }>(
        `/api/service-requests/${cancellingReq.id}/cancel`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
      await onRefresh();
      const updated = res.request;
      if (updated.cancellationPending) {
        setFeedback(
          updated.cancellationRequiresEmployeeSignature
            ? `Sua assinatura de cancelamento para "${cancellingReq.serviceName}" foi registrada! Aguardando o cliente e o funcionário no local assinarem no aplicativo (caso necessário, você poderá concluir usando as provas do WhatsApp Business).`
            : `Sua assinatura de cancelamento para "${cancellingReq.serviceName}" foi registrada! Aguardando o cliente assinar no aplicativo dele para confirmar (caso não assine, você poderá concluir usando as provas do WhatsApp Business).`,
        );
      } else {
        setRequestStatusFilter('Cancelado');
        if (isEmployeeFieldCancel) {
          setFeedback(
            `Atendimento "${cancellingReq.serviceName}" cancelado com foto ao vivo, justificativa e assinatura! Cliente e Administrador foram notificados (crédito preservado).`,
          );
        } else {
          setFeedback(
            `Solicitação "${cancellingReq.serviceName}" cancelada com sucesso e cômodo liberado (sem perda de crédito).`,
          );
        }
      }
      setCancellingReq(null);
      setCancellingReasonMode('default');
      setAdminCancelReason('');
      setEmployeeCancelNotes('');
      setCancelDoorPhoto(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cancelar solicitação.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClientConfirmCancelSignature = async (sig: InspectionSignature) => {
    if (!clientSigningCancelReq) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ finalized?: boolean; request: ServiceRequest }>(
        `/api/service-requests/${clientSigningCancelReq.id}/confirm-cancellation`,
        {
          method: 'POST',
          body: JSON.stringify(
            isEmployee
              ? { employeeSignature: sig, signature: sig }
              : { clientSignature: sig, signature: sig },
          ),
        },
      );
      await onRefresh();
      if (res.finalized || res.request?.status === 'Cancelado') {
        setRequestStatusFilter('Cancelado');
      }
      if (isEmployee) {
        setFeedback(
          res.finalized
            ? `Cancelamento de "${clientSigningCancelReq.serviceName}" assinado e concluído com todas as assinaturas!`
            : `Sua assinatura de funcionário no cancelamento de "${clientSigningCancelReq.serviceName}" foi registrada! Aguardando o cliente assinar no aplicativo dele.`,
        );
      } else {
        setFeedback(
          res.finalized
            ? clientSigningCancelReq.urgency === 'Emergência'
              ? `Cancelamento de "${clientSigningCancelReq.serviceName}" assinado e confirmado! Seu crédito de emergência foi preservado.`
              : `Cancelamento de "${clientSigningCancelReq.serviceName}" assinado e confirmado! Seu crédito foi preservado.`
            : `Sua assinatura de cancelamento para "${clientSigningCancelReq.serviceName}" foi registrada! Aguardando o funcionário no local registrar a assinatura dele.`,
        );
      }
      setClientSigningCancelReq(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao assinar confirmação do cancelamento.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinalizeWithoutClientSignature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finalizeNoSignReq) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch<{ request: ServiceRequest }>(
        `/api/service-requests/${finalizeNoSignReq.id}/finalize-cancellation-without-client`,
        {
          method: 'POST',
          body: JSON.stringify({
            reason: finalizeNoSignNotes.trim() || undefined,
          }),
        },
      );
      await onRefresh();
      setRequestStatusFilter('Cancelado');
      setFeedback(
        `Cancelamento de "${finalizeNoSignReq.serviceName}" concluído com sua assinatura e comprovação via WhatsApp Business (crédito do cliente preservado).`,
      );
      setFinalizeNoSignReq(null);
      setFinalizeNoSignNotes('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao concluir cancelamento com provas do WhatsApp.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleClientPostponeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postponingReq) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        withinFreeWindow: boolean;
        creditLost: boolean;
        newRequest: ServiceRequest | null;
      }>(`/api/service-requests/${postponingReq.id}/postpone`, {
        method: 'POST',
        body: JSON.stringify({
          notes: postponeNotes.trim() || undefined,
        }),
      });
      await onRefresh();
      setRequestStatusFilter(res.newRequest ? 'Solicitado' : 'Cancelado');
      setFeedback(
        postponingReq.urgency === 'Emergência'
          ? `Agendamento de emergência "${postponingReq.serviceName}" adiado sem perda de crédito! O Administrador já recebeu o pedido para remarcar.`
          : `Agendamento de "${postponingReq.serviceName}" adiado sem perda de crédito! O Administrador já recebeu o pedido para remarcar.`,
      );
      setPostponingReq(null);
      setPostponeNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao adiar solicitação.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClientNoShowCancel = async (clientSignature: InspectionSignature) => {
    if (!clientNoShowCancelReq) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch<{ request: ServiceRequest }>(
        `/api/service-requests/${clientNoShowCancelReq.id}/cancel-employee-noshow`,
        {
          method: 'POST',
          body: JSON.stringify({
            clientSignature,
            notes: noShowCancelNotes.trim() || undefined,
          }),
        },
      );
      await onRefresh();
      setRequestStatusFilter('Cancelado');
      setFeedback(
        `Cancelamento de "${clientNoShowCancelReq.serviceName}" assinado! Como o funcionário não assinou após ${EMPLOYEE_NOSHOW_MINUTES} minutos, seu crédito foi devolvido e você pode clicar em "Renovar Agendamento".`,
      );
      setClientNoShowCancelReq(null);
      setNoShowCancelNotes('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao assinar cancelamento por ausência do funcionário.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRenewCancelledRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewingReq) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch<{ request: ServiceRequest }>(
        `/api/service-requests/${renewingReq.id}/renew`,
        {
          method: 'POST',
          body: JSON.stringify({
            notes: renewNotes.trim() || undefined,
          }),
        },
      );
      await onRefresh();
      setRequestStatusFilter('Solicitado');
      setFeedback(
        `Agendamento de "${renewingReq.serviceName}" renovado sem perda de crédito! A nova solicitação já foi enviada para o Administrador definir a nova data e horário.`,
      );
      setRenewingReq(null);
      setRenewNotes('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao renovar agendamento cancelado.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const initialInspection =
    inspections.find(
      (i) =>
        i.clientId === currentUser.id &&
        i.category === 'Vistoria Inicial' &&
        i.status === 'Assinada',
    ) ??
    inspections.find(
      (i) => i.clientId === currentUser.id && i.category === 'Vistoria Inicial',
    );
  const selectableRooms = getInspectionSelectableRooms(
    initialInspection,
    planPricingConfig,
  );
  const currentCycle =
    currentUser.currentCycleMonth || new Date().toISOString().slice(0, 7);

  const getRoomRequests = (roomId?: string, roomName?: string) => {
    const normalized = (roomName || '').trim().toLowerCase();
    return serviceRequests.filter((r) => {
      if (r.clientId !== currentUser.id || r.status === 'Cancelado') return false;
      const reqCycle = r.cycleMonth || r.createdAt.slice(0, 7);
      const isOpenOrCurrentCycle =
        r.status === 'Solicitado' ||
        r.status === 'Agendado' ||
        r.status === 'Em Andamento' ||
        reqCycle === currentCycle;
      if (!isOpenOrCurrentCycle) return false;
      if (roomId && r.roomId && r.roomId === roomId) return true;
      return normalized.length > 0 && (r.roomName || '').trim().toLowerCase() === normalized;
    });
  };

  const selectedRoomObj = selectableRooms.find((r) => r.id === selectedRoomId) || null;

  const filteredCatalog = catalog.filter((item) => {
    const matchesCategory = categoryFilter === 'Todas' || item.category === categoryFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      item.name.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });

  const handleTogglePlanForService = async (
    item: ServiceCatalogItem,
    tier: PlanTier,
  ) => {
    setError(null);
    const has = item.allowedPlans.includes(tier);
    const nextPlans = has
      ? item.allowedPlans.filter((p) => p !== tier)
      : [...item.allowedPlans, tier];
    try {
      await apiFetch(`/api/admin/catalog/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ allowedPlans: nextPlans }),
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar serviço.');
    }
  };

  const toggleNewServicePlan = (tier: PlanTier) => {
    setNewSrvPlans((prev) =>
      prev.includes(tier) ? prev.filter((p) => p !== tier) : [...prev, tier],
    );
  };

  const handleCreateCatalogService = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (!newSrvName.trim() || !newSrvDescription.trim()) {
      setError('Preencha o nome e a descrição do serviço.');
      return;
    }
    if (newSrvPlans.length === 0) {
      setError('Selecione pelo menos 1 plano com acesso a este serviço.');
      return;
    }
    const parsedDur = Number(newSrvDuration);
    if (!Number.isFinite(parsedDur) || parsedDur < 15 || parsedDur > 1440) {
      setError('Informe uma duração válida entre 15 e 1440 minutos.');
      return;
    }
    setSavingNewService(true);
    try {
      const created = await apiFetch<ServiceCatalogItem>('/api/admin/catalog', {
        method: 'POST',
        body: JSON.stringify({
          name: newSrvName.trim(),
          category: newSrvCategory,
          description: newSrvDescription.trim(),
          durationMinutes: Math.round(parsedDur),
          allowedPlans: newSrvPlans,
        }),
      });
      await onRefresh();
      setShowAddServiceModal(false);
      setNewSrvName('');
      setNewSrvDescription('');
      setNewSrvCategory('Elétrica');
      setNewSrvDuration('60');
      setNewSrvPlans(['basico', 'comfort', 'corporativo']);
      setFeedback(
        `Serviço "${created.name}" (${formatDurationMinutes(created.durationMinutes)}) adicionado ao catálogo com sucesso!`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao adicionar serviço ao catálogo.');
    } finally {
      setSavingNewService(false);
    }
  };

  const handleSaveCatalogDuration = async (item: ServiceCatalogItem) => {
    const rawVal =
      durationDrafts[item.id] ??
      String(item.durationMinutes ?? DEFAULT_SERVICE_DURATION_MINUTES);
    const parsedDur = Number(rawVal);
    setError(null);
    setFeedback(null);
    if (!Number.isFinite(parsedDur) || parsedDur < 15 || parsedDur > 1440) {
      setError('Informe uma duração válida entre 15 e 1440 minutos.');
      return;
    }
    setSavingDurationId(item.id);
    try {
      const rounded = Math.round(parsedDur);
      await apiFetch(`/api/admin/catalog/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ durationMinutes: rounded }),
      });
      setDurationDrafts((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      await onRefresh();
      setFeedback(
        `Duração do serviço "${item.name}" atualizada para ${formatDurationMinutes(rounded)} (${rounded} min).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar duração do serviço.');
    } finally {
      setSavingDurationId(null);
    }
  };

  const handleDeleteCatalogService = async () => {
    if (!deletingService) return;
    setError(null);
    setFeedback(null);
    setDeletingServiceBusy(true);
    try {
      await apiFetch(`/api/admin/catalog/${deletingService.id}`, {
        method: 'DELETE',
      });
      const removedName = deletingService.name;
      setDeletingService(null);
      await onRefresh();
      setFeedback(`Serviço "${removedName}" excluído do catálogo.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir serviço do catálogo.');
    } finally {
      setDeletingServiceBusy(false);
    }
  };

  const handleTogglePinService = async (item: ServiceCatalogItem) => {
    setError(null);
    setFeedback(null);
    const nextPinned = !item.pinned;
    try {
      await apiFetch(`/api/admin/catalog/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ pinned: nextPinned }),
      });
      await onRefresh();
      setFeedback(
        nextPinned
          ? `Serviço "${item.name}" fixado! A exclusão está bloqueada para evitar remoção acidental.`
          : `Serviço "${item.name}" desafixado. Exclusão liberada novamente.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao fixar/desafixar serviço.');
    }
  };

  const closeClientRequestModal = () => {
    revokePendingMedia(requestMedia);
    setRequestMedia([]);
    setRequestService(null);
  };

  const openClientRequestModal = (item: ServiceCatalogItem) => {
    const defaultRoom =
      selectableRooms.find((r) => getRoomRequests(r.id, r.name).length === 0) ??
      selectableRooms[0];
    revokePendingMedia(requestMedia);
    setRequestService(item);
    setUrgency('Normal');
    setSelectedRoomId(defaultRoom ? defaultRoom.id : '');
    setRequestNotes('');
    setRequestMedia([]);
    setError(null);
  };

  const handleRequestMediaUpload = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    const remainingSlots = MAX_REQUEST_MEDIA - requestMedia.length;
    if (remainingSlots <= 0) {
      setError(`Limite máximo de ${MAX_REQUEST_MEDIA} mídias (fotos e vídeos) atingido.`);
      return;
    }
    const chosen = Array.from(files).slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      setError(`Apenas as primeiras ${remainingSlots} mídia(s) foram adicionadas (limite de ${MAX_REQUEST_MEDIA}).`);
    }
    try {
      const added: PendingRequestMedia[] = [];
      for (const file of chosen) {
        const lowerName = file.name.toLowerCase();
        const isVideoFile =
          file.type.startsWith('video/') ||
          /\.(mp4|mov|webm|mkv|avi|m4v|3gp|wmv|mpeg|mpg)$/.test(lowerName);
        const isImageFile =
          file.type.startsWith('image/') ||
          /\.(jpg|jpeg|png|webp|gif|heic|heif|bmp)$/.test(lowerName);

        if (isVideoFile) {
          if (file.size > MAX_VIDEO_BYTES) {
            throw new Error(
              `O vídeo "${file.name}" (${formatBytesCompact(file.size)}) excede o limite de 500 MB por arquivo.`,
            );
          }
          const previewUrl = URL.createObjectURL(file);
          added.push({
            id: `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            type: 'video',
            dataUrl: previewUrl,
            file,
            name: file.name,
            sizeBytes: file.size,
          });
        } else if (isImageFile) {
          const dataUrl = await compressRequestImage(file);
          added.push({
            id: `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            type: 'image',
            dataUrl,
            name: file.name,
            sizeBytes: file.size,
          });
        } else {
          setError(`Formato não suportado (${file.name}). Envie apenas fotos ou vídeos.`);
        }
      }
      if (added.length > 0) {
        setRequestMedia((prev) => [...prev, ...added].slice(0, MAX_REQUEST_MEDIA));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao anexar mídia.');
    }
  };

  const handleClientRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestService) return;
    setError(null);
    if (!selectedRoomObj) {
      setError('Escolha em qual cômodo da sua Vistoria Inicial o serviço deve ser feito.');
      return;
    }

    setSubmitting(true);
    setUploadProgress(null);
    try {
      const preparedMedia: ServiceRequestMedia[] = [];
      const fileItems = requestMedia.filter((m) => Boolean(m.file));
      let fileIdx = 0;

      for (const item of requestMedia) {
        if (item.file) {
          const currentIdx = fileIdx;
          fileIdx += 1;
          const uploadedAt = new Date().toISOString();
          await saveMediaBlob(
            item.id,
            item.file,
            (pct) => {
              const overall = Math.round(
                ((currentIdx + pct / 100) / Math.max(1, fileItems.length)) * 100,
              );
              setUploadProgress(overall);
            },
            uploadedAt,
          );
          preparedMedia.push({
            id: item.id,
            type: item.type,
            dataUrl: makeIdbMediaRef(item.id),
            name: item.name,
            sizeBytes: item.sizeBytes,
            uploadedAt,
          });
        } else {
          preparedMedia.push({
            id: item.id,
            type: item.type,
            dataUrl: item.dataUrl,
            name: item.name,
            sizeBytes: item.sizeBytes,
            uploadedAt: new Date().toISOString(),
          });
        }
      }

      await apiFetch('/api/service-requests', {
        method: 'POST',
        body: JSON.stringify({
          serviceId: requestService.id,
          urgency,
          roomId: selectedRoomObj.id,
          roomName: selectedRoomObj.name,
          notes: requestNotes,
          media: preparedMedia,
        }),
      });
      await onRefresh();
      setFeedback(
        `Solicitação "${requestService.name}" para o cômodo "${selectedRoomObj.name}" (${urgency}) enviada! Nossa equipe irá aprovar, definir os funcionários e gerar a Vistoria de Serviço.`,
      );
      revokePendingMedia(requestMedia);
      setRequestService(null);
      setRequestNotes('');
      setRequestMedia([]);
      setSelectedRoomId('');
      setRequestStatusFilter('Solicitado');
      setSubTab('requests');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar solicitação.');
    } finally {
      setSubmitting(false);
      setUploadProgress(null);
    }
  };

  const toggleSchedEmployee = (empId: string) => {
    setSchedEmployeeIds((prev) => {
      const next = prev.includes(empId)
        ? prev.filter((id) => id !== empId)
        : [...prev, empId];
      setSchedSignatureEmployeeId((currSig) => {
        if (next.length === 0) return '';
        if (next.length === 1) return next[0];
        return currSig && next.includes(currSig) ? currSig : next[0];
      });
      return next;
    });
  };

  const handleAdminScheduleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedulingReq) return;
    setError(null);
    if (employees.length > 0 && schedEmployeeIds.length === 0) {
      setError(
        'Selecione pelo menos 1 funcionário que irá executar o serviço e a Vistoria de Serviço.',
      );
      return;
    }
    const parsedDur = Number(schedDurationMinutes);
    if (!Number.isFinite(parsedDur) || parsedDur < 15 || parsedDur > 1440) {
      setError('Informe uma duração válida entre 15 e 1440 minutos.');
      return;
    }
    setSubmitting(true);
    try {
      const roundedDur = Math.round(parsedDur);
      await apiFetch(`/api/admin/service-requests/${schedulingReq.id}/schedule`, {
        method: 'POST',
        body: JSON.stringify({
          date: schedDate,
          time: schedTime,
          durationMinutes: roundedDur,
          assignedEmployeeIds: schedEmployeeIds,
          signatureEmployeeId:
            schedSignatureEmployeeId || schedEmployeeIds[0] || '',
          notes: schedNotes,
        }),
      });
      await onRefresh();
      setFeedback(
        `Solicitação aprovada, agendada para ${schedDate.split('-').reverse().join('/')} às ${formatTimeRangeWithDuration(schedTime, roundedDur)} na agenda do cliente, técnico e administrador, com Vistoria de Serviço coligada criada!`,
      );
      setRequestStatusFilter('Agendado');
      setSchedulingReq(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao agendar solicitação.');
    } finally {
      setSubmitting(false);
    }
  };

  const pendingCount = serviceRequests.filter((r) => r.status === 'Solicitado').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
            {isAdmin
              ? 'Catálogo de Serviços e Solicitações'
              : isEmployee
                ? 'Catálogo Técnico e Fila de Chamados'
                : 'Catálogo do Plano e Chamados'}
          </h2>
          <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
            {isAdmin
              ? 'Gerencie os serviços disponíveis por plano, aprove chamados escolhendo a equipe/assinante e gere a Vistoria de Serviço.'
              : isEmployee
                ? 'Consulte os serviços cobertos por plano e acompanhe os chamados com Vistoria de Serviço.'
                : 'Escolha o serviço e o cômodo cadastrado onde ele será realizado. Após aprovação, acompanhe a Vistoria de Serviço.'}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-[#EEF2F0] dark:bg-[#262B29] p-1 self-start">
          <button
            type="button"
            onClick={() => setSubTab('catalog')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
              subTab === 'catalog'
                ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
            }`}
          >
            Catálogo ({catalog.length} Serviços)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('requests')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
              subTab === 'requests'
                ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
            }`}
          >
            Solicitações ({serviceRequests.length})
            {pendingCount > 0 && (
              <span className="ml-1.5 rounded bg-[#161918] dark:bg-[#262B29] px-1.5 py-0.5 text-[10px] font-bold text-[#F8FAF9] border border-[#10B981]/60">
                {pendingCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300">
          {error}
        </div>
      )}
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

      {/* SUBTAB CATÁLOGO */}
      {subTab === 'catalog' && (
        <div className="space-y-4">
          {!isStaff && currentUser.status === 'Assinante Ativo' && !creditsUnlocked && (
            <div className="rounded-xl border-2 border-[#10B981] bg-amber-50 dark:bg-amber-950/35 px-4 py-3 text-xs sm:text-sm text-amber-950 dark:text-amber-100">
              <strong className="text-[#161918] dark:text-[#F8FAF9]">Créditos aguardando pagamento:</strong>{' '}
              pague o boleto do 1º mês (com 50% de desconto) na aba <strong>Meus Boletos</strong> para liberar seus {currentUser.servicesLimitMonth} créditos mensais e solicitar serviços.
            </div>
          )}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar serviço..."
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] py-2 pl-10 pr-3.5 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setShowAddServiceModal(true);
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10B981] px-4 py-2 text-xs sm:text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] shadow-sm hover:bg-[#059669] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Adicionar Serviço
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#EEF2F0] dark:bg-[#262B29] p-1">
              {(['Todas', ...SERVICE_CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                      : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredCatalog.map((item) => {
              const clientAllowed =
                !isStaff &&
                currentUser.planTier !== null &&
                item.allowedPlans.includes(currentUser.planTier);
              const isExpanded = expandedCatalogIds.has(item.id);

              if (!isExpanded) {
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleCatalogCard(item.id)}
                    className={`text-left rounded-xl border bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2 ${
                      item.pinned && isAdmin
                        ? 'border-[#161918] dark:border-[#10B981]/70 ring-1 ring-[#161918]/20'
                        : 'border-[#E2E7E4] dark:border-[#262B29]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#5C6561] dark:text-[#9CA6A1] truncate">
                          {item.category}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {item.pinned && isAdmin && (
                            <Pin className="h-3 w-3 text-[#161918] dark:text-[#F8FAF9]" />
                          )}
                          <span className="rounded bg-[#161918] dark:bg-[#262B29] px-1.5 py-0.5 text-[10px] font-bold text-[#F8FAF9] border border-[#10B981]/60">
                            Plano
                          </span>
                          <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A]" />
                        </div>
                      </div>
                      <h3 className="mt-1.5 font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] line-clamp-2">
                        {item.name}
                      </h3>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                      <span className="inline-flex items-center gap-1 font-mono-num font-semibold text-[#161918] dark:text-[#F8FAF9]">
                        <Clock className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                        {formatDurationMinutes(item.durationMinutes)}
                      </span>
                      <span className="truncate text-[10px]">
                        {item.allowedPlans
                          .map((p) => PLAN_META[p].label.replace('Plano ', ''))
                          .join(' · ')}
                      </span>
                    </div>
                  </button>
                );
              }

              return (
                <div
                  key={item.id}
                  className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 flex flex-col justify-between gap-4 transition shadow-sm"
                >
                  <div className="space-y-2">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => toggleCatalogCard(item.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleCatalogCard(item.id);
                        }
                      }}
                      className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer hover:opacity-85 transition"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-[#5C6561] dark:text-[#9CA6A1]">
                          {item.category}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-bold text-[#F8FAF9] border border-[#10B981]/60">
                          <Shield className="h-3 w-3" />
                          Serviço Exclusivo do Plano
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleTogglePinService(item);
                              }}
                              title={
                                item.pinned
                                  ? 'Serviço fixado (impede exclusão) — clique para desafixar'
                                  : 'Fixar serviço para impedir exclusão acidental'
                              }
                              aria-label={
                                item.pinned
                                  ? `Desafixar serviço ${item.name}`
                                  : `Fixar serviço ${item.name}`
                              }
                              className={`rounded-lg border p-1.5 transition cursor-pointer ${
                                item.pinned
                                  ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-[#10B981] hover:bg-[#262B29] dark:hover:bg-[#353D3A]'
                                  : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#5C6561] dark:text-[#9CA6A1] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                              }`}
                            >
                              <Pin className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(item.pinned)}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (item.pinned) return;
                                setError(null);
                                setDeletingService(item);
                              }}
                              title={
                                item.pinned
                                  ? 'Serviço fixado — desafixe primeiro para poder excluir'
                                  : 'Excluir serviço do catálogo'
                              }
                              aria-label={`Excluir serviço ${item.name}`}
                              className={`rounded-lg border p-1.5 transition ${
                                item.pinned
                                  ? 'border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] text-[#BCC7C2] dark:text-[#5C6561] cursor-not-allowed'
                                  : 'border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/35 text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/45 cursor-pointer'
                              }`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                          <ChevronUp className="h-3.5 w-3.5" />
                          Recolher
                        </span>
                      </div>
                    </div>

                    <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                      {item.name}
                    </h3>
                    <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2] leading-relaxed">
                      {item.description}
                    </p>
                    <div className="pt-1 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded bg-[#EEF2F0] dark:bg-[#262B29] border border-[#E2E7E4] dark:border-[#262B29] px-2 py-0.5 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                        <Clock className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                        Duração: {formatDurationMinutes(item.durationMinutes)}
                      </span>
                    </div>
                  </div>

                  {isAdmin ? (
                    <div className="pt-3 border-t border-[#EEF2F0] dark:border-[#262B29] space-y-3">
                      {(() => {
                        const savedDur =
                          item.durationMinutes ?? DEFAULT_SERVICE_DURATION_MINUTES;
                        const draftVal = durationDrafts[item.id] ?? String(savedDur);
                        const parsedDraft = Number(draftVal);
                        const isDirty =
                          Number.isFinite(parsedDraft) &&
                          Math.round(parsedDraft) !== savedDur;
                        return (
                          <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/90 dark:bg-[#262B29]/90 p-2.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor={`dur-${item.id}`}
                                className="text-[11px] font-semibold text-[#4B5450] dark:text-[#BCC7C2] flex items-center gap-1"
                              >
                                <Clock className="h-3 w-3 text-[#161918] dark:text-[#F8FAF9]" />
                                Tempo de duração (min):
                              </label>
                              <span className="text-[11px] font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                                {formatDurationMinutes(
                                  Number.isFinite(parsedDraft) && parsedDraft >= 15
                                    ? parsedDraft
                                    : savedDur,
                                )}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <input
                                id={`dur-${item.id}`}
                                type="number"
                                min={15}
                                max={1440}
                                step={15}
                                value={draftVal}
                                onChange={(e) =>
                                  setDurationDrafts((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value,
                                  }))
                                }
                                className="w-24 rounded-md border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1 text-xs font-mono-num text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={savingDurationId === item.id || !isDirty}
                                onClick={() => void handleSaveCatalogDuration(item)}
                                className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
                                  isDirty
                                    ? 'bg-[#10B981] text-[#161918] border border-[#059669] hover:bg-[#059669] hover:text-[#F8FAF9] cursor-pointer'
                                    : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#5C6561] dark:text-[#9CA6A1] cursor-default'
                                } disabled:opacity-60`}
                              >
                                {savingDurationId === item.id ? 'Salvando...' : 'Salvar'}
                              </button>
                            </div>
                          </div>
                        );
                      })()}

                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold text-[#5C6561] dark:text-[#9CA6A1]">
                          Planos com acesso a este serviço:
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {(['basico', 'comfort', 'corporativo'] as PlanTier[]).map((tier) => {
                            const enabled = item.allowedPlans.includes(tier);
                            return (
                              <button
                                key={tier}
                                type="button"
                                onClick={() => void handleTogglePlanForService(item, tier)}
                                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                                  enabled
                                    ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                                    : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#5C6561] dark:text-[#9CA6A1] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                                }`}
                              >
                                {enabled && <Check className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />}
                                {PLAN_META[tier].label.replace('Plano ', '')}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-[#EEF2F0] dark:border-[#262B29] flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                        {item.allowedPlans
                          .map((p) => PLAN_META[p].label.replace('Plano ', ''))
                          .join(' · ')}
                      </span>
                      {isEmployee ? (
                        <span className="text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9]">
                          Cobertura por plano
                        </span>
                      ) : currentUser.status === 'Assinante Ativo' &&
                        creditsUnlocked &&
                        clientAllowed ? (
                        <button
                          type="button"
                          onClick={() => openClientRequestModal(item)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] whitespace-nowrap cursor-pointer"
                        >
                          <Wrench className="h-3.5 w-3.5" />
                          Solicitar
                        </button>
                      ) : (
                        <span className="text-[11px] font-semibold text-[#747E7A] dark:text-[#747E7A]">
                          {currentUser.status !== 'Assinante Ativo'
                            ? 'Ative um plano para solicitar'
                            : !creditsUnlocked
                              ? 'Pague o 1º boleto para liberar'
                              : 'Disponível em plano superior'}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUBTAB SOLICITAÇÕES */}
      {subTab === 'requests' && (() => {
        const activeTabMeta =
          REQUEST_STATUS_TABS.find((t) => t.status === requestStatusFilter) ||
          REQUEST_STATUS_TABS[0];
        const filteredRequests = serviceRequests.filter(
          (r) => r.status === requestStatusFilter,
        );
        const pendingClientSignatures = !isStaff
          ? serviceRequests.filter(
              (r) =>
                r.cancellationPending &&
                !r.cancellationClientSignature &&
                (r.status === 'Agendado' || r.status === 'Em Andamento'),
            )
          : [];
        const pendingEmployeeCancelSignatures = isEmployee
          ? serviceRequests.filter(
              (r) =>
                r.cancellationPending &&
                r.cancellationRequiresEmployeeSignature &&
                !r.cancellationEmployeeSignature &&
                (r.status === 'Agendado' || r.status === 'Em Andamento') &&
                (!r.assignedEmployeeIds?.length ||
                  r.assignedEmployeeIds.includes(currentUser.id)),
            )
          : [];
        const pendingClientArrivals = !isStaff
          ? serviceRequests.filter(
              (r) =>
                r.status === 'Agendado' &&
                r.arrivalPending &&
                Boolean(r.arrivalEmployeeSignature),
            )
          : [];

        return (
          <div className="space-y-4">
            {/* Alerta imediato para o cliente assinar confirmação de chegada do funcionário */}
            {pendingClientArrivals.length > 0 && (
              <div className="rounded-xl border-2 border-sky-400 dark:border-sky-800/60 bg-sky-50 dark:bg-sky-950/35 p-4 space-y-3">
                <div className="flex items-start gap-2.5 text-sky-950 dark:text-sky-300">
                  <MapPin className="h-5 w-5 text-sky-700 dark:text-sky-300 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <h3 className="font-display text-sm font-bold">
                      Técnico no Local — Assine o Recebimento ({pendingClientArrivals.length})
                    </h3>
                    <p className="text-xs text-sky-900 dark:text-sky-200">
                      O funcionário já assinou confirmando que chegou e há responsável no local para recebê-lo. Assine no seu aplicativo confirmando que recebeu o técnico para iniciar o serviço.
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  {pendingClientArrivals.map((arrReq) => {
                    const aSched = getRequestSchedule(arrReq);
                    return (
                      <div
                        key={arrReq.id}
                        className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="text-xs space-y-0.5">
                          <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {arrReq.serviceName}
                            {arrReq.roomName ? ` · Cômodo: ${arrReq.roomName}` : ''}
                          </p>
                          <p className="text-[#4B5450] dark:text-[#BCC7C2]">
                            Técnico: <strong>{arrReq.startedByEmployeeName || arrReq.assignedEmployeeNames?.[0] || 'Equipe Técnica'}</strong>
                            {aSched.date && aSched.time
                              ? ` · Agendado: ${formatDateBR(aSched.date)} às ${aSched.time}`
                              : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setClientConfirmingArrivalReq(arrReq);
                          }}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-800 whitespace-nowrap cursor-pointer"
                        >
                          <PenTool className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                          Assinar Recebimento no Local
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Alerta imediato para o cliente assinar cancelamento iniciado pelo Administrador */}
            {pendingClientSignatures.length > 0 && (
              <div className="rounded-xl border-2 border-red-400 dark:border-red-800/60 bg-red-50 dark:bg-red-950/35 p-4 space-y-3">
                <div className="flex items-start gap-2.5 text-red-900 dark:text-red-200">
                  <PenTool className="h-5 w-5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <h3 className="font-display text-sm font-bold">
                      Cancelamento Aguardando Sua Assinatura ({pendingClientSignatures.length})
                    </h3>
                    <p className="text-xs text-red-800 dark:text-red-300">
                      O Administrador já assinou o cancelamento abaixo conforme solicitado ao suporte. Assine para confirmar e finalizar o cancelamento (se o funcionário já esteve/foi recebido no local, ele também assinará no aplicativo).
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  {pendingClientSignatures.map((pendReq) => {
                    const pSched = getRequestSchedule(pendReq);
                    return (
                      <div
                        key={pendReq.id}
                        className="rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="text-xs space-y-0.5">
                          <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {pendReq.serviceName}
                            {pendReq.roomName ? ` · Cômodo: ${pendReq.roomName}` : ''}
                          </p>
                          {pSched.date && pSched.time && (
                            <p className="text-[#4B5450] dark:text-[#BCC7C2] font-mono-num">
                              Agendado: {formatDateBR(pSched.date)} às {pSched.time}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setClientSigningCancelReq(pendReq);
                          }}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 whitespace-nowrap cursor-pointer"
                        >
                          <PenTool className="h-3.5 w-3.5" />
                          Assinar e Confirmar Cancelamento
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Alerta imediato para o funcionário assinar cancelamento iniciado pelo Administrador após chegada/recebimento */}
            {pendingEmployeeCancelSignatures.length > 0 && (
              <div className="rounded-xl border-2 border-red-400 dark:border-red-800/60 bg-red-50 dark:bg-red-950/35 p-4 space-y-3">
                <div className="flex items-start gap-2.5 text-red-900 dark:text-red-200">
                  <PenTool className="h-5 w-5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <h3 className="font-display text-sm font-bold">
                      Cancelamento Aguardando Sua Assinatura de Funcionário ({pendingEmployeeCancelSignatures.length})
                    </h3>
                    <p className="text-xs text-red-800 dark:text-red-300">
                      Você já confirmou chegada/recebimento no imóvel. O Administrador iniciou o cancelamento pelo suporte — assine abaixo para confirmar junto ao cliente.
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  {pendingEmployeeCancelSignatures.map((pendReq) => {
                    const pSched = getRequestSchedule(pendReq);
                    return (
                      <div
                        key={pendReq.id}
                        className="rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="text-xs space-y-0.5">
                          <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {pendReq.serviceName}
                            {pendReq.roomName ? ` · Cômodo: ${pendReq.roomName}` : ''} · Cliente:{' '}
                            {pendReq.clientName}
                          </p>
                          {pSched.date && pSched.time && (
                            <p className="text-[#4B5450] dark:text-[#BCC7C2] font-mono-num">
                              Agendado: {formatDateBR(pSched.date)} às {pSched.time}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setClientSigningCancelReq(pendReq);
                          }}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 whitespace-nowrap cursor-pointer"
                        >
                          <PenTool className="h-3.5 w-3.5" />
                          Assinar Cancelamento (Funcionário)
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Botões de status dentro de Solicitações */}
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {REQUEST_STATUS_TABS.map((tab) => {
                  const count = serviceRequests.filter(
                    (r) => r.status === tab.status,
                  ).length;
                  const active = requestStatusFilter === tab.status;
                  return (
                    <button
                      key={tab.status}
                      type="button"
                      onClick={() => setRequestStatusFilter(tab.status)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                          : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-slate-200 dark:hover:bg-[#2D3331]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] font-bold ${
                          active
                            ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                            : 'bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">{activeTabMeta.hint}</p>
            </div>

            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4">
              {filteredRequests.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                  Nenhuma solicitação em &ldquo;{activeTabMeta.label}&rdquo; no momento.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredRequests.map((req) => {
                  const isReqExpanded = expandedRequestIds.has(req.id);
                  const sched = getRequestSchedule(req);
                  const linkedApt =
                    (req.appointmentId
                      ? appointments.find((a) => a.id === req.appointmentId)
                      : undefined) ?? appointments.find((a) => a.serviceRequestId === req.id);
                  const linkedInsp =
                    (req.inspectionId
                      ? inspections.find((i) => i.id === req.inspectionId)
                      : undefined) ?? inspections.find((i) => i.serviceRequestId === req.id);
                  const arrivedAtLog =
                    req.arrivalRequestedAt ||
                    req.arrivalEmployeeSignature?.signedAt ||
                    linkedApt?.arrivalRequestedAt ||
                    linkedInsp?.arrivedAt;
                  const enteredAtLog =
                    req.startedAt ||
                    req.arrivalClientSignature?.signedAt ||
                    linkedApt?.startedAt ||
                    linkedInsp?.enteredAt;
                  const cancelledAtLog = req.cancelledAt || linkedApt?.cancelledAt;
                  const cancelledByLog = req.cancelledByName || linkedApt?.cancelledByName;
                  const inspConcludedAtLog =
                    linkedInsp?.concludedAt ||
                    linkedInsp?.adminSignature?.signedAt ||
                    (linkedInsp?.status === 'Assinada'
                      ? linkedInsp?.signature?.signedAt
                      : undefined);
                  const completedAtLog = req.completedAt || linkedApt?.completedAt;
                  const isArrivalBlockedForEmployee =
                    isEmployee &&
                    req.status === 'Agendado' &&
                    !(req.arrivalEmployeeSignature && req.arrivalClientSignature);
                  const isScheduledOrActive =
                    req.status === 'Agendado' || req.status === 'Em Andamento';
                  const isAssignedTech =
                    isEmployee &&
                    (!req.assignedEmployeeIds?.length ||
                      req.assignedEmployeeIds.includes(currentUser.id));
                  const existingReview = reviews.find(
                    (rev) => rev.serviceRequestId === req.id,
                  );
                  const clientNoShowInfo = getClientNoShowWindowInfo(
                    sched.date,
                    sched.time,
                    nowMs,
                  );
                  const reqArrivalWindow = getEmployeeArrivalWindowInfo(
                    sched.date,
                    sched.time,
                    nowMs,
                  );
                  const checkinPhotoSaved =
                    req.arrivalCheckinPhoto ?? linkedApt?.arrivalCheckinPhoto;
                  const checkinSigSaved =
                    req.arrivalCheckinEmployeeSignature ??
                    linkedApt?.arrivalCheckinEmployeeSignature;
                  const checkedIn = Boolean(checkinSigSaved && checkinPhotoSaved);
                  const empCancelLocked =
                    isEmployee &&
                    req.status === 'Agendado' &&
                    !checkedIn &&
                    !req.arrivalEmployeeSignature &&
                    !req.arrivalClientSignature &&
                    reqArrivalWindow.phase === 'before_window';
                  const noShowInfo = getEmployeeNoShowWindowInfo(sched.date, sched.time, nowMs);
                  const employeeDidNotSignArrival =
                    req.status === 'Agendado' &&
                    !checkedIn &&
                    !req.arrivalEmployeeSignature &&
                    !req.arrivalClientSignature &&
                    !linkedApt?.arrivalEmployeeSignature &&
                    !linkedApt?.arrivalClientSignature;
                  const canClientCancelEmployeeNoShow =
                    !isStaff &&
                    employeeDidNotSignArrival &&
                    noShowInfo.available &&
                    !req.cancellationPending;
                  const waitingEmployeeNoShowWindow =
                    !isStaff &&
                    employeeDidNotSignArrival &&
                    !noShowInfo.available &&
                    !req.cancellationPending &&
                    noShowInfo.scheduledMs !== null &&
                    nowMs >= noShowInfo.scheduledMs;

                  if (!isReqExpanded) {
                    return (
                      <button
                        key={req.id}
                        type="button"
                        onClick={() => toggleRequestCard(req.id)}
                        className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                req.status === 'Solicitado'
                                  ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                                  : req.status === 'Agendado'
                                    ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                                    : req.status === 'Em Andamento'
                                      ? 'bg-sky-700 text-white'
                                      : req.status === 'Concluído'
                                        ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                        : 'bg-red-100 dark:bg-red-950/55 text-red-800 dark:text-red-200'
                              }`}
                            >
                              {req.status === 'Solicitado'
                                ? 'Aguardando'
                                : req.status}
                            </span>
                            <div className="flex items-center gap-1">
                              {req.cancellationPending && isScheduledOrActive && (
                                <span className="rounded bg-red-100 dark:bg-red-950/55 px-1.5 py-0.5 text-[10px] font-bold text-red-800 dark:text-red-300">
                                  Cancelamento Pendente
                                </span>
                              )}
                              {req.urgency === 'Emergência' && (
                                <AlertTriangle className="h-3.5 w-3.5 text-red-600" />
                              )}
                              <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A]" />
                            </div>
                          </div>
                          <h4 className="mt-1.5 font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                            {req.serviceName}
                          </h4>
                          {req.roomName && (
                            <p className="text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] truncate">
                              Cômodo: {req.roomName}
                            </p>
                          )}
                          {isStaff && (
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] truncate">
                              {req.clientName}
                            </p>
                          )}
                        </div>
                        <p className="text-[11px] font-mono-num text-[#747E7A] dark:text-[#747E7A]">
                          {isScheduledOrActive && sched.date && sched.time
                            ? `${formatDateBR(sched.date)} · ${sched.time}`
                            : formatDateTimeBR(req.createdAt)}
                        </p>
                      </button>
                    );
                  }

                  return (
                    <div
                      key={req.id}
                      className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4 shadow-sm"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleRequestCard(req.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleRequestCard(req.id);
                          }
                        }}
                        className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer hover:opacity-85 transition"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded px-2 py-0.5 text-xs font-bold ${
                              req.status === 'Solicitado'
                                ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                                : req.status === 'Agendado'
                                  ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                                  : req.status === 'Em Andamento'
                                    ? 'bg-sky-700 text-white'
                                    : req.status === 'Concluído'
                                      ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                      : 'bg-red-100 dark:bg-red-950/55 text-red-800 dark:text-red-200'
                            }`}
                          >
                            {req.status === 'Solicitado'
                              ? 'Aguardando Agendamento'
                              : req.status}
                          </span>
                          <span className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {req.serviceName}
                          </span>
                          {isStaff && (
                            <span className="text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]">
                              · {req.clientName}
                            </span>
                          )}
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                          <ChevronUp className="h-3.5 w-3.5" />
                          Recolher
                        </span>
                      </div>
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`rounded px-2 py-0.5 font-bold ${
                              req.status === 'Solicitado'
                                ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                                : req.status === 'Agendado'
                                  ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                                  : req.status === 'Em Andamento'
                                    ? 'bg-sky-700 text-white'
                                    : req.status === 'Concluído'
                                      ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                      : 'bg-red-100 dark:bg-red-950/55 text-red-800 dark:text-red-200'
                            }`}
                          >
                            {req.status === 'Solicitado'
                              ? 'Aguardando Agendamento'
                              : req.status}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              req.urgency === 'Emergência'
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-[#4B5450] dark:text-[#BCC7C2]'
                            }`}
                          >
                            {req.urgency === 'Emergência' && (
                              <AlertTriangle className="h-3.5 w-3.5" />
                            )}
                            {req.urgency}
                          </span>
                          {req.roomName && (
                            <>
                              <span className="text-[#747E7A] dark:text-[#747E7A]">·</span>
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/60 px-2 py-0.5 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9]">
                                <DoorOpen className="h-3 w-3 text-[#161918] dark:text-[#F8FAF9]" />
                                Cômodo: {req.roomName}
                              </span>
                            </>
                          )}
                          {isScheduledOrActive && sched.date && sched.time ? (
                            <>
                              <span className="text-[#747E7A] dark:text-[#747E7A]">·</span>
                              <span className="inline-flex items-center gap-1 rounded bg-[#EEF2F0] dark:bg-[#262B29] border border-[#E2E7E4] dark:border-[#262B29] px-2 py-0.5 font-mono-num text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9]">
                                <Clock className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                                Agendado: {formatDateBR(sched.date)} às{' '}
                                {formatTimeRangeWithDuration(sched.time, sched.durationMinutes)}
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="text-[#747E7A] dark:text-[#747E7A]">·</span>
                              <span className="inline-flex items-center gap-1 rounded bg-[#EEF2F0] dark:bg-[#262B29] border border-[#E2E7E4] dark:border-[#262B29] px-2 py-0.5 font-mono-num text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9]">
                                <Clock className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                                Duração: {formatDurationMinutes(sched.durationMinutes)}
                              </span>
                            </>
                          )}
                          <span className="text-[#747E7A] dark:text-[#747E7A]">·</span>
                          <span className="text-[#5C6561] dark:text-[#9CA6A1]">{req.category}</span>
                          <span className="text-[#747E7A] dark:text-[#747E7A]">·</span>
                          <span className="font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                            {formatDateTimeBR(req.createdAt)}
                          </span>
                        </div>

                        <h4 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {req.serviceName}
                        </h4>
                        {isStaff && (
                          <p className="text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]">
                            Cliente: {req.clientName}
                          </p>
                        )}
                        {req.assignedEmployeeNames &&
                          req.assignedEmployeeNames.length > 0 && (
                            <p className="text-xs font-medium text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                              <HardHat className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981] shrink-0" />
                              <span>
                                Equipe: {req.assignedEmployeeNames.join(', ')}
                                {req.assignedEmployeeNames.length > 1 &&
                                req.signatureEmployeeName
                                  ? ` · Assina vistoria: ${req.signatureEmployeeName}`
                                  : ''}
                              </span>
                            </p>
                          )}
                        {checkedIn && (req.status === 'Agendado' || req.status === 'Em Andamento' || req.status === 'Concluído') && (
                          <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 space-y-2">
                            <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                              <Camera className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9] shrink-0" />
                              Etapa 1: &ldquo;Cheguei no Local&rdquo; registrada (foto ao vivo + assinatura do funcionário)
                            </p>
                            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                              {checkinPhotoSaved && (
                                <RequestMediaThumb
                                  media={checkinPhotoSaved}
                                  onClick={() => setLightboxMedia(checkinPhotoSaved)}
                                />
                              )}
                              <div className="flex-1 min-w-0">
                                {renderSavedSignatureBox(
                                  'Assinatura "Cheguei no Local" — Funcionário',
                                  checkinSigSaved,
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                        {req.status === 'Agendado' && req.arrivalPending && (
                          <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/40 p-3 space-y-2">
                            <p className="text-xs font-bold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                              <MapPin className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
                              Etapa 2: &ldquo;Fui Recebido no Local&rdquo; assinada pelo funcionário — Aguardando assinatura do cliente
                            </p>
                            {renderSavedSignatureBox(
                              'Assinatura "Fui Recebido no Local" — Funcionário',
                              req.arrivalEmployeeSignature,
                            )}
                          </div>
                        )}
                        {(req.status === 'Em Andamento' || req.status === 'Concluído') && (
                          <div className="space-y-2">
                            {req.status === 'Em Andamento' && (
                              <p className="text-xs font-semibold text-sky-800 dark:text-sky-300 flex items-center gap-1.5">
                                <MapPin className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
                                <span>
                                  Técnico no local
                                  {req.startedByEmployeeName
                                    ? ` (${req.startedByEmployeeName})`
                                    : ''}
                                  {req.startedAt
                                    ? ` · confirmado em ${formatDateTimeBR(req.startedAt)}`
                                    : ''}
                                </span>
                              </p>
                            )}
                            {(req.arrivalEmployeeSignature || req.arrivalClientSignature) && (
                              <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-sky-50/40 dark:bg-sky-950/40 p-3 space-y-2">
                                <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                                  <MapPin className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300" />
                                  Etapa 2: &ldquo;Fui Recebido no Local&rdquo; (Funcionário e Cliente)
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                  {renderSavedSignatureBox(
                                    'Funcionário (recebido no local)',
                                    req.arrivalEmployeeSignature,
                                  )}
                                  {renderSavedSignatureBox(
                                    'Cliente (recebeu o funcionário no local)',
                                    req.arrivalClientSignature,
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                        {req.notes && (
                          <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">{req.notes}</p>
                        )}
                        {req.status === 'Concluído' && (
                          <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                            Serviço concluído com Vistoria de Serviço assinada por Técnico, Cliente e Administrador.
                          </p>
                        )}
                        {req.status === 'Agendado' &&
                          !req.arrivalPending &&
                          waitingEmployeeNoShowWindow && (
                            <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-xs text-amber-950 dark:text-amber-100">
                              <strong>Aguardando chegada do funcionário:</strong> se o técnico não assinar a chegada até{' '}
                              <strong className="font-mono-num">
                                {noShowInfo.unlockTimeFormatted}
                              </strong>{' '}
                              (faltam {noShowInfo.minutesRemaining} min), você poderá assinar o cancelamento sem perder seu crédito.
                            </div>
                          )}
                        {req.status === 'Agendado' &&
                          !req.arrivalPending &&
                          canClientCancelEmployeeNoShow && (
                            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-900 dark:text-red-200">
                              <strong>Tolerância de {EMPLOYEE_NOSHOW_MINUTES} minutos encerrada (após {noShowInfo.unlockTimeFormatted}):</strong>{' '}
                              o funcionário ainda não assinou a chegada no imóvel. Você já pode assinar o cancelamento por ausência do técnico para <strong>retornar com seu crédito</strong> e renovar o agendamento.
                            </div>
                          )}
                        {req.status === 'Cancelado' && (
                          <div className="space-y-2">
                            <p className="text-[11px] font-semibold text-red-700 dark:text-red-400">
                              {req.cancellationReason
                                ? `${req.cancellationReason} (Crédito preservado.)`
                                : req.creditRefunded
                                  ? 'Cancelado / adiado — crédito preservado.'
                                  : 'Solicitação cancelada antes do agendamento (sem consumo de crédito).'}
                            </p>
                            {req.cancellationPhoto && (
                              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/40 p-2.5 flex items-center gap-3">
                                <RequestMediaThumb
                                  media={req.cancellationPhoto}
                                  onClick={() => setLightboxMedia(req.cancellationPhoto ?? null)}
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
                            {(req.cancellationAdminSignature ||
                              req.cancellationEmployeeSignature ||
                              req.cancellationClientSignature ||
                              req.cancellationClientNotSignedEvidence) && (
                              <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-3 space-y-2">
                                <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                                  <ShieldCheck className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                                  Registro de Assinaturas do Cancelamento
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                  {renderSavedSignatureBox(
                                    'Assinatura do Administrador',
                                    req.cancellationAdminSignature,
                                  )}
                                  {renderSavedSignatureBox(
                                    'Assinatura de Cancelamento — Funcionário',
                                    req.cancellationEmployeeSignature,
                                  )}
                                  {req.cancellationClientSignature ? (
                                    renderSavedSignatureBox(
                                      req.cancellationEmployeeNoShow
                                        ? 'Assinatura do Cliente (Funcionário não compareceu · +20 min)'
                                        : 'Assinatura do Cliente',
                                      req.cancellationClientSignature,
                                    )
                                  ) : req.cancellationClientNotSignedEvidence ? (
                                    <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-2.5 text-[11px] text-amber-950 dark:text-amber-100 flex items-center">
                                      <span>
                                        <strong>Cliente não assinou no aplicativo:</strong>{' '}
                                        cancelamento concluído pelo Administrador com provas registradas via WhatsApp.
                                      </span>
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                        {req.cancellationPending && isScheduledOrActive && (
                          <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/40 p-3 space-y-2">
                            <p className="text-xs font-bold text-red-900 dark:text-red-200 flex items-center gap-1.5">
                              <PenTool className="h-3.5 w-3.5 text-red-700 dark:text-red-400" />
                              {req.cancellationRequiresEmployeeSignature
                                ? 'Cancelamento iniciado pelo Administrador — Assinaturas pendentes (Cliente + Funcionário no local)'
                                : 'Cancelamento iniciado pelo Administrador — Aguardando Assinatura do Cliente'}
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {renderSavedSignatureBox(
                                'Assinatura do Administrador (já registrada)',
                                req.cancellationAdminSignature,
                              )}
                              {req.cancellationClientSignature ? (
                                renderSavedSignatureBox(
                                  'Assinatura do Cliente (já registrada)',
                                  req.cancellationClientSignature,
                                )
                              ) : (
                                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5 text-[11px] font-semibold text-red-800 dark:text-red-300 flex items-center">
                                  Aguardando assinatura do Cliente no aplicativo
                                </div>
                              )}
                              {req.cancellationRequiresEmployeeSignature &&
                                (req.cancellationEmployeeSignature ? (
                                  renderSavedSignatureBox(
                                    'Assinatura do Funcionário (já registrada)',
                                    req.cancellationEmployeeSignature,
                                  )
                                ) : (
                                  <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5 text-[11px] font-semibold text-red-800 dark:text-red-300 flex items-center">
                                    Aguardando assinatura do Funcionário no local
                                  </div>
                                ))}
                            </div>
                          </div>
                        )}
                        {(arrivedAtLog ||
                          enteredAtLog ||
                          cancelledAtLog ||
                          inspConcludedAtLog ||
                          completedAtLog) && (
                          <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/90 dark:bg-[#262B29]/90 px-3 py-2 text-[11px] text-[#262B29] dark:text-[#D5DDD9] space-y-1">
                            <p className="font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                              Registro de Horários
                            </p>
                            <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono-num">
                              {arrivedAtLog && (
                                <span>
                                  <strong>Chegou no local:</strong>{' '}
                                  {formatDateTimeBR(arrivedAtLog)}
                                </span>
                              )}
                              {enteredAtLog && (
                                <span>
                                  <strong>Entrou no imóvel:</strong>{' '}
                                  {formatDateTimeBR(enteredAtLog)}
                                </span>
                              )}
                              {cancelledAtLog && (
                                <span className="text-red-700 dark:text-red-400">
                                  <strong>Cancelou em:</strong>{' '}
                                  {formatDateTimeBR(cancelledAtLog)}
                                  {cancelledByLog ? ` (${cancelledByLog})` : ''}
                                </span>
                              )}
                              {inspConcludedAtLog && (
                                <span className="text-emerald-800 dark:text-emerald-300">
                                  <strong>Vistoria encerrou em:</strong>{' '}
                                  {formatDateTimeBR(inspConcludedAtLog)}
                                </span>
                              )}
                              {completedAtLog &&
                                (!inspConcludedAtLog ||
                                  completedAtLog !== inspConcludedAtLog) && (
                                  <span className="text-emerald-800 dark:text-emerald-300">
                                    <strong>Atendimento encerrou em:</strong>{' '}
                                    {formatDateTimeBR(completedAtLog)}
                                  </span>
                                )}
                            </div>
                          </div>
                        )}
                        {req.media && req.media.length > 0 && (
                          <div className="pt-1.5 flex flex-wrap items-center gap-2">
                            {req.media.map((med, mIdx) => (
                              <RequestMediaThumb
                                key={med.id || `med-${mIdx}`}
                                media={med}
                                showSize={med.type === 'video'}
                                onClick={() => setLightboxMedia(med)}
                              />
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col items-start md:items-end gap-1.5 shrink-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {req.status === 'Agendado' &&
                            isAssignedTech &&
                            !req.arrivalPending &&
                            !req.arrivalClientSignature && (
                              <>
                                {!checkedIn ? (
                                  <button
                                    type="button"
                                    disabled={submitting || !reqArrivalWindow.canConfirm}
                                    onClick={() => {
                                      if (!reqArrivalWindow.canConfirm) return;
                                      setError(null);
                                      setCheckinPhoto(null);
                                      setCheckinReq(req);
                                    }}
                                    title={
                                      reqArrivalWindow.canConfirm
                                        ? `Etapa 1: tire foto na hora e assine até ${reqArrivalWindow.windowEndFormatted}`
                                        : reqArrivalWindow.phase === 'before_window'
                                          ? `Libera ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} min antes (${reqArrivalWindow.windowStartFormatted}) até ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} min depois (${reqArrivalWindow.windowEndFormatted})`
                                          : `Prazo encerrado às ${reqArrivalWindow.windowEndFormatted} — cancelamento automático`
                                    }
                                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap ${
                                      reqArrivalWindow.canConfirm
                                        ? 'bg-[#161918] dark:bg-[#262B29] text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer'
                                        : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#4B5450] dark:text-[#BCC7C2] cursor-not-allowed'
                                    }`}
                                  >
                                    {reqArrivalWindow.canConfirm ? (
                                      <Camera className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                                    ) : (
                                      <Lock className="h-3.5 w-3.5" />
                                    )}
                                    {reqArrivalWindow.canConfirm
                                      ? `Cheguei no Local (até ${reqArrivalWindow.windowEndFormatted})`
                                      : reqArrivalWindow.phase === 'before_window'
                                        ? `Cheguei no Local (${reqArrivalWindow.windowStartFormatted}–${reqArrivalWindow.windowEndFormatted})`
                                        : 'Prazo encerrado (cancelado)'}
                                  </button>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Cheguei no Local ✓
                                  </span>
                                )}

                                <button
                                  type="button"
                                  disabled={
                                    submitting || !checkedIn || !reqArrivalWindow.canConfirm
                                  }
                                  onClick={() => {
                                    if (!checkedIn || !reqArrivalWindow.canConfirm) return;
                                    setError(null);
                                    setStartingArrivalReq(req);
                                  }}
                                  title={
                                    !checkedIn
                                      ? 'Primeiro clique em "Cheguei no Local" (foto na hora + assinatura do funcionário).'
                                      : reqArrivalWindow.canConfirm
                                        ? `Etapa 2 liberada até ${reqArrivalWindow.windowEndFormatted}`
                                        : reqArrivalWindow.phase === 'before_window'
                                          ? `Libera ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} min antes (${reqArrivalWindow.windowStartFormatted}) até ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} min depois (${reqArrivalWindow.windowEndFormatted})`
                                          : `Prazo encerrado às ${reqArrivalWindow.windowEndFormatted}`
                                  }
                                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap ${
                                    checkedIn && reqArrivalWindow.canConfirm
                                      ? 'bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-60 cursor-pointer'
                                      : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#5C6561] dark:text-[#9CA6A1] cursor-not-allowed'
                                  }`}
                                >
                                  {checkedIn && reqArrivalWindow.canConfirm ? (
                                    <MapPin className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                                  ) : (
                                    <Lock className="h-3.5 w-3.5" />
                                  )}
                                  {!checkedIn
                                    ? 'Fui Recebido no Local (faça Cheguei primeiro)'
                                    : reqArrivalWindow.canConfirm
                                      ? `Fui Recebido no Local (até ${reqArrivalWindow.windowEndFormatted})`
                                      : 'Fui Recebido (prazo encerrado)'}
                                </button>
                              </>
                            )}

                          {!isStaff &&
                            req.status === 'Agendado' &&
                            req.arrivalPending &&
                            Boolean(req.arrivalEmployeeSignature) && (
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => {
                                  setError(null);
                                  setClientConfirmingArrivalReq(req);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-800 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                              >
                                <PenTool className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                                Assinar Recebimento no Local
                              </button>
                            )}

                          {req.inspectionId &&
                            onOpenInspection &&
                            req.status !== 'Cancelado' && (
                              <button
                                type="button"
                                disabled={isArrivalBlockedForEmployee}
                                onClick={() => {
                                  if (isArrivalBlockedForEmployee) return;
                                  onOpenInspection(req.inspectionId!);
                                }}
                                title={
                                  isArrivalBlockedForEmployee
                                    ? 'Confirme e assine a chegada no local (Funcionário + Cliente) antes de fazer a vistoria.'
                                    : undefined
                                }
                                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap ${
                                  isArrivalBlockedForEmployee
                                    ? 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#5C6561] dark:text-[#9CA6A1] cursor-not-allowed'
                                    : 'bg-[#161918] dark:bg-[#262B29] text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer'
                                }`}
                              >
                                {isArrivalBlockedForEmployee ? (
                                  <Lock className="h-4 w-4" />
                                ) : (
                                  <ClipboardCheck className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                                )}
                                {isEmployee
                                  ? isArrivalBlockedForEmployee
                                    ? 'Fazer Vistoria (Assine a Chegada)'
                                    : 'Fazer Vistoria de Serviço'
                                  : 'Abrir Vistoria de Serviço'}
                              </button>
                            )}

                          {!isStaff && req.status === 'Solicitado' && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancellingReasonMode('default');
                                setCancellingReq(req);
                                setError(null);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800/60 bg-red-50 dark:bg-red-950/35 px-3.5 py-2 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 whitespace-nowrap cursor-pointer"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              Cancelar Solicitação
                            </button>
                          )}

                          {!isStaff &&
                            isScheduledOrActive &&
                            req.cancellationPending &&
                            !req.cancellationClientSignature && (
                              <button
                                type="button"
                                onClick={() => {
                                  setError(null);
                                  setClientSigningCancelReq(req);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 whitespace-nowrap cursor-pointer"
                              >
                                <PenTool className="h-3.5 w-3.5" />
                                Assinar e Confirmar Cancelamento
                              </button>
                            )}

                          {!isStaff &&
                            isScheduledOrActive &&
                            req.cancellationPending &&
                            Boolean(req.cancellationClientSignature) &&
                            req.cancellationRequiresEmployeeSignature &&
                            !req.cancellationEmployeeSignature && (
                              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200 whitespace-nowrap">
                                <Clock className="h-3.5 w-3.5" />
                                Você já assinou · Aguardando assinatura do funcionário
                              </span>
                            )}

                          {isAssignedTech &&
                            isScheduledOrActive &&
                            req.cancellationPending &&
                            req.cancellationRequiresEmployeeSignature &&
                            !req.cancellationEmployeeSignature && (
                              <button
                                type="button"
                                onClick={() => {
                                  setError(null);
                                  setClientSigningCancelReq(req);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 whitespace-nowrap cursor-pointer"
                              >
                                <PenTool className="h-3.5 w-3.5" />
                                Assinar Cancelamento (Funcionário)
                              </button>
                            )}

                          {!isStaff && canClientCancelEmployeeNoShow && (
                            <button
                              type="button"
                              onClick={() => {
                                setError(null);
                                setNoShowCancelNotes('');
                                setClientNoShowCancelReq(req);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 whitespace-nowrap cursor-pointer"
                            >
                              <PenTool className="h-3.5 w-3.5" />
                              Cancelar s/ Perder Crédito (Técnico +20 min)
                            </button>
                          )}

                          {!isStaff &&
                            req.status === 'Agendado' &&
                            !req.arrivalPending &&
                            !req.arrivalClientSignature &&
                            !req.cancellationPending && (
                              <button
                                type="button"
                                onClick={() => {
                                  setError(null);
                                  setPostponeNotes('');
                                  setPostponingReq(req);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3.5 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-amber-100 dark:hover:bg-amber-950/45 cursor-pointer whitespace-nowrap"
                              >
                                <Clock className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                                Adiar Agendamento
                              </button>
                            )}

                          {!isStaff && isScheduledOrActive && !req.cancellationPending && (
                            <>
                              <a
                                href={buildSupportRescheduleWhatsappUrl({
                                  clientName: currentUser.name,
                                  serviceName: req.serviceName,
                                  roomName: req.roomName,
                                  scheduledDate: sched.date,
                                  scheduledTime: sched.time,
                                  supportPhone: supportWhatsappNumber,
                                })}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3.5 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-amber-100 dark:hover:bg-amber-950/45 whitespace-nowrap"
                              >
                                <MessageCircle className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                                Suporte pra Remarcar (WhatsApp Business)
                              </a>
                              <a
                                href={buildSupportCancellationWhatsappUrl({
                                  clientName: currentUser.name,
                                  serviceName: req.serviceName,
                                  roomName: req.roomName,
                                  scheduledDate: sched.date,
                                  scheduledTime: sched.time,
                                  supportPhone: supportWhatsappNumber,
                                })}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-50 dark:bg-emerald-950/35 px-3.5 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-100 dark:hover:bg-emerald-900/40 whitespace-nowrap"
                              >
                                <MessageCircle className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                                Suporte pra Cancelar (WhatsApp Business)
                              </a>
                            </>
                          )}

                          {!isStaff && req.status === 'Cancelado' && (
                            !req.renewedToRequestId ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setError(null);
                                  const schedInfo =
                                    sched.date && sched.time
                                      ? `${formatDateBR(sched.date)} às ${sched.time}`
                                      : '';
                                  setRenewNotes(
                                    `Renovação de agendamento cancelado${schedInfo ? ` (anterior: ${schedInfo})` : ''}${req.notes ? ` — ${req.notes}` : ''}`,
                                  );
                                  setRenewingReq(req);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer whitespace-nowrap"
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                Renovar Agendamento
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-3 py-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Agendamento Renovado
                              </span>
                            )
                          )}

                          {isAssignedTech && isScheduledOrActive && (
                            <>
                              <button
                                type="button"
                                disabled={empCancelLocked}
                                onClick={() => {
                                  if (empCancelLocked) return;
                                  setCancellingReasonMode(
                                    clientNoShowInfo.available
                                      ? 'client_absent'
                                      : 'client_declined',
                                  );
                                  setCancelDoorPhoto(null);
                                  setEmployeeCancelNotes('');
                                  setCancellingReq(req);
                                  setError(null);
                                }}
                                title={
                                  empCancelLocked
                                    ? `Libera a partir da janela de chegada (${reqArrivalWindow.windowStartFormatted || ''})`
                                    : undefined
                                }
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-bold whitespace-nowrap ${
                                  empCancelLocked
                                    ? 'border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] text-[#747E7A] dark:text-[#747E7A] cursor-not-allowed'
                                    : 'border-red-300 dark:border-red-800/60 bg-red-50 dark:bg-red-950/35 text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/45 cursor-pointer'
                                }`}
                              >
                                {empCancelLocked ? (
                                  <Lock className="h-3.5 w-3.5" />
                                ) : (
                                  <UserX className="h-3.5 w-3.5" />
                                )}
                                {empCancelLocked
                                  ? `Cancelar (libera ${reqArrivalWindow.windowStartFormatted || 'na chegada'})`
                                  : 'Cancelar Atendimento'}
                              </button>
                              {!req.cancellationPending && (
                                <a
                                  href={buildEmployeeSupportCancellationWhatsappUrl({
                                    employeeName: currentUser.name,
                                    clientName: req.clientName,
                                    itemTitle: req.roomName
                                      ? `${req.serviceName} (${req.roomName})`
                                      : req.serviceName,
                                    scheduledDate: sched.date,
                                    scheduledTime: sched.time,
                                    supportPhone: supportWhatsappNumber,
                                  })}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-50 dark:bg-emerald-950/35 px-3.5 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-100 dark:hover:bg-emerald-900/40 whitespace-nowrap"
                                >
                                  <MessageCircle className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                                  Suporte pra Cancelar (WhatsApp Business)
                                </a>
                              )}
                            </>
                          )}

                          {isAdmin && req.status === 'Solicitado' && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  const catDur =
                                    catalog.find((c) => c.id === req.serviceId)
                                      ?.durationMinutes ??
                                    req.durationMinutes ??
                                    DEFAULT_SERVICE_DURATION_MINUTES;
                                  setSchedulingReq(req);
                                  setSchedDurationMinutes(String(catDur));
                                  setSchedNotes(req.notes);
                                  setSchedEmployeeIds(
                                    employees[0]?.id ? [employees[0].id] : [],
                                  );
                                  setSchedSignatureEmployeeId(
                                    employees[0]?.id || '',
                                  );
                                  setError(null);
                                }}
                                className="inline-flex items-center gap-2 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap cursor-pointer"
                              >
                                <CalendarPlus className="h-4 w-4" />
                                Aprovar e Agendar na Agenda
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCancellingReasonMode('default');
                                  setAdminCancelReason('');
                                  setCancellingReq(req);
                                  setError(null);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 whitespace-nowrap cursor-pointer"
                              >
                                <Ban className="h-3.5 w-3.5" />
                                Cancelar
                              </button>
                            </>
                          )}

                          {isAdmin && isScheduledOrActive && !req.cancellationPending && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancellingReasonMode('default');
                                setAdminCancelReason(
                                  'Cancelamento solicitado pelo cliente junto ao suporte.',
                                );
                                setCancellingReq(req);
                                setError(null);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800/60 bg-red-50 dark:bg-red-950/35 px-3.5 py-2 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 whitespace-nowrap cursor-pointer"
                            >
                              <PenTool className="h-3.5 w-3.5" />
                              Cancelar Agendamento (Assinar)
                            </button>
                          )}

                          {isAdmin && isScheduledOrActive && req.cancellationPending && (
                            <>
                              {(() => {
                                const remindUrl = buildClientSignReminderWhatsappUrl(req);
                                return remindUrl ? (
                                    <a
                                      href={remindUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-50 dark:bg-emerald-950/35 px-3 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-100 dark:hover:bg-emerald-900/40 whitespace-nowrap"
                                    >
                                      <MessageCircle className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                                      Cobrar Assinatura no WhatsApp Business
                                    </a>
                                  ) : null;
                                })()}
                              <button
                                type="button"
                                onClick={() => {
                                  setError(null);
                                  setFinalizeNoSignNotes(
                                    'Cancelamento confirmado com provas registradas via WhatsApp Business (cliente não assinou no aplicativo).',
                                  );
                                  setFinalizeNoSignReq(req);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 whitespace-nowrap cursor-pointer"
                              >
                                <ShieldCheck className="h-3.5 w-3.5" />
                                Concluir sem Assinatura (Provas WhatsApp Business)
                              </button>
                            </>
                          )}

                          {!isStaff && req.status === 'Concluído' && !existingReview && (
                            <button
                              type="button"
                              onClick={() => {
                                setError(null);
                                setReviewingReq(req);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] whitespace-nowrap cursor-pointer"
                            >
                              <Star className="h-3.5 w-3.5 fill-[#161918] dark:fill-[#10B981] text-[#161918] dark:text-[#F8FAF9]" />
                              Avaliar Serviço
                            </button>
                          )}

                          {!isStaff && req.status === 'Concluído' && existingReview && (
                            <button
                              type="button"
                              onClick={() => onOpenReviews?.()}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 px-3.5 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-amber-100 dark:hover:bg-amber-950/45 whitespace-nowrap cursor-pointer"
                            >
                              <Star className="h-3.5 w-3.5 fill-[#10B981] text-[#047857] dark:text-[#10B981]" />
                              Avaliado ({existingReview.rating}/5 · {existingReview.type}) · Ver / Compartilhar
                            </button>
                          )}
                        </div>

                        {!isStaff && isScheduledOrActive && (
                          <p className="text-[11px] font-medium text-[#4B5450] dark:text-[#BCC7C2]">
                            Você não perde crédito em nenhuma situação ao adiar ou cancelar.
                          </p>
                        )}
                      </div>
                      </div>
                    </div>
                  );
                })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Modal Solicitar Serviço (Cliente escolhe cômodo cadastrado) */}
      {requestService && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Solicitar Atendimento
                </h3>
                <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">{requestService.name}</p>
              </div>
              <button
                type="button"
                onClick={closeClientRequestModal}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleClientRequestSubmit} className="space-y-4">
              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}

              {(() => {
                const noEmergencyAvailable = !clientHasAvailableEmergency;
                return (
              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] mb-2">
                  Tipo de Chamado *
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setUrgency('Normal')}
                    className={`rounded-lg border p-3 text-left transition cursor-pointer ${
                      urgency === 'Normal'
                        ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                        : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                    }`}
                  >
                    <p className="text-sm font-bold">Normal</p>
                    <p
                      className={`text-[11px] font-mono-num ${
                        urgency === 'Normal' ? 'text-white/80' : 'text-[#5C6561] dark:text-[#9CA6A1]'
                      }`}
                    >
                      Restam {Math.max(0, currentUser.servicesLimitMonth - currentUser.servicesUsedMonth)}/mês (não acumulam)
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={noEmergencyAvailable}
                    onClick={() => {
                      if (noEmergencyAvailable) return;
                      setUrgency('Emergência');
                    }}
                    title={
                      noEmergencyAvailable
                        ? 'Sem chamado de Emergência disponível neste mês'
                        : undefined
                    }
                    className={`rounded-lg border p-3 text-left transition ${
                      noEmergencyAvailable
                        ? 'border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] text-[#747E7A] dark:text-[#747E7A] cursor-not-allowed'
                        : urgency === 'Emergência'
                          ? 'border-red-700 bg-red-700 text-white cursor-pointer'
                          : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] cursor-pointer'
                    }`}
                  >
                    <p className="text-sm font-bold flex items-center gap-1.5">
                      {noEmergencyAvailable && <Lock className="h-3.5 w-3.5" />}
                      Emergência
                    </p>
                    <p
                      className={`text-[11px] font-mono-num ${
                        noEmergencyAvailable
                          ? 'text-[#5C6561] dark:text-[#9CA6A1]'
                          : urgency === 'Emergência'
                            ? 'text-white/80'
                            : 'text-[#5C6561] dark:text-[#9CA6A1]'
                      }`}
                    >
                      {noEmergencyAvailable
                        ? !creditsUnlocked
                          ? 'Aguardando pagamento do 1º boleto'
                          : `Sem cota disponível (0/${currentUser.emergenciesLimitMonth})`
                        : `Restam ${clientEmergenciesRemaining}/mês (não acumulam)`}
                    </p>
                  </button>
                </div>
              </div>
                );
              })()}

              {/* Seleção do Cômodo na hora da solicitação */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    Em qual cômodo será feito o serviço? *
                  </label>
                </div>

                <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                  Cômodos combinados da sua Vistoria Inicial (você pode solicitar mais de um serviço no mesmo cômodo):
                </p>

                {selectableRooms.length === 0 ? (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-3 text-xs text-amber-900 dark:text-amber-200">
                    Nenhum cômodo foi encontrado na sua Vistoria Inicial ainda. Peça ao Administrador para registrar os cômodos na vistoria.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                    {selectableRooms.map((room) => {
                      const existingReqs = getRoomRequests(room.id, room.name);
                      const latestReq = existingReqs[0];
                      const isSelected = selectedRoomId === room.id;
                      return (
                        <button
                          key={room.id}
                          type="button"
                          onClick={() => {
                            setSelectedRoomId(room.id);
                            setError(null);
                          }}
                          className={`rounded-lg border p-2.5 text-left transition cursor-pointer ${
                            isSelected
                              ? 'border-[#161918] dark:border-[#10B981]/70 bg-emerald-50 dark:bg-emerald-950/35 text-[#161918] dark:text-[#F8FAF9] ring-1 ring-[#161918] dark:ring-[#10B981]'
                              : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-bold truncate">{room.name}</span>
                            {isSelected && <Check className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9] shrink-0" />}
                          </div>
                          {latestReq ? (
                            <span className="mt-1 block text-[10px] text-[#4B5450] dark:text-[#BCC7C2] font-medium">
                              {existingReqs.length === 1
                                ? `Já possui: ${latestReq.serviceName} (${latestReq.status}) · Pode solicitar outro`
                                : `${existingReqs.length} serviços neste cômodo · Pode solicitar outro`}
                            </span>
                          ) : (
                            <span className="mt-1 block text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
                              Disponível para este chamado
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Descrição do que precisa ser feito
                </label>
                <textarea
                  rows={3}
                  value={requestNotes}
                  onChange={(e) => setRequestNotes(e.target.value)}
                  placeholder="Descreva o problema neste cômodo. Nossa equipe definirá o horário e enviará o técnico com Vistoria de Serviço."
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm"
                />
              </div>

              {/* Upload de até 3 fotos e vídeos */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    Fotos e Vídeos (opcional)
                  </label>
                  <span className="font-mono-num text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                    {requestMedia.length}/{MAX_REQUEST_MEDIA} mídias
                  </span>
                </div>

                {requestMedia.length < MAX_REQUEST_MEDIA && (
                  <button
                    type="button"
                    onClick={() => setRequestCameraOpen(true)}
                    className="w-full flex items-center justify-center gap-2 rounded-lg border border-dashed border-[#161918]/40 dark:border-[#10B981]/45 bg-emerald-50/40 dark:bg-emerald-950/40 px-4 py-3 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 cursor-pointer transition text-center"
                  >
                    <Camera className="h-4 w-4 text-[#047857] dark:text-[#10B981] shrink-0" />
                    <Video className="h-4 w-4 text-[#161918] dark:text-[#F8FAF9] shrink-0" />
                    <span>
                      Tirar Foto ou Gravar Vídeo na Hora (câmera ao vivo · máx. {MAX_REQUEST_MEDIA})
                    </span>
                  </button>
                )}

                {requestMedia.length > 0 && (
                  <div className="grid grid-cols-3 gap-2.5">
                    {requestMedia.map((med) => (
                      <div key={med.id} className="relative aspect-square">
                        <RequestMediaThumb
                          media={med}
                          sizeClass="h-full w-full"
                          showSize={med.type === 'video'}
                          onClick={() => setLightboxMedia(med)}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            revokePendingMedia([med]);
                            setRequestMedia((prev) =>
                              prev.filter((item) => item.id !== med.id),
                            );
                          }}
                          className="absolute right-1 top-1 z-10 rounded-full bg-black/75 p-1 text-white hover:bg-red-600 cursor-pointer"
                          aria-label="Remover mídia"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {submitting && uploadProgress !== null && (
                <div className="space-y-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                    <span>Processando vídeo anexado...</span>
                    <span className="font-mono-num">{uploadProgress}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-200 dark:bg-emerald-900/60">
                    <div
                      className="h-full bg-[#161918] dark:bg-[#262B29] transition-all duration-150"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}

              {!selectedRoomObj && selectableRooms.length > 0 && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                  Selecione um cômodo acima para informar onde o serviço será realizado.
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeClientRequestModal}
                  disabled={submitting}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] disabled:opacity-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    !selectedRoomObj ||
                    (urgency === 'Emergência' && !clientHasAvailableEmergency)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-5 py-2 text-sm font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  {submitting
                    ? uploadProgress !== null
                      ? `Enviando (${uploadProgress}%)...`
                      : 'Enviando...'
                    : 'Enviar Solicitação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Aprovar e Agendar (Admin escolhe equipe, assinante e gera Vistoria de Serviço) */}
      {schedulingReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Aprovar, Agendar e Gerar Vistoria de Serviço
                </h3>
                <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                  {schedulingReq.serviceName} · {schedulingReq.clientName} ({schedulingReq.urgency})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSchedulingReq(null)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 text-xs space-y-2">
              <p className="font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                <DoorOpen className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9]" />
                Cômodo escolhido pelo cliente: {schedulingReq.roomName || 'Não informado'}
              </p>
              {schedulingReq.notes && (
                <p className="text-[#262B29] dark:text-[#D5DDD9]">Observação do cliente: {schedulingReq.notes}</p>
              )}
              {schedulingReq.media && schedulingReq.media.length > 0 && (
                <div className="space-y-1">
                  <p className="font-semibold text-[#161918] dark:text-[#F8FAF9]">
                    Mídias enviadas pelo cliente ({schedulingReq.media.length}):
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {schedulingReq.media.map((med, idx) => (
                      <RequestMediaThumb
                        key={med.id || `sched-med-${idx}`}
                        media={med}
                        showSize={med.type === 'video'}
                        onClick={() => setLightboxMedia(med)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            <form onSubmit={handleAdminScheduleRequest} className="space-y-4">
              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">Data *</label>
                  <input
                    type="date"
                    required
                    value={schedDate}
                    onChange={(e) => setSchedDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">Horário *</label>
                  <input
                    type="time"
                    required
                    value={schedTime}
                    onChange={(e) => setSchedTime(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num"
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
                    value={schedDurationMinutes}
                    onChange={(e) => setSchedDurationMinutes(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num"
                  />
                </div>
              </div>
              <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] font-mono-num">
                Horário na agenda:{' '}
                <strong className="text-[#161918] dark:text-[#F8FAF9]">
                  {formatTimeRangeWithDuration(
                    schedTime,
                    Number(schedDurationMinutes) || DEFAULT_SERVICE_DURATION_MINUTES,
                  )}
                </strong>{' '}
                · O mesmo cliente pode ter outros serviços no mesmo horário em cômodos distintos.
              </p>

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Funcionários Designados para o Serviço e Vistoria (selecione 1 ou mais) *
                </label>
                {employees.length === 0 ? (
                  <p className="mt-1 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                    Nenhum funcionário cadastrado ainda. Cadastre em Colaboradores.
                  </p>
                ) : (
                  <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-2.5">
                    {employees.map((emp) => {
                      const checked = schedEmployeeIds.includes(emp.id);
                      return (
                        <label
                          key={emp.id}
                          className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition ${
                            checked
                              ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] font-semibold text-[#161918] dark:text-[#F8FAF9] ring-1 ring-[#161918] dark:ring-[#10B981]'
                              : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSchedEmployee(emp.id)}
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

              {schedEmployeeIds.length > 1 && (
                <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-1.5">
                  <label className="block text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Funcionário Responsável pela Assinatura da Vistoria de Serviço *
                  </label>
                  <select
                    value={
                      schedEmployeeIds.includes(schedSignatureEmployeeId)
                        ? schedSignatureEmployeeId
                        : schedEmployeeIds[0] || ''
                    }
                    onChange={(e) => setSchedSignatureEmployeeId(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm font-medium text-[#222725] dark:text-[#EEF2F0] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  >
                    {schedEmployeeIds.map((empId) => {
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
                    Somente o funcionário escolhido acima terá a assinatura técnica liberada na Vistoria de Serviço.
                  </p>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Observações para a equipe técnica
                </label>
                <textarea
                  rows={2}
                  value={schedNotes}
                  onChange={(e) => setSchedNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm"
                />
              </div>

              <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                Ao confirmar, o atendimento vai para a Agenda e cria automaticamente a{' '}
                <strong className="text-[#161918] dark:text-[#F8FAF9]">Vistoria de Serviço</strong> coligada, exigindo fotos do{' '}
                <strong className="text-[#161918] dark:text-[#F8FAF9]">Antes e Depois</strong> e assinaturas do Funcionário, Cliente e Administrador.
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSchedulingReq(null)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting || (employees.length > 0 && schedEmployeeIds.length === 0)}
                  className="rounded-lg bg-[#10B981] px-5 py-2 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Agendando...' : 'Confirmar e Gerar Vistoria'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmar Cancelamento (Admin assina quando agendado; Técnico escolhe Falta de presença / Cliente não quis + justificativa obrigatória + foto câmera ao vivo sem álbum + assinatura) */}
      {cancellingReq && (() => {
        const cancelSched = getRequestSchedule(cancellingReq);
        const empClientNoShowInfo = getClientNoShowWindowInfo(
          cancelSched.date,
          cancelSched.time,
          nowMs,
        );
        const empCancelArrivalWin = getEmployeeArrivalWindowInfo(
          cancelSched.date,
          cancelSched.time,
          nowMs,
        );
        const isEmployeeFieldCancel =
          cancellingReasonMode === 'client_absent' ||
          cancellingReasonMode === 'client_declined';
        const hasCancelCheckinOrStart = Boolean(
          cancellingReq.status === 'Em Andamento' ||
            cancellingReq.arrivalCheckinEmployeeSignature ||
            cancellingReq.arrivalEmployeeSignature ||
            cancellingReq.arrivalClientSignature,
        );
        const empCancelLockedInModal =
          cancellingReasonMode === 'client_absent'
            ? cancellingReq.status === 'Agendado' &&
              !cancellingReq.arrivalClientSignature &&
              !empClientNoShowInfo.available
            : cancellingReasonMode === 'client_declined'
              ? cancellingReq.status === 'Agendado' &&
                !hasCancelCheckinOrStart &&
                empCancelArrivalWin.phase === 'before_window'
              : false;
        const justificationReady = employeeCancelNotes.trim().length >= 5;
        const requiresAdminSignature =
          isAdmin &&
          cancellingReasonMode === 'default' &&
          (cancellingReq.status === 'Agendado' ||
            cancellingReq.status === 'Em Andamento');

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                    {isEmployeeFieldCancel
                      ? 'Cancelar Atendimento · Justificativa + Foto na Hora'
                      : requiresAdminSignature
                        ? 'Cancelar Agendamento · Assinatura do Administrador'
                        : 'Cancelar Solicitação de Serviço'}
                  </h3>
                  <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                    {cancellingReq.serviceName}
                    {cancellingReq.roomName ? ` · Cômodo: ${cancellingReq.roomName}` : ''}
                    {isStaff ? ` · Cliente: ${cancellingReq.clientName}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCancellingReq(null);
                    setCancellingReasonMode('default');
                    setAdminCancelReason('');
                    setEmployeeCancelNotes('');
                    setCancelDoorPhoto(null);
                  }}
                  className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {isEmployeeFieldCancel ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-[#161918] dark:text-[#F8FAF9] mb-1.5">
                      Motivo do Cancelamento *
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCancellingReasonMode('client_absent');
                          setError(null);
                        }}
                        className={`rounded-lg border p-2.5 text-left text-xs transition cursor-pointer ${
                          cancellingReasonMode === 'client_absent'
                            ? 'border-red-600 bg-red-600 text-white font-bold'
                            : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                        }`}
                      >
                        <p className="font-bold">Falta de presença do cliente</p>
                        <p
                          className={`text-[10px] mt-0.5 ${
                            cancellingReasonMode === 'client_absent'
                              ? 'text-red-100'
                              : 'text-[#5C6561] dark:text-[#9CA6A1]'
                          }`}
                        >
                          Libera após +{EMPLOYEE_CLIENT_NOSHOW_MINUTES} min do horário
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setCancellingReasonMode('client_declined');
                          setError(null);
                        }}
                        className={`rounded-lg border p-2.5 text-left text-xs transition cursor-pointer ${
                          cancellingReasonMode === 'client_declined'
                            ? 'border-red-600 bg-red-600 text-white font-bold'
                            : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                        }`}
                      >
                        <p className="font-bold">Cliente não quis / desistiu</p>
                        <p
                          className={`text-[10px] mt-0.5 ${
                            cancellingReasonMode === 'client_declined'
                              ? 'text-red-100'
                              : 'text-[#5C6561] dark:text-[#9CA6A1]'
                          }`}
                        >
                          Libera a partir da chegada no local
                        </p>
                      </button>
                    </div>
                  </div>

                  <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 p-3 text-xs text-red-900 dark:text-red-200">
                    <strong>Comprovação Obrigatória:</strong>{' '}
                    escreva a <strong>justificativa</strong>, tire uma{' '}
                    <strong>foto na hora pela câmera</strong> (álbum/galeria bloqueados) e registre sua{' '}
                    <strong>assinatura digital</strong>. O cliente não perde o crédito em nenhuma situação.
                  </div>

                  {empCancelLockedInModal && (
                    <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 p-3 text-xs text-amber-950 dark:text-amber-100 font-semibold flex items-center gap-2">
                      <Lock className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" />
                      <span>
                        {cancellingReasonMode === 'client_absent'
                          ? `O cancelamento por falta de presença do cliente só libera ${EMPLOYEE_CLIENT_NOSHOW_MINUTES} min após o horário agendado (às ${empClientNoShowInfo.unlockTimeFormatted || '—'} · faltam ${empClientNoShowInfo.minutesRemaining} min).`
                          : `O cancelamento por recusa do cliente libera a partir da janela de chegada (${empCancelArrivalWin.windowStartFormatted || '—'}).`}
                      </span>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-[#161918] dark:text-[#F8FAF9] mb-1">
                      Justificativa detalhada do motivo (obrigatória, mín. 5 caracteres) *
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={employeeCancelNotes}
                      onChange={(e) => setEmployeeCancelNotes(e.target.value)}
                      placeholder={
                        cancellingReasonMode === 'client_absent'
                          ? 'Ex.: Cheguei no horário, toquei o interfone/campainha e aguardei 15 min sem resposta do cliente.'
                          : 'Ex.: O cliente informou presencialmente que não deseja mais realizar o serviço hoje.'
                      }
                      className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                  </div>

                  <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                        <Camera className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                        Foto tirada na hora (Câmera ao Vivo · Sem Álbum) *
                      </p>
                      <button
                        type="button"
                        disabled={empCancelLockedInModal}
                        onClick={() => setShowCancelDoorCamera(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-50 cursor-pointer"
                      >
                        <Camera className="h-3.5 w-3.5 text-[#10B981]" />
                        {cancelDoorPhoto ? 'Tirar Nova Foto' : 'Abrir Câmera'}
                      </button>
                    </div>
                    {cancelDoorPhoto ? (
                      <div className="flex items-center gap-3 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-2">
                        <RequestMediaThumb
                          media={cancelDoorPhoto}
                          onClick={() => setLightboxMedia(cancelDoorPhoto)}
                        />
                        <div className="text-xs">
                          <p className="font-bold text-emerald-900 dark:text-emerald-200">Foto tirada ao vivo registrada!</p>
                          <p className="text-[11px] text-emerald-800 dark:text-emerald-300">Clique para ampliar ou assine abaixo.</p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-amber-800 dark:text-amber-300 font-medium">
                        Obrigatório tirar foto na hora pela câmera (álbum/galeria desativados) e justificar o motivo para liberar sua assinatura.
                      </p>
                    )}
                  </div>
                </div>
              ) : cancellingReq.status === 'Solicitado' ? (
                <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 text-xs text-[#262B29] dark:text-[#D5DDD9]">
                  Esta solicitação ainda não foi agendada. Ao cancelar, o cômodo{' '}
                  <strong>{cancellingReq.roomName || 'selecionado'}</strong> ficará disponível novamente e nenhum crédito será consumido.
                </div>
              ) : (
                <div className="space-y-3 text-xs">
                  {cancelSched.date && cancelSched.time && (
                    <p className="text-[#262B29] dark:text-[#D5DDD9]">
                      Horário agendado:{' '}
                      <strong className="font-mono-num text-[#161918] dark:text-[#F8FAF9]">
                        {formatDateBR(cancelSched.date)} às {cancelSched.time}
                      </strong>
                    </p>
                  )}
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 p-3 text-emerald-950 dark:text-emerald-100">
                    <strong>Política de Créditos:</strong>{' '}
                    o cliente <strong>não perde créditos em nenhuma situação</strong> ao cancelar ou remarcar.
                  </div>
                  {requiresAdminSignature && (
                    <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-3 text-amber-950 dark:text-amber-100">
                      <strong>Assinaturas de Confirmação:</strong> assine abaixo como Administrador. Em seguida, o cliente (e o funcionário no local, caso já tenha chegado ou assinado recebimento) receberá a solicitação no aplicativo para também assinar e confirmar (se o cliente não assinar, você terá as provas do WhatsApp Business para concluir).
                    </div>
                  )}
                </div>
              )}

              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}

              {isEmployeeFieldCancel ? (
                empCancelLockedInModal || !cancelDoorPhoto || !justificationReady ? (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2.5 text-xs text-amber-950 dark:text-amber-100">
                    <span>
                      {empCancelLockedInModal
                        ? cancellingReasonMode === 'client_absent'
                          ? `Assinatura bloqueada até completar ${EMPLOYEE_CLIENT_NOSHOW_MINUTES} min após o horário agendado.`
                          : `Assinatura bloqueada até o início da janela de chegada (${empCancelArrivalWin.windowStartFormatted || '—'}).`
                        : !justificationReady
                          ? 'Justifique o motivo acima (mínimo de 5 caracteres) para liberar a assinatura.'
                          : 'Tire a foto ao vivo pela câmera acima (sem álbum) para liberar a assinatura.'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCancellingReq(null);
                        setCancellingReasonMode('default');
                        setEmployeeCancelNotes('');
                        setCancelDoorPhoto(null);
                      }}
                      className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] cursor-pointer shrink-0"
                    >
                      Fechar
                    </button>
                  </div>
                ) : (
                  <DigitalSignaturePad
                    defaultSignerName={currentUser.name}
                    declarationText={
                      cancellingReasonMode === 'client_absent'
                        ? `Confirmo que estive no endereço no horário agendado, aguardei ${EMPLOYEE_CLIENT_NOSHOW_MINUTES} minutos, registrei foto na hora pela câmera e justifico o cancelamento por falta de presença do cliente.`
                        : 'Confirmo que estive no local, registrei foto na hora pela câmera e justifico o cancelamento porque o cliente não quis / desistiu do atendimento.'
                    }
                    submitLabel="Assinar e Cancelar Atendimento"
                    submitVariant="danger"
                    submitting={submitting}
                    onCancel={() => {
                      setCancellingReq(null);
                      setCancellingReasonMode('default');
                      setEmployeeCancelNotes('');
                      setCancelDoorPhoto(null);
                    }}
                    onConfirm={(sig) => handleConfirmCancelRequest(sig)}
                  />
                )
              ) : requiresAdminSignature ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                      Motivo / Registro do Contato no Suporte
                    </label>
                    <input
                      type="text"
                      value={adminCancelReason}
                      onChange={(e) => setAdminCancelReason(e.target.value)}
                      placeholder="Ex.: Cliente ligou/mandou mensagem no suporte solicitando cancelamento..."
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                  </div>
                  <DigitalSignaturePad
                    defaultSignerName={currentUser.name}
                    declarationText="Confirmo que o cancelamento foi tratado com o cliente e assino como Administrador, enviando para a assinatura de confirmação do cliente."
                    submitLabel="Assinar e Enviar para Cliente"
                    submitVariant="danger"
                    submitting={submitting}
                    onCancel={() => {
                      setCancellingReq(null);
                      setCancellingReasonMode('default');
                      setAdminCancelReason('');
                    }}
                    onConfirm={(sig) => handleConfirmCancelRequest(sig)}
                  />
                </div>
              ) : (
                <div className="flex items-center justify-end gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCancellingReq(null);
                      setCancellingReasonMode('default');
                    }}
                    disabled={submitting}
                    className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleConfirmCancelRequest()}
                    className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Cancelando...' : 'Confirmar Cancelamento'}
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Modal Cliente ou Funcionário Assina e Confirma Cancelamento Iniciado pelo Administrador */}
      {clientSigningCancelReq && (() => {
        const cSched = getRequestSchedule(clientSigningCancelReq);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                    {isEmployee
                      ? 'Assinar Cancelamento (Funcionário no Local)'
                      : 'Assinar e Confirmar Cancelamento'}
                  </h3>
                  <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                    {clientSigningCancelReq.serviceName}
                    {clientSigningCancelReq.roomName
                      ? ` · Cômodo: ${clientSigningCancelReq.roomName}`
                      : ''}
                    {isEmployee ? ` · Cliente: ${clientSigningCancelReq.clientName}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setClientSigningCancelReq(null)}
                  className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                {cSched.date && cSched.time && (
                  <p className="text-[#262B29] dark:text-[#D5DDD9]">
                    Horário que estava agendado:{' '}
                    <strong className="font-mono-num text-[#161918] dark:text-[#F8FAF9]">
                      {formatDateBR(cSched.date)} às {cSched.time}
                    </strong>
                  </p>
                )}

                {isEmployee ? (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-3 text-amber-950 dark:text-amber-100">
                    <strong>Confirmação no Local:</strong> você já registrou chegada/recebimento neste imóvel. Como o Administrador assinou o cancelamento solicitado ao suporte, sua assinatura como funcionário também é obrigatória para registrar o encerramento da visita.
                  </div>
                ) : (
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 p-3 text-emerald-950 dark:text-emerald-100">
                    <strong>Regra do Plano:</strong> ao confirmar o cancelamento,{' '}
                    <strong>você não perde seu crédito em nenhuma situação</strong>.
                    {clientSigningCancelReq.cancellationRequiresEmployeeSignature &&
                      !clientSigningCancelReq.cancellationEmployeeSignature && (
                        <span>
                          {' '}
                          Como o funcionário já esteve/foi recebido no local, a assinatura dele também será registrada para finalizar.
                        </span>
                      )}
                  </div>
                )}

                {renderSavedSignatureBox(
                  'Assinatura do Administrador (já registrada)',
                  clientSigningCancelReq.cancellationAdminSignature,
                )}
                {clientSigningCancelReq.cancellationClientSignature &&
                  renderSavedSignatureBox(
                    'Assinatura do Cliente (já registrada)',
                    clientSigningCancelReq.cancellationClientSignature,
                  )}
                {clientSigningCancelReq.cancellationEmployeeSignature &&
                  renderSavedSignatureBox(
                    'Assinatura do Funcionário (já registrada)',
                    clientSigningCancelReq.cancellationEmployeeSignature,
                  )}
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}

              <DigitalSignaturePad
                defaultSignerName={currentUser.name}
                declarationText={
                  isEmployee
                    ? 'Declaro como funcionário responsável no local que o atendimento agendado foi cancelado pelo suporte e confirmo o encerramento da visita.'
                    : 'Confirmo que solicitei o cancelamento deste serviço agendado ao suporte e assino para concluir o cancelamento.'
                }
                submitLabel={
                  isEmployee
                    ? 'Assinar Cancelamento (Funcionário)'
                    : 'Assinar e Confirmar Cancelamento'
                }
                submitVariant="danger"
                submitting={submitting}
                onCancel={() => setClientSigningCancelReq(null)}
                onConfirm={(sig) => handleClientConfirmCancelSignature(sig)}
              />
            </div>
          </div>
        );
      })()}

      {/* Modal Administrador Finaliza sem Assinatura usando Provas do WhatsApp Business */}
      {finalizeNoSignReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Concluir com Provas do WhatsApp Business
                </h3>
                <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                  {finalizeNoSignReq.serviceName} · {finalizeNoSignReq.clientName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFinalizeNoSignReq(null)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-3 text-xs text-amber-950 dark:text-amber-100">
              Sua assinatura como Administrador já foi registrada. Caso o cliente não tenha confirmado no aplicativo, conclua o cancelamento mantendo o histórico de provas pelo WhatsApp Business (o crédito do cliente é preservado).
            </div>

            <form onSubmit={handleFinalizeWithoutClientSignature} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                  Observação das provas registradas no WhatsApp Business
                </label>
                <textarea
                  rows={3}
                  value={finalizeNoSignNotes}
                  onChange={(e) => setFinalizeNoSignNotes(e.target.value)}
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
                  disabled={submitting}
                  onClick={() => setFinalizeNoSignReq(null)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Concluindo...' : 'Concluir Cancelamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Etapa 1: Cheguei no Local (Foto ao Vivo na Hora + Assinatura só do Funcionário) */}
      {isEmployee && checkinReq && (() => {
        const cSched = getRequestSchedule(checkinReq);
        const cWindow = getEmployeeArrivalWindowInfo(cSched.date, cSched.time, nowMs);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Etapa 1: Cheguei no Local · Foto na Hora + Assinatura
                  </h3>
                  <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                    {checkinReq.serviceName}
                    {checkinReq.roomName ? ` · Cômodo: ${checkinReq.roomName}` : ''} · Cliente:{' '}
                    <strong>{checkinReq.clientName}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCheckinReq(null);
                    setCheckinPhoto(null);
                  }}
                  className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-xs text-amber-950 dark:text-amber-100">
                <strong>Janela permitida:</strong> de{' '}
                <strong className="font-mono-num">{cWindow.windowStartFormatted || '—'}</strong> ({EMPLOYEE_ARRIVAL_BEFORE_MINUTES} min antes) até{' '}
                <strong className="font-mono-num">{cWindow.windowEndFormatted || '—'}</strong> ({EMPLOYEE_ARRIVAL_AFTER_MINUTES} min depois do horário agendado).{' '}
                {cWindow.canConfirm
                  ? `Faltam ${cWindow.minutesRemaining} min — após esse horário o agendamento é cancelado automaticamente.`
                  : cWindow.phase === 'before_window'
                    ? `Libera em ${cWindow.minutesUntilOpen} min.`
                    : 'Prazo encerrado — o atendimento é cancelado automaticamente.'}
              </div>

              <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                    <Camera className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                    Foto tirada na hora no local (Câmera ao Vivo · Sem Álbum) *
                  </p>
                  <button
                    type="button"
                    disabled={!cWindow.canConfirm}
                    onClick={() => setShowCheckinCamera(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-50 cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5 text-[#10B981]" />
                    {checkinPhoto ? 'Tirar Nova Foto' : 'Abrir Câmera'}
                  </button>
                </div>
                {checkinPhoto ? (
                  <div className="flex items-center gap-3 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-2">
                    <RequestMediaThumb
                      media={checkinPhoto}
                      onClick={() => setLightboxMedia(checkinPhoto)}
                    />
                    <div className="text-xs">
                      <p className="font-bold text-emerald-900 dark:text-emerald-200">Foto do local registrada na hora!</p>
                      <p className="text-[11px] text-emerald-800 dark:text-emerald-300">Assine abaixo como funcionário para liberar &ldquo;Fui Recebido no Local&rdquo;.</p>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 font-medium">
                    Tire uma foto ao vivo pela câmera mostrando que chegou ao endereço para liberar sua assinatura.
                  </p>
                )}
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}

              {cWindow.canConfirm && checkinPhoto ? (
                <DigitalSignaturePad
                  defaultSignerName={currentUser.name}
                  declarationText="Confirmo que cheguei ao endereço combinado no horário previsto, tirei a foto ao vivo no local e registro minha chegada (somente assinatura do funcionário)."
                  submitLabel="Assinar Cheguei no Local"
                  submitVariant="primary"
                  submitting={submitting}
                  onCancel={() => {
                    setCheckinReq(null);
                    setCheckinPhoto(null);
                  }}
                  onConfirm={(sig) => handleCheckinRequestArrival(checkinReq, sig)}
                />
              ) : (
                <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 flex items-center justify-between gap-3 text-xs text-[#262B29] dark:text-[#D5DDD9]">
                  <span>
                    {!cWindow.canConfirm
                      ? cWindow.phase === 'before_window'
                        ? `Registro bloqueado até ${cWindow.windowStartFormatted}.`
                        : `Prazo encerrado às ${cWindow.windowEndFormatted}.`
                      : 'Tire a foto pela câmera acima para liberar sua assinatura.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCheckinReq(null);
                      setCheckinPhoto(null);
                    }}
                    className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] cursor-pointer shrink-0"
                  >
                    Fechar
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Modal Etapa 2: Fui Recebido no Local (só liberado após Cheguei no Local; Assinatura do Funcionário + envio ao Cliente) */}
      {isEmployee && startingArrivalReq && (() => {
        const startSched = getRequestSchedule(startingArrivalReq);
        const startClientNoShowInfo = getClientNoShowWindowInfo(
          startSched.date,
          startSched.time,
          nowMs,
        );
        const startArrivalWindow = getEmployeeArrivalWindowInfo(
          startSched.date,
          startSched.time,
          nowMs,
        );
        const canDeclineInStartModal = startArrivalWindow.phase !== 'before_window';
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Etapa 2: Fui Recebido no Local · Assinatura do Funcionário
                  </h3>
                  <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                    {startingArrivalReq.serviceName}
                    {startingArrivalReq.roomName ? ` · Cômodo: ${startingArrivalReq.roomName}` : ''} · Cliente:{' '}
                    <strong>{startingArrivalReq.clientName}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStartingArrivalReq(null)}
                  className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-xs text-amber-950 dark:text-amber-100">
                <strong>Janela permitida (15 min antes até 15 min depois):</strong> de{' '}
                <strong className="font-mono-num">{startArrivalWindow.windowStartFormatted || '—'}</strong> até{' '}
                <strong className="font-mono-num">{startArrivalWindow.windowEndFormatted || '—'}</strong>.{' '}
                {startArrivalWindow.canConfirm
                  ? `Faltam ${startArrivalWindow.minutesRemaining} min para confirmar o recebimento.`
                  : startArrivalWindow.phase === 'before_window'
                    ? `Libera em ${startArrivalWindow.minutesUntilOpen} min.`
                    : 'Prazo de recebimento encerrado.'}
              </div>

              <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-sky-50 dark:bg-sky-950/35 p-3 text-xs text-sky-950 dark:text-sky-200">
                Ao assinar abaixo, você confirma que foi recebido por uma pessoa responsável no imóvel. Em seguida, o cliente também assinará no aplicativo dele confirmando o recebimento (não precisa assinatura do Administrador).
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}

              {startArrivalWindow.canConfirm ? (
                <DigitalSignaturePad
                  defaultSignerName={currentUser.name}
                  declarationText="Confirmo que já registrei 'Cheguei no Local' e fui recebido por um responsável no imóvel para iniciar o atendimento."
                  submitLabel="Assinar Recebimento e Enviar ao Cliente"
                  submitVariant="primary"
                  submitting={submitting}
                  onCancel={() => setStartingArrivalReq(null)}
                  onConfirm={(sig) => handleStartRequestArrival(startingArrivalReq, sig)}
                />
              ) : (
                <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 p-3 space-y-2 text-xs text-rose-900 dark:text-rose-200">
                  <p className="font-bold flex items-center gap-1.5">
                    <Lock className="h-4 w-4 shrink-0" />
                    {startArrivalWindow.phase === 'before_window'
                      ? `Assinatura bloqueada até ${startArrivalWindow.windowStartFormatted}`
                      : startArrivalWindow.phase === 'expired'
                        ? `Prazo encerrado às ${startArrivalWindow.windowEndFormatted}`
                        : 'Horário inválido para confirmar recebimento'}
                  </p>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setStartingArrivalReq(null)}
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
                      Cliente não atendeu ou não quis realizar o serviço?
                    </p>
                    <p className="text-[11px] text-red-800 dark:text-red-300">
                      {startClientNoShowInfo.available
                        ? `Passaram ${EMPLOYEE_CLIENT_NOSHOW_MINUTES} min (${startClientNoShowInfo.unlockTimeFormatted}): justifique, tire foto na hora pela câmera e assine para cancelar.`
                        : canDeclineInStartModal
                          ? `Se o cliente desistiu presencialmente, já é possível cancelar com justificativa + foto ao vivo. Falta de presença libera às ${startClientNoShowInfo.unlockTimeFormatted || '—'}.`
                          : `Libera a partir da janela de chegada (${startArrivalWindow.windowStartFormatted || '—'}).`}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!canDeclineInStartModal && !startClientNoShowInfo.available}
                    onClick={() => {
                      const target = startingArrivalReq;
                      setStartingArrivalReq(null);
                      setCancellingReasonMode(
                        startClientNoShowInfo.available
                          ? 'client_absent'
                          : 'client_declined',
                      );
                      setCancelDoorPhoto(null);
                      setEmployeeCancelNotes('');
                      setCancellingReq(target);
                      setError(null);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold shrink-0 ${
                      canDeclineInStartModal || startClientNoShowInfo.available
                        ? 'bg-red-600 text-white hover:bg-red-700 cursor-pointer'
                        : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#5C6561] dark:text-[#9CA6A1] cursor-not-allowed'
                    }`}
                  >
                    {canDeclineInStartModal || startClientNoShowInfo.available ? (
                      <Camera className="h-3.5 w-3.5" />
                    ) : (
                      <Lock className="h-3.5 w-3.5" />
                    )}
                    Cancelar Atendimento
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal Cliente Assina Recebimento do Funcionário no Local */}
      {!isStaff && clientConfirmingArrivalReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Confirmar Recebimento do Funcionário no Local
                </h3>
                <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                  {clientConfirmingArrivalReq.serviceName}
                  {clientConfirmingArrivalReq.roomName
                    ? ` · Cômodo: ${clientConfirmingArrivalReq.roomName}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClientConfirmingArrivalReq(null)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {renderSavedSignatureBox(
              'Assinatura do Funcionário (já registrada no local)',
              clientConfirmingArrivalReq.arrivalEmployeeSignature,
            )}

            {error && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                {error}
              </div>
            )}

            <DigitalSignaturePad
              defaultSignerName={currentUser.name}
              declarationText="Confirmo que recebi o funcionário da equipe Fabik Premium no local para a realização do serviço solicitado."
              submitLabel="Assinar e Confirmar Recebimento"
              submitVariant="primary"
              submitting={submitting}
              onCancel={() => setClientConfirmingArrivalReq(null)}
              onConfirm={(sig) => handleClientConfirmArrival(sig)}
            />
          </div>
        </div>
      )}

      {/* Modal Cliente Assina Cancelamento por Ausência do Funcionário (+20 min) */}
      {!isStaff && clientNoShowCancelReq && (() => {
        const nSched = getRequestSchedule(clientNoShowCancelReq);
        const nInfo = getEmployeeNoShowWindowInfo(nSched.date, nSched.time, nowMs);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Cancelar sem Perder Crédito — Técnico Não Compareceu (+20 min)
                  </h3>
                  <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                    {clientNoShowCancelReq.serviceName}
                    {clientNoShowCancelReq.roomName
                      ? ` · Cômodo: ${clientNoShowCancelReq.roomName}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setClientNoShowCancelReq(null)}
                  className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 p-3 text-xs text-emerald-950 dark:text-emerald-100 space-y-1">
                {nSched.date && nSched.time && (
                  <p>
                    Horário combinado:{' '}
                    <strong className="font-mono-num">
                      {formatDateBR(nSched.date)} às {nSched.time}
                    </strong>{' '}
                    (tolerância encerrada às{' '}
                    <strong className="font-mono-num">{nInfo.unlockTimeFormatted}</strong>).
                  </p>
                )}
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
                  placeholder="Ex.: Aguardei no imóvel até 13:20 e o técnico não compareceu."
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}

              <DigitalSignaturePad
                defaultSignerName={currentUser.name}
                declarationText={`Declaro que aguardei mais de ${EMPLOYEE_NOSHOW_MINUTES} minutos após o horário combinado (${nSched.date ? formatDateBR(nSched.date) : ''} às ${nSched.time || ''}) e o funcionário não compareceu nem assinou chegada no imóvel. Solicito o cancelamento com devolução do crédito.`}
                submitLabel="Assinar Cancelamento e Devolver Crédito"
                submitVariant="danger"
                submitting={submitting}
                onCancel={() => setClientNoShowCancelReq(null)}
                onConfirm={(sig) => handleClientNoShowCancel(sig)}
              />
            </div>
          </div>
        );
      })()}

      {/* Modal Cliente Renovar Agendamento Cancelado */}
      {!isStaff && renewingReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
                  <RefreshCw className="h-5 w-5 text-[#047857] dark:text-[#10B981]" />
                  Renovar Agendamento
                </h3>
                <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                  {renewingReq.serviceName}
                  {renewingReq.roomName ? ` · Cômodo: ${renewingReq.roomName}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRenewingReq(null)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 p-3 text-xs text-emerald-950 dark:text-emerald-100 space-y-1">
              <p>
                <strong>Tipo:</strong> {renewingReq.urgency} · <strong>Categoria:</strong>{' '}
                {renewingReq.category}
              </p>
              <p>
                <strong>Créditos disponíveis neste mês:</strong>{' '}
                {renewingReq.urgency === 'Emergência'
                  ? `${Math.max(0, currentUser.emergenciesLimitMonth - currentUser.emergenciesUsedMonth)} emergência(s)`
                  : `${Math.max(0, currentUser.servicesLimitMonth - currentUser.servicesUsedMonth)} serviço(s) normal(is)`}
              </p>
              <p className="text-emerald-900 dark:text-emerald-200">
                Ao confirmar, você <strong>não perde crédito</strong> e uma nova solicitação será enviada imediatamente para o Administrador agendar a nova data e horário.
              </p>
            </div>

            <form onSubmit={handleRenewCancelledRequest} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                  Observações / Sugestão de novo dia e horário
                </label>
                <textarea
                  rows={3}
                  value={renewNotes}
                  onChange={(e) => setRenewNotes(e.target.value)}
                  placeholder="Informe sua disponibilidade ou observações para o novo agendamento..."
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
                  disabled={submitting}
                  onClick={() => setRenewingReq(null)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className="h-4 w-4" />
                  {submitting ? 'Enviando...' : 'Confirmar Renovação do Agendamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Avaliar Serviço Concluído */}
      {reviewingReq && (
        <ServiceReviewModal
          serviceRequest={reviewingReq}
          onClose={() => setReviewingReq(null)}
          onSubmitted={async (created) => {
            setReviewingReq(null);
            await onRefresh();
            setFeedback(
              `Avaliação (${created.type} · ${created.rating} estrela(s)) enviada! Ela já está disponível na aba Avaliações para compartilhar.`,
            );
          }}
        />
      )}

      {/* Lightbox para foto ou vídeo enviado na solicitação */}
      <RequestMediaLightbox
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
      />

      {/* Modal Adicionar Serviço ao Catálogo (Admin) */}
      {isAdmin && showAddServiceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Adicionar Serviço ao Catálogo
                </h3>
                <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  Cadastre um novo serviço e defina quais planos terão acesso a ele.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddServiceModal(false)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCatalogService} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Nome do Serviço *
                </label>
                <input
                  type="text"
                  required
                  value={newSrvName}
                  onChange={(e) => setNewSrvName(e.target.value)}
                  placeholder="Ex.: Instalação de Fechadura Digital"
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    Categoria *
                  </label>
                  <select
                    value={newSrvCategory}
                    onChange={(e) => setNewSrvCategory(e.target.value as ServiceCategory)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  >
                    {SERVICE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    Duração Estimada (min) *
                  </label>
                  <input
                    type="number"
                    required
                    min={15}
                    max={1440}
                    step={15}
                    value={newSrvDuration}
                    onChange={(e) => setNewSrvDuration(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                    Equivale a{' '}
                    <strong className="text-[#161918] dark:text-[#F8FAF9]">
                      {formatDurationMinutes(
                        Number(newSrvDuration) || DEFAULT_SERVICE_DURATION_MINUTES,
                      )}
                    </strong>
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Descrição *
                </label>
                <textarea
                  rows={3}
                  required
                  value={newSrvDescription}
                  onChange={(e) => setNewSrvDescription(e.target.value)}
                  placeholder="Descreva o que está incluído na execução deste serviço..."
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] mb-1.5">
                  Planos com acesso a este serviço *
                </label>
                <div className="flex flex-wrap gap-2">
                  {(['basico', 'comfort', 'corporativo'] as PlanTier[]).map((tier) => {
                    const enabled = newSrvPlans.includes(tier);
                    const planName =
                      planPricingConfig?.tiers?.[tier]?.name ||
                      PLAN_META[tier].label.replace('Plano ', '');
                    return (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => toggleNewServicePlan(tier)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                          enabled
                            ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                            : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                        }`}
                      >
                        {enabled && <Check className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />}
                        {planName}
                      </button>
                    );
                  })}
                </div>
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddServiceModal(false)}
                  disabled={savingNewService}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingNewService}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-5 py-2 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  {savingNewService ? 'Salvando...' : 'Adicionar Serviço'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmar Exclusão de Serviço (Admin) */}
      {isAdmin && deletingService && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div className="flex items-center gap-2">
                <Trash2 className="h-5 w-5 text-red-600" />
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Excluir Serviço do Catálogo
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeletingService(null)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-sm text-[#262B29] dark:text-[#D5DDD9]">
              Tem certeza que deseja excluir o serviço{' '}
              <strong className="text-[#161918] dark:text-[#F8FAF9]">{deletingService.name}</strong> (
              {deletingService.category}) do catálogo?
            </p>
            <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
              Ele deixará de aparecer para novas solicitações dos clientes, mas o histórico de chamados já abertos será preservado.
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeletingService(null)}
                disabled={deletingServiceBusy}
                className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingServiceBusy}
                onClick={() => void handleDeleteCatalogService()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                {deletingServiceBusy ? 'Excluindo...' : 'Excluir Serviço'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Cliente Adiar Vistoria de Serviço */}
      {!isStaff && postponingReq && (() => {
        const pSched = getRequestSchedule(postponingReq);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-md rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Adiar Vistoria de Serviço
                  </h3>
                  <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                    {postponingReq.serviceName}
                    {postponingReq.roomName ? ` · Cômodo: ${postponingReq.roomName}` : ''}
                    {pSched.date && pSched.time
                      ? ` · ${formatDateBR(pSched.date)} às ${pSched.time}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPostponingReq(null)}
                  className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 p-3 text-xs text-emerald-950 dark:text-emerald-100">
                <p>
                  <strong>Sem perda de crédito em nenhuma situação:</strong> ao adiar este agendamento, você{' '}
                  <strong>não perderá seu crédito</strong> e a solicitação voltará para o Administrador definir uma nova data e horário.
                </p>
              </div>

              <form onSubmit={handleClientPostponeRequest} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] mb-1">
                    Sugestão de nova data / horário ou observação (opcional)
                  </label>
                  <textarea
                    rows={3}
                    value={postponeNotes}
                    onChange={(e) => setPostponeNotes(e.target.value)}
                    placeholder="Ex.: Preciso remarcar para outro dia no período da manhã..."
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
                    disabled={submitting}
                    onClick={() => setPostponingReq(null)}
                    className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-[#10B981] px-4 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? 'Adiando...' : 'Confirmar Adiamento'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      <LiveCameraModal
        open={showCheckinCamera}
        title="Foto de Chegada no Local (Câmera ao Vivo)"
        subtitle="Tire uma foto na hora pela câmera (álbum/galeria bloqueados) comprovando que você chegou no imóvel."
        allowVideo={false}
        allowGallery={false}
        maxCount={1}
        onClose={() => setShowCheckinCamera(false)}
        onConfirm={handleCaptureCheckinPhoto}
      />

      <LiveCameraModal
        open={showCancelDoorCamera}
        title="Foto na Hora — Cancelamento no Local"
        subtitle="Tire uma foto na hora pela câmera (álbum/galeria bloqueados) para comprovar o motivo do cancelamento no local."
        allowVideo={false}
        allowGallery={false}
        maxCount={1}
        onClose={() => setShowCancelDoorCamera(false)}
        onConfirm={handleCaptureCancelDoorPhoto}
      />

      <LiveCameraModal
        open={requestCameraOpen}
        title="Foto ou Vídeo — Câmera ou Galeria"
        subtitle="Tire uma foto/vídeo na hora ou selecione arquivos diretamente da galeria/álbum do dispositivo. Data e hora do upload são registradas."
        allowVideo
        maxCount={Math.max(1, MAX_REQUEST_MEDIA - requestMedia.length)}
        onClose={() => setRequestCameraOpen(false)}
        onConfirm={async (files) => {
          await handleRequestMediaUpload(files);
        }}
      />
    </div>
  );
};


