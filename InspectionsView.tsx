import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Ban,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Edit3,
  Eraser,
  FileSignature,
  HardHat,
  ImageOff,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  PenTool,
  Phone,
  Plus,
  Receipt,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  ADMIN_INSPECTION_TERM_TEXT,
  EMPLOYEE_ARRIVAL_AFTER_MINUTES,
  EMPLOYEE_ARRIVAL_BEFORE_MINUTES,
  EMPLOYEE_CLIENT_NOSHOW_MINUTES,
  EMPLOYEE_INSPECTION_TERM_TEXT,
  INSPECTION_TERM_TEXT,
  SUPPORT_WHATSAPP_NUMBER,
  buildEmployeeSupportCancellationWhatsappUrl,
  buildRoomsFromCounts,
  buildSupportCancellationWhatsappUrl,
  buildSupportRescheduleWhatsappUrl,
  computeTotalRoomsCount,
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  getClientNoShowWindowInfo,
  getConfiguredRoomItems,
  getEmployeeArrivalWindowInfo,
  getInspectionCountValue,
  isCountableRoomItem,
  isInspectionConcluded,
  setInspectionCountValue,
  toWhatsappBusinessHref,
} from '../constants';
import { saveMediaBlob } from '../mediaStore';
import { compressImage, compressImageToDataUrl } from '../utils/imageCompressor';
import { CancellationDossierModal } from './CancellationDossierModal';
import { DigitalSignaturePad } from './DigitalSignaturePad';
import { LiveCameraModal } from './LiveCameraModal';
import {
  RequestMediaLightbox,
  RequestMediaThumb,
  useResolvedMediaState,
} from './MediaViewer';
import type {
  Appointment,
  EmployeeMaterialNote,
  GlobalPlanPricingConfig,
  Inspection,
  InspectionCategory,
  InspectionCounts,
  InspectionRoom,
  InspectionScheduleAlteration,
  InspectionSignature,
  InspectionStatus,
  MaterialCatalogItem,
  MaterialExpense,
  MaterialUsedItem,
  ServiceRequestMedia,
  UserPublic,
  UserRole,
} from '../types';

interface InspectionsViewProps {
  userRole: UserRole;
  inspections: Inspection[];
  appointments?: Appointment[];
  employeeMaterialNotes?: EmployeeMaterialNote[];
  materialCatalog?: MaterialCatalogItem[];
  materialExpenses?: MaterialExpense[];
  users: UserPublic[];
  employees: UserPublic[];
  currentUser: UserPublic;
  planPricingConfig?: GlobalPlanPricingConfig;
  preselectedInspectionId?: string | null;
  onClearPreselectedInspection?: () => void;
  onRefresh: () => Promise<void>;
  onGoToPlans?: () => void;
  onGoToProposals?: (inspectionId: string) => void;
}

const DEFAULT_COUNTS: InspectionCounts = {
  floors: 1,
  totalRooms: 0,
  bedrooms: 0,
  livingRooms: 0,
  kitchens: 0,
  bathrooms: 0,
  offices: 0,
  serviceAreas: 0,
  balconies: 0,
  penthouses: 0,
  pools: 0,
  bbqs: 0,
  distanceKm: 0,
  othersNote: '',
  customCounts: {},
};

function formatTeamWithPhones(names?: string[], phones?: string[]): string {
  if (!names || names.length === 0) return '';
  return names
    .map((name, idx) => {
      const phone = phones?.[idx]?.trim();
      return phone ? `${name} (${phone})` : name;
    })
    .join(', ');
}

function buildScheduleAlterationWhatsappMessage(
  insp: Inspection,
  alt: InspectionScheduleAlteration,
  clientName: string,
): string {
  const teamText =
    alt.newEmployeeNames.length > 0
      ? `\nFuncionário(s): ${alt.newEmployeeNames.join(', ')}`
      : '';
  const reasonText = alt.reason ? `\nMotivo: ${alt.reason}` : '';
  return `Olá, ${clientName}! Tudo bem?\n\nInformamos que houve uma alteração no agendamento da sua ${insp.category} (${insp.protocol}):\n• Nova Data: ${formatDateBR(alt.newDate)}\n• Novo Horário: ${alt.newTime}${teamText}${reasonText}\n\nJá registrei minha assinatura digital como Administrador confirmando esta alteração. Por favor, acesse o portal na aba "Minhas Vistorias" e faça sua assinatura digital confirmando o novo agendamento.`;
}

function normalizeRoomNameKey(name: string): string {
  return name.trim().toLowerCase();
}

async function storeRoomPhotoFile(file: File): Promise<string> {
  const lowerName = (file.name || '').toLowerCase();
  const isImage =
    file.type.startsWith('image/') ||
    /\.(jpg|jpeg|png|webp|gif|heic|heif|bmp|avif)$/.test(lowerName);
  if (!isImage) {
    throw new Error(`O arquivo "${file.name}" não é uma imagem válida.`);
  }
  const blob = await compressImage(file);
  const photoId = `insp-photo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return saveMediaBlob(photoId, blob);
}

const InspectionPhotoImg: React.FC<{
  src: string;
  alt: string;
  onClick: () => void;
}> = ({ src, alt, onClick }) => {
  const { url: resolvedUrl, loading, error } = useResolvedMediaState(src);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedUrl, src]);

  if (loading) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#EEF2F0] dark:bg-[#262B29] text-[#747E7A] dark:text-[#747E7A]">
        <Loader2 className="h-4 w-4 animate-spin text-[#161918] dark:text-[#F8FAF9]" />
      </div>
    );
  }
  if (error || imgFailed || !resolvedUrl) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#EEF2F0] dark:bg-[#262B29] text-[#747E7A] dark:text-[#747E7A]">
        <ImageOff className="h-4 w-4" />
      </div>
    );
  }
  return (
    <img
      src={resolvedUrl}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setImgFailed(true)}
      className="h-full w-full object-cover cursor-pointer"
      onClick={onClick}
    />
  );
};

const InspectionPhotoLightbox: React.FC<{
  src: string | null;
  onClose: () => void;
}> = ({ src, onClose }) => {
  const { url: resolvedUrl, loading, error } = useResolvedMediaState(src ?? undefined);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedUrl, src]);

  if (!src) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      {loading ? (
        <div className="flex h-32 w-48 items-center justify-center rounded-xl bg-slate-900 text-white">
          <Loader2 className="h-6 w-6 animate-spin text-[#047857] dark:text-[#10B981]" />
        </div>
      ) : error || imgFailed || !resolvedUrl ? (
        <div className="flex h-36 w-56 flex-col items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-center text-xs text-white/85">
          <ImageOff className="h-6 w-6 text-[#747E7A] dark:text-[#747E7A]" />
          <span>Foto indisponível neste dispositivo.</span>
        </div>
      ) : (
        <img
          src={resolvedUrl}
          alt="Foto ampliada da vistoria"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="max-h-[88vh] max-w-[92vw] rounded-xl object-contain"
        />
      )}
    </div>
  );
};

export const InspectionsView: React.FC<InspectionsViewProps> = ({
  userRole,
  inspections,
  appointments = [],
  employeeMaterialNotes = [],
  materialCatalog = [],
  materialExpenses = [],
  users,
  employees,
  currentUser,
  planPricingConfig,
  preselectedInspectionId,
  onClearPreselectedInspection,
  onRefresh,
  onGoToPlans,
  onGoToProposals,
}) => {
  const isAdmin = userRole === 'admin';
  const isEmployee = userRole === 'employee';
  const canEditTechnical = isAdmin || isEmployee;
  const configuredRoomItems = getConfiguredRoomItems(planPricingConfig);
  const dynamicCountFields: Array<{ key: string; label: string; isCountableRoom: boolean }> = [
    { key: 'totalRooms', label: 'Total de Cômodos', isCountableRoom: false },
    ...configuredRoomItems.map((item) => ({
      key: item.key,
      label: item.label,
      isCountableRoom: isCountableRoomItem(item),
    })),
  ];
  const supportWhatsappNumber = (
    planPricingConfig?.supportWhatsapp || SUPPORT_WHATSAPP_NUMBER
  ).replace(/\D/g, '');

  const [sectionTab, setSectionTab] = useState<'inicial' | 'outras' | 'canceladas'>(() => {
    if (preselectedInspectionId) {
      const target = inspections.find((i) => i.id === preselectedInspectionId);
      if (target && target.category !== 'Vistoria Inicial') return 'outras';
    }
    return 'inicial';
  });
  const [initialStageTab, setInitialStageTab] = useState<'andamento' | 'concluidos'>(() => {
    if (preselectedInspectionId) {
      const target = inspections.find((i) => i.id === preselectedInspectionId);
      if (target && target.category === 'Vistoria Inicial' && isInspectionConcluded(target)) {
        return 'concluidos';
      }
    }
    return 'andamento';
  });
  const [cancelledTypeFilter, setCancelledTypeFilter] = useState<
    'todas' | 'inicial' | 'servico'
  >('todas');
  const [selectedCancelledId, setSelectedCancelledId] = useState<string | null>(null);
  const [clientFilterId, setClientFilterId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [selectedInspectionId, setSelectedInspectionId] = useState<string | null>(
    preselectedInspectionId || null,
  );
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);
  const [lightboxMedia, setLightboxMedia] = useState<ServiceRequestMedia | null>(null);
  const [cancelDossierUser, setCancelDossierUser] = useState<UserPublic | null>(null);

  // Admin / Technical Editor State
  const [counts, setCounts] = useState<InspectionCounts>(DEFAULT_COUNTS);
  const [rooms, setRooms] = useState<InspectionRoom[]>([]);
  const [technicalSummary, setTechnicalSummary] = useState('');
  const [matSearchQuery, setMatSearchQuery] = useState('');
  const [selectedMatId, setSelectedMatId] = useState<string>(materialCatalog[0]?.id || '');
  const [selectedMatQty, setSelectedMatQty] = useState<string>('1');
  const [draftMaterials, setDraftMaterials] = useState<
    Array<{ materialId: string; quantity: number }>
  >([]);
  const [uploadingPhotoKey, setUploadingPhotoKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const countsRef = useRef(counts);
  const roomsRef = useRef(rooms);
  const technicalSummaryRef = useRef(technicalSummary);
  const draftMaterialsRef = useRef(draftMaterials);
  useEffect(() => {
    countsRef.current = counts;
  }, [counts]);
  useEffect(() => {
    roomsRef.current = rooms;
  }, [rooms]);
  useEffect(() => {
    technicalSummaryRef.current = technicalSummary;
  }, [technicalSummary]);
  useEffect(() => {
    draftMaterialsRef.current = draftMaterials;
  }, [draftMaterials]);

  useEffect(() => {
    if (materialCatalog.length > 0 && !materialCatalog.some((m) => m.id === selectedMatId)) {
      setSelectedMatId(materialCatalog[0].id);
    }
  }, [materialCatalog, selectedMatId]);

  // Digital Signature State (reused across Employee, Client, and Admin sign-off)
  const [acceptedTerm, setAcceptedTerm] = useState(false);
  const [signMode, setSignMode] = useState<'draw' | 'type'>('draw');
  const [typedSignature, setTypedSignature] = useState(currentUser.name);
  const [signing, setSigning] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  // Chegada no local (Etapa 1: Cheguei no Local + Etapa 2: Fui Recebido no Local) & Materiais
  const [showCheckinStep, setShowCheckinStep] = useState(false);
  const [checkinPhoto, setCheckinPhoto] = useState<ServiceRequestMedia | null>(null);
  const [showCheckinCamera, setShowCheckinCamera] = useState(false);
  const [checkinSubmitting, setCheckinSubmitting] = useState(false);
  const [showArrivalEmployeePad, setShowArrivalEmployeePad] = useState(false);
  const [showArrivalClientPad, setShowArrivalClientPad] = useState(false);
  const [arrivalSubmitting, setArrivalSubmitting] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [cancellingLinkedApt, setCancellingLinkedApt] = useState<Appointment | null>(null);
  const [cancelReasonType, setCancelReasonType] = useState<'client_absent' | 'client_declined'>('client_absent');
  const [cancelDoorPhoto, setCancelDoorPhoto] = useState<ServiceRequestMedia | null>(null);
  const [showCancelDoorCamera, setShowCancelDoorCamera] = useState(false);
  const [cancelNotes, setCancelNotes] = useState('');
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [confirmingDeliveryNoteId, setConfirmingDeliveryNoteId] = useState<string | null>(null);
  const [confirmingClientReceiptNoteId, setConfirmingClientReceiptNoteId] = useState<string | null>(null);
  const [materialConfirmSubmitting, setMaterialConfirmSubmitting] = useState(false);
  const [isAlteringSchedule, setIsAlteringSchedule] = useState(false);
  const [alterDate, setAlterDate] = useState('');
  const [alterTime, setAlterTime] = useState('09:00');
  const [alterEmployeeIds, setAlterEmployeeIds] = useState<string[]>([]);
  const [alterSignatureEmployeeId, setAlterSignatureEmployeeId] = useState('');
  const [alterReason, setAlterReason] = useState('');
  const [alterSubmitting, setAlterSubmitting] = useState(false);
  const [clientAlterSignSubmitting, setClientAlterSignSubmitting] = useState(false);
  const [employeeAlterSignSubmitting, setEmployeeAlterSignSubmitting] = useState(false);
  const [cancellingInspection, setCancellingInspection] = useState<Inspection | null>(null);
  const [cancelInspectionReason, setCancelInspectionReason] = useState('');
  const [cancelInspectionSubmitting, setCancelInspectionSubmitting] = useState(false);
  const [cancelInspectionError, setCancelInspectionError] = useState<string | null>(null);
  const [cancelConfirmSubmitting, setCancelConfirmSubmitting] = useState(false);
  const [finalizeNoClientMode, setFinalizeNoClientMode] = useState(false);
  const [finalizeNoClientReason, setFinalizeNoClientReason] = useState('');
  const [finalizeNoClientSubmitting, setFinalizeNoClientSubmitting] = useState(false);
  const [cameraTarget, setCameraTarget] = useState<{
    roomId: string;
    photoGroup: 'photos' | 'beforePhotos' | 'afterPhotos';
    label: string;
  } | null>(null);

  const autoExpiredRefreshIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const newlyExpired = appointments.filter((apt) => {
      if (
        apt.status !== 'Agendado' ||
        apt.clientOutOfPlan ||
        (apt.arrivalCheckinEmployeeSignature && apt.arrivalCheckinPhoto) ||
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
    setShowArrivalEmployeePad(false);
    void onRefresh();
  }, [appointments, nowMs, onRefresh]);

  const initialInspectionsAll = inspections.filter(
    (i) => i.category === 'Vistoria Inicial',
  );
  const otherInspectionsAll = inspections.filter(
    (i) => i.category !== 'Vistoria Inicial',
  );

  const filterByClientAndSearch = (list: Inspection[]) => {
    const q = searchQuery.trim().toLowerCase();
    return list.filter((insp) => {
      if (clientFilterId === '__out_of_plan__') {
        if (!insp.clientOutOfPlan) return false;
      } else if (clientFilterId !== 'all' && insp.clientId !== clientFilterId) {
        return false;
      }
      if (!q) return true;
      return (
        insp.clientName.toLowerCase().includes(q) ||
        insp.protocol.toLowerCase().includes(q) ||
        insp.clientAddress.toLowerCase().includes(q)
      );
    });
  };

  const initialInProgressAll = initialInspectionsAll.filter(
    (i) => !isInspectionConcluded(i),
  );
  const initialConcludedAll = initialInspectionsAll.filter((i) =>
    isInspectionConcluded(i),
  );

  const initialInProgressFiltered = filterByClientAndSearch(initialInProgressAll);
  const initialConcludedFiltered = filterByClientAndSearch(initialConcludedAll);
  const otherInspectionsFiltered = filterByClientAndSearch(otherInspectionsAll);

  const visibleInspections =
    sectionTab === 'inicial'
      ? initialStageTab === 'concluidos'
        ? initialConcludedFiltered
        : initialInProgressFiltered
      : sectionTab === 'outras'
        ? otherInspectionsFiltered
        : [];

  const getCancelledInspectionKind = (
    apt: Appointment,
  ): 'Vistoria Inicial' | 'Vistoria de Serviço' => {
    if (apt.type === 'Vistoria Inicial') return 'Vistoria Inicial';
    return 'Vistoria de Serviço';
  };

  const cancelledInspectionsAll = appointments
    .filter(
      (a) =>
        a.status === 'Cancelado' &&
        (a.type === 'Vistoria Inicial' ||
          a.type === 'Vistoria de Serviço' ||
          Boolean(a.inspectionId)),
    )
    .sort((a, b) =>
      (b.cancelledAt || `${b.date}T${b.time || '00:00'}`).localeCompare(
        a.cancelledAt || `${a.date}T${a.time || '00:00'}`,
      ),
    );

  const cancelledInitialAll = cancelledInspectionsAll.filter(
    (a) => getCancelledInspectionKind(a) === 'Vistoria Inicial',
  );
  const cancelledServiceAll = cancelledInspectionsAll.filter(
    (a) => getCancelledInspectionKind(a) !== 'Vistoria Inicial',
  );

  const visibleCancelledInspections = (
    cancelledTypeFilter === 'inicial'
      ? cancelledInitialAll
      : cancelledTypeFilter === 'servico'
        ? cancelledServiceAll
        : cancelledInspectionsAll
  ).filter((apt) => {
    if (clientFilterId === '__out_of_plan__') {
      if (!apt.clientOutOfPlan) return false;
    } else if (clientFilterId !== 'all' && apt.clientId !== clientFilterId) {
      return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      apt.clientName.toLowerCase().includes(q) ||
      (apt.protocol || '').toLowerCase().includes(q) ||
      apt.address.toLowerCase().includes(q) ||
      apt.title.toLowerCase().includes(q) ||
      (apt.cancellationReason || '').toLowerCase().includes(q) ||
      (apt.cancelledByName || '').toLowerCase().includes(q) ||
      (apt.assignedEmployeeNames ?? []).some((n) => n.toLowerCase().includes(q))
    );
  });

  const activeCancelledApt =
    visibleCancelledInspections.find((a) => a.id === selectedCancelledId) || null;

  const activeInspection = inspections.find((i) => i.id === selectedInspectionId) || null;

  const getClientInitialRooms = (targetClientId: string): InspectionRoom[] => {
    const candidates = inspections.filter(
      (i) => i.clientId === targetClientId && i.category === 'Vistoria Inicial',
    );
    const concluded = candidates.find((i) => isInspectionConcluded(i));
    const target =
      concluded ??
      candidates.find((i) => Array.isArray(i.rooms) && i.rooms.length > 0) ??
      candidates[0];
    if (!target) return [];
    if (Array.isArray(target.rooms) && target.rooms.length > 0) {
      return target.rooms;
    }
    if (computeTotalRoomsCount(target.counts, planPricingConfig) > 0) {
      return buildRoomsFromCounts(target.counts, [], planPricingConfig, false);
    }
    return [];
  };

  const resolveInitialEditorRooms = (insp: Inspection): InspectionRoom[] => {
    if (insp.rooms.length > 0) return insp.rooms;
    if (
      insp.category === 'Vistoria Inicial' &&
      insp.status === 'Em Preenchimento' &&
      !insp.employeeSignature &&
      !insp.signature &&
      computeTotalRoomsCount(insp.counts, planPricingConfig) > 0
    ) {
      return buildRoomsFromCounts(insp.counts, [], planPricingConfig, false);
    }
    const shouldAutoImport =
      insp.status === 'Em Preenchimento' &&
      !insp.employeeSignature &&
      !insp.signature &&
      insp.category === 'Vistoria de Serviço' &&
      !insp.serviceRequestId;
    if (!shouldAutoImport) return insp.rooms;
    const initRooms = getClientInitialRooms(insp.clientId);
    if (initRooms.length === 0) return insp.rooms;
    return initRooms.map((r, idx) => ({
      id: `rm-init-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      name: r.name,
      notes: '',
      photos: [],
      ...(insp.category === 'Vistoria de Serviço'
        ? { beforePhotos: [], afterPhotos: [] }
        : {}),
    }));
  };

  useEffect(() => {
    if (preselectedInspectionId) {
      const target = inspections.find((i) => i.id === preselectedInspectionId);
      if (target) {
        if (target.category === 'Vistoria Inicial') {
          setSectionTab('inicial');
          setInitialStageTab(isInspectionConcluded(target) ? 'concluidos' : 'andamento');
        } else {
          setSectionTab('outras');
        }
        setSelectedInspectionId(target.id);
        setCounts(
          target.category === 'Vistoria Inicial'
            ? {
                ...target.counts,
                totalRooms: computeTotalRoomsCount(target.counts, planPricingConfig),
              }
            : target.counts,
        );
        setRooms(resolveInitialEditorRooms(target));
        setTechnicalSummary(target.technicalSummary);
        setDraftMaterials(
          (target.materialsUsed ?? []).map((m) => ({
            materialId: m.materialId,
            quantity: m.quantity,
          })),
        );
        setAcceptedTerm(false);
        setHasDrawn(false);
        setIsAlteringSchedule(false);
      }
      onClearPreselectedInspection?.();
    }
  }, [preselectedInspectionId, inspections, onClearPreselectedInspection]);

  const loadInspectionIntoEditor = (insp: Inspection) => {
    setSelectedInspectionId(insp.id);
    setCounts(
      insp.category === 'Vistoria Inicial'
        ? {
            ...insp.counts,
            totalRooms: computeTotalRoomsCount(insp.counts, planPricingConfig),
          }
        : insp.counts,
    );
    setRooms(resolveInitialEditorRooms(insp));
    setTechnicalSummary(insp.technicalSummary);
    setDraftMaterials(
      (insp.materialsUsed ?? []).map((m) => ({
        materialId: m.materialId,
        quantity: m.quantity,
      })),
    );
    setMatSearchQuery('');
    setAcceptedTerm(false);
    setHasDrawn(false);
    setShowArrivalEmployeePad(false);
    setShowArrivalClientPad(false);
    setConfirmingDeliveryNoteId(null);
    setConfirmingClientReceiptNoteId(null);
    setIsAlteringSchedule(false);
    setError(null);
    setFeedback(null);
  };

  useEffect(() => {
    if (sectionTab === 'canceladas') {
      if (
        selectedCancelledId &&
        !visibleCancelledInspections.some((a) => a.id === selectedCancelledId)
      ) {
        setSelectedCancelledId(null);
      }
      return;
    }
    if (
      selectedInspectionId &&
      !visibleInspections.some((i) => i.id === selectedInspectionId)
    ) {
      setSelectedInspectionId(null);
    }
  }, [
    sectionTab,
    initialStageTab,
    cancelledTypeFilter,
    clientFilterId,
    searchQuery,
    inspections,
    appointments,
    selectedCancelledId,
    selectedInspectionId,
  ]);

  const handleCountFieldChange = (fieldKey: string, rawVal: number) => {
    if (fieldKey === 'totalRooms') return;
    const safeVal = Math.max(0, Math.floor(Number.isFinite(rawVal) ? rawVal : 0));
    const nextWithField = setInspectionCountValue(countsRef.current, fieldKey, safeVal);
    const nextCounts: InspectionCounts = {
      ...nextWithField,
      totalRooms: computeTotalRoomsCount(nextWithField, planPricingConfig),
    };
    countsRef.current = nextCounts;
    setCounts(nextCounts);

    const fieldDef = dynamicCountFields.find((f) => f.key === fieldKey);
    if (
      fieldDef?.isCountableRoom &&
      activeInspection?.category === 'Vistoria Inicial'
    ) {
      const nextRooms = buildRoomsFromCounts(
        nextCounts,
        roomsRef.current,
        planPricingConfig,
        false,
      );
      roomsRef.current = nextRooms;
      setRooms(nextRooms);
    }
  };

  const handleAddMaterialToNota = (overrideMatId?: string) => {
    const targetId = overrideMatId || selectedMatId;
    const qty = Number(selectedMatQty);
    if (!targetId || !Number.isFinite(qty) || qty <= 0) return;
    setDraftMaterials((prev) => {
      const existing = prev.find((m) => m.materialId === targetId);
      if (existing) {
        return prev.map((m) =>
          m.materialId === targetId
            ? { ...m, quantity: Number((m.quantity + qty).toFixed(2)) }
            : m,
        );
      }
      return [...prev, { materialId: targetId, quantity: Number(qty.toFixed(2)) }];
    });
    setSelectedMatQty('1');
  };

  const persistDraftRooms = async (nextRooms: InspectionRoom[]) => {
    if (!activeInspection || isReadOnlyInspection) return;
    await apiFetch<Inspection>(`/api/admin/inspections/${activeInspection.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        counts: countsRef.current,
        rooms: nextRooms,
        technicalSummary: technicalSummaryRef.current,
        ...(activeInspection.category === 'Vistoria de Serviço'
          ? { materialsUsed: draftMaterialsRef.current }
          : {}),
      }),
    });
    await onRefresh();
  };

  const handleRoomPhotoUpload = async (
    roomId: string,
    files: File[],
    photoGroup: 'photos' | 'beforePhotos' | 'afterPhotos' = 'photos',
  ) => {
    if (!files || files.length === 0) return;
    setError(null);
    const key = `${roomId}:${photoGroup}`;
    setUploadingPhotoKey(key);
    try {
      const storedRefs: string[] = [];
      const newTimestamps: Record<string, string> = {};
      for (const file of files) {
        const uploadedAtIso = new Date().toISOString();
        const ref = await storeRoomPhotoFile(file);
        storedRefs.push(ref);
        newTimestamps[ref] = uploadedAtIso;
      }
      const nextRooms = roomsRef.current.map((r) => {
        if (r.id !== roomId) return r;
        const mergedTimestamps = {
          ...(r.photoUploadTimestamps ?? {}),
          ...newTimestamps,
        };
        if (photoGroup === 'beforePhotos') {
          return {
            ...r,
            beforePhotos: [...(r.beforePhotos ?? []), ...storedRefs],
            photoUploadTimestamps: mergedTimestamps,
          };
        }
        if (photoGroup === 'afterPhotos') {
          return {
            ...r,
            afterPhotos: [...(r.afterPhotos ?? []), ...storedRefs],
            photoUploadTimestamps: mergedTimestamps,
          };
        }
        return {
          ...r,
          photos: [...r.photos, ...storedRefs],
          photoUploadTimestamps: mergedTimestamps,
        };
      });
      roomsRef.current = nextRooms;
      setRooms(nextRooms);
      await persistDraftRooms(nextRooms);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível processar uma das imagens selecionadas.',
      );
    } finally {
      setUploadingPhotoKey(null);
    }
  };

  const handleRemoveRoomPhoto = async (
    roomId: string,
    photoGroup: 'photos' | 'beforePhotos' | 'afterPhotos',
    indexToRemove: number,
  ) => {
    setError(null);
    const nextRooms = roomsRef.current.map((r) => {
      if (r.id !== roomId) return r;
      if (photoGroup === 'beforePhotos') {
        return {
          ...r,
          beforePhotos: (r.beforePhotos ?? []).filter((_, i) => i !== indexToRemove),
        };
      }
      if (photoGroup === 'afterPhotos') {
        return {
          ...r,
          afterPhotos: (r.afterPhotos ?? []).filter((_, i) => i !== indexToRemove),
        };
      }
      return {
        ...r,
        photos: r.photos.filter((_, i) => i !== indexToRemove),
      };
    });
    roomsRef.current = nextRooms;
    setRooms(nextRooms);
    try {
      await persistDraftRooms(nextRooms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar fotos da vistoria.');
    }
  };

  const handleSaveInspection = async (targetStatus?: InspectionStatus) => {
    if (!activeInspection) return;
    setError(null);
    setFeedback(null);
    if (isBlockedByArrival) {
      setError(
        'Não é possível preencher, alterar ou enviar a vistoria antes de o funcionário chegar ao local, confirmar a chegada e o cliente assinar confirmando que aceitou ele na casa.',
      );
      return;
    }
    const nextStatus = targetStatus ?? activeInspection.status;
    const currentCategory = activeInspection.category;
    if (
      nextStatus === 'Aguardando Assinatura' &&
      !activeInspection.employeeSignature
    ) {
      if (rooms.length === 0) {
        setError(
          currentCategory === 'Vistoria Inicial'
            ? 'Preencha pelo menos 1 cômodo no Mapeamento Estrutural do Imóvel e tire pelo menos 1 foto na hora de cada cômodo antes de enviar para assinatura.'
            : `Adicione pelo menos 1 cômodo com foto na ${currentCategory} antes de enviar para assinatura.`,
        );
        return;
      }

      const isStandaloneFollowup =
        currentCategory === 'Vistoria de Serviço' && !activeInspection?.serviceRequestId;

      if (isStandaloneFollowup && activeInspection) {
        const initRooms = getClientInitialRooms(activeInspection.clientId);
        if (initRooms.length > 0) {
          const existingKeys = new Set(rooms.map((r) => normalizeRoomNameKey(r.name)));
          const missingInit = initRooms.filter(
            (ir) => !existingKeys.has(normalizeRoomNameKey(ir.name)),
          );
          if (missingInit.length > 0) {
            setError(
              `Na ${currentCategory}, todos os cômodos selecionados na Vistoria Inicial são obrigatórios. Faltam incluir: ${missingInit.map((r) => r.name).join(', ')}.`,
            );
            return;
          }
        }
      }

      if (currentCategory === 'Vistoria de Serviço') {
        const incompleteRooms: string[] = [];
        for (const room of rooms) {
          const hasBefore = (room.beforePhotos?.length ?? 0) > 0;
          const hasAfter = (room.afterPhotos?.length ?? 0) > 0;
          if (!hasBefore || !hasAfter) {
            const missingParts = [
              !hasBefore ? 'Antes' : null,
              !hasAfter ? 'Depois' : null,
            ]
              .filter(Boolean)
              .join(' e ');
            incompleteRooms.push(`${room.name} (falta ${missingParts})`);
          }
        }
        if (incompleteRooms.length > 0) {
          setError(
            `Na Vistoria de Serviço, é obrigatório tirar fotos do ANTES e do DEPOIS de cada cômodo antes de entregar. Pendências: ${incompleteRooms.join('; ')}.`,
          );
          return;
        }
      } else {
        const missingRooms = rooms
          .filter((r) => r.photos.length === 0)
          .map((r) => r.name || 'Cômodo sem nome');
        if (missingRooms.length > 0) {
          setError(
            `Na ${currentCategory}, é obrigatório tirar pelo menos 1 foto na hora de cada cômodo selecionado antes de entregar. Faltam fotos em: ${missingRooms.join(', ')}.`,
          );
          return;
        }
      }
    }
    setSaving(true);
    try {
      const normalizedCounts =
        activeInspection.category === 'Vistoria Inicial'
          ? {
              ...counts,
              totalRooms: computeTotalRoomsCount(counts, planPricingConfig),
            }
          : counts;
      const updated = await apiFetch<Inspection>(
        `/api/admin/inspections/${activeInspection.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            status: nextStatus,
            counts: normalizedCounts,
            rooms,
            technicalSummary,
            ...(activeInspection.category === 'Vistoria de Serviço'
              ? { materialsUsed: draftMaterials }
              : {}),
          }),
        },
      );
      await onRefresh();
      setAcceptedTerm(false);
      setHasDrawn(false);
      const respId = updated.signatureEmployeeId || updated.assignedEmployeeIds?.[0];
      const respName =
        updated.signatureEmployeeName ||
        employees.find((e) => e.id === respId)?.name ||
        'funcionário responsável';
      setFeedback(
        updated.status === 'Aguardando Assinatura'
          ? isEmployee
            ? !respId || currentUser.id === respId
              ? `Vistoria ${updated.protocol} enviada! Agora assine abaixo como responsável técnico.`
              : `Vistoria ${updated.protocol} enviada! A assinatura técnica foi liberada apenas para ${respName}.`
            : `Vistoria ${updated.protocol} liberada para assinatura.`
          : `Vistoria ${updated.protocol} atualizada.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar vistoria.');
    } finally {
      setSaving(false);
    }
  };

  const openScheduleAlteration = (insp: Inspection) => {
    setError(null);
    setFeedback(null);
    setAlterDate(insp.date);
    setAlterTime(insp.scheduledTime || '09:00');
    const empIds = [...(insp.assignedEmployeeIds ?? [])];
    setAlterEmployeeIds(empIds);
    setAlterSignatureEmployeeId(insp.signatureEmployeeId || empIds[0] || '');
    setAlterReason('');
    setIsAlteringSchedule(true);
  };

  const toggleAlterEmployeeSelection = (empId: string) => {
    setAlterEmployeeIds((prev) => {
      const next = prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId];
      setAlterSignatureEmployeeId((currSig) => {
        if (next.length === 0) return '';
        if (next.length === 1) return next[0];
        return currSig && next.includes(currSig) ? currSig : next[0];
      });
      return next;
    });
  };

  const handleConfirmScheduleAlteration = async (adminSignature: InspectionSignature) => {
    if (!activeInspection || !isAdmin) return;
    setError(null);
    setFeedback(null);
    if (!alterDate) {
      setError('Informe a nova data da vistoria.');
      return;
    }
    if (!alterTime) {
      setError('Informe o novo horário da vistoria.');
      return;
    }
    if (
      activeInspection.category === 'Vistoria de Serviço' &&
      employees.length > 0 &&
      alterEmployeeIds.length === 0
    ) {
      setError('Selecione pelo menos 1 funcionário para realizar a Vistoria de Serviço.');
      return;
    }
    setAlterSubmitting(true);
    try {
      const updated = await apiFetch<Inspection>(
        `/api/admin/inspections/${activeInspection.id}/alter-schedule`,
        {
          method: 'POST',
          body: JSON.stringify({
            date: alterDate,
            scheduledTime: alterTime,
            assignedEmployeeIds: alterEmployeeIds,
            signatureEmployeeId: alterSignatureEmployeeId || alterEmployeeIds[0] || '',
            reason: alterReason.trim(),
            adminSignature,
          }),
        },
      );
      await onRefresh();
      setIsAlteringSchedule(false);
      setAlterReason('');
      setFeedback(
        `Alteração da ${updated.category} (${updated.protocol}) assinada e salva! Agora envie pelo botão do WhatsApp Business para o cliente assinar.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao salvar alteração de agendamento.',
      );
    } finally {
      setAlterSubmitting(false);
    }
  };

  const handleClientSignScheduleAlteration = async (
    alterationId: string,
    clientSig: InspectionSignature,
  ) => {
    if (!activeInspection) return;
    setError(null);
    setFeedback(null);
    setClientAlterSignSubmitting(true);
    try {
      await apiFetch<Inspection>(
        `/api/inspections/${activeInspection.id}/sign-schedule-alteration`,
        {
          method: 'POST',
          body: JSON.stringify({
            alterationId,
            mode: clientSig.mode,
            data: clientSig.data,
            signerName: clientSig.signerName,
          }),
        },
      );
      await onRefresh();
      setFeedback(
        `Alteração da vistoria ${activeInspection.protocol} assinada e confirmada com sucesso!`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao registrar sua assinatura na alteração.',
      );
    } finally {
      setClientAlterSignSubmitting(false);
    }
  };

  const handleEmployeeSignScheduleAlteration = async (
    alterationId: string,
    empSig: InspectionSignature,
  ) => {
    if (!activeInspection) return;
    setError(null);
    setFeedback(null);
    setEmployeeAlterSignSubmitting(true);
    try {
      await apiFetch<Inspection>(
        `/api/inspections/${activeInspection.id}/sign-schedule-alteration`,
        {
          method: 'POST',
          body: JSON.stringify({
            alterationId,
            mode: empSig.mode,
            data: empSig.data,
            signerName: empSig.signerName,
          }),
        },
      );
      await onRefresh();
      setFeedback(
        `Assinatura do funcionário registrada para a alteração da vistoria ${activeInspection.protocol}!`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao registrar assinatura do funcionário na alteração.',
      );
    } finally {
      setEmployeeAlterSignSubmitting(false);
    }
  };

  const handleConfirmCancelInspection = async (adminSignature: InspectionSignature) => {
    if (!cancellingInspection || !isAdmin) return;
    setCancelInspectionError(null);
    const trimmedReason = cancelInspectionReason.trim();
    if (trimmedReason.length < 5) {
      setCancelInspectionError(
        'Informe o motivo do cancelamento da vistoria (mínimo de 5 caracteres).',
      );
      return;
    }
    setCancelInspectionSubmitting(true);
    try {
      const targetProtocol = cancellingInspection.protocol;
      const targetCategory = cancellingInspection.category;
      const res = await apiFetch<{
        ok: boolean;
        pending: boolean;
        requiresEmployeeSignature?: boolean;
      }>(`/api/admin/inspections/${cancellingInspection.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({
          reason: trimmedReason,
          adminSignature,
        }),
      });
      setCancellingInspection(null);
      setCancelInspectionReason('');
      setIsAlteringSchedule(false);
      await onRefresh();
      setFeedback(
        `Cancelamento de ${targetCategory} (${targetProtocol}) assinado pelo Administrador e enviado para confirmação do cliente${res.requiresEmployeeSignature ? ' e do funcionário' : ''}.`,
      );
    } catch (err) {
      setCancelInspectionError(
        err instanceof Error ? err.message : 'Erro ao iniciar cancelamento da vistoria.',
      );
    } finally {
      setCancelInspectionSubmitting(false);
    }
  };

  const handleConfirmPendingCancellation = async (
    targetRole: 'client' | 'employee',
    sig: InspectionSignature,
  ) => {
    if (!activeInspection) return;
    setError(null);
    setFeedback(null);
    setCancelConfirmSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; finalized: boolean }>(
        `/api/inspections/${activeInspection.id}/confirm-cancellation`,
        {
          method: 'POST',
          body: JSON.stringify(
            targetRole === 'employee'
              ? { employeeSignature: sig }
              : { clientSignature: sig },
          ),
        },
      );
      await onRefresh();
      if (res.finalized) {
        setSelectedInspectionId(null);
        setFeedback(
          `Cancelamento da ${activeInspection.category} (${activeInspection.protocol}) confirmado por todas as assinaturas e enviado para a aba Canceladas.`,
        );
      } else {
        setFeedback(
          'Sua assinatura de cancelamento foi registrada! Aguardando a assinatura restante para concluir.',
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao confirmar assinatura do cancelamento.',
      );
    } finally {
      setCancelConfirmSubmitting(false);
    }
  };

  const handleFinalizeCancelWithoutClient = async () => {
    if (!activeInspection || !isAdmin) return;
    setError(null);
    setFeedback(null);
    setFinalizeNoClientSubmitting(true);
    try {
      const proto = activeInspection.protocol;
      await apiFetch(`/api/inspections/${activeInspection.id}/finalize-cancellation-without-client`, {
        method: 'POST',
        body: JSON.stringify({
          reason: finalizeNoClientReason.trim() || undefined,
        }),
      });
      setFinalizeNoClientMode(false);
      setFinalizeNoClientReason('');
      setSelectedInspectionId(null);
      await onRefresh();
      setFeedback(
        `Vistoria ${proto} concluída com provas via WhatsApp Business e arquivada na aba Canceladas.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao finalizar cancelamento com provas via WhatsApp Business.',
      );
    } finally {
      setFinalizeNoClientSubmitting(false);
    }
  };

  // Canvas drawing helpers
  const getCanvasPoint = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startDrawing = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    isDrawingRef.current = true;
    setHasDrawn(true);
    const { x, y } = getCanvasPoint(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#161918';
  };

  const drawMove = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    if (!isDrawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCanvasPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    isDrawingRef.current = false;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const handleSignInspection = async (target: 'employee' | 'client' | 'admin') => {
    if (!activeInspection) return;
    setError(null);
    if (isBlockedByArrival) {
      setError(
        'Não é possível assinar a vistoria antes de o funcionário chegar ao local, confirmar a chegada e o cliente assinar confirmando que aceitou ele na casa.',
      );
      return;
    }
    if (!acceptedTerm) {
      setError(
        target === 'employee'
          ? 'Confirme a declaração do responsável técnico antes de assinar.'
          : target === 'admin'
            ? 'Confirme o Termo de Responsabilidade do Administrador antes de assinar.'
            : 'Leia e marque a confirmação do Termo de Conferência e Aceite.',
      );
      return;
    }

    let sigData = '';
    if (signMode === 'draw') {
      if (!hasDrawn || !canvasRef.current) {
        setError('Desenhe sua assinatura no quadro antes de confirmar.');
        return;
      }
      sigData = await compressImageToDataUrl(
        canvasRef.current.toDataURL('image/png'),
        { maxDimension: 600, quality: 0.75 },
      );
    } else {
      if (typedSignature.trim().length < 3) {
        setError('Digite seu nome completo para assinatura digital.');
        return;
      }
      sigData = typedSignature.trim();
    }

    setSigning(true);
    try {
      const endpoint =
        target === 'employee'
          ? `/api/inspections/${activeInspection.id}/sign-employee`
          : target === 'admin'
            ? `/api/inspections/${activeInspection.id}/sign-admin`
            : `/api/inspections/${activeInspection.id}/sign`;
      await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          mode: signMode,
          data: sigData,
          signerName: currentUser.name,
        }),
      });
      await onRefresh();
      setAcceptedTerm(false);
      setHasDrawn(false);
      if (target === 'admin' && activeInspection.category === 'Vistoria Inicial') {
        setSectionTab('inicial');
        setInitialStageTab('concluidos');
      }
      setFeedback(
        target === 'employee'
          ? 'Assinatura do funcionário registrada! Peça ao cliente para abrir o aplicativo dele, conferir tudo e assinar.'
          : target === 'admin'
            ? 'Assinatura do Administrador registrada! Vistoria concluída e pronta para iniciar o plano.'
            : 'Assinatura do cliente registrada com sucesso!',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao assinar vistoria.');
    } finally {
      setSigning(false);
    }
  };

  const handleCaptureCheckinPhoto = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    try {
      const uploadedAt = new Date().toISOString();
      const compressed = await compressImage(file);
      const photoId = `checkin-insp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const refUrl = await saveMediaBlob(photoId, compressed, undefined, uploadedAt);
      setCheckinPhoto({
        id: photoId,
        type: 'image',
        dataUrl: refUrl,
        name: file.name || 'cheguei-no-local.jpg',
        sizeBytes: compressed.size,
        uploadedAt,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao registrar a foto de chegada no local.',
      );
    }
  };

  const handleInspectionEmployeeCheckin = async (sig: InspectionSignature) => {
    if (!linkedAppointment) return;
    const win = getEmployeeArrivalWindowInfo(
      linkedAppointment.date,
      linkedAppointment.time,
    );
    if (!win.canConfirm) {
      if (win.phase === 'before_window') {
        setError(
          `"Cheguei no Local" só libera ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} minutos antes do horário agendado (às ${win.windowStartFormatted}) até ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} minutos depois (às ${win.windowEndFormatted}).`,
        );
      } else if (win.phase === 'expired') {
        setError(
          `O prazo encerrou às ${win.windowEndFormatted} (15 minutos após o horário agendado). O atendimento foi cancelado automaticamente.`,
        );
        setShowCheckinStep(false);
        await onRefresh();
      } else {
        setError('Horário do agendamento inválido para registrar chegada no local.');
      }
      return;
    }
    if (!checkinPhoto) {
      setError('Tire uma foto ao vivo pela câmera no local (sem álbum) antes de assinar.');
      return;
    }
    setError(null);
    setFeedback(null);
    setCheckinSubmitting(true);
    try {
      await apiFetch(`/api/appointments/${linkedAppointment.id}/checkin`, {
        method: 'POST',
        body: JSON.stringify({ photo: checkinPhoto, employeeSignature: sig }),
      });
      await onRefresh();
      setShowCheckinStep(false);
      setCheckinPhoto(null);
      setFeedback(
        'Etapa 1 concluída ("Cheguei no Local")! Agora o botão "Fui Recebido no Local" foi liberado.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar "Cheguei no Local".');
      await onRefresh();
    } finally {
      setCheckinSubmitting(false);
    }
  };

  const handleInspectionEmployeeArrival = async (sig: InspectionSignature) => {
    if (!linkedAppointment) return;
    if (
      !linkedAppointment.arrivalCheckinEmployeeSignature ||
      !linkedAppointment.arrivalCheckinPhoto
    ) {
      setError(
        'Conclua primeiro "Cheguei no Local" (foto na hora pela câmera + assinatura do funcionário) para liberar "Fui Recebido no Local".',
      );
      return;
    }
    const win = getEmployeeArrivalWindowInfo(
      linkedAppointment.date,
      linkedAppointment.time,
    );
    if (!win.canConfirm) {
      if (win.phase === 'before_window') {
        setError(
          `"Fui Recebido no Local" só libera ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} minutos antes do horário agendado (às ${win.windowStartFormatted}) e encerra ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} minutos depois (às ${win.windowEndFormatted}).`,
        );
      } else if (win.phase === 'expired') {
        setError(
          `O prazo para "Fui Recebido no Local" encerrou às ${win.windowEndFormatted} (15 minutos após o horário agendado).`,
        );
        setShowArrivalEmployeePad(false);
        await onRefresh();
      } else {
        setError(
          'Horário do agendamento inválido para confirmar o recebimento no local.',
        );
      }
      return;
    }
    setError(null);
    setFeedback(null);
    setArrivalSubmitting(true);
    try {
      await apiFetch(`/api/appointments/${linkedAppointment.id}/start`, {
        method: 'POST',
        body: JSON.stringify({ employeeSignature: sig }),
      });
      await onRefresh();
      setShowArrivalEmployeePad(false);
      setFeedback(
        '"Fui Recebido no Local" assinado! Agora o cliente deve assinar confirmando o recebimento no local para liberar a vistoria.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao confirmar "Fui Recebido no Local".');
      await onRefresh();
    } finally {
      setArrivalSubmitting(false);
    }
  };

  const handleCaptureCancelDoorPhoto = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    try {
      const uploadedAt = new Date().toISOString();
      const compressed = await compressImage(file);
      const photoId = `cancel-door-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const refUrl = await saveMediaBlob(photoId, compressed, undefined, uploadedAt);
      setCancelDoorPhoto({
        id: photoId,
        type: 'image',
        dataUrl: refUrl,
        name: file.name || 'cancelamento-local.jpg',
        sizeBytes: compressed.size,
        uploadedAt,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao registrar a foto ao vivo pela câmera.',
      );
    }
  };

  const openInspectionEmployeeCancelModal = (apt: Appointment) => {
    setError(null);
    const noShow = getClientNoShowWindowInfo(apt.date, apt.time, nowMs);
    setCancelReasonType(noShow.available ? 'client_absent' : 'client_declined');
    setCancellingLinkedApt(apt);
    setCancelDoorPhoto(null);
    setCancelNotes('');
  };

  const handleInspectionEmployeeCancelArrival = async (sig: InspectionSignature) => {
    if (!cancellingLinkedApt) return;
    const trimmedNotes = cancelNotes.trim();
    if (trimmedNotes.length < 5) {
      setError(
        'Justifique o motivo do cancelamento antes de assinar (mínimo de 5 caracteres).',
      );
      return;
    }
    if (!cancelDoorPhoto) {
      setError(
        'Tire uma foto ao vivo no local pela câmera (sem álbum/galeria) antes de assinar o cancelamento.',
      );
      return;
    }
    setError(null);
    setFeedback(null);
    setCancelSubmitting(true);
    try {
      await apiFetch(`/api/appointments/${cancellingLinkedApt.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({
          reasonType: cancelReasonType,
          reason: trimmedNotes,
          photo: cancelDoorPhoto,
          signature: sig,
        }),
      });
      await onRefresh();
      setCancellingLinkedApt(null);
      setCancelDoorPhoto(null);
      setCancelNotes('');
      setShowCheckinStep(false);
      setShowArrivalEmployeePad(false);
      setFeedback(
        'Cancelamento registrado com justificativa, foto ao vivo pela câmera e assinatura. Cliente e Administrador foram notificados.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao registrar cancelamento em campo.',
      );
    } finally {
      setCancelSubmitting(false);
    }
  };

  const handleInspectionClientArrival = async (sig: InspectionSignature) => {
    if (!linkedAppointment) return;
    setError(null);
    setFeedback(null);
    setArrivalSubmitting(true);
    try {
      await apiFetch(`/api/appointments/${linkedAppointment.id}/confirm-arrival`, {
        method: 'POST',
        body: JSON.stringify({ clientSignature: sig }),
      });
      await onRefresh();
      setShowArrivalClientPad(false);
      setFeedback('Recebimento no local assinado! A vistoria e os materiais foram liberados.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao assinar recebimento no local.');
    } finally {
      setArrivalSubmitting(false);
    }
  };

  const handleInspectionConfirmMaterialEmployee = async (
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
        'Materiais confirmados para o cliente! O cliente já pode assinar o recebimento.',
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

  const handleInspectionConfirmMaterialClient = async (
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

  const isLockedForEmployee =
    isEmployee && Boolean(activeInspection?.employeeSignature);

  const linkedAppointment = activeInspection
    ? appointments.find(
        (a) =>
          a.id === activeInspection.appointmentId ||
          a.inspectionId === activeInspection.id,
      ) || null
    : null;

  const isArrivalConfirmedForLinkedApt = activeInspection
    ? activeInspection.status === 'Assinada' ||
      Boolean(
        linkedAppointment &&
          linkedAppointment.status !== 'Cancelado' &&
          linkedAppointment.arrivalEmployeeSignature &&
          linkedAppointment.arrivalClientSignature,
      )
    : false;

  const isBlockedByArrival =
    Boolean(activeInspection) &&
    !activeInspection!.clientOutOfPlan &&
    activeInspection!.status !== 'Assinada' &&
    !isArrivalConfirmedForLinkedApt;

  const isServiceInspectionActive =
    activeInspection?.category === 'Vistoria de Serviço';
  const isAdminViewingServiceInspection = isAdmin && isServiceInspectionActive;
  const isAssignedEmployeeForActive =
    !isEmployee ||
    !isServiceInspectionActive ||
    Boolean(activeInspection?.assignedEmployeeIds?.includes(currentUser.id));

  const isOutOfPlanInspection = Boolean(activeInspection?.clientOutOfPlan);

  const isReadOnlyInspection =
    !canEditTechnical ||
    isOutOfPlanInspection ||
    isLockedForEmployee ||
    isBlockedByArrival ||
    !isAssignedEmployeeForActive ||
    isAdminViewingServiceInspection ||
    activeInspection?.status === 'Assinada' ||
    Boolean(activeInspection?.signature);

  const responsibleSignerId =
    activeInspection?.signatureEmployeeId ||
    (activeInspection?.assignedEmployeeIds?.length
      ? activeInspection.assignedEmployeeIds[0]
      : null);
  const responsibleSignerName =
    activeInspection?.signatureEmployeeName ||
    (responsibleSignerId
      ? employees.find((e) => e.id === responsibleSignerId)?.name ||
        activeInspection?.assignedEmployeeNames?.[0]
      : undefined) ||
    'funcionário responsável';
  const canCurrentUserSignAsEmployee = isBlockedByArrival
    ? false
    : isServiceInspectionActive
      ? isEmployee &&
        Boolean(activeInspection?.assignedEmployeeIds?.length) &&
        (responsibleSignerId
          ? currentUser.id === responsibleSignerId
          : Boolean(activeInspection?.assignedEmployeeIds?.includes(currentUser.id)))
      : responsibleSignerId
        ? currentUser.id === responsibleSignerId
        : canEditTechnical;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
            {canEditTechnical ? 'Vistorias e Mapeamento Técnico' : 'Minhas Vistorias'}
          </h2>
          <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
            {isAdmin
              ? 'Acompanhe as vistorias, confira tudo que o funcionário registrou na Vistoria de Serviço e assine no seu painel após técnico e cliente assinarem nos sistemas deles.'
              : isEmployee
                ? 'Abra as vistorias designadas a você, preencha os cômodos e fotos, clique em Enviar e registre sua assinatura para o cliente confirmar.'
                : 'Confira o mapeamento técnico dos ambientes, registros fotográficos e assine seus protocolos.'}
          </p>
        </div>
      </div>

      {/* Navegação Principal dentro de Vistorias: Vistoria Inicial vs Outras Vistorias */}
      <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSectionTab('inicial');
              }}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold transition cursor-pointer ${
                sectionTab === 'inicial'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                  : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
              }`}
            >
              <ClipboardCheck
                className={`h-4 w-4 ${
                  sectionTab === 'inicial' ? 'text-[#10B981]' : 'text-[#161918] dark:text-[#F8FAF9]'
                }`}
              />
              <span>Vistoria Inicial</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[11px] font-mono-num ${
                  sectionTab === 'inicial'
                    ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                    : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#262B29] dark:text-[#D5DDD9]'
                }`}
              >
                {initialInspectionsAll.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSectionTab('outras');
                setSelectedInspectionId(null);
              }}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition cursor-pointer ${
                sectionTab === 'outras'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                  : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
              }`}
            >
              <span>Vistorias de Serviço</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[11px] font-mono-num ${
                  sectionTab === 'outras'
                    ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                    : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#262B29] dark:text-[#D5DDD9]'
                }`}
              >
                {otherInspectionsAll.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSectionTab('canceladas');
                setSelectedCancelledId(null);
              }}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold transition cursor-pointer ${
                sectionTab === 'canceladas'
                  ? 'bg-rose-700 text-white shadow-sm'
                  : 'border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-950/45'
              }`}
            >
              <Ban
                className={`h-4 w-4 ${
                  sectionTab === 'canceladas' ? 'text-white' : 'text-rose-700'
                }`}
              />
              <span>Vistorias Canceladas</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[11px] font-mono-num ${
                  sectionTab === 'canceladas'
                    ? 'bg-[#FFFFFF] dark:bg-[#1D2220] text-rose-700 dark:text-rose-300'
                    : cancelledInspectionsAll.length > 0
                      ? 'bg-rose-200 dark:bg-rose-900/60 text-rose-900 dark:text-rose-200'
                      : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#262B29] dark:text-[#D5DDD9]'
                }`}
              >
                {cancelledInspectionsAll.length}
              </span>
            </button>
          </div>

          {/* Sub-abas da Vistoria Inicial: Em Andamento vs Concluídos */}
          {sectionTab === 'inicial' && (
            <div className="flex items-center gap-1.5 rounded-lg bg-[#EEF2F0] dark:bg-[#262B29] p-1">
              <button
                type="button"
                onClick={() => {
                  setInitialStageTab('andamento');
                  setSelectedInspectionId(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  initialStageTab === 'andamento'
                    ? 'bg-[#10B981] text-[#161918] border border-[#059669] shadow-sm'
                    : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                }`}
              >
                <span>Em Andamento</span>
                <span className="font-mono-num">({initialInProgressAll.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setInitialStageTab('concluidos');
                  setSelectedInspectionId(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  initialStageTab === 'concluidos'
                    ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                    : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                }`}
              >
                <span>Concluídos</span>
                <span className="font-mono-num">({initialConcludedAll.length})</span>
              </button>
            </div>
          )}

          {/* Filtros de consulta dentro de Vistorias Canceladas */}
          {sectionTab === 'canceladas' && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 p-1">
              <button
                type="button"
                onClick={() => {
                  setCancelledTypeFilter('todas');
                  setSelectedCancelledId(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  cancelledTypeFilter === 'todas'
                    ? 'bg-rose-700 text-white shadow-sm'
                    : 'text-rose-900 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-950/45 dark:bg-rose-950/55'
                }`}
              >
                <span>Todas</span>
                <span className="font-mono-num">({cancelledInspectionsAll.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCancelledTypeFilter('inicial');
                  setSelectedCancelledId(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  cancelledTypeFilter === 'inicial'
                    ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                    : 'text-[#262B29] dark:text-[#D5DDD9] hover:bg-rose-100 dark:hover:bg-rose-950/45 dark:bg-rose-950/55'
                }`}
              >
                <span>Vistoria Inicial</span>
                <span className="font-mono-num">({cancelledInitialAll.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCancelledTypeFilter('servico');
                  setSelectedCancelledId(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  cancelledTypeFilter === 'servico'
                    ? 'bg-[#10B981] text-[#161918] border border-[#059669] shadow-sm'
                    : 'text-[#262B29] dark:text-[#D5DDD9] hover:bg-rose-100 dark:hover:bg-rose-950/45 dark:bg-rose-950/55'
                }`}
              >
                <span>Vistoria de Serviço</span>
                <span className="font-mono-num">({cancelledServiceAll.length})</span>
              </button>
            </div>
          )}
        </div>

        {/* Filtro por Cliente / Busca por Protocolo */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#EEF2F0] dark:border-[#262B29]">
          {canEditTechnical && (
            <div>
              <label className="block text-[11px] font-semibold text-[#5C6561] dark:text-[#9CA6A1] mb-1">
                Filtrar por Cliente
              </label>
              <select
                value={clientFilterId}
                onChange={(e) => setClientFilterId(e.target.value)}
                className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs font-medium text-[#222725] dark:text-[#EEF2F0] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
              >
                <option value="all">Todos os clientes ({inspections.length})</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.status})
                  </option>
                ))}
                {(inspections.some((i) => i.clientOutOfPlan) ||
                  cancelledInspectionsAll.some((a) => a.clientOutOfPlan)) && (
                  <option value="__out_of_plan__">
                    Clientes fora do Plano atualmente
                  </option>
                )}
              </select>
            </div>
          )}
          <div className={canEditTechnical ? '' : 'sm:col-span-2'}>
            <label className="block text-[11px] font-semibold text-[#5C6561] dark:text-[#9CA6A1] mb-1">
              Buscar por nome, endereço ou protocolo
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ex.: #VST-2026 ou nome do cliente..."
                className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] py-2 pl-8 pr-3 text-xs text-[#222725] dark:text-[#EEF2F0] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {sectionTab === 'canceladas' ? (
        <div>
          {visibleCancelledInspections.length === 0 ? (
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1] space-y-1">
              <Ban className="mx-auto h-7 w-7 text-[#BCC7C2] dark:text-[#5C6561]" />
              <p className="font-medium text-[#262B29] dark:text-[#D5DDD9] mt-1">
                Nenhuma vistoria cancelada encontrada.
              </p>
              <p className="text-xs text-[#747E7A] dark:text-[#747E7A]">
                {cancelledTypeFilter === 'inicial'
                  ? 'Não há Vistorias Iniciais canceladas para os filtros selecionados.'
                  : cancelledTypeFilter === 'servico'
                    ? 'Não há Vistorias de Serviço canceladas para os filtros selecionados.'
                    : 'Quando alguma Vistoria Inicial ou de Serviço for cancelada, ela aparecerá aqui para consulta.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleCancelledInspections.map((apt) => {
                const kind = getCancelledInspectionKind(apt);
                const selected = activeCancelledApt?.id === apt.id;
                const roleLabel =
                  apt.cancelledByRole === 'employee'
                    ? 'Funcionário'
                    : apt.cancelledByRole === 'client'
                      ? 'Cliente'
                      : apt.cancelledByRole === 'admin'
                        ? 'Administrador'
                        : '';
                if (!selected) {
                  return (
                    <button
                      key={apt.id}
                      type="button"
                      onClick={() => setSelectedCancelledId(apt.id)}
                      className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-rose-400 hover:bg-rose-50/30 dark:hover:bg-rose-950/45 transition cursor-pointer flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-num text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {apt.protocol || '#AGD'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="rounded border border-rose-200 dark:border-rose-900/60 bg-rose-100 dark:bg-rose-950/55 px-1.5 py-0.5 text-[10px] font-bold text-rose-800 dark:text-rose-300">
                              Cancelada
                            </span>
                            <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A]" />
                          </div>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              kind === 'Vistoria Inicial'
                                ? 'bg-emerald-100 dark:bg-emerald-950/55 text-[#161918] dark:text-[#F8FAF9]'
                                : 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                            }`}
                          >
                            {kind}
                          </span>
                          {apt.cancellationPhoto && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-[#EEF2F0] dark:bg-[#262B29] px-1.5 py-0.5 text-[10px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                              <Camera className="h-3 w-3 text-rose-700 dark:text-rose-400" />
                              Foto
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {apt.title}
                        </p>
                        <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] truncate">
                          {apt.clientName}
                          {apt.clientOutOfPlan ? ' · Fora do Plano' : ''}
                        </p>
                      </div>
                      <p className="text-[11px] text-[#747E7A] dark:text-[#747E7A] font-mono-num">
                        {formatDateBR(apt.date)} · {apt.time}
                      </p>
                    </button>
                  );
                }
                return (
                  <div
                    key={apt.id}
                    className="col-span-full rounded-xl border-2 border-rose-700 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 sm:p-6 space-y-5 shadow-sm"
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedCancelledId(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedCancelledId(null);
                        }
                      }}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E7E4] dark:border-[#262B29] pb-4 cursor-pointer hover:opacity-85 transition"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-num text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {apt.protocol || '#AGD'}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                              kind === 'Vistoria Inicial'
                                ? 'bg-emerald-100 dark:bg-emerald-950/55 text-[#161918] dark:text-[#F8FAF9]'
                                : 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                            }`}
                          >
                            {kind}
                          </span>
                        </div>
                        <h3 className="mt-1 font-display text-xl font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {apt.title}
                        </h3>
                        <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1] mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>{apt.clientName} · {apt.address}</span>
                          {apt.clientOutOfPlan && (
                            <span className="rounded border border-amber-300 dark:border-amber-700/60 bg-amber-100 dark:bg-amber-950/55 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200">
                              Cliente fora do Plano atualmente
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 self-start">
                        <span className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-100 dark:bg-rose-950/55 px-3 py-1.5 text-xs font-bold text-rose-800 dark:text-rose-300">
                          Cancelada
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-2.5 py-1.5 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                          <ChevronUp className="h-3.5 w-3.5" />
                          Recolher
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-1">
                        <p className="font-semibold text-[#5C6561] dark:text-[#9CA6A1]">Horário que estava agendado</p>
                        <p className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {formatDateBR(apt.date)} às {apt.time}
                        </p>
                      </div>

                      <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/40 p-3 space-y-1">
                        <p className="font-semibold text-rose-800 dark:text-rose-300">Registro do Cancelamento</p>
                        <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {apt.cancelledAt ? formatDateTimeBR(apt.cancelledAt) : 'Data não registrada'}
                        </p>
                        {apt.cancelledByName && (
                          <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Por: <strong>{apt.cancelledByName}</strong>
                            {roleLabel ? ` (${roleLabel})` : ''}
                          </p>
                        )}
                      </div>

                      <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-1">
                        <p className="font-semibold text-[#5C6561] dark:text-[#9CA6A1]">Técnico(s) designado(s)</p>
                        <p className="font-medium text-[#222725] dark:text-[#EEF2F0]">
                          {apt.assignedEmployeeNames && apt.assignedEmployeeNames.length > 0
                            ? formatTeamWithPhones(
                                apt.assignedEmployeeNames,
                                apt.assignedEmployeePhones,
                              )
                            : 'Nenhum funcionário designado'}
                        </p>
                      </div>

                      <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-1">
                        <p className="font-semibold text-[#5C6561] dark:text-[#9CA6A1]">Situação do Crédito / Remarcação</p>
                        <p className="font-bold text-[#222725] dark:text-[#EEF2F0]">
                          {apt.creditRefunded
                            ? 'Crédito preservado / devolvido (sem perda)'
                            : 'Sem perda de crédito (crédito preservado)'}
                        </p>
                        {apt.renewedToRequestId && (
                          <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                            ✓ Solicitação de nova remarcação já registrada
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/40 p-4 space-y-1.5">
                      <p className="text-xs font-bold text-rose-900 dark:text-rose-200">Motivo do Cancelamento</p>
                      <p className="text-sm text-[#222725] dark:text-[#EEF2F0]">
                        {apt.cancellationReason || 'Nenhum motivo detalhado foi informado.'}
                      </p>
                    </div>

                    {apt.cancellationPhoto && (
                      <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-3">
                        <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                          <Camera className="h-4 w-4 text-rose-700 dark:text-rose-400" />
                          Foto ao Vivo da Porta / Local Fechado (Comprovação no Local)
                        </p>
                        <div className="flex items-center gap-4">
                          <RequestMediaThumb
                            media={apt.cancellationPhoto}
                            sizeClass="h-20 w-20"
                            onClick={() => setLightboxMedia(apt.cancellationPhoto ?? null)}
                          />
                          <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                            Clique na foto ao lado para ampliar o registro tirado pela câmera do funcionário no local.
                          </p>
                        </div>
                      </div>
                    )}

                    {(apt.cancellationEmployeeSignature ||
                      apt.cancellationClientSignature ||
                      apt.arrivalEmployeeSignature ||
                      apt.arrivalClientSignature) && (
                      <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/70 dark:bg-[#262B29]/70 p-4 space-y-3">
                        <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                          <FileSignature className="h-4 w-4 text-[#161918] dark:text-[#F8FAF9]" />
                          Assinaturas Registradas
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {apt.cancellationEmployeeSignature && (
                            <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1.5">
                              <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                                Assinatura de Cancelamento — Funcionário
                              </p>
                              {apt.cancellationEmployeeSignature.mode === 'draw' ? (
                                <img
                                  src={apt.cancellationEmployeeSignature.data}
                                  alt="Assinatura do funcionário no cancelamento"
                                  className="h-14 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-1 object-contain"
                                />
                              ) : (
                                <p className="font-display text-base italic text-[#161918] dark:text-[#F8FAF9]">
                                  {apt.cancellationEmployeeSignature.data}
                                </p>
                              )}
                              <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                {apt.cancellationEmployeeSignature.signerName} ·{' '}
                                <span className="font-mono-num">
                                  {formatDateTimeBR(apt.cancellationEmployeeSignature.signedAt)}
                                </span>
                              </p>
                            </div>
                          )}

                          {apt.cancellationClientSignature && (
                            <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1.5">
                              <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                                {apt.cancellationEmployeeNoShow
                                  ? 'Assinatura do Cliente (Técnico ausente · +20 min)'
                                  : 'Assinatura de Cancelamento — Cliente'}
                              </p>
                              {apt.cancellationClientSignature.mode === 'draw' ? (
                                <img
                                  src={apt.cancellationClientSignature.data}
                                  alt="Assinatura do cliente no cancelamento"
                                  className="h-14 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-1 object-contain"
                                />
                              ) : (
                                <p className="font-display text-base italic text-[#161918] dark:text-[#F8FAF9]">
                                  {apt.cancellationClientSignature.data}
                                </p>
                              )}
                              <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                {apt.cancellationClientSignature.signerName} ·{' '}
                                <span className="font-mono-num">
                                  {formatDateTimeBR(apt.cancellationClientSignature.signedAt)}
                                </span>
                              </p>
                            </div>
                          )}

                          {apt.arrivalEmployeeSignature && (
                            <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1">
                              <p className="text-[11px] font-bold text-sky-900 dark:text-sky-200">
                                Chegada Assinada pelo Funcionário
                              </p>
                              <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                {apt.arrivalEmployeeSignature.signerName} ·{' '}
                                <span className="font-mono-num">
                                  {formatDateTimeBR(apt.arrivalEmployeeSignature.signedAt)}
                                </span>
                              </p>
                            </div>
                          )}

                          {apt.arrivalClientSignature && (
                            <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1">
                              <p className="text-[11px] font-bold text-sky-900 dark:text-sky-200">
                                Recebimento Assinado pelo Cliente
                              </p>
                              <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                {apt.arrivalClientSignature.signerName} ·{' '}
                                <span className="font-mono-num">
                                  {formatDateTimeBR(apt.arrivalClientSignature.signedAt)}
                                </span>
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {apt.notes && (
                      <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-3.5 py-2.5 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                        <span className="font-semibold text-[#262B29] dark:text-[#D5DDD9]">Observações originais: </span>
                        {apt.notes}
                      </div>
                    )}

                    {isAdmin && (() => {
                      const aptClient = users.find((u) => u.id === apt.clientId) ?? null;
                      if (!aptClient) return null;
                      return (
                        <div className="flex justify-end pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                          <button
                            type="button"
                            onClick={() => setCancelDossierUser(aptClient)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 cursor-pointer"
                          >
                            <UserX className="h-3.5 w-3.5" />
                            <span>Cancelar Cadastro do Cliente (Dossiê)</span>
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
        {!activeInspection && (
          <div>
            {visibleInspections.length === 0 ? (
              <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1] space-y-1">
                <ClipboardCheck className="mx-auto h-8 w-8 text-[#BCC7C2] dark:text-[#5C6561]" />
                <p className="font-medium text-[#262B29] dark:text-[#D5DDD9] mt-1">
                  {sectionTab === 'inicial'
                    ? initialStageTab === 'concluidos'
                      ? 'Nenhuma Vistoria Inicial concluída com todas as assinaturas.'
                      : 'Nenhuma Vistoria Inicial em andamento.'
                    : 'Nenhuma vistoria de serviço ou final encontrada.'}
                </p>
                <p className="text-xs text-[#747E7A] dark:text-[#747E7A]">
                  {sectionTab === 'inicial' && initialStageTab === 'andamento'
                    ? 'Quando um interessado tiver a Vistoria Inicial marcada, ela aparece aqui até todos assinarem.'
                    : 'Ajuste os filtros acima se necessário.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {visibleInspections.map((insp) => {
                  const concluded = isInspectionConcluded(insp);
                  const needsEmployee = Boolean(insp.assignedEmployeeIds?.length);
                  return (
                    <button
                      key={insp.id}
                      type="button"
                      onClick={() => loadInspectionIntoEditor(insp)}
                      className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-num text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {insp.protocol}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                concluded
                                  ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                  : insp.status === 'Aguardando Assinatura' || insp.signature
                                    ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                                    : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                              }`}
                            >
                              {concluded
                                ? 'Concluída'
                                : insp.signature && !insp.adminSignature
                                  ? 'Aguardando Admin'
                                  : insp.status}
                            </span>
                            <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A]" />
                          </div>
                        </div>
                        <p className="mt-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {insp.category}
                        </p>
                        <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] truncate">
                          {insp.clientName}
                          {insp.clientOutOfPlan ? ' · Fora do Plano' : ''}
                        </p>
                        {insp.clientOutOfPlan && (
                          <span className="mt-1 inline-block rounded border border-amber-300 dark:border-amber-700/60 bg-amber-100 dark:bg-amber-950/55 px-1.5 py-0.5 text-[9px] font-bold text-amber-900 dark:text-amber-200">
                            Cliente fora do Plano atualmente
                          </span>
                        )}
                        {insp.requestedServiceName && (
                          <p className="mt-0.5 text-[10px] font-semibold text-[#161918] dark:text-[#F8FAF9] truncate">
                            {insp.requestedServiceName}
                            {insp.requestedRoomName ? ` · ${insp.requestedRoomName}` : ''}
                          </p>
                        )}
                      </div>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold">
                          {needsEmployee && (
                            <span
                              className={
                                insp.employeeSignature ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#747E7A] dark:text-[#747E7A]'
                              }
                            >
                              Téc. {insp.employeeSignature ? '✓' : '○'}
                            </span>
                          )}
                          <span className={insp.signature ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#747E7A] dark:text-[#747E7A]'}>
                            Cli. {insp.signature ? '✓' : '○'}
                          </span>
                          <span
                            className={insp.adminSignature ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#747E7A] dark:text-[#747E7A]'}
                          >
                            Adm. {insp.adminSignature ? '✓' : '○'}
                          </span>
                          {(insp.scheduleAlterations ?? []).some(
                            (a) =>
                              !a.clientSignature ||
                              (a.requiresEmployeeSignature && !a.employeeSignature),
                          ) && (
                            <span className="rounded bg-amber-100 dark:bg-amber-950/55 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200">
                              Alteração Pendente
                            </span>
                          )}
                          {insp.cancellationPending && (
                            <span className="rounded bg-rose-100 dark:bg-rose-950/55 px-1.5 py-0.5 text-[10px] font-bold text-rose-800 dark:text-rose-300">
                              Cancelamento Pendente
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#747E7A] dark:text-[#747E7A] font-mono-num">
                          {formatDateBR(insp.date)}
                          {insp.scheduledTime ? ` · ${insp.scheduledTime}` : ''} · {insp.rooms.length} amb.
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeInspection && (
          <div>
            <div className="rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 sm:p-6 space-y-6 shadow-sm">
              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}
              {feedback && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200">
                  {feedback}
                </div>
              )}

              {/* Cabeçalho do Protocolo (clique para diminuir/voltar) */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => setSelectedInspectionId(null)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedInspectionId(null);
                  }
                }}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E7E4] dark:border-[#262B29] pb-4 cursor-pointer hover:opacity-85 transition"
              >
                <div>
                  <p className="font-mono-num text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                    {activeInspection.protocol}
                  </p>
                  <h3 className="font-display text-xl font-bold text-[#161918] dark:text-[#F8FAF9]">
                    {activeInspection.category}
                    {activeInspection.category === 'Vistoria Inicial' &&
                      ' — Mapeamento Técnico do Imóvel'}
                  </h3>
                  <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1] mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span>{activeInspection.clientName} · {activeInspection.clientAddress}</span>
                    {activeInspection.clientOutOfPlan && (
                      <span className="rounded border border-amber-300 dark:border-amber-700/60 bg-amber-100 dark:bg-amber-950/55 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200">
                        Cliente fora do Plano atualmente
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start">
                  <span
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap ${
                      activeInspection.status === 'Assinada'
                        ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                        : activeInspection.status === 'Aguardando Assinatura'
                          ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                          : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                    }`}
                  >
                    {activeInspection.status}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-2.5 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                    <ChevronUp className="h-3.5 w-3.5" />
                    Recolher
                  </span>
                </div>
              </div>

              {isAdminViewingServiceInspection && (
                <div className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/40 px-4 py-3 text-xs text-sky-950 dark:text-sky-200 space-y-1">
                  <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Modo Conferência do Administrador — Vistoria de Serviço
                  </p>
                  <p>
                    Quem realiza esta vistoria em campo (fotos do Antes/Depois, observações e envio) é o <strong>funcionário selecionado</strong>. Aqui você confere se está tudo certo e, após as assinaturas do funcionário e do cliente nos sistemas deles, assina como Administrador abaixo.
                  </p>
                </div>
              )}

              {/* Agendamento Fixo da Vistoria + Botão Alterar (para Admin antes da assinatura/conclusão) */}
              <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-4 py-3.5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#262B29] dark:text-[#D5DDD9]">
                      <span className="inline-flex items-center gap-1.5 font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                        <Clock className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                        Agendada para {formatDateBR(activeInspection.date)}
                        {activeInspection.scheduledTime ? ` às ${activeInspection.scheduledTime}` : ''}
                      </span>
                      {activeInspection.assignedEmployeeNames &&
                      activeInspection.assignedEmployeeNames.length > 0 ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#161918] dark:text-[#F8FAF9]">
                          <HardHat className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                          Técnico(s) a ir:{' '}
                          {formatTeamWithPhones(
                            activeInspection.assignedEmployeeNames,
                            activeInspection.assignedEmployeePhones,
                          )}
                          {activeInspection.assignedEmployeeNames.length > 1 &&
                            activeInspection.signatureEmployeeName &&
                            ` · Responsável pela assinatura: ${activeInspection.signatureEmployeeName}`}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[#5C6561] dark:text-[#9CA6A1]">
                          <HardHat className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A]" />
                          Nenhum funcionário designado ainda
                        </span>
                      )}
                    </div>

                    {isAdmin &&
                      !isOutOfPlanInspection &&
                      !isInspectionConcluded(activeInspection) &&
                      activeInspection.status !== 'Assinada' &&
                      !activeInspection.signature && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              isAlteringSchedule
                                ? setIsAlteringSchedule(false)
                                : openScheduleAlteration(activeInspection)
                            }
                            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                              isAlteringSchedule
                                ? 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                                : 'bg-[#161918] dark:bg-[#262B29] text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A]'
                            }`}
                          >
                            <Edit3 className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                            <span>{isAlteringSchedule ? 'Cancelar Alteração' : 'Alterar'}</span>
                          </button>
                          {!activeInspection.cancellationPending && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancelInspectionReason('');
                                setCancelInspectionError(null);
                                setCancellingInspection(activeInspection);
                              }}
                              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-xs font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/45 transition cursor-pointer"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              <span>Cancelar Vistoria</span>
                            </button>
                          )}
                        </div>
                      )}
                  </div>

                  {!isOutOfPlanInspection &&
                    !isInspectionConcluded(activeInspection) &&
                    activeInspection.status !== 'Assinada' &&
                    !activeInspection.signature &&
                    !activeInspection.cancellationPending &&
                    (userRole === 'client' || (isEmployee && isAssignedEmployeeForActive)) && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E2E7E4]/85 dark:border-[#262B29]">
                        {userRole === 'client' && (
                          <>
                            <a
                              href={buildSupportRescheduleWhatsappUrl({
                                clientName: activeInspection.clientName,
                                serviceTitle: `${activeInspection.category} (${activeInspection.protocol})`,
                                date: activeInspection.date,
                                time: activeInspection.scheduledTime || '09:00',
                                protocol: activeInspection.protocol,
                                supportPhone: supportWhatsappNumber,
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#25D366]/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 transition"
                            >
                              <MessageCircle className="h-3.5 w-3.5 text-[#25D366]" />
                              <span>Suporte pra Remarcar (WhatsApp Business)</span>
                            </a>
                            <a
                              href={buildSupportCancellationWhatsappUrl({
                                clientName: activeInspection.clientName,
                                serviceTitle: `${activeInspection.category} (${activeInspection.protocol})`,
                                date: activeInspection.date,
                                time: activeInspection.scheduledTime || '09:00',
                                protocol: activeInspection.protocol,
                                supportPhone: supportWhatsappNumber,
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-rose-800 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/45 transition"
                            >
                              <MessageCircle className="h-3.5 w-3.5 text-[#25D366]" />
                              <span>Suporte pra Cancelar (WhatsApp Business)</span>
                            </a>
                          </>
                        )}
                        {isEmployee && isAssignedEmployeeForActive && (
                          <a
                            href={buildEmployeeSupportCancellationWhatsappUrl({
                              employeeName: currentUser.name,
                              clientName: activeInspection.clientName,
                              serviceTitle: `${activeInspection.category} (${activeInspection.protocol})`,
                              date: activeInspection.date,
                              time: activeInspection.scheduledTime || '09:00',
                              protocol: activeInspection.protocol,
                              supportPhone: supportWhatsappNumber,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-rose-800 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/45 transition"
                          >
                            <MessageCircle className="h-3.5 w-3.5 text-[#25D366]" />
                            <span>Suporte pra Cancelar (WhatsApp Business)</span>
                          </a>
                        )}
                      </div>
                    )}
                </div>

              {/* Formulário de Alteração de Data, Hora e Funcionário + Assinatura do Administrador */}
              {activeInspection &&
                isAdmin &&
                isAlteringSchedule &&
                !isInspectionConcluded(activeInspection) &&
                activeInspection.status !== 'Assinada' &&
                !activeInspection.signature && (
                  <div className="rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-amber-50/40 dark:bg-amber-950/25 p-4 sm:p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[#161918] dark:text-[#F8FAF9]">
                        <Edit3 className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                        <h4 className="font-display text-base font-bold">
                          Alterar Data, Horário e Funcionário a Ir
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsAlteringSchedule(false)}
                        className="text-[#747E7A] dark:text-[#747E7A] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                          Nova Data da Visita *
                        </label>
                        <input
                          type="date"
                          value={alterDate}
                          onChange={(e) => setAlterDate(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm font-mono-num"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                          Novo Horário da Visita *
                        </label>
                        <input
                          type="time"
                          value={alterTime}
                          onChange={(e) => setAlterTime(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm font-mono-num"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                          Motivo da Alteração (opcional)
                        </label>
                        <input
                          type="text"
                          value={alterReason}
                          onChange={(e) => setAlterReason(e.target.value)}
                          placeholder="Ex.: Ajuste de rota / troca de técnico"
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                        Funcionários a Ir nesta Vistoria (selecione 1 ou mais)
                      </label>
                      {employees.length === 0 ? (
                        <p className="mt-1 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                          Nenhum funcionário cadastrado. Cadastre na aba Colaboradores ou Cadastros.
                        </p>
                      ) : (
                        <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {employees.map((emp) => {
                            const checked = alterEmployeeIds.includes(emp.id);
                            return (
                              <label
                                key={emp.id}
                                className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer transition ${
                                  checked
                                    ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] font-semibold text-[#161918] dark:text-[#F8FAF9] ring-1 ring-[#161918] dark:ring-[#10B981]'
                                    : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleAlterEmployeeSelection(emp.id)}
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

                    {alterEmployeeIds.length > 1 && (
                      <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1.5">
                        <label className="block text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                          Funcionário Responsável pela Assinatura da Vistoria *
                        </label>
                        <select
                          value={
                            alterEmployeeIds.includes(alterSignatureEmployeeId)
                              ? alterSignatureEmployeeId
                              : alterEmployeeIds[0] || ''
                          }
                          onChange={(e) => setAlterSignatureEmployeeId(e.target.value)}
                          className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm font-medium text-[#222725] dark:text-[#EEF2F0] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        >
                          {alterEmployeeIds.map((empId) => {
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

                    <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-2">
                      <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                        <FileSignature className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                        Sua Assinatura (Administrador) para Confirmar a Alteração
                      </p>
                      <DigitalSignaturePad
                        defaultSignerName={currentUser.name}
                        declarationText={`Confirmo como Administrador a alteração da ${activeInspection.category} (${activeInspection.protocol}) para ${alterDate ? formatDateBR(alterDate) : '--'} às ${alterTime || '--'} e solicito a assinatura digital do cliente confirmando.`}
                        submitLabel="Assinar e Salvar Alteração"
                        submitVariant="primary"
                        submitting={alterSubmitting}
                        onCancel={() => setIsAlteringSchedule(false)}
                        onConfirm={(sig) => void handleConfirmScheduleAlteration(sig)}
                      />
                    </div>
                  </div>
                )}

              {/* Histórico de Alteração, Botão WhatsApp Business e Assinatura do Cliente / Funcionário */}
              {activeInspection &&
                (activeInspection.scheduleAlterations?.length ?? 0) > 0 &&
                (() => {
                  const alterations = activeInspection.scheduleAlterations ?? [];
                  const latestAlt = alterations[alterations.length - 1];
                  const inspClient =
                    users.find((u) => u.id === activeInspection.clientId) ??
                    (currentUser.id === activeInspection.clientId ? currentUser : null);
                  const clientWhatsapp = inspClient?.whatsapp?.trim() || '';
                  const waMessage = buildScheduleAlterationWhatsappMessage(
                    activeInspection,
                    latestAlt,
                    activeInspection.clientName,
                  );
                  const needsEmpSign = Boolean(latestAlt.requiresEmployeeSignature);
                  const pendingClient = !latestAlt.clientSignature;
                  const pendingEmp = Boolean(needsEmpSign && !latestAlt.employeeSignature);
                  const allAltSigned = !pendingClient && !pendingEmp;
                  const canEmpSignAlt =
                    isEmployee &&
                    pendingEmp &&
                    Boolean(
                      latestAlt.previousEmployeeIds?.includes(currentUser.id) ||
                        latestAlt.newEmployeeIds.includes(currentUser.id) ||
                        activeInspection.assignedEmployeeIds?.includes(currentUser.id),
                    );
                  return (
                    <div
                      className={`rounded-xl border-2 p-4 space-y-4 ${
                        allAltSigned
                          ? 'border-emerald-300 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40'
                          : 'border-amber-400 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-[#161918] dark:text-[#F8FAF9]">
                          <FileSignature className="h-5 w-5 text-[#047857] dark:text-[#10B981]" />
                          <h4 className="font-display text-sm sm:text-base font-bold">
                            Alteração de Agendamento (Data, Hora e Funcionário)
                          </h4>
                        </div>
                        <span
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                            allAltSigned
                              ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                              : 'bg-[#10B981] text-[#161918] border border-[#059669]'
                          }`}
                        >
                          {allAltSigned
                            ? needsEmpSign
                              ? 'Assinada por Admin, Cliente e Funcionário ✓'
                              : 'Assinada pelo Admin e pelo Cliente ✓'
                            : pendingClient && pendingEmp
                              ? 'Assinada pelo Admin · Aguardando Cliente e Funcionário'
                              : pendingEmp
                                ? 'Assinada pelo Admin · Aguardando Funcionário'
                                : 'Assinada pelo Admin · Aguardando Assinatura do Cliente'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1">
                          <p className="font-bold text-[#5C6561] dark:text-[#9CA6A1]">Agendamento Anterior</p>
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

                        <div className="rounded-lg border border-[#161918]/30 dark:border-[#10B981]/40 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1">
                          <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">Novo Agendamento Definido</p>
                          <p className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {formatDateBR(latestAlt.newDate)} às {latestAlt.newTime}
                          </p>
                          <p className="text-[#222725] dark:text-[#EEF2F0]">
                            Técnico(s) a ir:{' '}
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
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Motivo: {latestAlt.reason}
                            </p>
                          )}
                        </div>
                      </div>

                      <div
                        className={`grid grid-cols-1 gap-3 ${
                          needsEmpSign ? 'md:grid-cols-3' : 'md:grid-cols-2'
                        }`}
                      >
                        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                              Assinatura do Administrador
                            </span>
                            <span className="text-[10px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                              {formatDateTimeBR(latestAlt.adminSignature.signedAt)}
                            </span>
                          </div>
                          {latestAlt.adminSignature.mode === 'draw' ? (
                            <img
                              src={latestAlt.adminSignature.data}
                              alt="Assinatura digital do administrador na alteração"
                              className="h-14 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-1 object-contain"
                            />
                          ) : (
                            <p className="font-display text-base italic text-[#161918] dark:text-[#F8FAF9]">
                              {latestAlt.adminSignature.data}
                            </p>
                          )}
                          <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Responsável: <strong>{latestAlt.adminSignature.signerName}</strong>
                          </p>
                        </div>

                        {latestAlt.clientSignature ? (
                          <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                Assinatura do Cliente
                              </span>
                              <span className="text-[10px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                                {formatDateTimeBR(latestAlt.clientSignature.signedAt)}
                              </span>
                            </div>
                            {latestAlt.clientSignature.mode === 'draw' ? (
                              <img
                                src={latestAlt.clientSignature.data}
                                alt="Assinatura digital do cliente na alteração"
                                className="h-14 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-1 object-contain"
                              />
                            ) : (
                              <p className="font-display text-base italic text-[#161918] dark:text-[#F8FAF9]">
                                {latestAlt.clientSignature.data}
                              </p>
                            )}
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Cliente: <strong>{latestAlt.clientSignature.signerName}</strong>
                            </p>
                          </div>
                        ) : (
                          <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-col justify-between gap-2">
                            <div className="space-y-1">
                              <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                                Assinatura do Cliente
                              </span>
                              <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                {isAdmin
                                  ? 'Peça para o cliente acessar Minhas Vistorias e assinar confirmando a alteração.'
                                  : userRole === 'client'
                                    ? 'Assine abaixo para confirmar o novo dia, horário e técnico.'
                                    : 'Aguardando o cliente assinar a alteração de agendamento.'}
                              </p>
                            </div>
                            {isAdmin && (
                              clientWhatsapp ? (
                                <a
                                  href={toWhatsappBusinessHref(clientWhatsapp, waMessage)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#25D366] px-3.5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#1EB958] transition"
                                >
                                  <MessageCircle className="h-4 w-4" />
                                  <span>
                                    Pedir Assinatura via WhatsApp Business ({clientWhatsapp})
                                  </span>
                                </a>
                              ) : (
                                <span className="text-[11px] font-medium text-rose-700 dark:text-rose-400">
                                  Cliente sem número de WhatsApp cadastrado.
                                </span>
                              )
                            )}
                          </div>
                        )}

                        {needsEmpSign && (
                          latestAlt.employeeSignature ? (
                            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  Assinatura do Funcionário
                                </span>
                                <span className="text-[10px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                                  {formatDateTimeBR(latestAlt.employeeSignature.signedAt)}
                                </span>
                              </div>
                              {latestAlt.employeeSignature.mode === 'draw' ? (
                                <img
                                  src={latestAlt.employeeSignature.data}
                                  alt="Assinatura digital do funcionário na alteração"
                                  className="h-14 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-1 object-contain"
                                />
                              ) : (
                                <p className="font-display text-base italic text-[#161918] dark:text-[#F8FAF9]">
                                  {latestAlt.employeeSignature.data}
                                </p>
                              )}
                              <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                Funcionário: <strong>{latestAlt.employeeSignature.signerName}</strong>
                              </p>
                            </div>
                          ) : (
                            <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1">
                              <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                                Assinatura do Funcionário
                              </span>
                              <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                {canEmpSignAlt
                                  ? 'Como você já havia chegado ou sido recebido no local, assine abaixo confirmando esta remarcação.'
                                  : 'Aguardando o funcionário assinar a confirmação da alteração.'}
                              </p>
                            </div>
                          )
                        )}
                      </div>

                      {isAdmin && latestAlt.clientSignature && clientWhatsapp && (
                        <div className="flex justify-end">
                          <a
                            href={toWhatsappBusinessHref(
                              clientWhatsapp,
                              `Olá, ${activeInspection.clientName}! Confirmamos o recebimento da sua assinatura para a alteração da ${activeInspection.category} (${activeInspection.protocol}) no dia ${formatDateBR(latestAlt.newDate)} às ${latestAlt.newTime}.`,
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/45 transition"
                          >
                            <MessageCircle className="h-3.5 w-3.5 text-[#25D366]" />
                            <span>WhatsApp Business ({clientWhatsapp})</span>
                          </a>
                        </div>
                      )}

                      {userRole === 'client' && !latestAlt.clientSignature && (
                        <div className="rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-2">
                          <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                            <FileSignature className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                            Assinar Digitalmente Confirmando a Alteração (Cliente)
                          </p>
                          <DigitalSignaturePad
                            defaultSignerName={currentUser.name}
                            declarationText={`Li e concordo com a alteração da ${activeInspection.category} (${activeInspection.protocol}) para ${formatDateBR(latestAlt.newDate)} às ${latestAlt.newTime}${latestAlt.newEmployeeNames.length > 0 ? ` com técnico(s): ${latestAlt.newEmployeeNames.join(', ')}` : ''}.`}
                            submitLabel="Assinar e Confirmar Alteração"
                            submitVariant="primary"
                            submitting={clientAlterSignSubmitting}
                            onConfirm={(sig) =>
                              void handleClientSignScheduleAlteration(latestAlt.id, sig)
                            }
                          />
                        </div>
                      )}

                      {canEmpSignAlt && (
                        <div className="rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-2">
                          <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                            <FileSignature className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                            Assinar Digitalmente Confirmando a Alteração (Funcionário no Local)
                          </p>
                          <DigitalSignaturePad
                            defaultSignerName={currentUser.name}
                            declarationText={`Confirmo como funcionário designado que tomei ciência e concordo com a alteração da ${activeInspection.category} (${activeInspection.protocol}) para ${formatDateBR(latestAlt.newDate)} às ${latestAlt.newTime}.`}
                            submitLabel="Assinar e Confirmar Alteração"
                            submitVariant="primary"
                            submitting={employeeAlterSignSubmitting}
                            onConfirm={(sig) =>
                              void handleEmployeeSignScheduleAlteration(latestAlt.id, sig)
                            }
                          />
                        </div>
                      )}

                      {alterations.length > 1 && (
                        <details className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-white/80 p-2.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                          <summary className="cursor-pointer font-bold text-[#161918] dark:text-[#F8FAF9]">
                            Histórico completo de alterações ({alterations.length})
                          </summary>
                          <div className="mt-2 space-y-2">
                            {alterations.slice(0, -1).map((alt, idx) => (
                              <div
                                key={alt.id}
                                className="rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-2.5 py-2 space-y-0.5"
                              >
                                <p className="font-semibold text-[#222725] dark:text-[#EEF2F0]">
                                  Alteração #{idx + 1} · {formatDateTimeBR(alt.requestedAt)}
                                </p>
                                <p>
                                  De {formatDateBR(alt.previousDate)} {alt.previousTime || ''} para{' '}
                                  <strong>
                                    {formatDateBR(alt.newDate)} às {alt.newTime}
                                  </strong>
                                  {alt.newEmployeeNames.length > 0
                                    ? ` · ${alt.newEmployeeNames.join(', ')}`
                                    : ''}
                                </p>
                                <p>
                                  Admin: {alt.adminSignature.signerName} · Cliente:{' '}
                                  {alt.clientSignature
                                    ? `Assinado por ${alt.clientSignature.signerName}`
                                    : 'Sem assinatura do cliente'}
                                  {alt.requiresEmployeeSignature
                                    ? ` · Funcionário: ${
                                        alt.employeeSignature
                                          ? `Assinado por ${alt.employeeSignature.signerName}`
                                          : 'Pendente'
                                      }`
                                    : ''}
                                </p>
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  );
                })()}

              {/* Cancelamento Pendente iniciado pelo Administrador (Admin + Cliente + Funcionário se já chegou/foi recebido no local) */}
              {activeInspection &&
                activeInspection.cancellationPending &&
                activeInspection.cancellationAdminSignature &&
                (() => {
                  const requiresEmp = Boolean(activeInspection.cancellationRequiresEmployeeSignature);
                  const clientSigned = Boolean(activeInspection.cancellationClientSignature);
                  const empSigned = Boolean(activeInspection.cancellationEmployeeSignature);
                  const canEmpSignCancel =
                    isEmployee &&
                    requiresEmp &&
                    !empSigned &&
                    (Boolean(activeInspection.assignedEmployeeIds?.includes(currentUser.id)) ||
                      Boolean(linkedAppointment?.assignedEmployeeIds?.includes(currentUser.id)) ||
                      !(activeInspection.assignedEmployeeIds?.length));
                  const inspClient =
                    users.find((u) => u.id === activeInspection.clientId) ?? null;
                  const clientWhatsapp = inspClient?.whatsapp?.trim() || '';
                  return (
                    <div className="rounded-xl border-2 border-rose-400 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/40 p-4 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-rose-900 dark:text-rose-200">
                          <Ban className="h-5 w-5" />
                          <h4 className="font-display text-sm sm:text-base font-bold">
                            Cancelamento Iniciado — Aguardando Assinaturas de Confirmação
                          </h4>
                        </div>
                        <span className="rounded-lg bg-rose-700 px-2.5 py-1 text-[11px] font-bold text-white">
                          {requiresEmp && !empSigned && !clientSigned
                            ? 'Aguardando Cliente e Funcionário'
                            : !clientSigned
                              ? 'Aguardando Cliente'
                              : requiresEmp && !empSigned
                                ? 'Aguardando Funcionário'
                                : 'Pronto'}
                        </span>
                      </div>

                      <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-rose-950 dark:text-rose-300 space-y-1">
                        <p>
                          <strong>Motivo:</strong>{' '}
                          {activeInspection.cancellationReason || 'Solicitação de cancelamento.'}
                        </p>
                        {activeInspection.cancellationRequestedAt && (
                          <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                            Assinado pelo Administrador em{' '}
                            {formatDateTimeBR(activeInspection.cancellationRequestedAt)}
                          </p>
                        )}
                      </div>

                      <div
                        className={`grid grid-cols-1 gap-3 ${
                          requiresEmp ? 'md:grid-cols-3' : 'md:grid-cols-2'
                        }`}
                      >
                        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                              Assinatura do Administrador
                            </span>
                            <span className="text-[10px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                              {formatDateTimeBR(activeInspection.cancellationAdminSignature.signedAt)}
                            </span>
                          </div>
                          {activeInspection.cancellationAdminSignature.mode === 'draw' ? (
                            <img
                              src={activeInspection.cancellationAdminSignature.data}
                              alt="Assinatura do administrador no cancelamento"
                              className="h-14 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-1 object-contain"
                            />
                          ) : (
                            <p className="font-display text-base italic text-[#161918] dark:text-[#F8FAF9]">
                              {activeInspection.cancellationAdminSignature.data}
                            </p>
                          )}
                          <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Responsável:{' '}
                            <strong>{activeInspection.cancellationAdminSignature.signerName}</strong>
                          </p>
                        </div>

                        {activeInspection.cancellationClientSignature ? (
                          <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                Assinatura do Cliente
                              </span>
                              <span className="text-[10px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                                {formatDateTimeBR(
                                  activeInspection.cancellationClientSignature.signedAt,
                                )}
                              </span>
                            </div>
                            {activeInspection.cancellationClientSignature.mode === 'draw' ? (
                              <img
                                src={activeInspection.cancellationClientSignature.data}
                                alt="Assinatura do cliente no cancelamento"
                                className="h-14 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-1 object-contain"
                              />
                            ) : (
                              <p className="font-display text-base italic text-[#161918] dark:text-[#F8FAF9]">
                                {activeInspection.cancellationClientSignature.data}
                              </p>
                            )}
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Cliente:{' '}
                              <strong>
                                {activeInspection.cancellationClientSignature.signerName}
                              </strong>
                            </p>
                          </div>
                        ) : (
                          <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2">
                            <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                              Assinatura do Cliente
                            </span>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              {userRole === 'client'
                                ? 'Assine abaixo para confirmar o cancelamento desta vistoria.'
                                : 'Aguardando o cliente assinar a confirmação do cancelamento.'}
                            </p>
                            {isAdmin && clientWhatsapp && (
                              <a
                                href={toWhatsappBusinessHref(
                                  clientWhatsapp,
                                  `Olá, ${activeInspection.clientName}! Assinei como Administrador o cancelamento da ${activeInspection.category} (${activeInspection.protocol}). Acesse Minhas Vistorias para assinar e concluir.`,
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1EB958] transition"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                <span>Cobrar Assinatura no WhatsApp Business</span>
                              </a>
                            )}
                          </div>
                        )}

                        {requiresEmp && (
                          activeInspection.cancellationEmployeeSignature ? (
                            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  Assinatura do Funcionário
                                </span>
                                <span className="text-[10px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                                  {formatDateTimeBR(
                                    activeInspection.cancellationEmployeeSignature.signedAt,
                                  )}
                                </span>
                              </div>
                              {activeInspection.cancellationEmployeeSignature.mode === 'draw' ? (
                                <img
                                  src={activeInspection.cancellationEmployeeSignature.data}
                                  alt="Assinatura do funcionário no cancelamento"
                                  className="h-14 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-1 object-contain"
                                />
                              ) : (
                                <p className="font-display text-base italic text-[#161918] dark:text-[#F8FAF9]">
                                  {activeInspection.cancellationEmployeeSignature.data}
                                </p>
                              )}
                              <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                Funcionário:{' '}
                                <strong>
                                  {activeInspection.cancellationEmployeeSignature.signerName}
                                </strong>
                              </p>
                            </div>
                          ) : (
                            <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1">
                              <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                                Assinatura do Funcionário
                              </span>
                              <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                {canEmpSignCancel
                                  ? 'Como o recebimento no local já foi registrado, assine abaixo confirmando o cancelamento.'
                                  : 'Aguardando o funcionário assinar a confirmação do cancelamento no local.'}
                              </p>
                            </div>
                          )
                        )}
                      </div>

                      {userRole === 'client' && !clientSigned && (
                        <div className="rounded-xl border-2 border-rose-600 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-2">
                          <p className="text-xs font-bold text-rose-900 dark:text-rose-200 flex items-center gap-1.5">
                            <FileSignature className="h-4 w-4" />
                            Assinar e Confirmar Cancelamento (Cliente)
                          </p>
                          <DigitalSignaturePad
                            defaultSignerName={currentUser.name}
                            declarationText={`Confirmo o cancelamento da ${activeInspection.category} (${activeInspection.protocol}) agendada para ${formatDateBR(activeInspection.date)}${activeInspection.scheduledTime ? ` às ${activeInspection.scheduledTime}` : ''}.`}
                            submitLabel="Assinar e Confirmar Cancelamento"
                            submitVariant="danger"
                            submitting={cancelConfirmSubmitting}
                            onConfirm={(sig) =>
                              void handleConfirmPendingCancellation('client', sig)
                            }
                          />
                        </div>
                      )}

                      {canEmpSignCancel && (
                        <div className="rounded-xl border-2 border-rose-600 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-2">
                          <p className="text-xs font-bold text-rose-900 dark:text-rose-200 flex items-center gap-1.5">
                            <FileSignature className="h-4 w-4" />
                            Assinar e Confirmar Cancelamento (Funcionário no Local)
                          </p>
                          <DigitalSignaturePad
                            defaultSignerName={currentUser.name}
                            declarationText={`Confirmo como funcionário presente no local que o cancelamento da ${activeInspection.category} (${activeInspection.protocol}) foi alinhado e encerrado sem realização dos trabalhos restantes.`}
                            submitLabel="Assinar Cancelamento (Funcionário)"
                            submitVariant="danger"
                            submitting={cancelConfirmSubmitting}
                            onConfirm={(sig) =>
                              void handleConfirmPendingCancellation('employee', sig)
                            }
                          />
                        </div>
                      )}

                      {isAdmin && (
                        <div className="border-t border-rose-200 pt-3 space-y-2">
                          {!finalizeNoClientMode ? (
                            <button
                              type="button"
                              onClick={() => setFinalizeNoClientMode(true)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-rose-800 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/40 cursor-pointer"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                              <span>Concluir sem Assinatura (Provas WhatsApp Business)</span>
                            </button>
                          ) : (
                            <div className="rounded-lg border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2">
                              <p className="text-xs font-bold text-rose-900 dark:text-rose-200">
                                Finalizar com Comprovação do WhatsApp Business
                              </p>
                              <input
                                type="text"
                                value={finalizeNoClientReason}
                                onChange={(e) => setFinalizeNoClientReason(e.target.value)}
                                placeholder="Observação opcional das provas no WhatsApp Business..."
                                className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-1.5 text-xs"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={finalizeNoClientSubmitting}
                                  onClick={() => void handleFinalizeCancelWithoutClient()}
                                  className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-60 cursor-pointer"
                                >
                                  {finalizeNoClientSubmitting
                                    ? 'Finalizando...'
                                    : 'Confirmar e Arquivar em Canceladas'}
                                </button>
                                <button
                                  type="button"
                                  disabled={finalizeNoClientSubmitting}
                                  onClick={() => setFinalizeNoClientMode(false)}
                                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
                                >
                                  Voltar
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

              {/* Confirmação de Chegada no Local (obrigatória para Funcionário e Administrador antes da vistoria e da confirmação de materiais) */}
              {activeInspection &&
                isBlockedByArrival && (
                  <div className="rounded-xl border-2 border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 p-4 space-y-3 text-sm text-amber-950 dark:text-amber-100">
                    <div className="flex items-start gap-3">
                      <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
                      <div className="space-y-1">
                        <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                          Chegada no Local Obrigatória — Vistoria Bloqueada (Funcionário e Administrador)
                        </p>
                        <p className="text-xs text-amber-900 dark:text-amber-200">
                          {!linkedAppointment
                            ? 'Nenhum agendamento vinculado foi encontrado para esta vistoria. Designe um funcionário e salve o agendamento acima; a vistoria só será liberada após o funcionário chegar ao imóvel, confirmar a chegada e o cliente assinar que aceitou ele na casa.'
                            : linkedAppointment.status === 'Cancelado'
                              ? 'O agendamento vinculado foi cancelado. Reagende com um funcionário e aguarde a confirmação de chegada (Funcionário + Cliente) para liberar a vistoria.'
                              : linkedAppointment.arrivalPending
                                ? 'O funcionário já assinou a chegada no local. Falta o cliente assinar confirmando que aceitou ele na casa para liberar o preenchimento da vistoria (inclusive para o Administrador) e a confirmação dos materiais.'
                                : 'Nem o Administrador nem o Funcionário podem fazer ou preencher esta vistoria antes de o funcionário chegar lá, confirmar a chegada no local e o cliente assinar confirmando que aceitou ele na casa.'}
                        </p>
                      </div>
                    </div>

                    {linkedAppointment?.status === 'Cancelado' && (
                      <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 p-3 space-y-2 text-xs text-rose-900 dark:text-rose-200">
                        <p className="font-bold">
                          Motivo registrado: {linkedAppointment.cancellationReason || 'Cancelado em campo.'}
                        </p>
                        {linkedAppointment.cancelledByName && (
                          <p className="text-[11px] text-rose-800 dark:text-rose-300">
                            Cancelado por: <strong>{linkedAppointment.cancelledByName}</strong>
                            {linkedAppointment.cancelledAt
                              ? ` · ${formatDateTimeBR(linkedAppointment.cancelledAt)}`
                              : ''}
                          </p>
                        )}
                        {linkedAppointment.cancellationPhoto && (
                          <div className="flex items-center gap-3 pt-1">
                            <RequestMediaThumb
                              media={linkedAppointment.cancellationPhoto}
                              sizeClass="h-14 w-14"
                              onClick={() =>
                                setLightboxMedia(linkedAppointment.cancellationPhoto!)
                              }
                            />
                            <span className="text-[11px] text-rose-800 dark:text-rose-300">
                              Foto da porta/local fechado registrada no cancelamento (clique para ampliar).
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {linkedAppointment &&
                      linkedAppointment.status !== 'Concluído' &&
                      linkedAppointment.status !== 'Cancelado' &&
                      isEmployee &&
                      (!linkedAppointment.assignedEmployeeIds?.length ||
                        linkedAppointment.assignedEmployeeIds.includes(currentUser.id)) &&
                      !linkedAppointment.arrivalClientSignature && (() => {
                        const noShowInfo = getClientNoShowWindowInfo(
                          linkedAppointment.date,
                          linkedAppointment.time,
                          nowMs,
                        );
                        const arrivalWin = getEmployeeArrivalWindowInfo(
                          linkedAppointment.date,
                          linkedAppointment.time,
                          nowMs,
                        );
                        const checkedIn = Boolean(
                          linkedAppointment.arrivalCheckinEmployeeSignature &&
                            linkedAppointment.arrivalCheckinPhoto,
                        );
                        const canReceive = checkedIn && arrivalWin.canConfirm;
                        const canOpenCancel =
                          arrivalWin.phase !== 'before_window' ||
                          checkedIn ||
                          Boolean(linkedAppointment.arrivalEmployeeSignature) ||
                          linkedAppointment.status === 'Em Andamento';

                        return (
                          <div className="space-y-3">
                            {!linkedAppointment.arrivalPending && (
                              <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/90 dark:bg-amber-950/40 px-3 py-2 text-[11px] text-amber-950 dark:text-amber-100 space-y-1">
                                <p>
                                  <strong>Janela de Chegada (Etapas 1 e 2):</strong> de{' '}
                                  <strong className="font-mono-num">{arrivalWin.windowStartFormatted || '—'}</strong> ({EMPLOYEE_ARRIVAL_BEFORE_MINUTES} min antes) até{' '}
                                  <strong className="font-mono-num">{arrivalWin.windowEndFormatted || '—'}</strong> ({EMPLOYEE_ARRIVAL_AFTER_MINUTES} min depois do horário agendado).{' '}
                                  {arrivalWin.canConfirm
                                    ? `Liberado agora (faltam ${arrivalWin.minutesRemaining} min).`
                                    : arrivalWin.phase === 'before_window'
                                      ? `Libera em ${arrivalWin.minutesUntilOpen} min.`
                                      : 'Prazo de chegada encerrado.'}
                                </p>
                                <p>
                                  <strong>1º Passo — Cheguei no Local:</strong> foto ao vivo na hora pela câmera (sem álbum) + assinatura só do funcionário.{' '}
                                  <strong>2º Passo — Fui Recebido no Local:</strong> libera após o 1º passo (com assinatura do funcionário e do cliente).
                                </p>
                              </div>
                            )}

                            {checkedIn && (
                              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 flex flex-wrap items-center gap-3 text-xs">
                                {linkedAppointment.arrivalCheckinPhoto && (
                                  <RequestMediaThumb
                                    media={linkedAppointment.arrivalCheckinPhoto}
                                    sizeClass="h-14 w-14"
                                    onClick={() =>
                                      setLightboxMedia(linkedAppointment.arrivalCheckinPhoto!)
                                    }
                                  />
                                )}
                                <div className="space-y-0.5 text-emerald-950 dark:text-emerald-100">
                                  <p className="font-bold flex items-center gap-1">
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                                    Etapa 1 concluída: Cheguei no Local ✓
                                  </p>
                                  {linkedAppointment.arrivalCheckinEmployeeSignature && (
                                    <p className="text-[11px] text-emerald-900 dark:text-emerald-200">
                                      Assinado por{' '}
                                      <strong>{linkedAppointment.arrivalCheckinEmployeeSignature.signerName}</strong> em{' '}
                                      <span className="font-mono-num">
                                        {formatDateTimeBR(linkedAppointment.arrivalCheckinEmployeeSignature.signedAt)}
                                      </span>
                                    </p>
                                  )}
                                </div>
                              </div>
                            )}

                            {!linkedAppointment.arrivalPending &&
                              !checkedIn &&
                              arrivalWin.canConfirm &&
                              showCheckinStep && (
                                <div className="rounded-lg border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 space-y-3">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                                      <Camera className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                                      Etapa 1 — Cheguei no Local (Foto na Hora + Assinatura do Funcionário)
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setShowCheckinStep(false);
                                        setCheckinPhoto(null);
                                      }}
                                      className="text-xs font-semibold text-[#5C6561] dark:text-[#9CA6A1] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer"
                                    >
                                      Fechar
                                    </button>
                                  </div>

                                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-2.5">
                                    {checkinPhoto ? (
                                      <div className="flex items-center gap-2.5">
                                        <RequestMediaThumb
                                          media={checkinPhoto}
                                          sizeClass="h-12 w-12"
                                          onClick={() => setLightboxMedia(checkinPhoto)}
                                        />
                                        <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                                          Foto de chegada registrada ✓
                                        </span>
                                      </div>
                                    ) : (
                                      <span className="text-xs text-amber-900 dark:text-amber-200 font-medium">
                                        Tire a foto na hora pela câmera (álbum desativado).
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setShowCheckinCamera(true)}
                                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                                    >
                                      <Camera className="h-3.5 w-3.5 text-[#10B981]" />
                                      {checkinPhoto ? 'Tirar Nova Foto' : 'Tirar Foto Agora'}
                                    </button>
                                  </div>

                                  {checkinPhoto ? (
                                    <DigitalSignaturePad
                                      defaultSignerName={currentUser.name}
                                      declarationText="Confirmo que cheguei ao endereço agendado no horário combinado e registrei minha foto ao vivo no local."
                                      submitLabel="Assinar Cheguei no Local"
                                      submitting={checkinSubmitting}
                                      onCancel={() => {
                                        setShowCheckinStep(false);
                                        setCheckinPhoto(null);
                                      }}
                                      onConfirm={(sig) => void handleInspectionEmployeeCheckin(sig)}
                                    />
                                  ) : (
                                    <p className="text-[11px] text-amber-800 dark:text-amber-300">
                                      Capture a foto pela câmera acima para liberar a assinatura do funcionário.
                                    </p>
                                  )}
                                </div>
                              )}

                            {!linkedAppointment.arrivalPending &&
                              canReceive &&
                              showArrivalEmployeePad && (
                                <div className="rounded-lg border border-sky-300 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-3">
                                  <p className="text-xs font-bold text-sky-900 dark:text-sky-200">
                                    Etapa 2 — Fui Recebido no Local (envia para assinatura do Cliente)
                                  </p>
                                  <DigitalSignaturePad
                                    defaultSignerName={currentUser.name}
                                    declarationText="Confirmo que fui recebido no imóvel por uma pessoa responsável para realizar a vistoria e solicito a assinatura do cliente."
                                    submitLabel="Assinar Fui Recebido no Local"
                                    submitting={arrivalSubmitting}
                                    onCancel={() => setShowArrivalEmployeePad(false)}
                                    onConfirm={(sig) =>
                                      void handleInspectionEmployeeArrival(sig)
                                    }
                                  />
                                </div>
                              )}

                            <div className="flex flex-wrap items-center gap-2">
                              {!linkedAppointment.arrivalPending && !checkedIn && (
                                <button
                                  type="button"
                                  disabled={!arrivalWin.canConfirm}
                                  onClick={() => {
                                    if (!arrivalWin.canConfirm) return;
                                    setError(null);
                                    setCheckinPhoto(null);
                                    setShowCheckinStep(true);
                                    setShowArrivalEmployeePad(false);
                                  }}
                                  title={
                                    arrivalWin.canConfirm
                                      ? `Liberado até ${arrivalWin.windowEndFormatted}`
                                      : arrivalWin.phase === 'before_window'
                                        ? `Libera ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} min antes (${arrivalWin.windowStartFormatted}) até ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} min depois (${arrivalWin.windowEndFormatted})`
                                        : `Prazo encerrado às ${arrivalWin.windowEndFormatted}`
                                  }
                                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold ${
                                    arrivalWin.canConfirm
                                      ? 'bg-[#161918] dark:bg-[#262B29] text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer'
                                      : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#4B5450] dark:text-[#BCC7C2] cursor-not-allowed'
                                  }`}
                                >
                                  {arrivalWin.canConfirm ? (
                                    <Camera className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                                  ) : (
                                    <Lock className="h-3.5 w-3.5" />
                                  )}
                                  {arrivalWin.canConfirm
                                    ? `Cheguei no Local (até ${arrivalWin.windowEndFormatted})`
                                    : arrivalWin.phase === 'before_window'
                                      ? `Cheguei no Local (${arrivalWin.windowStartFormatted}–${arrivalWin.windowEndFormatted})`
                                      : 'Prazo encerrado (cancelado)'}
                                </button>
                              )}

                              {!linkedAppointment.arrivalPending &&
                                (!showArrivalEmployeePad || !canReceive) && (
                                  <button
                                    type="button"
                                    disabled={!canReceive}
                                    onClick={() => {
                                      if (!canReceive) return;
                                      setError(null);
                                      setShowArrivalEmployeePad(true);
                                    }}
                                    title={
                                      !checkedIn
                                        ? 'Faça primeiro "Cheguei no Local" (foto + assinatura)'
                                        : !arrivalWin.canConfirm
                                          ? `Disponível apenas entre ${arrivalWin.windowStartFormatted} e ${arrivalWin.windowEndFormatted}`
                                          : `Liberado até ${arrivalWin.windowEndFormatted}`
                                    }
                                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold ${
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
                                )}

                              <button
                                type="button"
                                disabled={!canOpenCancel}
                                onClick={() => {
                                  if (!canOpenCancel) return;
                                  openInspectionEmployeeCancelModal(linkedAppointment);
                                }}
                                title={
                                  canOpenCancel
                                    ? 'Cancelar por falta de presença do cliente ou cliente não quis'
                                    : `Libera a partir de ${arrivalWin.windowStartFormatted || ''}`
                                }
                                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                                  canOpenCancel
                                    ? 'border border-rose-300 bg-rose-600 text-white hover:bg-rose-700 cursor-pointer'
                                    : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#E2E7E4] dark:bg-[#2D3331] text-[#4B5450] dark:text-[#BCC7C2] cursor-not-allowed'
                                }`}
                              >
                                {canOpenCancel ? (
                                  <XCircle className="h-3.5 w-3.5" />
                                ) : (
                                  <Lock className="h-3.5 w-3.5" />
                                )}
                                Cancelar Vistoria / Atendimento
                              </button>
                            </div>

                            {!noShowInfo.available && (
                              <p className="text-[11px] text-amber-900 dark:text-amber-200 bg-amber-100/80 dark:bg-amber-950/55 border border-amber-300 dark:border-amber-700/60 rounded-lg px-3 py-2">
                                {canOpenCancel
                                  ? `Se o cliente recusou no local ("Cliente não quis"), já é possível cancelar agora com justificativa e foto ao vivo pela câmera. Para "Falta de presença do cliente", aguarde +${EMPLOYEE_CLIENT_NOSHOW_MINUTES} min (${noShowInfo.unlockTimeFormatted || ''}).`
                                  : `O cancelamento pelo funcionário abre na janela de chegada (${arrivalWin.windowStartFormatted || ''}), exigindo justificativa do motivo e foto na hora pela câmera (sem álbum).`}
                              </p>
                            )}
                          </div>
                        );
                      })()}

                    {linkedAppointment &&
                      linkedAppointment.status !== 'Concluído' &&
                      linkedAppointment.status !== 'Cancelado' &&
                      userRole === 'client' &&
                      linkedAppointment.arrivalPending &&
                      Boolean(linkedAppointment.arrivalEmployeeSignature) && (
                        showArrivalClientPad ? (
                          <div className="rounded-lg border border-sky-300 bg-[#FFFFFF] dark:bg-[#1D2220] p-3">
                            <DigitalSignaturePad
                              defaultSignerName={currentUser.name}
                              declarationText="Confirmo que recebi o funcionário da equipe Fabik Premium no local para a realização da vistoria e dos serviços."
                              submitLabel="Assinar Recebimento no Local"
                              submitting={arrivalSubmitting}
                              onCancel={() => setShowArrivalClientPad(false)}
                              onConfirm={(sig) => void handleInspectionClientArrival(sig)}
                            />
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setShowArrivalClientPad(true)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-800 cursor-pointer"
                          >
                            <PenTool className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                            Assinar Recebimento no Local
                          </button>
                        )
                      )}
                  </div>
                )}

              {/* Confirmação de chegada já assinada por ambos */}
              {activeInspection &&
                linkedAppointment &&
                isArrivalConfirmedForLinkedApt &&
                (linkedAppointment.arrivalCheckinPhoto ||
                  linkedAppointment.arrivalCheckinEmployeeSignature ||
                  linkedAppointment.arrivalEmployeeSignature ||
                  linkedAppointment.arrivalClientSignature) && (
                  <div className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/50 dark:bg-sky-950/40 p-4 space-y-2.5">
                    <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                      <MapPin className="h-4 w-4 text-sky-700 dark:text-sky-300" />
                      Chegada e Recebimento no Local Confirmados e Assinados
                    </p>
                    {(linkedAppointment.arrivalCheckinPhoto ||
                      linkedAppointment.arrivalCheckinEmployeeSignature) && (
                      <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5 flex flex-wrap items-center gap-3 text-xs">
                        {linkedAppointment.arrivalCheckinPhoto && (
                          <RequestMediaThumb
                            media={linkedAppointment.arrivalCheckinPhoto}
                            sizeClass="h-14 w-14"
                            onClick={() =>
                              setLightboxMedia(linkedAppointment.arrivalCheckinPhoto!)
                            }
                          />
                        )}
                        <div>
                          <p className="font-bold text-emerald-900 dark:text-emerald-200">
                            Etapa 1 · Cheguei no Local (Foto + Assinatura do Funcionário)
                          </p>
                          {linkedAppointment.arrivalCheckinEmployeeSignature && (
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              {linkedAppointment.arrivalCheckinEmployeeSignature.signerName} ·{' '}
                              <span className="font-mono-num">
                                {formatDateTimeBR(linkedAppointment.arrivalCheckinEmployeeSignature.signedAt)}
                              </span>
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {linkedAppointment.arrivalEmployeeSignature && (
                        <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5">
                          <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                            Funcionário (Recebido): {linkedAppointment.arrivalEmployeeSignature.signerName}
                          </p>
                          <p className="text-[10px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                            {formatDateTimeBR(linkedAppointment.arrivalEmployeeSignature.signedAt)}
                          </p>
                        </div>
                      )}
                      {linkedAppointment.arrivalClientSignature && (
                        <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5">
                          <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                            Cliente: {linkedAppointment.arrivalClientSignature.signerName}
                          </p>
                          <p className="text-[10px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                            {formatDateTimeBR(linkedAppointment.arrivalClientSignature.signedAt)}
                          </p>
                        </div>
                      )}
                    </div>
                    {isEmployee &&
                      isAssignedEmployeeForActive &&
                      !isInspectionConcluded(activeInspection) &&
                      activeInspection.status !== 'Assinada' &&
                      !activeInspection.signature &&
                      !activeInspection.cancellationPending &&
                      linkedAppointment.status !== 'Concluído' &&
                      linkedAppointment.status !== 'Cancelado' && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => openInspectionEmployeeCancelModal(linkedAppointment)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800/60 bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Cancelar Vistoria / Atendimento (Foto + Justificativa)</span>
                          </button>
                          <a
                            href={buildEmployeeSupportCancellationWhatsappUrl({
                              employeeName: currentUser.name,
                              clientName: activeInspection.clientName,
                              serviceTitle: `${activeInspection.category} (${activeInspection.protocol})`,
                              date: activeInspection.date,
                              time: activeInspection.scheduledTime || '09:00',
                              protocol: activeInspection.protocol,
                              supportPhone: supportWhatsappNumber,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-rose-800 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/45 transition"
                          >
                            <MessageCircle className="h-3.5 w-3.5 text-[#25D366]" />
                            <span>Suporte pra Cancelar (WhatsApp Business)</span>
                          </a>
                        </div>
                      )}
                  </div>
                )}

              {/* Registro de Horários da Vistoria (Chegada, Entrada, Cancelamento, Encerramento) */}
              {activeInspection &&
                (() => {
                  const arrivedAt =
                    activeInspection.arrivedAt ||
                    linkedAppointment?.arrivalRequestedAt ||
                    linkedAppointment?.arrivalEmployeeSignature?.signedAt;
                  const enteredAt =
                    activeInspection.enteredAt ||
                    linkedAppointment?.startedAt ||
                    linkedAppointment?.arrivalClientSignature?.signedAt;
                  const cancelledAt = linkedAppointment?.cancelledAt;
                  const submittedAt = activeInspection.submittedAt;
                  const concludedAt =
                    activeInspection.concludedAt ||
                    activeInspection.adminSignature?.signedAt ||
                    (activeInspection.status === 'Assinada'
                      ? activeInspection.signature?.signedAt
                      : undefined);

                  if (!arrivedAt && !enteredAt && !cancelledAt && !submittedAt && !concludedAt) {
                    return null;
                  }

                  return (
                    <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 px-4 py-3 text-xs text-[#262B29] dark:text-[#D5DDD9] space-y-1.5">
                      <p className="font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                        Registro de Horários da Vistoria
                      </p>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono-num">
                        {arrivedAt && (
                          <span>
                            <strong>Chegou no local:</strong> {formatDateTimeBR(arrivedAt)}
                          </span>
                        )}
                        {enteredAt && (
                          <span>
                            <strong>Entrou no imóvel:</strong> {formatDateTimeBR(enteredAt)}
                          </span>
                        )}
                        {submittedAt && (
                          <span>
                            <strong>Enviada para assinatura:</strong> {formatDateTimeBR(submittedAt)}
                          </span>
                        )}
                        {cancelledAt && (
                          <span className="text-red-700 dark:text-red-400">
                            <strong>Cancelou em:</strong> {formatDateTimeBR(cancelledAt)}
                          </span>
                        )}
                        {concludedAt && (
                          <span className="text-emerald-800 dark:text-emerald-300">
                            <strong>Vistoria encerrou em:</strong> {formatDateTimeBR(concludedAt)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}

              {/* Banner da Vistoria de Serviço coligada à solicitação do cliente */}
              {activeInspection &&
                activeInspection.category === 'Vistoria de Serviço' &&
                activeInspection.requestedServiceName && (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 text-xs space-y-2">
                    <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                      Serviço Solicitado: {activeInspection.requestedServiceName}
                    </p>
                    <p className="text-[#262B29] dark:text-[#D5DDD9]">
                      Cômodo escolhido pelo cliente na solicitação:{' '}
                      <strong className="text-[#161918] dark:text-[#F8FAF9]">
                        {activeInspection.requestedRoomName || 'Não informado'}
                      </strong>
                    </p>
                    <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                      Registre abaixo as fotos do <strong>Antes</strong> e do <strong>Depois</strong> do serviço realizado neste cômodo antes de enviar para assinatura (Funcionário Responsável, Cliente e Administrador).
                    </p>
                    {activeInspection.clientRequestMedia &&
                      activeInspection.clientRequestMedia.length > 0 && (
                        <div className="pt-1 space-y-1.5">
                          <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                            Fotos/Vídeos enviados pelo cliente no chamado ({activeInspection.clientRequestMedia.length}):
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {activeInspection.clientRequestMedia.map((med, mIdx) => (
                              <RequestMediaThumb
                                key={med.id || `insp-client-med-${mIdx}`}
                                media={med}
                                sizeClass="h-16 w-16"
                                borderClass="border-[#D4DDD8] dark:border-[#353D3A]"
                                showSize={med.type === 'video'}
                                onClick={() => setLightboxMedia(med)}
                              />
                            ))}
                          </div>
                        </div>
                      )}
                  </div>
                )}

              {/* Mapeamento Estrutural do Imóvel (exibido apenas na Vistoria já criada, preenchido pelo técnico em campo) */}
              {activeInspection?.category === 'Vistoria Inicial' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                      Mapeamento Estrutural do Imóvel
                    </h4>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    {dynamicCountFields.map((field) => {
                      const activeCounts = isReadOnlyInspection
                        ? activeInspection?.counts
                        : counts;
                      const isTotalField = field.key === 'totalRooms';
                      const isFixedNonRoom =
                        field.key === 'floors' || field.key === 'distanceKm';
                      const val = isTotalField
                        ? computeTotalRoomsCount(activeCounts, planPricingConfig)
                        : getInspectionCountValue(activeCounts, field.key);
                      return (
                        <div
                          key={field.key}
                          className={`rounded-lg border p-2.5 ${
                            isTotalField
                              ? 'border-[#161918]/30 bg-emerald-50/70 dark:bg-emerald-950/40'
                              : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80'
                          }`}
                        >
                          <label className="block text-[11px] font-medium text-[#4B5450] dark:text-[#BCC7C2]">
                            {field.label}
                          </label>
                          {isReadOnlyInspection || isTotalField ? (
                            <div className="mt-1 flex items-baseline justify-between gap-1">
                              <p className="font-mono-num text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                                {val}
                              </p>
                              {isTotalField && (
                                <span className="text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                                  Automático
                                </span>
                              )}
                            </div>
                          ) : (
                            <input
                              type="number"
                              min={0}
                              value={val}
                              onChange={(e) =>
                                handleCountFieldChange(
                                  field.key,
                                  Math.max(0, Number(e.target.value) || 0),
                                )
                              }
                              className="mt-1 w-full rounded border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1 text-sm font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]"
                            />
                          )}
                          {isFixedNonRoom && (
                            <p className="mt-1 text-[10px] text-[#747E7A] dark:text-[#747E7A]">
                              Não soma nos cômodos
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                      Outros Detalhes / Observações Estruturais
                    </label>
                    {isReadOnlyInspection ? (
                      <p className="mt-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 text-sm text-[#262B29] dark:text-[#D5DDD9]">
                        {activeInspection?.counts.othersNote || 'Nenhum detalhe adicional registrado.'}
                      </p>
                    ) : (
                      <textarea
                        rows={2}
                        value={counts.othersNote}
                        onChange={(e) =>
                          setCounts((prev) => ({ ...prev, othersNote: e.target.value }))
                        }
                        placeholder="Ex.: Área gourmet externa, casa de máquinas, edícula..."
                        className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm"
                      />
                    )}
                  </div>

                  {!isReadOnlyInspection && activeInspection && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/25 px-4 py-3">
                      <div className="text-xs text-[#262B29] dark:text-[#D5DDD9]">
                        <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                          Suporte para adicionar cômodo
                        </p>
                        <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                          Apareceu um cômodo diferente que não está na lista acima? Entre em contato com o Administrador pelo WhatsApp para cadastrar e ele aparecerá aqui automaticamente.
                        </p>
                      </div>
                      <a
                        href={toWhatsappBusinessHref(
                          supportWhatsappNumber,
                          `Olá, Administrador! Estou na ${activeInspection.category} (${activeInspection.protocol}) do cliente ${activeInspection.clientName} e preciso que adicione um novo cômodo na lista do Mapeamento Estrutural do Imóvel.`,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap shrink-0"
                      >
                        <MessageCircle className="h-4 w-4 text-[#10B981]" />
                        <span>Suporte WhatsApp Business</span>
                      </a>
                    </div>
                  )}
                </div>
              )}

              {/* Ambientes / Cômodos com Fotos Individuais (somente após a vistoria estar marcada) */}
              {(() => {
                const isServiceInspection =
                  activeInspection?.category === 'Vistoria de Serviço';
                const isLinkedServiceRequest = Boolean(activeInspection?.serviceRequestId);
                const displayedRooms = isReadOnlyInspection
                  ? activeInspection?.rooms ?? []
                  : rooms;
                const isStandaloneFollowup =
                  activeInspection?.category === 'Vistoria de Serviço' && !isLinkedServiceRequest;
                const clientInitialRooms =
                  isStandaloneFollowup && activeInspection
                    ? getClientInitialRooms(activeInspection.clientId)
                    : [];
                const initialRoomKeySet = new Set(
                  clientInitialRooms.map((r) => normalizeRoomNameKey(r.name)),
                );
                const existingRoomKeySet = new Set(
                  displayedRooms.map((r) => normalizeRoomNameKey(r.name)),
                );
                const missingInitialRooms = clientInitialRooms.filter(
                  (ir) => !existingRoomKeySet.has(normalizeRoomNameKey(ir.name)),
                );
                const completedRoomsCount = displayedRooms.filter((r) =>
                  isServiceInspection
                    ? (r.beforePhotos?.length ?? 0) > 0 && (r.afterPhotos?.length ?? 0) > 0
                    : r.photos.length > 0,
                ).length;
                const allDisplayedComplete =
                  displayedRooms.length > 0 && completedRoomsCount === displayedRooms.length;

                const handleSyncMissingInitialRooms = () => {
                  if (missingInitialRooms.length === 0) return;
                  const additions: InspectionRoom[] = missingInitialRooms.map((ir, idx) => ({
                    id: `rm-sync-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
                    name: ir.name,
                    notes: '',
                    photos: [],
                    ...(isServiceInspection ? { beforePhotos: [], afterPhotos: [] } : {}),
                  }));
                  const nextRooms = [...roomsRef.current, ...additions];
                  roomsRef.current = nextRooms;
                  setRooms(nextRooms);
                };

                return (
              <div className="space-y-4">
                <div>
                  <h4 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                    {isServiceInspection
                      ? 'Cômodo(s) do Serviço e Fotos Obrigatórias (Antes e Depois)'
                      : 'Ambientes e Fotos Obrigatórias por Cômodo'}
                  </h4>
                  <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                    {isServiceInspection
                      ? 'É obrigatório tirar fotos na hora do ANTES e do DEPOIS de cada cômodo antes de entregar.'
                      : 'É obrigatório tirar pelo menos 1 foto na hora de cada cômodo antes de entregar.'}
                  </p>
                </div>

                {/* Barra de Progresso das Fotos Obrigatórias por Cômodo */}
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                    allDisplayedComplete && missingInitialRooms.length === 0
                      ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200'
                      : 'border-amber-300 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 text-amber-950 dark:text-amber-200'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Camera className="h-4 w-4 shrink-0 text-[#161918] dark:text-[#F8FAF9]" />
                    <span>
                      <strong>Fotos obrigatórias por cômodo:</strong>{' '}
                      <span className="font-mono-num font-bold">
                        {completedRoomsCount} de {displayedRooms.length}
                      </span>{' '}
                      cômodo(s) completo(s)
                      {isServiceInspection ? ' (Antes + Depois)' : ''}.
                    </span>
                  </div>
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                      allDisplayedComplete && missingInitialRooms.length === 0
                        ? 'bg-emerald-700 text-white'
                        : 'bg-amber-600 text-white'
                    }`}
                  >
                    {displayedRooms.length === 0
                      ? 'Aguardando cômodos'
                      : allDisplayedComplete && missingInitialRooms.length === 0
                        ? 'Todos fotografados ✓'
                        : `Faltam ${displayedRooms.length - completedRoomsCount} cômodo(s)`}
                  </span>
                </div>

                {!isReadOnlyInspection && missingInitialRooms.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 px-3.5 py-2.5 text-xs text-amber-950 dark:text-amber-100">
                    <span>
                      Faltam <strong>{missingInitialRooms.length} cômodo(s)</strong> da Vistoria Inicial ({missingInitialRooms.map((r) => r.name).join(', ')}). Todos são obrigatórios para entregar esta {activeInspection?.category}.
                    </span>
                    <button
                      type="button"
                      onClick={handleSyncMissingInitialRooms}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5 text-[#10B981]" />
                      Importar Cômodos da Vistoria Inicial
                    </button>
                  </div>
                )}

                <div className="space-y-3">
                  {displayedRooms.map(
                    (room, idx) => {
                      const beforeList = room.beforePhotos ?? [];
                      const afterList = room.afterPhotos ?? [];
                      const isRoomComplete = isServiceInspection
                        ? beforeList.length > 0 && afterList.length > 0
                        : room.photos.length > 0;
                      const isRequiredFromInitial =
                        isStandaloneFollowup &&
                        initialRoomKeySet.has(normalizeRoomNameKey(room.name));
                      return (
                      <div
                        key={room.id}
                        className={`rounded-xl border p-4 space-y-3 ${
                          !isReadOnlyInspection && !isRoomComplete
                            ? 'border-amber-300 dark:border-amber-800/60 bg-amber-50/25 dark:bg-amber-950/40'
                            : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/60 dark:bg-[#262B29]/60'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <h5 className="font-semibold text-sm text-[#161918] dark:text-[#F8FAF9]">
                              {idx + 1}. {room.name}
                            </h5>
                            {isRequiredFromInitial && (
                              <span className="rounded bg-[#161918]/10 dark:bg-[#262B29] px-2 py-0.5 text-[10px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                                Da Vistoria Inicial
                              </span>
                            )}
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                                isRoomComplete
                                  ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-800 dark:text-emerald-200'
                                  : 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                              }`}
                            >
                              {isServiceInspection
                                ? isRoomComplete
                                  ? 'Antes e Depois ✓'
                                  : 'Obrigatório: Antes e Depois'
                                : isRoomComplete
                                  ? `${room.photos.length} foto(s) ✓`
                                  : 'Foto obrigatória'}
                            </span>
                          </div>

                          {!isReadOnlyInspection && !isServiceInspection && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={uploadingPhotoKey !== null}
                                onClick={() =>
                                  setCameraTarget({
                                    roomId: room.id,
                                    photoGroup: 'photos',
                                    label: `Foto do Cômodo (Câmera ou Galeria) — ${room.name}`,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-50 cursor-pointer"
                              >
                                {uploadingPhotoKey === `${room.id}:photos` ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Camera className="h-3.5 w-3.5" />
                                )}
                                <span>
                                  {uploadingPhotoKey === `${room.id}:photos`
                                    ? 'Salvando foto...'
                                    : 'Foto (Câmera / Galeria)'}
                                </span>
                              </button>
                            </div>
                          )}
                        </div>

                        {isReadOnlyInspection ? (
                          <p className="text-sm text-[#262B29] dark:text-[#D5DDD9]">
                            {room.notes || 'Sem observações técnicas adicionais para este cômodo.'}
                          </p>
                        ) : (
                          <textarea
                            rows={2}
                            value={room.notes}
                            onChange={(e) =>
                              setRooms((prev) =>
                                prev.map((r) =>
                                  r.id === room.id ? { ...r, notes: e.target.value } : r,
                                ),
                              )
                            }
                            placeholder={`Observação técnica do cômodo ${room.name}...`}
                            className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm"
                          />
                        )}

                        {isServiceInspection && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                            {/* Fotos do ANTES */}
                            <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  Fotos do ANTES do Serviço ({beforeList.length}) *
                                </span>
                                {!isReadOnlyInspection && (
                                  <button
                                    type="button"
                                    disabled={uploadingPhotoKey !== null}
                                    onClick={() =>
                                      setCameraTarget({
                                        roomId: room.id,
                                        photoGroup: 'beforePhotos',
                                        label: `Foto do Antes (Câmera ou Galeria) — ${room.name}`,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-50 cursor-pointer"
                                  >
                                    {uploadingPhotoKey === `${room.id}:beforePhotos` ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Camera className="h-3 w-3" />
                                    )}
                                    <span>
                                      {uploadingPhotoKey === `${room.id}:beforePhotos`
                                        ? 'Salvando...'
                                        : 'Antes (Câmera/Galeria)'}
                                    </span>
                                  </button>
                                )}
                              </div>
                              {beforeList.length === 0 ? (
                                <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                                  Nenhuma foto do antes anexada ainda.
                                </p>
                              ) : (
                                <div className="grid grid-cols-3 gap-2">
                                  {beforeList.map((photo, pIdx) => (
                                    <div
                                      key={`${room.id}-before-${pIdx}`}
                                      className="relative group aspect-square overflow-hidden rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220]"
                                    >
                                      <InspectionPhotoImg
                                        src={photo}
                                        alt={`${room.name} antes ${pIdx + 1}`}
                                        onClick={() => setLightboxPhoto(photo)}
                                      />
                                      {room.photoUploadTimestamps?.[photo] && (
                                        <span className="pointer-events-none absolute bottom-0 inset-x-0 bg-black/70 px-1 py-0.5 text-[9px] text-white text-center font-mono-num">
                                          {new Date(room.photoUploadTimestamps[photo]).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                                        </span>
                                      )}
                                      {!isReadOnlyInspection && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleRemoveRoomPhoto(
                                              room.id,
                                              'beforePhotos',
                                              pIdx,
                                            )
                                          }
                                          className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white hover:bg-red-600 cursor-pointer"
                                          aria-label="Remover foto do antes"
                                        >
                                          <X className="h-3 w-3" />
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* Fotos do DEPOIS */}
                            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  Fotos do DEPOIS do Serviço ({afterList.length}) *
                                </span>
                                {!isReadOnlyInspection && (
                                  <button
                                    type="button"
                                    disabled={uploadingPhotoKey !== null}
                                    onClick={() =>
                                      setCameraTarget({
                                        roomId: room.id,
                                        photoGroup: 'afterPhotos',
                                        label: `Foto do Depois (Câmera ou Galeria) — ${room.name}`,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-50 cursor-pointer"
                                  >
                                    {uploadingPhotoKey === `${room.id}:afterPhotos` ? (
                                      <Loader2 className="h-3 w-3 animate-spin text-[#047857] dark:text-[#10B981]" />
                                    ) : (
                                      <Camera className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                                    )}
                                    <span>
                                      {uploadingPhotoKey === `${room.id}:afterPhotos`
                                        ? 'Salvando...'
                                        : 'Depois (Câmera/Galeria)'}
                                    </span>
                                  </button>
                                )}
                              </div>
                              {afterList.length === 0 ? (
                                <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                                  Nenhuma foto do depois anexada ainda.
                                </p>
                              ) : (
                                <div className="grid grid-cols-3 gap-2">
                                  {afterList.map((photo, pIdx) => (
                                    <div
                                      key={`${room.id}-after-${pIdx}`}
                                      className="relative group aspect-square overflow-hidden rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220]"
                                    >
                                      <InspectionPhotoImg
                                        src={photo}
                                        alt={`${room.name} depois ${pIdx + 1}`}
                                        onClick={() => setLightboxPhoto(photo)}
                                      />
                                      {room.photoUploadTimestamps?.[photo] && (
                                        <span className="pointer-events-none absolute bottom-0 inset-x-0 bg-black/70 px-1 py-0.5 text-[9px] text-white text-center font-mono-num">
                                          {new Date(room.photoUploadTimestamps[photo]).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                                        </span>
                                      )}
                                      {!isReadOnlyInspection && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleRemoveRoomPhoto(
                                              room.id,
                                              'afterPhotos',
                                              pIdx,
                                            )
                                          }
                                          className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white hover:bg-red-600 cursor-pointer"
                                          aria-label="Remover foto do depois"
                                        >
                                          <X className="h-3 w-3" />
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {room.photos.length > 0 && (
                          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
                            {room.photos.map((photo, pIdx) => (
                              <div
                                key={`${room.id}-ph-${pIdx}`}
                                className="relative group aspect-square overflow-hidden rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220]"
                              >
                                <InspectionPhotoImg
                                  src={photo}
                                  alt={`${room.name} foto ${pIdx + 1}`}
                                  onClick={() => setLightboxPhoto(photo)}
                                />
                                {room.photoUploadTimestamps?.[photo] && (
                                  <span className="pointer-events-none absolute bottom-0 inset-x-0 bg-black/70 px-1 py-0.5 text-[9px] text-white text-center font-mono-num">
                                    {new Date(room.photoUploadTimestamps[photo]).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                                  </span>
                                )}
                                {!isReadOnlyInspection && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleRemoveRoomPhoto(room.id, 'photos', pIdx)
                                    }
                                    className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white hover:bg-red-600 cursor-pointer"
                                    aria-label="Remover foto"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                    },
                  )}
                </div>
              </div>
                );
              })()}

              {/* Relatório Técnico Geral */}
              <div>
                <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                  Parecer / Relatório Técnico da Equipe Fabik Premium
                </label>
                {isReadOnlyInspection ? (
                  <p className="mt-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 text-sm text-[#222725] dark:text-[#EEF2F0]">
                    {activeInspection?.technicalSummary || 'Sem parecer adicional registrado.'}
                  </p>
                ) : (
                  <textarea
                    rows={3}
                    value={technicalSummary}
                    onChange={(e) => setTechnicalSummary(e.target.value)}
                    placeholder="Descreva o escopo de atendimento e considerações técnicas desta vistoria..."
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm"
                  />
                )}
              </div>

              {/* Confirmar Materiais Separados no Almoxarifado para o Cliente — SOMENTE na Vistoria de Serviço */}
              {activeInspection &&
                activeInspection.category === 'Vistoria de Serviço' &&
                (() => {
                  const clientWarehouseNotes = employeeMaterialNotes.filter((n) => {
                    if (
                      n.status === 'Cancelada pelo Admin' ||
                      n.financialDecision === 'cancelled'
                    ) {
                      return false;
                    }
                    if (n.usageScope !== 'Cliente / Obra' && !n.clientId) return false;
                    if (
                      linkedAppointment &&
                      n.appointmentId &&
                      n.appointmentId === linkedAppointment.id
                    ) {
                      return true;
                    }
                    if (n.inspectionId && n.inspectionId === activeInspection.id) {
                      return true;
                    }
                    if (
                      activeInspection.serviceRequestId &&
                      n.serviceRequestId === activeInspection.serviceRequestId
                    ) {
                      return true;
                    }
                    if (
                      !n.appointmentId &&
                      !n.inspectionId &&
                      !n.serviceRequestId &&
                      n.clientId === activeInspection.clientId
                    ) {
                      return true;
                    }
                    return false;
                  });

                  const canConfirmMaterials =
                    (isAdmin || (isEmployee && isAssignedEmployeeForActive)) &&
                    isArrivalConfirmedForLinkedApt;

                  return (
                    <div className="rounded-xl border-2 border-[#161918]/25 dark:border-[#10B981]/35 bg-emerald-50/25 dark:bg-emerald-950/40 p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E7E4] dark:border-[#262B29] pb-2.5">
                        <div className="flex items-center gap-2">
                          <Package className="h-5 w-5 text-[#047857] dark:text-[#10B981]" />
                          <div>
                            <h4 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                              Confirmar Materiais para o Cliente (Almoxarifado)
                            </h4>
                            <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                              Materiais separados para esta Vistoria de Serviço. A confirmação só libera após a chegada no local estar assinada pelo Funcionário e pelo Cliente.
                            </p>
                          </div>
                        </div>
                        <span className="rounded bg-[#161918] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-mono-num font-bold text-[#10B981]">
                          {clientWarehouseNotes.length} nota(s)
                        </span>
                      </div>

                      {!isArrivalConfirmedForLinkedApt && (
                        <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-xs text-amber-950 dark:text-amber-100 flex items-center gap-2">
                          <Lock className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" />
                          <span>
                            Confirmação bloqueada: confirme e assine primeiro a <strong>Chegada no Local (Funcionário + Cliente)</strong> acima.
                          </span>
                        </div>
                      )}

                      {clientWarehouseNotes.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 text-center text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                          Nenhuma nota de material do cliente separada no Almoxarifado para esta Vistoria de Serviço.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {clientWarehouseNotes.map((note) => {
                            const empConfirmed = Boolean(note.employeeDeliverySignature);
                            const cliConfirmed = Boolean(note.clientConfirmationSignature);
                            return (
                              <div
                                key={note.id}
                                className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-3"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-2">
                                  <div>
                                    <p className="font-mono-num text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                      {note.noteNumber}
                                      {note.serviceName ? ` · ${note.serviceName}` : ''}
                                    </p>
                                    <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                                      Enviada em {formatDateTimeBR(note.createdAt)} · Responsável:{' '}
                                      {note.employeeName}
                                    </p>
                                  </div>
                                  {!isEmployee && (
                                    <span className="font-mono-num text-sm font-extrabold text-[#161918] dark:text-[#F8FAF9]">
                                      {formatCurrencyBRL(note.totalAmount)}
                                    </span>
                                  )}
                                </div>

                                {note.media && note.media.length > 0 && (
                                  <div className="flex flex-wrap gap-2">
                                    {note.media.map((med, idx) => (
                                      <RequestMediaThumb
                                        key={med.id || `${note.id}-insp-m-${idx}`}
                                        media={med}
                                        sizeClass="h-14 w-14"
                                        borderClass="border-[#D4DDD8] dark:border-[#353D3A]"
                                        onClick={() => setLightboxMedia(med)}
                                      />
                                    ))}
                                  </div>
                                )}

                                <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/70 dark:bg-[#262B29]/70 divide-y divide-[#EEF2F0] dark:divide-[#262B29]">
                                  {note.items.map((item) => (
                                    <div
                                      key={item.materialId}
                                      className="px-3 py-1.5 flex items-center justify-between text-xs"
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

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                                  {note.employeeDeliverySignature && (
                                    <div className="rounded border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/25 p-2">
                                      <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                        Confirmado p/ Cliente (Técnico):{' '}
                                        {note.employeeDeliverySignature.signerName}
                                      </p>
                                      <p className="font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                                        {formatDateTimeBR(note.employeeDeliverySignature.signedAt)}
                                      </p>
                                    </div>
                                  )}
                                  {note.clientConfirmationSignature && (
                                    <div className="rounded border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/25 p-2">
                                      <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                        Recebimento Assinado (Cliente):{' '}
                                        {note.clientConfirmationSignature.signerName}
                                      </p>
                                      <p className="font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                                        {formatDateTimeBR(note.clientConfirmationSignature.signedAt)}
                                      </p>
                                    </div>
                                  )}
                                </div>

                                {(isAdmin || (isEmployee && isAssignedEmployeeForActive)) &&
                                  !empConfirmed && (
                                    canConfirmMaterials ? (
                                      confirmingDeliveryNoteId === note.id ? (
                                        <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#F8FAF9] dark:bg-[#262B29] p-3">
                                          <DigitalSignaturePad
                                            defaultSignerName={currentUser.name}
                                            declarationText={`Confirmo que conferi e estou entregando os materiais da nota ${note.noteNumber} ao cliente ${activeInspection.clientName} nesta Vistoria de Serviço.`}
                                            submitLabel="Assinar e Confirmar Materiais para o Cliente"
                                            submitting={materialConfirmSubmitting}
                                            onCancel={() => setConfirmingDeliveryNoteId(null)}
                                            onConfirm={(sig) =>
                                              void handleInspectionConfirmMaterialEmployee(
                                                note.id,
                                                sig,
                                              )
                                            }
                                          />
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => setConfirmingDeliveryNoteId(note.id)}
                                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                                        >
                                          <Package className="h-3.5 w-3.5 text-[#10B981]" />
                                          Confirmar Materiais para o Cliente
                                        </button>
                                      )
                                    ) : (
                                      <button
                                        type="button"
                                        disabled
                                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#E2E7E4] dark:bg-[#2D3331] px-3.5 py-2 text-xs font-bold text-[#5C6561] dark:text-[#9CA6A1] cursor-not-allowed"
                                      >
                                        <Lock className="h-3.5 w-3.5" />
                                        Confirmar Materiais para o Cliente (Chegada Pendente)
                                      </button>
                                    )
                                  )}

                                {userRole === 'client' &&
                                  !cliConfirmed &&
                                  isArrivalConfirmedForLinkedApt && (
                                    empConfirmed ? (
                                      confirmingClientReceiptNoteId === note.id ? (
                                        <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#F8FAF9] dark:bg-[#262B29] p-3">
                                          <DigitalSignaturePad
                                            defaultSignerName={currentUser.name}
                                            declarationText={`Confirmo que recebi no local os materiais descritos na nota ${note.noteNumber} para a realização desta Vistoria de Serviço.`}
                                            submitLabel="Assinar Recebimento dos Materiais"
                                            submitting={materialConfirmSubmitting}
                                            onCancel={() => setConfirmingClientReceiptNoteId(null)}
                                            onConfirm={(sig) =>
                                              void handleInspectionConfirmMaterialClient(
                                                note.id,
                                                sig,
                                              )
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
                                      <p className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200">
                                        Aguardando o funcionário confirmar estes materiais em campo para liberar sua assinatura de recebimento.
                                      </p>
                                    )
                                  )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}

              {/* Materiais Utilizados (com Lupinha) e Nota Fiscal de Serviço — SOMENTE na Vistoria de Serviço */}
              {activeInspection &&
                activeInspection.category === 'Vistoria de Serviço' &&
                (() => {
                  const matSearchLower = matSearchQuery.trim().toLowerCase();
                  const filteredCatalog = materialCatalog.filter((item) => {
                    if (!matSearchLower) return true;
                    return (
                      item.name.toLowerCase().includes(matSearchLower) ||
                      item.category.toLowerCase().includes(matSearchLower) ||
                      item.unit.toLowerCase().includes(matSearchLower)
                    );
                  });

                  const resolvedNotaItems: MaterialUsedItem[] = isReadOnlyInspection
                    ? activeInspection.materialsUsed ?? []
                    : draftMaterials
                        .map((entry) => {
                          const cat = materialCatalog.find((m) => m.id === entry.materialId);
                          if (!cat) return null;
                          return {
                            materialId: cat.id,
                            name: cat.name,
                            unit: cat.unit,
                            quantity: entry.quantity,
                            unitPrice: cat.unitPrice,
                            subtotal: Number((cat.unitPrice * entry.quantity).toFixed(2)),
                          };
                        })
                        .filter((x): x is MaterialUsedItem => Boolean(x));

                  const notaTotal = isReadOnlyInspection
                    ? Number(
                        (
                          activeInspection.materialsTotal ??
                          resolvedNotaItems.reduce((s, item) => s + item.subtotal, 0)
                        ).toFixed(2),
                      )
                    : Number(
                        resolvedNotaItems.reduce((s, item) => s + item.subtotal, 0).toFixed(2),
                      );

                  const linkedExpense = materialExpenses.find(
                    (m) =>
                      m.inspectionId === activeInspection.id ||
                      (activeInspection.materialExpenseId &&
                        m.id === activeInspection.materialExpenseId),
                  );

                  const canEditMaterialsHere = !isReadOnlyInspection;

                  if (!canEditMaterialsHere && resolvedNotaItems.length === 0) {
                    return (
                      <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/70 dark:bg-[#262B29]/70 p-4 text-xs text-[#4B5450] dark:text-[#BCC7C2] flex items-center gap-2">
                        <Package className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        <span>
                          Nenhum material adicional lançado nesta Vistoria de Serviço.
                        </span>
                      </div>
                    );
                  }

                  return (
                    <div className="rounded-xl border-2 border-[#161918]/25 dark:border-[#10B981]/35 bg-emerald-50/20 dark:bg-emerald-950/40 p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E7E4] dark:border-[#262B29] pb-3">
                        <div className="flex items-center gap-2">
                          <Receipt className="h-5 w-5 text-[#047857] dark:text-[#10B981]" />
                          <div>
                            <h4 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                              Materiais Utilizados &amp; Nota Fiscal do Serviço
                            </h4>
                            <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                              {isEmployee
                                ? 'Pesquise os materiais cadastrados pelo Administrador na aba Materiais e informe a quantidade utilizada.'
                                : 'Pesquise os materiais cadastrados pelo Administrador na aba Materiais; o valor unitário é multiplicado automaticamente pela quantidade.'}
                            </p>
                          </div>
                        </div>

                        {activeInspection.materialReceiptNumber && (
                          <span className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1 text-xs font-mono-num font-bold text-[#10B981]">
                            Nota {activeInspection.materialReceiptNumber}
                          </span>
                        )}
                      </div>

                      {canEditMaterialsHere && (
                        <div className="space-y-3 rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4">
                          {/* Campo com Lupinha para pesquisar material */}
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                            <div className="sm:col-span-5">
                              <label className="block text-[11px] font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                                Pesquisar Material (Lupinha)
                              </label>
                              <div className="relative">
                                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#161918] dark:text-[#F8FAF9]" />
                                <input
                                  type="text"
                                  value={matSearchQuery}
                                  onChange={(e) => {
                                    const q = e.target.value;
                                    setMatSearchQuery(q);
                                    const firstMatch = materialCatalog.find((item) => {
                                      const l = q.trim().toLowerCase();
                                      if (!l) return true;
                                      return (
                                        item.name.toLowerCase().includes(l) ||
                                        item.category.toLowerCase().includes(l)
                                      );
                                    });
                                    if (firstMatch) setSelectedMatId(firstMatch.id);
                                  }}
                                  placeholder="Digite o nome ou categoria do material..."
                                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] pl-9 pr-3 py-2 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:bg-white focus:outline-none"
                                />
                              </div>
                            </div>

                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                                Material ({filteredCatalog.length} encontrado(s))
                              </label>
                              <select
                                value={
                                  filteredCatalog.some((m) => m.id === selectedMatId)
                                    ? selectedMatId
                                    : filteredCatalog[0]?.id || ''
                                }
                                onChange={(e) => setSelectedMatId(e.target.value)}
                                className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-2 text-xs"
                              >
                                {filteredCatalog.length === 0 ? (
                                  <option value="">Nenhum material encontrado</option>
                                ) : (
                                  filteredCatalog.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      [{m.category}] {m.name}
                                      {!isEmployee ? ` — ${formatCurrencyBRL(m.unitPrice)}/${m.unit}` : ` (${m.unit})`}
                                    </option>
                                  ))
                                )}
                              </select>
                            </div>

                            <div className="sm:col-span-1">
                              <label className="block text-[11px] font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                                Qtd.
                              </label>
                              <input
                                type="number"
                                min="0.1"
                                step="0.5"
                                value={selectedMatQty}
                                onChange={(e) => setSelectedMatQty(e.target.value)}
                                className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-2 text-xs font-mono-num"
                              />
                            </div>

                            <div className="sm:col-span-2">
                              <button
                                type="button"
                                disabled={filteredCatalog.length === 0}
                                onClick={() =>
                                  handleAddMaterialToNota(
                                    filteredCatalog.some((m) => m.id === selectedMatId)
                                      ? selectedMatId
                                      : filteredCatalog[0]?.id,
                                  )
                                }
                                className="w-full inline-flex items-center justify-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-50 cursor-pointer"
                              >
                                <Plus className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                                Incluir
                              </button>
                            </div>
                          </div>

                          {/* Sugestões rápidas quando o funcionário digita na lupinha */}
                          {matSearchQuery.trim().length > 0 && filteredCatalog.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {filteredCatalog.slice(0, 6).map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => handleAddMaterialToNota(item.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] hover:border-[#161918] dark:hover:border-[#10B981] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 cursor-pointer"
                                >
                                  <Plus className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                                  <span>{item.name}</span>
                                  <span className="font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                                    {!isEmployee ? `(${formatCurrencyBRL(item.unitPrice)}/${item.unit})` : `(${item.unit})`}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Nota Fiscal Gerada / Prévia */}
                      <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                        <div className="border-b border-[#EEF2F0] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-4 py-2.5 flex items-center justify-between text-xs">
                          <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {activeInspection.materialReceiptNumber
                              ? `Nota Fiscal de Materiais ${activeInspection.materialReceiptNumber}`
                              : 'Prévia da Nota Fiscal de Materiais'}
                          </span>
                          {!isEmployee && (
                            <span className="font-mono-num font-extrabold text-sm text-[#161918] dark:text-[#F8FAF9]">
                              Total: {formatCurrencyBRL(notaTotal)}
                            </span>
                          )}
                        </div>

                        {resolvedNotaItems.length === 0 ? (
                          <p className="p-4 text-xs text-[#5C6561] dark:text-[#9CA6A1] text-center">
                            Nenhum material adicionado ainda. Pesquise acima pela lupinha e informe a quantidade gasta (caso não tenha gasto material, basta enviar a vistoria sem itens).
                          </p>
                        ) : (
                          <div className="divide-y divide-[#EEF2F0] dark:divide-[#262B29]">
                            {resolvedNotaItems.map((item) => (
                              <div
                                key={item.materialId}
                                className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">{item.name}</p>
                                  <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                                    {!isEmployee
                                      ? `Valor salvo (Admin): ${formatCurrencyBRL(item.unitPrice)} / ${item.unit}`
                                      : `Unidade: ${item.unit}`}
                                  </p>
                                </div>

                                <div className="flex items-center gap-3">
                                  {canEditMaterialsHere ? (
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="number"
                                        min="0.1"
                                        step="0.5"
                                        value={item.quantity}
                                        onChange={(e) => {
                                          const nextQty = Math.max(
                                            0.1,
                                            Number(e.target.value) || 0.1,
                                          );
                                          setDraftMaterials((prev) =>
                                            prev.map((m) =>
                                              m.materialId === item.materialId
                                                ? { ...m, quantity: nextQty }
                                                : m,
                                            ),
                                          );
                                        }}
                                        className="w-16 rounded border border-[#D4DDD8] dark:border-[#353D3A] px-2 py-1 text-xs font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]"
                                      />
                                      <span className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                                        {item.unit}
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="font-mono-num font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                                      {item.quantity} {item.unit}
                                      {!isEmployee ? ` × ${formatCurrencyBRL(item.unitPrice)}` : ''}
                                    </span>
                                  )}

                                  {!isEmployee && (
                                    <span className="font-mono-num font-extrabold text-[#161918] dark:text-[#F8FAF9] min-w-[80px] text-right">
                                      {formatCurrencyBRL(item.subtotal)}
                                    </span>
                                  )}

                                  {canEditMaterialsHere && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDraftMaterials((prev) =>
                                          prev.filter((m) => m.materialId !== item.materialId),
                                        )
                                      }
                                      title="Remover material da nota"
                                      className="rounded p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/45 dark:bg-red-950/40 cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {resolvedNotaItems.length > 0 && (
                          <div className="border-t border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 px-4 py-3 text-[11px] space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span
                                className={`font-semibold ${
                                  activeInspection.employeeSignature
                                    ? 'text-emerald-800 dark:text-emerald-300'
                                    : 'text-amber-800 dark:text-amber-300'
                                }`}
                              >
                                Funcionário (sistema técnico):{' '}
                                {activeInspection.employeeSignature
                                  ? `Assinou em ${formatDateTimeBR(activeInspection.employeeSignature.signedAt)}`
                                  : 'Aguardando assinatura'}
                              </span>
                              <span
                                className={`font-semibold ${
                                  activeInspection.signature
                                    ? 'text-emerald-800 dark:text-emerald-300'
                                    : 'text-amber-800 dark:text-amber-300'
                                }`}
                              >
                                Cliente (sistema do cliente):{' '}
                                {activeInspection.signature
                                  ? `Assinou em ${formatDateTimeBR(activeInspection.signature.signedAt)}`
                                  : 'Aguardando assinatura'}
                              </span>
                            </div>

                            {linkedExpense && (
                              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs">
                                <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  Status Financeiro da Nota: {linkedExpense.status}
                                </p>
                                {linkedExpense.adminDecisionSummary ? (
                                  <p className="mt-0.5 text-[#262B29] dark:text-[#D5DDD9]">
                                    {linkedExpense.adminDecisionSummary}
                                  </p>
                                ) : (
                                  <p className="mt-0.5 text-[#4B5450] dark:text-[#BCC7C2]">
                                    Nota assinada e enviada aos sistemas. Aguardando o Administrador escolher a forma de desconto/parcelamento conforme seu plano.
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

              {/* Aviso/Atalho para Administrador ir para Planos após conclusão da Vistoria Inicial */}
              {isAdmin &&
                activeInspection &&
                !activeInspection.clientOutOfPlan &&
                activeInspection.category === 'Vistoria Inicial' &&
                onGoToProposals && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-4 py-3">
                    <div className="text-xs text-[#262B29] dark:text-[#D5DDD9]">
                      <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {activeInspection.proposal
                          ? 'Plano / Proposta já iniciado e enviado para este cliente.'
                          : isInspectionConcluded(activeInspection)
                            ? 'Vistoria Inicial concluída e assinada por todos!'
                            : 'Vistoria Inicial ainda em andamento.'}
                      </p>
                      <p>
                        {activeInspection.proposal
                          ? 'Você pode revisar ou ajustar os valores na aba Planos.'
                          : isInspectionConcluded(activeInspection)
                            ? 'Clique em "Ir para Planos / Iniciar Plano" para criar o plano personalizado deste cliente.'
                            : 'Após as assinaturas do técnico, cliente e Administrador, a vistoria vai para Concluídos e libera o botão Iniciar Plano na aba Planos.'}
                      </p>
                    </div>
                    {(isInspectionConcluded(activeInspection) || activeInspection.proposal) && (
                      <button
                        type="button"
                        onClick={() => onGoToProposals(activeInspection.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>
                          {activeInspection.proposal ? 'Ver Plano Enviado' : 'Iniciar Plano'}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}

              {/* Ações da Equipe Técnica / Administrador */}
              {!isReadOnlyInspection && canEditTechnical && (
                activeInspection?.employeeSignature ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2E7E4] dark:border-[#262B29]">
                    <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      Vistoria enviada e assinada pelo técnico responsável. Aguardando conferência e assinatura do cliente.
                    </p>
                    <button
                      type="button"
                      disabled={saving || uploadingPhotoKey !== null}
                      onClick={() => void handleSaveInspection('Aguardando Assinatura')}
                      className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] disabled:opacity-60 cursor-pointer"
                    >
                      {saving ? 'Salvando...' : 'Salvar Alterações nos Cômodos'}
                    </button>
                  </div>
                ) : activeInspection?.status === 'Aguardando Assinatura' ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2E7E4] dark:border-[#262B29]">
                    <p className="text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]">
                      Vistoria liberada para assinatura. Realize a assinatura técnica abaixo.
                    </p>
                    <button
                      type="button"
                      disabled={saving || uploadingPhotoKey !== null}
                      onClick={() => void handleSaveInspection('Aguardando Assinatura')}
                      className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] disabled:opacity-60 cursor-pointer"
                    >
                      {saving ? 'Salvando...' : 'Salvar Alterações'}
                    </button>
                  </div>
                ) : (
                <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-[#E2E7E4] dark:border-[#262B29]">
                  <button
                    type="button"
                    disabled={saving || uploadingPhotoKey !== null}
                    onClick={() => void handleSaveInspection('Em Preenchimento')}
                    className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-2.5 text-sm font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] disabled:opacity-60 cursor-pointer"
                  >
                    Salvar Rascunho
                  </button>
                  <button
                    type="button"
                    disabled={saving || uploadingPhotoKey !== null}
                    onClick={() => void handleSaveInspection('Aguardando Assinatura')}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#10B981] px-5 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                  >
                    <Send className="h-4 w-4" />
                    <span>
                      {isEmployee
                        ? 'Enviar Vistoria para Assinatura'
                        : 'Salvar e Liberar para Assinatura'}
                    </span>
                  </button>
                </div>
                )
              )}

              {isOutOfPlanInspection && (
                <div className="flex items-start gap-3 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 p-4 text-sm text-amber-950 dark:text-amber-100">
                  <Ban className="mt-0.5 h-4 w-4 shrink-0 text-amber-800 dark:text-amber-300" />
                  <div>
                    <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                      Cliente fora do Plano atualmente
                    </p>
                    <p className="mt-0.5 text-xs text-amber-900 dark:text-amber-200">
                      Este cliente já encerrou o cadastro no plano. A vistoria permanece visível somente para consulta do histórico técnico do atendimento realizado pelo colaborador.
                    </p>
                  </div>
                </div>
              )}

              {isLockedForEmployee && !isOutOfPlanInspection && (
                <div className="flex items-start gap-3 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 p-4 text-sm text-amber-950 dark:text-amber-100">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#161918] dark:text-[#F8FAF9]" />
                  <div>
                    <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                      Vistoria assinada e bloqueada para alterações
                    </p>
                    <p className="mt-0.5 text-xs text-amber-900 dark:text-amber-200">
                      Após registrar sua assinatura técnica, não é mais possível editar cômodos, fotos ou observações. Caso precise alterar alguma informação, ligue para o suporte.
                    </p>
                  </div>
                </div>
              )}

              {(error || feedback) && (
                <div className="space-y-2">
                  {error && (
                    <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300">
                      {error}
                    </div>
                  )}
                  {feedback && (
                    <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200">
                      {feedback}
                    </div>
                  )}
                </div>
              )}

              {/* Passo 1 da Assinatura: Funcionário responsável escolhido assina após clicar em Enviar */}
              {activeInspection &&
                !isOutOfPlanInspection &&
                activeInspection.status === 'Aguardando Assinatura' &&
                !activeInspection.employeeSignature &&
                isEmployee &&
                !canCurrentUserSignAsEmployee && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-4 text-sm text-amber-950 dark:text-amber-100">
                    <p className="font-bold">
                      Assinatura técnica liberada apenas para o funcionário responsável
                    </p>
                    <p className="mt-1 text-xs text-amber-900 dark:text-amber-200">
                      O responsável definido para assinar esta vistoria é{' '}
                      <strong>{responsibleSignerName}</strong>. Somente ele pode registrar a assinatura técnica para liberar para o cliente.
                    </p>
                  </div>
                )}

              {activeInspection &&
                !isOutOfPlanInspection &&
                activeInspection.status === 'Aguardando Assinatura' &&
                !activeInspection.employeeSignature &&
                canEditTechnical &&
                canCurrentUserSignAsEmployee && (
                  <div className="rounded-xl border border-[#161918] dark:border-[#10B981]/70 bg-amber-50/40 dark:bg-amber-950/25 p-5 space-y-4">
                    <div className="flex items-center gap-2 text-[#161918] dark:text-[#F8FAF9]">
                      <FileSignature className="h-5 w-5 text-[#047857] dark:text-[#10B981]" />
                      <h4 className="font-display text-base font-bold">
                        Assinatura do Funcionário / Responsável Técnico
                      </h4>
                    </div>

                    <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 text-xs sm:text-sm text-[#262B29] dark:text-[#D5DDD9] leading-relaxed">
                      {EMPLOYEE_INSPECTION_TERM_TEXT}
                    </div>

                    <label className="flex items-start gap-2.5 text-sm font-medium text-[#222725] dark:text-[#EEF2F0] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptedTerm}
                        onChange={(e) => setAcceptedTerm(e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[#161918] dark:accent-[#10B981]"
                      />
                      <span>
                        {activeInspection.category === 'Vistoria de Serviço' &&
                        (activeInspection.materialsTotal ?? 0) > 0
                          ? isEmployee
                            ? 'Confirmo as informações técnicas registradas, os materiais listados na vistoria e assino como responsável pela vistoria em campo.'
                            : `Confirmo as informações técnicas registradas, a Nota Fiscal de Materiais (${formatCurrencyBRL(activeInspection.materialsTotal ?? 0)}), e assino como responsável pela vistoria em campo.`
                          : 'Confirmo as informações técnicas registradas e assino como responsável pela vistoria em campo.'}
                      </span>
                    </label>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSignMode('draw')}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                          signMode === 'draw'
                            ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                            : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                        }`}
                      >
                        Desenhar Assinatura
                      </button>
                      <button
                        type="button"
                        onClick={() => setSignMode('type')}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                          signMode === 'type'
                            ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                            : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                        }`}
                      >
                        Digitar Assinatura
                      </button>
                    </div>

                    {signMode === 'draw' ? (
                      <div className="space-y-2">
                        <div className="relative rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                          <canvas
                            ref={canvasRef}
                            width={600}
                            height={180}
                            onMouseDown={startDrawing}
                            onMouseMove={drawMove}
                            onMouseUp={stopDrawing}
                            onMouseLeave={stopDrawing}
                            onTouchStart={startDrawing}
                            onTouchMove={drawMove}
                            onTouchEnd={stopDrawing}
                            className="w-full h-40 touch-none cursor-crosshair"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={clearCanvas}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] hover:text-slate-900 cursor-pointer"
                        >
                          <Eraser className="h-3.5 w-3.5" />
                          Limpar traço
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={typedSignature}
                          onChange={(e) => setTypedSignature(e.target.value)}
                          placeholder="Digite seu nome completo"
                          className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2.5 text-sm"
                        />
                        <div className="rounded-lg border border-dashed border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-3 font-display text-xl italic text-[#161918] dark:text-[#F8FAF9]">
                          {typedSignature || 'Prévia da assinatura'}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={signing}
                      onClick={() => void handleSignInspection('employee')}
                      className="w-full rounded-lg bg-[#10B981] px-5 py-3 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                    >
                      {signing
                        ? 'Registrando Assinatura...'
                        : 'Assinar como Funcionário e Liberar para o Cliente'}
                    </button>
                  </div>
                )}

              {/* Aviso ao Cliente se vistoria ainda estiver em preenchimento */}
              {activeInspection &&
                activeInspection.status === 'Em Preenchimento' &&
                userRole === 'client' && (
                  <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4 text-sm text-[#222725] dark:text-[#EEF2F0]">
                    <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                      Vistoria em preenchimento pela equipe técnica
                    </p>
                    <p className="mt-1 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                      Assim que o técnico concluir o registro dos cômodos, enviar a vistoria e assinar, o termo de aceite e o botão para sua assinatura serão liberados automaticamente aqui.
                    </p>
                  </div>
                )}

              {/* Aviso ao Cliente se equipe designada ainda não assinou */}
              {activeInspection &&
                activeInspection.status === 'Aguardando Assinatura' &&
                userRole === 'client' &&
                Boolean(activeInspection.assignedEmployeeIds?.length) &&
                !activeInspection.employeeSignature && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-4 text-sm text-amber-950 dark:text-amber-100">
                    <p className="font-bold">Aguardando finalização pelo técnico responsável</p>
                    <p className="mt-1 text-xs text-amber-900 dark:text-amber-200">
                      Assim que o funcionário concluir o envio e assinar a vistoria, o termo de aceite e a sua assinatura serão liberados automaticamente aqui.
                    </p>
                  </div>
                )}

              {/* Passo 2 da Assinatura: Assinatura Digital do Cliente */}
              {activeInspection &&
                activeInspection.status === 'Aguardando Assinatura' &&
                !activeInspection.signature &&
                userRole === 'client' &&
                (!activeInspection.assignedEmployeeIds?.length ||
                  Boolean(activeInspection.employeeSignature)) && (
                  <div className="rounded-xl border border-[#161918] dark:border-[#10B981]/70 bg-emerald-50/30 dark:bg-emerald-950/40 p-5 space-y-4">
                    <div className="flex items-center gap-2 text-[#161918] dark:text-[#F8FAF9]">
                      <FileSignature className="h-5 w-5 text-[#047857] dark:text-[#10B981]" />
                      <h4 className="font-display text-base font-bold">
                        Assinatura Digital e Termo de Aceite do Cliente
                      </h4>
                    </div>

                    <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 text-xs sm:text-sm text-[#262B29] dark:text-[#D5DDD9] leading-relaxed">
                      {INSPECTION_TERM_TEXT}
                    </div>

                    <label className="flex items-start gap-2.5 text-sm font-medium text-[#222725] dark:text-[#EEF2F0] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptedTerm}
                        onChange={(e) => setAcceptedTerm(e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[#161918] dark:accent-[#10B981]"
                      />
                      <span>
                        {activeInspection.category === 'Vistoria de Serviço' &&
                        (activeInspection.materialsTotal ?? 0) > 0
                          ? `Li integralmente o Termo de Conferência e Aceite de Vistoria, conferi os materiais listados e assino a Nota Fiscal de Materiais (${formatCurrencyBRL(activeInspection.materialsTotal ?? 0)}).`
                          : 'Li integralmente o Termo de Conferência e Aceite de Vistoria e confirmo todos os registros acima.'}
                      </span>
                    </label>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSignMode('draw')}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                          signMode === 'draw'
                            ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                            : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                        }`}
                      >
                        Desenhar Assinatura
                      </button>
                      <button
                        type="button"
                        onClick={() => setSignMode('type')}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                          signMode === 'type'
                            ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                            : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                        }`}
                      >
                        Digitar Assinatura
                      </button>
                    </div>

                    {signMode === 'draw' ? (
                      <div className="space-y-2">
                        <div className="relative rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                          <canvas
                            ref={canvasRef}
                            width={600}
                            height={180}
                            onMouseDown={startDrawing}
                            onMouseMove={drawMove}
                            onMouseUp={stopDrawing}
                            onMouseLeave={stopDrawing}
                            onTouchStart={startDrawing}
                            onTouchMove={drawMove}
                            onTouchEnd={stopDrawing}
                            className="w-full h-40 touch-none cursor-crosshair"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={clearCanvas}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] hover:text-slate-900 cursor-pointer"
                        >
                          <Eraser className="h-3.5 w-3.5" />
                          Limpar traço
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={typedSignature}
                          onChange={(e) => setTypedSignature(e.target.value)}
                          placeholder="Digite seu nome completo"
                          className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2.5 text-sm"
                        />
                        <div className="rounded-lg border border-dashed border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-3 font-display text-xl italic text-[#161918] dark:text-[#F8FAF9]">
                          {typedSignature || 'Prévia da assinatura'}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={signing}
                      onClick={() => void handleSignInspection('client')}
                      className="w-full rounded-lg bg-[#10B981] px-5 py-3 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                    >
                      {signing
                        ? 'Registrando Assinatura...'
                        : 'Assinar Digitalmente e Confirmar Vistoria'}
                    </button>
                  </div>
                )}

              {/* Aviso ao Administrador na Vistoria de Serviço ainda em preenchimento pelo funcionário */}
              {isAdminViewingServiceInspection &&
                !isOutOfPlanInspection &&
                activeInspection &&
                activeInspection.status === 'Em Preenchimento' && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-4 text-sm text-amber-950 dark:text-amber-100">
                    <p className="font-bold">
                      Aguardando o funcionário selecionado realizar a Vistoria de Serviço
                    </p>
                    <p className="mt-1 text-xs text-amber-900 dark:text-amber-200">
                      O técnico selecionado ({responsibleSignerName}) deve preencher os registros e fotos (Antes e Depois), enviar e assinar no sistema dele. Em seguida o cliente assina no sistema do cliente, e então sua assinatura de Administrador será liberada aqui para conferência final.
                    </p>
                  </div>
                )}

              {/* Aviso ao Administrador aguardando funcionário e/ou cliente antes da assinatura final */}
              {isAdmin &&
                !isOutOfPlanInspection &&
                activeInspection &&
                !activeInspection.adminSignature &&
                activeInspection.status === 'Aguardando Assinatura' &&
                (!activeInspection.signature ||
                  (Boolean(activeInspection.assignedEmployeeIds?.length) &&
                    !activeInspection.employeeSignature)) && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-4 text-sm text-amber-950 dark:text-amber-100">
                    <p className="font-bold">
                      Aguardando assinaturas prévias para assinatura do Administrador
                    </p>
                    <p className="mt-1 text-xs text-amber-900 dark:text-amber-200">
                      {Boolean(activeInspection.assignedEmployeeIds?.length) &&
                      !activeInspection.employeeSignature
                        ? 'Falta o funcionário responsável finalizar e assinar a vistoria no sistema dele, e depois o cliente assinar no sistema do cliente.'
                        : 'O funcionário já assinou no sistema dele. Assim que o cliente conferir e assinar no portal dele, o Termo de Responsabilidade do Administrador será liberado aqui para você conferir e assinar.'}
                    </p>
                  </div>
                )}

              {/* Passo 3 da Assinatura: Termo de Responsabilidade e Assinatura do Administrador */}
              {isAdmin &&
                activeInspection &&
                !isOutOfPlanInspection &&
                !activeInspection.adminSignature &&
                (activeInspection.status === 'Aguardando Assinatura' ||
                  activeInspection.status === 'Assinada') &&
                (!activeInspection.assignedEmployeeIds?.length ||
                  Boolean(activeInspection.employeeSignature)) &&
                Boolean(activeInspection.signature) && (
                  <div className="rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-emerald-50/40 dark:bg-emerald-950/40 p-5 space-y-4">
                    <div className="flex items-center gap-2 text-[#161918] dark:text-[#F8FAF9]">
                      <ShieldCheck className="h-5 w-5 text-[#047857] dark:text-[#10B981]" />
                      <h4 className="font-display text-base font-bold">
                        Assinatura e Termo de Responsabilidade do Administrador
                      </h4>
                    </div>

                    <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 text-xs sm:text-sm text-[#262B29] dark:text-[#D5DDD9] leading-relaxed">
                      {ADMIN_INSPECTION_TERM_TEXT}
                    </div>

                    <label className="flex items-start gap-2.5 text-sm font-medium text-[#222725] dark:text-[#EEF2F0] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptedTerm}
                        onChange={(e) => setAcceptedTerm(e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[#161918] dark:accent-[#10B981]"
                      />
                      <span>
                        Li o Termo de Responsabilidade Administrativa, confio na vistoria realizada pelo funcionário e no aceite assinado pelo cliente, e assino para concluir esta vistoria.
                      </span>
                    </label>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSignMode('draw')}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                          signMode === 'draw'
                            ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                            : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                        }`}
                      >
                        Desenhar Assinatura
                      </button>
                      <button
                        type="button"
                        onClick={() => setSignMode('type')}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                          signMode === 'type'
                            ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                            : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                        }`}
                      >
                        Digitar Assinatura
                      </button>
                    </div>

                    {signMode === 'draw' ? (
                      <div className="space-y-2">
                        <div className="relative rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                          <canvas
                            ref={canvasRef}
                            width={600}
                            height={180}
                            onMouseDown={startDrawing}
                            onMouseMove={drawMove}
                            onMouseUp={stopDrawing}
                            onMouseLeave={stopDrawing}
                            onTouchStart={startDrawing}
                            onTouchMove={drawMove}
                            onTouchEnd={stopDrawing}
                            className="w-full h-40 touch-none cursor-crosshair"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={clearCanvas}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] hover:text-slate-900 cursor-pointer"
                        >
                          <Eraser className="h-3.5 w-3.5" />
                          Limpar traço
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={typedSignature}
                          onChange={(e) => setTypedSignature(e.target.value)}
                          placeholder="Digite seu nome completo"
                          className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2.5 text-sm"
                        />
                        <div className="rounded-lg border border-dashed border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-3 font-display text-xl italic text-[#161918] dark:text-[#F8FAF9]">
                          {typedSignature || 'Prévia da assinatura'}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={signing}
                      onClick={() => void handleSignInspection('admin')}
                      className="w-full rounded-lg bg-[#10B981] px-5 py-3 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                    >
                      {signing
                        ? 'Registrando Assinatura...'
                        : 'Assinar como Administrador e Concluir Vistoria'}
                    </button>
                  </div>
                )}

              {/* Assinaturas Registradas (Funcionário + Cliente + Administrador) */}
              {(activeInspection?.employeeSignature ||
                  activeInspection?.signature ||
                  activeInspection?.adminSignature) && (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 p-4 space-y-4">
                    <div className="flex items-center justify-between gap-2 text-emerald-900 dark:text-emerald-200">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
                        <span className="text-sm font-bold">
                          Assinaturas Registradas na Vistoria
                        </span>
                      </div>
                      {activeInspection && isInspectionConcluded(activeInspection) && (
                        <span className="rounded bg-[#161918] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-bold text-[#10B981]">
                          Vistoria Concluída
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {activeInspection.employeeSignature && (
                        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                              Funcionário / Técnico
                            </span>
                            <span className="text-[11px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                              {formatDateTimeBR(activeInspection.employeeSignature.signedAt)}
                            </span>
                          </div>
                          {activeInspection.employeeSignature.mode === 'draw' ? (
                            <img
                              src={activeInspection.employeeSignature.data}
                              alt="Assinatura digital do técnico"
                              className="h-16 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-1.5 object-contain"
                            />
                          ) : (
                            <p className="font-display text-lg italic text-[#161918] dark:text-[#F8FAF9]">
                              {activeInspection.employeeSignature.data}
                            </p>
                          )}
                          <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                            Responsável:{' '}
                            <strong>{activeInspection.employeeSignature.signerName}</strong>
                          </p>
                        </div>
                      )}

                      {activeInspection.signature && (
                        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                              Cliente
                            </span>
                            <span className="text-[11px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                              {formatDateTimeBR(activeInspection.signature.signedAt)}
                            </span>
                          </div>
                          {activeInspection.signature.mode === 'draw' ? (
                            <img
                              src={activeInspection.signature.data}
                              alt="Assinatura digital do cliente"
                              className="h-16 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-1.5 object-contain"
                            />
                          ) : (
                            <p className="font-display text-lg italic text-[#161918] dark:text-[#F8FAF9]">
                              {activeInspection.signature.data}
                            </p>
                          )}
                          <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                            Cliente:{' '}
                            <strong>{activeInspection.signature.signerName}</strong>
                          </p>
                        </div>
                      )}

                      {activeInspection.adminSignature && (
                        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                              Administrador
                            </span>
                            <span className="text-[11px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                              {formatDateTimeBR(activeInspection.adminSignature.signedAt)}
                            </span>
                          </div>
                          {activeInspection.adminSignature.mode === 'draw' ? (
                            <img
                              src={activeInspection.adminSignature.data}
                              alt="Assinatura digital do administrador"
                              className="h-16 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-1.5 object-contain"
                            />
                          ) : (
                            <p className="font-display text-lg italic text-[#161918] dark:text-[#F8FAF9]">
                              {activeInspection.adminSignature.data}
                            </p>
                          )}
                          <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                            Administrador:{' '}
                            <strong>{activeInspection.adminSignature.signerName}</strong>
                          </p>
                          <p className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
                            Termo de responsabilidade assinado
                          </p>
                        </div>
                      )}
                    </div>

                    {userRole === 'client' &&
                      activeInspection.signature &&
                      activeInspection.category === 'Vistoria Inicial' &&
                      (currentUser.status === 'Interessado' ||
                        currentUser.status === 'Em Vistoria') &&
                      onGoToPlans && (
                        <button
                          type="button"
                          onClick={onGoToPlans}
                          className="inline-flex items-center gap-2 rounded-lg bg-[#10B981] px-4 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer"
                        >
                          Escolher Meu Plano e Ativar Assinatura
                        </button>
                      )}
                  </div>
                )}
            </div>
          </div>
        )}

        {activeInspection && visibleInspections.length > 1 && (
          <div className="space-y-2 pt-2">
            <p className="text-xs font-bold text-[#5C6561] dark:text-[#9CA6A1] uppercase tracking-wider">
              Outras vistorias desta lista
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleInspections
                .filter((insp) => insp.id !== activeInspection.id)
                .map((insp) => {
                  const concluded = isInspectionConcluded(insp);
                  return (
                    <button
                      key={insp.id}
                      type="button"
                      onClick={() => loadInspectionIntoEditor(insp)}
                      className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-1.5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-num text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {insp.protocol}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                concluded
                                  ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                  : insp.status === 'Aguardando Assinatura' || insp.signature
                                    ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                                    : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                              }`}
                            >
                              {concluded ? 'Concluída' : insp.status}
                            </span>
                            <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A]" />
                          </div>
                        </div>
                        <p className="mt-1 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {insp.category}
                        </p>
                        <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] truncate">
                          {insp.clientName}
                          {insp.clientOutOfPlan ? ' · Fora do Plano' : ''}
                        </p>
                        {insp.clientOutOfPlan && (
                          <span className="mt-1 inline-block rounded border border-amber-300 dark:border-amber-700/60 bg-amber-100 dark:bg-amber-950/55 px-1.5 py-0.5 text-[9px] font-bold text-amber-900 dark:text-amber-200">
                            Cliente fora do Plano atualmente
                          </span>
                        )}
                        {(insp.scheduleAlterations ?? []).some(
                          (a) =>
                            !a.clientSignature ||
                            (a.requiresEmployeeSignature && !a.employeeSignature),
                        ) && (
                          <span className="mt-1 inline-block rounded bg-amber-100 dark:bg-amber-950/55 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200">
                            Alteração Pendente
                          </span>
                        )}
                        {insp.cancellationPending && (
                          <span className="mt-1 inline-block rounded bg-rose-100 dark:bg-rose-950/55 px-1.5 py-0.5 text-[10px] font-bold text-rose-800 dark:text-rose-300">
                            Cancelamento Pendente
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#747E7A] dark:text-[#747E7A] font-mono-num">
                        {formatDateBR(insp.date)}
                        {insp.scheduledTime ? ` · ${insp.scheduledTime}` : ''} · {insp.rooms.length} amb.
                      </p>
                    </button>
                  );
                })}
            </div>
          </div>
        )}
      </div>
      )}

      {/* Lightbox para zoom de foto */}
      <InspectionPhotoLightbox
        src={lightboxPhoto}
        onClose={() => setLightboxPhoto(null)}
      />

      {/* Lightbox para mídias (fotos/vídeos) enviadas pelo cliente */}
      <RequestMediaLightbox
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
      />

      {/* Câmera ao Vivo ou Galeria */}
      <LiveCameraModal
        open={Boolean(cameraTarget)}
        title={cameraTarget?.label || 'Enviar Foto — Câmera ou Galeria'}
        onClose={() => setCameraTarget(null)}
        onConfirm={async (files) => {
          if (!cameraTarget) return;
          await handleRoomPhotoUpload(
            cameraTarget.roomId,
            files,
            cameraTarget.photoGroup,
          );
        }}
      />

      {/* Modal Funcionário Cancelar Atendimento na Chegada (Justificativa obrigatória + Foto ao vivo pela câmera sem álbum + Assinatura) */}
      {cancellingLinkedApt && (() => {
        const noShowWin = getClientNoShowWindowInfo(
          cancellingLinkedApt.date,
          cancellingLinkedApt.time,
          nowMs,
        );
        const arrWin = getEmployeeArrivalWindowInfo(
          cancellingLinkedApt.date,
          cancellingLinkedApt.time,
          nowMs,
        );
        const isDeclined = cancelReasonType === 'client_declined';
        const alreadyAtDoor =
          cancellingLinkedApt.status === 'Em Andamento' ||
          Boolean(cancellingLinkedApt.arrivalCheckinEmployeeSignature) ||
          Boolean(cancellingLinkedApt.arrivalEmployeeSignature) ||
          Boolean(cancellingLinkedApt.arrivalClientSignature);
        const empLocked = isDeclined
          ? !alreadyAtDoor && arrWin.phase === 'before_window'
          : cancellingLinkedApt.status === 'Agendado' &&
            !cancellingLinkedApt.arrivalClientSignature &&
            !noShowWin.available;
        const justificationMissing = cancelNotes.trim().length < 5;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 overflow-y-auto">
            <div className="w-full max-w-lg rounded-2xl bg-[#FFFFFF] dark:bg-[#1D2220] shadow-2xl border border-rose-200 dark:border-rose-900/60 overflow-hidden my-auto">
              <div className="bg-rose-700 px-5 py-4 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <XCircle className="h-5 w-5 text-rose-100" />
                  <h3 className="font-display text-base font-bold">
                    Cancelar Atendimento — Justificativa e Foto na Hora
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCancellingLinkedApt(null);
                    setCancelDoorPhoto(null);
                    setCancelNotes('');
                  }}
                  className="text-white/80 hover:text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
                <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-900 dark:text-rose-200 space-y-1">
                  <p>
                    <strong>Atendimento:</strong> {cancellingLinkedApt.title} —{' '}
                    {cancellingLinkedApt.clientName}
                  </p>
                  <p>
                    <strong>Horário agendado:</strong> {formatDateBR(cancellingLinkedApt.date)} às{' '}
                    {cancellingLinkedApt.time}
                  </p>
                  <p>
                    Escolha o motivo, escreva a <strong>justificativa obrigatória</strong>, tire uma{' '}
                    <strong>foto na hora pela câmera (sem álbum)</strong> e assine. O crédito do cliente é preservado.
                  </p>
                </div>

                <div className="space-y-1.5 text-xs">
                  <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">1. Motivo do cancelamento *</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCancelReasonType('client_absent')}
                      className={`rounded-lg border px-3 py-2 text-left font-semibold cursor-pointer ${
                        !isDeclined
                          ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/35 text-rose-900 dark:text-rose-200'
                          : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                      }`}
                    >
                      Falta de presença do cliente (+{EMPLOYEE_CLIENT_NOSHOW_MINUTES} min)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCancelReasonType('client_declined')}
                      className={`rounded-lg border px-3 py-2 text-left font-semibold cursor-pointer ${
                        isDeclined
                          ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/35 text-rose-900 dark:text-rose-200'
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
                      {isDeclined
                        ? `A opção "Cliente não quis" libera na janela de chegada (${arrWin.windowStartFormatted || ''}).`
                        : `Para "Falta de presença do cliente", aguarde completar ${EMPLOYEE_CLIENT_NOSHOW_MINUTES} min após o horário agendado (libera às ${noShowWin.unlockTimeFormatted || ''} · faltam ${noShowWin.minutesRemaining} min). Se o cliente recusou no local, selecione "Cliente não quis".`}
                    </span>
                  </div>
                )}

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                    2. Foto ao vivo no local pela câmera — Sem Álbum (obrigatório)
                  </label>
                  {cancelDoorPhoto ? (
                    <div className="flex items-center gap-3 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 p-3">
                      <RequestMediaThumb
                        media={cancelDoorPhoto}
                        sizeClass="h-16 w-16"
                        onClick={() => setLightboxMedia(cancelDoorPhoto)}
                      />
                      <div className="flex-1 text-xs text-emerald-950 dark:text-emerald-100">
                        <p className="font-bold">Foto ao vivo pela câmera registrada ✓</p>
                        <button
                          type="button"
                          disabled={empLocked}
                          onClick={() => setShowCancelDoorCamera(true)}
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] underline cursor-pointer disabled:opacity-50"
                        >
                          <Camera className="h-3 w-3" />
                          Tirar outra foto
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={empLocked}
                      onClick={() => setShowCancelDoorCamera(true)}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-rose-300 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/40 px-4 py-3 text-xs font-bold text-rose-900 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/40 disabled:opacity-50 cursor-pointer"
                    >
                      <Camera className="h-4 w-4 text-rose-700 dark:text-rose-400" />
                      Abrir Câmera e Fotografar Agora
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] mb-1">
                    3. Justificativa obrigatória do motivo * (mínimo 5 caracteres)
                  </label>
                  <textarea
                    rows={2}
                    value={cancelNotes}
                    onChange={(e) => setCancelNotes(e.target.value)}
                    placeholder={
                      isDeclined
                        ? 'Ex.: Cliente atendeu no local e informou que não quer mais realizar a vistoria/serviço hoje...'
                        : 'Ex.: Interfone chamado 3 vezes, porteiro confirmou ausência do morador após 15 min...'
                    }
                    className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-xs"
                  />
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                    4. Assinatura digital do funcionário
                  </p>
                  {!empLocked && cancelDoorPhoto && !justificationMissing ? (
                    <DigitalSignaturePad
                      defaultSignerName={currentUser.name}
                      declarationText={
                        isDeclined
                          ? `Declaro que compareci ao endereço agendado (${cancellingLinkedApt.clientName}), o cliente recusou/não quis o atendimento, justifiquei o motivo e tirei a foto ao vivo pela câmera.`
                          : `Declaro que compareci ao endereço agendado (${cancellingLinkedApt.clientName}), aguardei ${EMPLOYEE_CLIENT_NOSHOW_MINUTES} minutos após o horário marcado (${cancellingLinkedApt.time}), registrei a justificativa e a foto ao vivo pela câmera.`
                      }
                      submitLabel="Assinar e Confirmar Cancelamento"
                      submitting={cancelSubmitting}
                      onCancel={() => {
                        setCancellingLinkedApt(null);
                        setCancelDoorPhoto(null);
                        setCancelNotes('');
                      }}
                      onConfirm={(sig) => void handleInspectionEmployeeCancelArrival(sig)}
                    />
                  ) : (
                    <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                      {empLocked
                        ? 'Aguarde o prazo desta opção liberar para prosseguir.'
                        : !cancelDoorPhoto
                          ? 'Tire primeiro a foto ao vivo pela câmera (sem álbum) no passo 2.'
                          : 'Preencha a justificativa obrigatória no passo 3 (mínimo 5 caracteres) para liberar a assinatura.'}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Câmera ao Vivo exclusiva (sem álbum) para Cheguei no Local */}
      <LiveCameraModal
        open={showCheckinCamera}
        allowVideo={false}
        allowGallery={false}
        maxCount={1}
        title="Foto de Chegada no Local (Cheguei no Local)"
        subtitle="Tire uma foto na hora pela câmera mostrando que você chegou ao imóvel (álbum desativado)."
        onClose={() => setShowCheckinCamera(false)}
        onConfirm={handleCaptureCheckinPhoto}
      />

      {/* Câmera ao Vivo exclusiva (sem álbum) para foto no cancelamento */}
      <LiveCameraModal
        open={showCancelDoorCamera}
        allowVideo={false}
        allowGallery={false}
        maxCount={1}
        title="Foto ao Vivo no Local (Sem Álbum)"
        subtitle="Tire uma foto na hora exclusivamente pela câmera para justificar o cancelamento (não é possível pegar do álbum)."
        onClose={() => setShowCancelDoorCamera(false)}
        onConfirm={handleCaptureCancelDoorPhoto}
      />

      {/* Modal Administrador: Iniciar Cancelamento com Assinatura (vai para Cliente + Funcionário se já chegou/recebido) */}
      {cancellingInspection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-[#FFFFFF] dark:bg-[#1D2220] shadow-2xl border border-rose-200 dark:border-rose-900/60 overflow-hidden my-auto">
            <div className="bg-rose-700 px-5 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Ban className="h-5 w-5 text-rose-100" />
                <h3 className="font-display text-base font-bold">
                  Assinar e Enviar Cancelamento ({cancellingInspection.protocol})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCancellingInspection(null);
                  setCancelInspectionReason('');
                  setCancelInspectionError(null);
                }}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-950 dark:text-rose-200 space-y-1">
                <p>
                  <strong>{cancellingInspection.category}</strong> — {cancellingInspection.clientName}
                </p>
                <p className="font-mono-num">
                  Agendada para {formatDateBR(cancellingInspection.date)}
                  {cancellingInspection.scheduledTime
                    ? ` às ${cancellingInspection.scheduledTime}`
                    : ''}
                </p>
                <p className="text-rose-800 dark:text-rose-300">
                  Você assina primeiro como Administrador. Depois o cliente assinará confirmando o
                  cancelamento (e o funcionário também, caso já tenha registrado chegada/recebimento
                  no local). O cadastro do cliente continua ativo e créditos são preservados.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] mb-1">
                  1. Motivo do cancelamento da vistoria * (mínimo 5 caracteres)
                </label>
                <textarea
                  rows={2}
                  value={cancelInspectionReason}
                  onChange={(e) => setCancelInspectionReason(e.target.value)}
                  placeholder="Ex.: Cliente entrou em contato pelo Suporte solicitando o cancelamento..."
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-xs focus:border-rose-600 focus:outline-none"
                />
              </div>

              {cancelInspectionError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {cancelInspectionError}
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                  2. Assinatura digital do Administrador
                </p>
                {cancelInspectionReason.trim().length >= 5 ? (
                  <DigitalSignaturePad
                    defaultSignerName={currentUser.name}
                    declarationText={`Assino como Administrador o cancelamento da ${cancellingInspection.category} (${cancellingInspection.protocol}) e envio para assinatura de confirmação.`}
                    submitLabel="Assinar e Enviar Cancelamento"
                    submitVariant="danger"
                    submitting={cancelInspectionSubmitting}
                    onCancel={() => {
                      setCancellingInspection(null);
                      setCancelInspectionReason('');
                      setCancelInspectionError(null);
                    }}
                    onConfirm={(sig) => void handleConfirmCancelInspection(sig)}
                  />
                ) : (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                    Informe o motivo acima (mínimo 5 caracteres) para liberar a assinatura digital.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <CancellationDossierModal
        targetUser={cancelDossierUser}
        adminName={currentUser.name}
        onClose={() => setCancelDossierUser(null)}
        onRefresh={onRefresh}
        onDeleted={async (deletedUser) => {
          setSelectedInspectionId(null);
          setSelectedCancelledId(null);
          await onRefresh();
          setFeedback(
            `O cancelamento de ${deletedUser.name} foi concluído e arquivado na aba Cancelados.`,
          );
          setCancelDossierUser(null);
        }}
      />
    </div>
  );
};
