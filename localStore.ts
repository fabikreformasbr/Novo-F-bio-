import type {
  AdminAreaActionKey,
  AdminAreaKey,
  AdminLevel,
  AdminReport,
  AdminReportCategory,
  AdminReportKpi,
  AdminServicePermissionKey,
  Appointment,
  AppointmentStatus,
  AppointmentType,
  CancellationAuditLog,
  ClientCancellationPhase,
  ClientContract,
  ClientFullBackup,
  ClosureStatus,
  CommunicationChannel,
  CommunicationEvidence,
  ContractStatus,
  DashboardBootstrap,
  EmployeeMaterialNote,
  EmployeeMaterialNotePurpose,
  FidelityMonths,
  GlobalPlanPricingConfig,
  GlobalPlanRoomItem,
  Inspection,
  InspectionCategory,
  InspectionCounts,
  InspectionRoom,
  InspectionScheduleAlteration,
  InspectionSignature,
  InspectionStatus,
  Invoice,
  InvoiceStatus,
  MaterialBillingMode,
  MaterialCatalogItem,
  MaterialExpense,
  MaterialFinancialDecision,
  MaterialUsedItem,
  NotificationItem,
  PlanChangeRequest,
  PlanModality,
  PlanProposalMap,
  PlanTier,
  PromoDiscountConfig,
  RoomUnitPrices,
  ServiceCatalogItem,
  ServiceCategory,
  ServiceRequest,
  ServiceRequestMedia,
  ServiceRequestUrgency,
  ServiceReview,
  ServiceReviewPhoto,
  ServiceReviewReply,
  ServiceReviewType,
  StaffFullBackup,
  ToolCatalogItem,
  ToolFinancialDecision,
  ToolItemKind,
  ToolNote,
  ToolNoteItem,
  UnregisteredLead,
  UnregisteredLeadStatus,
  UserPublic,
  UserRole,
  VaultTransaction,
} from './types';
import {
  DEFAULT_PLAN_PRICING_CONFIG,
  DEFAULT_PROMO_DISCOUNT,
  DEFAULT_SERVICE_DURATION_MINUTES,
  EMPLOYEE_ARRIVAL_AFTER_MINUTES,
  EMPLOYEE_ARRIVAL_BEFORE_MINUTES,
  EMPLOYEE_CLIENT_NOSHOW_MINUTES,
  EMPLOYEE_NOSHOW_MINUTES,
  PLAN_META,
  ROOM_PRICING_FIELDS,
  SUPPORT_WHATSAPP_NUMBER,
  buildRoomsFromCounts,
  buildUnitPricesFromRoomItems,
  calculateMonthDiscountedPrice,
  clonePlanPricingConfig,
  clonePromoDiscount,
  computeTotalRoomsCount,
  formatDurationMinutes,
  formatPromoSummaryText,
  getClientInitialInspectionBlock,
  getClientNoShowWindowInfo,
  getEmployeeArrivalWindowInfo,
  getEmployeeNoShowWindowInfo,
  getInspectionSelectableRooms,
  isInspectionConcluded,
  isUserCreditsActive,
  normalizeDurationMinutes,
} from './constants';
import {
  clearAllMediaStorage,
  getAllMediaUploadTimestamps,
  getMediaUploadTimestamp,
  saveMediaBlob,
} from './mediaStore';
import {
  formatCnpj,
  formatCpf,
  isValidCnpj,
  isValidCpf,
  sanitizeAddressDisplay,
} from './utils/documentValidator';
import {
  ADMIN_AREA_ACTION_OPTIONS,
  ADMIN_AREA_OPTIONS,
  ADMIN_SERVICE_OPTIONS,
  deriveLegacyServicesFromAreaActions,
  getAreaActionLabel,
  getAreaLabel,
  hasAdminAreaAccess,
  hasAdminAreaActionAccess,
  isAreaManagerUser,
  isDirectorUser,
  isPrimaryDirector,
} from './utils/adminPermissions';
import {
  CLIENT_AGENDA_FUNCTION_OPTIONS,
  EMPLOYEE_AGENDA_FUNCTION_OPTIONS,
  isClientCategoryAllowed,
  isEmployeeCategoryAllowed,
} from './utils/agendaPermissions';
import firebaseConfig from '../firebase-applet-config.json';

interface StoredUser extends UserPublic {
  passwordHash: string;
  passwordSalt: string;
}

interface LocalDatabaseSchema {
  protocolCounter: number;
  planPricingConfig?: GlobalPlanPricingConfig;
  users: StoredUser[];
  inspections: Inspection[];
  appointments: Appointment[];
  catalog: ServiceCatalogItem[];
  materialCatalog?: MaterialCatalogItem[];
  materialCategories?: string[];
  toolCatalog?: ToolCatalogItem[];
  toolCategories?: string[];
  toolNotes?: ToolNote[];
  employeeMaterialNotes?: EmployeeMaterialNote[];
  serviceRequests: ServiceRequest[];
  materialExpenses: MaterialExpense[];
  invoices: Invoice[];
  notifications: NotificationItem[];
  reviews: ServiceReview[];
  adminReports?: AdminReport[];
  cancellationLogs?: CancellationAuditLog[];
  unregisteredLeads?: UnregisteredLead[];
}

const DEFAULT_MATERIAL_CATEGORIES = [
  'Geral',
  'Elétrica',
  'Hidráulica',
  'Climatização',
  'Pintura',
  'Reparos Gerais',
  'Descartáveis de Ferramentas',
];

const DEFAULT_TOOL_CATEGORIES = [
  'Geral',
  'Ferramentas Elétricas',
  'Elétrica',
  'Hidráulica',
  'Climatização',
  'Medição & Nível',
  'Pintura',
];

const DB_STORAGE_KEY = 'fabik_premium_db_v1';
const ACTIVE_USER_KEY = 'fabik_premium_active_user_v1';

function randomId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function sha256Hex(message: string): string {
  const utf8 = new TextEncoder().encode(message);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);

  const bitLen = utf8.length * 8;
  const paddedLen = Math.ceil((utf8.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(utf8);
  padded[utf8.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return Array.from(H)
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

async function hashPasswordAsync(
  password: string,
  existingSalt?: string,
): Promise<{ hash: string; salt: string }> {
  const salt = existingSalt ?? randomId('salt');
  const input = `${salt}:${password}`;
  return { hash: sha256Hex(input), salt };
}

function sanitizeUser(user: StoredUser): UserPublic {
  const { passwordHash: _ph, passwordSalt: _ps, ...pub } = user;
  const isFixedDirector =
    pub.directorSlot === 1 ||
    pub.directorSlot === 2 ||
    pub.id === 'usr-admin-1' ||
    pub.id === 'usr-director-2';
  const resolvedAdminLevel: AdminLevel | undefined =
    pub.role === 'admin'
      ? isFixedDirector
        ? 'master'
        : pub.adminLevel ?? 'standard'
      : undefined;
  return {
    ...pub,
    ...(resolvedAdminLevel ? { adminLevel: resolvedAdminLevel } : {}),
    address: sanitizeAddressDisplay(pub.address),
    companyAddress: pub.companyAddress ? sanitizeAddressDisplay(pub.companyAddress) : pub.companyAddress,
  };
}

function validateDirector1IdentityVerification(
  current: StoredUser,
  body: Record<string, unknown> | undefined,
  roleLabel: string,
) {
  if (!isPrimaryDirector(current)) {
    throw new Error(
      `Somente o Diretor Máximo 1 pode conferir o documento de identidade, assinar e cadastrar ${roleLabel}.`,
    );
  }
  const nowIso = new Date().toISOString();
  const idDocumentFront =
    typeof body?.idDocumentFront === 'string' ? body.idDocumentFront.trim() : '';
  const idDocumentBack =
    typeof body?.idDocumentBack === 'string' ? body.idDocumentBack.trim() : '';
  const idDocumentFrontUploadedAt =
    typeof body?.idDocumentFrontUploadedAt === 'string' &&
    body.idDocumentFrontUploadedAt.trim()
      ? body.idDocumentFrontUploadedAt.trim()
      : getMediaUploadTimestamp(idDocumentFront) || nowIso;
  const idDocumentBackUploadedAt =
    typeof body?.idDocumentBackUploadedAt === 'string' &&
    body.idDocumentBackUploadedAt.trim()
      ? body.idDocumentBackUploadedAt.trim()
      : getMediaUploadTimestamp(idDocumentBack) || nowIso;

  if (!idDocumentFront || !idDocumentBack) {
    throw new Error(
      `Anexe as fotos do Documento de Identidade (Frente e Verso) para cadastrar ${roleLabel}.`,
    );
  }
  if (body?.identityConfirmedByDirector1 !== true) {
    throw new Error(
      'Marque a confirmação de que o documento de identidade foi conferido pelo Diretor Máximo 1.',
    );
  }
  const rawSig = body?.identityDirectorSignature as Partial<InspectionSignature> | undefined;
  if (
    !rawSig ||
    (rawSig.mode !== 'draw' && rawSig.mode !== 'type') ||
    typeof rawSig.data !== 'string' ||
    !rawSig.data.trim() ||
    typeof rawSig.signerName !== 'string' ||
    !rawSig.signerName.trim()
  ) {
    throw new Error(
      `A assinatura digital do Diretor Máximo 1 conferindo a identidade é obrigatória para cadastrar ${roleLabel}.`,
    );
  }

  const verifiedAt =
    typeof rawSig.signedAt === 'string' && rawSig.signedAt ? rawSig.signedAt : nowIso;

  const identityDirectorSignature: InspectionSignature = {
    mode: rawSig.mode,
    data: rawSig.data,
    signerName: rawSig.signerName.trim(),
    signedAt: verifiedAt,
  };

  return {
    idDocumentFront,
    idDocumentBack,
    idDocumentFrontUploadedAt,
    idDocumentBackUploadedAt,
    documentsApprovalStatus: 'approved' as const,
    documentsSubmittedAt: nowIso,
    documentsReviewedAt: verifiedAt,
    documentsReviewedBy: current.name,
    identityVerifiedByDirector1Id: current.id,
    identityVerifiedByDirector1Name: current.name,
    identityVerifiedByDirector1At: verifiedAt,
    identityDirectorSignature,
  };
}

const VALID_CLOSURE_STATUSES: ClosureStatus[] = [
  'Encerrado com Assinatura',
  'Encerrado por Decurso de Prazo - Sem Contestação após 5 dias',
  'Solicitação Desistida pelo Cliente',
];

const VALID_COMM_CHANNELS: CommunicationChannel[] = [
  'WhatsApp Texto',
  'Ligação',
  'E-mail',
  'Presencial',
  'Portal Fabik',
];

function collectClientBackupUploadTimestamps(
  client: UserPublic,
  inspections: Inspection[],
  appointments: Appointment[],
  serviceRequests: ServiceRequest[],
  reviews: ServiceReview[],
  employeeMaterialNotes: EmployeeMaterialNote[],
): Record<string, string> {
  const map: Record<string, string> = { ...getAllMediaUploadTimestamps() };
  const put = (ref?: string | null, ts?: string | null) => {
    if (ref && ts) map[ref] = ts;
  };
  put(client.idDocumentFront, client.idDocumentFrontUploadedAt);
  put(client.idDocumentBack, client.idDocumentBackUploadedAt);
  for (const ev of client.communicationEvidences ?? []) {
    put(ev.attachmentRef, ev.attachmentUploadedAt);
  }
  for (const insp of inspections) {
    for (const room of insp.rooms ?? []) {
      if (room.photoUploadTimestamps) {
        for (const [ref, ts] of Object.entries(room.photoUploadTimestamps)) {
          put(ref, ts);
        }
      }
    }
    for (const m of insp.clientRequestMedia ?? []) {
      put(m.dataUrl, m.uploadedAt);
    }
  }
  for (const req of serviceRequests) {
    for (const m of req.media ?? []) {
      put(m.dataUrl, m.uploadedAt);
    }
    put(req.cancellationPhoto?.dataUrl, req.cancellationPhoto?.uploadedAt);
  }
  for (const apt of appointments) {
    put(apt.cancellationPhoto?.dataUrl, apt.cancellationPhoto?.uploadedAt);
  }
  for (const rev of reviews) {
    for (const p of rev.photos ?? []) {
      put(p.dataUrl, p.uploadedAt);
    }
  }
  for (const note of employeeMaterialNotes) {
    for (const m of note.media ?? []) {
      put(m.dataUrl, m.uploadedAt);
    }
  }
  return map;
}

function getPlanLimits(
  tier: PlanTier,
  config?: GlobalPlanPricingConfig | null,
): { servicesLimit: number; emergenciesLimit: number } {
  const customRule = config?.tiers?.[tier];
  const defaultServices = tier === 'basico' ? 5 : tier === 'comfort' ? 10 : 20;
  const defaultEmergencies = tier === 'basico' ? 1 : tier === 'comfort' ? 3 : 5;
  const servicesLimit =
    typeof customRule?.servicesLimitMonth === 'number' &&
    Number.isFinite(customRule.servicesLimitMonth) &&
    customRule.servicesLimitMonth >= 0
      ? Math.round(customRule.servicesLimitMonth)
      : defaultServices;
  const emergenciesLimit =
    typeof customRule?.emergenciesLimitMonth === 'number' &&
    Number.isFinite(customRule.emergenciesLimitMonth) &&
    customRule.emergenciesLimitMonth >= 0
      ? Math.round(customRule.emergenciesLimitMonth)
      : defaultEmergencies;
  return { servicesLimit, emergenciesLimit };
}

function getTierRank(tier: PlanTier): number {
  if (tier === 'basico') return 1;
  if (tier === 'comfort') return 2;
  return 3;
}

function getConfiguredPlanName(
  tier: PlanTier,
  config?: GlobalPlanPricingConfig | null,
): string {
  const custom = config?.tiers?.[tier]?.name?.trim();
  return custom || PLAN_META[tier].label;
}

function addDaysIso(isoDate: string, days: number): string {
  const parts = isoDate.split('T')[0].split('-').map(Number);
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (!y || !m || !d) return formatIsoDateLocal(new Date(Date.now() + days * 86400000));
  const dt = new Date(y, m - 1, d + days, 12, 0, 0, 0);
  return formatIsoDateLocal(dt);
}

function formatIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatTimeLocal(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${min}`;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function buildInitialMaterialCatalog(): MaterialCatalogItem[] {
  return [
    { id: 'mcat-01', name: 'Tomada 20A Tramontina + Espelho 4x2', unit: 'un', unitPrice: 38.5, category: 'Elétrica' },
    { id: 'mcat-02', name: 'Interruptor Simples/Paralelo c/ Placa', unit: 'un', unitPrice: 28.0, category: 'Elétrica' },
    { id: 'mcat-03', name: 'Disjuntor DIN Monopolar 20A', unit: 'un', unitPrice: 24.9, category: 'Elétrica' },
    { id: 'mcat-04', name: 'Disjuntor Diferencial DR 40A', unit: 'un', unitPrice: 118.0, category: 'Elétrica' },
    { id: 'mcat-05', name: 'Cabo Flexível 2,5mm²', unit: 'm', unitPrice: 4.8, category: 'Elétrica' },
    { id: 'mcat-06', name: 'Fita Isolante 3M 20m', unit: 'un', unitPrice: 12.5, category: 'Elétrica' },
    { id: 'mcat-07', name: 'Resistência Chuveiro Elétrico 220V', unit: 'un', unitPrice: 49.9, category: 'Elétrica' },
    { id: 'mcat-08', name: 'Sifão Sanfonado Universal', unit: 'un', unitPrice: 22.9, category: 'Hidráulica' },
    { id: 'mcat-09', name: 'Engate Flexível Malha Aço 40cm', unit: 'un', unitPrice: 26.5, category: 'Hidráulica' },
    { id: 'mcat-10', name: 'Reparo de Registro / Carrapeta', unit: 'kit', unitPrice: 18.0, category: 'Hidráulica' },
    { id: 'mcat-11', name: 'Mecanismo Caixa Acoplada Completo', unit: 'kit', unitPrice: 89.0, category: 'Hidráulica' },
    { id: 'mcat-12', name: 'Fita Veda Rosca 18mm x 25m', unit: 'un', unitPrice: 8.5, category: 'Hidráulica' },
    { id: 'mcat-13', name: 'Silicone Antimofo Incolor 280g', unit: 'un', unitPrice: 34.0, category: 'Reparos Gerais' },
    { id: 'mcat-14', name: 'Kit Buchas e Parafusos 8mm (10 un)', unit: 'kit', unitPrice: 14.0, category: 'Reparos Gerais' },
    { id: 'mcat-15', name: 'Fechadura Interna Maçaneta Alavanca', unit: 'un', unitPrice: 95.0, category: 'Reparos Gerais' },
    { id: 'mcat-16', name: 'Produto Bactericida Higienização Split', unit: 'un', unitPrice: 39.0, category: 'Climatização' },
    { id: 'mcat-17', name: 'Massa Corrida / Acrílica 1,5kg', unit: 'un', unitPrice: 27.5, category: 'Pintura' },
    { id: 'mcat-18', name: 'Rejunte Acrílico Impermeável 1kg', unit: 'un', unitPrice: 32.0, category: 'Reparos Gerais' },
    { id: 'mcat-19', name: 'Disco de Corte Fino Inox 4.1/2" Bosch', unit: 'un', quantity: 25, unitPrice: 8.9, category: 'Descartáveis de Ferramentas' },
    { id: 'mcat-20', name: 'Jogo de Brocas Aço Rápido HSS (10 peças)', unit: 'kit', quantity: 10, unitPrice: 48.0, category: 'Descartáveis de Ferramentas' },
    { id: 'mcat-21', name: 'Kit Pontas Bits PH2 Magnético (5 un)', unit: 'kit', quantity: 12, unitPrice: 29.9, category: 'Descartáveis de Ferramentas' },
    { id: 'mcat-22', name: 'Lâmina Serra Tico-Tico Madeira/Metal', unit: 'un', quantity: 20, unitPrice: 11.5, category: 'Descartáveis de Ferramentas' },
    { id: 'mcat-23', name: 'Lixa Massa / Ferro Grão 120', unit: 'fl', quantity: 40, unitPrice: 3.5, category: 'Descartáveis de Ferramentas' },
    { id: 'mcat-24', name: 'Lâminas Estilete 18mm (Caixa 10 un)', unit: 'cx', quantity: 15, unitPrice: 14.0, category: 'Descartáveis de Ferramentas' },
    { id: 'mcat-25', name: 'Luva Nitrílica Descartável / Proteção', unit: 'par', quantity: 30, unitPrice: 6.5, category: 'Descartáveis de Ferramentas' },
    { id: 'mcat-26', name: 'Terminais & Conectores Descartáveis (Kit 20 un)', unit: 'kit', quantity: 18, unitPrice: 19.5, category: 'Descartáveis de Ferramentas' },
  ];
}

function buildInitialToolCatalog(): ToolCatalogItem[] {
  return [
    { id: 'tcat-01', name: 'Furadeira de Impacto Bosch GSB 13', unit: 'un', quantity: 3, unitPrice: 480.0, category: 'Ferramentas Elétricas', itemKind: 'retornavel', patrimonyCode: 'PAT-001' },
    { id: 'tcat-02', name: 'Parafusadeira / Furadeira 18V Makita', unit: 'un', quantity: 3, unitPrice: 690.0, category: 'Ferramentas Elétricas', itemKind: 'retornavel', patrimonyCode: 'PAT-002' },
    { id: 'tcat-03', name: 'Multímetro Digital True RMS Fluke', unit: 'un', quantity: 2, unitPrice: 420.0, category: 'Elétrica', itemKind: 'retornavel', patrimonyCode: 'PAT-003' },
    { id: 'tcat-04', name: 'Alicate Amperímetro Digital', unit: 'un', quantity: 2, unitPrice: 185.0, category: 'Elétrica', itemKind: 'retornavel', patrimonyCode: 'PAT-004' },
    { id: 'tcat-05', name: 'Chave Grifo Pesada 14"', unit: 'un', quantity: 2, unitPrice: 135.0, category: 'Hidráulica', itemKind: 'retornavel', patrimonyCode: 'PAT-005' },
    { id: 'tcat-06', name: 'Termofusora / Solda PPR 800W', unit: 'kit', quantity: 1, unitPrice: 290.0, category: 'Hidráulica', itemKind: 'retornavel', patrimonyCode: 'PAT-006' },
    { id: 'tcat-07', name: 'Bomba de Vácuo Duplo Estágio Split', unit: 'un', quantity: 2, unitPrice: 890.0, category: 'Climatização', itemKind: 'retornavel', patrimonyCode: 'PAT-007' },
    { id: 'tcat-08', name: 'Manifold Digital R410A / R32', unit: 'kit', quantity: 2, unitPrice: 540.0, category: 'Climatização', itemKind: 'retornavel', patrimonyCode: 'PAT-008' },
    { id: 'tcat-09', name: 'Nível a Laser Verde 360°', unit: 'un', quantity: 2, unitPrice: 610.0, category: 'Medição & Nível', itemKind: 'retornavel', patrimonyCode: 'PAT-009' },
    { id: 'tcat-10', name: 'Escada Articulada Alumínio 12 Degraus', unit: 'un', quantity: 3, unitPrice: 520.0, category: 'Geral', itemKind: 'retornavel', patrimonyCode: 'PAT-010' },
  ];
}

function getReservedToolQuantities(toolNotes: ToolNote[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const note of toolNotes) {
    if (
      note.status === 'Devolvida ao Almoxarifado' ||
      note.status === 'Consumo Descartável (Sem Devolução)' ||
      note.status === 'Cancelada pelo Admin' ||
      note.financialDecision === 'cancelled'
    ) {
      continue;
    }
    const isPendingInitial = note.status === 'Aguardando Assinatura (Retirada)';
    for (const item of note.items) {
      if (!isPendingInitial && item.itemKind === 'descartavel') {
        continue;
      }
      map.set(item.toolId, (map.get(item.toolId) ?? 0) + Number(item.quantity || 0));
    }
  }
  return map;
}

function finalizeToolCheckoutNote(
  db: LocalDatabaseSchema,
  note: ToolNote,
  nowIso: string,
): void {
  if (!Array.isArray(db.toolCatalog)) {
    db.toolCatalog = buildInitialToolCatalog();
  }
  for (const item of note.items) {
    if (item.itemKind === 'descartavel') {
      const tool = db.toolCatalog.find((t) => t.id === item.toolId);
      if (tool) {
        tool.quantity = Math.max(0, Number(tool.quantity || 0) - Number(item.quantity || 0));
      }
    }
  }
  const hasReturnable = note.items.some((i) => i.itemKind !== 'descartavel');
  note.status = hasReturnable
    ? 'Em Posse do Funcionário'
    : 'Consumo Descartável (Sem Devolução)';
  note.checkoutDate = nowIso;
  const totalAmount = Number(
    (
      note.totalAmount ??
      note.items.reduce((s, i) => s + Number(i.quantity || 0) * Number(i.unitPrice || 0), 0)
    ).toFixed(2),
  );
  note.totalAmount = totalAmount;
  if (!note.financialDecision) {
    note.financialDecision = hasReturnable ? 'must_return' : 'pending_admin';
    note.chargedAmount = totalAmount;
  }
}

function buildSimulatedPixCode(invoiceId: string, clientName: string, amount: number): string {
  const safeName = clientName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .slice(0, 22)
    .toUpperCase();
  const amountStr = amount.toFixed(2);
  const txid = invoiceId.replace(/[^A-Za-z0-9]/g, '').slice(0, 16).toUpperCase();
  return `00020126580014BR.GOV.BCB.PIX0136fabik.premium@asaas.sim.br520400005303986540${String(amountStr.length).padStart(2, '0')}${amountStr}5802BR5913FABIK REFORMAS6009SAO PAULO62190515${txid || 'FABIKPIX'}6304${safeName.slice(0, 4).padEnd(4, 'A')}`;
}

function syncVaultTotals(user: StoredUser): void {
  const cBal = Number(Math.max(0, user.clientVaultBalance ?? 0).toFixed(2));
  const bBal = Number(Math.max(0, user.bonusVaultBalance ?? 0).toFixed(2));
  user.clientVaultBalance = cBal;
  user.bonusVaultBalance = bBal;
  user.cashbackBalance = Number((cBal + bBal).toFixed(2));
}

function pushVaultTx(user: StoredUser, tx: Omit<VaultTransaction, 'id' | 'date'> & { date?: string }): void {
  if (!Array.isArray(user.vaultTransactions)) {
    user.vaultTransactions = [];
  }
  user.vaultTransactions.unshift({
    id: randomId('vtx'),
    date: tx.date || new Date().toISOString(),
    vault: tx.vault,
    type: tx.type,
    amount: Number(tx.amount.toFixed(2)),
    description: tx.description,
    invoiceId: tx.invoiceId,
    materialExpenseId: tx.materialExpenseId,
  });
}

function applyMonthlyCorrectionToClientVault(
  db: LocalDatabaseSchema,
  user: StoredUser,
  referenceMonth: string,
): number {
  const rate = Number(db.planPricingConfig?.clientVaultMonthlyCorrectionRate ?? 1.0);
  if (!Number.isFinite(rate) || rate <= 0) return 0;
  const currentClientVault = Number(user.clientVaultBalance ?? 0);
  if (currentClientVault <= 0) return 0;
  if (user.lastCorrectionMonth === referenceMonth) return 0;

  const correction = Number(((currentClientVault * rate) / 100).toFixed(2));
  if (correction <= 0) return 0;

  user.clientVaultBalance = Number((currentClientVault + correction).toFixed(2));
  user.clientVaultCorrectionTotal = Number(((user.clientVaultCorrectionTotal ?? 0) + correction).toFixed(2));
  user.lastCorrectionMonth = referenceMonth;
  syncVaultTotals(user);
  pushVaultTx(user, {
    vault: 'client',
    type: 'correcao',
    amount: correction,
    description: `Correção monetária mensal (${rate.toFixed(2)}%) sobre Cofre do Cliente (${referenceMonth})`,
  });
  return correction;
}

function creditVaultsForPaidInvoice(
  db: LocalDatabaseSchema,
  client: StoredUser,
  inv: Invoice,
): void {
  if (inv.cashbackCredited) return;
  if (client.planModality !== 'Plus Cashback') return;

  // 1. Aplica correção monetária mensal no saldo existente do Cofre do Cliente (sem corrigir o Cofre Cashback)
  applyMonthlyCorrectionToClientVault(db, client, inv.referenceMonth);

  // 2. Determina aporte próprio e bônus +50% da empresa
  let clientContribution = Number(client.cashbackClientMonthlyContribution ?? 0);
  let companyBonus = Number(client.cashbackBonusMonthly ?? 0);

  if (clientContribution <= 0 && client.monthlyCashback > 0) {
    clientContribution = Number(((client.monthlyCashback * 2) / 3).toFixed(2));
    companyBonus = Number((client.monthlyCashback - clientContribution).toFixed(2));
    client.cashbackClientMonthlyContribution = clientContribution;
    client.cashbackBonusMonthly = companyBonus;
  }

  if (clientContribution > 0) {
    client.clientVaultBalance = Number(
      ((client.clientVaultBalance ?? 0) + clientContribution).toFixed(2),
    );
    pushVaultTx(client, {
      vault: 'client',
      type: 'aporte',
      amount: clientContribution,
      description: `Aporte próprio Plus Cashback — parcela ${inv.referenceMonth}`,
      invoiceId: inv.id,
    });
  }

  if (companyBonus > 0) {
    client.bonusVaultBalance = Number(
      ((client.bonusVaultBalance ?? 0) + companyBonus).toFixed(2),
    );
    pushVaultTx(client, {
      vault: 'bonus',
      type: 'bonus',
      amount: companyBonus,
      description: `Bônus empresa (+50%) Plus Cashback — parcela ${inv.referenceMonth}`,
      invoiceId: inv.id,
    });
  }

  syncVaultTotals(client);
  inv.cashbackCredited = true;

  // Desconto automático programado nas próximas parcelas do Cashback (Opção 3 do Plus Cashback)
  const scheduledExpenses = db.materialExpenses.filter(
    (exp) =>
      exp.clientId === client.id &&
      exp.billingMode === 'plus_vault_plus_parcel_cashback' &&
      (exp.cashbackShortfallRemaining ?? 0) > 0,
  );
  for (const exp of scheduledExpenses) {
    const remainingShortfall = Number((exp.cashbackShortfallRemaining ?? 0).toFixed(2));
    if (remainingShortfall <= 0) continue;
    const totalInst = Math.max(1, exp.cashbackInstallmentsTotal ?? exp.installments ?? 1);
    const paidInst = exp.cashbackInstallmentsPaid ?? 0;
    const instAmount = Number(
      (exp.cashbackInstallmentAmount ?? remainingShortfall / Math.max(1, totalInst - paidInst)).toFixed(2),
    );
    const isLast = paidInst + 1 >= totalInst;
    const targetAmount = isLast
      ? remainingShortfall
      : Number(Math.min(remainingShortfall, instAmount).toFixed(2));

    const res = deductFromVaultsInOrder(
      client,
      targetAmount,
      `Parcela ${paidInst + 1}/${totalInst} diferença material (${exp.receiptNumber || exp.description})`,
      exp.id,
    );

    if (res.cashbackDeducted > 0) {
      exp.clientVaultDeducted = Number(
        ((exp.clientVaultDeducted ?? 0) + res.clientVaultDeducted).toFixed(2),
      );
      exp.bonusVaultDeducted = Number(
        ((exp.bonusVaultDeducted ?? 0) + res.bonusVaultDeducted).toFixed(2),
      );
      exp.cashbackDeducted = Number(
        ((exp.cashbackDeducted ?? 0) + res.cashbackDeducted).toFixed(2),
      );
      exp.cashbackShortfallRemaining = Number(
        Math.max(0, remainingShortfall - res.cashbackDeducted).toFixed(2),
      );
      exp.cashbackInstallmentsPaid = paidInst + 1;
      exp.remainingAmount = exp.cashbackShortfallRemaining;
      if (exp.cashbackShortfallRemaining <= 0) {
        exp.status = 'Coberto pelo Cofre';
      }
    }
  }
}

function deductFromVaultsInOrder(
  client: StoredUser,
  totalAmount: number,
  description: string,
  materialExpenseId: string,
): {
  clientVaultDeducted: number;
  bonusVaultDeducted: number;
  cashbackDeducted: number;
  remainingAmount: number;
} {
  const safeTotal = Number(Math.max(0, totalAmount).toFixed(2));
  if (safeTotal <= 0) {
    return {
      clientVaultDeducted: 0,
      bonusVaultDeducted: 0,
      cashbackDeducted: 0,
      remainingAmount: 0,
    };
  }

  syncVaultTotals(client);
  const availClient = Number(client.clientVaultBalance ?? 0);
  const availBonus = Number(client.bonusVaultBalance ?? 0);

  if (client.planModality !== 'Plus Cashback' && availClient <= 0 && availBonus <= 0) {
    return {
      clientVaultDeducted: 0,
      bonusVaultDeducted: 0,
      cashbackDeducted: 0,
      remainingAmount: safeTotal,
    };
  }

  // ORDEM OBRIGATÓRIA: 1º Cofre do Cliente (Saldo Próprio), 2º Cofre Cashback (Bônus 50%), 3º Excedente para cobrança
  const clientVaultDeducted = Number(Math.min(availClient, safeTotal).toFixed(2));
  const afterClient = Number((safeTotal - clientVaultDeducted).toFixed(2));
  const bonusVaultDeducted = Number(Math.min(availBonus, afterClient).toFixed(2));
  const cashbackDeducted = Number((clientVaultDeducted + bonusVaultDeducted).toFixed(2));
  const remainingAmount = Number((safeTotal - cashbackDeducted).toFixed(2));

  if (clientVaultDeducted > 0) {
    client.clientVaultBalance = Number((availClient - clientVaultDeducted).toFixed(2));
    pushVaultTx(client, {
      vault: 'client',
      type: 'uso_material',
      amount: -clientVaultDeducted,
      description: `Consumo de material (1º Cofre do Cliente): ${description}`,
      materialExpenseId,
    });
  }

  if (bonusVaultDeducted > 0) {
    client.bonusVaultBalance = Number((availBonus - bonusVaultDeducted).toFixed(2));
    pushVaultTx(client, {
      vault: 'bonus',
      type: 'uso_material',
      amount: -bonusVaultDeducted,
      description: `Consumo de material (2º Cofre Cashback 50%): ${description}`,
      materialExpenseId,
    });
  }

  syncVaultTotals(client);
  return {
    clientVaultDeducted,
    bonusVaultDeducted,
    cashbackDeducted,
    remainingAmount,
  };
}

function getClientCarneInstallments(db: LocalDatabaseSchema, clientId: string): Invoice[] {
  const carne = db.invoices.filter(
    (inv) => inv.clientId === clientId && inv.isCarneInstallment && !inv.isAvulsoMaterial,
  );
  if (carne.length > 0) {
    return carne.sort(
      (a, b) =>
        (a.installmentNumber ?? 0) - (b.installmentNumber ?? 0) ||
        a.dueDate.localeCompare(b.dueDate),
    );
  }
  return db.invoices
    .filter((inv) => inv.clientId === clientId && !inv.isAvulsoMaterial)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

function resolveMaterialsUsedFromCatalog(
  db: LocalDatabaseSchema,
  rawMaterials: unknown,
): { materialsUsed: MaterialUsedItem[]; materialsTotal: number } {
  const list = Array.isArray(rawMaterials)
    ? (rawMaterials as Array<{ materialId?: string; quantity?: number }>)
    : [];
  const catalog = db.materialCatalog ?? buildInitialMaterialCatalog();
  const merged = new Map<string, number>();

  for (const entry of list) {
    const id = typeof entry?.materialId === 'string' ? entry.materialId : '';
    const qty = Number(entry?.quantity ?? 0);
    if (!id || !Number.isFinite(qty) || qty <= 0) continue;
    merged.set(id, Number(((merged.get(id) ?? 0) + qty).toFixed(2)));
  }

  const materialsUsed: MaterialUsedItem[] = [];
  for (const [matId, qty] of merged.entries()) {
    const matItem = catalog.find((m) => m.id === matId);
    if (!matItem || qty <= 0) continue;
    materialsUsed.push({
      materialId: matItem.id,
      name: matItem.name,
      unit: matItem.unit,
      quantity: qty,
      unitPrice: matItem.unitPrice,
      subtotal: Number((matItem.unitPrice * qty).toFixed(2)),
    });
  }

  const materialsTotal = Number(
    materialsUsed.reduce((sum, item) => sum + item.subtotal, 0).toFixed(2),
  );
  return { materialsUsed, materialsTotal };
}

function normalizeRoomNameKey(name: string): string {
  return name.trim().toLowerCase();
}

function getClientInitialInspectionRooms(
  db: LocalDatabaseSchema,
  clientId: string,
): InspectionRoom[] {
  const candidates = db.inspections.filter(
    (i) => i.clientId === clientId && i.category === 'Vistoria Inicial',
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
  if (computeTotalRoomsCount(target.counts, db.planPricingConfig) > 0) {
    return buildRoomsFromCounts(target.counts, [], db.planPricingConfig, false);
  }
  return [];
}

function buildClonedInitialRooms(
  initialRooms: InspectionRoom[],
  category: InspectionCategory,
): InspectionRoom[] {
  return initialRooms.map((r) => ({
    id: randomId('rm'),
    name: r.name,
    notes: '',
    photos: [],
    ...(category === 'Vistoria de Serviço'
      ? { beforePhotos: [], afterPhotos: [] }
      : {}),
  }));
}

function validateInspectionPhotosForDelivery(
  db: LocalDatabaseSchema,
  inspection: Inspection,
): void {
  const rooms = Array.isArray(inspection.rooms) ? inspection.rooms : [];
  if (rooms.length === 0) {
    throw new Error(
      `Adicione pelo menos 1 cômodo com foto na ${inspection.category} antes de entregar para assinatura.`,
    );
  }

  const isStandaloneFollowup =
    inspection.category === 'Vistoria de Serviço' && !inspection.serviceRequestId;

  if (isStandaloneFollowup) {
    const initialRooms = getClientInitialInspectionRooms(db, inspection.clientId);
    if (initialRooms.length > 0) {
      const existingNames = new Set(rooms.map((r) => normalizeRoomNameKey(r.name)));
      const missingFromInitial = initialRooms.filter(
        (ir) => !existingNames.has(normalizeRoomNameKey(ir.name)),
      );
      if (missingFromInitial.length > 0) {
        throw new Error(
          `Na ${inspection.category}, todos os cômodos selecionados na Vistoria Inicial são obrigatórios. Faltam incluir: ${missingFromInitial.map((r) => r.name).join(', ')}.`,
        );
      }
    }
  }

  if (inspection.category === 'Vistoria de Serviço') {
    const incompleteRooms: string[] = [];
    for (const room of rooms) {
      const hasBefore = Array.isArray(room.beforePhotos) && room.beforePhotos.length > 0;
      const hasAfter = Array.isArray(room.afterPhotos) && room.afterPhotos.length > 0;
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
      throw new Error(
        `Na Vistoria de Serviço, é obrigatório tirar fotos do ANTES e do DEPOIS de cada cômodo antes de entregar. Pendências: ${incompleteRooms.join('; ')}.`,
      );
    }
    return;
  }

  const missingPhotoRooms = rooms
    .filter((r) => !Array.isArray(r.photos) || r.photos.length === 0)
    .map((r) => r.name || 'Cômodo sem nome');

  if (missingPhotoRooms.length > 0) {
    throw new Error(
      `Na ${inspection.category}, é obrigatório tirar pelo menos 1 foto na hora de cada cômodo selecionado antes de entregar. Faltam fotos em: ${missingPhotoRooms.join(', ')}.`,
    );
  }
}

function ensureServiceInspectionMaterialExpense(
  db: LocalDatabaseSchema,
  inspection: Inspection,
): MaterialExpense | null {
  if (inspection.category !== 'Vistoria de Serviço') return null;
  const total = Number((inspection.materialsTotal ?? 0).toFixed(2));
  if (total <= 0 || !inspection.materialsUsed || inspection.materialsUsed.length === 0) {
    return null;
  }
  const hasEmp =
    !inspection.assignedEmployeeIds?.length || Boolean(inspection.employeeSignature);
  const hasClient = Boolean(inspection.signature);
  if (!hasEmp || !hasClient) return null;

  const existing = db.materialExpenses.find(
    (m) =>
      m.inspectionId === inspection.id ||
      (inspection.materialExpenseId && m.id === inspection.materialExpenseId),
  );
  if (existing) {
    existing.employeeSignature = existing.employeeSignature || inspection.employeeSignature;
    existing.clientSignature = existing.clientSignature || inspection.signature;
    return existing;
  }

  const receiptNumber =
    inspection.materialReceiptNumber ||
    `#NF-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 8999))}`;
  inspection.materialReceiptNumber = receiptNumber;

  const matId = randomId('mat');
  const matDescription = inspection.materialsUsed
    .map((m) => `${m.quantity}${m.unit} ${m.name}`)
    .join(', ');
  const serviceLabel = inspection.requestedServiceName
    ? `${inspection.requestedServiceName}${inspection.requestedRoomName ? ` (${inspection.requestedRoomName})` : ''}`
    : `${inspection.category} ${inspection.protocol}`;

  const expense: MaterialExpense = {
    id: matId,
    clientId: inspection.clientId,
    clientName: inspection.clientName,
    description: `${serviceLabel} (${receiptNumber}): ${matDescription}`,
    totalAmount: total,
    cashbackDeducted: 0,
    clientVaultDeducted: 0,
    bonusVaultDeducted: 0,
    remainingAmount: total,
    installments: 1,
    installmentAmount: total,
    status: 'Aguardando Escolha do Admin',
    inspectionId: inspection.id,
    appointmentId: inspection.appointmentId,
    serviceRequestId: inspection.serviceRequestId,
    receiptNumber,
    materialsUsed: inspection.materialsUsed,
    employeeSignature: inspection.employeeSignature ?? null,
    clientSignature: inspection.signature ?? null,
    createdAt: new Date().toISOString(),
  };

  inspection.materialExpenseId = matId;
  db.materialExpenses.unshift(expense);

  const linkedApt = db.appointments.find(
    (a) => a.id === inspection.appointmentId || a.inspectionId === inspection.id,
  );
  if (linkedApt) {
    linkedApt.materialsUsed = inspection.materialsUsed;
    linkedApt.materialsTotal = total;
    linkedApt.receiptNumber = receiptNumber;
  }

  addNotification(db, {
    userId: 'admin',
    title: `Nota Fiscal de Materiais Assinada (${receiptNumber})`,
    message: `Nota fiscal de R$ ${total.toFixed(2)} da Vistoria ${inspection.protocol} (${inspection.clientName}) assinada por técnico e cliente. Acesse "Materiais" para definir o desconto/parcelamento.`,
    level: 'warning',
    relatedTab: 'materials',
  });

  addNotification(db, {
    userId: inspection.clientId,
    title: `Nota Fiscal de Materiais ${receiptNumber} Assinada`,
    message: `Sua nota de materiais no valor de R$ ${total.toFixed(2)} foi assinada e enviada para definição de pagamento/cashback pelo Administrador.`,
    level: 'info',
    relatedTab: 'invoices',
  });

  return expense;
}

function removeMaterialExpenseFromInvoices(
  db: LocalDatabaseSchema,
  clientId: string,
  expenseId: string,
): void {
  const remainingInvoices: Invoice[] = [];
  for (const inv of db.invoices) {
    if (inv.clientId !== clientId || inv.status === 'Pago') {
      remainingInvoices.push(inv);
      continue;
    }

    const hadBreakdown = (inv.materialBreakdown ?? []).some(
      (mb) => mb.expenseId === expenseId,
    );
    const hadScheduled = (inv.scheduledCashbackBreakdown ?? []).some(
      (sb) => sb.expenseId === expenseId,
    );

    if (hadScheduled) {
      inv.scheduledCashbackBreakdown = (inv.scheduledCashbackBreakdown ?? []).filter(
        (sb) => sb.expenseId !== expenseId,
      );
    }

    if (hadBreakdown) {
      const removedSum = (inv.materialBreakdown ?? [])
        .filter((mb) => mb.expenseId === expenseId)
        .reduce((sum, mb) => sum + Number(mb.amount || 0), 0);
      inv.materialBreakdown = (inv.materialBreakdown ?? []).filter(
        (mb) => mb.expenseId !== expenseId,
      );

      if (inv.isAvulsoMaterial && inv.materialBreakdown.length === 0 && inv.baseMonthly === 0) {
        // Boleto avulso criado exclusivamente para este material que foi reconfigurado
        continue;
      }

      inv.extraMaterialAmount = Number(
        Math.max(0, (inv.extraMaterialAmount ?? 0) - removedSum).toFixed(2),
      );
      inv.totalAmount = Number(
        (inv.baseMonthly + inv.extraMaterialAmount).toFixed(2),
      );
      inv.pixCode = buildSimulatedPixCode(inv.id, inv.clientName, inv.totalAmount);
    }

    remainingInvoices.push(inv);
  }
  db.invoices = remainingInvoices;
}

function syncScheduledCashbackBreakdownOnInvoices(
  db: LocalDatabaseSchema,
  client: StoredUser,
  expense: MaterialExpense,
): boolean {
  let changed = false;
  for (const inv of db.invoices) {
    if (inv.clientId === client.id && inv.status !== 'Pago' && inv.scheduledCashbackBreakdown) {
      const filtered = inv.scheduledCashbackBreakdown.filter(
        (sb) => sb.expenseId !== expense.id,
      );
      if (filtered.length !== inv.scheduledCashbackBreakdown.length) {
        inv.scheduledCashbackBreakdown = filtered;
        changed = true;
      }
    }
  }

  const shortfallRemaining = Number((expense.cashbackShortfallRemaining ?? 0).toFixed(2));
  if (
    expense.billingMode !== 'plus_vault_plus_parcel_cashback' ||
    expense.status !== 'Desconto Programado no Cashback' ||
    shortfallRemaining <= 0
  ) {
    return changed;
  }

  const openCarne = getClientCarneInstallments(db, client.id).filter(
    (i) => i.status !== 'Pago',
  );
  const totalInst = Math.max(1, expense.cashbackInstallmentsTotal ?? expense.installments ?? 1);
  const paidInst = expense.cashbackInstallmentsPaid ?? 0;
  const remainingInst = Math.max(1, totalInst - paidInst);
  const basePart = Number((shortfallRemaining / remainingInst).toFixed(2));
  let distributed = 0;

  for (let idx = 0; idx < remainingInst && idx < openCarne.length; idx += 1) {
    const partAmount =
      idx === remainingInst - 1
        ? Number((shortfallRemaining - distributed).toFixed(2))
        : basePart;
    distributed = Number((distributed + partAmount).toFixed(2));

    const targetInv = openCarne[idx];
    const currentList = targetInv.scheduledCashbackBreakdown ?? [];
    targetInv.scheduledCashbackBreakdown = [
      ...currentList,
      {
        expenseId: expense.id,
        description: expense.description,
        amount: partAmount,
        installmentIndex: paidInst + idx + 1,
        totalInstallments: totalInst,
      },
    ];
    changed = true;
  }

  return changed;
}

function applyMaterialAmountToOpenInvoices(
  db: LocalDatabaseSchema,
  client: StoredUser,
  expense: MaterialExpense,
  amountToCharge: number,
  installments: number,
  allowAvulsoWhenOutOfCarne: boolean,
): Invoice[] {
  const safeAmount = Number(Math.max(0, amountToCharge).toFixed(2));
  removeMaterialExpenseFromInvoices(db, client.id, expense.id);
  if (safeAmount <= 0) return [];

  const openCarne = getClientCarneInstallments(db, client.id).filter(
    (i) => i.status !== 'Pago',
  );
  const allClientInvs = db.invoices
    .filter((i) => i.clientId === client.id)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  let lastDueIso =
    allClientInvs[allClientInvs.length - 1]?.dueDate || formatIsoDateLocal(new Date());

  const basePart = Number((safeAmount / installments).toFixed(2));
  let distributed = 0;
  const touchedInvoices: Invoice[] = [];

  for (let idx = 0; idx < installments; idx += 1) {
    const partAmount =
      idx === installments - 1
        ? Number((safeAmount - distributed).toFixed(2))
        : basePart;
    distributed = Number((distributed + partAmount).toFixed(2));

    if (idx < openCarne.length) {
      const targetInv = openCarne[idx];
      targetInv.extraMaterialAmount = Number(
        ((targetInv.extraMaterialAmount ?? 0) + partAmount).toFixed(2),
      );
      targetInv.totalAmount = Number(
        (targetInv.baseMonthly + targetInv.extraMaterialAmount).toFixed(2),
      );
      targetInv.materialBreakdown = [
        ...(targetInv.materialBreakdown ?? []),
        {
          expenseId: expense.id,
          description: `${expense.description} (${idx + 1}/${installments})`,
          amount: partAmount,
        },
      ];
      targetInv.pixCode = buildSimulatedPixCode(
        targetInv.id,
        client.name,
        targetInv.totalAmount,
      );
      touchedInvoices.push(targetInv);
    } else if (allowAvulsoWhenOutOfCarne || openCarne.length === 0) {
      lastDueIso = addDaysIso(lastDueIso, 30);
      const avulsoId = randomId('inv');
      const avulsoInv: Invoice = {
        id: avulsoId,
        clientId: client.id,
        clientName: client.name,
        referenceMonth: lastDueIso.slice(0, 7),
        description: `Boleto Material (${idx + 1}/${installments}) — ${expense.description}`,
        baseMonthly: 0,
        cashbackCredited: false,
        creditsGrantedForInvoice: true,
        extraMaterialAmount: partAmount,
        totalAmount: partAmount,
        dueDate: lastDueIso,
        isCarneInstallment: false,
        isAvulsoMaterial: true,
        materialBreakdown: [
          {
            expenseId: expense.id,
            description: `${expense.description} (${idx + 1}/${installments})`,
            amount: partAmount,
          },
        ],
        barcode: `23793.38128 60082.${Math.floor(100000 + Math.random() * 899999)} 98000.063309 1 9999${String(Math.round(partAmount * 100)).padStart(10, '0')}`,
        paymentLink: `https://pagamentos.fabikpremium.com.br/fatura/${avulsoId}`,
        pixCode: buildSimulatedPixCode(avulsoId, client.name, partAmount),
        status: 'Em Aberto',
        createdAt: new Date().toISOString(),
      };
      db.invoices.push(avulsoInv);
      touchedInvoices.push(avulsoInv);
    }
  }

  return touchedInvoices;
}

function isClientRedemptionUnlocked(db: LocalDatabaseSchema, client: StoredUser): {
  unlocked: boolean;
  paidCount: number;
  totalRequired: number;
  reason: string;
} {
  const fidelityRequired = client.fidelityMonths ?? 0;
  if (!fidelityRequired || client.planModality !== 'Plus Cashback') {
    return {
      unlocked: false,
      paidCount: 0,
      totalRequired: fidelityRequired,
      reason: 'Disponível apenas para assinantes na modalidade Plus Cashback.',
    };
  }
  const carne = getClientCarneInstallments(db, client.id);
  const carneIds = carne.filter((i) => i.isCarneInstallment);
  const relevant = carneIds.length > 0 ? carneIds : carne;
  const totalRequired = Math.max(fidelityRequired, relevant.length);
  const paidCount = relevant.filter((i) => i.status === 'Pago').length;
  const lastInstallment = relevant[relevant.length - 1];
  const allPaid =
    relevant.length >= fidelityRequired &&
    relevant.every((i) => i.status === 'Pago') &&
    lastInstallment?.status === 'Pago';

  if (!allPaid) {
    return {
      unlocked: false,
      paidCount,
      totalRequired,
      reason: `Bloqueado durante a fidelidade (${paidCount}/${totalRequired} parcelas do carnê pagas). Libera após o pagamento da última parcela.`,
    };
  }
  if ((client.clientVaultBalance ?? 0) <= 0) {
    return {
      unlocked: false,
      paidCount,
      totalRequired,
      reason: 'Fidelidade quitada, mas o Cofre do Cliente está zerado no momento.',
    };
  }
  return {
    unlocked: true,
    paidCount,
    totalRequired,
    reason: 'Fidelidade concluída! O saldo do Cofre do Cliente está liberado para resgate.',
  };
}

function syncClientCycleAndCredits(db: LocalDatabaseSchema, client: StoredUser): boolean {
  if (
    client.role !== 'client' ||
    !client.planTier ||
    (client.status !== 'Assinante Ativo' && client.status !== 'Cancelamento Solicitado')
  ) {
    return false;
  }

  let changed = false;
  const todayIso = formatIsoDateLocal(new Date());
  const limits = getPlanLimits(client.planTier, db.planPricingConfig);

  if (client.servicesLimitMonth !== limits.servicesLimit) {
    client.servicesLimitMonth = limits.servicesLimit;
    changed = true;
  }
  if (client.emergenciesLimitMonth !== limits.emergenciesLimit) {
    client.emergenciesLimitMonth = limits.emergenciesLimit;
    changed = true;
  }

  const carne = getClientCarneInstallments(db, client.id);
  if (carne.length > 0) {
    // Determina qual parcela do carnê corresponde ao ciclo de 30 dias atual
    const activeCycleInvoices = carne.filter((inv) => {
      const start = inv.cycleStartDate || inv.dueDate;
      return start <= todayIso;
    });
    const currentCycleInv =
      activeCycleInvoices[activeCycleInvoices.length - 1] ?? carne[0];

    if (currentCycleInv) {
      const expectedNextCycleDate = addDaysIso(
        currentCycleInv.cycleStartDate || currentCycleInv.dueDate,
        30,
      );
      if (client.nextCycleDate !== expectedNextCycleDate) {
        client.nextCycleDate = expectedNextCycleDate;
        changed = true;
      }

      if (currentCycleInv.status === 'Pago') {
        if (!currentCycleInv.creditsGrantedForInvoice) {
          // Na virada do ciclo de 30 dias, se a fatura do mês estiver PAGO, reseta para o limite do plano (NÃO ACUMULA)
          client.servicesUsedMonth = 0;
          client.emergenciesUsedMonth = 0;
          client.currentCycleMonth = currentCycleInv.referenceMonth;
          client.creditsActive = true;
          currentCycleInv.creditsGrantedForInvoice = true;
          changed = true;
        } else if (client.creditsActive !== true) {
          client.creditsActive = true;
          changed = true;
        }
      } else {
        // Se chegou a data do ciclo (ou vencimento) e a fatura daquele mês está Em Aberto / Vencida, créditos ficam zerados (0) até compensação
        const cycleStarted = (currentCycleInv.cycleStartDate || currentCycleInv.dueDate) <= todayIso;
        const isPastDue = currentCycleInv.dueDate < todayIso;
        if (cycleStarted || isPastDue || currentCycleInv.status === 'Vencido') {
          if (currentCycleInv.dueDate < todayIso && currentCycleInv.status === 'Em Aberto') {
            currentCycleInv.status = 'Vencido';
            changed = true;
          }
          if (client.creditsActive !== false) {
            client.creditsActive = false;
            changed = true;
          }
        }
      }
    }
  }

  // Garante que saldo nunca ultrapasse o limite do plano
  if (client.servicesUsedMonth > client.servicesLimitMonth) {
    client.servicesUsedMonth = client.servicesLimitMonth;
    changed = true;
  }
  if (client.emergenciesUsedMonth > client.emergenciesLimitMonth) {
    client.emergenciesUsedMonth = client.emergenciesLimitMonth;
    changed = true;
  }

  return changed;
}

function generateCarneInvoicesForUser(
  db: LocalDatabaseSchema,
  client: StoredUser,
  options: {
    tier: PlanTier;
    modality: PlanModality;
    fidelityMonths: FidelityMonths;
    monthlyPrice: number;
    promoConfig?: PromoDiscountConfig | null;
    startDateIso?: string;
    applyPromo?: boolean;
  },
): Invoice[] {
  const startIso = options.startDateIso || formatIsoDateLocal(new Date());
  const carneId = randomId('carne');
  const planName = getConfiguredPlanName(options.tier, db.planPricingConfig);
  const promoCfg = clonePromoDiscount(
    options.promoConfig ??
      client.promoDiscountConfig ??
      db.planPricingConfig?.promoDiscount ??
      DEFAULT_PROMO_DISCOUNT,
  );
  const created: Invoice[] = [];
  const totalInstallments = options.fidelityMonths;
  const shouldApplyPromo = options.applyPromo !== false;
  const prevPromoCount =
    client.promoInvoicesAppliedCount ?? (client.firstMonthDiscountApplied ? 1 : 0);

  for (let i = 1; i <= totalInstallments; i += 1) {
    const cycleStartDate = addDaysIso(startIso, (i - 1) * 30);
    // 1ª parcela vence em +3 dias (ou na data inicial), demais de 30 em 30 dias
    const dueDate = i === 1 ? addDaysIso(startIso, 3) : addDaysIso(startIso, (i - 1) * 30 + 3);
    const refMonth = cycleStartDate.slice(0, 7);

    const promoIdx = prevPromoCount + i;
    const promoCalc = shouldApplyPromo
      ? calculateMonthDiscountedPrice(options.monthlyPrice, promoIdx, promoCfg)
      : {
          finalPrice: Number(options.monthlyPrice.toFixed(2)),
          discountAmount: 0,
          badgeText: '',
          hasDiscount: false,
        };

    const invId = randomId('inv');
    const finalMonthly = promoCalc.finalPrice;
    const inv: Invoice = {
      id: invId,
      clientId: client.id,
      clientName: client.name,
      referenceMonth: refMonth,
      description: promoCalc.hasDiscount
        ? `Parcela ${i}/${totalInstallments} (${promoCalc.badgeText}) — ${planName} · ${options.modality}`
        : `Parcela ${i}/${totalInstallments} — ${planName} · ${options.modality} (${totalInstallments}m)`,
      baseMonthly: finalMonthly,
      ...(promoCalc.hasDiscount
        ? {
            originalMonthlyPrice: Number(options.monthlyPrice.toFixed(2)),
            discountAmount: promoCalc.discountAmount,
            isFirstMonthDiscount: true,
          }
        : {}),
      cashbackCredited: false,
      creditsGrantedForInvoice: false,
      extraMaterialAmount: 0,
      totalAmount: finalMonthly,
      dueDate,
      cycleStartDate,
      installmentNumber: i,
      totalInstallments,
      isCarneInstallment: true,
      isAvulsoMaterial: false,
      carneId,
      barcode: `23793.38128 60082.${Math.floor(100000 + Math.random() * 899999)} 98000.063309 ${i} 9999${String(Math.round(finalMonthly * 100)).padStart(10, '0')}`,
      paymentLink: `https://pagamentos.fabikpremium.com.br/fatura/${invId}`,
      pixCode: buildSimulatedPixCode(invId, client.name, finalMonthly),
      status: 'Em Aberto',
      createdAt: new Date().toISOString(),
    };
    created.push(inv);
  }

  // Insere em ordem para que a lista mostre corretamente
  for (let idx = created.length - 1; idx >= 0; idx -= 1) {
    db.invoices.unshift(created[idx]);
  }

  if (shouldApplyPromo && promoCfg.durationMonths > prevPromoCount) {
    client.promoInvoicesAppliedCount = promoCfg.durationMonths;
    client.firstMonthDiscountApplied = true;
  }
  client.fidelityStartDate = startIso;
  client.nextCycleDate = addDaysIso(startIso, 30);
  client.nextRenewalDate = addDaysIso(startIso, totalInstallments * 30);
  client.currentCycleMonth = startIso.slice(0, 7);

  return created;
}

const INITIAL_CATALOG_DURATIONS: Record<string, number> = {
  'srv-01': 45,
  'srv-02': 60,
  'srv-03': 60,
  'srv-04': 60,
  'srv-05': 60,
  'srv-06': 120,
  'srv-07': 45,
  'srv-08': 45,
  'srv-09': 60,
  'srv-10': 60,
  'srv-11': 60,
  'srv-12': 120,
  'srv-13': 45,
  'srv-14': 90,
  'srv-15': 60,
  'srv-16': 90,
  'srv-17': 90,
  'srv-18': 120,
  'srv-19': 120,
  'srv-20': 120,
  'srv-21': 45,
  'srv-22': 60,
  'srv-23': 60,
  'srv-24': 60,
  'srv-25': 60,
  'srv-26': 90,
  'srv-27': 90,
  'srv-28': 60,
};

function buildInitialCatalog(): ServiceCatalogItem[] {
  const items: ServiceCatalogItem[] = [
    {
      id: 'srv-01',
      name: 'Troca de Tomada ou Interruptor',
      category: 'Elétrica',
      description: 'Substituição de espelho, módulo de tomada 10A/20A ou interruptor simples/paralelo.',
      allowedPlans: ['basico', 'comfort', 'corporativo'],
    },
    {
      id: 'srv-02',
      name: 'Instalação de Luminária ou Pendente',
      category: 'Elétrica',
      description: 'Fixação e ligação elétrica segura de plafons, luminárias LED e pendentes decorativos.',
      allowedPlans: ['basico', 'comfort', 'corporativo'],
    },
    {
      id: 'srv-03',
      name: 'Troca de Chuveiro ou Resistência',
      category: 'Elétrica',
      description: 'Instalação de chuveiro elétrico ou substituição de resistência queimada com conectores adequados.',
      allowedPlans: ['basico', 'comfort', 'corporativo'],
    },
    {
      id: 'srv-04',
      name: 'Troca de Disjuntor no Quadro',
      category: 'Elétrica',
      description: 'Substituição de disjuntor termomagnético ou DR com verificação de aquecimento nos bornes.',
      allowedPlans: ['comfort', 'corporativo'],
    },
    {
      id: 'srv-05',
      name: 'Instalação de Sensor de Presença',
      category: 'Elétrica',
      description: 'Configuração e fixação de sensores de iluminação para corredores, garagens e áreas comuns.',
      allowedPlans: ['comfort', 'corporativo'],
    },
    {
      id: 'srv-06',
      name: 'Revisão Preventiva de Quadro Elétrico',
      category: 'Elétrica',
      description: 'Reaperto de conexões, identificação de circuitos e balanceamento de carga no QDC.',
      allowedPlans: ['corporativo'],
    },
    {
      id: 'srv-07',
      name: 'Reparo de Torneira ou Registro',
      category: 'Hidráulica',
      description: 'Troca de reparo/carrapeta para eliminar gotejamentos em torneiras e registros de pressão.',
      allowedPlans: ['basico', 'comfort', 'corporativo'],
    },
    {
      id: 'srv-08',
      name: 'Troca de Sifão e Engate Flexível',
      category: 'Hidráulica',
      description: 'Substituição de sifão sanfonado ou rígido e mangueira flexível em pias e lavatórios.',
      allowedPlans: ['basico', 'comfort', 'corporativo'],
    },
    {
      id: 'srv-09',
      name: 'Desentupimento de Pia ou Ralo',
      category: 'Hidráulica',
      description: 'Desobstrução mecânica leve em pias de cozinha, lavatórios e ralos internos.',
      allowedPlans: ['basico', 'comfort', 'corporativo'],
    },
    {
      id: 'srv-10',
      name: 'Reparo de Caixa Acoplada / Descarga',
      category: 'Hidráulica',
      description: 'Regulagem ou troca de mecanismo de entrada e saída d’água em vaso sanitário.',
      allowedPlans: ['comfort', 'corporativo'],
    },
    {
      id: 'srv-11',
      name: 'Instalação de Filtro ou Purificador',
      category: 'Hidráulica',
      description: 'Fixação na parede e conexão hidráulica com teste de estanqueidade.',
      allowedPlans: ['comfort', 'corporativo'],
    },
    {
      id: 'srv-12',
      name: 'Inspeção de Pressão e Caça-Vazamento',
      category: 'Hidráulica',
      description: 'Verificação acústica básica e teste de hidrômetro para identificar perdas na rede.',
      allowedPlans: ['corporativo'],
    },
    {
      id: 'srv-13',
      name: 'Limpeza de Filtro de Ar-Condicionado',
      category: 'Climatização',
      description: 'Lavagem técnica dos filtros e higienização superficial da carenagem da evaporadora.',
      allowedPlans: ['basico', 'comfort', 'corporativo'],
    },
    {
      id: 'srv-14',
      name: 'Higienização Completa de Split',
      category: 'Climatização',
      description: 'Limpeza de turbina, bandeja de condensado e serpentina com produto bactericida.',
      allowedPlans: ['comfort', 'corporativo'],
    },
    {
      id: 'srv-15',
      name: 'Desobstrução de Dreno de Ar-Condicionado',
      category: 'Climatização',
      description: 'Limpeza da linha de dreno para evitar retorno de água na parede interna.',
      allowedPlans: ['comfort', 'corporativo'],
    },
    {
      id: 'srv-16',
      name: 'Manutenção de Exaustor e Cortina de Ar',
      category: 'Climatização',
      description: 'Verificação elétrica, limpeza de pás e lubrificação de exaustores comerciais e coifas.',
      allowedPlans: ['corporativo'],
    },
    {
      id: 'srv-17',
      name: 'Retoque Pontual de Pintura Interna',
      category: 'Pintura',
      description: 'Correção localizada em pequenas áreas marcadas ou descascadas em paredes secas.',
      allowedPlans: ['basico', 'comfort', 'corporativo'],
    },
    {
      id: 'srv-18',
      name: 'Correção de Massa Corrida e Microtrinca',
      category: 'Pintura',
      description: 'Abertura leve, aplicação de massa corrida/acrílica e lixamento fino preparatório.',
      allowedPlans: ['comfort', 'corporativo'],
    },
    {
      id: 'srv-19',
      name: 'Pintura de Portas e Batentes',
      category: 'Pintura',
      description: 'Lixamento e aplicação de esmalte sintético ou base água em esquadrias internas.',
      allowedPlans: ['comfort', 'corporativo'],
    },
    {
      id: 'srv-20',
      name: 'Tratamento Antimofo em Parede Úmida',
      category: 'Pintura',
      description: 'Raspagem preventiva, aplicação de fundo preparador e tinta acrílica antimofo.',
      allowedPlans: ['corporativo'],
    },
    {
      id: 'srv-21',
      name: 'Ajuste de Dobradiças e Portas',
      category: 'Reparos Gerais',
      description: 'Alinhamento de portas de madeira ou alumínio e aperto de dobradiças frouxas.',
      allowedPlans: ['basico', 'comfort', 'corporativo'],
    },
    {
      id: 'srv-22',
      name: 'Instalação de Prateleiras e Suporte de TV',
      category: 'Reparos Gerais',
      description: 'Nivelamento a laser, furação com bucha adequada e fixação segura em alvenaria ou drywall.',
      allowedPlans: ['basico', 'comfort', 'corporativo'],
    },
    {
      id: 'srv-23',
      name: 'Troca de Fechadura e Maçaneta',
      category: 'Reparos Gerais',
      description: 'Substituição de conjunto de fechadura interna ou externa e ajuste de lingueta.',
      allowedPlans: ['comfort', 'corporativo'],
    },
    {
      id: 'srv-24',
      name: 'Vedação com Silicone em Box e Pia',
      category: 'Reparos Gerais',
      description: 'Remoção de vedante ressecado e aplicação de silicone antimofo em bancadas e vidros.',
      allowedPlans: ['comfort', 'corporativo'],
    },
    {
      id: 'srv-25',
      name: 'Fixação de Varal, Cortineiro ou Persiana',
      category: 'Reparos Gerais',
      description: 'Montagem e nivelamento de trilhos, varais de teto e persianas residenciais.',
      allowedPlans: ['basico', 'comfort', 'corporativo'],
    },
    {
      id: 'srv-26',
      name: 'Substituição Pontual de Rejunte',
      category: 'Reparos Gerais',
      description: 'Raspagem de rejunte comprometido e reaplicação impermeável em pisos e banheiros.',
      allowedPlans: ['comfort', 'corporativo'],
    },
    {
      id: 'srv-27',
      name: 'Inspeção Preventiva de Calhas e Rufos',
      category: 'Reparos Gerais',
      description: 'Limpeza superficial de folhas e verificação de pontos de vedação no telhado.',
      allowedPlans: ['corporativo'],
    },
    {
      id: 'srv-28',
      name: 'Manutenção de Mola Hidráulica de Porta',
      category: 'Reparos Gerais',
      description: 'Regulagem de velocidade de fechamento e fixação de molas aéreas comerciais.',
      allowedPlans: ['corporativo'],
    },
  ];
  return items.map((item) => ({
    ...item,
    durationMinutes: INITIAL_CATALOG_DURATIONS[item.id] ?? DEFAULT_SERVICE_DURATION_MINUTES,
  }));
}

async function buildInitialDatabase(): Promise<LocalDatabaseSchema> {
  const now = new Date();
  const nowIso = now.toISOString();

  const adminCred = await hashPasswordAsync('123456');
  const employeeCred = await hashPasswordAsync('123456');

  const adminUser: StoredUser = {
    id: 'usr-admin-1',
    name: 'Administração Fabik Premium 1',
    email: 'fabikreformas@gmail.com',
    whatsapp: '31988384631',
    address: 'Sede Administrativa Fabik Premium',
    role: 'admin',
    adminLevel: 'master',
    directorSlot: 1,
    directorSlotStatus: 'active',
    status: 'Assinante Ativo',
    documentType: 'CNPJ',
    documentNumber: '53.849.339/0001-23',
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
    createdAt: nowIso,
    passwordHash: adminCred.hash,
    passwordSalt: adminCred.salt,
  };

  const directorUser2: StoredUser = {
    id: 'usr-director-2',
    name: '2º Diretor (Vaga Disponível)',
    email: '',
    whatsapp: '',
    address: '',
    role: 'admin',
    adminLevel: 'master',
    directorSlot: 2,
    directorSlotStatus: 'cancelled',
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
    createdAt: nowIso,
    passwordHash: '',
    passwordSalt: '',
  };

  const employeeUser: StoredUser = {
    id: 'usr-emp-1',
    name: 'Kevin Cue Fernandes',
    email: 'fabikreformas.brasil@gmail.com',
    whatsapp: '31988384631',
    address: 'Base Técnica Fabik Premium',
    role: 'employee',
    specialty: 'Elétrica, Hidráulica e Vistorias',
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
    createdAt: nowIso,
    passwordHash: employeeCred.hash,
    passwordSalt: employeeCred.salt,
  };

  return {
    protocolCounter: 0,
    planPricingConfig: {
      ...clonePlanPricingConfig(DEFAULT_PLAN_PRICING_CONFIG),
      clientVaultMonthlyCorrectionRate: 1.0,
      supportWhatsapp: SUPPORT_WHATSAPP_NUMBER,
      supportPhone: '(31) 98838-4631',
      updatedAt: nowIso,
    },
    users: [adminUser, directorUser2, employeeUser],
    inspections: [],
    appointments: [],
    catalog: buildInitialCatalog(),
    materialCatalog: buildInitialMaterialCatalog().map((m) => ({
      ...m,
      quantity: m.quantity ?? 1,
    })),
    materialCategories: [...DEFAULT_MATERIAL_CATEGORIES],
    toolCatalog: buildInitialToolCatalog(),
    toolCategories: [...DEFAULT_TOOL_CATEGORIES],
    toolNotes: [],
    employeeMaterialNotes: [],
    serviceRequests: [],
    materialExpenses: [],
    invoices: [],
    notifications: [],
    reviews: [],
    adminReports: [],
    cancellationLogs: [],
    unregisteredLeads: [],
  };
}

function saveDb(db: LocalDatabaseSchema): void {
  try {
    localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
  } catch {
    try {
      db.notifications = db.notifications.slice(0, 25);
      localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
    } catch {
      throw new Error(
        'Limite de armazenamento local atingido. Remova algumas fotos antigas ou reduza o número de anexos.',
      );
    }
  }
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/data:([^;]+)/i);
    const mimeType = mimeMatch?.[1] || 'image/jpeg';
    if (/;base64/i.test(header)) {
      const binary = atob(body);
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type: mimeType });
    }
    return new Blob([decodeURIComponent(body)], { type: mimeType });
  } catch {
    return null;
  }
}

async function offloadLegacyPhotoToIdb(photo: string): Promise<string | null> {
  if (typeof photo !== 'string' || !photo.startsWith('data:image/') || photo.length <= 1024) {
    return null;
  }
  const blob = dataUrlToBlob(photo);
  if (!blob) return null;
  const mediaId = randomId('insp-photo');
  try {
    return await saveMediaBlob(mediaId, blob);
  } catch {
    return null;
  }
}

async function loadDb(): Promise<LocalDatabaseSchema> {
  const raw = localStorage.getItem(DB_STORAGE_KEY);
  if (raw) {
    let parsed: LocalDatabaseSchema | null = null;
    try {
      const candidate = JSON.parse(raw) as LocalDatabaseSchema;
      if (
        candidate &&
        typeof candidate === 'object' &&
        Array.isArray(candidate.users) &&
        Array.isArray(candidate.inspections) &&
        Array.isArray(candidate.appointments) &&
        Array.isArray(candidate.serviceRequests) &&
        Array.isArray(candidate.invoices) &&
        Array.isArray(candidate.notifications)
      ) {
        parsed = candidate;
      }
    } catch {
      parsed = null;
    }

    if (parsed) {
      let migrated = false;
      for (const insp of parsed.inspections) {
        if ((insp.category as string) === 'Vistoria Final') {
          insp.category = 'Vistoria de Serviço';
          migrated = true;
        }
      }
      for (const apt of parsed.appointments) {
        if ((apt.type as string) === 'Vistoria Final') {
          apt.type = apt.inspectionId ? 'Vistoria de Serviço' : 'Serviço Normal';
          migrated = true;
        }
      }
      if (!parsed.planPricingConfig) {
        parsed.planPricingConfig = {
          ...clonePlanPricingConfig(DEFAULT_PLAN_PRICING_CONFIG),
          clientVaultMonthlyCorrectionRate: 1.0,
          supportWhatsapp: SUPPORT_WHATSAPP_NUMBER,
          supportPhone: '(31) 98838-4631',
          updatedAt: new Date().toISOString(),
        };
        migrated = true;
      } else {
        if (!Array.isArray(parsed.planPricingConfig.roomItems) || parsed.planPricingConfig.roomItems.length === 0) {
          parsed.planPricingConfig = {
            ...clonePlanPricingConfig(parsed.planPricingConfig),
            clientVaultMonthlyCorrectionRate:
              parsed.planPricingConfig.clientVaultMonthlyCorrectionRate ?? 1.0,
            supportWhatsapp: parsed.planPricingConfig.supportWhatsapp ?? SUPPORT_WHATSAPP_NUMBER,
            supportPhone: parsed.planPricingConfig.supportPhone ?? '(31) 98838-4631',
          };
          migrated = true;
        }
        if (parsed.planPricingConfig.clientVaultMonthlyCorrectionRate === undefined) {
          parsed.planPricingConfig.clientVaultMonthlyCorrectionRate = 1.0;
          migrated = true;
        }
        if (!parsed.planPricingConfig.supportWhatsapp) {
          parsed.planPricingConfig.supportWhatsapp = SUPPORT_WHATSAPP_NUMBER;
          migrated = true;
        }
        if (!parsed.planPricingConfig.supportPhone) {
          parsed.planPricingConfig.supportPhone = '(31) 98838-4631';
          migrated = true;
        }
      }
      if (!Array.isArray(parsed.materialCatalog) || parsed.materialCatalog.length === 0) {
        parsed.materialCatalog = buildInitialMaterialCatalog();
        migrated = true;
      }
      if (!Array.isArray(parsed.materialCategories) || parsed.materialCategories.length === 0) {
        const extraFromItems = (parsed.materialCatalog ?? [])
          .map((m) => m.category)
          .filter(Boolean);
        parsed.materialCategories = Array.from(
          new Set([...DEFAULT_MATERIAL_CATEGORIES, ...extraFromItems]),
        );
        migrated = true;
      }
      if (!Array.isArray(parsed.toolCatalog) || parsed.toolCatalog.length === 0) {
        parsed.toolCatalog = buildInitialToolCatalog();
        migrated = true;
      } else {
        const disposablesInTools = parsed.toolCatalog.filter(
          (t) =>
            t.itemKind === 'descartavel' || t.category === 'Descartáveis de Ferramentas',
        );
        if (disposablesInTools.length > 0) {
          const existingMatNames = new Set(
            parsed.materialCatalog.map((m) => m.name.trim().toLowerCase()),
          );
          for (const dt of disposablesInTools) {
            if (!existingMatNames.has(dt.name.trim().toLowerCase())) {
              parsed.materialCatalog.push({
                id: randomId('mcat'),
                name: dt.name,
                unit: dt.unit,
                quantity: dt.quantity,
                unitPrice: dt.unitPrice,
                category: 'Descartáveis de Ferramentas',
              });
              existingMatNames.add(dt.name.trim().toLowerCase());
            }
          }
          parsed.toolCatalog = parsed.toolCatalog.filter(
            (t) =>
              t.itemKind !== 'descartavel' && t.category !== 'Descartáveis de Ferramentas',
          );
          migrated = true;
        }
      }
      if (!parsed.materialCategories.includes('Descartáveis de Ferramentas')) {
        parsed.materialCategories = [
          ...parsed.materialCategories,
          'Descartáveis de Ferramentas',
        ];
        const existingMatNames = new Set(
          parsed.materialCatalog.map((m) => m.name.trim().toLowerCase()),
        );
        const seedDisposables = buildInitialMaterialCatalog().filter(
          (m) =>
            m.category === 'Descartáveis de Ferramentas' &&
            !existingMatNames.has(m.name.trim().toLowerCase()),
        );
        if (seedDisposables.length > 0) {
          parsed.materialCatalog = [...parsed.materialCatalog, ...seedDisposables];
        }
        migrated = true;
      }
      if (!Array.isArray(parsed.toolCategories) || parsed.toolCategories.length === 0) {
        const extraToolCats = (parsed.toolCatalog ?? [])
          .map((t) => t.category)
          .filter(Boolean);
        parsed.toolCategories = Array.from(
          new Set([...DEFAULT_TOOL_CATEGORIES, ...extraToolCats]),
        );
        migrated = true;
      } else if (parsed.toolCategories.includes('Descartáveis de Ferramentas')) {
        parsed.toolCategories = parsed.toolCategories.filter(
          (c) => c !== 'Descartáveis de Ferramentas',
        );
        migrated = true;
      }
      if (!Array.isArray(parsed.toolNotes)) {
        parsed.toolNotes = [];
        migrated = true;
      } else {
        for (const tn of parsed.toolNotes) {
          const total = Number(
            tn.items
              .reduce((s, i) => s + Number(i.quantity || 0) * Number(i.unitPrice || 0), 0)
              .toFixed(2),
          );
          if (tn.totalAmount === undefined) {
            tn.totalAmount = total;
            migrated = true;
          }
          if (!tn.financialDecision) {
            if (tn.status === 'Devolvida ao Almoxarifado') {
              tn.financialDecision = 'returned';
              tn.chargedAmount = 0;
            } else if (tn.status === 'Consumo Descartável (Sem Devolução)') {
              tn.financialDecision = 'pending_admin';
              tn.chargedAmount = tn.totalAmount;
            } else {
              tn.financialDecision = 'must_return';
              tn.chargedAmount = tn.totalAmount;
            }
            migrated = true;
          }
        }
      }
      if (!Array.isArray(parsed.adminReports)) {
        parsed.adminReports = [];
        migrated = true;
      }
      if (!Array.isArray(parsed.employeeMaterialNotes)) {
        parsed.employeeMaterialNotes = [];
        migrated = true;
      } else {
        for (const mn of parsed.employeeMaterialNotes) {
          if (!mn.usageScope) {
            mn.usageScope = mn.clientId ? 'Cliente / Obra' : 'Uso Geral / Interno';
            migrated = true;
          }
          if (!mn.financialDecision) {
            mn.financialDecision =
              mn.status === 'Concluída e Assinada'
                ? 'no_charge_authorized'
                : 'pending_admin';
            mn.chargedAmount =
              mn.financialDecision === 'no_charge_authorized' ? 0 : mn.totalAmount;
            migrated = true;
          }
        }
      }
      for (const u of parsed.users) {
        if ((u.status as string) === 'Interessado / Em Vistoria') {
          const hasInitial =
            parsed.inspections.some(
              (i) => i.clientId === u.id && i.category === 'Vistoria Inicial',
            ) ||
            parsed.appointments.some(
              (a) =>
                a.clientId === u.id &&
                a.type === 'Vistoria Inicial' &&
                a.status !== 'Cancelado',
            );
          u.status = hasInitial ? 'Em Vistoria' : 'Interessado';
          migrated = true;
        }
        if (u.role === 'client') {
          if (u.clientVaultBalance === undefined && u.bonusVaultBalance === undefined) {
            const totalCb = Number(u.cashbackBalance || 0);
            if (totalCb > 0) {
              u.clientVaultBalance = Number(((totalCb * 2) / 3).toFixed(2));
              u.bonusVaultBalance = Number((totalCb - u.clientVaultBalance).toFixed(2));
            } else {
              u.clientVaultBalance = 0;
              u.bonusVaultBalance = 0;
            }
            if (u.monthlyCashback > 0 && u.cashbackClientMonthlyContribution === undefined) {
              u.cashbackClientMonthlyContribution = Number(((u.monthlyCashback * 2) / 3).toFixed(2));
              u.cashbackBonusMonthly = Number((u.monthlyCashback - u.cashbackClientMonthlyContribution).toFixed(2));
            }
            migrated = true;
          }
          if (!u.nextCycleDate && u.planTier) {
            u.nextCycleDate = addDaysIso(formatIsoDateLocal(new Date()), 10);
            migrated = true;
          }
          if (!u.nextRenewalDate && u.planTier && u.fidelityMonths) {
            u.nextRenewalDate = addDaysIso(
              u.fidelityStartDate || formatIsoDateLocal(new Date()),
              u.fidelityMonths * 30,
            );
            migrated = true;
          }
        }
        if (
          u.role === 'client' &&
          (u.status === 'Assinante Ativo' || u.status === 'Cancelamento Solicitado') &&
          u.creditsActive === undefined
        ) {
          const hasUnpaidFirst = parsed.invoices.some(
            (inv) =>
              inv.clientId === u.id &&
              inv.isFirstMonthDiscount &&
              inv.status !== 'Pago',
          );
          const hasAnyPaid = parsed.invoices.some(
            (inv) => inv.clientId === u.id && inv.status === 'Pago',
          );
          u.creditsActive = hasAnyPaid || !hasUnpaidFirst;
          migrated = true;
        }
        if (syncClientCycleAndCredits(parsed, u)) {
          migrated = true;
        }
        if (
          u.role === 'client' &&
          (u.status === 'Assinante Ativo' || u.status === 'Cancelamento Solicitado') &&
          u.planTier &&
          (!Array.isArray(u.contracts) || u.contracts.length === 0)
        ) {
          const inspMatch = parsed.inspections.find(
            (i) => i.clientId === u.id && i.category === 'Vistoria Inicial' && i.proposal,
          );
          const seedPromo = clonePromoDiscount(
            u.promoDiscountConfig ??
              inspMatch?.proposalPromoDiscount ??
              parsed.planPricingConfig?.promoDiscount ??
              DEFAULT_PROMO_DISCOUNT,
          );
          const firstPromo = calculateMonthDiscountedPrice(u.monthlyPrice, 1, seedPromo);
          u.contracts = [
            {
              contractId: `CTR-${new Date(u.createdAt || Date.now()).getFullYear()}-001`,
              createdAt: u.fidelityStartDate
                ? `${u.fidelityStartDate}T12:00:00.000Z`
                : u.createdAt,
              signedAt: u.fidelityStartDate
                ? `${u.fidelityStartDate}T12:00:00.000Z`
                : u.createdAt,
              status: 'Assinado - Ativo',
              personType:
                u.personType ?? (u.documentType === 'CNPJ' ? 'PJ' : 'PF'),
              clientName: u.name,
              clientEmail: u.email,
              clientPhone: u.whatsapp,
              cpf:
                u.cpf ||
                (u.documentType === 'CPF' ? u.documentNumber || '' : '') ||
                'Não informado',
              cnpj: u.cnpj || (u.documentType === 'CNPJ' ? u.documentNumber || undefined : undefined),
              companyName: u.companyName,
              companyAddress: u.companyAddress,
              serviceAddress: inspMatch?.clientAddress || u.address,
              inspectionProtocol: inspMatch?.protocol,
              inspectionNotes: inspMatch?.proposalNotes,
              planTier: u.planTier,
              planLabel: getConfiguredPlanName(u.planTier, parsed.planPricingConfig),
              planModality: u.planModality ?? 'Standard',
              fidelityMonths: u.fidelityMonths ?? 12,
              monthlyPrice: u.monthlyPrice,
              firstMonthPrice: firstPromo.hasDiscount ? firstPromo.finalPrice : undefined,
              promoSummary:
                seedPromo.durationMonths > 0
                  ? formatPromoSummaryText(seedPromo)
                  : undefined,
              servicesLimit: u.servicesLimitMonth,
              emergenciesLimit: u.emergenciesLimitMonth,
              plusClientMonthly: u.cashbackClientMonthlyContribution,
              plusBonusMonthly: u.cashbackBonusMonthly,
              correctionRate:
                parsed.planPricingConfig?.clientVaultMonthlyCorrectionRate ?? 1.0,
            },
          ];
          migrated = true;
        }
      }
      for (const inv of parsed.invoices) {
        if (inv.status === 'Pago' && inv.creditsGrantedForInvoice === undefined) {
          inv.creditsGrantedForInvoice = true;
          inv.cashbackCredited = true;
          migrated = true;
        }
      }
      const adminUsers = parsed.users.filter((u) => u.role === 'admin');
      let slot1 = adminUsers.find((u) => u.directorSlot === 1);
      if (!slot1) {
        slot1 =
          adminUsers.find((u) => u.id === 'usr-admin-1') ??
          adminUsers.find((u) => u.adminLevel === 'master') ??
          adminUsers[0];
        if (slot1) {
          slot1.adminLevel = 'master';
          slot1.directorSlot = 1;
          slot1.directorSlotStatus = 'active';
          migrated = true;
        }
      } else if (slot1.directorSlotStatus !== 'active' || slot1.adminLevel !== 'master') {
        slot1.adminLevel = 'master';
        slot1.directorSlotStatus = 'active';
        migrated = true;
      }

      let slot2 = adminUsers.find((u) => u.directorSlot === 2 && u.id !== slot1?.id);
      if (!slot2) {
        slot2 = adminUsers.find(
          (u) => u.id !== slot1?.id && (u.id === 'usr-director-2' || u.adminLevel === 'master'),
        );
        if (slot2) {
          slot2.adminLevel = 'master';
          slot2.directorSlot = 2;
          slot2.directorSlotStatus = slot2.directorSlotStatus ?? 'active';
          migrated = true;
        } else {
          slot2 = {
            id: 'usr-director-2',
            name: '2º Diretor (Vaga Disponível)',
            email: '',
            whatsapp: '',
            address: '',
            role: 'admin',
            adminLevel: 'master',
            directorSlot: 2,
            directorSlotStatus: 'cancelled',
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
            passwordHash: '',
            passwordSalt: '',
          };
          parsed.users.push(slot2);
          migrated = true;
        }
      }

      for (const adm of parsed.users) {
        if (adm.role === 'admin' && adm.id !== slot1?.id && adm.id !== slot2?.id) {
          if (adm.adminLevel === 'master' || adm.directorSlot) {
            adm.adminLevel = 'standard';
            delete adm.directorSlot;
            delete adm.directorSlotStatus;
            migrated = true;
          }
          if (!Array.isArray(adm.allowedAreas)) {
            adm.allowedAreas = ['overview'];
            migrated = true;
          }
          if (!Array.isArray(adm.allowedServices)) {
            adm.allowedServices = [];
            migrated = true;
          }
        }
      }
      for (const catItem of parsed.catalog ?? []) {
        if (!catItem.durationMinutes || catItem.durationMinutes <= 0) {
          catItem.durationMinutes =
            INITIAL_CATALOG_DURATIONS[catItem.id] ?? DEFAULT_SERVICE_DURATION_MINUTES;
          migrated = true;
        }
      }
      for (const sReq of parsed.serviceRequests ?? []) {
        if (!sReq.durationMinutes || sReq.durationMinutes <= 0) {
          const catMatchItem = (parsed.catalog ?? []).find((c) => c.id === sReq.serviceId);
          sReq.durationMinutes =
            catMatchItem?.durationMinutes ?? DEFAULT_SERVICE_DURATION_MINUTES;
          migrated = true;
        }
      }
      for (const aptItem of parsed.appointments ?? []) {
        if (!aptItem.durationMinutes || aptItem.durationMinutes <= 0) {
          const linkedReq = aptItem.serviceRequestId
            ? (parsed.serviceRequests ?? []).find((r) => r.id === aptItem.serviceRequestId)
            : undefined;
          aptItem.durationMinutes =
            linkedReq?.durationMinutes ?? DEFAULT_SERVICE_DURATION_MINUTES;
          migrated = true;
        }
      }
      for (const insp of parsed.inspections) {
        if (
          insp.assignedEmployeeIds &&
          insp.assignedEmployeeIds.length > 0 &&
          (!insp.assignedEmployeePhones ||
            insp.assignedEmployeePhones.length !== insp.assignedEmployeeIds.length)
        ) {
          insp.assignedEmployeePhones = insp.assignedEmployeeIds.map(
            (id) => parsed.users.find((u) => u.id === id)?.whatsapp || '',
          );
          migrated = true;
        }
        if (
          insp.id === 'insp-1' &&
          insp.status === 'Assinada' &&
          insp.signature &&
          !insp.adminSignature
        ) {
          const adminUser = parsed.users.find((u) => u.role === 'admin');
          if (adminUser) {
            insp.adminSignature = {
              mode: 'type',
              data: adminUser.name,
              signerName: adminUser.name,
              signedAt: insp.signature.signedAt,
            };
            migrated = true;
          }
        }
        if (
          insp.employeeSignature &&
          !insp.signature &&
          insp.status === 'Em Preenchimento'
        ) {
          insp.status = 'Aguardando Assinatura';
          migrated = true;
        }
        if (insp.id === 'insp-2' && insp.employeeSignature) {
          const linkedSeedApt = parsed.appointments.find(
            (a) => a.id === insp.appointmentId || a.inspectionId === insp.id,
          );
          if (
            linkedSeedApt &&
            (!linkedSeedApt.arrivalEmployeeSignature || !linkedSeedApt.arrivalClientSignature)
          ) {
            const empUser = parsed.users.find((u) => u.id === insp.assignedEmployeeIds?.[0]);
            const clientUser = parsed.users.find((u) => u.id === insp.clientId);
            const arrivedTs = insp.arrivedAt || insp.employeeSignature.signedAt;
            const enteredTs = insp.enteredAt || insp.employeeSignature.signedAt;
            linkedSeedApt.arrivalPending = false;
            linkedSeedApt.arrivalRequestedAt = linkedSeedApt.arrivalRequestedAt || arrivedTs;
            linkedSeedApt.startedAt = linkedSeedApt.startedAt || enteredTs;
            if (linkedSeedApt.status === 'Agendado') {
              linkedSeedApt.status = 'Em Andamento';
            }
            if (!linkedSeedApt.arrivalEmployeeSignature) {
              linkedSeedApt.arrivalEmployeeSignature = {
                mode: 'type',
                data: empUser?.name || insp.employeeSignature.signerName,
                signerName: empUser?.name || insp.employeeSignature.signerName,
                signedAt: arrivedTs,
              };
            }
            if (!linkedSeedApt.arrivalClientSignature) {
              linkedSeedApt.arrivalClientSignature = {
                mode: 'type',
                data: clientUser?.name || insp.clientName,
                signerName: clientUser?.name || insp.clientName,
                signedAt: enteredTs,
              };
            }
            migrated = true;
          }
        }
        if (Array.isArray(insp.rooms)) {
          for (const room of insp.rooms) {
            if (Array.isArray(room.photos)) {
              for (let idx = 0; idx < room.photos.length; idx++) {
                const ref = await offloadLegacyPhotoToIdb(room.photos[idx]);
                if (ref) {
                  room.photos[idx] = ref;
                  migrated = true;
                }
              }
            }
            if (Array.isArray(room.beforePhotos)) {
              for (let idx = 0; idx < room.beforePhotos.length; idx++) {
                const ref = await offloadLegacyPhotoToIdb(room.beforePhotos[idx]);
                if (ref) {
                  room.beforePhotos[idx] = ref;
                  migrated = true;
                }
              }
            }
            if (Array.isArray(room.afterPhotos)) {
              for (let idx = 0; idx < room.afterPhotos.length; idx++) {
                const ref = await offloadLegacyPhotoToIdb(room.afterPhotos[idx]);
                if (ref) {
                  room.afterPhotos[idx] = ref;
                  migrated = true;
                }
              }
            }
          }
        }
      }
      for (const apt of parsed.appointments) {
        if (
          apt.assignedEmployeeIds &&
          apt.assignedEmployeeIds.length > 0 &&
          (!apt.assignedEmployeePhones ||
            apt.assignedEmployeePhones.length !== apt.assignedEmployeeIds.length)
        ) {
          apt.assignedEmployeePhones = apt.assignedEmployeeIds.map(
            (id) => parsed.users.find((u) => u.id === id)?.whatsapp || '',
          );
          migrated = true;
        }
      }
      for (const req of parsed.serviceRequests) {
        if (req.id === 'req-1' && !req.roomName) {
          req.roomId = 'rm-101';
          req.roomName = 'Cozinha Principal';
          migrated = true;
        }
        if (req.id === 'req-2' && (!req.roomName || req.roomName === 'Suíte')) {
          req.roomId = 'count-bedrooms-1';
          req.roomName = 'Quarto 1';
          migrated = true;
        }
        if (!req.cycleMonth) {
          req.cycleMonth = req.createdAt.slice(0, 7);
          migrated = true;
        }
      }
      if (!Array.isArray(parsed.reviews)) {
        parsed.reviews = [];
        migrated = true;
      } else {
        const cleanedReviews = parsed.reviews
          .filter(
            (r) =>
              r.clientId !== 'usr-client-estela' &&
              !r.clientName.toLowerCase().includes('estela'),
          )
          .map((r) => {
            if ((r.likedByUserIds || []).includes('usr-client-estela')) {
              migrated = true;
              return {
                ...r,
                likedByUserIds: (r.likedByUserIds || []).filter(
                  (id) => id !== 'usr-client-estela',
                ),
              };
            }
            return r;
          });
        if (cleanedReviews.length !== parsed.reviews.length) {
          migrated = true;
        }
        parsed.reviews = cleanedReviews;
      }
      for (const exp of parsed.materialExpenses ?? []) {
        if (
          exp.billingMode === 'plus_vault_plus_parcel_cashback' &&
          exp.status === 'Desconto Programado no Cashback' &&
          (exp.cashbackShortfallRemaining ?? 0) > 0
        ) {
          const expClient = (parsed.users ?? []).find(
            (u) => u.id === exp.clientId && u.role === 'client',
          );
          if (expClient && syncScheduledCashbackBreakdownOnInvoices(parsed, expClient, exp)) {
            migrated = true;
          }
        }
      }
      if (migrated) {
        try {
          saveDb(parsed);
        } catch {
          // Keep parsed data in memory rather than wiping the user's database
        }
      }
      return parsed;
    }
  }
  const initial = await buildInitialDatabase();
  saveDb(initial);
  return initial;
}

function syncExpiredEmployeeArrivals(
  db: LocalDatabaseSchema,
  nowMs: number = Date.now(),
): boolean {
  let changed = false;
  const nowIso = new Date(nowMs).toISOString();
  const autoActorName = 'Cancelamento Automático (+15 min sem chegada)';

  for (const apt of db.appointments) {
    if (apt.status !== 'Agendado' || apt.clientOutOfPlan || isCustomFreeAppointment(apt)) continue;

    const linkedReq = apt.serviceRequestId
      ? db.serviceRequests.find((r) => r.id === apt.serviceRequestId)
      : db.serviceRequests.find((r) => r.appointmentId === apt.id);

    const employeeConfirmed =
      Boolean(apt.arrivalCheckinEmployeeSignature && apt.arrivalCheckinPhoto) ||
      Boolean(apt.arrivalPending) ||
      Boolean(apt.arrivalEmployeeSignature) ||
      Boolean(apt.arrivalClientSignature) ||
      Boolean(linkedReq?.arrivalCheckinEmployeeSignature && linkedReq?.arrivalCheckinPhoto) ||
      Boolean(linkedReq?.arrivalPending) ||
      Boolean(linkedReq?.arrivalEmployeeSignature) ||
      Boolean(linkedReq?.arrivalClientSignature);

    if (employeeConfirmed) continue;

    const arrWin = getEmployeeArrivalWindowInfo(apt.date, apt.time, nowMs);
    if (arrWin.phase !== 'expired') continue;

    const scheduleText =
      apt.date && apt.time
        ? `${apt.date.split('-').reverse().join('/')} às ${apt.time}`
        : 'horário agendado';
    const reason = `Cancelamento automático: o funcionário não confirmou a chegada no local dentro da janela permitida (${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} min antes até ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} min depois do horário agendado · ${arrWin.windowStartFormatted} às ${arrWin.windowEndFormatted}).`;

    apt.status = 'Cancelado';
    apt.arrivalPending = false;
    apt.cancelledAt = nowIso;
    apt.cancelledByRole = 'employee';
    apt.cancelledByName = autoActorName;
    apt.cancellationEmployeeNoShow = true;
    apt.cancellationReason = reason;
    apt.creditForfeited = false;

    const client = db.users.find((u) => u.id === apt.clientId);
    let creditRefunded = false;

    if (linkedReq && linkedReq.status !== 'Cancelado') {
      linkedReq.status = 'Cancelado';
      linkedReq.cancellationPending = false;
      linkedReq.arrivalPending = false;
      linkedReq.scheduledDate = linkedReq.scheduledDate || apt.date;
      linkedReq.scheduledTime = linkedReq.scheduledTime || apt.time;
      linkedReq.cancelledAt = nowIso;
      linkedReq.cancelledByRole = 'employee';
      linkedReq.cancelledByName = autoActorName;
      linkedReq.cancellationEmployeeNoShow = true;
      linkedReq.cancellationReason = reason;
      linkedReq.creditForfeited = false;

      if (client && !linkedReq.skipCreditDeduction) {
        if (linkedReq.urgency === 'Emergência') {
          client.emergenciesUsedMonth = Math.max(0, client.emergenciesUsedMonth - 1);
        } else {
          client.servicesUsedMonth = Math.max(0, client.servicesUsedMonth - 1);
        }
        creditRefunded = true;
      }
      linkedReq.creditRefunded = creditRefunded;
    } else if (client && apt.creditDeducted) {
      if (apt.type === 'Chamado de Emergência') {
        client.emergenciesUsedMonth = Math.max(0, client.emergenciesUsedMonth - 1);
      } else {
        client.servicesUsedMonth = Math.max(0, client.servicesUsedMonth - 1);
      }
      apt.creditDeducted = false;
      creditRefunded = true;
    }

    apt.creditRefunded = creditRefunded;

    const targetInspId = linkedReq?.inspectionId || apt.inspectionId;
    const inspIdx = db.inspections.findIndex(
      (i) =>
        (targetInspId
          ? i.id === targetInspId
          : linkedReq
            ? i.serviceRequestId === linkedReq.id
            : i.appointmentId === apt.id) &&
        !i.employeeSignature &&
        !i.signature &&
        !i.adminSignature,
    );
    let removedInspCategory: InspectionCategory | null = null;
    if (inspIdx !== -1) {
      const removedInsp = db.inspections[inspIdx];
      removedInspCategory = removedInsp.category;
      apt.protocol = apt.protocol || removedInsp.protocol;
      db.inspections.splice(inspIdx, 1);
      apt.inspectionId = undefined;
      if (linkedReq) linkedReq.inspectionId = undefined;
    }

    if (
      removedInspCategory === 'Vistoria Inicial' &&
      client &&
      client.status === 'Em Vistoria' &&
      !db.inspections.some(
        (i) => i.clientId === client.id && i.category === 'Vistoria Inicial',
      ) &&
      !db.appointments.some(
        (a) =>
          a.clientId === client.id &&
          a.type === 'Vistoria Inicial' &&
          (a.status === 'Agendado' || a.status === 'Em Andamento'),
      )
    ) {
      client.status = 'Interessado';
    }

    const label = linkedReq
      ? `${linkedReq.serviceName}${linkedReq.roomName ? ` (${linkedReq.roomName})` : ''}`
      : apt.title;

    addNotification(db, {
      userId: apt.clientId,
      title: 'Atendimento Cancelado Automaticamente (Prazo de Chegada Expirado)',
      message: `O atendimento "${label}" (${scheduleText}) foi cancelado automaticamente porque o funcionário não confirmou a chegada até ${arrWin.windowEndFormatted} (15 min após o horário).${creditRefunded ? ' Seu crédito foi devolvido e você pode renovar o agendamento.' : ' Você pode solicitar um novo agendamento.'}`,
      level: 'warning',
      relatedTab: linkedReq ? 'requests' : 'agenda',
    });

    addNotification(db, {
      userId: 'admin',
      title: `Cancelado Automaticamente (+15 min sem Chegada) · ${apt.clientName}`,
      message: `"${label}" (${scheduleText}) foi cancelado automaticamente porque o funcionário não confirmou chegada entre ${arrWin.windowStartFormatted} e ${arrWin.windowEndFormatted}.`,
      level: 'urgent',
      relatedTab: 'agenda',
    });

    const empIds = Array.from(
      new Set([
        ...(linkedReq?.assignedEmployeeIds ?? []),
        ...(apt.assignedEmployeeIds ?? []),
      ]),
    );
    for (const empId of empIds) {
      addNotification(db, {
        userId: empId,
        title: 'Atendimento Cancelado (Prazo de Chegada Encerrado)',
        message: `"${label}" (${scheduleText}) foi cancelado automaticamente pois a chegada não foi confirmada entre ${arrWin.windowStartFormatted} e ${arrWin.windowEndFormatted}.`,
        level: 'warning',
        relatedTab: 'agenda',
      });
    }

    changed = true;
  }

  for (const sReq of db.serviceRequests) {
    if (sReq.status !== 'Agendado') continue;
    const hasLinkedApt = db.appointments.some(
      (a) => a.id === sReq.appointmentId || a.serviceRequestId === sReq.id,
    );
    if (hasLinkedApt) continue;
    if (
      (sReq.arrivalCheckinEmployeeSignature && sReq.arrivalCheckinPhoto) ||
      sReq.arrivalPending ||
      sReq.arrivalEmployeeSignature ||
      sReq.arrivalClientSignature
    ) {
      continue;
    }
    const arrWin = getEmployeeArrivalWindowInfo(
      sReq.scheduledDate,
      sReq.scheduledTime,
      nowMs,
    );
    if (arrWin.phase !== 'expired') continue;

    const scheduleText =
      sReq.scheduledDate && sReq.scheduledTime
        ? `${sReq.scheduledDate.split('-').reverse().join('/')} às ${sReq.scheduledTime}`
        : 'horário agendado';
    const reason = `Cancelamento automático: o funcionário não confirmou a chegada no local dentro da janela permitida (${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} min antes até ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} min depois do horário agendado · ${arrWin.windowStartFormatted} às ${arrWin.windowEndFormatted}).`;

    sReq.status = 'Cancelado';
    sReq.cancellationPending = false;
    sReq.arrivalPending = false;
    sReq.cancelledAt = nowIso;
    sReq.cancelledByRole = 'employee';
    sReq.cancelledByName = autoActorName;
    sReq.cancellationEmployeeNoShow = true;
    sReq.cancellationReason = reason;
    sReq.creditForfeited = false;

    const client = db.users.find((u) => u.id === sReq.clientId);
    let creditRefunded = false;
    if (client && !sReq.skipCreditDeduction) {
      if (sReq.urgency === 'Emergência') {
        client.emergenciesUsedMonth = Math.max(0, client.emergenciesUsedMonth - 1);
      } else {
        client.servicesUsedMonth = Math.max(0, client.servicesUsedMonth - 1);
      }
      creditRefunded = true;
    }
    sReq.creditRefunded = creditRefunded;

    const label = `${sReq.serviceName}${sReq.roomName ? ` (${sReq.roomName})` : ''}`;
    addNotification(db, {
      userId: sReq.clientId,
      title: 'Atendimento Cancelado Automaticamente (Prazo de Chegada Expirado)',
      message: `O atendimento "${label}" (${scheduleText}) foi cancelado automaticamente porque o funcionário não confirmou a chegada até ${arrWin.windowEndFormatted}.${creditRefunded ? ' Seu crédito foi devolvido.' : ''}`,
      level: 'warning',
      relatedTab: 'requests',
    });

    changed = true;
  }

  return changed;
}

function syncUpcomingNotifications(db: LocalDatabaseSchema): void {
  const now = Date.now();
  let changed = syncExpiredEmployeeArrivals(db, now);

  for (const apt of db.appointments) {
    if (apt.status !== 'Agendado' || apt.clientOutOfPlan) continue;
    const aptDt = new Date(`${apt.date}T${apt.time}:00`);
    if (Number.isNaN(aptDt.getTime())) continue;
    const diffMinutes = (aptDt.getTime() - now) / 60000;
    if (diffMinutes >= -5 && diffMinutes <= 90) {
      const adminNotifId = `notif-1h30-admin-${apt.id}`;
      const empNotifId = `notif-1h30-emp-${apt.id}`;
      const clientNotifId = `notif-1h30-client-${apt.id}`;
      const minsText = diffMinutes <= 1 ? 'em instantes' : `em ${Math.round(diffMinutes)} min`;
      const addrSuffix = apt.address ? ` · ${apt.address}` : '';
      const isCustomApt = isCustomFreeAppointment(apt);
      const isClientPersonal = isCustomApt && apt.createdByRole === 'client' && Boolean(apt.createdByUserId);
      const isEmployeePersonal =
        isCustomApt && apt.createdByRole === 'employee' && Boolean(apt.createdByUserId);

      if (isClientPersonal && apt.createdByUserId) {
        const specificClientNotifId = `notif-1h30-personal-client-${apt.createdByUserId}-${apt.id}`;
        if (!db.notifications.some((n) => n.id === specificClientNotifId)) {
          db.notifications.unshift({
            id: specificClientNotifId,
            userId: apt.createdByUserId,
            title: 'Lembrete 1h30 — Seu Compromisso',
            message: `${apt.title} (${apt.type}) começa ${minsText} (${apt.time})${addrSuffix}`,
            level: 'urgent',
            read: false,
            createdAt: new Date().toISOString(),
            relatedTab: 'agenda',
          });
          changed = true;
        }
        continue;
      }

      if (isEmployeePersonal && apt.createdByUserId) {
        const targetEmpIds = Array.from(
          new Set([apt.createdByUserId, ...(apt.assignedEmployeeIds ?? [])]),
        );
        for (const empId of targetEmpIds) {
          const specificEmpPersonalId = `notif-1h30-personal-emp-${empId}-${apt.id}`;
          if (!db.notifications.some((n) => n.id === specificEmpPersonalId)) {
            db.notifications.unshift({
              id: specificEmpPersonalId,
              userId: empId,
              title: 'Lembrete 1h30 — Seu Compromisso',
              message: `${apt.title} (${apt.type}) começa ${minsText} (${apt.time})${addrSuffix}`,
              level: 'urgent',
              read: false,
              createdAt: new Date().toISOString(),
              relatedTab: 'agenda',
            });
            changed = true;
          }
        }
        continue;
      }

      if (!db.notifications.some((n) => n.id === adminNotifId)) {
        db.notifications.unshift({
          id: adminNotifId,
          userId: 'admin',
          title: 'Lembrete 1h30 — Compromisso Próximo',
          message: isCustomApt
            ? `${apt.title} (${apt.type})${apt.clientName && !apt.clientName.startsWith('Compromisso Livre') ? ` · ${apt.clientName}` : ''} começa ${minsText} (${apt.time})${addrSuffix}`
            : `${apt.type} com ${apt.clientName} começa ${minsText} (${apt.time})${addrSuffix}`,
          level: 'urgent',
          read: false,
          createdAt: new Date().toISOString(),
          relatedTab: 'agenda',
        });
        changed = true;
      }

      if (isCustomApt) {
        for (const empId of apt.assignedEmployeeIds ?? []) {
          const specificEmpNotifId = `notif-1h30-emp-${empId}-${apt.id}`;
          if (!db.notifications.some((n) => n.id === specificEmpNotifId)) {
            db.notifications.unshift({
              id: specificEmpNotifId,
              userId: empId,
              title: 'Compromisso Designado em 1h30',
              message: `${apt.title} (${apt.type}) às ${apt.time} (${minsText})${addrSuffix}`,
              level: 'urgent',
              read: false,
              createdAt: new Date().toISOString(),
              relatedTab: 'agenda',
            });
            changed = true;
          }
        }
      } else if (!db.notifications.some((n) => n.id === empNotifId)) {
        db.notifications.unshift({
          id: empNotifId,
          userId: 'employee',
          title: 'Atendimento de Campo em 1h30',
          message: `${apt.type} para ${apt.clientName} às ${apt.time} (${minsText})${addrSuffix}`,
          level: 'urgent',
          read: false,
          createdAt: new Date().toISOString(),
          relatedTab: 'agenda',
        });
        changed = true;
      }

      if (apt.clientId && !db.notifications.some((n) => n.id === clientNotifId)) {
        db.notifications.unshift({
          id: clientNotifId,
          userId: apt.clientId,
          title: 'Lembrete de Atendimento Fabik Premium',
          message: `Seu atendimento (${apt.type}) está previsto para ${apt.time} (${minsText})${apt.address ? ` no endereço ${apt.address}` : ''}.`,
          level: 'urgent',
          read: false,
          createdAt: new Date().toISOString(),
          relatedTab: 'agenda',
        });
        changed = true;
      }
    }
  }

  if (changed) {
    try {
      saveDb(db);
    } catch {
      // Do not fail bootstrap/requests if notification persistence hits quota
    }
  }
}

function addNotification(
  db: LocalDatabaseSchema,
  params: Omit<NotificationItem, 'id' | 'read' | 'createdAt'>,
): void {
  db.notifications.unshift({
    id: randomId('notif'),
    read: false,
    createdAt: new Date().toISOString(),
    ...params,
  });
}

function nextProtocol(db: LocalDatabaseSchema): string {
  db.protocolCounter += 1;
  const year = new Date().getFullYear();
  return `#VST-${year}-${String(db.protocolCounter).padStart(3, '0')}`;
}

function nextContractId(db: LocalDatabaseSchema, user: StoredUser): string {
  const year = new Date().getFullYear();
  const totalExisting =
    db.users.reduce((acc, u) => acc + (u.contracts?.length ?? 0), 0) +
    (user.contracts?.length ?? 0);
  return `CTR-${year}-${String(totalExisting + 1).padStart(3, '0')}`;
}

function updateUserContractStatuses(
  user: StoredUser,
  fromStatuses: ContractStatus[],
  nextStatus: ContractStatus,
): void {
  if (!Array.isArray(user.contracts) || user.contracts.length === 0) return;
  user.contracts = user.contracts.map((c) =>
    fromStatuses.includes(c.status) ? { ...c, status: nextStatus } : c,
  );
}

function prependUserContract(user: StoredUser, contract: ClientContract): void {
  if (!Array.isArray(user.contracts)) {
    user.contracts = [];
  }
  user.contracts.unshift(contract);
}

function resolveAssignedEmployees(
  db: LocalDatabaseSchema,
  rawIds: unknown,
): { ids: string[]; names: string[]; phones: string[] } {
  if (!Array.isArray(rawIds)) return { ids: [], names: [], phones: [] };
  const seen = new Set<string>();
  const ids: string[] = [];
  const names: string[] = [];
  const phones: string[] = [];
  for (const item of rawIds) {
    if (typeof item !== 'string' || seen.has(item)) continue;
    const emp = db.users.find((u) => u.id === item && u.role === 'employee');
    if (emp) {
      seen.add(emp.id);
      ids.push(emp.id);
      names.push(emp.name);
      phones.push(emp.whatsapp || '');
    }
  }
  return { ids, names, phones };
}

function resolveSignatureEmployee(
  db: LocalDatabaseSchema,
  assignedIds: string[],
  rawSignatureEmployeeId: unknown,
): { id?: string; name?: string } {
  if (assignedIds.length === 0) return {};
  const candidateId =
    typeof rawSignatureEmployeeId === 'string' && assignedIds.includes(rawSignatureEmployeeId)
      ? rawSignatureEmployeeId
      : assignedIds[0];
  const emp = db.users.find((u) => u.id === candidateId && u.role === 'employee');
  return emp ? { id: emp.id, name: emp.name } : { id: candidateId };
}

function formatTeamNamesAndPhones(names?: string[], phones?: string[]): string {
  if (!names || names.length === 0) return '';
  return names
    .map((name, idx) => {
      const phone = phones?.[idx]?.trim();
      return phone ? `${name} (${phone})` : name;
    })
    .join(', ');
}

function isInspectionAppointmentType(type: AppointmentType): type is InspectionCategory {
  return type === 'Vistoria Inicial' || type === 'Vistoria de Serviço';
}

function isCustomFreeAppointment(
  apt: Pick<Appointment, 'isCustom' | 'clientId' | 'type'>,
): boolean {
  return (
    Boolean(apt.isCustom) ||
    !apt.clientId ||
    (apt.type !== 'Vistoria Inicial' &&
      apt.type !== 'Vistoria de Serviço' &&
      apt.type !== 'Serviço Normal' &&
      apt.type !== 'Chamado de Emergência')
  );
}

function isAppointmentArrivalConfirmed(apt?: Appointment | null): boolean {
  if (!apt) return true;
  if (apt.status === 'Concluído') return true;
  return Boolean(apt.arrivalEmployeeSignature && apt.arrivalClientSignature);
}

function hasConfirmedInspectionArrival(
  db: LocalDatabaseSchema,
  inspection: Inspection,
): { ok: boolean; linkedApt?: Appointment; reason?: string } {
  const linkedApt = db.appointments.find(
    (a) => a.id === inspection.appointmentId || a.inspectionId === inspection.id,
  );
  if (!linkedApt) {
    return {
      ok: false,
      reason:
        'Não é possível realizar a vistoria antes de agendar com um funcionário, ele chegar ao local e confirmar a chegada, e o cliente assinar confirmando que o aceitou na casa.',
    };
  }
  if (linkedApt.status === 'Cancelado') {
    return {
      ok: false,
      linkedApt,
      reason:
        'O agendamento desta vistoria foi cancelado. Reagende com um funcionário e aguarde a confirmação de chegada (Funcionário + Cliente).',
    };
  }
  if (!linkedApt.arrivalEmployeeSignature || !linkedApt.arrivalClientSignature) {
    return {
      ok: false,
      linkedApt,
      reason:
        'A vistoria (inclusive pelo Administrador) só pode ser realizada após o funcionário chegar ao imóvel, confirmar a chegada e o cliente assinar confirmando que aceitou ele na casa.',
    };
  }
  return { ok: true, linkedApt };
}

function parseCancellationSignature(
  raw: unknown,
  fallbackName: string,
): InspectionSignature | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const mode = obj.mode === 'draw' ? 'draw' : obj.mode === 'type' ? 'type' : null;
  const data = typeof obj.data === 'string' ? obj.data.trim() : '';
  const signerName =
    typeof obj.signerName === 'string' && obj.signerName.trim()
      ? obj.signerName.trim()
      : fallbackName;
  if (!mode || !data) return null;
  return {
    mode,
    data,
    signerName,
    signedAt: new Date().toISOString(),
  };
}

function parseCancellationPhoto(raw: unknown): ServiceRequestMedia | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<ServiceRequestMedia>;
  const dataUrl = typeof candidate.dataUrl === 'string' ? candidate.dataUrl.trim() : '';
  if (!dataUrl) return null;
  return {
    id:
      typeof candidate.id === 'string' && candidate.id.trim()
        ? candidate.id.trim()
        : randomId('door'),
    type: 'image',
    dataUrl,
    name:
      typeof candidate.name === 'string' && candidate.name.trim()
        ? candidate.name.trim()
        : 'Foto da porta/local fechado',
    sizeBytes:
      typeof candidate.sizeBytes === 'number' && Number.isFinite(candidate.sizeBytes)
        ? candidate.sizeBytes
        : undefined,
  };
}

function cancelScheduledServiceRequest(
  db: LocalDatabaseSchema,
  sReq: ServiceRequest,
  cancelledByRole: UserRole,
  options?: {
    reason?: string;
    forceForfeit?: boolean;
    overrideWithinFreeWindow?: boolean;
    actorName?: string;
    cancellationPhoto?: ServiceRequestMedia | null;
    cancellationClientAbsent?: boolean;
    isPostponement?: boolean;
  },
): { withinFreeWindow: boolean } {
  const apt =
    (sReq.appointmentId
      ? db.appointments.find((a) => a.id === sReq.appointmentId)
      : undefined) ??
    db.appointments.find((a) => a.serviceRequestId === sReq.id);

  const schedDate = sReq.scheduledDate || apt?.date;
  const schedTime = sReq.scheduledTime || apt?.time;
  // Regra Fabik atualizada: nunca desconta/perde crédito ao remarcar ou cancelar
  const withinFreeWindow = true;
  const refundedCredit = !sReq.skipCreditDeduction || Boolean(apt?.creditDeducted);

  const cancelledNow = new Date().toISOString();
  sReq.status = 'Cancelado';
  sReq.cancellationPending = false;
  sReq.arrivalPending = false;
  sReq.scheduledDate = schedDate;
  sReq.scheduledTime = schedTime;
  sReq.cancelledAt = cancelledNow;
  sReq.cancelledByRole = cancelledByRole;
  sReq.cancelledByName = options?.actorName;
  sReq.cancellationReason = options?.reason;
  if (options?.cancellationPhoto !== undefined) {
    sReq.cancellationPhoto = options.cancellationPhoto;
  }
  if (options?.cancellationClientAbsent !== undefined) {
    sReq.cancellationClientAbsent = options.cancellationClientAbsent;
  }
  sReq.creditRefunded = refundedCredit;
  sReq.creditForfeited = false;

  if (apt) {
    apt.status = 'Cancelado';
    apt.arrivalPending = false;
    apt.cancelledAt = cancelledNow;
    apt.cancelledByRole = cancelledByRole;
    apt.cancelledByName = options?.actorName;
    apt.cancellationReason = options?.reason;
    if (options?.cancellationPhoto !== undefined) {
      apt.cancellationPhoto = options.cancellationPhoto;
    }
    if (options?.cancellationClientAbsent !== undefined) {
      apt.cancellationClientAbsent = options.cancellationClientAbsent;
    }
    apt.creditDeducted = false;
    apt.creditRefunded = refundedCredit;
    apt.creditForfeited = false;
  }

  // Remove Vistoria de Serviço vinculada se ainda não tiver nenhuma assinatura
  const inspIdx = db.inspections.findIndex(
    (i) =>
      (sReq.inspectionId ? i.id === sReq.inspectionId : i.serviceRequestId === sReq.id) &&
      !i.employeeSignature &&
      !i.signature &&
      !i.adminSignature,
  );
  if (inspIdx !== -1) {
    db.inspections.splice(inspIdx, 1);
    sReq.inspectionId = undefined;
    if (apt) apt.inspectionId = undefined;
  }

  const client = db.users.find((u) => u.id === sReq.clientId);
  if (client && refundedCredit) {
    if (sReq.urgency === 'Emergência') {
      client.emergenciesUsedMonth = Math.max(0, client.emergenciesUsedMonth - 1);
    } else {
      client.servicesUsedMonth = Math.max(0, client.servicesUsedMonth - 1);
    }
  }

  const roomLabel = sReq.roomName || 'cômodo';
  const scheduleText =
    schedDate && schedTime
      ? `${schedDate.split('-').reverse().join('/')} às ${schedTime}`
      : 'horário agendado';

  if (client && !options?.isPostponement) {
    const isEmpDeclined =
      cancelledByRole === 'employee' && options?.cancellationClientAbsent === false;
    addNotification(db, {
      userId: client.id,
      title:
        cancelledByRole === 'employee'
          ? isEmpDeclined
            ? 'Atendimento Cancelado — Cliente Não Quis (Crédito Preservado)'
            : 'Atendimento Cancelado — Falta de Presença (Crédito Preservado)'
          : 'Agendamento de Serviço Cancelado (Crédito Preservado)',
      message:
        cancelledByRole === 'employee'
          ? `O técnico ${options?.actorName || 'designado'} cancelou ${sReq.serviceName} (${roomLabel}) em ${scheduleText} com foto ao vivo pela câmera e assinatura digital. ${options?.reason || ''}. Seu crédito foi preservado/devolvido.`
          : `O agendamento de ${sReq.serviceName} (${roomLabel}) para ${scheduleText} foi cancelado sem perda de crédito.`,
      level: cancelledByRole === 'employee' ? 'warning' : 'info',
      relatedTab: 'requests',
    });
  }

  if (cancelledByRole === 'employee') {
    const isEmpDeclined = options?.cancellationClientAbsent === false;
    addNotification(db, {
      userId: 'admin',
      title: isEmpDeclined
        ? 'Cancelado pelo Técnico (Cliente Não Quis)'
        : 'Cancelado pelo Técnico (Falta de Presença · +15 min)',
      message: `${options?.actorName || 'Técnico'} cancelou ${sReq.serviceName} (${roomLabel}) de ${sReq.clientName} (${scheduleText}) com foto ao vivo pela câmera e assinatura digital. ${options?.reason || ''} Crédito do cliente preservado.`,
      level: 'warning',
      relatedTab: 'requests',
    });
  } else if (cancelledByRole === 'admin') {
    for (const empId of sReq.assignedEmployeeIds ?? []) {
      addNotification(db, {
        userId: empId,
        title: 'Atendimento Cancelado',
        message: `O serviço ${sReq.serviceName} (${roomLabel}) agendado para ${scheduleText} (${sReq.clientName}) foi cancelado pelo Administrador.`,
        level: 'info',
        relatedTab: 'agenda',
      });
    }
  }

  return { withinFreeWindow };
}

function isBookingOnSiteOrReceived(params: {
  inspection?: Inspection | null;
  apt?: Appointment | null;
  sReq?: ServiceRequest | null;
}): boolean {
  const { inspection, apt, sReq } = params;
  return Boolean(
    apt?.status === 'Em Andamento' ||
      apt?.arrivalCheckinEmployeeSignature ||
      apt?.arrivalEmployeeSignature ||
      apt?.arrivalClientSignature ||
      apt?.startedAt ||
      inspection?.arrivedAt ||
      inspection?.enteredAt ||
      sReq?.status === 'Em Andamento' ||
      sReq?.arrivalCheckinEmployeeSignature ||
      sReq?.arrivalEmployeeSignature ||
      sReq?.arrivalClientSignature ||
      sReq?.startedAt,
  );
}

function getBookingEmployeeIds(params: {
  inspection?: Inspection | null;
  apt?: Appointment | null;
  sReq?: ServiceRequest | null;
}): string[] {
  const { inspection, apt, sReq } = params;
  return Array.from(
    new Set(
      [
        ...(inspection?.assignedEmployeeIds ?? []),
        ...(apt?.assignedEmployeeIds ?? []),
        ...(sReq?.assignedEmployeeIds ?? []),
        apt?.startedByEmployeeId,
        sReq?.startedByEmployeeId,
        inspection?.signatureEmployeeId,
        apt?.signatureEmployeeId,
        sReq?.signatureEmployeeId,
      ].filter((id): id is string => Boolean(id && id.trim())),
    ),
  );
}

function applyResetArrivalForReschedule(params: {
  inspection?: Inspection | null;
  apt?: Appointment | null;
  sReq?: ServiceRequest | null;
}): void {
  const { inspection, apt, sReq } = params;
  if (apt && apt.status !== 'Concluído' && apt.status !== 'Cancelado') {
    apt.status = 'Agendado';
    apt.arrivalPending = false;
    apt.arrivalRequestedAt = undefined;
    apt.startedAt = undefined;
    apt.startedByEmployeeId = undefined;
    apt.startedByEmployeeName = undefined;
    apt.arrivalCheckinAt = undefined;
    apt.arrivalCheckinPhoto = null;
    apt.arrivalCheckinEmployeeSignature = null;
    apt.arrivalEmployeeSignature = null;
    apt.arrivalClientSignature = null;
  }
  if (sReq && sReq.status !== 'Concluído' && sReq.status !== 'Cancelado') {
    sReq.status = 'Agendado';
    sReq.arrivalPending = false;
    sReq.arrivalRequestedAt = undefined;
    sReq.startedAt = undefined;
    sReq.startedByEmployeeId = undefined;
    sReq.startedByEmployeeName = undefined;
    sReq.arrivalCheckinAt = undefined;
    sReq.arrivalCheckinPhoto = null;
    sReq.arrivalCheckinEmployeeSignature = null;
    sReq.arrivalEmployeeSignature = null;
    sReq.arrivalClientSignature = null;
  }
  if (inspection && !isInspectionConcluded(inspection) && inspection.status !== 'Assinada') {
    inspection.arrivedAt = undefined;
    inspection.enteredAt = undefined;
  }
}

function syncPendingCancellationFields(params: {
  inspection?: Inspection | null;
  apt?: Appointment | null;
  sReq?: ServiceRequest | null;
  pending: boolean;
  requestedAt?: string;
  reason?: string;
  adminSignature?: InspectionSignature | null;
  clientSignature?: InspectionSignature | null;
  employeeSignature?: InspectionSignature | null;
  requiresEmployeeSignature?: boolean;
  clientNotSignedEvidence?: boolean;
}): void {
  const {
    inspection,
    apt,
    sReq,
    pending,
    requestedAt,
    reason,
    adminSignature,
    clientSignature,
    employeeSignature,
    requiresEmployeeSignature,
    clientNotSignedEvidence,
  } = params;
  const targets = [inspection, apt, sReq];
  for (const target of targets) {
    if (!target) continue;
    target.cancellationPending = pending;
    if (requestedAt !== undefined) target.cancellationRequestedAt = requestedAt;
    if (reason !== undefined) target.cancellationReason = reason;
    if (adminSignature !== undefined) target.cancellationAdminSignature = adminSignature;
    if (clientSignature !== undefined) target.cancellationClientSignature = clientSignature;
    if (employeeSignature !== undefined) target.cancellationEmployeeSignature = employeeSignature;
    if (requiresEmployeeSignature !== undefined) {
      target.cancellationRequiresEmployeeSignature = requiresEmployeeSignature;
    }
    if (clientNotSignedEvidence !== undefined) {
      target.cancellationClientNotSignedEvidence = clientNotSignedEvidence;
    }
  }
}

function finalizeAdminPendingCancellation(
  db: LocalDatabaseSchema,
  params: {
    inspection?: Inspection | null;
    apt?: Appointment | null;
    sReq?: ServiceRequest | null;
    actorName: string;
    finalReason: string;
    clientNotSignedEvidence?: boolean;
  },
): void {
  const { inspection, apt, sReq, actorName, finalReason, clientNotSignedEvidence } = params;
  const nowIso = new Date().toISOString();
  const targetClient = db.users.find(
    (u) => u.id === (sReq?.clientId || apt?.clientId || inspection?.clientId),
  );

  const adminSig =
    sReq?.cancellationAdminSignature ??
    apt?.cancellationAdminSignature ??
    inspection?.cancellationAdminSignature ??
    null;
  const clientSig =
    sReq?.cancellationClientSignature ??
    apt?.cancellationClientSignature ??
    inspection?.cancellationClientSignature ??
    null;
  const empSig =
    sReq?.cancellationEmployeeSignature ??
    apt?.cancellationEmployeeSignature ??
    inspection?.cancellationEmployeeSignature ??
    null;
  const reqEmpSig = Boolean(
    sReq?.cancellationRequiresEmployeeSignature ??
      apt?.cancellationRequiresEmployeeSignature ??
      inspection?.cancellationRequiresEmployeeSignature,
  );

  if (sReq && sReq.status !== 'Cancelado') {
    cancelScheduledServiceRequest(db, sReq, 'admin', {
      overrideWithinFreeWindow: true,
      reason: finalReason,
      actorName,
    });
    sReq.cancellationAdminSignature = adminSig;
    sReq.cancellationClientSignature = clientSig;
    sReq.cancellationEmployeeSignature = empSig;
    sReq.cancellationRequiresEmployeeSignature = reqEmpSig;
    sReq.cancellationClientNotSignedEvidence = Boolean(clientNotSignedEvidence);
  }

  const matchedApt =
    apt ??
    (sReq?.appointmentId
      ? db.appointments.find((a) => a.id === sReq.appointmentId)
      : undefined) ??
    (inspection?.appointmentId
      ? db.appointments.find((a) => a.id === inspection.appointmentId)
      : undefined);

  if (matchedApt) {
    if (!sReq && targetClient && matchedApt.creditDeducted) {
      if (matchedApt.type === 'Chamado de Emergência') {
        targetClient.emergenciesUsedMonth = Math.max(0, targetClient.emergenciesUsedMonth - 1);
      } else {
        targetClient.servicesUsedMonth = Math.max(0, targetClient.servicesUsedMonth - 1);
      }
      matchedApt.creditDeducted = false;
      matchedApt.creditRefunded = true;
    }
    matchedApt.status = 'Cancelado';
    matchedApt.arrivalPending = false;
    matchedApt.cancellationPending = false;
    matchedApt.cancelledAt = matchedApt.cancelledAt || nowIso;
    matchedApt.cancelledByRole = 'admin';
    matchedApt.cancelledByName = actorName;
    matchedApt.cancellationReason = finalReason;
    matchedApt.cancellationAdminSignature = adminSig;
    matchedApt.cancellationClientSignature = clientSig;
    matchedApt.cancellationEmployeeSignature = empSig;
    matchedApt.cancellationRequiresEmployeeSignature = reqEmpSig;
    matchedApt.cancellationClientNotSignedEvidence = Boolean(clientNotSignedEvidence);
    matchedApt.creditForfeited = false;
    if (inspection?.protocol) {
      matchedApt.protocol = matchedApt.protocol || inspection.protocol;
    }
    matchedApt.inspectionId = undefined;
  } else if (inspection) {
    const teamSummary = formatTeamNamesAndPhones(
      inspection.assignedEmployeeNames,
      inspection.assignedEmployeePhones,
    );
    db.appointments.unshift({
      id: randomId('apt'),
      clientId: inspection.clientId,
      clientName: inspection.clientName,
      clientWhatsapp: targetClient?.whatsapp ?? '',
      address: inspection.clientAddress,
      protocol: inspection.protocol,
      type: inspection.category,
      title: `${inspection.category} — ${inspection.clientName}`,
      date: inspection.date,
      time: inspection.scheduledTime || '09:00',
      status: 'Cancelado',
      notes: teamSummary
        ? `Técnico(s) designado(s): ${teamSummary}.`
        : 'Vistoria cancelada mediante assinaturas.',
      assignedEmployeeIds: inspection.assignedEmployeeIds ?? [],
      assignedEmployeeNames: inspection.assignedEmployeeNames ?? [],
      assignedEmployeePhones: inspection.assignedEmployeePhones ?? [],
      signatureEmployeeId: inspection.signatureEmployeeId,
      signatureEmployeeName: inspection.signatureEmployeeName,
      cancelledAt: nowIso,
      cancelledByRole: 'admin',
      cancelledByName: actorName,
      cancellationReason: finalReason,
      cancellationPending: false,
      cancellationAdminSignature: adminSig,
      cancellationClientSignature: clientSig,
      cancellationEmployeeSignature: empSig,
      cancellationRequiresEmployeeSignature: reqEmpSig,
      cancellationClientNotSignedEvidence: Boolean(clientNotSignedEvidence),
      creditRefunded: false,
      creditForfeited: false,
    });
  }

  const targetInspId = inspection?.id || sReq?.inspectionId || matchedApt?.inspectionId;
  if (targetInspId) {
    const idx = db.inspections.findIndex(
      (i) =>
        i.id === targetInspId &&
        !isInspectionConcluded(i) &&
        i.status !== 'Assinada' &&
        !i.signature,
    );
    if (idx !== -1) {
      db.inspections.splice(idx, 1);
    }
  }
  if (sReq) sReq.inspectionId = undefined;

  if (inspection?.category === 'Vistoria Inicial' && targetClient) {
    if (
      targetClient.status === 'Em Vistoria' &&
      !db.inspections.some(
        (i) => i.clientId === targetClient.id && i.category === 'Vistoria Inicial',
      ) &&
      !db.appointments.some(
        (a) =>
          a.clientId === targetClient.id &&
          a.type === 'Vistoria Inicial' &&
          (a.status === 'Agendado' || a.status === 'Em Andamento'),
      )
    ) {
      targetClient.status = 'Interessado';
    }
  }

  if (!sReq) {
    const itemLabel =
      inspection?.category || matchedApt?.title || matchedApt?.type || 'Atendimento';
    const protoLabel = inspection?.protocol || matchedApt?.protocol || '';
    const dateLabel = inspection?.date || matchedApt?.date || '';
    const timeLabel = inspection?.scheduledTime || matchedApt?.time || '09:00';
    const schedText = dateLabel
      ? `${dateLabel.split('-').reverse().join('/')} às ${timeLabel}`
      : 'horário agendado';

    if (targetClient) {
      addNotification(db, {
        userId: targetClient.id,
        title: `${itemLabel} Cancelada${protoLabel ? ` (${protoLabel})` : ''}`,
        message: `O cancelamento de ${itemLabel} (${schedText}) foi concluído. ${finalReason}`,
        level: 'warning',
        relatedTab: inspection ? 'inspections' : 'agenda',
      });
    }

    for (const empId of getBookingEmployeeIds({ inspection, apt: matchedApt })) {
      addNotification(db, {
        userId: empId,
        title: `Cancelamento Concluído${protoLabel ? ` (${protoLabel})` : ''}`,
        message: `${itemLabel} de ${targetClient?.name || inspection?.clientName || matchedApt?.clientName || 'cliente'} (${schedText}) foi cancelado em definitivo.`,
        level: 'info',
        relatedTab: inspection ? 'inspections' : 'agenda',
      });
    }
  }

  syncUpcomingNotifications(db);
}

function cancelBookingByClientEmployeeNoShow(
  db: LocalDatabaseSchema,
  client: StoredUser,
  params: {
    sReq?: ServiceRequest | null;
    apt?: Appointment | null;
    clientSignature: InspectionSignature;
    clientNote?: string;
  },
): { sReq: ServiceRequest | null; apt: Appointment | null } {
  const sReq = params.sReq ?? null;
  const apt = params.apt ?? null;
  if (!sReq && !apt) {
    throw new Error('Agendamento não encontrado.');
  }

  const currentStatus = sReq?.status || apt?.status;
  if (currentStatus !== 'Agendado') {
    throw new Error(
      'Este cancelamento só está disponível enquanto o agendamento estiver com status "Agendado".',
    );
  }

  if (
    sReq?.arrivalCheckinEmployeeSignature ||
    apt?.arrivalCheckinEmployeeSignature ||
    sReq?.arrivalEmployeeSignature ||
    sReq?.arrivalClientSignature ||
    apt?.arrivalEmployeeSignature ||
    apt?.arrivalClientSignature
  ) {
    throw new Error(
      'O funcionário já registrou e assinou a chegada no local, portanto não é possível cancelar por ausência do técnico.',
    );
  }

  const schedDate = sReq?.scheduledDate || apt?.date;
  const schedTime = sReq?.scheduledTime || apt?.time;
  const noShowInfo = getEmployeeNoShowWindowInfo(schedDate, schedTime);
  if (noShowInfo.scheduledMs === null) {
    throw new Error('Este atendimento ainda não possui data e horário agendados.');
  }
  if (!noShowInfo.available) {
    throw new Error(
      `O cancelamento sem perda de crédito por ausência do funcionário só é liberado ${EMPLOYEE_NOSHOW_MINUTES} minutos após o horário combinado (a partir das ${noShowInfo.unlockTimeFormatted}).`,
    );
  }

  const scheduleText =
    schedDate && schedTime
      ? `${schedDate.split('-').reverse().join('/')} às ${schedTime}`
      : 'horário agendado';
  const noteExtra = params.clientNote?.trim() ? ` Obs.: ${params.clientNote.trim()}` : '';
  const finalReason = `Funcionário não assinou chegada após ${EMPLOYEE_NOSHOW_MINUTES} minutos do horário combinado (${scheduleText} · liberado às ${noShowInfo.unlockTimeFormatted}) — cancelado com assinatura do cliente (crédito devolvido).${noteExtra}`;
  const cancelledNow = new Date().toISOString();

  if (sReq) {
    sReq.status = 'Cancelado';
    sReq.cancellationPending = false;
    sReq.arrivalPending = false;
    sReq.scheduledDate = schedDate;
    sReq.scheduledTime = schedTime;
    sReq.cancelledAt = cancelledNow;
    sReq.cancelledByRole = 'client';
    sReq.cancelledByName = client.name;
    sReq.cancellationClientSignature = params.clientSignature;
    sReq.cancellationEmployeeNoShow = true;
    sReq.cancellationReason = finalReason;
    sReq.creditRefunded = true;
    sReq.creditForfeited = false;
  }

  if (apt) {
    apt.status = 'Cancelado';
    apt.arrivalPending = false;
    apt.cancelledAt = cancelledNow;
    apt.cancelledByRole = 'client';
    apt.cancelledByName = client.name;
    apt.cancellationClientSignature = params.clientSignature;
    apt.cancellationEmployeeNoShow = true;
    apt.cancellationReason = finalReason;
    apt.creditRefunded = true;
    apt.creditForfeited = false;
  }

  const targetInspId = sReq?.inspectionId || apt?.inspectionId;
  const inspIdx = db.inspections.findIndex(
    (i) =>
      (targetInspId
        ? i.id === targetInspId
        : sReq
          ? i.serviceRequestId === sReq.id
          : apt
            ? i.appointmentId === apt.id
            : false) &&
      !i.employeeSignature &&
      !i.signature &&
      !i.adminSignature,
  );
  if (inspIdx !== -1) {
    db.inspections.splice(inspIdx, 1);
    if (sReq) sReq.inspectionId = undefined;
    if (apt) apt.inspectionId = undefined;
  }

  if (sReq) {
    if (sReq.urgency === 'Emergência') {
      client.emergenciesUsedMonth = Math.max(0, client.emergenciesUsedMonth - 1);
    } else {
      client.servicesUsedMonth = Math.max(0, client.servicesUsedMonth - 1);
    }
  } else if (apt && apt.creditDeducted) {
    if (apt.type === 'Chamado de Emergência') {
      client.emergenciesUsedMonth = Math.max(0, client.emergenciesUsedMonth - 1);
    } else {
      client.servicesUsedMonth = Math.max(0, client.servicesUsedMonth - 1);
    }
    apt.creditDeducted = false;
  }

  const label = sReq
    ? `${sReq.serviceName}${sReq.roomName ? ` (${sReq.roomName})` : ''}`
    : apt?.title || 'Atendimento';

  addNotification(db, {
    userId: client.id,
    title: 'Cancelamento Confirmado (Crédito Devolvido)',
    message: `Você assinou o cancelamento de "${label}" (${scheduleText}) após ${EMPLOYEE_NOSHOW_MINUTES} min sem assinatura do funcionário. Seu crédito foi devolvido e você já pode clicar em "Renovar Agendamento".`,
    level: 'info',
    relatedTab: 'agenda',
  });

  addNotification(db, {
    userId: 'admin',
    title: 'Cancelado pelo Cliente — Técnico Não Assinou (20 min)',
    message: `${client.name} assinou o cancelamento de "${label}" (${scheduleText}) pois o funcionário não assinou chegada após ${EMPLOYEE_NOSHOW_MINUTES} minutos. O crédito foi devolvido ao cliente.`,
    level: 'urgent',
    relatedTab: 'requests',
  });

  const empIds = Array.from(
    new Set([...(sReq?.assignedEmployeeIds ?? []), ...(apt?.assignedEmployeeIds ?? [])]),
  );
  for (const empId of empIds) {
    addNotification(db, {
      userId: empId,
      title: 'Atendimento Cancelado por Atraso (> 20 min)',
      message: `${client.name} assinou o cancelamento de "${label}" (${scheduleText}) porque a chegada não foi assinada em até ${EMPLOYEE_NOSHOW_MINUTES} minutos.`,
      level: 'warning',
      relatedTab: 'agenda',
    });
  }

  syncUpcomingNotifications(db);
  return { sReq, apt };
}

function renewCancelledBooking(
  db: LocalDatabaseSchema,
  client: StoredUser,
  params: {
    sReq?: ServiceRequest | null;
    apt?: Appointment | null;
    notes?: string;
    skipCooldownCheck?: boolean;
  },
): { request: ServiceRequest; sourceRequest: ServiceRequest | null; sourceAppointment: Appointment | null } {
  const sReq = params.sReq ?? null;
  const apt = params.apt ?? null;
  if (!sReq && !apt) {
    throw new Error('Agendamento cancelado não encontrado.');
  }

  const status = sReq?.status || apt?.status;
  if (status !== 'Cancelado') {
    throw new Error('Apenas agendamentos ou solicitações canceladas podem ser renovadas.');
  }
  if (sReq?.renewedToRequestId || apt?.renewedToRequestId) {
    throw new Error('Este agendamento cancelado já foi renovado anteriormente.');
  }

  const isStandalonePrePlanInspection =
    !sReq && apt?.type === 'Vistoria Inicial';

  if (!isStandalonePrePlanInspection) {
    if (client.status !== 'Assinante Ativo' || !client.planTier) {
      throw new Error('Seu plano precisa estar ativo para renovar o agendamento.');
    }
    if (!isUserCreditsActive(client)) {
      throw new Error(
        'Seus créditos ainda não estão liberados. Pague o boleto do mês na aba Meus Boletos.',
      );
    }
  }

  const urgency: ServiceRequestUrgency =
    sReq?.urgency ?? (apt?.type === 'Chamado de Emergência' ? 'Emergência' : 'Normal');

  if (!isStandalonePrePlanInspection && !sReq?.skipCreditDeduction) {
    if (urgency === 'Normal' && client.servicesUsedMonth >= client.servicesLimitMonth) {
      throw new Error(
        'Você não possui créditos de serviços normais disponíveis neste mês para renovar este agendamento.',
      );
    }
    if (
      urgency === 'Emergência' &&
      client.emergenciesUsedMonth >= client.emergenciesLimitMonth
    ) {
      throw new Error(
        'Você não possui créditos de emergência disponíveis neste mês para renovar este agendamento.',
      );
    }
  }

  const matchedCatalog = sReq
    ? db.catalog.find((c) => c.id === sReq.serviceId)
    : apt
      ? db.catalog.find(
          (c) =>
            apt.title.toLowerCase().includes(c.name.toLowerCase()) ||
            c.name.toLowerCase().includes(apt.title.toLowerCase()),
        )
      : undefined;

  const serviceId = sReq?.serviceId || matchedCatalog?.id || 'renewal-booking';
  const serviceName = sReq?.serviceName || matchedCatalog?.name || apt?.title || 'Serviço Agendado';
  const category: ServiceCategory = sReq?.category || matchedCatalog?.category || 'Reparos Gerais';
  const durationMinutes =
    sReq?.durationMinutes ??
    apt?.durationMinutes ??
    matchedCatalog?.durationMinutes ??
    DEFAULT_SERVICE_DURATION_MINUTES;

  const roomLabel = sReq?.roomName || undefined;
  const nowCycle = client.currentCycleMonth || formatIsoDateLocal(new Date()).slice(0, 7);
  const userNotes = params.notes?.trim();
  const prevSchedule =
    (sReq?.scheduledDate || apt?.date) && (sReq?.scheduledTime || apt?.time)
      ? `${(sReq?.scheduledDate || apt?.date || '').split('-').reverse().join('/')} às ${sReq?.scheduledTime || apt?.time}`
      : '';
  const baseNotes = sReq?.notes || apt?.notes || '';
  const finalNotes =
    userNotes ||
    `Renovação de agendamento cancelado${prevSchedule ? ` (anterior: ${prevSchedule})` : ''}${baseNotes ? ` — ${baseNotes}` : ''}`;

  const newRequest: ServiceRequest = {
    id: randomId('req'),
    clientId: client.id,
    clientName: client.name,
    serviceId,
    serviceName,
    category,
    urgency,
    roomId: sReq?.roomId,
    roomName: roomLabel,
    cycleMonth: nowCycle,
    notes: finalNotes,
    media: sReq?.media ? [...sReq.media] : [],
    status: 'Solicitado',
    durationMinutes,
    renewedFromRequestId: sReq?.id,
    renewedFromAppointmentId: apt?.id,
    skipCreditDeduction: isStandalonePrePlanInspection || Boolean(sReq?.skipCreditDeduction),
    createdAt: new Date().toISOString(),
  };

  db.serviceRequests.unshift(newRequest);
  if (sReq) sReq.renewedToRequestId = newRequest.id;
  if (apt) apt.renewedToRequestId = newRequest.id;

  addNotification(db, {
    userId: 'admin',
    title: 'Renovação de Agendamento Solicitada',
    message: `${client.name} solicitou a renovação do agendamento cancelado de "${serviceName}"${roomLabel ? ` (${roomLabel})` : ''}. Aprove e defina a nova data e horário na Agenda.`,
    level: 'urgent',
    relatedTab: 'requests',
  });

  addNotification(db, {
    userId: client.id,
    title: 'Renovação de Agendamento Enviada',
    message: `Sua solicitação de renovação para "${serviceName}"${roomLabel ? ` (${roomLabel})` : ''} foi enviada ao Administrador para definição do novo horário (sem perda de crédito).`,
    level: 'info',
    relatedTab: 'requests',
  });

  return { request: newRequest, sourceRequest: sReq, sourceAppointment: apt };
}

function postponeScheduledBooking(
  db: LocalDatabaseSchema,
  client: StoredUser,
  params: {
    sReq?: ServiceRequest | null;
    apt?: Appointment | null;
    notes?: string;
  },
): {
  newRequest: ServiceRequest | null;
  sourceRequest: ServiceRequest | null;
  sourceAppointment: Appointment | null;
  withinFreeWindow: boolean;
  creditLost: boolean;
  isPrePlanInspection: boolean;
} {
  const sReq = params.sReq ?? null;
  const apt = params.apt ?? null;
  if (!sReq && !apt) {
    throw new Error('Agendamento não encontrado.');
  }

  const currentStatus = sReq?.status || apt?.status;
  if (currentStatus !== 'Agendado') {
    throw new Error('Apenas agendamentos confirmados com status "Agendado" podem ser adiados.');
  }
  if (
    sReq?.arrivalCheckinEmployeeSignature ||
    apt?.arrivalCheckinEmployeeSignature ||
    sReq?.arrivalPending ||
    sReq?.arrivalClientSignature ||
    apt?.arrivalPending ||
    apt?.arrivalClientSignature
  ) {
    throw new Error(
      'O funcionário já registrou ou confirmou a chegada no local, não sendo mais possível adiar.',
    );
  }
  if (sReq?.cancellationPending) {
    throw new Error(
      'Há um cancelamento pendente de assinatura nesta solicitação.',
    );
  }

  const schedDate = sReq?.scheduledDate || apt?.date;
  const schedTime = sReq?.scheduledTime || apt?.time;
  const scheduleText =
    schedDate && schedTime
      ? `${schedDate.split('-').reverse().join('/')} às ${schedTime}`
      : 'horário agendado';
  const noteExtra = params.notes?.trim() ? ` ${params.notes.trim()}` : '';

  const isPrePlanInspection =
    !sReq && apt?.type === 'Vistoria Inicial';

  if (isPrePlanInspection && apt) {
    const cancelledNow = new Date().toISOString();
    apt.status = 'Cancelado';
    apt.cancelledAt = cancelledNow;
    apt.cancelledByRole = 'client';
    apt.cancelledByName = client.name;
    apt.cancellationReason = `Adiado pelo cliente (${apt.type} — sem perda de crédito).${noteExtra}`;
    apt.creditRefunded = false;
    apt.creditForfeited = false;

    const inspIdx = db.inspections.findIndex(
      (i) =>
        (apt.inspectionId ? i.id === apt.inspectionId : i.appointmentId === apt.id) &&
        !i.employeeSignature &&
        !i.signature &&
        !i.adminSignature,
    );
    if (inspIdx !== -1) {
      db.inspections.splice(inspIdx, 1);
      apt.inspectionId = undefined;
    }

    const renewed = renewCancelledBooking(db, client, {
      apt,
      notes:
        params.notes?.trim() ||
        `Adiamento solicitado pelo cliente (${apt.type} anterior: ${scheduleText}).`,
      skipCooldownCheck: true,
    });

    for (const empId of apt.assignedEmployeeIds ?? []) {
      addNotification(db, {
        userId: empId,
        title: `Agendamento Adiado (${apt.type})`,
        message: `${client.name} adiou "${apt.title}" de ${scheduleText}. Aguarde novo agendamento pelo Administrador.`,
        level: 'info',
        relatedTab: 'agenda',
      });
    }

    syncUpcomingNotifications(db);
    return {
      newRequest: renewed.request,
      sourceRequest: null,
      sourceAppointment: apt,
      withinFreeWindow: true,
      creditLost: false,
      isPrePlanInspection: true,
    };
  }

  if (!sReq) {
    throw new Error('Solicitação de serviço vinculada não encontrada.');
  }

  const reason = `Adiado pelo cliente (crédito preservado — sem perda de crédito).${noteExtra}`;

  cancelScheduledServiceRequest(db, sReq, 'client', {
    overrideWithinFreeWindow: true,
    reason,
    actorName: client.name,
    isPostponement: true,
  });

  const canAutoRebook =
    Boolean(sReq.skipCreditDeduction) ||
    (sReq.urgency === 'Emergência'
      ? client.emergenciesUsedMonth < client.emergenciesLimitMonth
      : client.servicesUsedMonth < client.servicesLimitMonth);

  let newRequest: ServiceRequest | null = null;
  if (canAutoRebook) {
    const renewed = renewCancelledBooking(db, client, {
      sReq,
      apt,
      notes:
        params.notes?.trim() ||
        `Adiamento de "${sReq.serviceName}" (anterior: ${scheduleText}).`,
      skipCooldownCheck: true,
    });
    newRequest = renewed.request;
  }

  for (const empId of sReq.assignedEmployeeIds ?? apt?.assignedEmployeeIds ?? []) {
    addNotification(db, {
      userId: empId,
      title: 'Serviço Adiado pelo Cliente',
      message: `${client.name} adiou "${sReq.serviceName}" (${scheduleText}). Aguarde novo horário pelo Administrador.`,
      level: 'info',
      relatedTab: 'agenda',
    });
  }

  syncUpcomingNotifications(db);
  return {
    newRequest,
    sourceRequest: sReq,
    sourceAppointment: apt,
    withinFreeWindow: true,
    creditLost: false,
    isPrePlanInspection: false,
  };
}

export async function restoreSessionUser(): Promise<UserPublic | null> {
  const userId = localStorage.getItem(ACTIVE_USER_KEY);
  if (!userId) return null;
  const db = await loadDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user || user.directorSlotStatus === 'cancelled' || !user.email.trim()) {
    localStorage.removeItem(ACTIVE_USER_KEY);
    return null;
  }
  return sanitizeUser(user);
}

async function getCurrentUserOrThrow(db: LocalDatabaseSchema): Promise<StoredUser> {
  const userId = localStorage.getItem(ACTIVE_USER_KEY);
  if (!userId) {
    throw new Error('Sessão não autenticada. Faça login para continuar.');
  }
  const user = db.users.find((u) => u.id === userId);
  if (!user || user.directorSlotStatus === 'cancelled' || !user.email.trim()) {
    localStorage.removeItem(ACTIVE_USER_KEY);
    throw new Error('Sessão inválida ou cadastro cancelado. Entre novamente.');
  }
  return user;
}

function wasAppointmentAttendedByEmployee(apt: Appointment): boolean {
  const hasEmployee = Boolean(
    (apt.assignedEmployeeIds && apt.assignedEmployeeIds.length > 0) ||
      apt.signatureEmployeeId ||
      apt.startedByEmployeeId ||
      apt.employeeSignature ||
      apt.arrivalCheckinEmployeeSignature ||
      apt.arrivalEmployeeSignature ||
      apt.cancellationEmployeeSignature,
  );
  if (!hasEmployee) return false;
  return (
    apt.status === 'Concluído' ||
    apt.status === 'Em Andamento' ||
    Boolean(
      apt.completedAt ||
        apt.startedAt ||
        apt.employeeSignature ||
        apt.arrivalCheckinEmployeeSignature ||
        apt.arrivalEmployeeSignature ||
        apt.cancellationEmployeeSignature,
    )
  );
}

function wasInspectionDoneByEmployee(
  insp: Inspection,
  retainedAppointmentIds: Set<string>,
): boolean {
  const hasEmployee = Boolean(
    (insp.assignedEmployeeIds && insp.assignedEmployeeIds.length > 0) ||
      insp.signatureEmployeeId ||
      insp.employeeSignature,
  );
  if (!hasEmployee) return false;
  if (insp.appointmentId && retainedAppointmentIds.has(insp.appointmentId)) {
    return true;
  }
  return (
    insp.status === 'Assinada' ||
    insp.status === 'Aguardando Assinatura' ||
    Boolean(
      insp.employeeSignature ||
        insp.signature ||
        insp.concludedAt ||
        insp.submittedAt ||
        insp.arrivedAt ||
        insp.enteredAt ||
        insp.technicalSummary?.trim() ||
        insp.rooms.some(
          (r) =>
            (r.photos?.length ?? 0) > 0 ||
            (r.beforePhotos?.length ?? 0) > 0 ||
            (r.afterPhotos?.length ?? 0) > 0 ||
            Boolean(r.notes?.trim()),
        ),
    )
  );
}

function finalizeClientCancellationInDb(
  db: LocalDatabaseSchema,
  params: {
    targetUser: StoredUser;
    closureStatus: ClosureStatus;
    reason: string;
    acceptedConditions: string[];
    adminSignature: InspectionSignature;
    cancelledByAdminId: string;
    cancelledByAdminName: string;
  },
): void {
  const {
    targetUser,
    closureStatus,
    reason,
    acceptedConditions,
    adminSignature,
    cancelledByAdminId,
    cancelledByAdminName,
  } = params;
  const targetId = targetUser.id;
  const nowIso = new Date().toISOString();

  const clientInspections = db.inspections.filter((i) => i.clientId === targetId);
  const clientVistoriaAppointments = db.appointments.filter(
    (a) =>
      a.clientId === targetId &&
      (a.type === 'Vistoria Inicial' || a.type === 'Vistoria de Serviço'),
  );
  const clientInvoices = db.invoices.filter((inv) => inv.clientId === targetId);
  const clientMaterialExpenses = db.materialExpenses.filter(
    (m) => m.clientId === targetId,
  );

  const hasSignedContract = (targetUser.contracts ?? []).some(
    (c) =>
      c.status === 'Assinado - Ativo' ||
      c.status === 'Assinado - Pausado' ||
      c.status === 'Assinado - Cancelado',
  );
  const hasProposalOrDocs =
    clientInspections.some((i) => Boolean(i.proposal)) ||
    (Boolean(targetUser.documentsApprovalStatus) &&
      targetUser.documentsApprovalStatus !== 'not_submitted') ||
    Boolean(targetUser.idDocumentFront || targetUser.idDocumentBack);
  const hasVistoriaStage =
    targetUser.status === 'Em Vistoria' ||
    clientInspections.length > 0 ||
    clientVistoriaAppointments.length > 0;

  const cancellationPhase: ClientCancellationPhase =
    targetUser.status === 'Assinante Ativo' ||
    targetUser.status === 'Cancelamento Solicitado' ||
    hasSignedContract
      ? 'assinante'
      : hasProposalOrDocs
        ? 'plano'
        : hasVistoriaStage
          ? 'vistoria'
          : 'interessados';

  const paidInvoices = clientInvoices.filter((inv) => inv.status === 'Pago');
  const openInvoices = clientInvoices.filter((inv) => inv.status !== 'Pago');

  const logEntry: CancellationAuditLog = {
    id: randomId('canc'),
    targetUserId: targetUser.id,
    targetName: targetUser.name,
    targetEmail: targetUser.email,
    targetRole: targetUser.role,
    targetDocument: targetUser.documentNumber ?? targetUser.cpf ?? targetUser.cnpj ?? null,
    targetPersonType: targetUser.personType,
    targetCpf: targetUser.cpf,
    targetCnpj: targetUser.cnpj,
    targetCompanyName: targetUser.companyName,
    targetCompanyFantasyName: targetUser.companyFantasyName,
    targetCompanyAddress: targetUser.companyAddress,
    targetWhatsapp: targetUser.whatsapp,
    targetAddress: sanitizeAddressDisplay(targetUser.address),
    targetCreatedAt: targetUser.createdAt,
    cancellationPhase,
    clientStatusAtCancellation: targetUser.status,
    closureStatus,
    reason,
    acceptedConditions,
    adminSignature,
    dossierAdminSignedAt: targetUser.dossierAdminSignedAt,
    dossierSentToClientAt: targetUser.dossierSentToClientAt,
    clientSignature: targetUser.dossierClientSignature ?? null,
    dossierClientSignedAt: targetUser.dossierClientSignedAt,
    lastFullBackupAt: targetUser.lastFullBackupAt,
    communicationEvidences: (targetUser.communicationEvidences ?? []).map((ev) => ({
      ...ev,
    })),
    planTier: targetUser.planTier,
    planModality: targetUser.planModality,
    fidelityMonths: targetUser.fidelityMonths,
    monthlyPrice: targetUser.monthlyPrice,
    monthlyCashback: targetUser.monthlyCashback,
    clientVaultBalance: targetUser.clientVaultBalance,
    bonusVaultBalance: targetUser.bonusVaultBalance,
    cashbackBalance: targetUser.cashbackBalance,
    documentsApprovalStatus: targetUser.documentsApprovalStatus,
    contracts: (targetUser.contracts ?? []).map((c) => ({ ...c })),
    inspectionsSummary: clientInspections.map((insp) => ({
      id: insp.id,
      protocol: insp.protocol,
      category: insp.category,
      status: insp.status,
      createdAt: insp.createdAt,
      signedAt: insp.signature?.signedAt ?? insp.adminSignature?.signedAt ?? undefined,
      proposalSentAt: insp.proposalSentAt ?? undefined,
    })),
    cancelledInspections: clientVistoriaAppointments
      .filter((a) => a.status === 'Cancelado')
      .map((a) => ({
        id: a.id,
        protocol: a.protocol,
        type: a.type,
        date: a.date,
        time: a.time,
        cancellationReason: a.cancellationReason,
        cancelledAt: a.cancelledAt,
        cancelledByName: a.cancelledByName,
        cancelledByRole: a.cancelledByRole,
        cancellationPhoto: a.cancellationPhoto ?? null,
        cancellationEmployeeSignature: a.cancellationEmployeeSignature ?? null,
        cancellationClientSignature: a.cancellationClientSignature ?? null,
      })),
    financialSummary: {
      totalInvoicesCount: clientInvoices.length,
      paidInvoicesCount: paidInvoices.length,
      totalPaidAmount: Number(
        paidInvoices.reduce((acc, inv) => acc + Number(inv.totalAmount || 0), 0).toFixed(2),
      ),
      openInvoicesCount: openInvoices.length,
      totalOpenAmount: Number(
        openInvoices.reduce((acc, inv) => acc + Number(inv.totalAmount || 0), 0).toFixed(2),
      ),
      materialExpensesCount: clientMaterialExpenses.length,
      materialExpensesTotal: Number(
        clientMaterialExpenses
          .reduce((acc, m) => acc + Number(m.totalAmount || 0), 0)
          .toFixed(2),
      ),
    },
    cancelledByAdminId,
    cancelledByAdminName,
    cancelledAt: nowIso,
  };
  db.cancellationLogs = [logEntry, ...(db.cancellationLogs ?? [])];

  db.users = db.users.filter((u) => u.id !== targetId);

  const retainedAppointmentIds = new Set<string>();
  db.appointments = db.appointments
    .map((a) => {
      if (a.clientId !== targetId) return a;
      if (!wasAppointmentAttendedByEmployee(a)) return null;
      retainedAppointmentIds.add(a.id);
      const empIds = new Set(a.assignedEmployeeIds ?? []);
      if (a.signatureEmployeeId) empIds.add(a.signatureEmployeeId);
      if (a.startedByEmployeeId) empIds.add(a.startedByEmployeeId);
      return {
        ...a,
        assignedEmployeeIds: Array.from(empIds),
        clientOutOfPlan: true,
        clientOutOfPlanAt: nowIso,
      };
    })
    .filter((a): a is Appointment => a !== null);

  db.inspections = db.inspections
    .map((i) => {
      if (i.clientId !== targetId) return i;
      if (!wasInspectionDoneByEmployee(i, retainedAppointmentIds)) return null;
      const empIds = new Set(i.assignedEmployeeIds ?? []);
      if (i.signatureEmployeeId) empIds.add(i.signatureEmployeeId);
      return {
        ...i,
        assignedEmployeeIds: Array.from(empIds),
        clientOutOfPlan: true,
        clientOutOfPlanAt: nowIso,
      };
    })
    .filter((i): i is Inspection => i !== null);

  db.serviceRequests = db.serviceRequests.filter((r) => r.clientId !== targetId);
  db.materialExpenses = db.materialExpenses.filter((m) => m.clientId !== targetId);
  db.employeeMaterialNotes = (db.employeeMaterialNotes ?? []).filter(
    (n) => n.clientId !== targetId || n.financialDecision === 'charge_employee',
  );
  db.invoices = db.invoices.filter((inv) => inv.clientId !== targetId);
  db.notifications = db.notifications.filter((n) => n.userId !== targetId);
  db.reviews = db.reviews.filter((r) => r.clientId !== targetId);
}

export async function handleLocalApi(
  path: string,
  method: string,
  body?: Record<string, unknown>,
): Promise<unknown> {
  const db = await loadDb();
  const upperMethod = method.toUpperCase();

  // Auth routes
  if (path === '/api/auth/login' && upperMethod === 'POST') {
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const rawPassword = typeof body?.password === 'string' ? body.password : '';
    const trimmedPassword = rawPassword.trim();
    const expectedRole =
      body?.expectedRole === 'admin' ||
      body?.expectedRole === 'employee' ||
      body?.expectedRole === 'client'
        ? (body.expectedRole as UserRole)
        : null;
    const expectedAdminLevel =
      body?.expectedAdminLevel === 'master' || body?.expectedAdminLevel === 'standard'
        ? (body.expectedAdminLevel as AdminLevel)
        : null;

    if (!email || !trimmedPassword) {
      throw new Error('Informe e-mail e senha.');
    }
    const user = db.users.find(
      (u) => u.email.trim().length > 0 && u.email.toLowerCase() === email,
    );
    if (!user || user.directorSlotStatus === 'cancelled' || !user.passwordHash) {
      throw new Error('E-mail ou senha incorretos.');
    }
    const { hash: exactHash } = await hashPasswordAsync(rawPassword, user.passwordSalt);
    const { hash: trimHash } = await hashPasswordAsync(trimmedPassword, user.passwordSalt);
    if (exactHash !== user.passwordHash && trimHash !== user.passwordHash) {
      throw new Error('E-mail ou senha incorretos.');
    }
    if (expectedRole && user.role !== expectedRole) {
      const roleLabel =
        user.role === 'admin'
          ? 'Administrador'
          : user.role === 'employee'
            ? 'Colaborador'
            : 'Cliente';
      throw new Error(
        `Esta conta pertence ao perfil ${roleLabel}. Selecione a opção correspondente acima.`,
      );
    }
    if (user.role === 'admin' && expectedAdminLevel) {
      const resolvedLevel: AdminLevel = isDirectorUser(user) ? 'master' : 'standard';
      if (resolvedLevel !== expectedAdminLevel) {
        const levelLabel = resolvedLevel === 'master' ? 'Diretor' : 'Gestor de Área';
        throw new Error(
          `Esta conta pertence ao perfil ${levelLabel}. Selecione a opção correspondente acima.`,
        );
      }
    }
    localStorage.setItem(ACTIVE_USER_KEY, user.id);
    return { token: `local-${user.id}`, user: sanitizeUser(user) };
  }

  if (path === '/api/auth/google-login' && upperMethod === 'POST') {
    const idToken = typeof body?.idToken === 'string' ? body.idToken.trim() : '';
    if (!idToken) {
      throw new Error('Token de autenticação Google ausente.');
    }

    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        firebaseConfig.apiKey,
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );

    if (!lookupRes.ok) {
      throw new Error('Não foi possível validar sua conta Google. Tente entrar novamente.');
    }

    const lookupData = (await lookupRes.json()) as {
      users?: Array<{
        email?: string;
        emailVerified?: boolean;
        providerUserInfo?: Array<{ email?: string; providerId?: string }>;
      }>;
    };
    const fbUser = lookupData.users?.[0];
    const candidateEmails = Array.from(
      new Set(
        [
          fbUser?.email,
          ...(fbUser?.providerUserInfo ?? []).map((p) => p.email),
        ]
          .filter((e): e is string => typeof e === 'string' && e.trim().length > 0)
          .map((e) => e.trim().toLowerCase()),
      ),
    );

    if (candidateEmails.length === 0 || fbUser?.emailVerified === false) {
      throw new Error('Sua conta Google precisa ter um e-mail verificado para entrar.');
    }

    const user = db.users.find(
      (u) =>
        u.email.trim().length > 0 &&
        u.directorSlotStatus !== 'cancelled' &&
        candidateEmails.includes(u.email.trim().toLowerCase()),
    );
    if (!user) {
      throw new Error(
        `O e-mail ${candidateEmails[0]} não está cadastrado neste navegador. Como os dados atuais ficam salvos localmente no navegador onde o cadastro foi feito (ou o app no Google Cloud precisa estar publicado/com o e-mail em Usuários de teste), confira o e-mail cadastrado ou utilize o mesmo navegador.`,
      );
    }

    localStorage.setItem(ACTIVE_USER_KEY, user.id);
    return { token: `local-${user.id}`, user: sanitizeUser(user) };
  }

  if (path === '/api/auth/logout' && upperMethod === 'POST') {
    localStorage.removeItem(ACTIVE_USER_KEY);
    return { ok: true };
  }

  if (path === '/api/auth/change-password' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    const currentPassword =
      typeof body?.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword =
      typeof body?.newPassword === 'string' ? body.newPassword.trim() : '';

    const { hash: curHash } = await hashPasswordAsync(
      currentPassword,
      current.passwordSalt,
    );
    if (curHash !== current.passwordHash) {
      throw new Error('Senha atual incorreta.');
    }
    if (newPassword.length < 6) {
      throw new Error('A nova senha deve ter pelo menos 6 caracteres.');
    }
    const nextCred = await hashPasswordAsync(newPassword);
    current.passwordHash = nextCred.hash;
    current.passwordSalt = nextCred.salt;
    saveDb(db);
    return { ok: true };
  }

  // Bootstrap
  if (path === '/api/bootstrap' && upperMethod === 'GET') {
    const current = await getCurrentUserOrThrow(db);
    syncUpcomingNotifications(db);
    const isAdmin = current.role === 'admin';
    const isEmployee = current.role === 'employee';
    const isStaff = isAdmin || isEmployee;
    const sanitizeUserForBootstrap = (u: StoredUser): UserPublic => {
      const pub = sanitizeUser(u);
      if (isEmployee && u.role === 'client') {
        return { ...pub, whatsapp: '' };
      }
      return pub;
    };
    const sanitizeAptForRole = (a: Appointment): Appointment =>
      isEmployee ? { ...a, clientWhatsapp: '' } : a;
    const employeeCanSeeAlteration = (alts?: InspectionScheduleAlteration[]) =>
      Boolean(
        alts?.some(
          (alt) =>
            alt.requiresEmployeeSignature &&
            !alt.employeeSignature &&
            ((alt.previousEmployeeIds ?? []).includes(current.id) ||
              (alt.newEmployeeIds ?? []).includes(current.id)),
        ),
      );
    const isFullDirector = isDirectorUser(current);
    const isAreaManager = isAreaManagerUser(current);
    const canSeeArea = (areaKey: AdminAreaKey) =>
      isFullDirector || (isAreaManager && hasAdminAreaAccess(current, areaKey));

    const payload: DashboardBootstrap = {
      user: sanitizeUser(current),
      users: isAdmin
        ? canSeeArea('clients') ||
          canSeeArea('registrations') ||
          canSeeArea('agenda') ||
          canSeeArea('inspections') ||
          canSeeArea('requests') ||
          canSeeArea('proposals') ||
          canSeeArea('invoices') ||
          canSeeArea('cancelled') ||
          canSeeArea('overview')
          ? db.users.filter((u) => u.role === 'client').map(sanitizeUserForBootstrap)
          : []
        : isEmployee
          ? db.users.filter((u) => u.role === 'client').map(sanitizeUserForBootstrap)
          : [sanitizeUser(current)],
      employees: isAdmin
        ? canSeeArea('employees') ||
          canSeeArea('registrations') ||
          canSeeArea('agenda') ||
          canSeeArea('inspections') ||
          canSeeArea('requests') ||
          canSeeArea('materials') ||
          canSeeArea('overview')
          ? db.users.filter((u) => u.role === 'employee').map(sanitizeUser)
          : []
        : isEmployee
          ? db.users.filter((u) => u.role === 'employee').map(sanitizeUser)
          : [],
      admins: isFullDirector
        ? db.users.filter((u) => u.role === 'admin').map(sanitizeUser)
        : isAreaManager
          ? [sanitizeUser(current)]
          : [],
      inspections: isAdmin
        ? canSeeArea('inspections') ||
          canSeeArea('proposals') ||
          canSeeArea('agenda') ||
          canSeeArea('clients') ||
          canSeeArea('overview')
          ? db.inspections
          : []
        : isEmployee
          ? db.inspections.filter(
              (i) =>
                !i.assignedEmployeeIds?.length ||
                i.assignedEmployeeIds.includes(current.id) ||
                employeeCanSeeAlteration(i.scheduleAlterations),
            )
          : db.inspections.filter((i) => i.clientId === current.id),
      appointments: (isAdmin
        ? canSeeArea('agenda') || canSeeArea('requests') || canSeeArea('clients') || canSeeArea('overview')
          ? db.appointments.filter(
              (a) =>
                !isCustomFreeAppointment(a) ||
                !a.createdByRole ||
                a.createdByRole === 'admin',
            )
          : []
        : isEmployee
          ? db.appointments.filter((a) => {
              if (isCustomFreeAppointment(a)) {
                if (a.createdByRole === 'client') return false;
                if (a.createdByRole === 'employee') {
                  return (
                    a.createdByUserId === current.id ||
                    Boolean(a.assignedEmployeeIds?.includes(current.id))
                  );
                }
                return (
                  Boolean(a.assignedEmployeeIds?.includes(current.id)) ||
                  employeeCanSeeAlteration(a.scheduleAlterations)
                );
              }
              return (
                !a.assignedEmployeeIds?.length ||
                a.assignedEmployeeIds.includes(current.id) ||
                employeeCanSeeAlteration(a.scheduleAlterations)
              );
            })
          : db.appointments.filter(
              (a) =>
                (Boolean(a.clientId) && a.clientId === current.id) ||
                (isCustomFreeAppointment(a) &&
                  a.createdByRole === 'client' &&
                  a.createdByUserId === current.id),
            )
      ).map(sanitizeAptForRole),
      catalog:
        !isAdmin || canSeeArea('requests') || canSeeArea('overview')
          ? db.catalog
          : [],
      materialCatalog:
        !isAdmin || canSeeArea('materials') || canSeeArea('inspections') || canSeeArea('overview')
          ? db.materialCatalog ?? buildInitialMaterialCatalog()
          : [],
      materialCategories:
        !isAdmin || canSeeArea('materials') || canSeeArea('inspections') || canSeeArea('overview')
          ? db.materialCategories && db.materialCategories.length > 0
            ? db.materialCategories
            : [...DEFAULT_MATERIAL_CATEGORIES]
          : [],
      toolCatalog:
        (isAdmin && (canSeeArea('materials') || canSeeArea('overview'))) || isEmployee
          ? (db.toolCatalog ?? buildInitialToolCatalog())
          : [],
      toolCategories:
        (isAdmin && (canSeeArea('materials') || canSeeArea('overview'))) || isEmployee
          ? db.toolCategories && db.toolCategories.length > 0
            ? db.toolCategories
            : [...DEFAULT_TOOL_CATEGORIES]
          : [],
      toolNotes: isAdmin
        ? canSeeArea('materials') || canSeeArea('employees') || canSeeArea('overview')
          ? [...(db.toolNotes ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          : []
        : isEmployee
          ? (db.toolNotes ?? [])
              .filter((t) => t.employeeId === current.id)
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          : [],
      employeeMaterialNotes: isAdmin
        ? canSeeArea('materials') || canSeeArea('employees') || canSeeArea('overview')
          ? [...(db.employeeMaterialNotes ?? [])].sort((a, b) =>
              b.createdAt.localeCompare(a.createdAt),
            )
          : []
        : isEmployee
          ? (db.employeeMaterialNotes ?? [])
              .filter(
                (n) =>
                  n.employeeId === current.id ||
                  (Boolean(n.clientId || n.usageScope === 'Cliente / Obra') &&
                    (db.appointments.some(
                      (a) =>
                        (n.appointmentId ? a.id === n.appointmentId : false) &&
                        (!a.assignedEmployeeIds?.length ||
                          a.assignedEmployeeIds.includes(current.id)),
                    ) ||
                      db.inspections.some(
                        (i) =>
                          (n.inspectionId ? i.id === n.inspectionId : false) &&
                          (!i.assignedEmployeeIds?.length ||
                            i.assignedEmployeeIds.includes(current.id)),
                      ))),
              )
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          : (db.employeeMaterialNotes ?? [])
              .filter(
                (n) =>
                  n.clientId === current.id &&
                  n.status !== 'Cancelada pelo Admin' &&
                  n.financialDecision !== 'cancelled',
              )
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      serviceRequests: isAdmin
        ? canSeeArea('requests') || canSeeArea('agenda') || canSeeArea('overview')
          ? db.serviceRequests
          : []
        : isEmployee
          ? db.serviceRequests
          : db.serviceRequests.filter((r) => r.clientId === current.id),
      materialExpenses: isAdmin
        ? canSeeArea('invoices') || canSeeArea('materials') || canSeeArea('inspections')
          ? db.materialExpenses
          : []
        : isEmployee
          ? db.materialExpenses.filter((m) =>
              db.inspections.some(
                (insp) =>
                  (insp.id === m.inspectionId || insp.materialExpenseId === m.id) &&
                  (!insp.assignedEmployeeIds?.length ||
                    insp.assignedEmployeeIds.includes(current.id)),
              ) ||
              db.appointments.some(
                (apt) =>
                  apt.id === m.appointmentId &&
                  (!apt.assignedEmployeeIds?.length ||
                    apt.assignedEmployeeIds.includes(current.id)),
              ),
            )
          : db.materialExpenses.filter((m) => m.clientId === current.id),
      invoices: isAdmin
        ? canSeeArea('invoices') || canSeeArea('proposals') || canSeeArea('overview')
          ? db.invoices
          : []
        : isEmployee
          ? []
          : db.invoices.filter((inv) => inv.clientId === current.id),
      notifications: isAdmin
        ? db.notifications
            .filter((n) => n.userId === 'admin')
            .filter((n) => {
              if (isFullDirector || !n.relatedTab) return true;
              if (n.relatedTab === 'materials-finance' || n.relatedTab === 'employee-finance') {
                return canSeeArea('materials') || canSeeArea('employees') || canSeeArea('invoices');
              }
              return canSeeArea(n.relatedTab as AdminAreaKey);
            })
        : isEmployee
          ? db.notifications
              .filter((n) => n.userId === 'employee' || n.userId === current.id)
              .map((n) => ({
                ...n,
                title: n.title.replace(/Financeiro\s+/gi, ''),
                message: n.message
                  .replace(/\s*\(R\$\s*[\d.,]+[^)]*\)/g, '')
                  .replace(/R\$\s*[\d.,]+/g, 'valor conferido')
                  .replace(/\s*no seu Financeiro/gi, '')
                  .replace(/\s*do Financeiro/gi, ''),
                relatedTab:
                  n.relatedTab === 'materials-finance' || n.relatedTab === 'employee-finance'
                    ? 'materials'
                    : n.relatedTab,
              }))
          : db.notifications.filter((n) => n.userId === current.id),
      reviews: [...db.reviews]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .filter((r) =>
          isAdmin
            ? canSeeArea('reviews') || canSeeArea('overview')
            : isEmployee
              ? r.sharedWithCommunity
              : r.clientId === current.id || r.sharedWithCommunity,
        ),
      adminReports:
        isAdmin && canSeeArea('reports')
          ? [...(db.adminReports ?? [])].sort((a, b) =>
              b.createdAt.localeCompare(a.createdAt),
            )
          : [],
      planPricingConfig: {
        ...clonePlanPricingConfig(
          db.planPricingConfig ?? DEFAULT_PLAN_PRICING_CONFIG,
        ),
        tiers: {
          basico: {
            ...clonePlanPricingConfig(db.planPricingConfig ?? DEFAULT_PLAN_PRICING_CONFIG).tiers.basico,
            ...(db.planPricingConfig?.tiers?.basico ?? {}),
          },
          comfort: {
            ...clonePlanPricingConfig(db.planPricingConfig ?? DEFAULT_PLAN_PRICING_CONFIG).tiers.comfort,
            ...(db.planPricingConfig?.tiers?.comfort ?? {}),
          },
          corporativo: {
            ...clonePlanPricingConfig(db.planPricingConfig ?? DEFAULT_PLAN_PRICING_CONFIG).tiers.corporativo,
            ...(db.planPricingConfig?.tiers?.corporativo ?? {}),
          },
        },
        clientVaultMonthlyCorrectionRate:
          db.planPricingConfig?.clientVaultMonthlyCorrectionRate ?? 1.0,
        supportWhatsapp:
          db.planPricingConfig?.supportWhatsapp ?? SUPPORT_WHATSAPP_NUMBER,
        supportPhone:
          db.planPricingConfig?.supportPhone ?? '(31) 98838-4631',
      },
      unregisteredLeads:
        isAdmin && (canSeeArea('clients') || canSeeArea('cancelled'))
          ? [...(db.unregisteredLeads ?? [])].sort((a, b) =>
              b.createdAt.localeCompare(a.createdAt),
            )
          : [],
      cancellationLogs:
        isAdmin && canSeeArea('cancelled')
          ? [...(db.cancellationLogs ?? [])].sort((a, b) =>
              b.cancelledAt.localeCompare(a.cancelledAt),
            )
          : [],
    };
    return payload;
  }

  // Enforce Area & Granular Area-Action Permissions for Gestores de Área on all mutating/scoped admin routes
  {
    const sessionId = localStorage.getItem(ACTIVE_USER_KEY);
    const activeUser = sessionId ? db.users.find((u) => u.id === sessionId) : undefined;
    if (activeUser && isAreaManagerUser(activeUser)) {
      const requireAnyArea = (areas: AdminAreaKey[]) => {
        if (!areas.some((a) => hasAdminAreaAccess(activeUser, a))) {
          throw new Error(
            `Acesso bloqueado: seu perfil (${activeUser.areaName || 'Gestor de Área'}) não inclui permissão para ${areas.map(getAreaLabel).join(' / ')}.`,
          );
        }
      };
      const requireAnyAreaAction = (
        requirements: Array<{ area: AdminAreaKey; action: AdminAreaActionKey }>,
      ) => {
        const matchingAreas = Array.from(new Set(requirements.map((r) => r.area)));
        requireAnyArea(matchingAreas);
        const permitted = requirements.some((r) =>
          hasAdminAreaActionAccess(activeUser, r.area, r.action),
        );
        if (!permitted) {
          const actionNames = Array.from(
            new Set(requirements.map((r) => getAreaActionLabel(r.action))),
          ).join(' ou ');
          throw new Error(
            `Ação não permitida: "${actionNames}" não foi liberada para este Gestor de Área.`,
          );
        }
      };

      if (
        path === '/api/admin/admins' ||
        /^\/api\/admin\/admins\/[^/]+$/.test(path) ||
        /^\/api\/admin\/directors\//.test(path) ||
        path === '/api/admin/reset-all-data'
      ) {
        throw new Error('Acesso exclusivo dos Diretores.');
      }

      if (path === '/api/material-catalog' || path === '/api/tool-catalog') {
        requireAnyArea(['materials']);
      } else if (
        /^\/api\/admin\/(material-categories|material-catalog|tool-categories|tool-catalog)/.test(
          path,
        )
      ) {
        if (upperMethod === 'DELETE') {
          requireAnyAreaAction([{ area: 'materials', action: 'materials_cancel_delete' }]);
        } else if (upperMethod === 'PUT') {
          requireAnyAreaAction([
            { area: 'materials', action: 'materials_catalog_manage' },
            { area: 'materials', action: 'materials_stock_adjust' },
          ]);
        } else {
          requireAnyAreaAction([{ area: 'materials', action: 'materials_catalog_manage' }]);
        }
      } else if (
        path === '/api/tool-notes' ||
        path === '/api/employee-material-notes'
      ) {
        requireAnyAreaAction([{ area: 'materials', action: 'materials_issue_notes' }]);
      } else if (
        /^\/api\/(tool-notes|employee-material-notes)\/[^/]+\/(sign-checkout|return|sign|confirm-)/.test(
          path,
        )
      ) {
        requireAnyAreaAction([{ area: 'materials', action: 'materials_return_sign' }]);
      } else if (
        /^\/api\/admin\/(tool-notes|employee-material-notes)\/[^/]+\/financial-decision$/.test(
          path,
        )
      ) {
        requireAnyAreaAction([
          { area: 'materials', action: 'materials_financial_decide' },
          { area: 'employees', action: 'employees_finance_notes' },
          { area: 'invoices', action: 'invoices_confirm_payment' },
        ]);
      } else if (
        upperMethod === 'DELETE' &&
        (/^\/api\/tool-notes\/[^/]+$/.test(path) ||
          /^\/api\/admin\/employee-material-notes\/[^/]+$/.test(path))
      ) {
        requireAnyAreaAction([{ area: 'materials', action: 'materials_cancel_delete' }]);
      } else if (
        path === '/api/admin/appointments' ||
        path === '/api/custom-appointments'
      ) {
        requireAnyAreaAction([{ area: 'agenda', action: 'agenda_create_schedule' }]);
      } else if (
        /^\/api\/admin\/appointments\/[^/]+\/alter-schedule$/.test(path) ||
        /^\/api\/appointments\/[^/]+\/(postpone|alter-schedule)$/.test(path)
      ) {
        requireAnyAreaAction([{ area: 'agenda', action: 'agenda_alter_reschedule' }]);
      } else if (
        /^\/api\/appointments\/[^/]+\/(checkin|start|confirm-arrival|renew|complete)$/.test(
          path,
        )
      ) {
        requireAnyAreaAction([{ area: 'agenda', action: 'agenda_execute_complete' }]);
      } else if (
        /^\/api\/admin\/appointments\/[^/]+$/.test(path) ||
        /^\/api\/custom-appointments\/[^/]+$/.test(path)
      ) {
        if (upperMethod === 'DELETE') {
          requireAnyAreaAction([{ area: 'agenda', action: 'agenda_cancel_delete' }]);
        } else {
          requireAnyAreaAction([
            { area: 'agenda', action: 'agenda_alter_reschedule' },
            { area: 'agenda', action: 'agenda_execute_complete' },
          ]);
        }
      } else if (/^\/api\/appointments\/[^/]+\/google-calendar-sync$/.test(path)) {
        requireAnyAreaAction([{ area: 'agenda', action: 'agenda_google_sync' }]);
      } else if (
        /^\/api\/appointments\/[^/]+\/(cancel|cancel-employee-noshow|finalize-no-sign)$/.test(
          path,
        )
      ) {
        requireAnyAreaAction([{ area: 'agenda', action: 'agenda_cancel_delete' }]);
      } else if (
        /^\/api\/admin\/inspections\/[^/]+\/proposal$/.test(path) ||
        path === '/api/admin/plan-pricing'
      ) {
        requireAnyAreaAction([{ area: 'proposals', action: 'proposals_build_send' }]);
      } else if (
        /^\/api\/admin\/clients\/[^/]+\/(approve-documents|reject-documents|apply-discount)$/.test(
          path,
        )
      ) {
        requireAnyAreaAction([{ area: 'proposals', action: 'proposals_docs_review' }]);
      } else if (/^\/api\/admin\/clients\/[^/]+\/plan-action$/.test(path)) {
        requireAnyAreaAction([{ area: 'proposals', action: 'proposals_plan_actions' }]);
      } else if (/^\/api\/admin\/clients\/[^/]+\/early-cancellation$/.test(path)) {
        requireAnyAreaAction([{ area: 'proposals', action: 'proposals_plan_actions' }]);
      } else if (
        path === '/api/admin/inspections' ||
        /^\/api\/admin\/inspections\/[^/]+$/.test(path)
      ) {
        requireAnyAreaAction([{ area: 'inspections', action: 'inspections_create_edit' }]);
      } else if (/^\/api\/inspections\/[^/]+\/sign-admin$/.test(path)) {
        requireAnyAreaAction([{ area: 'inspections', action: 'inspections_sign_approve' }]);
      } else if (/^\/api\/admin\/inspections\/[^/]+\/alter-schedule$/.test(path)) {
        requireAnyAreaAction([{ area: 'inspections', action: 'inspections_reschedule' }]);
      } else if (
        /^\/api\/admin\/inspections\/[^/]+\/(cancel|confirm-cancel|finalize-no-sign)$/.test(
          path,
        )
      ) {
        requireAnyAreaAction([{ area: 'inspections', action: 'inspections_cancel_finalize' }]);
      } else if (path === '/api/admin/catalog' || /^\/api\/admin\/catalog\/[^/]+$/.test(path)) {
        if (upperMethod === 'DELETE') {
          requireAnyAreaAction([{ area: 'requests', action: 'requests_cancel_delete' }]);
        } else {
          requireAnyAreaAction([{ area: 'requests', action: 'requests_catalog_manage' }]);
        }
      } else if (
        /^\/api\/admin\/service-requests\/[^/]+\/(schedule|postpone|renew)$/.test(path)
      ) {
        requireAnyAreaAction([{ area: 'requests', action: 'requests_schedule_attend' }]);
      } else if (
        /^\/api\/admin\/service-requests\/[^/]+\/(cancel|confirm-cancel|finalize-no-sign|cancel-employee-noshow)$/.test(
          path,
        )
      ) {
        requireAnyAreaAction([{ area: 'requests', action: 'requests_cancel_delete' }]);
      } else if (
        /^\/api\/admin\/(invoices|material-expenses)/.test(path) ||
        /^\/api\/admin\/clients\/[^/]+\/generate-carne$/.test(path)
      ) {
        if (upperMethod === 'DELETE') {
          requireAnyAreaAction([{ area: 'invoices', action: 'invoices_adjust_cancel' }]);
        } else if (upperMethod === 'PUT' || path.includes('/pay') || path.includes('/installments')) {
          requireAnyAreaAction([
            { area: 'invoices', action: 'invoices_confirm_payment' },
            { area: 'invoices', action: 'invoices_adjust_cancel' },
          ]);
        } else {
          requireAnyAreaAction([{ area: 'invoices', action: 'invoices_generate_bill' }]);
        }
      } else if (
        path === '/api/admin/interessados' ||
        /^\/api\/admin\/unregistered-leads/.test(path)
      ) {
        if (upperMethod === 'DELETE') {
          requireAnyAreaAction([
            { area: 'clients', action: 'clients_export_cancel' },
            { area: 'registrations', action: 'registrations_cancel_backup' },
          ]);
        } else {
          requireAnyAreaAction([
            { area: 'clients', action: 'clients_manage_leads' },
            { area: 'registrations', action: 'registrations_create_edit' },
          ]);
        }
      } else if (upperMethod === 'DELETE' && /^\/api\/admin\/interessados\/[^/]+$/.test(path)) {
        requireAnyAreaAction([
          { area: 'clients', action: 'clients_export_cancel' },
          { area: 'registrations', action: 'registrations_cancel_backup' },
        ]);
      } else if (/^\/api\/admin\/users\/[^/]+\/dossier-admin-sign$/.test(path)) {
        requireAnyAreaAction([
          { area: 'registrations', action: 'registrations_evidences_sign' },
          { area: 'cancelled', action: 'cancelled_sign_export' },
        ]);
      } else if (
        /^\/api\/admin\/users\/[^/]+\/(closure-status|communication-evidences)/.test(path)
      ) {
        requireAnyAreaAction([
          { area: 'clients', action: 'clients_evidences' },
          { area: 'registrations', action: 'registrations_evidences_sign' },
          { area: 'cancelled', action: 'cancelled_manage_evidences' },
        ]);
      } else if (/^\/api\/admin\/users\/[^/]+\/export-backup$/.test(path)) {
        requireAnyAreaAction([
          { area: 'clients', action: 'clients_export_cancel' },
          { area: 'registrations', action: 'registrations_cancel_backup' },
          { area: 'employees', action: 'employees_dismiss_backup' },
          { area: 'cancelled', action: 'cancelled_sign_export' },
        ]);
      } else if (path === '/api/admin/employees' && upperMethod === 'POST') {
        throw new Error(
          'Somente o Diretor Máximo 1 pode conferir o documento de identidade, assinar e cadastrar novos funcionários.',
        );
      } else if (path === '/api/admin/employees') {
        requireAnyAreaAction([
          { area: 'employees', action: 'employees_create_edit' },
          { area: 'registrations', action: 'registrations_create_edit' },
        ]);
      } else if (upperMethod === 'DELETE' && /^\/api\/admin\/employees\/[^/]+$/.test(path)) {
        requireAnyAreaAction([
          { area: 'employees', action: 'employees_dismiss_backup' },
          { area: 'registrations', action: 'registrations_cancel_backup' },
        ]);
      } else if (/^\/api\/reviews\/[^/]+\/(share|reply|follow-up)$/.test(path)) {
        requireAnyAreaAction([{ area: 'reviews', action: 'reviews_reply_share' }]);
      } else if (path === '/api/admin/reviews' || /^\/api\/admin\/reviews\/[^/]+$/.test(path)) {
        requireAnyAreaAction([{ area: 'reviews', action: 'reviews_moderate_delete' }]);
      } else if (path === '/api/admin/reports' || /^\/api\/admin\/reports\/[^/]+$/.test(path)) {
        if (upperMethod === 'DELETE') {
          requireAnyAreaAction([{ area: 'reports', action: 'reports_delete' }]);
        } else {
          requireAnyAreaAction([{ area: 'reports', action: 'reports_create_export' }]);
        }
      }
    }
  }

  // Admin: Atualizar Tabela Global de Valores por Cômodo e Regras dos Planos
  if (path === '/api/admin/plan-pricing' && upperMethod === 'PUT') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const existingCfg = clonePlanPricingConfig(
      db.planPricingConfig ?? DEFAULT_PLAN_PRICING_CONFIG,
    );
    const hasRoomPayload =
      Array.isArray(body?.roomItems) ||
      (body?.unitPrices && typeof body.unitPrices === 'object');

    const nextRoomItems: GlobalPlanRoomItem[] = [];
    const seenKeys = new Set<string>();

    if (hasRoomPayload) {
      const rawUnits = (body?.unitPrices ?? {}) as Record<string, unknown>;
      const rawItems = Array.isArray(body?.roomItems)
        ? (body.roomItems as Array<Partial<GlobalPlanRoomItem>>)
        : null;

      if (rawItems) {
        if (rawItems.length === 0) {
          throw new Error('Mantenha pelo menos 1 cômodo ou item na tabela global.');
        }
        rawItems.forEach((raw, idx) => {
          const label = typeof raw?.label === 'string' ? raw.label.trim() : '';
          if (!label) {
            throw new Error(`Informe o nome do cômodo #${idx + 1}.`);
          }
          const price = Number(raw?.price ?? rawUnits[String(raw?.key ?? '')] ?? 0);
          if (!Number.isFinite(price) || price < 0) {
            throw new Error(`Informe um valor válido (>= 0) para ${label}.`);
          }

          let key = typeof raw?.key === 'string' ? raw.key.trim() : '';
          if (!key) {
            const slug = label
              .toLowerCase()
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .replace(/[^a-z0-9]+/g, '_')
              .replace(/^_+|_+$/g, '');
            key = `custom_${slug || 'comodo'}_${Date.now().toString(36)}_${idx}`;
          }
          while (seenKeys.has(key)) {
            key = `${key}_${idx}`;
          }
          seenKeys.add(key);

          const defaultField = ROOM_PRICING_FIELDS.find((f) => f.key === key);
          const unitLabel =
            typeof raw?.unitLabel === 'string' && raw.unitLabel.trim()
              ? raw.unitLabel.trim()
              : `por ${label.toLowerCase()}`;
          const isRoomType =
            typeof raw?.isRoomType === 'boolean'
              ? raw.isRoomType
              : (defaultField?.isRoomType ?? true);
          const rawKeywords = Array.isArray(raw?.keywords)
            ? raw.keywords
                .filter((k): k is string => typeof k === 'string' && Boolean(k.trim()))
                .map((k) => k.trim().toLowerCase())
            : defaultField?.keywords ?? [];
          const keywords = Array.from(new Set([label.toLowerCase(), ...rawKeywords]));

          nextRoomItems.push({
            key,
            label,
            unitLabel,
            price: Number(price.toFixed(2)),
            isRoomType,
            keywords,
          });
        });
      } else {
        for (const field of ROOM_PRICING_FIELDS) {
          const val = Number(rawUnits[field.key] ?? existingCfg.unitPrices[field.key] ?? field.defaultPrice);
          if (!Number.isFinite(val) || val < 0) {
            throw new Error(`Informe um valor válido (>= 0) para ${field.label}.`);
          }
          nextRoomItems.push({
            key: field.key,
            label: field.label,
            unitLabel: field.unitLabel,
            price: Number(val.toFixed(2)),
            isRoomType: field.isRoomType,
            keywords: [...field.keywords],
          });
        }
      }
    } else if (existingCfg.roomItems && existingCfg.roomItems.length > 0) {
      nextRoomItems.push(...existingCfg.roomItems);
    }

    const nextUnits: RoomUnitPrices = buildUnitPricesFromRoomItems(nextRoomItems);

    const rawTiers = (body?.tiers ?? {}) as Partial<Record<PlanTier, Record<string, unknown>>>;
    const prevTiers = db.planPricingConfig?.tiers;
    const nextTiers = {
      basico: { ...DEFAULT_PLAN_PRICING_CONFIG.tiers.basico, ...(prevTiers?.basico ?? {}) },
      comfort: { ...DEFAULT_PLAN_PRICING_CONFIG.tiers.comfort, ...(prevTiers?.comfort ?? {}) },
      corporativo: { ...DEFAULT_PLAN_PRICING_CONFIG.tiers.corporativo, ...(prevTiers?.corporativo ?? {}) },
    };

    for (const tier of ['basico', 'comfort', 'corporativo'] as PlanTier[]) {
      const src = rawTiers[tier];
      const prevRule = prevTiers?.[tier];
      const defaultLimits = getPlanLimits(tier, db.planPricingConfig);
      if (src) {
        const customName =
          typeof src.name === 'string' && src.name.trim()
            ? src.name.trim()
            : prevRule?.name || PLAN_META[tier].label;
        const baseStandard = Number(src.baseStandard ?? nextTiers[tier].baseStandard);
        const plusExtra = Number(src.plusExtra ?? nextTiers[tier].plusExtra);
        const plusExtraMode = src.plusExtraMode === 'percent' ? 'percent' : (prevRule?.plusExtraMode ?? 'fixed');
        const plusExtraPercent = Number(
          src.plusExtraPercent ?? nextTiers[tier].plusExtraPercent ?? 20,
        );
        const monthlyCashback = Number(
          src.monthlyCashback ?? nextTiers[tier].monthlyCashback,
        );
        const cashbackMode = src.cashbackMode === 'percent' ? 'percent' : (prevRule?.cashbackMode ?? 'fixed');
        const cashbackPercentOfExtra = Number(
          src.cashbackPercentOfExtra ?? nextTiers[tier].cashbackPercentOfExtra ?? 50,
        );
        const roomMultiplier = Number(
          src.roomMultiplier ?? nextTiers[tier].roomMultiplier,
        );
        const servicesLimitMonth = Number(
          src.servicesLimitMonth ?? prevRule?.servicesLimitMonth ?? defaultLimits.servicesLimit,
        );
        const emergenciesLimitMonth = Number(
          src.emergenciesLimitMonth ?? prevRule?.emergenciesLimitMonth ?? defaultLimits.emergenciesLimit,
        );
        if (
          !Number.isFinite(baseStandard) ||
          baseStandard < 0 ||
          !Number.isFinite(plusExtra) ||
          plusExtra < 0 ||
          !Number.isFinite(plusExtraPercent) ||
          plusExtraPercent < 0 ||
          !Number.isFinite(monthlyCashback) ||
          monthlyCashback < 0 ||
          !Number.isFinite(cashbackPercentOfExtra) ||
          cashbackPercentOfExtra < 0 ||
          !Number.isFinite(roomMultiplier) ||
          roomMultiplier < 0 ||
          !Number.isFinite(servicesLimitMonth) ||
          servicesLimitMonth < 0 ||
          !Number.isFinite(emergenciesLimitMonth) ||
          emergenciesLimitMonth < 0
        ) {
          throw new Error(`Valores inválidos na configuração do ${customName}.`);
        }
        nextTiers[tier] = {
          name: customName,
          baseStandard: Number(baseStandard.toFixed(2)),
          plusExtra: Number(plusExtra.toFixed(2)),
          plusExtraMode,
          plusExtraPercent: Number(plusExtraPercent.toFixed(2)),
          monthlyCashback: Number(monthlyCashback.toFixed(2)),
          cashbackMode,
          cashbackPercentOfExtra: Number(cashbackPercentOfExtra.toFixed(2)),
          roomMultiplier: Number(roomMultiplier.toFixed(2)),
          servicesLimitMonth: Math.round(servicesLimitMonth),
          emergenciesLimitMonth: Math.round(emergenciesLimitMonth),
        };
      }
    }

    const nextPromoDiscount = clonePromoDiscount(
      (body?.promoDiscount as PromoDiscountConfig | undefined) ??
        db.planPricingConfig?.promoDiscount ??
        DEFAULT_PROMO_DISCOUNT,
    );

    const correctionRateRaw =
      body?.clientVaultMonthlyCorrectionRate !== undefined
        ? Number(body.clientVaultMonthlyCorrectionRate)
        : (db.planPricingConfig?.clientVaultMonthlyCorrectionRate ?? 1.0);
    if (!Number.isFinite(correctionRateRaw) || correctionRateRaw < 0) {
      throw new Error('Informe uma taxa de correção monetária mensal válida (>= 0%).');
    }

    const nextSupportWhatsapp =
      typeof body?.supportWhatsapp === 'string' && body.supportWhatsapp.trim()
        ? body.supportWhatsapp.trim()
        : (db.planPricingConfig?.supportWhatsapp ?? SUPPORT_WHATSAPP_NUMBER);
    const nextSupportPhone =
      typeof body?.supportPhone === 'string' && body.supportPhone.trim()
        ? body.supportPhone.trim()
        : (db.planPricingConfig?.supportPhone ?? '(31) 98838-4631');

    db.planPricingConfig = {
      roomItems: nextRoomItems,
      unitPrices: nextUnits,
      tiers: nextTiers,
      promoDiscount: nextPromoDiscount,
      clientVaultMonthlyCorrectionRate: Number(correctionRateRaw.toFixed(2)),
      supportWhatsapp: nextSupportWhatsapp,
      supportPhone: nextSupportPhone,
      updatedAt: new Date().toISOString(),
    };

    // Sincroniza limites atualizados nos clientes ativos
    for (const u of db.users) {
      if (u.role === 'client') {
        syncClientCycleAndCredits(db, u);
      }
    }

    saveDb(db);
    return db.planPricingConfig;
  }

  // Admin: Criar Interessado
  if (path === '/api/admin/interessados' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const whatsapp = typeof body?.whatsapp === 'string' ? body.whatsapp.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const address =
      typeof body?.address === 'string' ? sanitizeAddressDisplay(body.address) : '';
    const password = typeof body?.password === 'string' ? body.password.trim() : '';
    const personType: 'PF' | 'PJ' = body?.personType === 'PJ' ? 'PJ' : 'PF';
    const companyFantasyName =
      typeof body?.companyFantasyName === 'string' ? body.companyFantasyName.trim() : '';
    const companyName =
      typeof body?.companyName === 'string' ? body.companyName.trim() : '';
    const companyAddress =
      typeof body?.companyAddress === 'string'
        ? sanitizeAddressDisplay(body.companyAddress)
        : '';
    const rawCpf = typeof body?.cpf === 'string' ? body.cpf.trim() : '';
    const rawCnpj = typeof body?.cnpj === 'string' ? body.cnpj.trim() : '';

    if (!name || !whatsapp || !email || !address) {
      throw new Error('Preencha Nome Completo, WhatsApp, E-mail e Endereço.');
    }
    if (personType === 'PJ' && !companyFantasyName) {
      throw new Error(
        'Para cadastro com CNPJ, informe o Nome Completo da pessoa e o Nome Fantasia do CNPJ.',
      );
    }
    if (personType === 'PF' && rawCpf && !isValidCpf(rawCpf)) {
      throw new Error('Informe um CPF válido para o cadastro.');
    }
    if (personType === 'PJ' && rawCnpj && !isValidCnpj(rawCnpj)) {
      throw new Error('Informe um CNPJ válido para o cadastro.');
    }
    if (!/^\d{6}$/.test(password)) {
      throw new Error('A senha inicial deve conter exatamente 6 dígitos numéricos.');
    }
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      throw new Error('Já existe um usuário cadastrado com este e-mail.');
    }

    const formattedCpf = personType === 'PF' && rawCpf ? formatCpf(rawCpf) : undefined;
    const formattedCnpj = personType === 'PJ' && rawCnpj ? formatCnpj(rawCnpj) : undefined;

    const cred = await hashPasswordAsync(password);
    const newUser: StoredUser = {
      id: randomId('usr'),
      name,
      email,
      whatsapp,
      address,
      role: 'client',
      status: 'Interessado',
      personType,
      companyFantasyName: personType === 'PJ' ? companyFantasyName : undefined,
      companyName: personType === 'PJ' && companyName ? companyName : undefined,
      companyAddress: personType === 'PJ' && companyAddress ? companyAddress : undefined,
      documentType: formattedCnpj ? 'CNPJ' : formattedCpf ? 'CPF' : null,
      documentNumber: formattedCnpj ?? formattedCpf ?? null,
      cpf: formattedCpf,
      cnpj: formattedCnpj,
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
      passwordHash: cred.hash,
      passwordSalt: cred.salt,
    };

    db.users.unshift(newUser);
    const convertedLeadId =
      typeof body?.convertedLeadId === 'string' ? body.convertedLeadId.trim() : '';
    if (convertedLeadId && Array.isArray(db.unregisteredLeads)) {
      const lead = db.unregisteredLeads.find((l) => l.id === convertedLeadId);
      if (lead) {
        lead.status = 'Convertido';
        lead.convertedClientId = newUser.id;
        lead.updatedAt = new Date().toISOString();
      }
    }
    saveDb(db);
    return sanitizeUser(newUser);
  }

  // Admin: Interessados sem Cadastro (dados básicos sem criar acesso nem agendar vistoria)
  if (path === '/api/admin/unregistered-leads' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const personType: 'PF' | 'PJ' = body?.personType === 'PJ' ? 'PJ' : 'PF';
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const companyFantasyName =
      typeof body?.companyFantasyName === 'string' ? body.companyFantasyName.trim() : '';
    const rawWhatsapp =
      typeof body?.whatsapp === 'string' ? body.whatsapp.trim() : '';
    const cellphone =
      (typeof body?.cellphone === 'string' ? body.cellphone.trim() : '') || rawWhatsapp;
    const whatsapp = rawWhatsapp || cellphone;
    const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const address =
      typeof body?.address === 'string' ? sanitizeAddressDisplay(body.address) : '';
    const notes = typeof body?.notes === 'string' ? body.notes.trim() : '';

    const whatsDigits = whatsapp.replace(/\D/g, '');
    const phoneDigits = phone.replace(/\D/g, '');

    if (!whatsapp && !phone) {
      throw new Error('Informe o WhatsApp ou Telefone para contato.');
    }
    if (whatsapp && whatsDigits.length < 8) {
      throw new Error('Informe um número de WhatsApp / Celular válido (mínimo 8 dígitos).');
    }
    if (phone && phoneDigits.length < 8) {
      throw new Error('Informe um número de Telefone válido (mínimo 8 dígitos).');
    }
    if (personType === 'PJ' && !companyFantasyName) {
      throw new Error('Para CNPJ, informe o Nome Fantasia do CNPJ.');
    }

    const validStatuses: UnregisteredLeadStatus[] = [
      'Recém Chegados',
      'Aguardando Contato',
      'Contatado',
      'Sem Retorno',
      'Convertido',
      'Cancelado',
    ];
    const requestedStatus =
      typeof body?.status === 'string' &&
      validStatuses.includes(body.status as UnregisteredLeadStatus)
        ? (body.status as UnregisteredLeadStatus)
        : 'Recém Chegados';

    const lead: UnregisteredLead = {
      id: randomId('lead'),
      personType,
      name: name || undefined,
      companyFantasyName: personType === 'PJ' && companyFantasyName ? companyFantasyName : undefined,
      whatsapp: whatsapp || undefined,
      cellphone: cellphone || undefined,
      phone: phone || undefined,
      email: email || undefined,
      address: address || undefined,
      notes: notes || undefined,
      status: requestedStatus,
      createdByName: current.name,
      createdAt: new Date().toISOString(),
    };

    db.unregisteredLeads = [lead, ...(db.unregisteredLeads ?? [])];
    saveDb(db);
    return lead;
  }

  const unregisteredLeadMatch = path.match(/^\/api\/admin\/unregistered-leads\/([^/]+)$/);
  if (unregisteredLeadMatch && upperMethod === 'PUT') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const lead = (db.unregisteredLeads ?? []).find(
      (l) => l.id === unregisteredLeadMatch[1],
    );
    if (!lead) throw new Error('Contato sem cadastro não encontrado.');

    if (body?.personType === 'PF' || body?.personType === 'PJ') {
      lead.personType = body.personType;
      if (body.personType === 'PF') {
        lead.companyFantasyName = undefined;
      }
    }
    if (typeof body?.name === 'string') {
      lead.name = body.name.trim() || undefined;
    }
    if (typeof body?.companyFantasyName === 'string') {
      lead.companyFantasyName = body.companyFantasyName.trim() || undefined;
    }
    if (typeof body?.whatsapp === 'string') {
      const trimmed = body.whatsapp.trim();
      if (trimmed && trimmed.replace(/\D/g, '').length < 8) {
        throw new Error('Informe um número de WhatsApp válido (mínimo 8 dígitos).');
      }
      lead.whatsapp = trimmed || undefined;
      lead.cellphone = trimmed || undefined;
    }
    if (typeof body?.cellphone === 'string') {
      const trimmed = body.cellphone.trim();
      if (trimmed && trimmed.replace(/\D/g, '').length < 8) {
        throw new Error('Informe um número de Celular válido (mínimo 8 dígitos).');
      }
      lead.cellphone = trimmed || undefined;
      if (!lead.whatsapp) lead.whatsapp = trimmed || undefined;
    }
    if (typeof body?.phone === 'string') {
      const trimmed = body.phone.trim();
      if (trimmed && trimmed.replace(/\D/g, '').length < 8) {
        throw new Error('Informe um número de Telefone válido (mínimo 8 dígitos).');
      }
      lead.phone = trimmed || undefined;
    }
    if (!lead.whatsapp && !lead.cellphone && !lead.phone) {
      throw new Error('O contato deve manter pelo menos um WhatsApp ou Telefone.');
    }
    if (typeof body?.email === 'string') {
      lead.email = body.email.trim().toLowerCase() || undefined;
    }
    if (typeof body?.address === 'string') {
      lead.address = sanitizeAddressDisplay(body.address) || undefined;
    }
    if (typeof body?.notes === 'string') {
      lead.notes = body.notes.trim() || undefined;
    }
    const validStatuses: UnregisteredLeadStatus[] = [
      'Recém Chegados',
      'Aguardando Contato',
      'Contatado',
      'Sem Retorno',
      'Convertido',
      'Cancelado',
    ];
    if (
      typeof body?.status === 'string' &&
      validStatuses.includes(body.status as UnregisteredLeadStatus)
    ) {
      const nextStatus = body.status as UnregisteredLeadStatus;
      if (nextStatus === 'Cancelado') {
        const reason =
          typeof body?.cancellationReason === 'string'
            ? body.cancellationReason.trim()
            : '';
        if (reason.length < 3) {
          throw new Error('Justifique o motivo do cancelamento (mínimo 3 caracteres).');
        }
        lead.cancellationReason = reason;
        lead.cancelledAt = new Date().toISOString();
        lead.cancelledByName = current.name;
      } else {
        lead.cancellationReason = undefined;
        lead.cancelledAt = undefined;
        lead.cancelledByName = undefined;
      }
      lead.status = nextStatus;
      if (
        (lead.status === 'Contatado' || lead.status === 'Sem Retorno') &&
        typeof body?.lastContactedAt !== 'string'
      ) {
        lead.lastContactedAt = new Date().toISOString();
      }
    }
    if (typeof body?.lastContactedAt === 'string') {
      lead.lastContactedAt = body.lastContactedAt.trim() || undefined;
    }
    lead.updatedAt = new Date().toISOString();
    saveDb(db);
    return lead;
  }

  if (unregisteredLeadMatch && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    db.unregisteredLeads = (db.unregisteredLeads ?? []).filter(
      (l) => l.id !== unregisteredLeadMatch[1],
    );
    saveDb(db);
    return { ok: true };
  }

  const clientHasSavedProgressOrHistory = (targetUser: StoredUser): boolean => {
    if (targetUser.status !== 'Interessado') return true;
    const tid = targetUser.id;
    return (
      db.inspections.some((i) => i.clientId === tid) ||
      db.appointments.some((a) => a.clientId === tid) ||
      db.serviceRequests.some((r) => r.clientId === tid) ||
      db.invoices.some((inv) => inv.clientId === tid) ||
      db.materialExpenses.some((m) => m.clientId === tid) ||
      (db.employeeMaterialNotes ?? []).some((n) => n.clientId === tid) ||
      db.reviews.some((r) => r.clientId === tid) ||
      (targetUser.contracts?.length ?? 0) > 0 ||
      (targetUser.vaultTransactions?.length ?? 0) > 0
    );
  };

  // Admin: Baixar pacote completo de dados do cliente (obrigatório antes de cancelar cadastro após Vistoria)
  const exportClientBackupMatch = path.match(/^\/api\/admin\/clients\/([^/]+)\/export-backup$/);
  if (exportClientBackupMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const targetId = exportClientBackupMatch[1];
    const targetUser = db.users.find((u) => u.id === targetId && u.role === 'client');
    if (!targetUser) throw new Error('Cliente não encontrado.');

    const nowIso = new Date().toISOString();
    const inspections = db.inspections.filter((i) => i.clientId === targetId);
    const appointments = db.appointments.filter((a) => a.clientId === targetId);
    const serviceRequests = db.serviceRequests.filter((r) => r.clientId === targetId);
    const reviews = db.reviews.filter((r) => r.clientId === targetId);
    const invoices = db.invoices.filter((inv) => inv.clientId === targetId);
    const materialExpenses = db.materialExpenses.filter((m) => m.clientId === targetId);
    const employeeMaterialNotes = (db.employeeMaterialNotes ?? []).filter(
      (n) => n.clientId === targetId,
    );
    const notifications = db.notifications.filter((n) => n.userId === targetId);
    const contracts = targetUser.contracts ?? [];

    const totalPaidAmount = Number(
      invoices
        .filter((i) => i.status === 'Pago')
        .reduce((acc, i) => acc + Number(i.totalAmount || 0), 0)
        .toFixed(2),
    );
    const totalOpenAmount = Number(
      invoices
        .filter((i) => i.status !== 'Pago')
        .reduce((acc, i) => acc + Number(i.totalAmount || 0), 0)
        .toFixed(2),
    );

    targetUser.lastFullBackupAt = nowIso;
    saveDb(db);

    const sanitizedClient = sanitizeUser(targetUser);
    const mediaUploadTimestamps = collectClientBackupUploadTimestamps(
      sanitizedClient,
      inspections,
      appointments,
      serviceRequests,
      reviews,
      employeeMaterialNotes,
    );

    const backup: ClientFullBackup = {
      backupVersion: '1.2',
      exportedAt: nowIso,
      exportedBy: `${current.name} (${current.email})`,
      entryDate: targetUser.createdAt,
      exitDate: nowIso,
      summary: {
        inspectionsCount: inspections.length,
        appointmentsCount: appointments.length,
        serviceRequestsCount: serviceRequests.length,
        reviewsCount: reviews.length,
        invoicesCount: invoices.length,
        materialExpensesCount: materialExpenses.length,
        employeeMaterialNotesCount: employeeMaterialNotes.length,
        contractsCount: contracts.length,
        notificationsCount: notifications.length,
        totalPaidAmount,
        totalOpenAmount,
      },
      client: sanitizedClient,
      contracts,
      inspections,
      appointments,
      serviceRequests,
      reviews,
      invoices,
      materialExpenses,
      employeeMaterialNotes,
      notifications,
      mediaUploadTimestamps,
    };

    return backup;
  }

  // Admin: Baixar pacote completo de dados de qualquer usuário (Cliente, Funcionário ou Administrador)
  const exportAnyUserBackupMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/export-backup$/);
  if (exportAnyUserBackupMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const targetId = exportAnyUserBackupMatch[1];
    const targetUser = db.users.find((u) => u.id === targetId);
    if (!targetUser) throw new Error('Cadastro não encontrado.');

    if (targetUser.role === 'client') {
      const nowIso = new Date().toISOString();
      const inspections = db.inspections.filter((i) => i.clientId === targetId);
      const appointments = db.appointments.filter((a) => a.clientId === targetId);
      const serviceRequests = db.serviceRequests.filter((r) => r.clientId === targetId);
      const reviews = db.reviews.filter((r) => r.clientId === targetId);
      const invoices = db.invoices.filter((inv) => inv.clientId === targetId);
      const materialExpenses = db.materialExpenses.filter((m) => m.clientId === targetId);
      const employeeMaterialNotes = (db.employeeMaterialNotes ?? []).filter(
        (n) => n.clientId === targetId,
      );
      const notifications = db.notifications.filter((n) => n.userId === targetId);
      const contracts = targetUser.contracts ?? [];

      const totalPaidAmount = Number(
        invoices
          .filter((i) => i.status === 'Pago')
          .reduce((acc, i) => acc + Number(i.totalAmount || 0), 0)
          .toFixed(2),
      );
      const totalOpenAmount = Number(
        invoices
          .filter((i) => i.status !== 'Pago')
          .reduce((acc, i) => acc + Number(i.totalAmount || 0), 0)
          .toFixed(2),
      );

      targetUser.lastFullBackupAt = nowIso;
      saveDb(db);

      const sanitizedClient = sanitizeUser(targetUser);
      const mediaUploadTimestamps = collectClientBackupUploadTimestamps(
        sanitizedClient,
        inspections,
        appointments,
        serviceRequests,
        reviews,
        employeeMaterialNotes,
      );

      const clientBackup: ClientFullBackup = {
        backupVersion: '1.2',
        exportedAt: nowIso,
        exportedBy: `${current.name} (${current.email})`,
        entryDate: targetUser.createdAt,
        exitDate: nowIso,
        summary: {
          inspectionsCount: inspections.length,
          appointmentsCount: appointments.length,
          serviceRequestsCount: serviceRequests.length,
          reviewsCount: reviews.length,
          invoicesCount: invoices.length,
          materialExpensesCount: materialExpenses.length,
          employeeMaterialNotesCount: employeeMaterialNotes.length,
          contractsCount: contracts.length,
          notificationsCount: notifications.length,
          totalPaidAmount,
          totalOpenAmount,
        },
        client: sanitizedClient,
        contracts,
        inspections,
        appointments,
        serviceRequests,
        reviews,
        invoices,
        materialExpenses,
        employeeMaterialNotes,
        notifications,
        mediaUploadTimestamps,
      };

      return clientBackup;
    }

    const nowIso = new Date().toISOString();
    const targetNameLower = targetUser.name.trim().toLowerCase();
    const inspections = db.inspections.filter(
      (i) =>
        (i.assignedEmployeeIds ?? []).includes(targetId) ||
        i.signatureEmployeeId === targetId ||
        i.employeeSignature?.signerName.trim().toLowerCase() === targetNameLower ||
        i.adminSignature?.signerName.trim().toLowerCase() === targetNameLower,
    );
    const appointments = db.appointments.filter(
      (a) =>
        (a.assignedEmployeeIds ?? []).includes(targetId) ||
        a.signatureEmployeeId === targetId ||
        a.startedByEmployeeId === targetId,
    );
    const serviceRequests = db.serviceRequests.filter(
      (r) =>
        (r.assignedEmployeeIds ?? []).includes(targetId) ||
        r.signatureEmployeeId === targetId ||
        r.startedByEmployeeId === targetId,
    );
    const reviews = db.reviews.filter(
      (r) =>
        (r.assignedEmployeeNames ?? []).some(
          (n) => n.trim().toLowerCase() === targetNameLower,
        ) || r.companyReply?.authorId === targetId,
    );
    const toolNotes = (db.toolNotes ?? []).filter(
      (n) =>
        n.employeeId === targetId ||
        (targetUser.role === 'admin' &&
          (n.createdByName.trim().toLowerCase() === targetNameLower ||
            (n.financialDecisionBy ?? '').trim().toLowerCase() === targetNameLower)),
    );
    const employeeMaterialNotes = (db.employeeMaterialNotes ?? []).filter(
      (n) =>
        n.employeeId === targetId ||
        (targetUser.role === 'admin' &&
          (n.createdByName.trim().toLowerCase() === targetNameLower ||
            (n.financialDecisionBy ?? '').trim().toLowerCase() === targetNameLower)),
    );
    const adminReports = (db.adminReports ?? []).filter(
      (r) => r.createdById === targetId,
    );
    const notifications = db.notifications.filter((n) => n.userId === targetId);

    const toolNotesTotalValue = Number(
      toolNotes
        .reduce(
          (acc, n) =>
            acc +
            (n.chargedAmount ??
              n.totalAmount ??
              n.items.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0), 0)),
          0,
        )
        .toFixed(2),
    );
    const employeeMaterialNotesTotalValue = Number(
      employeeMaterialNotes
        .reduce((acc, n) => acc + Number(n.chargedAmount ?? n.totalAmount ?? 0), 0)
        .toFixed(2),
    );

    targetUser.lastFullBackupAt = nowIso;
    saveDb(db);

    const staffBackup: StaffFullBackup = {
      backupVersion: '1.1',
      exportedAt: nowIso,
      exportedBy: `${current.name} (${current.email})`,
      entryDate: targetUser.createdAt,
      exitDate: nowIso,
      targetRole: targetUser.role,
      summary: {
        inspectionsCount: inspections.length,
        appointmentsCount: appointments.length,
        scheduledAppointmentsCount: appointments.filter(
          (a) => a.status === 'Agendado' || a.status === 'Em Andamento',
        ).length,
        cancelledAppointmentsCount: appointments.filter((a) => a.status === 'Cancelado').length,
        serviceRequestsCount: serviceRequests.length,
        reviewsCount: reviews.length,
        toolNotesCount: toolNotes.length,
        toolNotesTotalValue,
        employeeMaterialNotesCount: employeeMaterialNotes.length,
        employeeMaterialNotesTotalValue,
        adminReportsCount: adminReports.length,
        notificationsCount: notifications.length,
      },
      user: sanitizeUser(targetUser),
      inspections,
      appointments,
      serviceRequests,
      reviews,
      toolNotes,
      employeeMaterialNotes,
      adminReports,
      notifications,
    };

    return staffBackup;
  }

  // Admin: Excluir / Cancelar Cadastro de Interessado ou Cliente (exige PDF completo baixado)
  const deleteUserMatch = path.match(/^\/api\/admin\/interessados\/([^/]+)$/);
  if (deleteUserMatch && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const targetId = deleteUserMatch[1];
    const targetUser = db.users.find((u) => u.id === targetId && u.role === 'client');
    if (!targetUser) throw new Error('Cadastro não encontrado.');

    const backupAt = targetUser.lastFullBackupAt;
    if (!backupAt) {
      throw new Error(
        'O cancelamento do cadastro só é liberado após baixar o Dossiê Completo em PDF do cliente (dados cadastrais, plano, contratos, vistorias, serviços agendados e cancelados, financeiro e assinaturas).',
      );
    }
    if (clientHasSavedProgressOrHistory(targetUser)) {
      const hasNewerRecords =
        db.inspections.some((i) => i.clientId === targetId && i.createdAt > backupAt) ||
        db.serviceRequests.some((r) => r.clientId === targetId && r.createdAt > backupAt) ||
        db.invoices.some((inv) => inv.clientId === targetId && inv.createdAt > backupAt) ||
        db.materialExpenses.some((m) => m.clientId === targetId && m.createdAt > backupAt) ||
        (db.employeeMaterialNotes ?? []).some(
          (n) => n.clientId === targetId && n.createdAt > backupAt,
        ) ||
        db.reviews.some((r) => r.clientId === targetId && r.createdAt > backupAt);

      if (hasNewerRecords) {
        throw new Error(
          'Existem novos registros salvos após o último dossiê baixado. Baixe novamente o Dossiê Completo em PDF para liberar o cancelamento.',
        );
      }
    }

    const reason =
      typeof body?.cancellationReason === 'string' ? body.cancellationReason.trim() : '';
    const acceptedConditions = Array.isArray(body?.acceptedConditions)
      ? body.acceptedConditions.filter(
          (item): item is string => typeof item === 'string' && item.trim().length > 0,
        )
      : [];
    const rawSig = body?.adminSignature as Partial<InspectionSignature> | undefined;
    if (reason.length < 5) {
      throw new Error(
        'Informe o motivo do cancelamento/desligamento (mínimo 5 caracteres) antes de confirmar.',
      );
    }
    if (acceptedConditions.length < 3) {
      throw new Error(
        'Marque todas as condições obrigatórias de ciência antes de assinar e concluir.',
      );
    }
    if (
      !rawSig ||
      (rawSig.mode !== 'draw' && rawSig.mode !== 'type') ||
      typeof rawSig.data !== 'string' ||
      !rawSig.data.trim() ||
      typeof rawSig.signerName !== 'string' ||
      !rawSig.signerName.trim()
    ) {
      throw new Error(
        'A assinatura digital do Administrador declarando ciência é obrigatória para cancelar.',
      );
    }

    const bodyClosureStatus =
      typeof body?.closureStatus === 'string' &&
      VALID_CLOSURE_STATUSES.includes(body.closureStatus as ClosureStatus)
        ? (body.closureStatus as ClosureStatus)
        : targetUser.closureStatus ?? 'Encerrado com Assinatura';

    const adminDossierSig = targetUser.dossierAdminSignature;
    if (!adminDossierSig) {
      throw new Error(
        'Assine primeiro o Dossiê Completo antes de concluir o encerramento.',
      );
    }
    if (
      bodyClosureStatus === 'Encerrado com Assinatura' &&
      !targetUser.dossierClientSignature
    ) {
      throw new Error(
        'Para concluir como "Encerrado com Assinatura", é necessário que o cliente também assine o Dossiê. Caso o cliente não tenha assinado após a sua assinatura, declare "Encerrado por Decurso de Prazo - Sem Contestação após 5 dias".',
      );
    }

    finalizeClientCancellationInDb(db, {
      targetUser,
      closureStatus: bodyClosureStatus,
      reason,
      acceptedConditions,
      adminSignature: {
        mode: rawSig.mode,
        data: rawSig.data,
        signerName: rawSig.signerName.trim(),
        signedAt:
          typeof rawSig.signedAt === 'string' && rawSig.signedAt
            ? rawSig.signedAt
            : new Date().toISOString(),
      },
      cancelledByAdminId: current.id,
      cancelledByAdminName: current.name,
    });

    saveDb(db);
    return { ok: true };
  }

  // Admin: Cadastrar Colaborador / Funcionário (somente Diretor Máximo 1 com foto de identidade conferida e assinada)
  if (path === '/api/admin/employees' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    if (!isPrimaryDirector(current)) {
      throw new Error(
        'Somente o Diretor Máximo 1 pode conferir o documento de identidade, assinar e cadastrar novos funcionários.',
      );
    }

    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const whatsapp = typeof body?.whatsapp === 'string' ? body.whatsapp.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const specialty =
      typeof body?.specialty === 'string' && body.specialty.trim()
        ? body.specialty.trim()
        : 'Manutenção Geral e Vistorias';
    const password = typeof body?.password === 'string' ? body.password.trim() : '';
    const personType: 'PF' | 'PJ' = body?.personType === 'PJ' ? 'PJ' : 'PF';
    const companyFantasyName =
      typeof body?.companyFantasyName === 'string' ? body.companyFantasyName.trim() : '';
    const companyName =
      typeof body?.companyName === 'string' ? body.companyName.trim() : '';
    const address =
      typeof body?.address === 'string' && sanitizeAddressDisplay(body.address)
        ? sanitizeAddressDisplay(body.address)
        : 'Base Técnica Fabik Premium';
    const rawCpf = typeof body?.cpf === 'string' ? body.cpf.trim() : '';
    const rawCnpj = typeof body?.cnpj === 'string' ? body.cnpj.trim() : '';

    if (!name || !whatsapp || !email) {
      throw new Error('Preencha Nome Completo, WhatsApp e E-mail do colaborador.');
    }
    if (personType === 'PJ' && !companyFantasyName) {
      throw new Error(
        'Para colaborador com CNPJ, informe o Nome Completo da pessoa e o Nome Fantasia do CNPJ.',
      );
    }
    if (personType === 'PF' && rawCpf && !isValidCpf(rawCpf)) {
      throw new Error('Informe um CPF válido para o colaborador.');
    }
    if (personType === 'PJ' && rawCnpj && !isValidCnpj(rawCnpj)) {
      throw new Error('Informe um CNPJ válido para o colaborador.');
    }
    if (password.length < 6) {
      throw new Error('A senha inicial deve conter pelo menos 6 caracteres.');
    }
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      throw new Error('Já existe um usuário cadastrado com este e-mail.');
    }

    const identityVerification = validateDirector1IdentityVerification(
      current,
      body,
      'novos funcionários',
    );

    const formattedCpf = personType === 'PF' && rawCpf ? formatCpf(rawCpf) : undefined;
    const formattedCnpj = personType === 'PJ' && rawCnpj ? formatCnpj(rawCnpj) : undefined;

    const cred = await hashPasswordAsync(password);
    const newEmp: StoredUser = {
      id: randomId('emp'),
      name,
      email,
      whatsapp,
      address,
      role: 'employee',
      specialty,
      status: 'Assinante Ativo',
      personType,
      companyFantasyName: personType === 'PJ' ? companyFantasyName : undefined,
      companyName: personType === 'PJ' && companyName ? companyName : undefined,
      documentType: formattedCnpj ? 'CNPJ' : formattedCpf ? 'CPF' : null,
      documentNumber: formattedCnpj ?? formattedCpf ?? null,
      cpf: formattedCpf,
      cnpj: formattedCnpj,
      ...identityVerification,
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
      passwordHash: cred.hash,
      passwordSalt: cred.salt,
    };

    db.users.unshift(newEmp);
    saveDb(db);
    return sanitizeUser(newEmp);
  }

  // Admin: Excluir Colaborador / Funcionário
  const deleteEmpMatch = path.match(/^\/api\/admin\/employees\/([^/]+)$/);
  if (deleteEmpMatch && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const targetId = deleteEmpMatch[1];
    const targetEmp = db.users.find((u) => u.id === targetId && u.role === 'employee');
    if (!targetEmp) throw new Error('Colaborador não encontrado.');

    if (!targetEmp.lastFullBackupAt) {
      throw new Error(
        'Baixe primeiro o Dossiê Completo em PDF do funcionário antes de cancelar o cadastro.',
      );
    }

    const reason =
      typeof body?.cancellationReason === 'string' ? body.cancellationReason.trim() : '';
    const acceptedConditions = Array.isArray(body?.acceptedConditions)
      ? body.acceptedConditions.filter(
          (item): item is string => typeof item === 'string' && item.trim().length > 0,
        )
      : [];
    const rawSig = body?.adminSignature as Partial<InspectionSignature> | undefined;
    if (reason.length < 5) {
      throw new Error(
        'Informe o motivo da demissão/desligamento (mínimo 5 caracteres) antes de confirmar.',
      );
    }
    if (acceptedConditions.length < 3) {
      throw new Error(
        'Marque todas as condições obrigatórias de ciência antes de assinar e concluir.',
      );
    }
    if (
      !rawSig ||
      (rawSig.mode !== 'draw' && rawSig.mode !== 'type') ||
      typeof rawSig.data !== 'string' ||
      !rawSig.data.trim() ||
      typeof rawSig.signerName !== 'string' ||
      !rawSig.signerName.trim()
    ) {
      throw new Error(
        'A assinatura digital do Administrador declarando ciência da demissão é obrigatória.',
      );
    }

    const logEntry: CancellationAuditLog = {
      id: randomId('canc'),
      targetUserId: targetEmp.id,
      targetName: targetEmp.name,
      targetEmail: targetEmp.email,
      targetRole: targetEmp.role,
      targetDocument: targetEmp.documentNumber ?? targetEmp.cpf ?? targetEmp.cnpj ?? null,
      closureStatus:
        typeof body?.closureStatus === 'string' &&
        VALID_CLOSURE_STATUSES.includes(body.closureStatus as ClosureStatus)
          ? (body.closureStatus as ClosureStatus)
          : targetEmp.closureStatus,
      reason,
      acceptedConditions,
      adminSignature: {
        mode: rawSig.mode,
        data: rawSig.data,
        signerName: rawSig.signerName.trim(),
        signedAt:
          typeof rawSig.signedAt === 'string' && rawSig.signedAt
            ? rawSig.signedAt
            : new Date().toISOString(),
      },
      cancelledByAdminId: current.id,
      cancelledByAdminName: current.name,
      cancelledAt: new Date().toISOString(),
    };
    db.cancellationLogs = [logEntry, ...(db.cancellationLogs ?? [])];

    db.users = db.users.filter((u) => u.id !== targetId);
    db.notifications = db.notifications.filter((n) => n.userId !== targetId);
    saveDb(db);
    return { ok: true };
  }

  // Admin: Cadastrar Gestor de Área (somente Diretor Máximo 1 com foto de identidade conferida e assinada)
  if (path === '/api/admin/admins' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (!isPrimaryDirector(current)) {
      throw new Error(
        'Somente o Diretor Máximo 1 pode conferir o documento de identidade, assinar e cadastrar novos Gestores de Área.',
      );
    }

    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const whatsapp = typeof body?.whatsapp === 'string' ? body.whatsapp.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const address =
      typeof body?.address === 'string' && body.address.trim()
        ? body.address.trim()
        : 'Gestão Administrativa Fabik Premium';
    const areaName = typeof body?.areaName === 'string' ? body.areaName.trim() : '';
    const password = typeof body?.password === 'string' ? body.password.trim() : '';

    const validAreaKeys = new Set(ADMIN_AREA_OPTIONS.map((o) => o.key));
    const validServiceKeys = new Set(ADMIN_SERVICE_OPTIONS.map((o) => o.key));
    const validAreaActionMap = new Map(ADMIN_AREA_ACTION_OPTIONS.map((o) => [o.key, o]));

    const allowedAreas = Array.isArray(body?.allowedAreas)
      ? Array.from(
          new Set(
            body.allowedAreas.filter(
              (a): a is AdminAreaKey => typeof a === 'string' && validAreaKeys.has(a as AdminAreaKey),
            ),
          ),
        )
      : [];
    const allowedAreaActions = Array.isArray(body?.allowedAreaActions)
      ? Array.from(
          new Set(
            body.allowedAreaActions.filter((act): act is AdminAreaActionKey => {
              if (typeof act !== 'string') return false;
              const opt = validAreaActionMap.get(act as AdminAreaActionKey);
              return Boolean(opt && allowedAreas.includes(opt.areaKey));
            }),
          ),
        )
      : undefined;
    const allowedServices =
      allowedAreaActions !== undefined
        ? deriveLegacyServicesFromAreaActions(allowedAreaActions)
        : Array.isArray(body?.allowedServices)
          ? Array.from(
              new Set(
                body.allowedServices.filter(
                  (s): s is AdminServicePermissionKey =>
                    typeof s === 'string' && validServiceKeys.has(s as AdminServicePermissionKey),
                ),
              ),
            )
          : [];

    if (!name || !whatsapp || !email) {
      throw new Error('Preencha Nome Completo, WhatsApp e E-mail do Gestor de Área.');
    }
    if (areaName.length < 2) {
      throw new Error('Informe o nome da área de atuação do Gestor (ex.: Almoxarifado, Financeiro).');
    }
    if (allowedAreas.length === 0) {
      throw new Error('Selecione pelo menos uma área do sistema para liberar o acesso deste Gestor.');
    }
    if (password.length < 6) {
      throw new Error('A senha inicial deve conter pelo menos 6 caracteres.');
    }
    if (
      db.users.some(
        (u) => u.email.trim().length > 0 && u.email.toLowerCase() === email,
      )
    ) {
      throw new Error('Já existe um usuário cadastrado com este e-mail.');
    }

    const identityVerification = validateDirector1IdentityVerification(
      current,
      body,
      'novos gestores de área',
    );

    const cred = await hashPasswordAsync(password);
    const newAdmin: StoredUser = {
      id: randomId('adm'),
      name,
      email,
      whatsapp,
      address,
      role: 'admin',
      adminLevel: 'standard',
      areaName,
      allowedAreas,
      allowedServices,
      ...(allowedAreaActions !== undefined ? { allowedAreaActions } : {}),
      status: 'Assinante Ativo',
      documentType: null,
      documentNumber: null,
      ...identityVerification,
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
      passwordHash: cred.hash,
      passwordSalt: cred.salt,
    };

    db.users.unshift(newAdmin);
    saveDb(db);
    return sanitizeUser(newAdmin);
  }

  // Diretor Principal: Cancelar dados do 2º Diretor assinando termo (mantém a aba fixa do 2º Diretor)
  if (path === '/api/admin/directors/2/cancel' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (!isPrimaryDirector(current)) {
      throw new Error('Somente o Diretor Principal possui autorização para cancelar o 2º Diretor.');
    }

    const slot2 = db.users.find((u) => u.role === 'admin' && u.directorSlot === 2);
    if (!slot2) {
      throw new Error('Vaga do 2º Diretor não encontrada.');
    }
    if (slot2.directorSlotStatus === 'cancelled') {
      throw new Error('Os dados do 2º Diretor já foram cancelados. Preencha novos dados quando desejar.');
    }

    const reason =
      typeof body?.cancellationReason === 'string' ? body.cancellationReason.trim() : '';
    const acceptedConditions = Array.isArray(body?.acceptedConditions)
      ? body.acceptedConditions.filter(
          (item): item is string => typeof item === 'string' && item.trim().length > 0,
        )
      : [];
    const rawSig = body?.adminSignature as Partial<InspectionSignature> | undefined;

    if (reason.length < 5) {
      throw new Error('Informe o motivo do cancelamento do 2º Diretor (mínimo 5 caracteres).');
    }
    if (acceptedConditions.length < 2) {
      throw new Error('Marque todas as condições obrigatórias de ciência antes de assinar o termo.');
    }
    if (
      !rawSig ||
      (rawSig.mode !== 'draw' && rawSig.mode !== 'type') ||
      typeof rawSig.data !== 'string' ||
      !rawSig.data.trim() ||
      typeof rawSig.signerName !== 'string' ||
      !rawSig.signerName.trim()
    ) {
      throw new Error('A assinatura digital do Diretor Principal no termo de cancelamento é obrigatória.');
    }

    const nowIso = new Date().toISOString();
    const signature: InspectionSignature = {
      mode: rawSig.mode,
      data: rawSig.data,
      signerName: rawSig.signerName.trim(),
      signedAt:
        typeof rawSig.signedAt === 'string' && rawSig.signedAt ? rawSig.signedAt : nowIso,
    };

    const logEntry: CancellationAuditLog = {
      id: randomId('canc'),
      targetUserId: slot2.id,
      targetName: slot2.name,
      targetEmail: slot2.email,
      targetRole: 'admin',
      targetDirectorSlot: 2,
      targetDocument: slot2.documentNumber ?? slot2.cpf ?? slot2.cnpj ?? null,
      targetWhatsapp: slot2.whatsapp,
      targetAddress: slot2.address,
      targetCreatedAt: slot2.createdAt,
      closureStatus: 'Encerrado com Assinatura',
      reason,
      acceptedConditions,
      adminSignature: signature,
      cancelledByAdminId: current.id,
      cancelledByAdminName: current.name,
      cancelledAt: nowIso,
    };
    db.cancellationLogs = [logEntry, ...(db.cancellationLogs ?? [])];

    // Mantém a aba fixa do 2º Diretor no sistema, apagando apenas seus dados pessoais e credenciais
    slot2.name = '2º Diretor (Vaga Disponível)';
    slot2.email = '';
    slot2.whatsapp = '';
    slot2.address = '';
    slot2.passwordHash = '';
    slot2.passwordSalt = '';
    slot2.idDocumentFront = undefined;
    slot2.idDocumentBack = undefined;
    slot2.idDocumentFrontUploadedAt = undefined;
    slot2.idDocumentBackUploadedAt = undefined;
    slot2.documentsApprovalStatus = undefined;
    slot2.documentsSubmittedAt = undefined;
    slot2.documentsReviewedAt = undefined;
    slot2.documentsReviewedBy = undefined;
    slot2.identityVerifiedByDirector1Id = undefined;
    slot2.identityVerifiedByDirector1Name = undefined;
    slot2.identityVerifiedByDirector1At = undefined;
    slot2.identityDirectorSignature = undefined;
    slot2.directorSlot = 2;
    slot2.directorSlotStatus = 'cancelled';
    slot2.directorCancelledAt = nowIso;
    slot2.directorCancelledByName = current.name;
    slot2.directorCancellationReason = reason;
    slot2.directorCancellationSignature = signature;

    db.notifications = db.notifications.filter((n) => n.userId !== slot2.id);
    saveDb(db);
    return sanitizeUser(slot2);
  }

  // Diretor Principal: Preencher ou atualizar os dados do 2º Diretor fixo (exige identidade conferida e assinada pelo Diretor Máximo 1)
  if (path === '/api/admin/directors/2/assign' && upperMethod === 'PUT') {
    const current = await getCurrentUserOrThrow(db);
    if (!isPrimaryDirector(current)) {
      throw new Error(
        'Somente o Diretor Máximo 1 pode conferir a identidade, assinar e cadastrar ou alterar os dados do 2º Diretor.',
      );
    }

    const slot2 = db.users.find((u) => u.role === 'admin' && u.directorSlot === 2);
    if (!slot2) {
      throw new Error('Vaga do 2º Diretor não encontrada.');
    }

    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const whatsapp = typeof body?.whatsapp === 'string' ? body.whatsapp.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const address =
      typeof body?.address === 'string' && body.address.trim()
        ? sanitizeAddressDisplay(body.address)
        : 'Gestão Administrativa Fabik Premium';
    const password = typeof body?.password === 'string' ? body.password.trim() : '';

    if (!name || !whatsapp || !email) {
      throw new Error('Preencha Nome Completo, WhatsApp e E-mail do 2º Diretor.');
    }
    if (
      db.users.some(
        (u) =>
          u.id !== slot2.id &&
          u.email.trim().length > 0 &&
          u.email.toLowerCase() === email,
      )
    ) {
      throw new Error('Já existe outro usuário cadastrado com este e-mail.');
    }
    const wasCancelled = slot2.directorSlotStatus === 'cancelled' || !slot2.passwordHash;
    if (wasCancelled && password.length < 6) {
      throw new Error('Informe uma senha inicial de no mínimo 6 caracteres para o novo 2º Diretor.');
    }
    if (password && password.length < 6) {
      throw new Error('A nova senha deve conter pelo menos 6 caracteres.');
    }

    const hasSubmittedIdentityUpdate = Boolean(
      body?.idDocumentFront ||
        body?.idDocumentBack ||
        body?.identityDirectorSignature ||
        body?.identityConfirmedByDirector1,
    );
    const hasExistingIdentity = Boolean(
      slot2.idDocumentFront && slot2.idDocumentBack && slot2.identityDirectorSignature,
    );

    if (wasCancelled || hasSubmittedIdentityUpdate || !hasExistingIdentity) {
      const identityVerification = validateDirector1IdentityVerification(
        current,
        body,
        'o 2º Diretor (administrador)',
      );
      Object.assign(slot2, identityVerification);
    }

    slot2.name = name;
    slot2.whatsapp = whatsapp;
    slot2.email = email;
    slot2.address = address;
    slot2.role = 'admin';
    slot2.adminLevel = 'master';
    slot2.directorSlot = 2;
    slot2.directorSlotStatus = 'active';
    if (wasCancelled) {
      slot2.createdAt = new Date().toISOString();
      slot2.directorCancelledAt = undefined;
      slot2.directorCancelledByName = undefined;
      slot2.directorCancellationReason = undefined;
      slot2.directorCancellationSignature = undefined;
    }
    if (password) {
      const cred = await hashPasswordAsync(password);
      slot2.passwordHash = cred.hash;
      slot2.passwordSalt = cred.salt;
    }

    saveDb(db);
    return sanitizeUser(slot2);
  }

  // Admin: Excluir Gestor de Área (Diretores fixos não podem ser removidos)
  const deleteAdminMatch = path.match(/^\/api\/admin\/admins\/([^/]+)$/);
  if (deleteAdminMatch && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    if (!isDirectorUser(current)) {
      throw new Error('Somente os Diretores podem cancelar Gestores de Área.');
    }

    const targetId = deleteAdminMatch[1];
    if (targetId === current.id) {
      throw new Error('Você não pode remover sua própria conta em uso.');
    }
    const adminList = db.users.filter((u) => u.role === 'admin');
    const targetAdmin = adminList.find((u) => u.id === targetId);
    if (!targetAdmin) throw new Error('Administrador não encontrado.');

    if (isDirectorUser(targetAdmin)) {
      throw new Error(
        'Os dois Diretores são fixos no sistema e não podem ser removidos. Para desligar o 2º Diretor, utilize a opção Cancelar Diretor (limpa apenas os dados mantendo a aba).',
      );
    }

    if (!targetAdmin.lastFullBackupAt) {
      throw new Error(
        'Baixe primeiro o Dossiê Completo em PDF do Gestor de Área antes de cancelar o cadastro.',
      );
    }

    const reason =
      typeof body?.cancellationReason === 'string' ? body.cancellationReason.trim() : '';
    const acceptedConditions = Array.isArray(body?.acceptedConditions)
      ? body.acceptedConditions.filter(
          (item): item is string => typeof item === 'string' && item.trim().length > 0,
        )
      : [];
    const rawSig = body?.adminSignature as Partial<InspectionSignature> | undefined;
    if (reason.length < 5) {
      throw new Error(
        'Informe o motivo do desligamento do Gestor de Área (mínimo 5 caracteres) antes de confirmar.',
      );
    }
    if (acceptedConditions.length < 3) {
      throw new Error(
        'Marque todas as condições obrigatórias de ciência antes de assinar e concluir.',
      );
    }
    if (
      !rawSig ||
      (rawSig.mode !== 'draw' && rawSig.mode !== 'type') ||
      typeof rawSig.data !== 'string' ||
      !rawSig.data.trim() ||
      typeof rawSig.signerName !== 'string' ||
      !rawSig.signerName.trim()
    ) {
      throw new Error(
        'A assinatura digital do Diretor declarando ciência do desligamento é obrigatória.',
      );
    }

    const logEntry: CancellationAuditLog = {
      id: randomId('canc'),
      targetUserId: targetAdmin.id,
      targetName: targetAdmin.name,
      targetEmail: targetAdmin.email,
      targetRole: targetAdmin.role,
      targetAreaName: targetAdmin.areaName,
      targetDocument: targetAdmin.documentNumber ?? targetAdmin.cpf ?? targetAdmin.cnpj ?? null,
      closureStatus:
        typeof body?.closureStatus === 'string' &&
        VALID_CLOSURE_STATUSES.includes(body.closureStatus as ClosureStatus)
          ? (body.closureStatus as ClosureStatus)
          : targetAdmin.closureStatus,
      reason,
      acceptedConditions,
      adminSignature: {
        mode: rawSig.mode,
        data: rawSig.data,
        signerName: rawSig.signerName.trim(),
        signedAt:
          typeof rawSig.signedAt === 'string' && rawSig.signedAt
            ? rawSig.signedAt
            : new Date().toISOString(),
      },
      cancelledByAdminId: current.id,
      cancelledByAdminName: current.name,
      cancelledAt: new Date().toISOString(),
    };
    db.cancellationLogs = [logEntry, ...(db.cancellationLogs ?? [])];

    db.users = db.users.filter((u) => u.id !== targetId);
    db.notifications = db.notifications.filter((n) => n.userId !== targetId);
    saveDb(db);
    return { ok: true };
  }

  // Admin: Atualizar Dados de Cadastro (Cliente, Funcionário ou Administrador)
  const updateUserMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
  if (updateUserMatch && upperMethod === 'PUT') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const targetId = updateUserMatch[1];
    const target = db.users.find((u) => u.id === targetId);
    if (!target) throw new Error('Cadastro não encontrado.');

    if (isAreaManagerUser(current)) {
      if (target.role === 'admin') {
        throw new Error('Gestores de Área não têm permissão para editar Diretores ou outros Gestores.');
      }
      const requiredArea: AdminAreaKey[] =
        target.role === 'employee'
          ? ['employees', 'registrations']
          : ['clients', 'registrations'];
      if (!requiredArea.some((a) => hasAdminAreaAccess(current, a))) {
        throw new Error('Seu perfil de Gestor de Área não possui permissão para editar este cadastro.');
      }
      const canEditTarget =
        target.role === 'employee'
          ? hasAdminAreaActionAccess(current, 'employees', 'employees_create_edit') ||
            hasAdminAreaActionAccess(current, 'registrations', 'registrations_create_edit')
          : hasAdminAreaActionAccess(current, 'clients', 'clients_manage_leads') ||
            hasAdminAreaActionAccess(current, 'registrations', 'registrations_create_edit');
      if (!canEditTarget) {
        throw new Error('A função de cadastrar e editar registros não foi liberada para este Gestor de Área.');
      }
    }

    if (target.role === 'admin') {
      if (target.directorSlot === 1 && !isPrimaryDirector(current)) {
        throw new Error('Somente o Diretor Principal pode editar os dados da Diretoria Principal.');
      }
      if (target.directorSlot === 2 && !isPrimaryDirector(current) && current.id !== target.id) {
        throw new Error('Somente o Diretor Principal pode alterar os dados do 2º Diretor.');
      }
      if (!isDirectorUser(target) && !isDirectorUser(current)) {
        throw new Error('Somente os Diretores podem editar Gestores de Área.');
      }
    }

    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const whatsapp = typeof body?.whatsapp === 'string' ? body.whatsapp.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const address =
      typeof body?.address === 'string' ? sanitizeAddressDisplay(body.address) : target.address;
    const specialty = typeof body?.specialty === 'string' ? body.specialty.trim() : '';
    const newPassword = typeof body?.password === 'string' ? body.password.trim() : '';
    const bodyClosureStatus =
      typeof body?.closureStatus === 'string' &&
      VALID_CLOSURE_STATUSES.includes(body.closureStatus as ClosureStatus)
        ? (body.closureStatus as ClosureStatus)
        : body?.closureStatus === ''
          ? null
          : undefined;
    const bodyPersonType =
      body?.personType === 'PJ' ? 'PJ' : body?.personType === 'PF' ? 'PF' : undefined;
    const bodyFantasyName =
      typeof body?.companyFantasyName === 'string' ? body.companyFantasyName.trim() : undefined;
    const bodyCompanyName =
      typeof body?.companyName === 'string' ? body.companyName.trim() : undefined;
    const bodyCpf = typeof body?.cpf === 'string' ? body.cpf.trim() : undefined;
    const bodyCnpj = typeof body?.cnpj === 'string' ? body.cnpj.trim() : undefined;
    const supportsPersonType = target.role === 'client' || target.role === 'employee';
    const nextPersonType = supportsPersonType
      ? (bodyPersonType ?? target.personType ?? 'PF')
      : undefined;

    if (!name || !whatsapp || !email) {
      throw new Error('Nome Completo, WhatsApp e E-mail são obrigatórios.');
    }
    if (
      supportsPersonType &&
      nextPersonType === 'PJ' &&
      bodyFantasyName !== undefined &&
      !bodyFantasyName
    ) {
      throw new Error('Informe o Nome Fantasia do CNPJ para cadastro Pessoa Jurídica.');
    }
    if (supportsPersonType && nextPersonType === 'PF' && bodyCpf && !isValidCpf(bodyCpf)) {
      throw new Error('Informe um CPF válido.');
    }
    if (supportsPersonType && nextPersonType === 'PJ' && bodyCnpj && !isValidCnpj(bodyCnpj)) {
      throw new Error('Informe um CNPJ válido.');
    }
    if (
      db.users.some(
        (u) =>
          u.id !== targetId &&
          u.email.trim().length > 0 &&
          u.email.toLowerCase() === email,
      )
    ) {
      throw new Error('Já existe outro usuário cadastrado com este e-mail.');
    }
    if (newPassword && newPassword.length < 6) {
      throw new Error('A nova senha deve conter pelo menos 6 caracteres.');
    }

    target.name = name;
    target.whatsapp = whatsapp;
    target.email = email;
    if (address) target.address = address;
    if (bodyClosureStatus !== undefined) {
      target.closureStatus = bodyClosureStatus || undefined;
    }
    if (target.role === 'employee') {
      if (specialty) {
        target.specialty = specialty;
      }
    }
    if (target.role === 'admin' && !isDirectorUser(target)) {
      if (typeof body?.areaName === 'string') {
        const nextAreaName = body.areaName.trim();
        if (nextAreaName.length < 2) {
          throw new Error('Informe o nome da área de atuação do Gestor.');
        }
        target.areaName = nextAreaName;
      }
      if (Array.isArray(body?.allowedAreas)) {
        const validAreaKeys = new Set(ADMIN_AREA_OPTIONS.map((o) => o.key));
        const nextAreas = Array.from(
          new Set(
            body.allowedAreas.filter(
              (a): a is AdminAreaKey =>
                typeof a === 'string' && validAreaKeys.has(a as AdminAreaKey),
            ),
          ),
        );
        if (nextAreas.length === 0) {
          throw new Error('Selecione pelo menos uma área de acesso para o Gestor.');
        }
        target.allowedAreas = nextAreas;
      }
      if (Array.isArray(body?.allowedAreaActions)) {
        const activeAreas = new Set(target.allowedAreas ?? []);
        const validActionMap = new Map(ADMIN_AREA_ACTION_OPTIONS.map((o) => [o.key, o]));
        const nextActions = Array.from(
          new Set(
            body.allowedAreaActions.filter((act): act is AdminAreaActionKey => {
              if (typeof act !== 'string') return false;
              const opt = validActionMap.get(act as AdminAreaActionKey);
              return Boolean(opt && activeAreas.has(opt.areaKey));
            }),
          ),
        );
        target.allowedAreaActions = nextActions;
        target.allowedServices = deriveLegacyServicesFromAreaActions(nextActions);
      } else if (Array.isArray(body?.allowedServices)) {
        const validServiceKeys = new Set(ADMIN_SERVICE_OPTIONS.map((o) => o.key));
        target.allowedServices = Array.from(
          new Set(
            body.allowedServices.filter(
              (s): s is AdminServicePermissionKey =>
                typeof s === 'string' && validServiceKeys.has(s as AdminServicePermissionKey),
            ),
          ),
        );
      }
      target.adminLevel = 'standard';
    }
    const existingCpf = (
      target.cpf ||
      (target.documentType === 'CPF' ? target.documentNumber : '') ||
      ''
    ).trim();

    if (supportsPersonType) {
      if (existingCpf && bodyPersonType === 'PJ' && (target.personType === 'PF' || target.documentType === 'CPF')) {
        throw new Error('Depois que um CPF é cadastrado, não é possível editar ou alterar para CNPJ.');
      }
      if (existingCpf && bodyCpf !== undefined) {
        const normalizedNewCpf = bodyCpf ? formatCpf(bodyCpf) : '';
        if (!normalizedNewCpf || normalizedNewCpf !== formatCpf(existingCpf)) {
          throw new Error('Depois que um CPF é cadastrado, não é possível editá-lo.');
        }
      }
      if (bodyPersonType) {
        target.personType = bodyPersonType;
        if (bodyPersonType === 'PF') {
          target.companyFantasyName = undefined;
          target.companyName = undefined;
          target.cnpj = undefined;
          if (target.documentType === 'CNPJ') {
            target.documentType = target.cpf ? 'CPF' : null;
            target.documentNumber = target.cpf ?? null;
          }
        }
      }
      if (bodyFantasyName !== undefined && (target.personType ?? 'PF') === 'PJ') {
        target.companyFantasyName = bodyFantasyName || undefined;
      }
      if (bodyCompanyName !== undefined && (target.personType ?? 'PF') === 'PJ') {
        target.companyName = bodyCompanyName || undefined;
      }
      if ((target.personType ?? 'PF') === 'PF' && bodyCpf !== undefined && !existingCpf) {
        if (bodyCpf) {
          const formatted = formatCpf(bodyCpf);
          target.cpf = formatted;
          target.documentType = 'CPF';
          target.documentNumber = formatted;
        } else {
          target.cpf = undefined;
          target.documentType = null;
          target.documentNumber = null;
        }
      }
      if ((target.personType ?? 'PF') === 'PJ' && bodyCnpj !== undefined) {
        if (bodyCnpj) {
          const formatted = formatCnpj(bodyCnpj);
          target.cnpj = formatted;
          target.documentType = 'CNPJ';
          target.documentNumber = formatted;
        } else {
          target.cnpj = undefined;
          target.documentType = null;
          target.documentNumber = null;
        }
      }
    }

    if (
      (target.role === 'employee' || target.role === 'admin') &&
      Boolean(
        body?.idDocumentFront ||
          body?.idDocumentBack ||
          body?.identityDirectorSignature ||
          body?.identityConfirmedByDirector1,
      )
    ) {
      const identityVerification = validateDirector1IdentityVerification(
        current,
        body,
        target.role === 'employee' ? 'funcionário' : 'gestor/administrador',
      );
      Object.assign(target, identityVerification);
    }

    if (newPassword) {
      const cred = await hashPasswordAsync(newPassword);
      target.passwordHash = cred.hash;
      target.passwordSalt = cred.salt;
    }

    if (target.role === 'client') {
      db.inspections.forEach((insp) => {
        if (insp.clientId === target.id) {
          insp.clientName = target.name;
          insp.clientAddress = target.address;
        }
      });
      db.appointments.forEach((apt) => {
        if (apt.clientId === target.id) {
          apt.clientName = target.name;
          apt.clientWhatsapp = target.whatsapp;
          apt.address = target.address;
        }
      });
      db.serviceRequests.forEach((req) => {
        if (req.clientId === target.id) req.clientName = target.name;
      });
      db.materialExpenses.forEach((exp) => {
        if (exp.clientId === target.id) exp.clientName = target.name;
      });
      db.invoices.forEach((inv) => {
        if (inv.clientId === target.id) inv.clientName = target.name;
      });
    } else if (target.role === 'employee') {
      db.inspections.forEach((insp) => {
        const ids = insp.assignedEmployeeIds ?? [];
        const idx = ids.indexOf(target.id);
        if (idx >= 0) {
          const names = [...(insp.assignedEmployeeNames ?? [])];
          const phones = [...(insp.assignedEmployeePhones ?? ids.map(() => ''))];
          names[idx] = target.name;
          phones[idx] = target.whatsapp;
          insp.assignedEmployeeNames = names;
          insp.assignedEmployeePhones = phones;
        }
        if (insp.signatureEmployeeId === target.id) {
          insp.signatureEmployeeName = target.name;
        }
      });
      db.appointments.forEach((apt) => {
        const ids = apt.assignedEmployeeIds ?? [];
        const idx = ids.indexOf(target.id);
        if (idx >= 0) {
          const names = [...(apt.assignedEmployeeNames ?? [])];
          const phones = [...(apt.assignedEmployeePhones ?? ids.map(() => ''))];
          names[idx] = target.name;
          phones[idx] = target.whatsapp;
          apt.assignedEmployeeNames = names;
          apt.assignedEmployeePhones = phones;
        }
        if (apt.signatureEmployeeId === target.id) {
          apt.signatureEmployeeName = target.name;
        }
      });
    }

    saveDb(db);
    return sanitizeUser(target);
  }

  // Admin: Assinar Dossiê Completo e enviar para assinatura do Cliente
  const dossierAdminSignMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/dossier-admin-sign$/);
  if (dossierAdminSignMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const target = db.users.find(
      (u) => u.id === dossierAdminSignMatch[1] && u.role === 'client',
    );
    if (!target) throw new Error('Cadastro de cliente não encontrado.');
    if (!target.lastFullBackupAt) {
      throw new Error('Baixe primeiro o Dossiê Completo em PDF antes de assinar.');
    }

    const rawSig = body?.adminSignature as Partial<InspectionSignature> | undefined;
    if (
      !rawSig ||
      (rawSig.mode !== 'draw' && rawSig.mode !== 'type') ||
      typeof rawSig.data !== 'string' ||
      !rawSig.data.trim() ||
      typeof rawSig.signerName !== 'string' ||
      !rawSig.signerName.trim()
    ) {
      throw new Error('A assinatura digital do Administrador no Dossiê é obrigatória.');
    }

    const nowIso = new Date().toISOString();
    target.dossierAdminSignature = {
      mode: rawSig.mode,
      data: rawSig.data,
      signerName: rawSig.signerName.trim(),
      signedAt:
        typeof rawSig.signedAt === 'string' && rawSig.signedAt ? rawSig.signedAt : nowIso,
    };
    target.dossierAdminSignedAt = target.dossierAdminSignature.signedAt;
    target.dossierSentToClientAt = nowIso;
    target.dossierClientDownloadedAt = undefined;

    addNotification(db, {
      userId: target.id,
      title: 'Dossiê de Encerramento Aguardando Sua Assinatura',
      message: `O Dossiê completo de encerramento do seu cadastro foi assinado pela administração (${current.name}). Baixe o Dossiê em PDF para conferir e liberar a sua assinatura digital no portal.`,
      level: 'urgent',
      relatedTab: 'overview',
    });

    saveDb(db);
    return sanitizeUser(target);
  }

  // Cliente: Baixar seu próprio Dossiê Completo em PDF para conferência antes de assinar
  if (path === '/api/client/export-dossier' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') throw new Error('Disponível apenas para o cliente.');

    const nowIso = new Date().toISOString();
    const targetId = current.id;
    const inspections = db.inspections.filter((i) => i.clientId === targetId);
    const appointments = db.appointments.filter((a) => a.clientId === targetId);
    const serviceRequests = db.serviceRequests.filter((r) => r.clientId === targetId);
    const reviews = db.reviews.filter((r) => r.clientId === targetId);
    const invoices = db.invoices.filter((inv) => inv.clientId === targetId);
    const materialExpenses = db.materialExpenses.filter((m) => m.clientId === targetId);
    const employeeMaterialNotes = (db.employeeMaterialNotes ?? []).filter(
      (n) => n.clientId === targetId,
    );
    const notifications = db.notifications.filter((n) => n.userId === targetId);
    const contracts = current.contracts ?? [];

    const totalPaidAmount = Number(
      invoices
        .filter((i) => i.status === 'Pago')
        .reduce((acc, i) => acc + Number(i.totalAmount || 0), 0)
        .toFixed(2),
    );
    const totalOpenAmount = Number(
      invoices
        .filter((i) => i.status !== 'Pago')
        .reduce((acc, i) => acc + Number(i.totalAmount || 0), 0)
        .toFixed(2),
    );

    current.dossierClientDownloadedAt = nowIso;
    saveDb(db);

    const sanitizedClient = sanitizeUser(current);
    const mediaUploadTimestamps = collectClientBackupUploadTimestamps(
      sanitizedClient,
      inspections,
      appointments,
      serviceRequests,
      reviews,
      employeeMaterialNotes,
    );

    const clientBackup: ClientFullBackup = {
      backupVersion: '1.2',
      exportedAt: nowIso,
      exportedBy: `${current.name} (${current.email})`,
      entryDate: current.createdAt,
      exitDate: nowIso,
      summary: {
        inspectionsCount: inspections.length,
        appointmentsCount: appointments.length,
        serviceRequestsCount: serviceRequests.length,
        reviewsCount: reviews.length,
        invoicesCount: invoices.length,
        materialExpensesCount: materialExpenses.length,
        employeeMaterialNotesCount: employeeMaterialNotes.length,
        contractsCount: contracts.length,
        notificationsCount: notifications.length,
        totalPaidAmount,
        totalOpenAmount,
      },
      client: sanitizedClient,
      contracts,
      inspections,
      appointments,
      serviceRequests,
      reviews,
      invoices,
      materialExpenses,
      employeeMaterialNotes,
      notifications,
      mediaUploadTimestamps,
    };

    return clientBackup;
  }

  // Cliente: Assinar Dossiê Completo de Encerramento
  if (path === '/api/client/dossier-sign' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') throw new Error('Disponível apenas para o cliente.');

    if (!current.dossierAdminSignature) {
      throw new Error(
        'O Dossiê de encerramento ainda não foi assinado e enviado pela administração.',
      );
    }

    const sentOrAdminSignedAt =
      current.dossierSentToClientAt || current.dossierAdminSignedAt;
    if (
      !current.dossierClientDownloadedAt ||
      (sentOrAdminSignedAt && current.dossierClientDownloadedAt < sentOrAdminSignedAt)
    ) {
      throw new Error(
        'É obrigatório baixar o Dossiê Completo em PDF antes de registrar sua assinatura digital.',
      );
    }

    const rawSig = body?.clientSignature as Partial<InspectionSignature> | undefined;
    if (
      !rawSig ||
      (rawSig.mode !== 'draw' && rawSig.mode !== 'type') ||
      typeof rawSig.data !== 'string' ||
      !rawSig.data.trim() ||
      typeof rawSig.signerName !== 'string' ||
      !rawSig.signerName.trim()
    ) {
      throw new Error('Sua assinatura digital é obrigatória para confirmar o Dossiê.');
    }

    const nowIso = new Date().toISOString();
    current.dossierClientSignature = {
      mode: rawSig.mode,
      data: rawSig.data,
      signerName: rawSig.signerName.trim(),
      signedAt:
        typeof rawSig.signedAt === 'string' && rawSig.signedAt ? rawSig.signedAt : nowIso,
    };
    current.dossierClientSignedAt = current.dossierClientSignature.signedAt;
    if (!current.closureStatus) {
      current.closureStatus = 'Encerrado com Assinatura';
    }

    addNotification(db, {
      userId: 'admin',
      title: `Dossiê Assinado pelo Cliente — ${current.name}`,
      message: `${current.name} conferiu e assinou digitalmente o Dossiê de Encerramento. Assim que o cliente baixar o Dossiê assinado pelas duas partes, o cadastro será encerrado automaticamente (ou finalize na aba Cancelados).`,
      level: 'info',
      relatedTab: 'cancelled',
    });

    saveDb(db);
    return sanitizeUser(current);
  }

  // Cliente: Encerrar automaticamente o próprio cadastro após assinar e baixar o Dossiê assinado pelas duas partes
  if (path === '/api/client/finalize-self-cancellation' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') throw new Error('Disponível apenas para o cliente.');

    if (!current.dossierAdminSignature) {
      throw new Error(
        'O Dossiê de encerramento ainda não foi assinado pela administração.',
      );
    }
    if (!current.dossierClientSignature) {
      throw new Error(
        'Assine digitalmente o Dossiê antes de concluir o encerramento.',
      );
    }

    const signedRef =
      current.dossierClientSignedAt ||
      current.dossierClientSignature.signedAt ||
      current.dossierSentToClientAt ||
      current.dossierAdminSignedAt;
    if (
      !current.dossierClientDownloadedAt ||
      (signedRef && current.dossierClientDownloadedAt < signedRef)
    ) {
      throw new Error(
        'Baixe o Dossiê Completo assinado pelas duas partes em PDF antes de encerrar o cadastro.',
      );
    }

    finalizeClientCancellationInDb(db, {
      targetUser: current,
      closureStatus: 'Encerrado com Assinatura',
      reason:
        'Encerramento concluído automaticamente após assinatura e download pelo cliente do Dossiê assinado pelas duas partes.',
      acceptedConditions: [
        'Dossiê completo em PDF assinado pelo Administrador e pelo Cliente e baixado pelo cliente antes do encerramento automático do cadastro.',
      ],
      adminSignature: current.dossierAdminSignature,
      cancelledByAdminId: 'self-closure',
      cancelledByAdminName:
        current.dossierAdminSignature.signerName || 'Administrador',
    });

    addNotification(db, {
      userId: 'admin',
      title: `Cadastro Encerrado pelo Cliente — ${current.name}`,
      message: `${current.name} assinou e baixou o Dossiê assinado pelas duas partes. O cadastro foi removido do sistema ativo e mantido apenas na aba Cancelados.`,
      level: 'info',
      relatedTab: 'cancelled',
    });

    localStorage.removeItem(ACTIVE_USER_KEY);
    saveDb(db);
    return { ok: true };
  }

  // Admin: Atualizar Status do Encerramento do Cadastro (Seção 10)
  const closureStatusMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/closure-status$/);
  if (closureStatusMatch && upperMethod === 'PUT') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const target = db.users.find((u) => u.id === closureStatusMatch[1]);
    if (!target) throw new Error('Cadastro não encontrado.');

    const rawStatus = typeof body?.closureStatus === 'string' ? body.closureStatus.trim() : '';
    if (!rawStatus) {
      target.closureStatus = undefined;
    } else if (VALID_CLOSURE_STATUSES.includes(rawStatus as ClosureStatus)) {
      if (target.role === 'client') {
        if (!target.lastFullBackupAt || !target.dossierAdminSignature) {
          throw new Error(
            'Gere o Dossiê Completo em PDF e assine o Dossiê antes de definir o Status do Encerramento.',
          );
        }
        if (
          rawStatus === 'Encerrado com Assinatura' &&
          !target.dossierClientSignature
        ) {
          throw new Error(
            'O cliente ainda não assinou o Dossiê. Aguarde a assinatura do cliente ou declare "Encerrado por Decurso de Prazo - Sem Contestação após 5 dias".',
          );
        }
      }
      target.closureStatus = rawStatus as ClosureStatus;
    } else {
      throw new Error('Status de encerramento inválido.');
    }
    saveDb(db);
    return sanitizeUser(target);
  }

  // Admin: Registrar Evidência de Atendimento / Comunicação (Seção 10)
  const addEvidenceMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/communication-evidences$/);
  if (addEvidenceMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const target = db.users.find((u) => u.id === addEvidenceMatch[1]);
    if (!target) throw new Error('Cadastro não encontrado.');

    const rawChannel = typeof body?.channel === 'string' ? body.channel.trim() : '';
    const channel: CommunicationChannel = VALID_COMM_CHANNELS.includes(
      rawChannel as CommunicationChannel,
    )
      ? (rawChannel as CommunicationChannel)
      : 'WhatsApp Texto';
    const occurredAt =
      typeof body?.occurredAt === 'string' && body.occurredAt.trim()
        ? body.occurredAt.trim()
        : new Date().toISOString();
    const summary = typeof body?.summary === 'string' ? body.summary.trim() : '';
    if (summary.length < 3) {
      throw new Error('Descreva o resumo da manifestação / atendimento (mínimo 3 caracteres).');
    }

    const attachmentRef =
      typeof body?.attachmentRef === 'string' && body.attachmentRef.trim()
        ? body.attachmentRef.trim()
        : undefined;
    const attachmentName =
      typeof body?.attachmentName === 'string' && body.attachmentName.trim()
        ? body.attachmentName.trim()
        : undefined;
    const attachmentMimeType =
      typeof body?.attachmentMimeType === 'string' && body.attachmentMimeType.trim()
        ? body.attachmentMimeType.trim()
        : undefined;
    const attachmentUploadedAt =
      attachmentRef
        ? typeof body?.attachmentUploadedAt === 'string' && body.attachmentUploadedAt.trim()
          ? body.attachmentUploadedAt.trim()
          : getMediaUploadTimestamp(attachmentRef) || new Date().toISOString()
        : undefined;

    const evidence: CommunicationEvidence = {
      id: randomId('ev'),
      occurredAt,
      channel,
      summary,
      attachmentRef,
      attachmentName,
      attachmentMimeType,
      attachmentUploadedAt,
      recordedBy: current.name,
    };

    target.communicationEvidences = [evidence, ...(target.communicationEvidences ?? [])];
    saveDb(db);
    return { evidence, user: sanitizeUser(target) };
  }

  // Admin: Remover Evidência de Comunicação (Seção 10)
  const delEvidenceMatch = path.match(
    /^\/api\/admin\/users\/([^/]+)\/communication-evidences\/([^/]+)$/,
  );
  if (delEvidenceMatch && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const target = db.users.find((u) => u.id === delEvidenceMatch[1]);
    if (!target) throw new Error('Cadastro não encontrado.');

    target.communicationEvidences = (target.communicationEvidences ?? []).filter(
      (ev) => ev.id !== delEvidenceMatch[2],
    );
    saveDb(db);
    return sanitizeUser(target);
  }

  // Admin ou Colaborador: Criar Vistoria
  if (path === '/api/admin/inspections' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin' && current.role !== 'employee') {
      throw new Error('Acesso restrito à equipe técnica e administração.');
    }

    const clientId = typeof body?.clientId === 'string' ? body.clientId : '';
    const client = db.users.find((u) => u.id === clientId && u.role === 'client');
    if (!client) throw new Error('Cliente ou interessado não encontrado.');

    const category: InspectionCategory =
      body?.category === 'Vistoria de Serviço'
        ? 'Vistoria de Serviço'
        : 'Vistoria Inicial';

    if (category === 'Vistoria Inicial') {
      const initialBlock = getClientInitialInspectionBlock(
        client.id,
        db.inspections,
        db.appointments,
      );
      if (initialBlock.blocked) {
        throw new Error(initialBlock.reason);
      }
    }

    if (body?.status === 'Aguardando Assinatura') {
      throw new Error(
        'Não é possível enviar ou concluir a vistoria antes de o funcionário chegar ao imóvel, confirmar a chegada e o cliente assinar confirmando que aceitou ele na casa.',
      );
    }

    const incomingRooms = Array.isArray(body?.rooms) ? (body.rooms as InspectionRoom[]) : [];
    const hasIncomingPhotosOrSummary =
      (typeof body?.technicalSummary === 'string' && body.technicalSummary.trim().length > 0) ||
      incomingRooms.some(
        (r) =>
          (r.photos?.length ?? 0) > 0 ||
          (r.beforePhotos?.length ?? 0) > 0 ||
          (r.afterPhotos?.length ?? 0) > 0 ||
          (typeof r.notes === 'string' && r.notes.trim().length > 0),
      );
    if (hasIncomingPhotosOrSummary) {
      throw new Error(
        'Não é possível preencher a vistoria antes de o funcionário chegar ao imóvel, confirmar a chegada e o cliente assinar confirmando que aceitou ele na casa.',
      );
    }

    const status: InspectionStatus = 'Em Preenchimento';

    const scheduledTime =
      typeof body?.scheduledTime === 'string' && body.scheduledTime.trim()
        ? body.scheduledTime.trim()
        : '09:00';

    const resolvedTeam =
      current.role === 'admin'
        ? resolveAssignedEmployees(db, body?.assignedEmployeeIds)
        : { ids: [current.id], names: [current.name], phones: [current.whatsapp || ''] };

    if (
      current.role === 'admin' &&
      category === 'Vistoria de Serviço' &&
      db.users.some((u) => u.role === 'employee') &&
      resolvedTeam.ids.length === 0
    ) {
      throw new Error('Selecione pelo menos 1 funcionário para realizar a Vistoria de Serviço.');
    }

    const resolvedSigEmp = resolveSignatureEmployee(
      db,
      resolvedTeam.ids,
      current.role === 'admin' ? body?.signatureEmployeeId : current.id,
    );

    const counts: InspectionCounts = {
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
    };

    let rooms: InspectionRoom[] = [];
    if (category === 'Vistoria de Serviço') {
      const initialRooms = getClientInitialInspectionRooms(db, client.id);
      if (initialRooms.length > 0) {
        rooms = buildClonedInitialRooms(initialRooms, category);
      }
    }

    const inspDate =
      typeof body?.date === 'string' && body.date
        ? body.date
        : formatIsoDateLocal(new Date());

    const inspection: Inspection = {
      id: randomId('insp'),
      protocol: nextProtocol(db),
      clientId: client.id,
      clientName: client.name,
      clientAddress: client.address,
      category,
      status,
      date: inspDate,
      scheduledTime,
      assignedEmployeeIds: resolvedTeam.ids,
      assignedEmployeeNames: resolvedTeam.names,
      assignedEmployeePhones: resolvedTeam.phones,
      signatureEmployeeId: resolvedSigEmp.id,
      signatureEmployeeName: resolvedSigEmp.name,
      counts,
      rooms,
      technicalSummary: '',
      proposal: null,
      proposalSentAt: null,
      employeeSignature: null,
      signature: null,
      adminSignature: null,
      createdAt: new Date().toISOString(),
    };

    const teamSummary = formatTeamNamesAndPhones(resolvedTeam.names, resolvedTeam.phones);

    // Quando o Administrador cria uma vistoria, agenda automaticamente para equipe (quando selecionada) e cliente
    if (current.role === 'admin') {
      const aptId = randomId('apt');
      const appointment: Appointment = {
        id: aptId,
        clientId: client.id,
        clientName: client.name,
        clientWhatsapp: client.whatsapp,
        address: client.address,
        protocol: inspection.protocol,
        type: category,
        title: `${category} — ${client.name}`,
        date: inspDate,
        time: scheduledTime,
        status: 'Agendado',
        notes: teamSummary
          ? `Técnico(s) designado(s): ${teamSummary}.`
          : 'Vistoria agendada pelo Administrador.',
        assignedEmployeeIds: resolvedTeam.ids,
        assignedEmployeeNames: resolvedTeam.names,
        assignedEmployeePhones: resolvedTeam.phones,
        signatureEmployeeId: resolvedSigEmp.id,
        signatureEmployeeName: resolvedSigEmp.name,
        inspectionId: inspection.id,
      };
      inspection.appointmentId = aptId;
      db.appointments.unshift(appointment);

      addNotification(db, {
        userId: client.id,
        title: `${category} Agendada (${inspection.protocol})`,
        message: `Visita marcada para ${inspDate.split('-').reverse().join('/')} às ${scheduledTime} no seu endereço.${teamSummary ? ` Técnico(s): ${teamSummary}.` : ''}`,
        level: 'info',
        relatedTab: 'agenda',
      });

      for (const empId of resolvedTeam.ids) {
        addNotification(db, {
          userId: empId,
          title: `Nova Vistoria Designada (${inspection.protocol})`,
          message: `${category} para ${client.name} em ${inspDate.split('-').reverse().join('/')} às ${scheduledTime} — ${client.address}.`,
          level: 'warning',
          relatedTab: 'agenda',
        });
      }
    }

    db.inspections.unshift(inspection);

    if (category === 'Vistoria Inicial' && client.status === 'Interessado') {
      client.status = 'Em Vistoria';
    }

    if (inspection.status === 'Aguardando Assinatura') {
      addNotification(db, {
        userId: client.id,
        title: `Vistoria ${inspection.protocol} Aguardando Assinatura`,
        message: 'Confira os ambientes registrados e assine digitalmente o termo na aba Minhas Vistorias.',
        level: 'warning',
        relatedTab: 'inspections',
      });
    }

    if (current.role === 'employee') {
      addNotification(db, {
        userId: 'admin',
        title: `Vistoria ${inspection.protocol} Registrada em Campo`,
        message: `${current.name} registrou a ${category} de ${client.name} (${counts.totalRooms} cômodos).`,
        level: 'info',
        relatedTab: category === 'Vistoria Inicial' ? 'proposals' : 'inspections',
      });
    }

    syncUpcomingNotifications(db);
    saveDb(db);
    return inspection;
  }

  // Admin ou Colaborador: Atualizar Vistoria
  const inspUpdateMatch = path.match(/^\/api\/admin\/inspections\/([^/]+)$/);
  if (inspUpdateMatch && upperMethod === 'PUT') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin' && current.role !== 'employee') {
      throw new Error('Acesso restrito à equipe técnica e administração.');
    }

    const inspection = db.inspections.find((i) => i.id === inspUpdateMatch[1]);
    if (!inspection) throw new Error('Vistoria não encontrada.');
    if (inspection.clientOutOfPlan) {
      throw new Error(
        'Cliente fora do Plano atualmente. Esta vistoria permanece apenas para consulta histórica.',
      );
    }
    if (inspection.status === 'Assinada' || Boolean(inspection.signature)) {
      throw new Error('Vistoria já assinada pelo cliente não pode ser alterada.');
    }
    if (current.role === 'employee' && Boolean(inspection.employeeSignature)) {
      throw new Error(
        'Vistoria já assinada pelo técnico não pode ser alterada. Para solicitar qualquer alteração, ligue para o suporte.',
      );
    }
    if (
      current.role === 'employee' &&
      ((inspection.assignedEmployeeIds &&
        inspection.assignedEmployeeIds.length > 0 &&
        !inspection.assignedEmployeeIds.includes(current.id)) ||
        (inspection.category === 'Vistoria de Serviço' &&
          (!inspection.assignedEmployeeIds || inspection.assignedEmployeeIds.length === 0)))
    ) {
      throw new Error('Você não está designado para esta vistoria.');
    }
    const hasTechnicalUpdate =
      body?.counts !== undefined ||
      body?.rooms !== undefined ||
      body?.technicalSummary !== undefined ||
      body?.materialsUsed !== undefined ||
      body?.status === 'Aguardando Assinatura';

    if (current.role === 'employee' || hasTechnicalUpdate) {
      const arrivalCheck = hasConfirmedInspectionArrival(db, inspection);
      if (!arrivalCheck.ok) {
        throw new Error(arrivalCheck.reason);
      }
    }

    const prevStatus = inspection.status;
    const isAdminEditingServiceInsp =
      current.role === 'admin' && inspection.category === 'Vistoria de Serviço';
    if (!isAdminEditingServiceInsp) {
      if (body?.counts) {
        const nextCounts = body.counts as InspectionCounts;
        if (inspection.category === 'Vistoria Inicial') {
          nextCounts.totalRooms = computeTotalRoomsCount(nextCounts, db.planPricingConfig);
        }
        inspection.counts = nextCounts;
      }
      if (Array.isArray(body?.rooms)) inspection.rooms = body.rooms as InspectionRoom[];
      if (typeof body?.technicalSummary === 'string') {
        inspection.technicalSummary = body.technicalSummary;
      }
      if (
        inspection.category === 'Vistoria de Serviço' &&
        Array.isArray(body?.materialsUsed)
      ) {
        const resolvedMat = resolveMaterialsUsedFromCatalog(db, body.materialsUsed);
        inspection.materialsUsed = resolvedMat.materialsUsed;
        inspection.materialsTotal = resolvedMat.materialsTotal;
        if (resolvedMat.materialsTotal > 0) {
          inspection.materialReceiptNumber =
            inspection.materialReceiptNumber ||
            `#NF-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 8999))}`;
          inspection.materialNoteGeneratedAt =
            inspection.materialNoteGeneratedAt || new Date().toISOString();
        } else {
          inspection.materialReceiptNumber = undefined;
          inspection.materialNoteGeneratedAt = undefined;
        }
        const linkedAptForMat = db.appointments.find(
          (a) => a.id === inspection.appointmentId || a.inspectionId === inspection.id,
        );
        if (linkedAptForMat) {
          linkedAptForMat.materialsUsed = resolvedMat.materialsUsed;
          linkedAptForMat.materialsTotal = resolvedMat.materialsTotal;
          linkedAptForMat.receiptNumber = inspection.materialReceiptNumber;
        }
      }
    }

    // Apenas o Administrador altera data, horário e equipe de funcionários
    if (current.role === 'admin') {
      if (typeof body?.date === 'string' && body.date) {
        inspection.date = body.date;
      }
      if (typeof body?.scheduledTime === 'string' && body.scheduledTime.trim()) {
        inspection.scheduledTime = body.scheduledTime.trim();
      }
      if (Array.isArray(body?.assignedEmployeeIds)) {
        const prevIds = new Set(inspection.assignedEmployeeIds ?? []);
        const resolved = resolveAssignedEmployees(db, body.assignedEmployeeIds);
        inspection.assignedEmployeeIds = resolved.ids;
        inspection.assignedEmployeeNames = resolved.names;
        inspection.assignedEmployeePhones = resolved.phones;
        for (const empId of resolved.ids) {
          if (!prevIds.has(empId)) {
            addNotification(db, {
              userId: empId,
              title: `Vistoria ${inspection.protocol} Atribuída a Você`,
              message: `${inspection.category} para ${inspection.clientName} em ${inspection.date.split('-').reverse().join('/')} às ${inspection.scheduledTime || '09:00'}.`,
              level: 'warning',
              relatedTab: 'agenda',
            });
          }
        }
      }

      const resolvedSigEmp = resolveSignatureEmployee(
        db,
        inspection.assignedEmployeeIds ?? [],
        body?.signatureEmployeeId !== undefined
          ? body.signatureEmployeeId
          : inspection.signatureEmployeeId,
      );
      inspection.signatureEmployeeId = resolvedSigEmp.id;
      inspection.signatureEmployeeName = resolvedSigEmp.name;

      // Sincroniza alterações de agenda/equipe no compromisso vinculado (ou cria se agora tiver equipe)
      const linkedApt = db.appointments.find(
        (a) => a.id === inspection.appointmentId || a.inspectionId === inspection.id,
      );
      if (linkedApt) {
        linkedApt.date = inspection.date;
        if (inspection.scheduledTime) linkedApt.time = inspection.scheduledTime;
        linkedApt.assignedEmployeeIds = inspection.assignedEmployeeIds ?? [];
        linkedApt.assignedEmployeeNames = inspection.assignedEmployeeNames ?? [];
        linkedApt.assignedEmployeePhones = inspection.assignedEmployeePhones ?? [];
        linkedApt.signatureEmployeeId = inspection.signatureEmployeeId;
        linkedApt.signatureEmployeeName = inspection.signatureEmployeeName;
      } else if ((inspection.assignedEmployeeIds?.length ?? 0) > 0) {
        const aptId = randomId('apt');
        const client = db.users.find((u) => u.id === inspection.clientId);
        const teamSummary = formatTeamNamesAndPhones(
          inspection.assignedEmployeeNames,
          inspection.assignedEmployeePhones,
        );
        const newApt: Appointment = {
          id: aptId,
          clientId: inspection.clientId,
          clientName: inspection.clientName,
          clientWhatsapp: client?.whatsapp ?? '',
          address: inspection.clientAddress,
          protocol: inspection.protocol,
          type: inspection.category,
          title: `${inspection.category} — ${inspection.clientName}`,
          date: inspection.date,
          time: inspection.scheduledTime || '09:00',
          status: 'Agendado',
          notes: `Técnico(s) designado(s): ${teamSummary}.`,
          assignedEmployeeIds: inspection.assignedEmployeeIds ?? [],
          assignedEmployeeNames: inspection.assignedEmployeeNames ?? [],
          assignedEmployeePhones: inspection.assignedEmployeePhones ?? [],
          signatureEmployeeId: inspection.signatureEmployeeId,
          signatureEmployeeName: inspection.signatureEmployeeName,
          inspectionId: inspection.id,
        };
        inspection.appointmentId = aptId;
        db.appointments.unshift(newApt);
      }
    }

    if (body?.status === 'Em Preenchimento' || body?.status === 'Aguardando Assinatura') {
      if (
        isAdminEditingServiceInsp &&
        body.status === 'Aguardando Assinatura' &&
        inspection.status !== 'Aguardando Assinatura'
      ) {
        throw new Error(
          'Quem realiza e envia a Vistoria de Serviço para assinatura é o funcionário selecionado.',
        );
      }
      const targetStatus = inspection.employeeSignature
        ? 'Aguardando Assinatura'
        : body.status;
      if (targetStatus === 'Aguardando Assinatura' && !inspection.employeeSignature) {
        validateInspectionPhotosForDelivery(db, inspection);
      }
      inspection.status = targetStatus;
      if (targetStatus === 'Aguardando Assinatura' && !inspection.submittedAt) {
        inspection.submittedAt = new Date().toISOString();
      }
    }

    if (inspection.serviceRequestId) {
      const linkedReq = db.serviceRequests.find((r) => r.id === inspection.serviceRequestId);
      if (linkedReq) {
        linkedReq.assignedEmployeeIds = inspection.assignedEmployeeIds ?? [];
        linkedReq.assignedEmployeeNames = inspection.assignedEmployeeNames ?? [];
        linkedReq.signatureEmployeeId = inspection.signatureEmployeeId;
        linkedReq.signatureEmployeeName = inspection.signatureEmployeeName;
      }
    }

    if (prevStatus !== 'Aguardando Assinatura' && inspection.status === 'Aguardando Assinatura') {
      if (current.role === 'employee') {
        addNotification(db, {
          userId: 'admin',
          title: `Vistoria ${inspection.protocol} Enviada pelo Técnico`,
          message: `${current.name} finalizou o preenchimento da ${inspection.category} de ${inspection.clientName}.`,
          level: 'info',
          relatedTab: 'inspections',
        });
      }
      if (!inspection.assignedEmployeeIds?.length || inspection.employeeSignature) {
        addNotification(db, {
          userId: inspection.clientId,
          title: `Vistoria ${inspection.protocol} Liberada para Assinatura`,
          message: 'Os ambientes, fotos e relatório técnico estão disponíveis para sua conferência e assinatura digital.',
          level: 'warning',
          relatedTab: 'inspections',
        });
      }
    }

    syncUpcomingNotifications(db);
    saveDb(db);
    return inspection;
  }

  // Admin: Definir e Enviar Proposta Personalizada dos 3 Planos após a Vistoria Inicial
  const proposalMatch = path.match(/^\/api\/admin\/inspections\/([^/]+)\/proposal$/);
  if (proposalMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const inspection = db.inspections.find((i) => i.id === proposalMatch[1]);
    if (!inspection) throw new Error('Vistoria não encontrada.');
    if (inspection.category !== 'Vistoria Inicial') {
      throw new Error('Propostas de planos são vinculadas à Vistoria Inicial.');
    }
    if (!inspection.proposal && !isInspectionConcluded(inspection)) {
      throw new Error(
        'Conclua todas as assinaturas da Vistoria Inicial (funcionário, cliente e administrador) antes de iniciar o plano.',
      );
    }

    const rawProposal = body?.proposal as PlanProposalMap | undefined;
    if (
      !rawProposal ||
      !rawProposal.basico ||
      !rawProposal.comfort ||
      !rawProposal.corporativo
    ) {
      throw new Error('Preencha os valores dos 3 planos antes de enviar.');
    }

    const tiers: PlanTier[] = ['basico', 'comfort', 'corporativo'];
    for (const tier of tiers) {
      const opt = rawProposal[tier];
      if (
        !Number.isFinite(opt.standardMonthly) ||
        opt.standardMonthly <= 0 ||
        !Number.isFinite(opt.plusMonthly) ||
        opt.plusMonthly <= 0 ||
        !Number.isFinite(opt.monthlyCashback) ||
        opt.monthlyCashback < 0
      ) {
        throw new Error('Informe valores mensais válidos maiores que zero para os 3 planos.');
      }
    }

    inspection.proposal = {
      basico: {
        tier: 'basico',
        standardMonthly: Number(rawProposal.basico.standardMonthly.toFixed(2)),
        plusMonthly: Number(rawProposal.basico.plusMonthly.toFixed(2)),
        monthlyCashback: Number(rawProposal.basico.monthlyCashback.toFixed(2)),
      },
      comfort: {
        tier: 'comfort',
        standardMonthly: Number(rawProposal.comfort.standardMonthly.toFixed(2)),
        plusMonthly: Number(rawProposal.comfort.plusMonthly.toFixed(2)),
        monthlyCashback: Number(rawProposal.comfort.monthlyCashback.toFixed(2)),
      },
      corporativo: {
        tier: 'corporativo',
        standardMonthly: Number(rawProposal.corporativo.standardMonthly.toFixed(2)),
        plusMonthly: Number(rawProposal.corporativo.plusMonthly.toFixed(2)),
        monthlyCashback: Number(rawProposal.corporativo.monthlyCashback.toFixed(2)),
      },
    };
    inspection.proposalSentAt = new Date().toISOString();
    inspection.proposalNotes =
      typeof body?.proposalNotes === 'string' ? body.proposalNotes.trim() : '';
    if (body?.proposalRoomPricing && typeof body.proposalRoomPricing === 'object') {
      inspection.proposalRoomPricing = body.proposalRoomPricing as RoomUnitPrices;
    }
    const effectivePromo = clonePromoDiscount(
      (body?.proposalPromoDiscount as PromoDiscountConfig | undefined) ??
        db.planPricingConfig?.promoDiscount ??
        DEFAULT_PROMO_DISCOUNT,
    );
    inspection.proposalPromoDiscount = effectivePromo;

    const linkedClient = db.users.find(
      (u) => u.id === inspection.clientId && u.role === 'client',
    );
    let wasActivePlanReset = false;
    if (
      linkedClient &&
      (linkedClient.status === 'Assinante Ativo' ||
        linkedClient.status === 'Cancelamento Solicitado' ||
        linkedClient.planTier !== null)
    ) {
      wasActivePlanReset = true;
      const openCarne = getClientCarneInstallments(db, linkedClient.id).filter(
        (inv) => inv.status !== 'Pago',
      );
      let maxMaterialPos = 0;
      for (let idx = 0; idx < openCarne.length; idx += 1) {
        const inv = openCarne[idx];
        const hasMat =
          (inv.extraMaterialAmount ?? 0) > 0 ||
          (inv.materialBreakdown?.length ?? 0) > 0 ||
          (inv.scheduledCashbackBreakdown?.length ?? 0) > 0;
        if (hasMat) {
          maxMaterialPos = idx + 1;
        }
      }

      const prevFidelity =
        linkedClient.fidelityMonths ??
        (openCarne[0]?.totalInstallments as FidelityMonths | undefined) ??
        linkedClient.lockedFidelityMonths ??
        null;

      if (openCarne.length > 0) {
        const minNeeded = Math.max(
          prevFidelity ?? 0,
          openCarne.length,
          maxMaterialPos,
        );
        const lockedFidelity: FidelityMonths =
          minNeeded <= 6 ? 6 : minNeeded <= 12 ? 12 : 24;
        linkedClient.lockedFidelityMonths = lockedFidelity;
        linkedClient.remainingFidelityInstallments = openCarne.length;
        linkedClient.remainingMaterialInstallments = maxMaterialPos;
      } else {
        linkedClient.lockedFidelityMonths = undefined;
        linkedClient.remainingFidelityInstallments = 0;
        linkedClient.remainingMaterialInstallments = 0;
      }

      // Zera o plano escolhido para que o cliente escolha novamente entre os 3 planos,
      // preservando integralmente o cashback acumulado (cofres) e as parcelas de material nos boletos.
      linkedClient.status = 'Em Vistoria';
      linkedClient.planTier = null;
      linkedClient.planModality = null;
      linkedClient.fidelityMonths = null;
      linkedClient.monthlyPrice = 0;
      linkedClient.monthlyCashback = 0;
      linkedClient.cashbackClientMonthlyContribution = 0;
      linkedClient.cashbackBonusMonthly = 0;
      linkedClient.servicesLimitMonth = 0;
      linkedClient.servicesUsedMonth = 0;
      linkedClient.emergenciesLimitMonth = 0;
      linkedClient.emergenciesUsedMonth = 0;
      linkedClient.creditsActive = false;
      linkedClient.promoDiscountConfig = effectivePromo;
      syncVaultTotals(linkedClient);
    }

    if (linkedClient) {
      updateUserContractStatuses(
        linkedClient,
        ['Não Assinado - Pendente'],
        'Não Assinado - Cancelado',
      );
      if (wasActivePlanReset) {
        updateUserContractStatuses(
          linkedClient,
          ['Assinado - Ativo'],
          'Assinado - Pausado',
        );
      }
    }

    const promoMsg =
      effectivePromo.durationMonths > 0
        ? ` Promoção ativa: ${formatPromoSummaryText(effectivePromo)}.`
        : '';

    addNotification(db, {
      userId: inspection.clientId,
      title: wasActivePlanReset
        ? 'Proposta de Planos Atualizada — Escolha Seu Novo Plano'
        : effectivePromo.durationMonths > 0
          ? `Sua Proposta de Planos Está Pronta (${effectivePromo.durationMonths === 1 ? 'Desconto no 1º Mês' : `Até ${effectivePromo.durationMonths} Meses com Desconto`})`
          : 'Sua Proposta de Planos Está Pronta',
      message: wasActivePlanReset
        ? `O Administrador atualizou e reenviou os 3 planos da vistoria ${inspection.protocol}.${promoMsg} Seu cashback acumulado e os parcelamentos de material nos boletos foram mantidos. Acesse "Meu Plano" para selecionar novamente.`
        : `A equipe Fabik Premium enviou/atualizou os 3 planos sob medida com base na vistoria ${inspection.protocol}.${promoMsg} Acesse "Meu Plano" para conferir.`,
      level: 'info',
      relatedTab: 'plan',
    });

    saveDb(db);
    return inspection;
  }

  // Funcionário / Responsável Técnico: Assinar Vistoria após Enviar
  const empSignMatch = path.match(/^\/api\/inspections\/([^/]+)\/sign-employee$/);
  if (empSignMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'employee' && current.role !== 'admin') {
      throw new Error('Apenas colaboradores técnicos ou administrador assinam como responsável.');
    }
    const inspection = db.inspections.find((i) => i.id === empSignMatch[1]);
    if (!inspection) throw new Error('Vistoria não encontrada.');
    if (inspection.clientOutOfPlan) {
      throw new Error(
        'Cliente fora do Plano atualmente. Esta vistoria permanece apenas para consulta histórica.',
      );
    }
    if (inspection.category === 'Vistoria de Serviço' && current.role !== 'employee') {
      throw new Error(
        'Na Vistoria de Serviço, apenas o funcionário selecionado realiza a vistoria e assina no próprio sistema.',
      );
    }
    if (
      inspection.category === 'Vistoria de Serviço' &&
      (!inspection.assignedEmployeeIds || inspection.assignedEmployeeIds.length === 0)
    ) {
      throw new Error(
        'Nenhum funcionário selecionado nesta Vistoria de Serviço. Designe o técnico responsável antes da assinatura.',
      );
    }
    if (
      current.role === 'employee' &&
      inspection.assignedEmployeeIds &&
      inspection.assignedEmployeeIds.length > 0 &&
      !inspection.assignedEmployeeIds.includes(current.id)
    ) {
      throw new Error('Você não está designado para esta vistoria.');
    }
    const arrivalCheck = hasConfirmedInspectionArrival(db, inspection);
    if (!arrivalCheck.ok) {
      throw new Error(arrivalCheck.reason);
    }
    const responsibleEmpId =
      inspection.signatureEmployeeId ||
      (inspection.assignedEmployeeIds && inspection.assignedEmployeeIds.length > 0
        ? inspection.assignedEmployeeIds[0]
        : null);
    if (responsibleEmpId && current.id !== responsibleEmpId) {
      const responsibleUser = db.users.find((u) => u.id === responsibleEmpId);
      const responsibleName =
        inspection.signatureEmployeeName || responsibleUser?.name || 'funcionário responsável';
      throw new Error(
        `Apenas o funcionário responsável escolhido (${responsibleName}) pode assinar esta vistoria.`,
      );
    }
    if (inspection.status !== 'Aguardando Assinatura') {
      throw new Error('Envie a vistoria antes de registrar a assinatura do técnico.');
    }
    validateInspectionPhotosForDelivery(db, inspection);

    const mode = body?.mode === 'draw' ? 'draw' : 'type';
    const data = typeof body?.data === 'string' ? body.data.trim() : '';
    const signerName =
      typeof body?.signerName === 'string' ? body.signerName.trim() : current.name;

    if (!data) {
      throw new Error('Desenhe ou digite sua assinatura antes de confirmar.');
    }

    inspection.employeeSignature = {
      mode,
      data,
      signerName: signerName || current.name,
      signedAt: new Date().toISOString(),
    };

    const linkedApt = db.appointments.find(
      (a) => a.id === inspection.appointmentId || a.inspectionId === inspection.id,
    );
    if (linkedApt && linkedApt.status === 'Agendado') {
      linkedApt.status = 'Em Andamento';
    }

    addNotification(db, {
      userId: inspection.clientId,
      title: `Vistoria ${inspection.protocol} Pronta para Sua Assinatura`,
      message: `${inspection.employeeSignature.signerName} assinou a vistoria. Acesse Minhas Vistorias para conferir e assinar digitalmente.`,
      level: 'warning',
      relatedTab: 'inspections',
    });

    addNotification(db, {
      userId: 'admin',
      title: `Assinatura Técnica Registrada (${inspection.protocol})`,
      message: `${inspection.employeeSignature.signerName} enviou e assinou a vistoria de ${inspection.clientName}. Aguardando confirmação do cliente.`,
      level: 'info',
      relatedTab: 'inspections',
    });

    saveDb(db);
    return inspection;
  }

  // Client: Assinar Vistoria
  const inspSignMatch = path.match(/^\/api\/inspections\/([^/]+)\/sign$/);
  if (inspSignMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    const inspection = db.inspections.find((i) => i.id === inspSignMatch[1]);
    if (!inspection) throw new Error('Vistoria não encontrada.');
    if (inspection.clientOutOfPlan) {
      throw new Error(
        'Cliente fora do Plano atualmente. Esta vistoria permanece apenas para consulta histórica.',
      );
    }
    if (current.role !== 'client' || inspection.clientId !== current.id) {
      throw new Error('Sem permissão para assinar esta vistoria como cliente.');
    }
    if (inspection.status !== 'Aguardando Assinatura') {
      throw new Error('Esta vistoria não está disponível para assinatura.');
    }
    const arrivalCheckClient = hasConfirmedInspectionArrival(db, inspection);
    if (!arrivalCheckClient.ok) {
      throw new Error(arrivalCheckClient.reason);
    }
    if (
      inspection.assignedEmployeeIds &&
      inspection.assignedEmployeeIds.length > 0 &&
      !inspection.employeeSignature
    ) {
      throw new Error(
        'Aguarde o funcionário responsável finalizar o envio e registrar a assinatura técnica antes da sua assinatura.',
      );
    }

    const mode = body?.mode === 'draw' ? 'draw' : 'type';
    const data = typeof body?.data === 'string' ? body.data.trim() : '';
    const signerName =
      typeof body?.signerName === 'string' ? body.signerName.trim() : current.name;

    if (!data) {
      throw new Error('Desenhe ou digite sua assinatura antes de confirmar.');
    }

    inspection.signature = {
      mode,
      data,
      signerName: signerName || current.name,
      signedAt: new Date().toISOString(),
    };

    const hasEmp =
      !inspection.assignedEmployeeIds?.length || Boolean(inspection.employeeSignature);
    if (hasEmp && Boolean(inspection.adminSignature)) {
      const concludedAt = new Date().toISOString();
      inspection.status = 'Assinada';
      inspection.concludedAt = inspection.concludedAt || concludedAt;
    }

    const linkedApt = db.appointments.find(
      (a) => a.id === inspection.appointmentId || a.inspectionId === inspection.id,
    );
    if (
      linkedApt &&
      (linkedApt.status === 'Agendado' || linkedApt.status === 'Em Andamento') &&
      inspection.status === 'Assinada'
    ) {
      linkedApt.status = 'Concluído';
      linkedApt.completedAt = linkedApt.completedAt || inspection.concludedAt || new Date().toISOString();
    }

    // Gera/sincroniza Nota Fiscal de Materiais assinada para ambos os sistemas + fila do Admin
    ensureServiceInspectionMaterialExpense(db, inspection);

    addNotification(db, {
      userId: 'admin',
      title:
        inspection.status === 'Assinada'
          ? `Vistoria ${inspection.protocol} Concluída e Assinada`
          : `Cliente Assinou ${inspection.protocol} — Assine como Administrador`,
      message:
        inspection.status === 'Assinada'
          ? `${inspection.clientName} confirmou e assinou a ${inspection.category}.`
          : `${inspection.clientName} assinou a ${inspection.category}. Acesse Vistorias para assinar o termo de responsabilidade e concluir.`,
      level: inspection.status === 'Assinada' ? 'info' : 'warning',
      relatedTab:
        inspection.status === 'Assinada' && inspection.category === 'Vistoria Inicial'
          ? 'proposals'
          : 'inspections',
    });

    saveDb(db);
    return inspection;
  }

  // Admin: Assinar Vistoria com Termo de Responsabilidade (conclui o ciclo de assinaturas)
  const adminSignMatch = path.match(/^\/api\/inspections\/([^/]+)\/sign-admin$/);
  if (adminSignMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') {
      throw new Error('Apenas o Administrador pode registrar a assinatura administrativa.');
    }
    const inspection = db.inspections.find((i) => i.id === adminSignMatch[1]);
    if (!inspection) throw new Error('Vistoria não encontrada.');
    if (inspection.clientOutOfPlan) {
      throw new Error(
        'Cliente fora do Plano atualmente. Esta vistoria permanece apenas para consulta histórica.',
      );
    }
    if (
      inspection.status !== 'Aguardando Assinatura' &&
      inspection.status !== 'Assinada'
    ) {
      throw new Error('Envie a vistoria para assinatura antes da validação administrativa.');
    }
    if (inspection.status !== 'Assinada') {
      const arrivalCheckAdmin = hasConfirmedInspectionArrival(db, inspection);
      if (!arrivalCheckAdmin.ok) {
        throw new Error(arrivalCheckAdmin.reason);
      }
    }
    if (
      inspection.assignedEmployeeIds &&
      inspection.assignedEmployeeIds.length > 0 &&
      !inspection.employeeSignature
    ) {
      throw new Error(
        'Aguarde a assinatura do funcionário responsável antes da sua assinatura administrativa.',
      );
    }
    if (!inspection.signature) {
      throw new Error(
        'Aguarde a confirmação e assinatura do cliente antes de assinar o termo de responsabilidade.',
      );
    }

    const mode = body?.mode === 'draw' ? 'draw' : 'type';
    const data = typeof body?.data === 'string' ? body.data.trim() : '';
    const signerName =
      typeof body?.signerName === 'string' ? body.signerName.trim() : current.name;

    if (!data) {
      throw new Error('Desenhe ou digite sua assinatura antes de confirmar.');
    }

    const concludedNow = new Date().toISOString();
    inspection.adminSignature = {
      mode,
      data,
      signerName: signerName || current.name,
      signedAt: concludedNow,
    };
    inspection.status = 'Assinada';
    inspection.concludedAt = inspection.concludedAt || concludedNow;

    const linkedApt = db.appointments.find(
      (a) => a.id === inspection.appointmentId || a.inspectionId === inspection.id,
    );
    if (linkedApt && (linkedApt.status === 'Agendado' || linkedApt.status === 'Em Andamento')) {
      linkedApt.status = 'Concluído';
      linkedApt.completedAt = linkedApt.completedAt || concludedNow;
    }
    if (inspection.serviceRequestId) {
      const linkedReq = db.serviceRequests.find((r) => r.id === inspection.serviceRequestId);
      if (linkedReq && linkedReq.status !== 'Cancelado') {
        linkedReq.status = 'Concluído';
        linkedReq.completedAt = linkedReq.completedAt || concludedNow;
      }
    }

    ensureServiceInspectionMaterialExpense(db, inspection);

    addNotification(db, {
      userId: inspection.clientId,
      title: `Vistoria ${inspection.protocol} Concluída`,
      message: `O Administrador validou e assinou a ${inspection.category}. Todos os registros estão concluídos!`,
      level: 'info',
      relatedTab: 'inspections',
    });

    saveDb(db);
    return inspection;
  }

  // Admin: Alterar Data, Horário e Funcionário(s) da Vistoria com Assinatura Digital + Envio para Assinatura do Cliente
  const alterScheduleMatch = path.match(/^\/api\/admin\/inspections\/([^/]+)\/alter-schedule$/);
  if (alterScheduleMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') {
      throw new Error('Apenas o Administrador pode alterar data, horário e equipe da vistoria.');
    }
    const inspection = db.inspections.find((i) => i.id === alterScheduleMatch[1]);
    if (!inspection) throw new Error('Vistoria não encontrada.');
    if (inspection.clientOutOfPlan) {
      throw new Error(
        'Cliente fora do Plano atualmente. Esta vistoria permanece apenas para consulta histórica.',
      );
    }
    if (
      isInspectionConcluded(inspection) ||
      inspection.status === 'Assinada' ||
      Boolean(inspection.signature)
    ) {
      throw new Error('Vistoria já assinada ou concluída não pode ter o agendamento alterado.');
    }

    const newDate = typeof body?.date === 'string' ? body.date.trim() : '';
    const newTime = typeof body?.scheduledTime === 'string' ? body.scheduledTime.trim() : '';
    if (!newDate) throw new Error('Informe a nova data da vistoria.');
    if (!newTime) throw new Error('Informe o novo horário da vistoria.');

    const incomingEmployeeIds = Array.isArray(body?.assignedEmployeeIds)
      ? body.assignedEmployeeIds
      : inspection.assignedEmployeeIds ?? [];
    const resolved = resolveAssignedEmployees(db, incomingEmployeeIds);

    if (
      inspection.category === 'Vistoria de Serviço' &&
      db.users.some((u) => u.role === 'employee') &&
      resolved.ids.length === 0
    ) {
      throw new Error('Selecione pelo menos 1 funcionário para realizar a Vistoria de Serviço.');
    }

    const resolvedSigEmp = resolveSignatureEmployee(
      db,
      resolved.ids,
      body?.signatureEmployeeId !== undefined
        ? body.signatureEmployeeId
        : inspection.signatureEmployeeId,
    );

    const rawAdminSig = body?.adminSignature as Partial<InspectionSignature> | undefined;
    const sigMode = rawAdminSig?.mode === 'draw' ? 'draw' : 'type';
    const sigData = typeof rawAdminSig?.data === 'string' ? rawAdminSig.data.trim() : '';
    const sigName =
      typeof rawAdminSig?.signerName === 'string' && rawAdminSig.signerName.trim()
        ? rawAdminSig.signerName.trim()
        : current.name;

    if (!sigData) {
      throw new Error('Registre sua assinatura digital de Administrador para confirmar a alteração.');
    }

    const nowIso = new Date().toISOString();
    const previousDate = inspection.date;
    const previousTime = inspection.scheduledTime || '09:00';
    const previousEmployeeIds = [...(inspection.assignedEmployeeIds ?? [])];
    const previousEmployeeNames = [...(inspection.assignedEmployeeNames ?? [])];
    const previousSignatureEmployeeName = inspection.signatureEmployeeName;

    const linkedAptBefore = db.appointments.find(
      (a) => a.id === inspection.appointmentId || a.inspectionId === inspection.id,
    );
    const linkedReqBefore = inspection.serviceRequestId
      ? db.serviceRequests.find((r) => r.id === inspection.serviceRequestId)
      : undefined;
    const wasEmployeeOnSiteOrReceived = isBookingOnSiteOrReceived({
      inspection,
      apt: linkedAptBefore,
      sReq: linkedReqBefore,
    });

    inspection.date = newDate;
    inspection.scheduledTime = newTime;
    inspection.assignedEmployeeIds = resolved.ids;
    inspection.assignedEmployeeNames = resolved.names;
    inspection.assignedEmployeePhones = resolved.phones;
    inspection.signatureEmployeeId = resolvedSigEmp.id;
    inspection.signatureEmployeeName = resolvedSigEmp.name;

    const teamSummary = formatTeamNamesAndPhones(resolved.names, resolved.phones);
    const linkedApt = linkedAptBefore;
    if (linkedApt) {
      linkedApt.date = newDate;
      linkedApt.time = newTime;
      linkedApt.assignedEmployeeIds = resolved.ids;
      linkedApt.assignedEmployeeNames = resolved.names;
      linkedApt.assignedEmployeePhones = resolved.phones;
      linkedApt.signatureEmployeeId = resolvedSigEmp.id;
      linkedApt.signatureEmployeeName = resolvedSigEmp.name;
      linkedApt.notes = teamSummary
        ? `Alterado pelo Administrador · Técnico(s): ${teamSummary}.`
        : 'Agendamento alterado pelo Administrador.';
    } else if (resolved.ids.length > 0) {
      const aptId = randomId('apt');
      const client = db.users.find((u) => u.id === inspection.clientId);
      const newApt: Appointment = {
        id: aptId,
        clientId: inspection.clientId,
        clientName: inspection.clientName,
        clientWhatsapp: client?.whatsapp ?? '',
        address: inspection.clientAddress,
        protocol: inspection.protocol,
        type: inspection.category,
        title: `${inspection.category} — ${inspection.clientName}`,
        date: newDate,
        time: newTime,
        status: 'Agendado',
        notes: teamSummary
          ? `Técnico(s) designado(s): ${teamSummary}.`
          : 'Agendamento atualizado pelo Administrador.',
        assignedEmployeeIds: resolved.ids,
        assignedEmployeeNames: resolved.names,
        assignedEmployeePhones: resolved.phones,
        signatureEmployeeId: resolvedSigEmp.id,
        signatureEmployeeName: resolvedSigEmp.name,
        inspectionId: inspection.id,
      };
      inspection.appointmentId = aptId;
      db.appointments.unshift(newApt);
    }

    if (linkedReqBefore) {
      linkedReqBefore.scheduledDate = newDate;
      linkedReqBefore.scheduledTime = newTime;
      linkedReqBefore.assignedEmployeeIds = resolved.ids;
      linkedReqBefore.assignedEmployeeNames = resolved.names;
      linkedReqBefore.signatureEmployeeId = resolvedSigEmp.id;
      linkedReqBefore.signatureEmployeeName = resolvedSigEmp.name;
    }

    applyResetArrivalForReschedule({
      inspection,
      apt: linkedApt,
      sReq: linkedReqBefore,
    });

    const reasonText =
      typeof body?.reason === 'string' && body.reason.trim() ? body.reason.trim() : undefined;

    const alteration: InspectionScheduleAlteration = {
      id: randomId('alt'),
      previousDate,
      previousTime,
      previousEmployeeIds,
      previousEmployeeNames,
      previousSignatureEmployeeName,
      newDate,
      newTime,
      newEmployeeIds: resolved.ids,
      newEmployeeNames: resolved.names,
      newEmployeePhones: resolved.phones,
      newSignatureEmployeeName: resolvedSigEmp.name,
      reason: reasonText,
      adminSignature: {
        mode: sigMode,
        data: sigData,
        signerName: sigName,
        signedAt: nowIso,
      },
      clientSignature: null,
      requiresEmployeeSignature: wasEmployeeOnSiteOrReceived,
      employeeSignature: wasEmployeeOnSiteOrReceived ? null : undefined,
      requestedAt: nowIso,
    };
    inspection.scheduleAlterations = [...(inspection.scheduleAlterations ?? []), alteration];
    const targetAptForAlteration = db.appointments.find(
      (a) => a.id === inspection.appointmentId || a.inspectionId === inspection.id,
    );
    if (targetAptForAlteration) {
      targetAptForAlteration.scheduleAlterations = [
        ...(targetAptForAlteration.scheduleAlterations ?? []),
        alteration,
      ];
    }

    const newDateBR = newDate.split('-').reverse().join('/');
    addNotification(db, {
      userId: inspection.clientId,
      title: `Alteração na Vistoria ${inspection.protocol} — Assine para Confirmar`,
      message: `O Administrador alterou para ${newDateBR} às ${newTime}${resolved.names.length > 0 ? ` com ${resolved.names.join(', ')}` : ''} e já assinou. Acesse Minhas Vistorias para assinar confirmando.`,
      level: 'warning',
      relatedTab: 'inspections',
    });

    const empNotifyIds = Array.from(new Set([...previousEmployeeIds, ...resolved.ids]));
    for (const empId of empNotifyIds) {
      addNotification(db, {
        userId: empId,
        title: wasEmployeeOnSiteOrReceived
          ? `Vistoria ${inspection.protocol} Alterada — Assine Confirmando`
          : `Vistoria ${inspection.protocol} Alterada / Reagendada`,
        message: wasEmployeeOnSiteOrReceived
          ? `${inspection.category} de ${inspection.clientName} alterada para ${newDateBR} às ${newTime}. Como o recebimento no local já havia sido registrado, assine confirmando a alteração na aba Vistorias ou Agenda.`
          : `${inspection.category} de ${inspection.clientName} alterada para ${newDateBR} às ${newTime} — ${inspection.clientAddress}.`,
        level: 'warning',
        relatedTab: 'inspections',
      });
    }

    syncUpcomingNotifications(db);
    saveDb(db);
    return inspection;
  }

  // Client ou Employee (quando já chegou/foi recebido no local): Assinar e Confirmar Alteração de Agendamento da Vistoria
  const clientAlterSignMatch = path.match(
    /^\/api\/inspections\/([^/]+)\/sign-schedule-alteration$/,
  );
  if (clientAlterSignMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    const inspection = db.inspections.find((i) => i.id === clientAlterSignMatch[1]);
    if (!inspection) throw new Error('Vistoria não encontrada.');

    const alterations = inspection.scheduleAlterations ?? [];
    const requestedId =
      typeof body?.alterationId === 'string' && body.alterationId ? body.alterationId : '';

    if (current.role !== 'client' && current.role !== 'employee') {
      throw new Error('Apenas o cliente ou funcionário designado pode assinar esta alteração.');
    }

    if (current.role === 'client') {
      if (inspection.clientId !== current.id) {
        throw new Error('Apenas o cliente titular desta vistoria pode assinar esta alteração.');
      }
      const targetAlt = requestedId
        ? alterations.find((a) => a.id === requestedId)
        : [...alterations].reverse().find((a) => !a.clientSignature);

      if (!targetAlt) {
        throw new Error('Nenhuma alteração de agendamento pendente de assinatura foi encontrada.');
      }
      if (targetAlt.clientSignature) {
        throw new Error('Esta alteração de agendamento já foi assinada por você.');
      }

      const mode = body?.mode === 'draw' ? 'draw' : 'type';
      const data = typeof body?.data === 'string' ? body.data.trim() : '';
      const signerName =
        typeof body?.signerName === 'string' && body.signerName.trim()
          ? body.signerName.trim()
          : current.name;
      if (!data) {
        throw new Error('Desenhe ou digite sua assinatura antes de confirmar.');
      }

      targetAlt.clientSignature = {
        mode,
        data,
        signerName,
        signedAt: new Date().toISOString(),
      };

      const linkedAptForSign = db.appointments.find(
        (a) => a.id === inspection.appointmentId || a.inspectionId === inspection.id,
      );
      if (linkedAptForSign) {
        const aptAlts = linkedAptForSign.scheduleAlterations ?? [];
        const matchedAptAlt = aptAlts.find((a) => a.id === targetAlt.id);
        if (matchedAptAlt) {
          matchedAptAlt.clientSignature = targetAlt.clientSignature;
        } else {
          linkedAptForSign.scheduleAlterations = [...aptAlts, { ...targetAlt }];
        }
      }

      const newDateBR = targetAlt.newDate.split('-').reverse().join('/');
      addNotification(db, {
        userId: 'admin',
        title: `Cliente Assinou Alteração (${inspection.protocol})`,
        message: `${current.name} assinou e confirmou a alteração da vistoria para ${newDateBR} às ${targetAlt.newTime}.`,
        level: 'info',
        relatedTab: 'inspections',
      });

      saveDb(db);
      return inspection;
    }

    // Employee signature on schedule alteration
    const targetAlt = requestedId
      ? alterations.find((a) => a.id === requestedId)
      : [...alterations]
          .reverse()
          .find((a) => a.requiresEmployeeSignature && !a.employeeSignature);

    if (!targetAlt) {
      throw new Error('Nenhuma alteração de agendamento pendente de assinatura do funcionário.');
    }
    if (!targetAlt.requiresEmployeeSignature) {
      throw new Error('Esta alteração não exige assinatura do funcionário.');
    }
    if (targetAlt.employeeSignature) {
      throw new Error('Esta alteração de agendamento já foi assinada pelo funcionário.');
    }
    const allowedEmpIds = Array.from(
      new Set([
        ...(targetAlt.previousEmployeeIds ?? []),
        ...(targetAlt.newEmployeeIds ?? []),
        ...(inspection.assignedEmployeeIds ?? []),
      ]),
    );
    if (allowedEmpIds.length > 0 && !allowedEmpIds.includes(current.id)) {
      throw new Error('Você não está vinculado a esta vistoria para assinar a alteração.');
    }

    const mode = body?.mode === 'draw' ? 'draw' : 'type';
    const data = typeof body?.data === 'string' ? body.data.trim() : '';
    const signerName =
      typeof body?.signerName === 'string' && body.signerName.trim()
        ? body.signerName.trim()
        : current.name;
    if (!data) {
      throw new Error('Desenhe ou digite sua assinatura antes de confirmar.');
    }

    targetAlt.employeeSignature = {
      mode,
      data,
      signerName,
      signedAt: new Date().toISOString(),
    };

    const linkedAptForSign = db.appointments.find(
      (a) => a.id === inspection.appointmentId || a.inspectionId === inspection.id,
    );
    if (linkedAptForSign) {
      const aptAlts = linkedAptForSign.scheduleAlterations ?? [];
      const matchedAptAlt = aptAlts.find((a) => a.id === targetAlt.id);
      if (matchedAptAlt) {
        matchedAptAlt.employeeSignature = targetAlt.employeeSignature;
      } else {
        linkedAptForSign.scheduleAlterations = [...aptAlts, { ...targetAlt }];
      }
    }

    const newDateBR = targetAlt.newDate.split('-').reverse().join('/');
    addNotification(db, {
      userId: 'admin',
      title: `Funcionário Assinou Alteração (${inspection.protocol})`,
      message: `${current.name} (técnico) assinou a alteração da vistoria para ${newDateBR} às ${targetAlt.newTime}.`,
      level: 'info',
      relatedTab: 'inspections',
    });

    saveDb(db);
    return inspection;
  }

  // Admin: Iniciar Cancelamento da Vistoria com Assinatura (vai para Cliente assinar + Funcionário se já chegou/foi recebido no local)
  const cancelInspectionMatch = path.match(/^\/api\/admin\/inspections\/([^/]+)\/cancel$/);
  if (cancelInspectionMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') {
      throw new Error('Acesso restrito ao Administrador.');
    }
    const inspection = db.inspections.find((i) => i.id === cancelInspectionMatch[1]);
    if (!inspection) throw new Error('Vistoria não encontrada.');
    if (inspection.clientOutOfPlan) {
      throw new Error(
        'Cliente fora do Plano atualmente. Esta vistoria permanece apenas para consulta histórica.',
      );
    }
    if (
      isInspectionConcluded(inspection) ||
      inspection.status === 'Assinada' ||
      Boolean(inspection.signature)
    ) {
      throw new Error('Vistoria já assinada pelo cliente ou concluída não pode ser cancelada.');
    }
    if (inspection.cancellationPending) {
      throw new Error(
        'O cancelamento desta vistoria já foi assinado pelo Administrador e aguarda assinatura de confirmação.',
      );
    }

    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    if (reason.length < 5) {
      throw new Error('Informe o motivo do cancelamento da vistoria (mínimo de 5 caracteres).');
    }

    const adminSig = parseCancellationSignature(
      body?.adminSignature || body?.signature,
      current.name,
    );
    if (!adminSig) {
      throw new Error(
        'Registre sua assinatura digital de Administrador para iniciar o cancelamento da vistoria.',
      );
    }

    const nowIso = new Date().toISOString();
    const linkedApt = db.appointments.find(
      (a) => a.id === inspection.appointmentId || a.inspectionId === inspection.id,
    );
    const linkedReq = inspection.serviceRequestId
      ? db.serviceRequests.find((r) => r.id === inspection.serviceRequestId)
      : undefined;

    const requiresEmployeeSig = isBookingOnSiteOrReceived({
      inspection,
      apt: linkedApt,
      sReq: linkedReq,
    });

    syncPendingCancellationFields({
      inspection,
      apt: linkedApt,
      sReq: linkedReq,
      pending: true,
      requestedAt: nowIso,
      reason,
      adminSignature: adminSig,
      clientSignature: null,
      employeeSignature: null,
      requiresEmployeeSignature: requiresEmployeeSig,
      clientNotSignedEvidence: false,
    });

    const schedText = `${inspection.date.split('-').reverse().join('/')} às ${inspection.scheduledTime || '09:00'}`;
    addNotification(db, {
      userId: inspection.clientId,
      title: `Assinar Cancelamento da ${inspection.category} (${inspection.protocol})`,
      message: `O Administrador assinou o cancelamento da ${inspection.category} (${schedText}). Acesse Minhas Vistorias para assinar e confirmar.${requiresEmployeeSig ? ' O funcionário também assinará confirmando no local.' : ''}`,
      level: 'urgent',
      relatedTab: 'inspections',
    });

    if (requiresEmployeeSig) {
      for (const empId of getBookingEmployeeIds({
        inspection,
        apt: linkedApt,
        sReq: linkedReq,
      })) {
        addNotification(db, {
          userId: empId,
          title: `Assinar Cancelamento da Vistoria (${inspection.protocol})`,
          message: `O Administrador assinou o cancelamento da ${inspection.category} de ${inspection.clientName} (${schedText}). Como o recebimento no local já foi registrado, assine o cancelamento em Vistorias ou Agenda.`,
          level: 'urgent',
          relatedTab: 'inspections',
        });
      }
    }

    syncUpcomingNotifications(db);
    saveDb(db);
    return {
      ok: true,
      pending: true,
      requiresEmployeeSignature: requiresEmployeeSig,
      inspection,
    };
  }

  // Cliente ou Funcionário: Assinar e Confirmar Cancelamento pendente de Vistoria
  const confirmCancelInspectionMatch = path.match(
    /^\/api\/inspections\/([^/]+)\/confirm-cancellation$/,
  );
  if (confirmCancelInspectionMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    const inspection = db.inspections.find((i) => i.id === confirmCancelInspectionMatch[1]);
    if (!inspection) throw new Error('Vistoria não encontrada.');
    if (!inspection.cancellationPending || !inspection.cancellationAdminSignature) {
      throw new Error('Não há cancelamento pendente de assinatura nesta vistoria.');
    }

    const linkedApt = db.appointments.find(
      (a) => a.id === inspection.appointmentId || a.inspectionId === inspection.id,
    );
    const linkedReq = inspection.serviceRequestId
      ? db.serviceRequests.find((r) => r.id === inspection.serviceRequestId)
      : undefined;

    if (current.role === 'client') {
      if (inspection.clientId !== current.id) {
        throw new Error('Apenas o cliente titular pode assinar este cancelamento.');
      }
      if (inspection.cancellationClientSignature) {
        throw new Error('Você já assinou a confirmação deste cancelamento.');
      }
      const clientSig = parseCancellationSignature(
        body?.clientSignature || body?.signature,
        current.name,
      );
      if (!clientSig) {
        throw new Error('Desenhe ou digite sua assinatura para confirmar o cancelamento.');
      }
      syncPendingCancellationFields({
        inspection,
        apt: linkedApt,
        sReq: linkedReq,
        pending: true,
        clientSignature: clientSig,
        clientNotSignedEvidence: false,
      });
    } else if (current.role === 'employee') {
      if (!inspection.cancellationRequiresEmployeeSignature) {
        throw new Error('Este cancelamento não requer assinatura do funcionário.');
      }
      const allowedEmpIds = getBookingEmployeeIds({
        inspection,
        apt: linkedApt,
        sReq: linkedReq,
      });
      if (allowedEmpIds.length > 0 && !allowedEmpIds.includes(current.id)) {
        throw new Error('Você não faz parte da equipe designada para este atendimento.');
      }
      if (inspection.cancellationEmployeeSignature) {
        throw new Error('Você já assinou a confirmação deste cancelamento.');
      }
      const empSig = parseCancellationSignature(
        body?.employeeSignature || body?.signature,
        current.name,
      );
      if (!empSig) {
        throw new Error('Desenhe ou digite sua assinatura de funcionário para confirmar.');
      }
      syncPendingCancellationFields({
        inspection,
        apt: linkedApt,
        sReq: linkedReq,
        pending: true,
        employeeSignature: empSig,
      });
    } else {
      throw new Error('Apenas cliente ou funcionário podem confirmar esta etapa de assinatura.');
    }

    const requiresEmp = Boolean(inspection.cancellationRequiresEmployeeSignature);
    const allSigned =
      Boolean(inspection.cancellationClientSignature) &&
      (!requiresEmp || Boolean(inspection.cancellationEmployeeSignature));

    if (allSigned) {
      const finalReason =
        inspection.cancellationReason?.trim() ||
        'Cancelamento confirmado pelas assinaturas necessárias.';
      finalizeAdminPendingCancellation(db, {
        inspection,
        apt: linkedApt,
        sReq: linkedReq,
        actorName: inspection.cancellationAdminSignature.signerName || 'Administrador',
        finalReason,
      });
      addNotification(db, {
        userId: 'admin',
        title: `Cancelamento da Vistoria Concluído (${inspection.protocol})`,
        message: `${current.name} registrou a assinatura final e a ${inspection.category} (${inspection.protocol}) foi cancelada em definitivo.`,
        level: 'info',
        relatedTab: 'inspections',
      });
      saveDb(db);
      return { ok: true, finalized: true, inspection: null };
    }

    addNotification(db, {
      userId: 'admin',
      title: `Assinatura de Cancelamento Registrada (${inspection.protocol})`,
      message: `${current.name} (${current.role === 'employee' ? 'Funcionário' : 'Cliente'}) assinou o cancelamento de ${inspection.protocol}. Aguardando assinatura restante.`,
      level: 'info',
      relatedTab: 'inspections',
    });

    saveDb(db);
    return { ok: true, finalized: false, inspection };
  }

  // Admin: Concluir cancelamento de Vistoria usando Provas do WhatsApp Business (quando cliente/outro não assinou no app)
  const finalizeNoSignInspectionMatch = path.match(
    /^\/api\/inspections\/([^/]+)\/finalize-cancellation-without-client$/,
  );
  if (finalizeNoSignInspectionMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    const inspection = db.inspections.find((i) => i.id === finalizeNoSignInspectionMatch[1]);
    if (!inspection) throw new Error('Vistoria não encontrada.');
    if (!inspection.cancellationPending || !inspection.cancellationAdminSignature) {
      throw new Error('Assine e envie o cancelamento antes de finalizar com provas do WhatsApp.');
    }

    const linkedApt = db.appointments.find(
      (a) => a.id === inspection.appointmentId || a.inspectionId === inspection.id,
    );
    const linkedReq = inspection.serviceRequestId
      ? db.serviceRequests.find((r) => r.id === inspection.serviceRequestId)
      : undefined;

    const customReason =
      typeof body?.reason === 'string' && body.reason.trim()
        ? body.reason.trim()
        : inspection.cancellationReason ||
          'Cancelamento concluído pelo Administrador com comprovação via WhatsApp Business.';

    finalizeAdminPendingCancellation(db, {
      inspection,
      apt: linkedApt,
      sReq: linkedReq,
      actorName: current.name,
      finalReason: customReason,
      clientNotSignedEvidence: true,
    });
    saveDb(db);
    return { ok: true, finalized: true, protocol: inspection.protocol };
  }

  // Client: Enviar Documentos (CPF/CNPJ e Identidade Frente/Verso) para Aprovação em Planos
  if (path === '/api/client/submit-documents' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') {
      throw new Error('Apenas perfis de cliente enviam documentos para o plano.');
    }

    const rawDoc = typeof body?.documentNumber === 'string' ? body.documentNumber.trim() : '';
    const rawCpf = typeof body?.cpf === 'string' ? body.cpf.trim() : '';
    const rawCnpj = typeof body?.cnpj === 'string' ? body.cnpj.trim() : '';
    const existingCpf = (
      current.cpf ||
      (current.documentType === 'CPF' ? current.documentNumber : '') ||
      ''
    ).trim();

    const lockedPersonType: 'PF' | 'PJ' | null =
      current.personType ??
      (current.documentType === 'CNPJ'
        ? 'PJ'
        : current.documentType === 'CPF'
          ? 'PF'
          : null);
    const requestedPersonType =
      body?.personType === 'PJ' ? 'PJ' : body?.personType === 'PF' ? 'PF' : null;
    if (lockedPersonType && requestedPersonType && requestedPersonType !== lockedPersonType) {
      throw new Error(
        `Este cadastro foi definido como ${
          lockedPersonType === 'PJ' ? 'Pessoa Jurídica (CNPJ)' : 'Pessoa Física (CPF)'
        } e não pode alterar o tipo de documento.`,
      );
    }
    const personType: 'PF' | 'PJ' = lockedPersonType ?? requestedPersonType ?? 'PF';
    const docType: 'CPF' | 'CNPJ' = personType === 'PJ' ? 'CNPJ' : 'CPF';

    let formattedCpf = '';
    let formattedCnpj = '';
    let docNumber = '';

    if (personType === 'PF') {
      const cpfCandidate = rawCpf || rawDoc || existingCpf;
      if (!isValidCpf(cpfCandidate)) {
        throw new Error('Informe um CPF matematicamente válido para prosseguir.');
      }
      formattedCpf = formatCpf(cpfCandidate);
      if (existingCpf && formattedCpf !== formatCpf(existingCpf)) {
        throw new Error('Depois que um CPF é cadastrado, não é possível editá-lo.');
      }
      docNumber = formattedCpf;
    } else {
      const cnpjCandidate = rawCnpj || rawDoc || current.cnpj || '';
      if (!isValidCnpj(cnpjCandidate)) {
        throw new Error('Informe um CNPJ matematicamente válido para prosseguir.');
      }
      const cpfCandidate = rawCpf || existingCpf;
      if (!isValidCpf(cpfCandidate)) {
        throw new Error('Informe um CPF matematicamente válido para o responsável pelo CNPJ.');
      }
      formattedCnpj = formatCnpj(cnpjCandidate);
      formattedCpf = formatCpf(cpfCandidate);
      if (existingCpf && formattedCpf !== formatCpf(existingCpf)) {
        throw new Error('Depois que um CPF é cadastrado, não é possível editá-lo.');
      }
      docNumber = formattedCnpj;
    }

    const idDocumentFront =
      typeof body?.idDocumentFront === 'string' ? body.idDocumentFront.trim() : '';
    const idDocumentBack =
      typeof body?.idDocumentBack === 'string' ? body.idDocumentBack.trim() : '';
    const nowUploadIso = new Date().toISOString();
    const idDocumentFrontUploadedAt =
      typeof body?.idDocumentFrontUploadedAt === 'string' && body.idDocumentFrontUploadedAt.trim()
        ? body.idDocumentFrontUploadedAt.trim()
        : getMediaUploadTimestamp(idDocumentFront) || nowUploadIso;
    const idDocumentBackUploadedAt =
      typeof body?.idDocumentBackUploadedAt === 'string' && body.idDocumentBackUploadedAt.trim()
        ? body.idDocumentBackUploadedAt.trim()
        : getMediaUploadTimestamp(idDocumentBack) || nowUploadIso;

    if (!idDocumentFront || !idDocumentBack) {
      throw new Error(
        'Envie as fotos do Documento de Identidade (Frente e Verso) para análise da administradora.',
      );
    }

    const companyName =
      personType === 'PJ' && typeof body?.companyName === 'string'
        ? body.companyName.trim() || current.companyName
        : current.companyName;
    const companyAddress =
      personType === 'PJ' && typeof body?.companyAddress === 'string'
        ? sanitizeAddressDisplay(body.companyAddress) || current.companyAddress
        : current.companyAddress;

    current.personType = personType;
    current.cpf = existingCpf ? formatCpf(existingCpf) : formattedCpf;
    current.cnpj = personType === 'PJ' ? formattedCnpj : undefined;
    current.documentType = docType;
    current.documentNumber = docNumber;
    current.companyName = companyName;
    current.companyAddress = companyAddress;
    current.idDocumentFront = idDocumentFront;
    current.idDocumentBack = idDocumentBack;
    current.idDocumentFrontUploadedAt = idDocumentFrontUploadedAt;
    current.idDocumentBackUploadedAt = idDocumentBackUploadedAt;
    current.documentsApprovalStatus = 'pending';
    current.documentsSubmittedAt = nowUploadIso;
    current.documentsReviewedAt = undefined;
    current.documentsReviewedBy = undefined;
    current.documentsRejectionReason = undefined;

    addNotification(db, {
      userId: 'admin',
      title: 'Documentos Enviados para Aprovação (Planos)',
      message: `${current.name} enviou os documentos (CPF/CNPJ e Identidade Frente e Verso). Aprove na aba Planos para liberar o aceite do plano.`,
      level: 'warning',
      relatedTab: 'proposals',
    });

    saveDb(db);
    return sanitizeUser(current);
  }

  // Admin: Aprovar Documentos do Cliente na aba Planos
  const approveDocsMatch = path.match(/^\/api\/admin\/clients\/([^/]+)\/approve-documents$/);
  if (approveDocsMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const targetId = approveDocsMatch[1];
    const target = db.users.find((u) => u.id === targetId && u.role === 'client');
    if (!target) throw new Error('Cliente não encontrado.');

    if (!target.idDocumentFront || !target.idDocumentBack || (!target.cpf && !target.documentNumber)) {
      throw new Error(
        'O cliente ainda não enviou CPF/CNPJ e as fotos do Documento de Identidade (Frente e Verso).',
      );
    }

    target.documentsApprovalStatus = 'approved';
    target.documentsReviewedAt = new Date().toISOString();
    target.documentsReviewedBy = current.name;
    target.documentsRejectionReason = undefined;

    addNotification(db, {
      userId: target.id,
      title: 'Documentos Aprovados — Aceite do Plano Liberado!',
      message: `Seus documentos foram aprovados por ${current.name}. Acesse Meu Plano para assinar e ativar seu plano.`,
      level: 'info',
      relatedTab: 'plan',
    });

    saveDb(db);
    return sanitizeUser(target);
  }

  // Admin: Recusar Documentos do Cliente na aba Planos (solicitar reenvio)
  const rejectDocsMatch = path.match(/^\/api\/admin\/clients\/([^/]+)\/reject-documents$/);
  if (rejectDocsMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const targetId = rejectDocsMatch[1];
    const target = db.users.find((u) => u.id === targetId && u.role === 'client');
    if (!target) throw new Error('Cliente não encontrado.');

    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    if (reason.length < 5) {
      throw new Error('Informe o motivo da recusa dos documentos (mínimo 5 caracteres).');
    }

    target.documentsApprovalStatus = 'rejected';
    target.documentsReviewedAt = new Date().toISOString();
    target.documentsReviewedBy = current.name;
    target.documentsRejectionReason = reason;

    addNotification(db, {
      userId: target.id,
      title: 'Documentos Recusados — Reenvio Necessário',
      message: `Os documentos enviados precisam ser corrigidos/reenviados. Motivo: ${reason}`,
      level: 'warning',
      relatedTab: 'plan',
    });

    saveDb(db);
    return sanitizeUser(target);
  }

  // Client: Ativar Plano
  if (path === '/api/client/activate-plan' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') {
      throw new Error('Apenas perfis de cliente ativam assinaturas.');
    }
    if (
      current.status === 'Assinante Ativo' ||
      current.status === 'Cancelamento Solicitado'
    ) {
      throw new Error(
        'Seu plano já foi assinado e os boletos do carnê não podem ser alterados diretamente.',
      );
    }

    const signedInitial = db.inspections.find(
      (i) =>
        i.clientId === current.id &&
        i.category === 'Vistoria Inicial' &&
        i.status === 'Assinada' &&
        i.proposal !== null,
    );

    if (!signedInitial || !signedInitial.proposal) {
      throw new Error('É necessário assinar a Vistoria Inicial antes de ativar seu plano.');
    }

    const tier: PlanTier =
      body?.planTier === 'basico' ||
      body?.planTier === 'comfort' ||
      body?.planTier === 'corporativo'
        ? body.planTier
        : 'comfort';

    const modality: PlanModality =
      body?.planModality === 'Plus Cashback' ? 'Plus Cashback' : 'Standard';

    const fidelity: FidelityMonths =
      body?.fidelityMonths === 6 ||
      body?.fidelityMonths === 12 ||
      body?.fidelityMonths === 24
        ? body.fidelityMonths
        : 12;

    const rawDoc = typeof body?.documentNumber === 'string' ? body.documentNumber.trim() : '';
    const rawCpf = typeof body?.cpf === 'string' ? body.cpf.trim() : '';
    const rawCnpj = typeof body?.cnpj === 'string' ? body.cnpj.trim() : '';
    const existingCpf = (
      current.cpf ||
      (current.documentType === 'CPF' ? current.documentNumber : '') ||
      ''
    ).trim();

    const lockedPersonType: 'PF' | 'PJ' | null =
      current.personType ??
      (current.documentType === 'CNPJ'
        ? 'PJ'
        : current.documentType === 'CPF'
          ? 'PF'
          : null);
    const requestedPersonType =
      body?.personType === 'PJ' ? 'PJ' : body?.personType === 'PF' ? 'PF' : null;
    if (lockedPersonType && requestedPersonType && requestedPersonType !== lockedPersonType) {
      throw new Error(
        `Este cadastro foi definido como ${
          lockedPersonType === 'PJ' ? 'Pessoa Jurídica (CNPJ)' : 'Pessoa Física (CPF)'
        } na área de Interessados e deve concluir o plano na mesma modalidade.`,
      );
    }
    const personType: 'PF' | 'PJ' = lockedPersonType ?? requestedPersonType ?? 'PF';
    const docType: 'CPF' | 'CNPJ' = personType === 'PJ' ? 'CNPJ' : 'CPF';

    let formattedCpf = '';
    let formattedCnpj = '';
    let docNumber = '';

    if (personType === 'PF') {
      const cpfCandidate = rawCpf || rawDoc || existingCpf;
      if (!isValidCpf(cpfCandidate)) {
        throw new Error('Informe um CPF matematicamente válido para prosseguir.');
      }
      formattedCpf = formatCpf(cpfCandidate);
      if (existingCpf && formattedCpf !== formatCpf(existingCpf)) {
        throw new Error('Depois que um CPF é cadastrado, não é possível editá-lo.');
      }
      docNumber = formattedCpf;
    } else {
      const cnpjCandidate = rawCnpj || rawDoc;
      if (!isValidCnpj(cnpjCandidate)) {
        throw new Error('Informe um CNPJ matematicamente válido para prosseguir.');
      }
      const cpfCandidate = rawCpf || existingCpf;
      if (!isValidCpf(cpfCandidate)) {
        throw new Error('Informe um CPF matematicamente válido para o responsável pelo CNPJ.');
      }
      formattedCnpj = formatCnpj(cnpjCandidate);
      formattedCpf = formatCpf(cpfCandidate);
      if (existingCpf && formattedCpf !== formatCpf(existingCpf)) {
        throw new Error('Depois que um CPF é cadastrado, não é possível editá-lo.');
      }
      docNumber = formattedCnpj;
    }

    const idDocumentFront =
      typeof body?.idDocumentFront === 'string' ? body.idDocumentFront.trim() : '';
    const idDocumentBack =
      typeof body?.idDocumentBack === 'string' ? body.idDocumentBack.trim() : '';
    const nowUploadIso = new Date().toISOString();
    const idDocumentFrontUploadedAt =
      typeof body?.idDocumentFrontUploadedAt === 'string' && body.idDocumentFrontUploadedAt.trim()
        ? body.idDocumentFrontUploadedAt.trim()
        : getMediaUploadTimestamp(idDocumentFront) || nowUploadIso;
    const idDocumentBackUploadedAt =
      typeof body?.idDocumentBackUploadedAt === 'string' && body.idDocumentBackUploadedAt.trim()
        ? body.idDocumentBackUploadedAt.trim()
        : getMediaUploadTimestamp(idDocumentBack) || nowUploadIso;

    if (!idDocumentFront || !idDocumentBack) {
      throw new Error(
        'Envie as fotos do Documento de Identidade (Frente e Verso) para aceitar o plano.',
      );
    }

    const hasLegacyApproval =
      current.documentsApprovalStatus === undefined &&
      (current.contracts?.length ?? 0) > 0 &&
      Boolean(current.idDocumentFront && current.idDocumentBack);
    if (current.documentsApprovalStatus !== 'approved' && !hasLegacyApproval) {
      if (current.documentsApprovalStatus === 'pending') {
        throw new Error(
          'Seus documentos já foram enviados e aguardam aprovação da administradora na aba Planos para liberar o aceite do plano.',
        );
      }
      if (current.documentsApprovalStatus === 'rejected') {
        throw new Error(
          `Seus documentos foram recusados (${current.documentsRejectionReason || 'reenvio necessário'}). Envie novamente os documentos para aprovação antes de aceitar o plano.`,
        );
      }
      throw new Error(
        'Envie seus documentos (CPF/CNPJ e Identidade Frente e Verso) e aguarde a aprovação da administradora na aba Planos para poder aceitar o plano.',
      );
    }

    if (
      (current.idDocumentFront && idDocumentFront !== current.idDocumentFront) ||
      (current.idDocumentBack && idDocumentBack !== current.idDocumentBack)
    ) {
      throw new Error(
        'Você alterou as fotos do documento após a aprovação. Envie novamente os documentos para nova aprovação antes de aceitar o plano.',
      );
    }

    const companyName =
      personType === 'PJ' && typeof body?.companyName === 'string'
        ? body.companyName.trim() || undefined
        : undefined;
    const companyAddress =
      personType === 'PJ' && typeof body?.companyAddress === 'string'
        ? sanitizeAddressDisplay(body.companyAddress) || undefined
        : undefined;

    // Nome, e-mail, telefone e endereço vêm da aba de Interessados e não podem ser alterados na contratação do plano.

    const option = signedInitial.proposal[tier];
    const monthlyPrice =
      modality === 'Plus Cashback' ? option.plusMonthly : option.standardMonthly;
    const plusExtraPaid = Math.max(
      0,
      Number((option.plusMonthly - option.standardMonthly).toFixed(2)),
    );
    const clientContribution =
      modality === 'Plus Cashback'
        ? plusExtraPaid > 0
          ? plusExtraPaid
          : Number(((option.monthlyCashback * 2) / 3).toFixed(2))
        : 0;
    const companyBonus =
      modality === 'Plus Cashback'
        ? Number((clientContribution * 0.5).toFixed(2))
        : 0;
    const monthlyCashback =
      modality === 'Plus Cashback'
        ? Number((clientContribution + companyBonus).toFixed(2))
        : 0;

    const limits = getPlanLimits(tier, db.planPricingConfig);
    const planLabel = getConfiguredPlanName(tier, db.planPricingConfig);

    const promoConfig = clonePromoDiscount(
      signedInitial.proposalPromoDiscount ??
        db.planPricingConfig?.promoDiscount ??
        DEFAULT_PROMO_DISCOUNT,
    );

    const nowDate = new Date();
    const startIso = formatIsoDateLocal(nowDate);
    const refMonth = startIso.slice(0, 7);

    const existingCarne = getClientCarneInstallments(db, current.id);
    const openCarne = existingCarne.filter((inv) => inv.status !== 'Pago');
    const paidCarneCount = existingCarne.filter((inv) => inv.status === 'Pago').length;

    let maxMaterialPos = 0;
    for (let idx = 0; idx < openCarne.length; idx += 1) {
      const inv = openCarne[idx];
      const hasMat =
        (inv.extraMaterialAmount ?? 0) > 0 ||
        (inv.materialBreakdown?.length ?? 0) > 0 ||
        (inv.scheduledCashbackBreakdown?.length ?? 0) > 0;
      if (hasMat) {
        maxMaterialPos = idx + 1;
      }
    }

    let effectiveFidelity: FidelityMonths = fidelity;
    if (openCarne.length > 0) {
      const minNeeded = Math.max(
        current.lockedFidelityMonths ?? 0,
        openCarne[0]?.totalInstallments ?? 0,
        openCarne.length,
        maxMaterialPos,
      );
      const lockedFidelity: FidelityMonths =
        minNeeded <= 6 ? 6 : minNeeded <= 12 ? 12 : 24;

      if (fidelity < lockedFidelity || fidelity < openCarne.length || fidelity < maxMaterialPos) {
        throw new Error(
          `Não é possível reduzir a fidelidade para ${fidelity} meses enquanto ainda existem ${openCarne.length} parcela(s) em aberto${maxMaterialPos > 0 ? ` e ${maxMaterialPos} parcela(s) de material nos boletos` : ''}. A fidelidade mínima obrigatória é ${lockedFidelity} meses.`,
        );
      }
      if (fidelity !== lockedFidelity) {
        throw new Error(
          `A renovação ou alteração do prazo de fidelidade (${lockedFidelity} meses) só é permitida após o término e quitação de todas as parcelas do plano atual.`,
        );
      }
      effectiveFidelity = lockedFidelity;
    }

    current.status = 'Assinante Ativo';
    current.personType = personType;
    current.cpf = formattedCpf;
    current.cnpj = personType === 'PJ' ? formattedCnpj : undefined;
    current.companyName = companyName;
    current.companyAddress = companyAddress;
    current.idDocumentFront = idDocumentFront;
    current.idDocumentBack = idDocumentBack;
    current.idDocumentFrontUploadedAt = idDocumentFrontUploadedAt;
    current.idDocumentBackUploadedAt = idDocumentBackUploadedAt;
    current.documentType = docType;
    current.documentNumber = docNumber;
    current.planTier = tier;
    current.planModality = modality;
    current.fidelityMonths = effectiveFidelity;
    current.lockedFidelityMonths = undefined;
    current.remainingFidelityInstallments = undefined;
    current.remainingMaterialInstallments = undefined;
    current.monthlyPrice = monthlyPrice;
    current.monthlyCashback = monthlyCashback;
    current.cashbackClientMonthlyContribution = clientContribution;
    current.cashbackBonusMonthly = companyBonus;
    current.clientVaultBalance = current.clientVaultBalance ?? 0;
    current.bonusVaultBalance = current.bonusVaultBalance ?? 0;
    syncVaultTotals(current);
    current.servicesLimitMonth = limits.servicesLimit;
    current.emergenciesLimitMonth = limits.emergenciesLimit;
    current.servicesUsedMonth = 0;
    current.emergenciesUsedMonth = 0;
    current.promoDiscountConfig = promoConfig;
    current.currentCycleMonth = refMonth;

    if (openCarne.length > 0) {
      // Preserva as parcelas restantes do carnê atual, seus vencimentos e TODO o material extra parcelado nos boletos
      for (let idx = 0; idx < openCarne.length; idx += 1) {
        const inv = openCarne[idx];
        const monthNumber = paidCarneCount + idx + 1;
        const promoCalc = calculateMonthDiscountedPrice(
          monthlyPrice,
          monthNumber,
          promoConfig,
        );
        inv.baseMonthly = promoCalc.finalPrice;
        if (promoCalc.hasDiscount) {
          inv.originalMonthlyPrice = Number(monthlyPrice.toFixed(2));
          inv.discountAmount = promoCalc.discountAmount;
          inv.isFirstMonthDiscount = true;
        } else {
          delete inv.originalMonthlyPrice;
          delete inv.discountAmount;
          delete inv.isFirstMonthDiscount;
        }
        inv.totalAmount = Number(
          (inv.baseMonthly + (inv.extraMaterialAmount ?? 0)).toFixed(2),
        );
        inv.description = promoCalc.hasDiscount
          ? `Parcela ${inv.installmentNumber ?? monthNumber}/${inv.totalInstallments ?? effectiveFidelity} (${promoCalc.badgeText}) — ${planLabel} · ${modality}`
          : `Parcela ${inv.installmentNumber ?? monthNumber}/${inv.totalInstallments ?? effectiveFidelity} — ${planLabel} · ${modality} (${effectiveFidelity}m)`;
        inv.pixCode = buildSimulatedPixCode(inv.id, current.name, inv.totalAmount);
      }

      if (paidCarneCount === 0) {
        current.creditsActive = false;
      } else {
        syncClientCycleAndCredits(db, current);
      }

      const nextOpenInv = openCarne[0];
      addNotification(db, {
        userId: current.id,
        title: `Plano Atualizado (${planLabel} · ${modality})`,
        message: `Seu plano foi atualizado mantendo seu cashback acumulado e ${openCarne.length} parcela(s) restante(s) (incluindo eventuais valores de material nos boletos). Próxima parcela em aberto: R$ ${nextOpenInv.totalAmount.toFixed(2)}.`,
        level: 'info',
        relatedTab: 'invoices',
      });

      addNotification(db, {
        userId: 'admin',
        title: `Plano Reescolhido pelo Cliente (${planLabel})`,
        message: `${current.name} reescolheu ${planLabel} (${modality}, ${effectiveFidelity}m), preservando cashback e ${openCarne.length} parcela(s) restante(s) com materiais.`,
        level: 'info',
        relatedTab: 'invoices',
      });
    } else {
      current.creditsActive = false;

      const createdCarne = generateCarneInvoicesForUser(db, current, {
        tier,
        modality,
        fidelityMonths: effectiveFidelity,
        monthlyPrice,
        promoConfig,
        startDateIso: startIso,
        applyPromo: true,
      });
      const firstInvoice = createdCarne[0];

      addNotification(db, {
        userId: current.id,
        title: `Carnê de ${effectiveFidelity}x Gerado — Pague a 1ª Parcela para Liberar Créditos`,
        message: `Seu carnê de ${effectiveFidelity} parcelas (30 em 30 dias) foi gerado! A 1ª parcela de R$ ${firstInvoice.totalAmount.toFixed(2)} já está disponível em Meus Boletos. Seus ${limits.servicesLimit} créditos mensais (não acumulativos) são liberados após o pagamento.`,
        level: 'warning',
        relatedTab: 'invoices',
      });

      addNotification(db, {
        userId: 'admin',
        title: `Nova Assinatura (${effectiveFidelity}x Carnê Pix Gerado)`,
        message: `${current.name} escolheu ${planLabel} (${modality}, ${effectiveFidelity}m). 1ª parcela: R$ ${firstInvoice.totalAmount.toFixed(2)}.`,
        level: 'warning',
        relatedTab: 'invoices',
      });
    }

    const firstPromoCalc = calculateMonthDiscountedPrice(monthlyPrice, 1, promoConfig);
    const nowSignedIso = new Date().toISOString();
    updateUserContractStatuses(
      current,
      ['Não Assinado - Pendente'],
      'Não Assinado - Cancelado',
    );
    updateUserContractStatuses(
      current,
      ['Assinado - Ativo', 'Assinado - Pausado'],
      'Assinado - Cancelado',
    );
    prependUserContract(current, {
      contractId: nextContractId(db, current),
      createdAt: nowSignedIso,
      signedAt: nowSignedIso,
      status: 'Assinado - Ativo',
      personType,
      clientName: current.name,
      clientEmail: current.email,
      clientPhone: current.whatsapp,
      cpf: formattedCpf,
      cnpj: personType === 'PJ' ? formattedCnpj : undefined,
      companyName,
      companyAddress,
      serviceAddress: signedInitial.clientAddress || current.address,
      inspectionProtocol: signedInitial.protocol,
      inspectionNotes: signedInitial.proposalNotes,
      planTier: tier,
      planLabel,
      planModality: modality,
      fidelityMonths: effectiveFidelity,
      monthlyPrice,
      firstMonthPrice: firstPromoCalc.hasDiscount
        ? firstPromoCalc.finalPrice
        : undefined,
      promoSummary:
        promoConfig.durationMonths > 0
          ? formatPromoSummaryText(promoConfig)
          : undefined,
      servicesLimit: limits.servicesLimit,
      emergenciesLimit: limits.emergenciesLimit,
      plusClientMonthly: modality === 'Plus Cashback' ? clientContribution : 0,
      plusBonusMonthly: modality === 'Plus Cashback' ? companyBonus : 0,
      correctionRate:
        db.planPricingConfig?.clientVaultMonthlyCorrectionRate ?? 1.0,
    });

    saveDb(db);
    return sanitizeUser(current);
  }

  // Client: Solicitar Cancelamento
  if (path === '/api/client/request-cancellation' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') {
      throw new Error('Ação disponível apenas para assinantes.');
    }
    if (current.status !== 'Assinante Ativo') {
      throw new Error('Sua assinatura não está ativa ou já possui solicitação em andamento.');
    }

    current.status = 'Cancelamento Solicitado';
    current.cancellationRequestedAt = new Date().toISOString();
    addNotification(db, {
      userId: 'admin',
      title: 'Solicitação de Cancelamento',
      message: `${current.name} solicitou o cancelamento do plano. Acesse a aba Cancelados para emitir o Dossiê e concluir o encerramento.`,
      level: 'warning',
      relatedTab: 'cancelled',
    });

    saveDb(db);
    return sanitizeUser(current);
  }

  // Admin: Criar Agendamento (suporta Atendimento de Cliente e Agendamento Livre)
  if (path === '/api/admin/appointments' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const rawClientId = typeof body?.clientId === 'string' ? body.clientId.trim() : '';
    const requestedCustom = Boolean(body?.isCustom);
    const client = rawClientId
      ? db.users.find((u) => u.id === rawClientId && u.role === 'client')
      : undefined;
    if (rawClientId && !client) throw new Error('Cliente não encontrado.');
    if (!requestedCustom && !client) {
      throw new Error('Selecione um cliente ou utilize o modo Agendamento Livre.');
    }

    const rawType = typeof body?.type === 'string' ? body.type.trim() : '';
    const type: AppointmentType =
      rawType || (requestedCustom || !client ? 'Compromisso Livre' : 'Vistoria Inicial');
    const isCustomApt =
      requestedCustom ||
      !client ||
      (type !== 'Vistoria Inicial' &&
        type !== 'Vistoria de Serviço' &&
        type !== 'Serviço Normal' &&
        type !== 'Chamado de Emergência');

    if (client && type === 'Vistoria Inicial') {
      const initialBlock = getClientInitialInspectionBlock(
        client.id,
        db.inspections,
        db.appointments,
      );
      if (initialBlock.blocked) {
        throw new Error(initialBlock.reason);
      }
    }
    const title = typeof body?.title === 'string' && body.title.trim() ? body.title.trim() : type;
    const date = typeof body?.date === 'string' ? body.date : '';
    const time = typeof body?.time === 'string' ? body.time : '';
    const rawDuration = body?.durationMinutes;
    if (
      rawDuration !== undefined &&
      rawDuration !== '' &&
      (!Number.isFinite(Number(rawDuration)) ||
        Number(rawDuration) < 15 ||
        Number(rawDuration) > 1440)
    ) {
      throw new Error('Informe uma duração válida entre 15 e 1440 minutos.');
    }
    const durationMinutes =
      rawDuration !== undefined && rawDuration !== ''
        ? normalizeDurationMinutes(rawDuration, DEFAULT_SERVICE_DURATION_MINUTES)
        : DEFAULT_SERVICE_DURATION_MINUTES;
    const rawAddress = typeof body?.address === 'string' ? body.address.trim() : '';
    const address = rawAddress || (client ? client.address : '');
    let protocol = typeof body?.protocol === 'string' ? body.protocol.trim() : '';
    const notes = typeof body?.notes === 'string' ? body.notes.trim() : '';
    const resolvedTeam = resolveAssignedEmployees(db, body?.assignedEmployeeIds);
    if (
      client &&
      type === 'Vistoria de Serviço' &&
      db.users.some((u) => u.role === 'employee') &&
      resolvedTeam.ids.length === 0
    ) {
      throw new Error('Selecione pelo menos 1 funcionário para realizar a Vistoria de Serviço.');
    }
    const resolvedSigEmp =
      client && isInspectionAppointmentType(type)
        ? resolveSignatureEmployee(db, resolvedTeam.ids, body?.signatureEmployeeId)
        : {};

    if (!date || !time || !title) {
      throw new Error('Informe título, data e horário do agendamento.');
    }

    const aptId = randomId('apt');
    let inspectionId =
      typeof body?.inspectionId === 'string' ? body.inspectionId.trim() : undefined;

    // Se for agendamento de Vistoria para cliente cadastrado sem vistoria vinculada ainda, cria automaticamente o registro de Vistoria
    if (client && isInspectionAppointmentType(type) && !inspectionId) {
      const existingByProto = protocol
        ? db.inspections.find((i) => i.protocol === protocol && i.clientId === client.id)
        : undefined;

      if (existingByProto) {
        inspectionId = existingByProto.id;
        existingByProto.appointmentId = aptId;
        existingByProto.date = date;
        existingByProto.scheduledTime = time;
        if (resolvedTeam.ids.length > 0) {
          existingByProto.assignedEmployeeIds = resolvedTeam.ids;
          existingByProto.assignedEmployeeNames = resolvedTeam.names;
          existingByProto.assignedEmployeePhones = resolvedTeam.phones;
          existingByProto.signatureEmployeeId = resolvedSigEmp.id;
          existingByProto.signatureEmployeeName = resolvedSigEmp.name;
        }
      } else {
        const newInsp: Inspection = {
          id: randomId('insp'),
          protocol: nextProtocol(db),
          clientId: client.id,
          clientName: client.name,
          clientAddress: address,
          category: type,
          status: 'Em Preenchimento',
          date,
          scheduledTime: time,
          assignedEmployeeIds: resolvedTeam.ids,
          assignedEmployeeNames: resolvedTeam.names,
          assignedEmployeePhones: resolvedTeam.phones,
          signatureEmployeeId: resolvedSigEmp.id,
          signatureEmployeeName: resolvedSigEmp.name,
          appointmentId: aptId,
          counts: {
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
          },
          rooms:
            type === 'Vistoria de Serviço'
              ? buildClonedInitialRooms(getClientInitialInspectionRooms(db, client.id), type)
              : [],
          technicalSummary: '',
          proposal: null,
          proposalSentAt: null,
          employeeSignature: null,
          signature: null,
          adminSignature: null,
          createdAt: new Date().toISOString(),
        };
        db.inspections.unshift(newInsp);
        inspectionId = newInsp.id;
        protocol = newInsp.protocol;
      }
    }

    const teamSummary = formatTeamNamesAndPhones(resolvedTeam.names, resolvedTeam.phones);
    const appointmentNotes = notes || (teamSummary ? `Equipe/Participantes: ${teamSummary}.` : '');

    const customContactName =
      typeof body?.clientName === 'string' && body.clientName.trim()
        ? body.clientName.trim()
        : 'Compromisso Livre (Admin)';
    const customContactWhatsapp =
      typeof body?.clientWhatsapp === 'string' ? body.clientWhatsapp.trim() : '';

    const initialStatus: AppointmentStatus =
      isCustomApt &&
      (body?.status === 'Agendado' ||
        body?.status === 'Em Andamento' ||
        body?.status === 'Concluído')
        ? (body.status as AppointmentStatus)
        : 'Agendado';

    const appointment: Appointment = {
      id: aptId,
      clientId: client ? client.id : '',
      clientName: client ? client.name : customContactName,
      clientWhatsapp: client ? client.whatsapp : customContactWhatsapp,
      address,
      protocol,
      type,
      isCustom: isCustomApt,
      title,
      date,
      time,
      durationMinutes,
      status: initialStatus,
      completedAt: initialStatus === 'Concluído' ? new Date().toISOString() : undefined,
      notes: appointmentNotes,
      assignedEmployeeIds: resolvedTeam.ids,
      assignedEmployeeNames: resolvedTeam.names,
      assignedEmployeePhones: resolvedTeam.phones,
      signatureEmployeeId: resolvedSigEmp.id,
      signatureEmployeeName: resolvedSigEmp.name,
      inspectionId,
      createdByUserId: current.id,
      createdByRole: 'admin',
      createdByName: current.name,
    };

    db.appointments.unshift(appointment);

    if (client && type === 'Vistoria Inicial' && client.status === 'Interessado') {
      client.status = 'Em Vistoria';
    }

    if (client) {
      addNotification(db, {
        userId: client.id,
        title: 'Novo Compromisso Agendado',
        message: `${type}: ${title} em ${date.split('-').reverse().join('/')} às ${time}.${teamSummary ? ` Técnico(s): ${teamSummary}.` : ''}`,
        level: 'info',
        relatedTab: 'agenda',
      });
    }

    for (const empId of resolvedTeam.ids) {
      addNotification(db, {
        userId: empId,
        title: `Agendamento Atribuído (${type})`,
        message: `${title} — ${appointment.clientName} em ${date.split('-').reverse().join('/')} às ${time}${address ? ` (${address})` : ''}.`,
        level: 'warning',
        relatedTab: 'agenda',
      });
    }

    syncUpcomingNotifications(db);
    saveDb(db);
    return appointment;
  }

  // Admin ou Colaborador: Editar / Concluir Agendamento
  const aptMatch = path.match(/^\/api\/admin\/appointments\/([^/]+)$/);
  if (aptMatch && upperMethod === 'PUT') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin' && current.role !== 'employee') {
      throw new Error('Acesso restrito à equipe Fabik Premium.');
    }

    const apt = db.appointments.find((a) => a.id === aptMatch[1]);
    if (!apt) throw new Error('Compromisso não encontrado.');
    if (apt.clientOutOfPlan) {
      throw new Error(
        'Cliente fora do Plano atualmente. Este atendimento permanece apenas para consulta histórica.',
      );
    }

    const isCustomApt = isCustomFreeAppointment(apt);

    if (current.role === 'employee') {
      if (!isCustomApt && !isAppointmentArrivalConfirmed(apt)) {
        throw new Error(
          'Confirme e assine a chegada no local (Funcionário e Cliente) antes de alterar este atendimento.',
        );
      }
      if (!isCustomApt && isInspectionAppointmentType(apt.type)) {
        throw new Error(
          'Agendamentos de vistoria não podem ser alterados pelo colaborador; apenas o Administrador pode modificar data, horário ou equipe.',
        );
      }
      if (typeof body?.notes === 'string') apt.notes = body.notes.trim();
      if (
        body?.status === 'Agendado' ||
        body?.status === 'Em Andamento' ||
        body?.status === 'Concluído'
      ) {
        apt.status = body.status as AppointmentStatus;
        if (apt.status === 'Concluído' && !apt.completedAt) {
          apt.completedAt = new Date().toISOString();
        }
        if (apt.serviceRequestId) {
          const linked = db.serviceRequests.find((r) => r.id === apt.serviceRequestId);
          if (linked && (apt.status === 'Em Andamento' || apt.status === 'Concluído')) {
            linked.status = apt.status;
            if (apt.status === 'Concluído' && !linked.completedAt) {
              linked.completedAt = apt.completedAt;
            }
          }
        }
      }
      syncUpcomingNotifications(db);
      saveDb(db);
      return apt;
    }

    // Para compromissos livres do Administrador, permite edição direta de data, hora, equipe, contato, local, categoria e status
    if (isCustomApt) {
      if (body?.clientId !== undefined) {
        const nextCid = typeof body.clientId === 'string' ? body.clientId.trim() : '';
        if (nextCid) {
          const nextClient = db.users.find((u) => u.id === nextCid && u.role === 'client');
          if (!nextClient) throw new Error('Cliente não encontrado.');
          apt.clientId = nextClient.id;
          apt.clientName = nextClient.name;
          apt.clientWhatsapp = nextClient.whatsapp;
        } else {
          apt.clientId = '';
          apt.clientName =
            typeof body?.clientName === 'string' && body.clientName.trim()
              ? body.clientName.trim()
              : 'Compromisso Livre (Admin)';
          apt.clientWhatsapp =
            typeof body?.clientWhatsapp === 'string' ? body.clientWhatsapp.trim() : '';
        }
      } else {
        if (!apt.clientId && typeof body?.clientName === 'string') {
          apt.clientName = body.clientName.trim() || 'Compromisso Livre (Admin)';
        }
        if (!apt.clientId && typeof body?.clientWhatsapp === 'string') {
          apt.clientWhatsapp = body.clientWhatsapp.trim();
        }
      }

      if (typeof body?.date === 'string' && body.date.trim()) apt.date = body.date.trim();
      if (typeof body?.time === 'string' && body.time.trim()) apt.time = body.time.trim();
      if (Array.isArray(body?.assignedEmployeeIds)) {
        const resolved = resolveAssignedEmployees(db, body.assignedEmployeeIds);
        apt.assignedEmployeeIds = resolved.ids;
        apt.assignedEmployeeNames = resolved.names;
        apt.assignedEmployeePhones = resolved.phones;
      }
      if (typeof body?.title === 'string' && body.title.trim()) apt.title = body.title.trim();
      if (body?.durationMinutes !== undefined && body?.durationMinutes !== '') {
        const parsedDur = Number(body.durationMinutes);
        if (!Number.isFinite(parsedDur) || parsedDur < 15 || parsedDur > 1440) {
          throw new Error('Informe uma duração válida entre 15 e 1440 minutos.');
        }
        apt.durationMinutes = Math.round(parsedDur);
      }
      if (typeof body?.address === 'string') apt.address = body.address.trim();
      if (typeof body?.protocol === 'string') apt.protocol = body.protocol.trim();
      if (typeof body?.type === 'string' && body.type.trim()) {
        apt.type = body.type.trim() as AppointmentType;
      }
      if (typeof body?.notes === 'string') apt.notes = body.notes.trim();
      if (
        body?.status === 'Agendado' ||
        body?.status === 'Em Andamento' ||
        body?.status === 'Concluído' ||
        body?.status === 'Cancelado'
      ) {
        apt.status = body.status as AppointmentStatus;
        if (apt.status === 'Concluído' && !apt.completedAt) {
          apt.completedAt = new Date().toISOString();
        }
        if (apt.status === 'Cancelado' && !apt.cancelledAt) {
          apt.cancelledAt = new Date().toISOString();
          apt.cancelledByRole = 'admin';
          apt.cancelledByName = current.name;
          apt.cancellationReason =
            typeof body?.cancellationReason === 'string' && body.cancellationReason.trim()
              ? body.cancellationReason.trim()
              : 'Compromisso cancelado pelo Administrador.';
        }
      }
      apt.isCustom = true;
      syncUpcomingNotifications(db);
      saveDb(db);
      return apt;
    }

    // Admin (atendimentos operacionais padrão): data, horário e funcionário(s) ficam fixos após agendar — só mudam via /alter-schedule com assinatura digital
    const isFixedLocked = apt.status !== 'Cancelado' && apt.status !== 'Concluído';
    if (
      (typeof body?.date === 'string' && body.date && body.date !== apt.date) ||
      (typeof body?.time === 'string' && body.time && body.time !== apt.time)
    ) {
      throw new Error(
        isFixedLocked
          ? 'Data e horário ficam fixos após agendar. Utilize o botão "Alterar" e assine digitalmente para alterar e enviar para assinatura do cliente.'
          : 'Agendamento concluído ou cancelado não pode ter data ou horário alterados.',
      );
    }

    if (Array.isArray(body?.assignedEmployeeIds)) {
      const resolvedAttempt = resolveAssignedEmployees(db, body.assignedEmployeeIds);
      const currIds = apt.assignedEmployeeIds ?? [];
      const sameTeam =
        resolvedAttempt.ids.length === currIds.length &&
        resolvedAttempt.ids.every((id, idx) => currIds[idx] === id);
      if (!sameTeam) {
        throw new Error(
          isFixedLocked
            ? 'Os funcionários designados ficam fixos após agendar. Utilize o botão "Alterar" e assine digitalmente para alterar e enviar para assinatura do cliente.'
            : 'Agendamento concluído ou cancelado não pode ter funcionários alterados.',
        );
      }
    }

    if (
      (isInspectionAppointmentType(apt.type) || Boolean(apt.inspectionId)) &&
      typeof body?.signatureEmployeeId === 'string' &&
      body.signatureEmployeeId !== (apt.signatureEmployeeId ?? '')
    ) {
      throw new Error(
        'Para trocar o funcionário responsável pela assinatura, utilize o botão "Alterar" com sua assinatura digital.',
      );
    }

    if (typeof body?.title === 'string' && body.title.trim()) apt.title = body.title.trim();
    if (body?.durationMinutes !== undefined && body?.durationMinutes !== '') {
      const parsedDur = Number(body.durationMinutes);
      if (!Number.isFinite(parsedDur) || parsedDur < 15 || parsedDur > 1440) {
        throw new Error('Informe uma duração válida entre 15 e 1440 minutos.');
      }
      apt.durationMinutes = Math.round(parsedDur);
    }
    if (typeof body?.address === 'string' && body.address.trim()) {
      apt.address = body.address.trim();
    }
    if (typeof body?.protocol === 'string') apt.protocol = body.protocol.trim();
    if (body?.type) {
      const nextType = body.type as AppointmentType;
      if (nextType === 'Vistoria Inicial' && apt.type !== 'Vistoria Inicial') {
        const initialBlock = getClientInitialInspectionBlock(
          apt.clientId,
          db.inspections,
          db.appointments,
        );
        if (initialBlock.blocked) {
          throw new Error(initialBlock.reason);
        }
      }
      apt.type = nextType;
    }

    if (typeof body?.notes === 'string') apt.notes = body.notes.trim();
    const prevAptStatus = apt.status;
    if (
      body?.status === 'Agendado' ||
      body?.status === 'Em Andamento' ||
      body?.status === 'Concluído' ||
      body?.status === 'Cancelado'
    ) {
      if (body.status === 'Cancelado' && prevAptStatus !== 'Cancelado') {
        throw new Error(
          'Para cancelar este agendamento, utilize o botão "Cancelar Atendimento" registrando o motivo e sua assinatura digital.',
        );
      }
      if (
        (isInspectionAppointmentType(apt.type) || Boolean(apt.inspectionId)) &&
        (body.status === 'Em Andamento' || body.status === 'Concluído') &&
        !(apt.arrivalEmployeeSignature && apt.arrivalClientSignature)
      ) {
        throw new Error(
          'Não é possível iniciar ou concluir esta vistoria antes de o funcionário confirmar a chegada no local e o cliente assinar confirmando que aceitou ele na casa.',
        );
      }
      if (apt.serviceRequestId) {
        const linked = db.serviceRequests.find((r) => r.id === apt.serviceRequestId);
        if (linked && (body.status === 'Em Andamento' || body.status === 'Concluído')) {
          linked.status = body.status;
          if (body.status === 'Concluído' && !linked.completedAt) {
            linked.completedAt = new Date().toISOString();
          }
        }
      }
      apt.status = body.status as AppointmentStatus;
      if (apt.status === 'Concluído' && !apt.completedAt) {
        apt.completedAt = new Date().toISOString();
      }
    }

    if (apt.serviceRequestId && apt.durationMinutes !== undefined) {
      const linkedReq = db.serviceRequests.find((r) => r.id === apt.serviceRequestId);
      if (linkedReq) {
        linkedReq.durationMinutes = apt.durationMinutes;
      }
    }

    syncUpcomingNotifications(db);
    saveDb(db);
    return apt;
  }

  if (aptMatch && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const idx = db.appointments.findIndex((a) => a.id === aptMatch[1]);
    if (idx === -1) throw new Error('Compromisso não encontrado.');
    const removed = db.appointments[idx];
    if (removed.serviceRequestId) {
      const linkedReq = db.serviceRequests.find((r) => r.id === removed.serviceRequestId);
      if (
        linkedReq &&
        (linkedReq.status === 'Agendado' || linkedReq.status === 'Em Andamento')
      ) {
        cancelScheduledServiceRequest(db, linkedReq, 'admin', {
          actorName: current.name,
        });
      }
    }
    db.appointments.splice(idx, 1);
    saveDb(db);
    return { ok: true };
  }

  // Qualquer usuário autenticado (Admin, Funcionário ou Cliente): Criar Agendamento Livre pessoal
  if (path === '/api/custom-appointments' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const date = typeof body?.date === 'string' ? body.date.trim() : '';
    const time = typeof body?.time === 'string' ? body.time.trim() : '';
    if (!title || !date || !time) {
      throw new Error('Informe título, data e horário do compromisso.');
    }

    const rawDuration = body?.durationMinutes;
    if (
      rawDuration !== undefined &&
      rawDuration !== '' &&
      (!Number.isFinite(Number(rawDuration)) ||
        Number(rawDuration) < 15 ||
        Number(rawDuration) > 1440)
    ) {
      throw new Error('Informe uma duração válida entre 15 e 1440 minutos.');
    }
    const durationMinutes =
      rawDuration !== undefined && rawDuration !== ''
        ? normalizeDurationMinutes(rawDuration, DEFAULT_SERVICE_DURATION_MINUTES)
        : DEFAULT_SERVICE_DURATION_MINUTES;

    const rawType = typeof body?.type === 'string' ? body.type.trim() : '';
    let type: AppointmentType = rawType || 'Compromisso Livre';
    if (current.role === 'employee') {
      const candidateType = rawType || 'Lembrete Pessoal';
      if (!isEmployeeCategoryAllowed(candidateType)) {
        throw new Error(
          'Colaboradores não podem agendar serviços, atendimentos ou vistorias — somente Lembrete Pessoal.',
        );
      }
      type = 'Lembrete Pessoal' as AppointmentType;
    } else if (current.role === 'client') {
      const candidateType = rawType || CLIENT_AGENDA_FUNCTION_OPTIONS[0].category;
      if (!isClientCategoryAllowed(candidateType)) {
        throw new Error(
          'Tipo de agendamento não permitido para o perfil de Cliente. Selecione uma das funções disponíveis para sua conta.',
        );
      }
      const matchedOpt = CLIENT_AGENDA_FUNCTION_OPTIONS.find(
        (opt) => opt.category.toLowerCase() === candidateType.toLowerCase(),
      );
      type = (matchedOpt?.category || CLIENT_AGENDA_FUNCTION_OPTIONS[0].category) as AppointmentType;
    }

    const address = typeof body?.address === 'string' ? body.address.trim() : '';
    const protocol =
      current.role === 'employee'
        ? ''
        : typeof body?.protocol === 'string'
          ? body.protocol.trim()
          : '';
    const notes = typeof body?.notes === 'string' ? body.notes.trim() : '';
    const defaultLabel =
      current.role === 'employee'
        ? `Lembrete Pessoal (${current.name})`
        : current.role === 'client'
          ? current.name
          : 'Compromisso Livre (Admin)';
    const customContactName =
      current.role !== 'employee' &&
      typeof body?.clientName === 'string' &&
      body.clientName.trim()
        ? body.clientName.trim()
        : defaultLabel;
    const customContactWhatsapp =
      current.role !== 'employee' && typeof body?.clientWhatsapp === 'string'
        ? body.clientWhatsapp.trim()
        : '';

    const initialStatus: AppointmentStatus =
      body?.status === 'Agendado' ||
      body?.status === 'Em Andamento' ||
      body?.status === 'Concluído'
        ? (body.status as AppointmentStatus)
        : 'Agendado';

    const appointment: Appointment = {
      id: randomId('apt'),
      clientId: '',
      clientName: customContactName,
      clientWhatsapp: customContactWhatsapp,
      address,
      protocol,
      type,
      isCustom: true,
      title,
      date,
      time,
      durationMinutes,
      status: initialStatus,
      completedAt: initialStatus === 'Concluído' ? new Date().toISOString() : undefined,
      notes,
      assignedEmployeeIds: current.role === 'employee' ? [current.id] : [],
      assignedEmployeeNames: current.role === 'employee' ? [current.name] : [],
      assignedEmployeePhones:
        current.role === 'employee' ? [current.whatsapp || ''] : [],
      createdByUserId: current.id,
      createdByRole: current.role,
      createdByName: current.name,
    };

    db.appointments.unshift(appointment);
    syncUpcomingNotifications(db);
    saveDb(db);
    return appointment;
  }

  // Editar Agendamento Livre próprio (Admin, Funcionário ou Cliente)
  const customAptMatch = path.match(/^\/api\/custom-appointments\/([^/]+)$/);
  if (customAptMatch && upperMethod === 'PUT') {
    const current = await getCurrentUserOrThrow(db);
    const apt = db.appointments.find((a) => a.id === customAptMatch[1]);
    if (!apt) throw new Error('Compromisso não encontrado.');
    if (!isCustomFreeAppointment(apt)) {
      throw new Error('Apenas agendamentos livres podem ser editados por esta rota.');
    }
    if (current.role !== 'admin' && apt.createdByUserId !== current.id) {
      throw new Error('Você só pode editar agendamentos livres criados por você.');
    }

    if (typeof body?.type === 'string' && body.type.trim()) {
      const nextType = body.type.trim();
      if (current.role === 'employee') {
        if (!isEmployeeCategoryAllowed(nextType)) {
          throw new Error(
            'Colaboradores não podem agendar serviços, atendimentos ou vistorias — somente Lembrete Pessoal.',
          );
        }
        apt.type = 'Lembrete Pessoal' as AppointmentType;
      } else if (current.role === 'client') {
        if (!isClientCategoryAllowed(nextType)) {
          throw new Error(
            'Tipo de agendamento não permitido para o perfil de Cliente.',
          );
        }
        const matched = CLIENT_AGENDA_FUNCTION_OPTIONS.find(
          (opt) => opt.category.toLowerCase() === nextType.toLowerCase(),
        );
        apt.type = (matched?.category || nextType) as AppointmentType;
      } else {
        apt.type = nextType as AppointmentType;
      }
    }
    if (typeof body?.title === 'string' && body.title.trim()) {
      apt.title = body.title.trim();
    }
    if (typeof body?.date === 'string' && body.date.trim()) {
      apt.date = body.date.trim();
    }
    if (typeof body?.time === 'string' && body.time.trim()) {
      apt.time = body.time.trim();
    }
    if (body?.durationMinutes !== undefined && body?.durationMinutes !== '') {
      const parsedDur = Number(body.durationMinutes);
      if (!Number.isFinite(parsedDur) || parsedDur < 15 || parsedDur > 1440) {
        throw new Error('Informe uma duração válida entre 15 e 1440 minutos.');
      }
      apt.durationMinutes = Math.round(parsedDur);
    }
    if (typeof body?.address === 'string') apt.address = body.address.trim();
    if (typeof body?.protocol === 'string') apt.protocol = body.protocol.trim();
    if (typeof body?.notes === 'string') apt.notes = body.notes.trim();
    if (!apt.clientId && typeof body?.clientName === 'string') {
      const fallbackName =
        apt.createdByRole === 'employee'
          ? `Compromisso Livre (${current.name})`
          : apt.createdByRole === 'client'
            ? `Compromisso Pessoal (${current.name})`
            : 'Compromisso Livre (Admin)';
      apt.clientName = body.clientName.trim() || fallbackName;
    }
    if (!apt.clientId && typeof body?.clientWhatsapp === 'string') {
      apt.clientWhatsapp = body.clientWhatsapp.trim();
    }
    if (
      body?.status === 'Agendado' ||
      body?.status === 'Em Andamento' ||
      body?.status === 'Concluído' ||
      body?.status === 'Cancelado'
    ) {
      apt.status = body.status as AppointmentStatus;
      if (apt.status === 'Concluído' && !apt.completedAt) {
        apt.completedAt = new Date().toISOString();
      }
      if (apt.status === 'Cancelado' && !apt.cancelledAt) {
        apt.cancelledAt = new Date().toISOString();
        apt.cancelledByRole = current.role;
        apt.cancelledByName = current.name;
        apt.cancellationReason =
          typeof body?.cancellationReason === 'string' && body.cancellationReason.trim()
            ? body.cancellationReason.trim()
            : `Compromisso cancelado por ${current.name}.`;
      }
    }

    apt.isCustom = true;
    syncUpcomingNotifications(db);
    saveDb(db);
    return apt;
  }

  // Excluir Agendamento Livre próprio (Admin, Funcionário ou Cliente)
  if (customAptMatch && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    const idx = db.appointments.findIndex((a) => a.id === customAptMatch[1]);
    if (idx === -1) throw new Error('Compromisso não encontrado.');
    const target = db.appointments[idx];
    if (!isCustomFreeAppointment(target)) {
      throw new Error('Apenas agendamentos livres podem ser excluídos por esta rota.');
    }
    if (current.role !== 'admin' && target.createdByUserId !== current.id) {
      throw new Error('Você só pode excluir agendamentos livres criados por você.');
    }
    db.appointments.splice(idx, 1);
    syncUpcomingNotifications(db);
    saveDb(db);
    return { ok: true };
  }

  // Registrar marcação/sincronização do agendamento no Google Agenda para o usuário atual
  const gcalSyncMatch = path.match(/^\/api\/appointments\/([^/]+)\/google-calendar-sync$/);
  if (gcalSyncMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    const apt = db.appointments.find((a) => a.id === gcalSyncMatch[1]);
    if (!apt) throw new Error('Compromisso não encontrado.');

    const canAccess =
      current.role === 'admin' ||
      apt.createdByUserId === current.id ||
      (current.role === 'client' && apt.clientId === current.id) ||
      (current.role === 'employee' &&
        (!apt.assignedEmployeeIds?.length || apt.assignedEmployeeIds.includes(current.id)));

    if (!canAccess) {
      throw new Error('Você não tem permissão para registrar sincronização neste compromisso.');
    }

    apt.googleCalendarSyncByUserId = {
      ...(apt.googleCalendarSyncByUserId ?? {}),
      [current.id]: {
        eventId:
          typeof body?.eventId === 'string' && body.eventId.trim()
            ? body.eventId.trim()
            : undefined,
        htmlLink:
          typeof body?.htmlLink === 'string' && body.htmlLink.trim()
            ? body.htmlLink.trim()
            : undefined,
        accountEmail:
          typeof body?.accountEmail === 'string' && body.accountEmail.trim()
            ? body.accountEmail.trim()
            : undefined,
        syncedAt: new Date().toISOString(),
      },
    };
    saveDb(db);
    return apt;
  }

  // Técnico: Etapa 1 — Cheguei no Local (foto ao vivo na hora + assinatura exclusiva do funcionário; 15 min antes até 15 min depois)
  const aptCheckinMatch = path.match(/^\/api\/appointments\/([^/]+)\/checkin$/);
  if (aptCheckinMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'employee') {
      throw new Error('Apenas o funcionário selecionado registra "Cheguei no Local".');
    }

    if (syncExpiredEmployeeArrivals(db)) {
      saveDb(db);
    }

    const apt = db.appointments.find((a) => a.id === aptCheckinMatch[1]);
    if (!apt) throw new Error('Compromisso não encontrado.');
    if (apt.clientOutOfPlan) {
      throw new Error(
        'Cliente fora do Plano atualmente. Este atendimento permanece apenas para consulta histórica.',
      );
    }
    if (apt.status !== 'Agendado') {
      throw new Error(
        apt.status === 'Cancelado'
          ? apt.cancellationReason ||
            'Este agendamento já foi cancelado e não permite registrar chegada.'
          : 'Apenas compromissos agendados permitem registrar "Cheguei no Local".',
      );
    }
    if (
      apt.assignedEmployeeIds &&
      apt.assignedEmployeeIds.length > 0 &&
      !apt.assignedEmployeeIds.includes(current.id)
    ) {
      throw new Error('Você não faz parte da equipe designada para este atendimento.');
    }

    const arrivalWindow = getEmployeeArrivalWindowInfo(apt.date, apt.time);
    if (arrivalWindow.phase === 'unknown') {
      throw new Error(
        'Este agendamento não possui data e horário válidos para registrar chegada.',
      );
    }
    if (arrivalWindow.phase === 'before_window') {
      throw new Error(
        `O registro de chegada só abre ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} minutos antes do horário agendado (às ${arrivalWindow.windowStartFormatted}, faltam ${arrivalWindow.minutesUntilOpen} min).`,
      );
    }
    if (arrivalWindow.phase === 'expired') {
      syncExpiredEmployeeArrivals(db);
      saveDb(db);
      throw new Error(
        `O prazo de chegada encerrou às ${arrivalWindow.windowEndFormatted} (${EMPLOYEE_ARRIVAL_AFTER_MINUTES} min após o horário). Este atendimento foi cancelado automaticamente.`,
      );
    }

    const checkinPhoto = parseCancellationPhoto(body?.photo);
    if (!checkinPhoto) {
      throw new Error(
        'Tire uma foto ao vivo pela câmera no local para comprovar que chegou ao imóvel.',
      );
    }
    const empSig = parseCancellationSignature(body?.employeeSignature, current.name);
    if (!empSig) {
      throw new Error(
        'Registre sua assinatura digital confirmando que chegou ao local.',
      );
    }

    const checkinAt = new Date().toISOString();
    apt.arrivalCheckinAt = checkinAt;
    apt.arrivalCheckinPhoto = checkinPhoto;
    apt.arrivalCheckinEmployeeSignature = empSig;

    if (apt.serviceRequestId) {
      const linkedReq = db.serviceRequests.find((r) => r.id === apt.serviceRequestId);
      if (linkedReq) {
        linkedReq.arrivalCheckinAt = checkinAt;
        linkedReq.arrivalCheckinPhoto = checkinPhoto;
        linkedReq.arrivalCheckinEmployeeSignature = empSig;
      }
    }
    const linkedInspCheckin = apt.inspectionId
      ? db.inspections.find((i) => i.id === apt.inspectionId)
      : db.inspections.find((i) => i.appointmentId === apt.id);
    if (linkedInspCheckin) {
      linkedInspCheckin.arrivedAt = linkedInspCheckin.arrivedAt || checkinAt;
    }

    addNotification(db, {
      userId: apt.clientId,
      title: 'Técnico Chegou no Local',
      message: `${current.name} registrou "Cheguei no Local" com foto e assinatura para "${apt.title}". Assim que recebê-lo, o técnico liberará a assinatura de "Fui Recebido no Local".`,
      level: 'info',
      relatedTab: 'agenda',
    });

    addNotification(db, {
      userId: 'admin',
      title: 'Cheguei no Local Registrado (Foto + Assinatura)',
      message: `${current.name} registrou "Cheguei no Local" (foto ao vivo + assinatura) no imóvel de ${apt.clientName} (${apt.title}).`,
      level: 'info',
      relatedTab: 'agenda',
    });

    saveDb(db);
    return { appointment: apt };
  }

  // Técnico: Etapa 2 — Fui Recebido no Local (só liberado após Cheguei no Local e na janela de 15 min antes até 15 min depois; exige assinatura do funcionário e depois do cliente)
  const aptStartMatch = path.match(/^\/api\/appointments\/([^/]+)\/start$/);
  if (aptStartMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'employee') {
      throw new Error(
        'Apenas o funcionário selecionado confirma "Fui Recebido no Local".',
      );
    }

    if (syncExpiredEmployeeArrivals(db)) {
      saveDb(db);
    }

    const apt = db.appointments.find((a) => a.id === aptStartMatch[1]);
    if (!apt) throw new Error('Compromisso não encontrado.');
    if (apt.clientOutOfPlan) {
      throw new Error(
        'Cliente fora do Plano atualmente. Este atendimento permanece apenas para consulta histórica.',
      );
    }
    if (apt.status !== 'Agendado') {
      throw new Error(
        apt.status === 'Cancelado'
          ? apt.cancellationReason ||
            'Este agendamento já foi cancelado e não permite confirmar recebimento.'
          : 'Apenas compromissos agendados permitem confirmar "Fui Recebido no Local".',
      );
    }
    if (
      apt.assignedEmployeeIds &&
      apt.assignedEmployeeIds.length > 0 &&
      !apt.assignedEmployeeIds.includes(current.id)
    ) {
      throw new Error('Você não faz parte da equipe designada para este atendimento.');
    }

    const linkedCheckReq = apt.serviceRequestId
      ? db.serviceRequests.find((r) => r.id === apt.serviceRequestId)
      : db.serviceRequests.find((r) => r.appointmentId === apt.id);
    const hasCheckin = Boolean(
      (apt.arrivalCheckinEmployeeSignature && apt.arrivalCheckinPhoto) ||
        (linkedCheckReq?.arrivalCheckinEmployeeSignature && linkedCheckReq?.arrivalCheckinPhoto),
    );
    if (!hasCheckin) {
      throw new Error(
        'Registre primeiro o botão "Cheguei no Local" (foto tirada na hora + assinatura do funcionário) para liberar "Fui Recebido no Local".',
      );
    }

    const arrivalWindow = getEmployeeArrivalWindowInfo(apt.date, apt.time);
    if (arrivalWindow.phase === 'unknown') {
      throw new Error(
        'Este agendamento não possui data e horário válidos para confirmar recebimento.',
      );
    }
    if (arrivalWindow.phase === 'before_window') {
      throw new Error(
        `A confirmação de recebimento só abre ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} minutos antes do horário agendado (às ${arrivalWindow.windowStartFormatted}, faltam ${arrivalWindow.minutesUntilOpen} min).`,
      );
    }
    if (arrivalWindow.phase === 'expired') {
      throw new Error(
        `O prazo de ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} min após o horário agendado encerrou às ${arrivalWindow.windowEndFormatted}. Se ninguém atendeu, utilize "Cancelar Atendimento (Porta Fechada)".`,
      );
    }

    const empSig = parseCancellationSignature(body?.employeeSignature, current.name);
    if (!empSig) {
      throw new Error(
        'Registre sua assinatura digital confirmando que foi recebido no local.',
      );
    }

    const reqAt = new Date().toISOString();
    apt.arrivalPending = true;
    apt.arrivalRequestedAt = reqAt;
    apt.arrivalEmployeeSignature = empSig;
    apt.arrivalClientSignature = null;
    apt.startedByEmployeeId = current.id;
    apt.startedByEmployeeName = current.name;

    if (apt.serviceRequestId) {
      const linkedReq = db.serviceRequests.find((r) => r.id === apt.serviceRequestId);
      if (linkedReq) {
        linkedReq.arrivalPending = true;
        linkedReq.arrivalRequestedAt = reqAt;
        linkedReq.arrivalEmployeeSignature = empSig;
        linkedReq.arrivalClientSignature = null;
        linkedReq.startedByEmployeeId = current.id;
        linkedReq.startedByEmployeeName = current.name;
      }
    }
    const linkedInspStart = apt.inspectionId
      ? db.inspections.find((i) => i.id === apt.inspectionId)
      : db.inspections.find((i) => i.appointmentId === apt.id);
    if (linkedInspStart) {
      linkedInspStart.arrivedAt = reqAt;
    }

    addNotification(db, {
      userId: apt.clientId,
      title: 'Técnico no Local — Assine o Recebimento',
      message: `${current.name} confirmou e assinou a chegada ao imóvel para "${apt.title}". Acesse Minha Agenda (ou Solicitações) e assine confirmando que recebeu o funcionário.`,
      level: 'warning',
      relatedTab: 'agenda',
    });

    addNotification(db, {
      userId: 'admin',
      title: 'Chegada Assinada pelo Técnico (Aguardando Cliente)',
      message: `${current.name} assinou a chegada no imóvel de ${apt.clientName} (${apt.title}). Aguardando assinatura do cliente.`,
      level: 'info',
      relatedTab: 'agenda',
    });

    saveDb(db);
    return { appointment: apt };
  }

  // Cliente: Assinar recebimento do técnico no local pela Agenda (transiciona Agendado -> Em Andamento; sem assinatura do Admin)
  const aptConfirmArrivalMatch = path.match(
    /^\/api\/appointments\/([^/]+)\/confirm-arrival$/,
  );
  if (aptConfirmArrivalMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    const apt = db.appointments.find((a) => a.id === aptConfirmArrivalMatch[1]);
    if (!apt) throw new Error('Compromisso não encontrado.');
    if (current.role !== 'client' || apt.clientId !== current.id) {
      throw new Error('Apenas o cliente titular assina o recebimento do funcionário no local.');
    }
    if (apt.status !== 'Agendado' || !apt.arrivalPending || !apt.arrivalEmployeeSignature) {
      throw new Error(
        'Aguarde o funcionário registrar e assinar a chegada no local primeiro.',
      );
    }

    const clientSig = parseCancellationSignature(body?.clientSignature, current.name);
    if (!clientSig) {
      throw new Error(
        'Registre sua assinatura digital confirmando que recebeu o funcionário no local.',
      );
    }

    const startedAt = new Date().toISOString();
    apt.arrivalClientSignature = clientSig;
    apt.arrivalPending = false;
    apt.status = 'Em Andamento';
    apt.startedAt = startedAt;

    if (apt.serviceRequestId) {
      const linkedReq = db.serviceRequests.find((r) => r.id === apt.serviceRequestId);
      if (linkedReq) {
        linkedReq.arrivalClientSignature = clientSig;
        linkedReq.arrivalPending = false;
        if (linkedReq.status === 'Agendado') {
          linkedReq.status = 'Em Andamento';
        }
        linkedReq.startedAt = startedAt;
      }
    }
    const linkedInspEnter = apt.inspectionId
      ? db.inspections.find((i) => i.id === apt.inspectionId)
      : db.inspections.find((i) => i.appointmentId === apt.id);
    if (linkedInspEnter) {
      linkedInspEnter.arrivedAt = linkedInspEnter.arrivedAt || apt.arrivalRequestedAt;
      linkedInspEnter.enteredAt = startedAt;
    }

    const notifyEmpIds =
      apt.assignedEmployeeIds && apt.assignedEmployeeIds.length > 0
        ? apt.assignedEmployeeIds
        : apt.startedByEmployeeId
          ? [apt.startedByEmployeeId]
          : [];
    for (const empId of notifyEmpIds) {
      addNotification(db, {
        userId: empId,
        title: 'Recebimento Assinado pelo Cliente — Atendimento Liberado',
        message: `${current.name} assinou que recebeu você no imóvel para "${apt.title}". Atendimento Em Andamento e funções liberadas!`,
        level: 'info',
        relatedTab: 'agenda',
      });
    }

    addNotification(db, {
      userId: 'admin',
      title: 'Chegada Assinada por Técnico e Cliente',
      message: `${apt.startedByEmployeeName || 'Técnico'} e ${current.name} assinaram a chegada no local para "${apt.title}".`,
      level: 'info',
      relatedTab: 'agenda',
    });

    saveDb(db);
    return { appointment: apt };
  }

  // Cliente: Cancelar agendamento sem perder crédito após 20 minutos se o funcionário não assinou chegada
  const aptNoShowMatch = path.match(/^\/api\/appointments\/([^/]+)\/cancel-employee-noshow$/);
  if (aptNoShowMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') {
      throw new Error('Apenas o cliente titular pode assinar o cancelamento por ausência do funcionário.');
    }

    const apt = db.appointments.find((a) => a.id === aptNoShowMatch[1]);
    if (!apt) throw new Error('Compromisso não encontrado.');
    if (apt.clientId !== current.id) {
      throw new Error('Você não tem permissão para cancelar este agendamento.');
    }

    const clientSig = parseCancellationSignature(body?.clientSignature, current.name);
    if (!clientSig) {
      throw new Error(
        'Desenhe ou digite sua assinatura confirmando que o funcionário não compareceu após 20 minutos do horário combinado.',
      );
    }

    const linkedReq = apt.serviceRequestId
      ? db.serviceRequests.find((r) => r.id === apt.serviceRequestId)
      : db.serviceRequests.find((r) => r.appointmentId === apt.id);

    const res = cancelBookingByClientEmployeeNoShow(db, current, {
      sReq: linkedReq,
      apt,
      clientSignature: clientSig,
      clientNote: typeof body?.notes === 'string' ? body.notes : undefined,
    });

    saveDb(db);
    return { appointment: res.apt, request: res.sReq };
  }

  // Cliente: Renovar Agendamento quando um compromisso foi cancelado
  const aptRenewMatch = path.match(/^\/api\/appointments\/([^/]+)\/renew$/);
  if (aptRenewMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') {
      throw new Error('Apenas o cliente titular pode renovar o agendamento.');
    }

    const apt = db.appointments.find((a) => a.id === aptRenewMatch[1]);
    if (!apt) throw new Error('Compromisso não encontrado.');
    if (apt.clientId !== current.id) {
      throw new Error('Você não tem permissão para renovar este agendamento.');
    }

    const linkedReq = apt.serviceRequestId
      ? db.serviceRequests.find((r) => r.id === apt.serviceRequestId)
      : db.serviceRequests.find((r) => r.appointmentId === apt.id);

    const res = renewCancelledBooking(db, current, {
      sReq: linkedReq,
      apt,
      notes: typeof body?.notes === 'string' ? body.notes : undefined,
    });

    saveDb(db);
    return { request: res.request, appointment: res.sourceAppointment };
  }

  // Cliente: Adiar agendamento (sem perda de crédito em nenhuma situação)
  const aptPostponeMatch = path.match(/^\/api\/appointments\/([^/]+)\/postpone$/);
  if (aptPostponeMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') {
      throw new Error('Apenas o cliente titular pode adiar o agendamento.');
    }

    const apt = db.appointments.find((a) => a.id === aptPostponeMatch[1]);
    if (!apt) throw new Error('Compromisso não encontrado.');
    if (apt.clientId !== current.id) {
      throw new Error('Você não tem permissão para adiar este agendamento.');
    }

    const linkedReq = apt.serviceRequestId
      ? db.serviceRequests.find((r) => r.id === apt.serviceRequestId)
      : db.serviceRequests.find((r) => r.appointmentId === apt.id);

    const res = postponeScheduledBooking(db, current, {
      sReq: linkedReq,
      apt,
      notes: typeof body?.notes === 'string' ? body.notes : undefined,
    });

    saveDb(db);
    return res;
  }

  // Funcionário / Admin: Cancelar atendimento diretamente pela Agenda de Campo (Funcionário só após +15 min, com foto da porta fechada e assinatura)
  const aptCancelMatch = path.match(/^\/api\/appointments\/([^/]+)\/cancel$/);
  if (aptCancelMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'employee' && current.role !== 'admin') {
      throw new Error('Acesso restrito à equipe Fabik Premium.');
    }

    if (syncExpiredEmployeeArrivals(db)) {
      saveDb(db);
    }

    const apt = db.appointments.find((a) => a.id === aptCancelMatch[1]);
    if (!apt) throw new Error('Compromisso não encontrado.');
    if (apt.clientOutOfPlan) {
      throw new Error(
        'Cliente fora do Plano atualmente. Este atendimento permanece apenas para consulta histórica.',
      );
    }
    if (apt.status === 'Cancelado') {
      throw new Error('Este agendamento já foi cancelado.');
    }
    if (apt.status === 'Concluído') {
      throw new Error('Atendimento já concluído não pode ser cancelado.');
    }
    if (
      current.role === 'employee' &&
      apt.assignedEmployeeIds &&
      apt.assignedEmployeeIds.length > 0 &&
      !apt.assignedEmployeeIds.includes(current.id)
    ) {
      throw new Error('Você não faz parte da equipe designada para este atendimento.');
    }

    const empReasonMode =
      body?.reasonType === 'client_declined' ? 'client_declined' : 'client_absent';
    const isClientAbsent =
      current.role === 'employee'
        ? empReasonMode === 'client_absent'
        : body?.reasonType === 'client_absent';
    const isEmployeeFieldCancel = current.role === 'employee';
    const reasonText =
      typeof body?.reason === 'string' && body.reason.trim()
        ? body.reason.trim()
        : typeof body?.notes === 'string'
          ? body.notes.trim()
          : '';

    if (current.role === 'employee') {
      if (empReasonMode === 'client_absent') {
        if (apt.status === 'Agendado' && !apt.arrivalClientSignature) {
          const clientNoShowInfo = getClientNoShowWindowInfo(apt.date, apt.time);
          if (!clientNoShowInfo.available) {
            throw new Error(
              `O cancelamento por falta de presença do cliente só libera ${EMPLOYEE_CLIENT_NOSHOW_MINUTES} minutos após o horário agendado${clientNoShowInfo.unlockTimeFormatted ? ` (às ${clientNoShowInfo.unlockTimeFormatted})` : ''}. Se o cliente recusou presencialmente, selecione "Cliente não quis".`,
            );
          }
        }
      } else {
        const arrWin = getEmployeeArrivalWindowInfo(apt.date, apt.time);
        const alreadyStarted =
          apt.status === 'Em Andamento' ||
          Boolean(apt.arrivalCheckinEmployeeSignature) ||
          Boolean(apt.arrivalEmployeeSignature) ||
          Boolean(apt.arrivalClientSignature);
        if (!alreadyStarted && arrWin.phase === 'before_window') {
          throw new Error(
            `O cancelamento presencial por recusa do cliente só libera a partir da janela de chegada (${arrWin.windowStartFormatted}, ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} min antes do horário).`,
          );
        }
      }
      if (reasonText.length < 5) {
        throw new Error(
          'Justifique o motivo do cancelamento antes de assinar (mínimo de 5 caracteres).',
        );
      }
      const doorPhoto = parseCancellationPhoto(body?.photo);
      if (!doorPhoto) {
        throw new Error(
          'Tire uma foto ao vivo pela câmera no local (sem álbum/galeria) antes de assinar o cancelamento.',
        );
      }
    } else if (body?.adminReasonOnly === true) {
      if (reasonText.length < 5) {
        throw new Error('Informe o motivo do cancelamento da vistoria (mínimo de 5 caracteres).');
      }
    } else if (!reasonText && !isClientAbsent) {
      throw new Error('Informe o motivo do cancelamento.');
    }

    const sig = parseCancellationSignature(body?.signature, current.name);
    if (!sig && !(current.role === 'admin' && body?.adminReasonOnly === true)) {
      throw new Error('Assinatura digital obrigatória para confirmar o cancelamento.');
    }

    const doorPhoto = parseCancellationPhoto(body?.photo);
    const empCategoryLabel =
      empReasonMode === 'client_declined'
        ? 'Cliente não quis / desistiu do atendimento'
        : 'Falta de presença do cliente / porta fechada';
    const finalReason =
      current.role === 'employee'
        ? `${empCategoryLabel} — Justificativa: ${reasonText}`
        : isClientAbsent
          ? reasonText || 'Cliente ausente / sem responsável no imóvel para receber a equipe.'
          : reasonText;

    const linkedReq = apt.serviceRequestId
      ? db.serviceRequests.find((r) => r.id === apt.serviceRequestId)
      : db.serviceRequests.find((r) => r.appointmentId === apt.id);
    const linkedInsp = apt.inspectionId
      ? db.inspections.find((i) => i.id === apt.inspectionId)
      : db.inspections.find((i) => i.appointmentId === apt.id);

    if (current.role === 'admin') {
      if (apt.cancellationPending) {
        throw new Error(
          'O cancelamento deste agendamento já foi assinado pelo Administrador e aguarda assinatura de confirmação.',
        );
      }
      const adminSig = parseCancellationSignature(
        body?.adminSignature || body?.signature,
        current.name,
      );
      if (!adminSig) {
        throw new Error('Assinatura digital do Administrador obrigatória para iniciar o cancelamento.');
      }

      if (isCustomFreeAppointment(apt) && !apt.clientId) {
        const nowIso = new Date().toISOString();
        apt.status = 'Cancelado';
        apt.arrivalPending = false;
        apt.cancellationPending = false;
        apt.cancelledAt = nowIso;
        apt.cancelledByRole = 'admin';
        apt.cancelledByName = current.name;
        apt.cancellationAdminSignature = adminSig;
        apt.cancellationReason =
          finalReason || 'Compromisso livre cancelado pelo Administrador.';
        syncUpcomingNotifications(db);
        saveDb(db);
        return {
          pending: false,
          requiresEmployeeSignature: false,
          appointment: apt,
          request: null,
        };
      }

      const requiresEmployeeSig = isBookingOnSiteOrReceived({
        inspection: linkedInsp,
        apt,
        sReq: linkedReq,
      });
      const nowIso = new Date().toISOString();
      const pendingReason =
        finalReason ||
        'Cancelamento iniciado e assinado pelo Administrador — aguardando assinatura de confirmação.';

      syncPendingCancellationFields({
        inspection: linkedInsp,
        apt,
        sReq: linkedReq,
        pending: true,
        requestedAt: nowIso,
        reason: pendingReason,
        adminSignature: adminSig,
        clientSignature: null,
        employeeSignature: null,
        requiresEmployeeSignature: requiresEmployeeSig,
        clientNotSignedEvidence: false,
      });

      const schedText = `${apt.date.split('-').reverse().join('/')} às ${apt.time}`;
      if (apt.clientId) {
        addNotification(db, {
          userId: apt.clientId,
          title: `Assinar Cancelamento (${apt.title})`,
          message: `O Administrador assinou o cancelamento de "${apt.title}" (${schedText}). Acesse sua Agenda para assinar e confirmar.${requiresEmployeeSig ? ' O funcionário também assinará confirmando no local.' : ''}`,
          level: 'urgent',
          relatedTab: 'agenda',
        });
      }

      if (requiresEmployeeSig) {
        for (const empId of getBookingEmployeeIds({
          inspection: linkedInsp,
          apt,
          sReq: linkedReq,
        })) {
          addNotification(db, {
            userId: empId,
            title: `Assinar Cancelamento do Atendimento (${apt.clientName})`,
            message: `O Administrador assinou o cancelamento de "${apt.title}" (${schedText}). Como o recebimento no local já foi registrado, assine confirmando o cancelamento na Agenda ou em Vistorias.`,
            level: 'urgent',
            relatedTab: 'agenda',
          });
        }
      }

      syncUpcomingNotifications(db);
      saveDb(db);
      return {
        pending: true,
        requiresEmployeeSignature: requiresEmployeeSig,
        appointment: apt,
        request: linkedReq ?? null,
      };
    }

    if (linkedReq && linkedReq.status !== 'Cancelado') {
      cancelScheduledServiceRequest(db, linkedReq, current.role, {
        reason: finalReason,
        overrideWithinFreeWindow: true,
        actorName: current.name,
        cancellationPhoto: doorPhoto ?? undefined,
        cancellationClientAbsent: isClientAbsent,
      });
      if (sig) {
        linkedReq.cancellationEmployeeSignature = sig;
        apt.cancellationEmployeeSignature = sig;
      }
    } else {
      const nowIso = new Date().toISOString();
      const targetClient = db.users.find((u) => u.id === apt.clientId);
      let refundedStandalone = false;
      if (targetClient && apt.creditDeducted) {
        if (apt.type === 'Chamado de Emergência') {
          targetClient.emergenciesUsedMonth = Math.max(
            0,
            targetClient.emergenciesUsedMonth - 1,
          );
        } else {
          targetClient.servicesUsedMonth = Math.max(0, targetClient.servicesUsedMonth - 1);
        }
        apt.creditDeducted = false;
        refundedStandalone = true;
      }
      apt.status = 'Cancelado';
      apt.arrivalPending = false;
      apt.cancellationPending = false;
      apt.cancelledAt = nowIso;
      apt.cancelledByRole = current.role;
      apt.cancelledByName = current.name;
      apt.cancellationReason = finalReason;
      apt.cancellationClientAbsent = isClientAbsent;
      apt.creditForfeited = false;
      apt.creditRefunded = refundedStandalone;
      if (doorPhoto) {
        apt.cancellationPhoto = doorPhoto;
      }
      if (sig) {
        apt.cancellationEmployeeSignature = sig;
      }

      const inspIdx = db.inspections.findIndex(
        (i) =>
          (apt.inspectionId ? i.id === apt.inspectionId : i.appointmentId === apt.id) &&
          !isInspectionConcluded(i) &&
          i.status !== 'Assinada' &&
          !i.signature,
      );
      if (inspIdx !== -1) {
        apt.protocol = apt.protocol || db.inspections[inspIdx].protocol;
        db.inspections.splice(inspIdx, 1);
        apt.inspectionId = undefined;
      }

      if (apt.type === 'Vistoria Inicial') {
        const targetClientReset = db.users.find((u) => u.id === apt.clientId);
        if (
          targetClientReset &&
          targetClientReset.status === 'Em Vistoria' &&
          !db.inspections.some(
            (i) => i.clientId === targetClientReset.id && i.category === 'Vistoria Inicial',
          ) &&
          !db.appointments.some(
            (a) =>
              a.clientId === targetClientReset.id &&
              a.type === 'Vistoria Inicial' &&
              (a.status === 'Agendado' || a.status === 'Em Andamento'),
          )
        ) {
          targetClientReset.status = 'Interessado';
        }
      }

      addNotification(db, {
        userId: apt.clientId,
        title:
          empReasonMode === 'client_declined'
            ? 'Atendimento Cancelado · Cliente Não Quis'
            : `Atendimento Cancelado · Falta de Presença (+${EMPLOYEE_CLIENT_NOSHOW_MINUTES} min)`,
        message: `${current.name} registrou cancelamento de "${apt.title}" (${apt.date.split('-').reverse().join('/')} às ${apt.time}) com foto ao vivo pela câmera e assinatura digital. ${finalReason}`,
        level: 'warning',
        relatedTab: 'agenda',
      });

      addNotification(db, {
        userId: 'admin',
        title: `Atendimento Cancelado em Campo (${apt.clientName})`,
        message: `${current.name} cancelou "${apt.title}" (${apt.date.split('-').reverse().join('/')} às ${apt.time}) com foto ao vivo e assinatura. ${finalReason}`,
        level: 'warning',
        relatedTab: 'agenda',
      });
    }

    syncUpcomingNotifications(db);
    saveDb(db);
    return { appointment: apt, request: linkedReq ?? null };
  }

  // Cliente ou Funcionário: Assinar e Confirmar Cancelamento pendente de Agendamento
  const aptConfirmCancelMatch = path.match(
    /^\/api\/appointments\/([^/]+)\/confirm-cancellation$/,
  );
  if (aptConfirmCancelMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    const apt = db.appointments.find((a) => a.id === aptConfirmCancelMatch[1]);
    if (!apt) throw new Error('Compromisso não encontrado.');
    if (!apt.cancellationPending || !apt.cancellationAdminSignature) {
      throw new Error('Não há cancelamento pendente de assinatura neste agendamento.');
    }

    const linkedReq = apt.serviceRequestId
      ? db.serviceRequests.find((r) => r.id === apt.serviceRequestId)
      : db.serviceRequests.find((r) => r.appointmentId === apt.id);
    const linkedInsp = apt.inspectionId
      ? db.inspections.find((i) => i.id === apt.inspectionId)
      : db.inspections.find((i) => i.appointmentId === apt.id);

    if (current.role === 'client') {
      if (apt.clientId !== current.id) {
        throw new Error('Apenas o cliente titular pode assinar este cancelamento.');
      }
      if (apt.cancellationClientSignature) {
        throw new Error('Você já assinou a confirmação deste cancelamento.');
      }
      const clientSig = parseCancellationSignature(
        body?.clientSignature || body?.signature,
        current.name,
      );
      if (!clientSig) {
        throw new Error('Desenhe ou digite sua assinatura para confirmar o cancelamento.');
      }
      syncPendingCancellationFields({
        inspection: linkedInsp,
        apt,
        sReq: linkedReq,
        pending: true,
        clientSignature: clientSig,
        clientNotSignedEvidence: false,
      });
    } else if (current.role === 'employee') {
      if (!apt.cancellationRequiresEmployeeSignature) {
        throw new Error('Este cancelamento não exige assinatura do funcionário.');
      }
      const allowedEmpIds = getBookingEmployeeIds({
        inspection: linkedInsp,
        apt,
        sReq: linkedReq,
      });
      if (allowedEmpIds.length > 0 && !allowedEmpIds.includes(current.id)) {
        throw new Error('Você não faz parte da equipe designada para este atendimento.');
      }
      if (apt.cancellationEmployeeSignature) {
        throw new Error('Você já assinou a confirmação deste cancelamento.');
      }
      const empSig = parseCancellationSignature(
        body?.employeeSignature || body?.signature,
        current.name,
      );
      if (!empSig) {
        throw new Error('Desenhe ou digite sua assinatura de funcionário para confirmar.');
      }
      syncPendingCancellationFields({
        inspection: linkedInsp,
        apt,
        sReq: linkedReq,
        pending: true,
        employeeSignature: empSig,
      });
    } else {
      throw new Error('Apenas cliente ou funcionário podem confirmar esta assinatura.');
    }

    const requiresEmp = Boolean(apt.cancellationRequiresEmployeeSignature);
    const allSigned =
      Boolean(apt.cancellationClientSignature) &&
      (!requiresEmp || Boolean(apt.cancellationEmployeeSignature));

    if (allSigned) {
      const finalReason =
        apt.cancellationReason?.trim() ||
        'Cancelamento confirmado pelas assinaturas necessárias.';
      finalizeAdminPendingCancellation(db, {
        inspection: linkedInsp,
        apt,
        sReq: linkedReq,
        actorName: apt.cancellationAdminSignature.signerName || 'Administrador',
        finalReason,
      });
      addNotification(db, {
        userId: 'admin',
        title: `Cancelamento Confirmado (${apt.title})`,
        message: `${current.name} registrou a assinatura final e o cancelamento de "${apt.title}" foi concluído.`,
        level: 'info',
        relatedTab: 'agenda',
      });
      saveDb(db);
      return { finalized: true, appointment: apt, request: linkedReq ?? null };
    }

    addNotification(db, {
      userId: 'admin',
      title: `Assinatura de Cancelamento Registrada (${apt.title})`,
      message: `${current.name} (${current.role === 'employee' ? 'Funcionário' : 'Cliente'}) assinou o cancelamento de "${apt.title}". Aguardando assinatura restante.`,
      level: 'info',
      relatedTab: 'agenda',
    });

    saveDb(db);
    return { finalized: false, appointment: apt, request: linkedReq ?? null };
  }

  // Admin: Concluir cancelamento pendente na Agenda com provas do WhatsApp Business
  const aptFinalizeNoSignMatch = path.match(
    /^\/api\/appointments\/([^/]+)\/finalize-cancellation-without-client$/,
  );
  if (aptFinalizeNoSignMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    const apt = db.appointments.find((a) => a.id === aptFinalizeNoSignMatch[1]);
    if (!apt) throw new Error('Compromisso não encontrado.');
    if (!apt.cancellationPending || !apt.cancellationAdminSignature) {
      throw new Error('Assine e envie o cancelamento antes de concluir com provas do WhatsApp.');
    }

    const linkedReq = apt.serviceRequestId
      ? db.serviceRequests.find((r) => r.id === apt.serviceRequestId)
      : db.serviceRequests.find((r) => r.appointmentId === apt.id);
    const linkedInsp = apt.inspectionId
      ? db.inspections.find((i) => i.id === apt.inspectionId)
      : db.inspections.find((i) => i.appointmentId === apt.id);

    const customReason =
      typeof body?.reason === 'string' && body.reason.trim()
        ? body.reason.trim()
        : apt.cancellationReason ||
          'Cancelamento concluído pelo Administrador com comprovação via WhatsApp Business.';

    finalizeAdminPendingCancellation(db, {
      inspection: linkedInsp,
      apt,
      sReq: linkedReq,
      actorName: current.name,
      finalReason: customReason,
      clientNotSignedEvidence: true,
    });
    saveDb(db);
    return { finalized: true, appointment: apt, request: linkedReq ?? null };
  }

  // Admin: Alterar Data, Horário e Funcionário(s) na Agenda com Assinatura Digital + Envio para Assinatura do Cliente
  const aptAlterScheduleMatch = path.match(/^\/api\/admin\/appointments\/([^/]+)\/alter-schedule$/);
  if (aptAlterScheduleMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') {
      throw new Error('Apenas o Administrador pode alterar data, horário e equipe do agendamento.');
    }

    const apt = db.appointments.find((a) => a.id === aptAlterScheduleMatch[1]);
    if (!apt) throw new Error('Compromisso não encontrado.');
    if (apt.clientOutOfPlan) {
      throw new Error(
        'Cliente fora do Plano atualmente. Este atendimento permanece apenas para consulta histórica.',
      );
    }
    if (apt.status === 'Concluído' || apt.status === 'Cancelado') {
      throw new Error('Agendamento concluído ou cancelado não pode ter o agendamento alterado.');
    }

    const linkedInsp = apt.inspectionId
      ? db.inspections.find((i) => i.id === apt.inspectionId)
      : db.inspections.find((i) => i.appointmentId === apt.id);
    if (
      linkedInsp &&
      (isInspectionConcluded(linkedInsp) ||
        linkedInsp.status === 'Assinada' ||
        Boolean(linkedInsp.signature))
    ) {
      throw new Error('Vistoria vinculada já assinada ou concluída não pode ter o agendamento alterado.');
    }

    const newDate = typeof body?.date === 'string' ? body.date.trim() : '';
    const newTime = typeof body?.time === 'string' ? body.time.trim() : '';
    if (!newDate) throw new Error('Informe a nova data do agendamento.');
    if (!newTime) throw new Error('Informe o novo horário do agendamento.');

    const incomingEmployeeIds = Array.isArray(body?.assignedEmployeeIds)
      ? body.assignedEmployeeIds
      : apt.assignedEmployeeIds ?? [];
    const resolved = resolveAssignedEmployees(db, incomingEmployeeIds);

    if (
      apt.type === 'Vistoria de Serviço' &&
      db.users.some((u) => u.role === 'employee') &&
      resolved.ids.length === 0
    ) {
      throw new Error('Selecione pelo menos 1 funcionário para realizar a Vistoria de Serviço.');
    }

    const isInspApt = isInspectionAppointmentType(apt.type) || Boolean(apt.inspectionId);
    const resolvedSigEmp = isInspApt
      ? resolveSignatureEmployee(
          db,
          resolved.ids,
          body?.signatureEmployeeId !== undefined
            ? body.signatureEmployeeId
            : apt.signatureEmployeeId,
        )
      : { id: undefined, name: undefined };

    const rawAdminSig = body?.adminSignature as Partial<InspectionSignature> | undefined;
    const sigMode = rawAdminSig?.mode === 'draw' ? 'draw' : 'type';
    const sigData = typeof rawAdminSig?.data === 'string' ? rawAdminSig.data.trim() : '';
    const sigName =
      typeof rawAdminSig?.signerName === 'string' && rawAdminSig.signerName.trim()
        ? rawAdminSig.signerName.trim()
        : current.name;

    if (!sigData) {
      throw new Error('Registre sua assinatura digital de Administrador para confirmar a alteração.');
    }

    const nowIso = new Date().toISOString();
    const previousDate = apt.date;
    const previousTime = apt.time;
    const previousEmployeeIds = [...(apt.assignedEmployeeIds ?? [])];
    const previousEmployeeNames = [...(apt.assignedEmployeeNames ?? [])];
    const previousSignatureEmployeeName = apt.signatureEmployeeName;
    const linkedReq = apt.serviceRequestId
      ? db.serviceRequests.find((r) => r.id === apt.serviceRequestId)
      : db.serviceRequests.find((r) => r.appointmentId === apt.id);

    const wasEmployeeOnSiteOrReceived = isBookingOnSiteOrReceived({
      inspection: linkedInsp,
      apt,
      sReq: linkedReq,
    });

    apt.date = newDate;
    apt.time = newTime;
    if (body?.durationMinutes !== undefined && body?.durationMinutes !== '') {
      const parsedDur = Number(body.durationMinutes);
      if (Number.isFinite(parsedDur) && parsedDur >= 15 && parsedDur <= 1440) {
        apt.durationMinutes = Math.round(parsedDur);
      }
    }
    apt.assignedEmployeeIds = resolved.ids;
    apt.assignedEmployeeNames = resolved.names;
    apt.assignedEmployeePhones = resolved.phones;
    apt.signatureEmployeeId = resolvedSigEmp.id;
    apt.signatureEmployeeName = resolvedSigEmp.name;

    if (linkedInsp) {
      linkedInsp.date = newDate;
      linkedInsp.scheduledTime = newTime;
      linkedInsp.assignedEmployeeIds = resolved.ids;
      linkedInsp.assignedEmployeeNames = resolved.names;
      linkedInsp.assignedEmployeePhones = resolved.phones;
      linkedInsp.signatureEmployeeId = resolvedSigEmp.id;
      linkedInsp.signatureEmployeeName = resolvedSigEmp.name;
    }

    if (linkedReq) {
      linkedReq.scheduledDate = newDate;
      linkedReq.scheduledTime = newTime;
      if (apt.durationMinutes !== undefined) {
        linkedReq.durationMinutes = apt.durationMinutes;
      }
      linkedReq.assignedEmployeeIds = resolved.ids;
      linkedReq.assignedEmployeeNames = resolved.names;
      linkedReq.signatureEmployeeId = resolvedSigEmp.id;
      linkedReq.signatureEmployeeName = resolvedSigEmp.name;
    }

    applyResetArrivalForReschedule({
      inspection: linkedInsp,
      apt,
      sReq: linkedReq,
    });

    const reasonText =
      typeof body?.reason === 'string' && body.reason.trim() ? body.reason.trim() : undefined;

    const alteration: InspectionScheduleAlteration = {
      id: randomId('alt'),
      previousDate,
      previousTime,
      previousEmployeeIds,
      previousEmployeeNames,
      previousSignatureEmployeeName,
      newDate,
      newTime,
      newEmployeeIds: resolved.ids,
      newEmployeeNames: resolved.names,
      newEmployeePhones: resolved.phones,
      newSignatureEmployeeName: resolvedSigEmp.name,
      reason: reasonText,
      adminSignature: {
        mode: sigMode,
        data: sigData,
        signerName: sigName,
        signedAt: nowIso,
      },
      clientSignature: null,
      requiresEmployeeSignature: wasEmployeeOnSiteOrReceived,
      employeeSignature: wasEmployeeOnSiteOrReceived ? null : undefined,
      requestedAt: nowIso,
    };

    apt.scheduleAlterations = [...(apt.scheduleAlterations ?? []), alteration];
    if (linkedInsp) {
      linkedInsp.scheduleAlterations = [...(linkedInsp.scheduleAlterations ?? []), alteration];
    }

    const newDateBR = newDate.split('-').reverse().join('/');
    if (apt.clientId) {
      addNotification(db, {
        userId: apt.clientId,
        title: `Alteração no Agendamento (${apt.type}) — Assine para Confirmar`,
        message: `O Administrador alterou "${apt.title}" para ${newDateBR} às ${newTime}${resolved.names.length > 0 ? ` com ${resolved.names.join(', ')}` : ''} e já assinou. Acesse sua Agenda para assinar confirmando.`,
        level: 'warning',
        relatedTab: 'agenda',
      });
    }

    const empNotifyIds = Array.from(new Set([...previousEmployeeIds, ...resolved.ids]));
    for (const empId of empNotifyIds) {
      addNotification(db, {
        userId: empId,
        title: wasEmployeeOnSiteOrReceived
          ? `Agendamento Alterado (${apt.type}) — Assine Confirmando`
          : `Agendamento Alterado (${apt.type})`,
        message: wasEmployeeOnSiteOrReceived
          ? `${apt.title} — ${apt.clientName} alterado para ${newDateBR} às ${newTime}. Como o recebimento no local já havia sido registrado, assine confirmando a alteração na Agenda.`
          : `${apt.title} — ${apt.clientName} alterado para ${newDateBR} às ${newTime} (${apt.address}).`,
        level: 'warning',
        relatedTab: 'agenda',
      });
    }

    syncUpcomingNotifications(db);
    saveDb(db);
    return { appointment: apt, inspection: linkedInsp ?? null };
  }

  // Client ou Employee (quando já chegou/foi recebido no local): Assinar e Confirmar Alteração de Agendamento na Agenda
  const aptClientAlterSignMatch = path.match(
    /^\/api\/appointments\/([^/]+)\/sign-schedule-alteration$/,
  );
  if (aptClientAlterSignMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    const apt = db.appointments.find((a) => a.id === aptClientAlterSignMatch[1]);
    if (!apt) throw new Error('Compromisso não encontrado.');
    if (current.role !== 'client' && current.role !== 'employee') {
      throw new Error('Apenas o cliente ou funcionário designado pode assinar esta alteração.');
    }

    const linkedInsp = apt.inspectionId
      ? db.inspections.find((i) => i.id === apt.inspectionId)
      : db.inspections.find((i) => i.appointmentId === apt.id);

    const aptAlts = apt.scheduleAlterations ?? [];
    const inspAlts = linkedInsp?.scheduleAlterations ?? [];
    const requestedId =
      typeof body?.alterationId === 'string' && body.alterationId ? body.alterationId : null;

    if (current.role === 'client') {
      if (apt.clientId !== current.id) {
        throw new Error('Apenas o cliente titular deste agendamento pode assinar esta alteração.');
      }
      let targetAlt = requestedId
        ? aptAlts.find((a) => a.id === requestedId)
        : [...aptAlts].reverse().find((a) => !a.clientSignature);

      if (!targetAlt && linkedInsp) {
        targetAlt = requestedId
          ? inspAlts.find((a) => a.id === requestedId)
          : [...inspAlts].reverse().find((a) => !a.clientSignature);
      }

      if (!targetAlt) {
        throw new Error('Nenhuma alteração de agendamento pendente de assinatura foi encontrada.');
      }
      if (targetAlt.clientSignature) {
        throw new Error('Esta alteração de agendamento já foi assinada por você.');
      }

      const mode = body?.mode === 'draw' ? 'draw' : 'type';
      const data = typeof body?.data === 'string' ? body.data.trim() : '';
      const signerName =
        typeof body?.signerName === 'string' && body.signerName.trim()
          ? body.signerName.trim()
          : current.name;

      if (!data) {
        throw new Error('Desenhe ou digite sua assinatura antes de confirmar.');
      }

      const clientSig: InspectionSignature = {
        mode,
        data,
        signerName,
        signedAt: new Date().toISOString(),
      };
      targetAlt.clientSignature = clientSig;

      const matchedOnApt = aptAlts.find((a) => a.id === targetAlt!.id);
      if (matchedOnApt) {
        matchedOnApt.clientSignature = clientSig;
      } else {
        apt.scheduleAlterations = [...aptAlts, { ...targetAlt, clientSignature: clientSig }];
      }
      if (linkedInsp) {
        const matchedOnInsp = inspAlts.find((a) => a.id === targetAlt!.id);
        if (matchedOnInsp) {
          matchedOnInsp.clientSignature = clientSig;
        } else {
          linkedInsp.scheduleAlterations = [...inspAlts, { ...targetAlt, clientSignature: clientSig }];
        }
      }

      const newDateBR = targetAlt.newDate.split('-').reverse().join('/');
      addNotification(db, {
        userId: 'admin',
        title: `Cliente Assinou Alteração (${apt.title})`,
        message: `${current.name} assinou e confirmou a alteração de ${apt.type} para ${newDateBR} às ${targetAlt.newTime}.`,
        level: 'info',
        relatedTab: 'agenda',
      });

      saveDb(db);
      return apt;
    }

    // Employee signature on schedule alteration
    let targetAlt = requestedId
      ? aptAlts.find((a) => a.id === requestedId)
      : [...aptAlts].reverse().find((a) => a.requiresEmployeeSignature && !a.employeeSignature);

    if (!targetAlt && linkedInsp) {
      targetAlt = requestedId
        ? inspAlts.find((a) => a.id === requestedId)
        : [...inspAlts]
            .reverse()
            .find((a) => a.requiresEmployeeSignature && !a.employeeSignature);
    }

    if (!targetAlt) {
      throw new Error('Nenhuma alteração de agendamento pendente de assinatura do funcionário.');
    }
    if (!targetAlt.requiresEmployeeSignature) {
      throw new Error('Esta alteração não exige assinatura do funcionário.');
    }
    if (targetAlt.employeeSignature) {
      throw new Error('Esta alteração de agendamento já foi assinada pelo funcionário.');
    }
    const allowedEmpIds = Array.from(
      new Set([
        ...(targetAlt.previousEmployeeIds ?? []),
        ...(targetAlt.newEmployeeIds ?? []),
        ...(apt.assignedEmployeeIds ?? []),
      ]),
    );
    if (allowedEmpIds.length > 0 && !allowedEmpIds.includes(current.id)) {
      throw new Error('Você não está vinculado a este atendimento para assinar a alteração.');
    }

    const mode = body?.mode === 'draw' ? 'draw' : 'type';
    const data = typeof body?.data === 'string' ? body.data.trim() : '';
    const signerName =
      typeof body?.signerName === 'string' && body.signerName.trim()
        ? body.signerName.trim()
        : current.name;

    if (!data) {
      throw new Error('Desenhe ou digite sua assinatura antes de confirmar.');
    }

    const empSig: InspectionSignature = {
      mode,
      data,
      signerName,
      signedAt: new Date().toISOString(),
    };
    targetAlt.employeeSignature = empSig;

    const matchedOnApt = aptAlts.find((a) => a.id === targetAlt!.id);
    if (matchedOnApt) {
      matchedOnApt.employeeSignature = empSig;
    } else {
      apt.scheduleAlterations = [...aptAlts, { ...targetAlt, employeeSignature: empSig }];
    }
    if (linkedInsp) {
      const matchedOnInsp = inspAlts.find((a) => a.id === targetAlt!.id);
      if (matchedOnInsp) {
        matchedOnInsp.employeeSignature = empSig;
      } else {
        linkedInsp.scheduleAlterations = [...inspAlts, { ...targetAlt, employeeSignature: empSig }];
      }
    }

    const newDateBR = targetAlt.newDate.split('-').reverse().join('/');
    addNotification(db, {
      userId: 'admin',
      title: `Funcionário Assinou Alteração (${apt.title})`,
      message: `${current.name} (técnico) assinou a alteração de ${apt.type} para ${newDateBR} às ${targetAlt.newTime}.`,
      level: 'info',
      relatedTab: 'agenda',
    });

    saveDb(db);
    return apt;
  }

  // Admin: Adicionar Serviço ao Catálogo
  if (path === '/api/admin/catalog' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const description = typeof body?.description === 'string' ? body.description.trim() : '';
    const rawCat = typeof body?.category === 'string' ? body.category.trim() : '';
    const validCategories: ServiceCategory[] = [
      'Elétrica',
      'Hidráulica',
      'Climatização',
      'Pintura',
      'Reparos Gerais',
    ];
    const category: ServiceCategory = validCategories.includes(rawCat as ServiceCategory)
      ? (rawCat as ServiceCategory)
      : 'Reparos Gerais';

    const allowedPlans = Array.isArray(body?.allowedPlans)
      ? body.allowedPlans.filter(
          (p: unknown): p is PlanTier =>
            p === 'basico' || p === 'comfort' || p === 'corporativo',
        )
      : (['basico', 'comfort', 'corporativo'] as PlanTier[]);

    if (!name) {
      throw new Error('Informe o nome do serviço.');
    }
    if (!description) {
      throw new Error('Informe a descrição do serviço.');
    }
    if (allowedPlans.length === 0) {
      throw new Error('Selecione pelo menos 1 plano que terá acesso ao serviço.');
    }

    const rawDuration = body?.durationMinutes;
    if (
      rawDuration !== undefined &&
      rawDuration !== '' &&
      (!Number.isFinite(Number(rawDuration)) ||
        Number(rawDuration) < 15 ||
        Number(rawDuration) > 1440)
    ) {
      throw new Error('Informe uma duração válida entre 15 e 1440 minutos.');
    }
    const durationMinutes =
      rawDuration !== undefined && rawDuration !== ''
        ? normalizeDurationMinutes(rawDuration, DEFAULT_SERVICE_DURATION_MINUTES)
        : DEFAULT_SERVICE_DURATION_MINUTES;

    const newItem: ServiceCatalogItem = {
      id: randomId('srv'),
      name,
      category,
      description,
      allowedPlans,
      durationMinutes,
      pinned: Boolean(body?.pinned),
    };

    db.catalog.unshift(newItem);
    saveDb(db);
    return newItem;
  }

  // Admin: Editar ou Excluir Serviço do Catálogo
  const catMatch = path.match(/^\/api\/admin\/catalog\/([^/]+)$/);
  if (catMatch && upperMethod === 'PUT') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const item = db.catalog.find((c) => c.id === catMatch[1]);
    if (!item) throw new Error('Serviço não encontrado no catálogo.');
    if (Array.isArray(body?.allowedPlans)) {
      item.allowedPlans = body.allowedPlans.filter(
        (p: unknown): p is PlanTier =>
          p === 'basico' || p === 'comfort' || p === 'corporativo',
      );
    }
    if (typeof body?.name === 'string' && body.name.trim()) {
      item.name = body.name.trim();
    }
    if (typeof body?.description === 'string') {
      item.description = body.description.trim();
    }
    if (body?.durationMinutes !== undefined) {
      const parsedDur = Number(body.durationMinutes);
      if (!Number.isFinite(parsedDur) || parsedDur < 15 || parsedDur > 1440) {
        throw new Error('Informe uma duração válida entre 15 e 1440 minutos.');
      }
      item.durationMinutes = Math.round(parsedDur);
    }
    if (typeof body?.pinned === 'boolean') {
      item.pinned = body.pinned;
    }
    saveDb(db);
    return item;
  }

  if (catMatch && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const idx = db.catalog.findIndex((c) => c.id === catMatch[1]);
    if (idx === -1) throw new Error('Serviço não encontrado no catálogo.');
    if (db.catalog[idx].pinned) {
      throw new Error(
        'Este serviço está fixado (protegido contra exclusão). Desafixe-o antes de excluir.',
      );
    }

    db.catalog.splice(idx, 1);
    saveDb(db);
    return { ok: true };
  }

  // Client: Solicitar Serviço
  if (path === '/api/service-requests' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') {
      throw new Error('Solicitações devem ser feitas pelo perfil do cliente.');
    }
    if (current.status !== 'Assinante Ativo' || !current.planTier) {
      throw new Error('Ative seu plano antes de solicitar serviços.');
    }
    if (!isUserCreditsActive(current)) {
      throw new Error(
        'Seus créditos ainda não estão liberados. Pague o boleto do 1º mês (com 50% de desconto) na aba Meus Boletos para validar seu plano.',
      );
    }

    const serviceId = typeof body?.serviceId === 'string' ? body.serviceId : '';
    const service = db.catalog.find((c) => c.id === serviceId);
    if (!service) throw new Error('Serviço não encontrado no catálogo.');
    if (!service.allowedPlans.includes(current.planTier)) {
      throw new Error('Este serviço não faz parte da cobertura do seu plano atual.');
    }

    const urgency: ServiceRequestUrgency =
      body?.urgency === 'Emergência' ? 'Emergência' : 'Normal';

    if (urgency === 'Normal' && current.servicesUsedMonth >= current.servicesLimitMonth) {
      throw new Error('Limite mensal de serviços normais atingido.');
    }
    if (
      urgency === 'Emergência' &&
      current.emergenciesUsedMonth >= current.emergenciesLimitMonth
    ) {
      throw new Error('Limite mensal de chamados de emergência atingido.');
    }

    const rawRoomId = typeof body?.roomId === 'string' ? body.roomId.trim() : '';
    const rawRoomName = typeof body?.roomName === 'string' ? body.roomName.trim() : '';
    const initialInsp =
      db.inspections.find(
        (i) =>
          i.clientId === current.id &&
          i.category === 'Vistoria Inicial' &&
          i.status === 'Assinada',
      ) ??
      db.inspections.find(
        (i) => i.clientId === current.id && i.category === 'Vistoria Inicial',
      );
    const selectableRooms = getInspectionSelectableRooms(
      initialInsp,
      db.planPricingConfig,
    );
    const matchedRoom =
      (rawRoomId ? selectableRooms.find((r) => r.id === rawRoomId) : undefined) ??
      (rawRoomName
        ? selectableRooms.find(
            (r) => r.name.trim().toLowerCase() === rawRoomName.trim().toLowerCase(),
          )
        : undefined);

    if (!matchedRoom) {
      throw new Error(
        'Selecione um dos cômodos registrados na sua Vistoria Inicial.',
      );
    }

    const resolvedRoomId = matchedRoom.id;
    const resolvedRoomName = matchedRoom.name;

    const nowCycle =
      current.currentCycleMonth || formatIsoDateLocal(new Date()).slice(0, 7);

    const notes = typeof body?.notes === 'string' ? body.notes.trim() : '';
    const rawMedia = Array.isArray(body?.media) ? body.media : [];
    if (rawMedia.length > 3) {
      throw new Error('Você pode enviar no máximo 3 mídias (fotos ou vídeos) por solicitação.');
    }
    const media: ServiceRequestMedia[] = rawMedia
      .filter(
        (m: unknown): m is ServiceRequestMedia =>
          Boolean(m) &&
          typeof m === 'object' &&
          ((m as ServiceRequestMedia).type === 'image' ||
            (m as ServiceRequestMedia).type === 'video') &&
          typeof (m as ServiceRequestMedia).dataUrl === 'string' &&
          (m as ServiceRequestMedia).dataUrl.length > 0,
      )
      .slice(0, 3)
      .map((m) => ({
        id: typeof m.id === 'string' && m.id ? m.id : randomId('med'),
        type: m.type,
        dataUrl: m.dataUrl,
        name: typeof m.name === 'string' ? m.name : undefined,
        sizeBytes:
          typeof m.sizeBytes === 'number' && Number.isFinite(m.sizeBytes)
            ? m.sizeBytes
            : undefined,
      }));

    const requestRecord: ServiceRequest = {
      id: randomId('req'),
      clientId: current.id,
      clientName: current.name,
      serviceId: service.id,
      serviceName: service.name,
      category: service.category,
      urgency,
      roomId: resolvedRoomId,
      roomName: resolvedRoomName,
      cycleMonth: nowCycle,
      durationMinutes: service.durationMinutes ?? DEFAULT_SERVICE_DURATION_MINUTES,
      notes,
      media,
      status: 'Solicitado',
      createdAt: new Date().toISOString(),
    };

    db.serviceRequests.unshift(requestRecord);
    addNotification(db, {
      userId: 'admin',
      title:
        urgency === 'Emergência'
          ? 'Chamado de Emergência Solicitado'
          : 'Nova Solicitação de Serviço',
      message: `${current.name} solicitou ${service.name} (${urgency}) para o cômodo "${resolvedRoomName}". Aguardando aprovação e agendamento.`,
      level: urgency === 'Emergência' ? 'urgent' : 'info',
      relatedTab: 'requests',
    });

    saveDb(db);
    return requestRecord;
  }

  // Admin: Aprovar e Agendar Solicitação (cria compromisso na Agenda + Vistoria de Serviço coligada)
  const reqSchedMatch = path.match(/^\/api\/admin\/service-requests\/([^/]+)\/schedule$/);
  if (reqSchedMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const sReq = db.serviceRequests.find((r) => r.id === reqSchedMatch[1]);
    if (!sReq) throw new Error('Solicitação não encontrada.');
    if (sReq.status !== 'Solicitado') throw new Error('Esta solicitação já foi processada.');

    const client = db.users.find((u) => u.id === sReq.clientId);
    if (!client) throw new Error('Cliente não encontrado.');

    const date = typeof body?.date === 'string' ? body.date : '';
    const time = typeof body?.time === 'string' ? body.time : '';
    const notes = typeof body?.notes === 'string' ? body.notes.trim() : sReq.notes;
    if (!date || !time) {
      throw new Error('Informe data e horário para aprovar e agendar.');
    }
    const catalogItem = db.catalog.find((c) => c.id === sReq.serviceId);
    const rawSchedDuration = body?.durationMinutes;
    if (
      rawSchedDuration !== undefined &&
      rawSchedDuration !== '' &&
      (!Number.isFinite(Number(rawSchedDuration)) ||
        Number(rawSchedDuration) < 15 ||
        Number(rawSchedDuration) > 1440)
    ) {
      throw new Error('Informe uma duração válida entre 15 e 1440 minutos.');
    }
    const durationMinutes =
      rawSchedDuration !== undefined && rawSchedDuration !== ''
        ? normalizeDurationMinutes(
            rawSchedDuration,
            sReq.durationMinutes ?? catalogItem?.durationMinutes ?? DEFAULT_SERVICE_DURATION_MINUTES,
          )
        : (sReq.durationMinutes ??
            catalogItem?.durationMinutes ??
            DEFAULT_SERVICE_DURATION_MINUTES);

    const hasAnyEmployees = db.users.some((u) => u.role === 'employee');
    const resolvedTeam = resolveAssignedEmployees(db, body?.assignedEmployeeIds);
    if (hasAnyEmployees && resolvedTeam.ids.length === 0) {
      throw new Error(
        'Selecione pelo menos 1 funcionário para executar o serviço e a Vistoria de Serviço.',
      );
    }
    const resolvedSigEmp = resolveSignatureEmployee(
      db,
      resolvedTeam.ids,
      body?.signatureEmployeeId,
    );

    const origRenewedApt = sReq.renewedFromAppointmentId
      ? db.appointments.find((a) => a.id === sReq.renewedFromAppointmentId)
      : undefined;
    const isRenewedPrePlan =
      Boolean(origRenewedApt) && origRenewedApt!.type === 'Vistoria Inicial';

    const aptType: AppointmentType = isRenewedPrePlan
      ? origRenewedApt!.type
      : sReq.urgency === 'Emergência'
        ? 'Chamado de Emergência'
        : 'Serviço Normal';
    const inspCategory: Inspection['category'] = isRenewedPrePlan
      ? 'Vistoria Inicial'
      : 'Vistoria de Serviço';

    const roomLabel = sReq.roomName || 'Ambiente do Serviço';
    const aptId = randomId('apt');
    const inspId = randomId('insp');
    const protocol = nextProtocol(db);

    const serviceInspection: Inspection = {
      id: inspId,
      protocol,
      clientId: client.id,
      clientName: client.name,
      clientAddress: client.address,
      category: inspCategory,
      status: 'Em Preenchimento',
      date,
      scheduledTime: time,
      assignedEmployeeIds: resolvedTeam.ids,
      assignedEmployeeNames: resolvedTeam.names,
      assignedEmployeePhones: resolvedTeam.phones,
      signatureEmployeeId: resolvedSigEmp.id,
      signatureEmployeeName: resolvedSigEmp.name,
      appointmentId: aptId,
      serviceRequestId: sReq.id,
      requestedServiceName: isRenewedPrePlan ? origRenewedApt!.title : sReq.serviceName,
      requestedRoomName: roomLabel,
      clientRequestMedia: sReq.media ?? [],
      counts: isRenewedPrePlan
        ? {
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
          }
        : {
            floors: 1,
            totalRooms: 1,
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
            othersNote: `Serviço: ${sReq.serviceName} · Cômodo: ${roomLabel}`,
          },
      rooms:
        inspCategory === 'Vistoria Inicial'
          ? []
          : [
                {
                  id: randomId('rm'),
                  name: roomLabel,
                  notes: `Serviço solicitado: ${sReq.serviceName}${sReq.notes ? ` — ${sReq.notes}` : ''}`,
                  photos: [],
                  beforePhotos: [],
                  afterPhotos: [],
                },
              ],
      technicalSummary:
        notes ||
        (isRenewedPrePlan
          ? `${inspCategory} remarcada para ${client.name}.`
          : `Vistoria de Serviço coligada ao chamado ${sReq.serviceName} no cômodo "${roomLabel}".`),
      proposal: null,
      proposalSentAt: null,
      employeeSignature: null,
      signature: null,
      adminSignature: null,
      createdAt: new Date().toISOString(),
    };

    if (inspCategory === 'Vistoria Inicial' && client.status === 'Interessado') {
      client.status = 'Em Vistoria';
    }

    const teamSummary = formatTeamNamesAndPhones(resolvedTeam.names, resolvedTeam.phones);
    const appointment: Appointment = {
      id: aptId,
      clientId: client.id,
      clientName: client.name,
      clientWhatsapp: client.whatsapp,
      address: client.address,
      protocol,
      type: aptType,
      title: `${sReq.serviceName} — ${roomLabel}`,
      date,
      time,
      durationMinutes,
      status: 'Agendado',
      notes: notes || (teamSummary ? `Técnico(s): ${teamSummary}.` : ''),
      serviceRequestId: sReq.id,
      inspectionId: serviceInspection.id,
      assignedEmployeeIds: resolvedTeam.ids,
      assignedEmployeeNames: resolvedTeam.names,
      assignedEmployeePhones: resolvedTeam.phones,
      signatureEmployeeId: resolvedSigEmp.id,
      signatureEmployeeName: resolvedSigEmp.name,
    };

    db.inspections.unshift(serviceInspection);
    db.appointments.unshift(appointment);

    sReq.status = 'Agendado';
    sReq.appointmentId = appointment.id;
    sReq.inspectionId = serviceInspection.id;
    sReq.scheduledDate = date;
    sReq.scheduledTime = time;
    sReq.durationMinutes = durationMinutes;
    sReq.assignedEmployeeIds = resolvedTeam.ids;
    sReq.assignedEmployeeNames = resolvedTeam.names;
    sReq.signatureEmployeeId = resolvedSigEmp.id;
    sReq.signatureEmployeeName = resolvedSigEmp.name;

    if (!sReq.skipCreditDeduction) {
      if (sReq.urgency === 'Emergência') {
        client.emergenciesUsedMonth = Math.min(
          client.emergenciesLimitMonth,
          client.emergenciesUsedMonth + 1,
        );
      } else {
        client.servicesUsedMonth = Math.min(
          client.servicesLimitMonth,
          client.servicesUsedMonth + 1,
        );
      }
    }

    const durationSummary = formatDurationMinutes(durationMinutes);
    addNotification(db, {
      userId: client.id,
      title: `Solicitação Agendada (${protocol})`,
      message: `${sReq.serviceName} no cômodo "${roomLabel}" agendado para ${date.split('-').reverse().join('/')} às ${time} (duração estimada: ${durationSummary}).${teamSummary ? ` Técnico(s): ${teamSummary}.` : ''} Vistoria de Serviço vinculada ao protocolo ${protocol}.`,
      level: 'info',
      relatedTab: 'agenda',
    });

    for (const empId of resolvedTeam.ids) {
      const isSigner = resolvedSigEmp.id === empId;
      addNotification(db, {
        userId: empId,
        title: `Serviço e Vistoria Designados (${protocol})`,
        message: `${sReq.serviceName} (${roomLabel}) para ${client.name} em ${date.split('-').reverse().join('/')} às ${time} (duração: ${durationSummary}). Tire fotos do ANTES e DEPOIS na Vistoria de Serviço.${isSigner ? ' Você é o responsável pela assinatura técnica.' : ''}`,
        level: 'warning',
        relatedTab: 'inspections',
      });
    }

    syncUpcomingNotifications(db);
    saveDb(db);
    return { request: sReq, appointment, inspection: serviceInspection };
  }

  // Técnico: Etapa 1 — Cheguei no Local (foto ao vivo + assinatura do funcionário; 15 min antes até 15 min depois)
  const reqCheckinMatch = path.match(/^\/api\/service-requests\/([^/]+)\/checkin$/);
  if (reqCheckinMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'employee') {
      throw new Error('Apenas o funcionário selecionado registra "Cheguei no Local".');
    }

    if (syncExpiredEmployeeArrivals(db)) {
      saveDb(db);
    }

    const sReq = db.serviceRequests.find((r) => r.id === reqCheckinMatch[1]);
    if (!sReq) throw new Error('Solicitação não encontrada.');
    if (sReq.status !== 'Agendado') {
      throw new Error(
        sReq.status === 'Cancelado'
          ? sReq.cancellationReason ||
            'Esta solicitação já foi cancelada e não permite registrar chegada.'
          : 'Apenas solicitações agendadas permitem registrar "Cheguei no Local".',
      );
    }
    if (
      sReq.assignedEmployeeIds &&
      sReq.assignedEmployeeIds.length > 0 &&
      !sReq.assignedEmployeeIds.includes(current.id)
    ) {
      throw new Error('Você não faz parte da equipe designada para este atendimento.');
    }

    const linkedApt =
      (sReq.appointmentId
        ? db.appointments.find((a) => a.id === sReq.appointmentId)
        : undefined) ?? db.appointments.find((a) => a.serviceRequestId === sReq.id);
    const reqArrivalWindow = getEmployeeArrivalWindowInfo(
      sReq.scheduledDate || linkedApt?.date,
      sReq.scheduledTime || linkedApt?.time,
    );
    if (reqArrivalWindow.phase === 'unknown') {
      throw new Error(
        'Este atendimento não possui data e horário válidos para registrar chegada.',
      );
    }
    if (reqArrivalWindow.phase === 'before_window') {
      throw new Error(
        `O registro de chegada só abre ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} minutos antes do horário agendado (às ${reqArrivalWindow.windowStartFormatted}, faltam ${reqArrivalWindow.minutesUntilOpen} min).`,
      );
    }
    if (reqArrivalWindow.phase === 'expired') {
      syncExpiredEmployeeArrivals(db);
      saveDb(db);
      throw new Error(
        `O prazo de chegada encerrou às ${reqArrivalWindow.windowEndFormatted} (${EMPLOYEE_ARRIVAL_AFTER_MINUTES} min após o horário). Este atendimento foi cancelado automaticamente.`,
      );
    }

    const checkinPhoto = parseCancellationPhoto(body?.photo);
    if (!checkinPhoto) {
      throw new Error(
        'Tire uma foto ao vivo pela câmera no local para comprovar que chegou ao imóvel.',
      );
    }
    const empSig = parseCancellationSignature(body?.employeeSignature, current.name);
    if (!empSig) {
      throw new Error(
        'Registre sua assinatura digital confirmando que chegou ao local.',
      );
    }

    const checkinAt = new Date().toISOString();
    sReq.arrivalCheckinAt = checkinAt;
    sReq.arrivalCheckinPhoto = checkinPhoto;
    sReq.arrivalCheckinEmployeeSignature = empSig;

    if (linkedApt) {
      linkedApt.arrivalCheckinAt = checkinAt;
      linkedApt.arrivalCheckinPhoto = checkinPhoto;
      linkedApt.arrivalCheckinEmployeeSignature = empSig;
    }
    const linkedCheckInsp = sReq.inspectionId
      ? db.inspections.find((i) => i.id === sReq.inspectionId)
      : db.inspections.find((i) => i.serviceRequestId === sReq.id);
    if (linkedCheckInsp) {
      linkedCheckInsp.arrivedAt = linkedCheckInsp.arrivedAt || checkinAt;
    }

    addNotification(db, {
      userId: sReq.clientId,
      title: 'Técnico Chegou no Local',
      message: `${current.name} registrou "Cheguei no Local" (foto e assinatura) para "${sReq.serviceName}". Assim que recebê-lo, assine "Recebimento no Local".`,
      level: 'info',
      relatedTab: 'requests',
    });

    addNotification(db, {
      userId: 'admin',
      title: 'Cheguei no Local Registrado (Foto + Assinatura)',
      message: `${current.name} registrou "Cheguei no Local" no imóvel de ${sReq.clientName} (${sReq.serviceName}${sReq.roomName ? ` · ${sReq.roomName}` : ''}).`,
      level: 'info',
      relatedTab: 'requests',
    });

    saveDb(db);
    return { request: sReq };
  }

  // Técnico: Etapa 2 — Fui Recebido no Local (só liberado após Cheguei no Local e na janela de 15 min antes até 15 min depois; exige assinatura do funcionário e depois do cliente)
  const reqStartMatch = path.match(/^\/api\/service-requests\/([^/]+)\/start$/);
  if (reqStartMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'employee') {
      throw new Error(
        'Apenas o funcionário selecionado confirma "Fui Recebido no Local".',
      );
    }

    if (syncExpiredEmployeeArrivals(db)) {
      saveDb(db);
    }

    const sReq = db.serviceRequests.find((r) => r.id === reqStartMatch[1]);
    if (!sReq) throw new Error('Solicitação não encontrada.');
    if (sReq.status !== 'Agendado') {
      throw new Error(
        sReq.status === 'Cancelado'
          ? sReq.cancellationReason ||
            'Esta solicitação já foi cancelada e não permite confirmar recebimento.'
          : 'Apenas solicitações agendadas permitem confirmar "Fui Recebido no Local".',
      );
    }
    if (
      sReq.assignedEmployeeIds &&
      sReq.assignedEmployeeIds.length > 0 &&
      !sReq.assignedEmployeeIds.includes(current.id)
    ) {
      throw new Error('Você não faz parte da equipe designada para este atendimento.');
    }

    const linkedStartAptPre =
      (sReq.appointmentId
        ? db.appointments.find((a) => a.id === sReq.appointmentId)
        : undefined) ?? db.appointments.find((a) => a.serviceRequestId === sReq.id);
    const hasCheckin = Boolean(
      (sReq.arrivalCheckinEmployeeSignature && sReq.arrivalCheckinPhoto) ||
        (linkedStartAptPre?.arrivalCheckinEmployeeSignature &&
          linkedStartAptPre?.arrivalCheckinPhoto),
    );
    if (!hasCheckin) {
      throw new Error(
        'Registre primeiro o botão "Cheguei no Local" (foto tirada na hora + assinatura do funcionário) para liberar "Fui Recebido no Local".',
      );
    }

    const reqArrivalWindow = getEmployeeArrivalWindowInfo(
      sReq.scheduledDate || linkedStartAptPre?.date,
      sReq.scheduledTime || linkedStartAptPre?.time,
    );
    if (reqArrivalWindow.phase === 'unknown') {
      throw new Error(
        'Este atendimento não possui data e horário válidos para confirmar recebimento.',
      );
    }
    if (reqArrivalWindow.phase === 'before_window') {
      throw new Error(
        `A confirmação de recebimento só abre ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} minutos antes do horário agendado (às ${reqArrivalWindow.windowStartFormatted}, faltam ${reqArrivalWindow.minutesUntilOpen} min).`,
      );
    }
    if (reqArrivalWindow.phase === 'expired') {
      throw new Error(
        `O prazo de ${EMPLOYEE_ARRIVAL_AFTER_MINUTES} min após o horário agendado encerrou às ${reqArrivalWindow.windowEndFormatted}. Se ninguém atendeu, utilize "Cancelar Atendimento (Porta Fechada)".`,
      );
    }

    const empSig = parseCancellationSignature(body?.employeeSignature, current.name);
    if (!empSig) {
      throw new Error(
        'Registre sua assinatura digital confirmando que foi recebido no local.',
      );
    }

    const reqAt = new Date().toISOString();
    sReq.arrivalPending = true;
    sReq.arrivalRequestedAt = reqAt;
    sReq.arrivalEmployeeSignature = empSig;
    sReq.arrivalClientSignature = null;
    sReq.startedByEmployeeId = current.id;
    sReq.startedByEmployeeName = current.name;

    const linkedStartApt =
      (sReq.appointmentId
        ? db.appointments.find((a) => a.id === sReq.appointmentId)
        : undefined) ?? db.appointments.find((a) => a.serviceRequestId === sReq.id);
    if (linkedStartApt) {
      linkedStartApt.arrivalPending = true;
      linkedStartApt.arrivalRequestedAt = reqAt;
      linkedStartApt.arrivalEmployeeSignature = empSig;
      linkedStartApt.arrivalClientSignature = null;
      linkedStartApt.startedByEmployeeId = current.id;
      linkedStartApt.startedByEmployeeName = current.name;
    }
    const linkedStartInsp = sReq.inspectionId
      ? db.inspections.find((i) => i.id === sReq.inspectionId)
      : db.inspections.find((i) => i.serviceRequestId === sReq.id);
    if (linkedStartInsp) {
      linkedStartInsp.arrivedAt = reqAt;
    }

    addNotification(db, {
      userId: sReq.clientId,
      title: 'Técnico no Local — Assine o Recebimento',
      message: `${current.name} confirmou e assinou a chegada ao imóvel para "${sReq.serviceName}". Acesse Catálogo & Chamados → Solicitações ou Minha Agenda e assine confirmando que recebeu o funcionário.`,
      level: 'warning',
      relatedTab: 'requests',
    });

    addNotification(db, {
      userId: 'admin',
      title: 'Chegada Assinada pelo Técnico (Aguardando Cliente)',
      message: `${current.name} assinou a chegada no imóvel de ${sReq.clientName} (${sReq.serviceName}${sReq.roomName ? ` · ${sReq.roomName}` : ''}). Aguardando assinatura do cliente.`,
      level: 'info',
      relatedTab: 'requests',
    });

    saveDb(db);
    return { request: sReq };
  }

  // Cliente: Assinar confirmação de chegada do técnico no próprio sistema (transiciona Agendado -> Em Andamento; sem assinatura do Admin)
  const reqConfirmArrivalMatch = path.match(
    /^\/api\/service-requests\/([^/]+)\/confirm-arrival$/,
  );
  if (reqConfirmArrivalMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    const sReq = db.serviceRequests.find((r) => r.id === reqConfirmArrivalMatch[1]);
    if (!sReq) throw new Error('Solicitação não encontrada.');
    if (current.role !== 'client' || sReq.clientId !== current.id) {
      throw new Error('Apenas o cliente titular assina o recebimento do funcionário no local.');
    }
    if (sReq.status !== 'Agendado' || !sReq.arrivalPending || !sReq.arrivalEmployeeSignature) {
      throw new Error(
        'Aguarde o funcionário registrar e assinar a chegada no local primeiro.',
      );
    }

    const clientSig = parseCancellationSignature(body?.clientSignature, current.name);
    if (!clientSig) {
      throw new Error(
        'Registre sua assinatura digital confirmando que recebeu o funcionário no local.',
      );
    }

    const startedAt = new Date().toISOString();
    sReq.arrivalClientSignature = clientSig;
    sReq.arrivalPending = false;
    sReq.status = 'Em Andamento';
    sReq.startedAt = startedAt;

    const linkedApt =
      (sReq.appointmentId
        ? db.appointments.find((a) => a.id === sReq.appointmentId)
        : undefined) ?? db.appointments.find((a) => a.serviceRequestId === sReq.id);
    if (linkedApt) {
      linkedApt.arrivalClientSignature = clientSig;
      linkedApt.arrivalPending = false;
      linkedApt.startedAt = startedAt;
      if (linkedApt.status === 'Agendado') {
        linkedApt.status = 'Em Andamento';
      }
    }
    const linkedEnterInsp = sReq.inspectionId
      ? db.inspections.find((i) => i.id === sReq.inspectionId)
      : db.inspections.find((i) => i.serviceRequestId === sReq.id);
    if (linkedEnterInsp) {
      linkedEnterInsp.arrivedAt = linkedEnterInsp.arrivedAt || sReq.arrivalRequestedAt;
      linkedEnterInsp.enteredAt = startedAt;
    }

    const notifyEmpIds =
      sReq.assignedEmployeeIds && sReq.assignedEmployeeIds.length > 0
        ? sReq.assignedEmployeeIds
        : sReq.startedByEmployeeId
          ? [sReq.startedByEmployeeId]
          : [];
    for (const empId of notifyEmpIds) {
      addNotification(db, {
        userId: empId,
        title: 'Recebimento Assinado pelo Cliente — Em Andamento',
        message: `${current.name} assinou que recebeu você no imóvel para "${sReq.serviceName}". Atendimento Em Andamento!`,
        level: 'info',
        relatedTab: 'requests',
      });
    }

    addNotification(db, {
      userId: 'admin',
      title: 'Serviço Em Andamento (Chegada Assinada por Técnico e Cliente)',
      message: `${sReq.startedByEmployeeName || 'Técnico'} e ${current.name} assinaram a chegada no local para "${sReq.serviceName}".`,
      level: 'info',
      relatedTab: 'requests',
    });

    saveDb(db);
    return { request: sReq };
  }

  // Cancelar Solicitação (Cliente apenas quando 'Solicitado'; Administrador 'Solicitado'/'Agendado'/'Em Andamento'; Técnico após +15 min com foto da porta fechada e assinatura)
  const reqCancelMatch = path.match(/^\/api\/service-requests\/([^/]+)\/cancel$/);
  if (reqCancelMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (syncExpiredEmployeeArrivals(db)) {
      saveDb(db);
    }
    const sReq = db.serviceRequests.find((r) => r.id === reqCancelMatch[1]);
    if (!sReq) throw new Error('Solicitação não encontrada.');

    if (current.role === 'employee') {
      if (sReq.status !== 'Agendado' && sReq.status !== 'Em Andamento') {
        throw new Error('Apenas atendimentos agendados ou em andamento podem ser cancelados em campo.');
      }
      if (
        sReq.assignedEmployeeIds &&
        sReq.assignedEmployeeIds.length > 0 &&
        !sReq.assignedEmployeeIds.includes(current.id)
      ) {
        throw new Error('Você não faz parte da equipe designada para este atendimento.');
      }

      const linkedApt =
        (sReq.appointmentId
          ? db.appointments.find((a) => a.id === sReq.appointmentId)
          : undefined) ?? db.appointments.find((a) => a.serviceRequestId === sReq.id);
      const schedDate = sReq.scheduledDate || linkedApt?.date;
      const schedTime = sReq.scheduledTime || linkedApt?.time;
      const empReasonMode =
        body?.reasonType === 'client_declined' ? 'client_declined' : 'client_absent';

      if (empReasonMode === 'client_absent') {
        if (sReq.status === 'Agendado' && !sReq.arrivalClientSignature) {
          const clientNoShowInfo = getClientNoShowWindowInfo(schedDate, schedTime);
          if (!clientNoShowInfo.available) {
            throw new Error(
              `O cancelamento por falta de presença do cliente só libera ${EMPLOYEE_CLIENT_NOSHOW_MINUTES} minutos após o horário agendado${clientNoShowInfo.unlockTimeFormatted ? ` (às ${clientNoShowInfo.unlockTimeFormatted})` : ''}. Se o cliente recusou presencialmente, selecione "Cliente não quis".`,
            );
          }
        }
      } else {
        const arrWin = getEmployeeArrivalWindowInfo(schedDate, schedTime);
        const alreadyStarted =
          sReq.status === 'Em Andamento' ||
          Boolean(sReq.arrivalCheckinEmployeeSignature) ||
          Boolean(sReq.arrivalEmployeeSignature) ||
          Boolean(sReq.arrivalClientSignature);
        if (!alreadyStarted && arrWin.phase === 'before_window') {
          throw new Error(
            `O cancelamento presencial por recusa do cliente só libera a partir da janela de chegada (${arrWin.windowStartFormatted}, ${EMPLOYEE_ARRIVAL_BEFORE_MINUTES} min antes do horário).`,
          );
        }
      }

      const justificationText =
        typeof body?.reason === 'string' && body.reason.trim()
          ? body.reason.trim()
          : typeof body?.notes === 'string'
            ? body.notes.trim()
            : '';
      if (justificationText.length < 5) {
        throw new Error(
          'Justifique o motivo do cancelamento antes de assinar (mínimo de 5 caracteres).',
        );
      }

      const doorPhoto = parseCancellationPhoto(body?.photo);
      if (!doorPhoto) {
        throw new Error(
          'Tire uma foto ao vivo pela câmera no local (sem álbum/galeria) antes de assinar o cancelamento.',
        );
      }

      const empSig = parseCancellationSignature(body?.signature, current.name);
      if (!empSig) {
        throw new Error('Assinatura digital obrigatória do funcionário para confirmar o cancelamento.');
      }

      const empCategoryLabel =
        empReasonMode === 'client_declined'
          ? 'Cliente não quis / desistiu do atendimento'
          : 'Falta de presença do cliente / porta fechada';
      const finalReason = `${empCategoryLabel} — Justificativa: ${justificationText}`;

      cancelScheduledServiceRequest(db, sReq, 'employee', {
        overrideWithinFreeWindow: true,
        reason: finalReason,
        actorName: current.name,
        cancellationPhoto: doorPhoto,
        cancellationClientAbsent: empReasonMode === 'client_absent',
      });
      sReq.cancellationEmployeeSignature = empSig;
      if (linkedApt) {
        linkedApt.cancellationEmployeeSignature = empSig;
      }

      syncUpcomingNotifications(db);
      saveDb(db);
      return { request: sReq };
    }

    if (current.role === 'client') {
      if (sReq.clientId !== current.id) {
        throw new Error('Você não tem permissão para cancelar esta solicitação.');
      }
      if (sReq.status === 'Agendado' || sReq.status === 'Em Andamento') {
        throw new Error(
          'Esta solicitação já foi agendada. Para remarcar (sem perda de crédito) use "Adiar"; para cancelamento definitivo use "Cancelar com Suporte".',
        );
      }
      if (sReq.status !== 'Solicitado') {
        throw new Error('Esta solicitação não pode mais ser cancelada.');
      }

      sReq.status = 'Cancelado';
      sReq.cancelledAt = new Date().toISOString();
      sReq.cancelledByRole = 'client';
      sReq.cancelledByName = current.name;
      sReq.cancellationReason = 'Cancelada pelo cliente antes do agendamento.';

      addNotification(db, {
        userId: 'admin',
        title: 'Solicitação Cancelada pelo Cliente',
        message: `${current.name} cancelou a solicitação de ${sReq.serviceName}${sReq.roomName ? ` (${sReq.roomName})` : ''} antes do agendamento.`,
        level: 'info',
        relatedTab: 'requests',
      });

      saveDb(db);
      return { request: sReq };
    }

    // Administrador
    if (sReq.status === 'Solicitado') {
      sReq.status = 'Cancelado';
      sReq.cancelledAt = new Date().toISOString();
      sReq.cancelledByRole = 'admin';
      sReq.cancelledByName = current.name;
      sReq.cancellationReason = 'Cancelada pelo Administrador antes do agendamento.';

      addNotification(db, {
        userId: sReq.clientId,
        title: 'Solicitação Cancelada',
        message: `Sua solicitação pendente de ${sReq.serviceName}${sReq.roomName ? ` (${sReq.roomName})` : ''} foi cancelada pelo Administrador.`,
        level: 'info',
        relatedTab: 'requests',
      });

      saveDb(db);
      return { request: sReq };
    }

    if (sReq.status === 'Agendado' || sReq.status === 'Em Andamento') {
      if (sReq.cancellationPending) {
        throw new Error(
          'Este cancelamento já foi assinado por você e aguarda as assinaturas pendentes (ou finalize utilizando as provas do WhatsApp).',
        );
      }

      const adminSignature = parseCancellationSignature(body?.adminSignature, current.name);
      if (!adminSignature) {
        throw new Error(
          'É obrigatório assinar o Termo de Cancelamento como Administrador antes de enviar para confirmação.',
        );
      }

      const apt =
        (sReq.appointmentId
          ? db.appointments.find((a) => a.id === sReq.appointmentId)
          : undefined) ??
        db.appointments.find((a) => a.serviceRequestId === sReq.id);
      const linkedInsp =
        (sReq.inspectionId
          ? db.inspections.find((i) => i.id === sReq.inspectionId)
          : undefined) ??
        db.inspections.find((i) => i.serviceRequestId === sReq.id);
      const schedDate = sReq.scheduledDate || apt?.date;
      const schedTime = sReq.scheduledTime || apt?.time;
      const withinFreeWindow = true;
      const customReason =
        typeof body?.reason === 'string' && body.reason.trim()
          ? body.reason.trim()
          : 'Cancelamento solicitado via suporte e assinado pelo Administrador — aguardando assinatura de confirmação.';

      const requiresEmployeeSig = isBookingOnSiteOrReceived({
        inspection: linkedInsp,
        apt,
        sReq,
      });
      const requestedAtIso = new Date().toISOString();

      sReq.scheduledDate = schedDate;
      sReq.scheduledTime = schedTime;
      sReq.cancellationRequestedWithinFreeWindow = withinFreeWindow;

      syncPendingCancellationFields({
        inspection: linkedInsp,
        apt,
        sReq,
        pending: true,
        requestedAt: requestedAtIso,
        reason: customReason,
        adminSignature,
        clientSignature: null,
        employeeSignature: null,
        requiresEmployeeSignature: requiresEmployeeSig,
        clientNotSignedEvidence: false,
      });

      const scheduleText =
        schedDate && schedTime
          ? `${schedDate.split('-').reverse().join('/')} às ${schedTime}`
          : 'horário agendado';

      addNotification(db, {
        userId: sReq.clientId,
        title: 'Assinar Cancelamento de Serviço Agendado',
        message: `O Administrador assinou o termo de cancelamento de ${sReq.serviceName}${sReq.roomName ? ` (${sReq.roomName})` : ''} (${scheduleText}). Acesse Catálogo & Chamados → Solicitações para assinar e confirmar.${requiresEmployeeSig ? ' O funcionário também assinará confirmando no local.' : ''}`,
        level: 'urgent',
        relatedTab: 'requests',
      });

      if (requiresEmployeeSig) {
        for (const empId of getBookingEmployeeIds({
          inspection: linkedInsp,
          apt,
          sReq,
        })) {
          addNotification(db, {
            userId: empId,
            title: 'Assinar Cancelamento de Atendimento no Local',
            message: `O Administrador assinou o cancelamento de ${sReq.serviceName} (${sReq.clientName}, ${scheduleText}). Como o recebimento no local já foi registrado, assine confirmando o cancelamento em Catálogo & Chamados → Solicitações.`,
            level: 'urgent',
            relatedTab: 'requests',
          });
        }
      }

      saveDb(db);
      return { request: sReq };
    }

    throw new Error('Apenas solicitações pendentes, agendadas ou em andamento podem ser canceladas.');
  }

  // Cliente ou Funcionário: Assinar e confirmar o cancelamento iniciado pelo Administrador
  const reqConfirmCancelMatch = path.match(
    /^\/api\/service-requests\/([^/]+)\/confirm-cancellation$/,
  );
  if (reqConfirmCancelMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    const sReq = db.serviceRequests.find((r) => r.id === reqConfirmCancelMatch[1]);
    if (!sReq) throw new Error('Solicitação não encontrada.');
    if (!sReq.cancellationPending || !sReq.cancellationAdminSignature) {
      throw new Error('Não há cancelamento pendente de assinatura nesta solicitação.');
    }

    const apt =
      (sReq.appointmentId
        ? db.appointments.find((a) => a.id === sReq.appointmentId)
        : undefined) ?? db.appointments.find((a) => a.serviceRequestId === sReq.id);
    const linkedInsp =
      (sReq.inspectionId
        ? db.inspections.find((i) => i.id === sReq.inspectionId)
        : undefined) ?? db.inspections.find((i) => i.serviceRequestId === sReq.id);

    if (current.role === 'client') {
      if (sReq.clientId !== current.id) {
        throw new Error('Você não tem permissão para assinar este cancelamento.');
      }
      if (sReq.cancellationClientSignature) {
        throw new Error('Você já assinou a confirmação deste cancelamento.');
      }
      const clientSignature = parseCancellationSignature(
        body?.clientSignature || body?.signature,
        current.name,
      );
      if (!clientSignature) {
        throw new Error('Desenhe ou digite sua assinatura para confirmar o cancelamento.');
      }
      syncPendingCancellationFields({
        inspection: linkedInsp,
        apt,
        sReq,
        pending: true,
        clientSignature,
        clientNotSignedEvidence: false,
      });
    } else if (current.role === 'employee') {
      if (!sReq.cancellationRequiresEmployeeSignature) {
        throw new Error('Este cancelamento não exige assinatura do funcionário.');
      }
      const allowedEmpIds = getBookingEmployeeIds({
        inspection: linkedInsp,
        apt,
        sReq,
      });
      if (allowedEmpIds.length > 0 && !allowedEmpIds.includes(current.id)) {
        throw new Error('Você não faz parte da equipe designada para este atendimento.');
      }
      if (sReq.cancellationEmployeeSignature) {
        throw new Error('Você já assinou a confirmação deste cancelamento.');
      }
      const empSignature = parseCancellationSignature(
        body?.employeeSignature || body?.signature,
        current.name,
      );
      if (!empSignature) {
        throw new Error('Desenhe ou digite sua assinatura de funcionário para confirmar.');
      }
      syncPendingCancellationFields({
        inspection: linkedInsp,
        apt,
        sReq,
        pending: true,
        employeeSignature: empSignature,
      });
    } else {
      throw new Error('Apenas o cliente ou funcionário podem confirmar esta assinatura.');
    }

    const requiresEmp = Boolean(sReq.cancellationRequiresEmployeeSignature);
    const allSigned =
      Boolean(sReq.cancellationClientSignature) &&
      (!requiresEmp || Boolean(sReq.cancellationEmployeeSignature));

    if (allSigned) {
      const finalReason =
        sReq.cancellationReason &&
        !sReq.cancellationReason.includes('aguardando assinatura')
          ? sReq.cancellationReason
          : 'Cancelamento assinado e confirmado pelas partes responsáveis.';

      finalizeAdminPendingCancellation(db, {
        inspection: linkedInsp,
        apt,
        sReq,
        actorName: sReq.cancellationAdminSignature.signerName || current.name,
        finalReason,
      });

      addNotification(db, {
        userId: 'admin',
        title: 'Cancelamento Confirmado com Assinatura Final',
        message: `${current.name} assinou e concluiu o cancelamento de ${sReq.serviceName}${sReq.roomName ? ` (${sReq.roomName})` : ''}.`,
        level: 'info',
        relatedTab: 'requests',
      });

      saveDb(db);
      return { finalized: true, request: sReq };
    }

    addNotification(db, {
      userId: 'admin',
      title: 'Assinatura de Cancelamento Registrada',
      message: `${current.name} (${current.role === 'employee' ? 'Funcionário' : 'Cliente'}) assinou o cancelamento de ${sReq.serviceName}. Aguardando assinatura restante.`,
      level: 'info',
      relatedTab: 'requests',
    });

    saveDb(db);
    return { finalized: false, request: sReq };
  }

  // Administrador: Finalizar cancelamento quando cliente não assinou no app (usando provas do WhatsApp)
  const reqFinalizeNoSignMatch = path.match(
    /^\/api\/service-requests\/([^/]+)\/finalize-cancellation-without-client$/,
  );
  if (reqFinalizeNoSignMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') {
      throw new Error('Acesso restrito ao Administrador.');
    }

    const sReq = db.serviceRequests.find((r) => r.id === reqFinalizeNoSignMatch[1]);
    if (!sReq) throw new Error('Solicitação não encontrada.');
    if (!sReq.cancellationPending || !sReq.cancellationAdminSignature) {
      throw new Error(
        'Assine e envie o cancelamento antes de concluir por comprovação via WhatsApp.',
      );
    }

    const apt =
      (sReq.appointmentId
        ? db.appointments.find((a) => a.id === sReq.appointmentId)
        : undefined) ?? db.appointments.find((a) => a.serviceRequestId === sReq.id);
    const linkedInsp =
      (sReq.inspectionId
        ? db.inspections.find((i) => i.id === sReq.inspectionId)
        : undefined) ?? db.inspections.find((i) => i.serviceRequestId === sReq.id);

    const customReason =
      typeof body?.reason === 'string' && body.reason.trim()
        ? body.reason.trim()
        : 'Cancelamento concluído pelo Administrador (comprovação registrada via WhatsApp Business).';

    finalizeAdminPendingCancellation(db, {
      inspection: linkedInsp,
      apt,
      sReq,
      actorName: current.name,
      finalReason: customReason,
      clientNotSignedEvidence: true,
    });

    saveDb(db);
    return { request: sReq };
  }

  // Cliente: Cancelar solicitação agendada sem perder crédito após 20 minutos se o funcionário não assinou chegada
  const reqNoShowMatch = path.match(
    /^\/api\/service-requests\/([^/]+)\/cancel-employee-noshow$/,
  );
  if (reqNoShowMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') {
      throw new Error('Apenas o cliente titular pode assinar o cancelamento por ausência do funcionário.');
    }

    const sReq = db.serviceRequests.find((r) => r.id === reqNoShowMatch[1]);
    if (!sReq) throw new Error('Solicitação não encontrada.');
    if (sReq.clientId !== current.id) {
      throw new Error('Você não tem permissão para cancelar esta solicitação.');
    }

    const clientSig = parseCancellationSignature(body?.clientSignature, current.name);
    if (!clientSig) {
      throw new Error(
        'Desenhe ou digite sua assinatura confirmando que o funcionário não compareceu após 20 minutos do horário combinado.',
      );
    }

    const linkedApt =
      (sReq.appointmentId
        ? db.appointments.find((a) => a.id === sReq.appointmentId)
        : undefined) ?? db.appointments.find((a) => a.serviceRequestId === sReq.id);

    const res = cancelBookingByClientEmployeeNoShow(db, current, {
      sReq,
      apt: linkedApt,
      clientSignature: clientSig,
      clientNote: typeof body?.notes === 'string' ? body.notes : undefined,
    });

    saveDb(db);
    return { request: res.sReq, appointment: res.apt };
  }

  // Cliente: Adiar solicitação agendada (sem perda de crédito em nenhuma situação)
  const reqPostponeMatch = path.match(/^\/api\/service-requests\/([^/]+)\/postpone$/);
  if (reqPostponeMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') {
      throw new Error('Apenas o cliente titular pode adiar o agendamento.');
    }

    const sReq = db.serviceRequests.find((r) => r.id === reqPostponeMatch[1]);
    if (!sReq) throw new Error('Solicitação não encontrada.');
    if (sReq.clientId !== current.id) {
      throw new Error('Você não tem permissão para adiar esta solicitação.');
    }

    const linkedApt =
      (sReq.appointmentId
        ? db.appointments.find((a) => a.id === sReq.appointmentId)
        : undefined) ?? db.appointments.find((a) => a.serviceRequestId === sReq.id);

    const res = postponeScheduledBooking(db, current, {
      sReq,
      apt: linkedApt,
      notes: typeof body?.notes === 'string' ? body.notes : undefined,
    });

    saveDb(db);
    return res;
  }

  // Cliente: Renovar Agendamento quando a solicitação foi cancelada
  const reqRenewMatch = path.match(/^\/api\/service-requests\/([^/]+)\/renew$/);
  if (reqRenewMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') {
      throw new Error('Apenas o cliente titular pode renovar o agendamento.');
    }

    const sReq = db.serviceRequests.find((r) => r.id === reqRenewMatch[1]);
    if (!sReq) throw new Error('Solicitação não encontrada.');
    if (sReq.clientId !== current.id) {
      throw new Error('Você não tem permissão para renovar esta solicitação.');
    }

    const linkedApt =
      (sReq.appointmentId
        ? db.appointments.find((a) => a.id === sReq.appointmentId)
        : undefined) ?? db.appointments.find((a) => a.serviceRequestId === sReq.id);

    const res = renewCancelledBooking(db, current, {
      sReq,
      apt: linkedApt,
      notes: typeof body?.notes === 'string' ? body.notes : undefined,
    });

    saveDb(db);
    return { request: res.request, sourceRequest: res.sourceRequest };
  }

  // Admin: Registrar Material (desconta 1º Cofre do Cliente, 2º Cofre Cashback, 3º Parcelamento)
  if (path === '/api/admin/material-expenses' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const clientId = typeof body?.clientId === 'string' ? body.clientId : '';
    const client = db.users.find((u) => u.id === clientId && u.role === 'client');
    if (!client) throw new Error('Cliente não encontrado.');

    const description = typeof body?.description === 'string' ? body.description.trim() : '';
    const totalAmount = Number(body?.totalAmount ?? 0);
    if (!description || !Number.isFinite(totalAmount) || totalAmount <= 0) {
      throw new Error('Informe descrição e valor válido do material.');
    }

    const allowExtraInstallments = Boolean(body?.allowExtraInstallments);
    const openCarne = getClientCarneInstallments(db, client.id).filter(
      (i) => i.status !== 'Pago',
    );
    const maxDefault = openCarne.length > 0 ? openCarne.length : (client.fidelityMonths ?? 6);
    const requestedRaw = Math.max(1, Math.round(Number(body?.installments ?? 1)));
    const requestedInstallments = allowExtraInstallments
      ? Math.min(24, requestedRaw)
      : Math.min(maxDefault, requestedRaw);

    const matId = randomId('mat');
    const deductRes = deductFromVaultsInOrder(client, totalAmount, description, matId);
    const remainingAmount = deductRes.remainingAmount;
    const installments = remainingAmount > 0 ? requestedInstallments : 1;
    const installmentAmount =
      remainingAmount > 0 ? Number((remainingAmount / installments).toFixed(2)) : 0;

    let status: 'Coberto pelo Cofre' | 'Aguardando Parcelamento' | 'Parcelado' = 'Coberto pelo Cofre';
    if (remainingAmount > 0) {
      if (body?.parcelNow !== false && (openCarne.length > 0 || allowExtraInstallments)) {
        // Lança parcelas diretamente nas faturas futuras em aberto (+ avulsos se liberado)
        let distributed = 0;
        const basePart = Number((remainingAmount / installments).toFixed(2));
        const allClientInvs = db.invoices
          .filter((i) => i.clientId === client.id)
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
        let lastDueIso =
          allClientInvs[allClientInvs.length - 1]?.dueDate || formatIsoDateLocal(new Date());

        for (let idx = 0; idx < installments; idx += 1) {
          const partAmount =
            idx === installments - 1
              ? Number((remainingAmount - distributed).toFixed(2))
              : basePart;
          distributed = Number((distributed + partAmount).toFixed(2));

          if (idx < openCarne.length) {
            const targetInv = openCarne[idx];
            targetInv.extraMaterialAmount = Number(
              ((targetInv.extraMaterialAmount ?? 0) + partAmount).toFixed(2),
            );
            targetInv.totalAmount = Number(
              (targetInv.baseMonthly + targetInv.extraMaterialAmount).toFixed(2),
            );
            targetInv.materialBreakdown = [
              ...(targetInv.materialBreakdown ?? []),
              {
                expenseId: matId,
                description: `${description} (${idx + 1}/${installments})`,
                amount: partAmount,
              },
            ];
            targetInv.pixCode = buildSimulatedPixCode(
              targetInv.id,
              client.name,
              targetInv.totalAmount,
            );
          } else if (allowExtraInstallments) {
            lastDueIso = addDaysIso(lastDueIso, 30);
            const avulsoId = randomId('inv');
            const avulsoInv: Invoice = {
              id: avulsoId,
              clientId: client.id,
              clientName: client.name,
              referenceMonth: lastDueIso.slice(0, 7),
              description: `Boleto Avulso Material (${idx + 1}/${installments}) — ${description}`,
              baseMonthly: 0,
              cashbackCredited: false,
              creditsGrantedForInvoice: true,
              extraMaterialAmount: partAmount,
              totalAmount: partAmount,
              dueDate: lastDueIso,
              isCarneInstallment: false,
              isAvulsoMaterial: true,
              materialBreakdown: [
                {
                  expenseId: matId,
                  description: `${description} (${idx + 1}/${installments})`,
                  amount: partAmount,
                },
              ],
              barcode: `23793.38128 60082.${Math.floor(100000 + Math.random() * 899999)} 98000.063309 1 9999${String(Math.round(partAmount * 100)).padStart(10, '0')}`,
              paymentLink: `https://pagamentos.fabikpremium.com.br/fatura/${avulsoId}`,
              pixCode: buildSimulatedPixCode(avulsoId, client.name, partAmount),
              status: 'Em Aberto',
              createdAt: new Date().toISOString(),
            };
            db.invoices.push(avulsoInv);
          }
        }
        status = 'Parcelado';
      } else {
        status = 'Aguardando Parcelamento';
      }
    }

    const expense: MaterialExpense = {
      id: matId,
      clientId: client.id,
      clientName: client.name,
      description,
      totalAmount: Number(totalAmount.toFixed(2)),
      cashbackDeducted: deductRes.cashbackDeducted,
      clientVaultDeducted: deductRes.clientVaultDeducted,
      bonusVaultDeducted: deductRes.bonusVaultDeducted,
      remainingAmount,
      installments,
      installmentAmount,
      status,
      extraInstallmentsAllowed: allowExtraInstallments,
      createdAt: new Date().toISOString(),
    };

    db.materialExpenses.unshift(expense);

    addNotification(db, {
      userId: client.id,
      title: 'Registro de Material Aplicado',
      message:
        remainingAmount > 0
          ? `Material "${description}" (R$ ${totalAmount.toFixed(2)}): abatidos R$ ${deductRes.clientVaultDeducted.toFixed(2)} do Cofre do Cliente e R$ ${deductRes.bonusVaultDeducted.toFixed(2)} do Cofre Cashback. Restante R$ ${remainingAmount.toFixed(2)} em ${installments}x de R$ ${installmentAmount.toFixed(2)}.`
          : `Material "${description}" (R$ ${totalAmount.toFixed(2)}) coberto pelos cofres (R$ ${deductRes.clientVaultDeducted.toFixed(2)} Cofre Cliente + R$ ${deductRes.bonusVaultDeducted.toFixed(2)} Cofre Bônus).`,
      level: 'info',
      relatedTab: 'invoices',
    });

    saveDb(db);
    return { expense, updatedClient: sanitizeUser(client) };
  }

  // Admin: Lançar Fatura
  if (path === '/api/admin/invoices' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const clientId = typeof body?.clientId === 'string' ? body.clientId : '';
    const client = db.users.find((u) => u.id === clientId && u.role === 'client');
    if (!client) throw new Error('Cliente não encontrado.');

    const referenceMonth =
      typeof body?.referenceMonth === 'string' ? body.referenceMonth.trim() : '';
    const description =
      typeof body?.description === 'string'
        ? body.description.trim()
        : 'Mensalidade Fabik Premium';
    const rawBaseMonthly = Number(body?.baseMonthly ?? client.monthlyPrice ?? 0);
    const shouldApplyPromo = Boolean(body?.applyPromoDiscount);
    const clientPromo = client.promoDiscountConfig
      ? clonePromoDiscount(client.promoDiscountConfig)
      : null;
    const prevPromoCount =
      client.promoInvoicesAppliedCount ?? (client.firstMonthDiscountApplied ? 1 : 0);
    const nextPromoIdx = prevPromoCount + 1;

    let baseMonthly = rawBaseMonthly;
    let originalMonthlyPrice: number | undefined;
    let discountAmount = Number(body?.discountAmount ?? 0);
    let isPromoInvoice = false;

    if (
      shouldApplyPromo &&
      clientPromo &&
      nextPromoIdx <= clientPromo.durationMonths &&
      client.monthlyPrice > 0
    ) {
      const calc = calculateMonthDiscountedPrice(
        client.monthlyPrice,
        nextPromoIdx,
        clientPromo,
      );
      if (calc.hasDiscount) {
        originalMonthlyPrice = client.monthlyPrice;
        discountAmount = calc.discountAmount;
        if (body?.baseMonthly === undefined) {
          baseMonthly = calc.finalPrice;
        }
        isPromoInvoice = true;
        client.promoInvoicesAppliedCount = nextPromoIdx;
      }
    }

    const extraMaterialAmount = Number(body?.extraMaterialAmount ?? 0);
    const totalAmount = Number((baseMonthly + extraMaterialAmount).toFixed(2));
    const dueDate = typeof body?.dueDate === 'string' ? body.dueDate : '';
    const barcode =
      typeof body?.barcode === 'string' && body.barcode.trim()
        ? body.barcode.trim()
        : `23793.38128 60082.${Math.floor(100000 + Math.random() * 899999)} 98000.063309 1 9999${String(Math.round(totalAmount * 100)).padStart(10, '0')}`;
    const rawLink = typeof body?.paymentLink === 'string' ? body.paymentLink.trim() : '';
    const paymentLink =
      rawLink && isValidHttpUrl(rawLink)
        ? rawLink
        : `https://pagamentos.fabikpremium.com.br/fatura/${randomId('pag')}`;

    if (!referenceMonth || !dueDate || totalAmount < 0) {
      throw new Error('Informe mês de referência, vencimento e valor válido.');
    }

    const invoice: Invoice = {
      id: randomId('inv'),
      clientId: client.id,
      clientName: client.name,
      referenceMonth,
      description,
      baseMonthly: Number(baseMonthly.toFixed(2)),
      ...(originalMonthlyPrice !== undefined
        ? {
            originalMonthlyPrice: Number(originalMonthlyPrice.toFixed(2)),
            discountAmount: Number(discountAmount.toFixed(2)),
            isFirstMonthDiscount: isPromoInvoice,
          }
        : {}),
      cashbackCredited: false,
      creditsGrantedForInvoice: false,
      extraMaterialAmount: Number(extraMaterialAmount.toFixed(2)),
      totalAmount,
      dueDate,
      barcode,
      paymentLink,
      status: 'Em Aberto',
      createdAt: new Date().toISOString(),
    };

    db.invoices.unshift(invoice);

    addNotification(db, {
      userId: client.id,
      title: `Nova Fatura Disponível (${referenceMonth})`,
      message: `Fatura no valor de R$ ${totalAmount.toFixed(2)} com vencimento em ${dueDate.split('-').reverse().join('/')}. Ao pagar, seus créditos mensais são renovados para o limite do plano (sem acúmulo).`,
      level: 'info',
      relatedTab: 'invoices',
    });

    saveDb(db);
    return invoice;
  }

  // Helper para atualização de status de fatura (usado por Admin e Pix Simulado 5s)
  const applyInvoiceStatusChange = (inv: Invoice, status: InvoiceStatus) => {
    inv.status = status;
    const client = db.users.find((u) => u.id === inv.clientId && u.role === 'client');

    if (status === 'Pago') {
      inv.paidAt = new Date().toISOString();
      if (client && client.planTier) {
        const limits = getPlanLimits(client.planTier, db.planPricingConfig);

        // Gatilho de Crédito nos Cofres: entra no exato momento que a fatura muda para 'Pago'
        if (!inv.isAvulsoMaterial) {
          creditVaultsForPaidInvoice(db, client, inv);
        }

        // Regra de Créditos NÃO Acumulativos:
        // Se cliente possui carnê, syncClientCycleAndCredits só libera/reseta na virada do ciclo vigente
        // (pagar parcelas futuras adiantadas NÃO acumula nem antecipa créditos extras)
        const hasCarne = getClientCarneInstallments(db, client.id).length > 0;
        if (hasCarne) {
          syncClientCycleAndCredits(db, client);
        } else {
          client.creditsActive = true;
          if (!inv.creditsGrantedForInvoice) {
            client.servicesLimitMonth = limits.servicesLimit;
            client.emergenciesLimitMonth = limits.emergenciesLimit;
            client.servicesUsedMonth = 0;
            client.emergenciesUsedMonth = 0;
            client.currentCycleMonth = inv.referenceMonth;
            inv.creditsGrantedForInvoice = true;
          }
        }

        addNotification(db, {
          userId: client.id,
          title: `Pagamento Confirmado (${inv.referenceMonth})`,
          message:
            client.planModality === 'Plus Cashback' && !inv.isAvulsoMaterial
              ? `Pagamento confirmado! Seu aporte e bônus (+50%) foram creditados nos cofres separados e o ciclo de créditos não acumulativos foi atualizado.`
              : `Pagamento confirmado! Seu plano e ciclo de ${limits.servicesLimit} créditos mensais (não acumulativos) foram atualizados.`,
          level: 'info',
          relatedTab: 'plan',
        });
      }
    } else {
      inv.paidAt = undefined;
      if (client) {
        const hasCarne = getClientCarneInstallments(db, client.id).length > 0;
        if (hasCarne) {
          syncClientCycleAndCredits(db, client);
        } else {
          const hasAnotherPaid = db.invoices.some(
            (other) =>
              other.id !== inv.id &&
              other.clientId === client.id &&
              other.status === 'Pago',
          );
          if (!hasAnotherPaid) {
            client.creditsActive = false;
          }
        }
      }
    }
    return client;
  };

  // Admin: Alterar status da fatura (Pagamento libera cofres e atualiza ciclo não acumulativo)
  const invStatusMatch = path.match(/^\/api\/admin\/invoices\/([^/]+)\/status$/);
  if (invStatusMatch && upperMethod === 'PATCH') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const inv = db.invoices.find((i) => i.id === invStatusMatch[1]);
    if (!inv) throw new Error('Fatura não encontrada.');
    const status = body?.status;
    if (status !== 'Em Aberto' && status !== 'Pago' && status !== 'Vencido') {
      throw new Error('Status de fatura inválido.');
    }
    applyInvoiceStatusChange(inv, status as InvoiceStatus);
    saveDb(db);
    return inv;
  }

  // Admin: Editar data de vencimento de qualquer parcela em aberto/vencida
  const invDueMatch = path.match(/^\/api\/admin\/invoices\/([^/]+)\/due-date$/);
  if (invDueMatch && upperMethod === 'PATCH') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const inv = db.invoices.find((i) => i.id === invDueMatch[1]);
    if (!inv) throw new Error('Fatura não encontrada.');
    if (inv.status === 'Pago') {
      throw new Error('Não é possível alterar o vencimento de uma parcela já paga.');
    }
    const dueDate = typeof body?.dueDate === 'string' ? body.dueDate.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      throw new Error('Informe uma data de vencimento válida (AAAA-MM-DD).');
    }
    inv.dueDate = dueDate;
    inv.referenceMonth = dueDate.slice(0, 7);
    const todayIso = formatIsoDateLocal(new Date());
    if (dueDate >= todayIso && inv.status === 'Vencido') {
      inv.status = 'Em Aberto';
    }
    const client = db.users.find((u) => u.id === inv.clientId && u.role === 'client');
    if (client) {
      syncClientCycleAndCredits(db, client);
    }
    saveDb(db);
    return inv;
  }

  // Pix Simulado (Admin ou Cliente titular): Gerar código Pix Copia e Cola
  const invPixGenMatch = path.match(/^\/api\/invoices\/([^/]+)\/pix-code$/);
  if (invPixGenMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    const inv = db.invoices.find((i) => i.id === invPixGenMatch[1]);
    if (!inv) throw new Error('Parcela/fatura não encontrada.');
    if (current.role !== 'admin' && inv.clientId !== current.id) {
      throw new Error('Sem permissão para gerar Pix desta fatura.');
    }
    if (inv.status === 'Pago') {
      throw new Error('Esta fatura já consta como paga.');
    }
    const pixCode = buildSimulatedPixCode(inv.id, inv.clientName, inv.totalAmount);
    inv.pixCode = pixCode;
    inv.pixGeneratedAt = new Date().toISOString();
    saveDb(db);
    return { invoice: inv, pixCode, amount: inv.totalAmount };
  }

  // Pix Simulado (Admin ou Cliente titular): Confirmar compensação do Pix após 5 segundos
  const invPixConfirmMatch = path.match(/^\/api\/invoices\/([^/]+)\/pix-confirm$/);
  if (invPixConfirmMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    const inv = db.invoices.find((i) => i.id === invPixConfirmMatch[1]);
    if (!inv) throw new Error('Parcela/fatura não encontrada.');
    if (current.role !== 'admin' && inv.clientId !== current.id) {
      throw new Error('Sem permissão para confirmar Pix desta fatura.');
    }
    const client = applyInvoiceStatusChange(inv, 'Pago');
    saveDb(db);
    return { invoice: inv, client: client ? sanitizeUser(client) : null };
  }

  // Catálogo de Materiais (Leitura e Admin CRUD + Categorias + Reordenação)
  if (path === '/api/material-catalog' && upperMethod === 'GET') {
    await getCurrentUserOrThrow(db);
    return db.materialCatalog ?? buildInitialMaterialCatalog();
  }

  if (path === '/api/admin/material-categories' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!name) throw new Error('Informe o nome da categoria.');
    if (!Array.isArray(db.materialCategories) || db.materialCategories.length === 0) {
      db.materialCategories = [...DEFAULT_MATERIAL_CATEGORIES];
    }
    if (!db.materialCategories.some((c) => c.toLowerCase() === name.toLowerCase())) {
      db.materialCategories.push(name);
      saveDb(db);
    }
    return db.materialCategories;
  }

  const matCatRenameCategoryMatch = path.match(/^\/api\/admin\/material-categories\/([^/]+)$/);
  if (matCatRenameCategoryMatch && upperMethod === 'PUT') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    const oldName = decodeURIComponent(matCatRenameCategoryMatch[1]);
    const newName = typeof body?.newName === 'string' ? body.newName.trim() : '';
    if (!newName) throw new Error('Informe o novo nome da categoria.');
    if (!Array.isArray(db.materialCategories) || db.materialCategories.length === 0) {
      db.materialCategories = [...DEFAULT_MATERIAL_CATEGORIES];
    }
    db.materialCategories = Array.from(
      new Set(db.materialCategories.map((c) => (c === oldName ? newName : c))),
    );
    if (!db.materialCategories.includes(newName)) {
      db.materialCategories.push(newName);
    }
    if (Array.isArray(db.materialCatalog)) {
      db.materialCatalog = db.materialCatalog.map((m) =>
        m.category === oldName ? { ...m, category: newName } : m,
      );
    }
    saveDb(db);
    return db.materialCategories;
  }

  const matCatDeleteCategoryMatch = path.match(/^\/api\/admin\/material-categories\/([^/]+)$/);
  if (matCatDeleteCategoryMatch && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    const targetName = decodeURIComponent(matCatDeleteCategoryMatch[1]);
    if (targetName.toLowerCase() === 'geral') {
      throw new Error('A categoria padrão "Geral" não pode ser removida.');
    }
    db.materialCategories = (db.materialCategories ?? DEFAULT_MATERIAL_CATEGORIES).filter(
      (c) => c !== targetName,
    );
    if (Array.isArray(db.materialCatalog)) {
      db.materialCatalog = db.materialCatalog.map((m) =>
        m.category === targetName ? { ...m, category: 'Geral' } : m,
      );
    }
    saveDb(db);
    return db.materialCategories;
  }

  if (path === '/api/admin/material-catalog/reorder' && upperMethod === 'PUT') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    if (!Array.isArray(db.materialCatalog)) {
      db.materialCatalog = buildInitialMaterialCatalog();
    }
    const orderedIds = Array.isArray(body?.orderedIds)
      ? (body.orderedIds as unknown[]).filter((x): x is string => typeof x === 'string')
      : [];
    if (orderedIds.length > 0) {
      const byId = new Map(db.materialCatalog.map((m) => [m.id, m]));
      const reordered: MaterialCatalogItem[] = [];
      for (const id of orderedIds) {
        const found = byId.get(id);
        if (found) {
          reordered.push(found);
          byId.delete(id);
        }
      }
      for (const rest of byId.values()) {
        reordered.push(rest);
      }
      db.materialCatalog = reordered;
    }
    if (typeof body?.moveItemId === 'string' && typeof body?.newCategory === 'string') {
      const targetCat = body.newCategory.trim() || 'Geral';
      const item = db.materialCatalog.find((m) => m.id === body.moveItemId);
      if (item) {
        item.category = targetCat;
      }
      if (!Array.isArray(db.materialCategories)) {
        db.materialCategories = [...DEFAULT_MATERIAL_CATEGORIES];
      }
      if (!db.materialCategories.includes(targetCat)) {
        db.materialCategories.push(targetCat);
      }
    }
    saveDb(db);
    return db.materialCatalog;
  }

  if (path === '/api/admin/material-catalog' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const unit = typeof body?.unit === 'string' && body.unit.trim() ? body.unit.trim() : 'un';
    const quantity =
      body?.quantity !== undefined && Number.isFinite(Number(body.quantity))
        ? Math.max(0.01, Number(Number(body.quantity).toFixed(2)))
        : 1;
    const unitPrice = Number(body?.unitPrice ?? 0);
    const category =
      typeof body?.category === 'string' && body.category.trim()
        ? body.category.trim()
        : 'Geral';

    if (!name || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      throw new Error('Informe nome e valor unitário válido do material.');
    }
    if (!Array.isArray(db.materialCatalog)) {
      db.materialCatalog = buildInitialMaterialCatalog();
    }
    if (!Array.isArray(db.materialCategories)) {
      db.materialCategories = [...DEFAULT_MATERIAL_CATEGORIES];
    }
    if (!db.materialCategories.includes(category)) {
      db.materialCategories.push(category);
    }
    const item: MaterialCatalogItem = {
      id: randomId('mcat'),
      name,
      unit,
      quantity,
      unitPrice: Number(unitPrice.toFixed(2)),
      category,
    };
    db.materialCatalog.unshift(item);
    saveDb(db);
    return item;
  }

  const matCatUpdateMatch = path.match(/^\/api\/admin\/material-catalog\/([^/]+)$/);
  if (matCatUpdateMatch && upperMethod === 'PUT') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    if (!Array.isArray(db.materialCatalog)) {
      db.materialCatalog = buildInitialMaterialCatalog();
    }
    const mat = db.materialCatalog.find((m) => m.id === matCatUpdateMatch[1]);
    if (!mat) throw new Error('Material não encontrado no catálogo.');
    const name = typeof body?.name === 'string' ? body.name.trim() : mat.name;
    const unit =
      typeof body?.unit === 'string' && body.unit.trim() ? body.unit.trim() : mat.unit;
    const quantity =
      body?.quantity !== undefined && Number.isFinite(Number(body.quantity))
        ? Math.max(0.01, Number(Number(body.quantity).toFixed(2)))
        : (mat.quantity ?? 1);
    const unitPrice =
      body?.unitPrice !== undefined ? Number(body.unitPrice) : mat.unitPrice;
    const category =
      typeof body?.category === 'string' && body.category.trim()
        ? body.category.trim()
        : mat.category;

    if (!name || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      throw new Error('Informe nome e valor unitário válido do material.');
    }
    if (!Array.isArray(db.materialCategories)) {
      db.materialCategories = [...DEFAULT_MATERIAL_CATEGORIES];
    }
    if (!db.materialCategories.includes(category)) {
      db.materialCategories.push(category);
    }

    mat.name = name;
    mat.unit = unit;
    mat.quantity = quantity;
    mat.unitPrice = Number(unitPrice.toFixed(2));
    mat.category = category;
    saveDb(db);
    return mat;
  }

  const matCatDeleteMatch = path.match(/^\/api\/admin\/material-catalog\/([^/]+)$/);
  if (matCatDeleteMatch && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    db.materialCatalog = (db.materialCatalog ?? []).filter((m) => m.id !== matCatDeleteMatch[1]);
    saveDb(db);
    return { ok: true };
  }

  // Somente Administrador altera/adiciona catálogo; funcionário envia mensagem ao suporte
  if (path === '/api/employee/material-catalog' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') {
      throw new Error(
        'Somente o Administrador pode cadastrar ou alterar materiais. Envie uma mensagem para o suporte se precisar de inclusão ou ajuste.',
      );
    }
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const unit = typeof body?.unit === 'string' && body.unit.trim() ? body.unit.trim() : 'un';
    const quantity =
      body?.quantity !== undefined && Number.isFinite(Number(body.quantity))
        ? Math.max(0.01, Number(Number(body.quantity).toFixed(2)))
        : 1;
    const unitPrice = Number(body?.unitPrice ?? 0);
    const category =
      typeof body?.category === 'string' && body.category.trim()
        ? body.category.trim()
        : 'Geral';

    if (!name || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      throw new Error('Informe nome e valor unitário válido do material.');
    }
    if (!Array.isArray(db.materialCatalog)) {
      db.materialCatalog = buildInitialMaterialCatalog();
    }
    if (!Array.isArray(db.materialCategories)) {
      db.materialCategories = [...DEFAULT_MATERIAL_CATEGORIES];
    }
    if (!db.materialCategories.includes(category)) {
      db.materialCategories.push(category);
    }
    const item: MaterialCatalogItem = {
      id: randomId('mcat'),
      name,
      unit,
      quantity,
      unitPrice: Number(unitPrice.toFixed(2)),
      category,
    };
    db.materialCatalog.unshift(item);
    saveDb(db);
    return item;
  }

  // Funcionário: Enviar mensagem para o Suporte / Administrador solicitando ajuste de material ou ferramenta
  if (path === '/api/employee/support-message' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'employee' && current.role !== 'admin') {
      throw new Error('Acesso restrito.');
    }
    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    const subject =
      typeof body?.subject === 'string' && body.subject.trim()
        ? body.subject.trim()
        : 'Solicitação de ajuste no Almoxarifado';
    if (!message) {
      throw new Error('Digite a mensagem para enviar ao suporte.');
    }
    addNotification(db, {
      userId: 'admin',
      title: `Suporte Equipe · ${current.name}`,
      message: `${subject}: ${message}`,
      level: 'warning',
      relatedTab: 'materials',
    });
    saveDb(db);
    return { ok: true };
  }

  // Catálogo de Ferramentas (Somente Admin e Funcionário - Cliente NUNCA tem acesso)
  if (path === '/api/tool-catalog' && upperMethod === 'GET') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin' && current.role !== 'employee') {
      throw new Error('Acesso restrito ao Administrador e equipe técnica.');
    }
    return db.toolCatalog ?? buildInitialToolCatalog();
  }

  if (path === '/api/admin/tool-categories' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!name) throw new Error('Informe o nome da categoria de ferramentas.');
    if (!Array.isArray(db.toolCategories) || db.toolCategories.length === 0) {
      db.toolCategories = [...DEFAULT_TOOL_CATEGORIES];
    }
    if (!db.toolCategories.some((c) => c.toLowerCase() === name.toLowerCase())) {
      db.toolCategories.push(name);
      saveDb(db);
    }
    return db.toolCategories;
  }

  const toolCatRenameCategoryMatch = path.match(/^\/api\/admin\/tool-categories\/([^/]+)$/);
  if (toolCatRenameCategoryMatch && upperMethod === 'PUT') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    const oldName = decodeURIComponent(toolCatRenameCategoryMatch[1]);
    const newName = typeof body?.newName === 'string' ? body.newName.trim() : '';
    if (!newName) throw new Error('Informe o novo nome da categoria/catálogo.');
    if (!Array.isArray(db.toolCategories) || db.toolCategories.length === 0) {
      db.toolCategories = [...DEFAULT_TOOL_CATEGORIES];
    }
    db.toolCategories = Array.from(
      new Set(db.toolCategories.map((c) => (c === oldName ? newName : c))),
    );
    if (!db.toolCategories.includes(newName)) {
      db.toolCategories.push(newName);
    }
    if (Array.isArray(db.toolCatalog)) {
      db.toolCatalog = db.toolCatalog.map((t) =>
        t.category === oldName ? { ...t, category: newName } : t,
      );
    }
    saveDb(db);
    return db.toolCategories;
  }

  const toolCatDeleteCategoryMatch = path.match(/^\/api\/admin\/tool-categories\/([^/]+)$/);
  if (toolCatDeleteCategoryMatch && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    const targetName = decodeURIComponent(toolCatDeleteCategoryMatch[1]);
    if (targetName.toLowerCase() === 'geral') {
      throw new Error('A categoria padrão "Geral" não pode ser removida.');
    }
    db.toolCategories = (db.toolCategories ?? DEFAULT_TOOL_CATEGORIES).filter(
      (c) => c !== targetName,
    );
    if (Array.isArray(db.toolCatalog)) {
      db.toolCatalog = db.toolCatalog.map((t) =>
        t.category === targetName ? { ...t, category: 'Geral' } : t,
      );
    }
    saveDb(db);
    return db.toolCategories;
  }

  if (path === '/api/admin/tool-catalog/reorder' && upperMethod === 'PUT') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    if (!Array.isArray(db.toolCatalog)) {
      db.toolCatalog = buildInitialToolCatalog();
    }
    const orderedIds = Array.isArray(body?.orderedIds)
      ? (body.orderedIds as unknown[]).filter((x): x is string => typeof x === 'string')
      : [];
    if (orderedIds.length > 0) {
      const byId = new Map(db.toolCatalog.map((t) => [t.id, t]));
      const reordered: ToolCatalogItem[] = [];
      for (const id of orderedIds) {
        const found = byId.get(id);
        if (found) {
          reordered.push(found);
          byId.delete(id);
        }
      }
      for (const rest of byId.values()) {
        reordered.push(rest);
      }
      db.toolCatalog = reordered;
    }
    if (typeof body?.moveItemId === 'string' && typeof body?.newCategory === 'string') {
      const targetCat = body.newCategory.trim() || 'Geral';
      const item = db.toolCatalog.find((t) => t.id === body.moveItemId);
      if (item) {
        item.category = targetCat;
      }
      if (!Array.isArray(db.toolCategories)) {
        db.toolCategories = [...DEFAULT_TOOL_CATEGORIES];
      }
      if (!db.toolCategories.includes(targetCat)) {
        db.toolCategories.push(targetCat);
      }
    }
    saveDb(db);
    return db.toolCatalog;
  }

  if (path === '/api/admin/tool-catalog' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const unit = typeof body?.unit === 'string' && body.unit.trim() ? body.unit.trim() : 'un';
    const quantity =
      body?.quantity !== undefined && Number.isFinite(Number(body.quantity))
        ? Math.max(1, Math.round(Number(body.quantity)))
        : 1;
    const unitPrice = Number(body?.unitPrice ?? 0);
    const category =
      typeof body?.category === 'string' && body.category.trim()
        ? body.category.trim()
        : 'Geral';
    const patrimonyCode =
      typeof body?.patrimonyCode === 'string' && body.patrimonyCode.trim()
        ? body.patrimonyCode.trim()
        : undefined;

    if (!name || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      throw new Error('Informe nome e valor unitário válido da ferramenta.');
    }
    if (!Array.isArray(db.toolCatalog)) {
      db.toolCatalog = buildInitialToolCatalog();
    }
    if (!Array.isArray(db.toolCategories)) {
      db.toolCategories = [...DEFAULT_TOOL_CATEGORIES];
    }
    if (!db.toolCategories.includes(category)) {
      db.toolCategories.push(category);
    }
    const itemKind: ToolItemKind =
      body?.itemKind === 'descartavel' ? 'descartavel' : 'retornavel';
    const item: ToolCatalogItem = {
      id: randomId('tcat'),
      name,
      unit,
      quantity,
      unitPrice: Number(unitPrice.toFixed(2)),
      category,
      itemKind,
      patrimonyCode,
    };
    db.toolCatalog.unshift(item);
    saveDb(db);
    return item;
  }

  const toolCatUpdateMatch = path.match(/^\/api\/admin\/tool-catalog\/([^/]+)$/);
  if (toolCatUpdateMatch && upperMethod === 'PUT') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    if (!Array.isArray(db.toolCatalog)) {
      db.toolCatalog = buildInitialToolCatalog();
    }
    const tool = db.toolCatalog.find((t) => t.id === toolCatUpdateMatch[1]);
    if (!tool) throw new Error('Ferramenta não encontrada no catálogo.');

    const itemKind: ToolItemKind =
      body?.itemKind === 'descartavel'
        ? 'descartavel'
        : body?.itemKind === 'retornavel'
          ? 'retornavel'
          : (tool.itemKind ?? 'retornavel');

    const name = typeof body?.name === 'string' ? body.name.trim() : tool.name;
    const unit =
      typeof body?.unit === 'string' && body.unit.trim() ? body.unit.trim() : tool.unit;
    const minQty = itemKind === 'descartavel' ? 0 : 1;
    const quantity =
      body?.quantity !== undefined && Number.isFinite(Number(body.quantity))
        ? Math.max(minQty, Math.round(Number(body.quantity)))
        : tool.quantity;
    const unitPrice =
      body?.unitPrice !== undefined ? Number(body.unitPrice) : tool.unitPrice;
    const category =
      typeof body?.category === 'string' && body.category.trim()
        ? body.category.trim()
        : tool.category;
    const patrimonyCode =
      body?.patrimonyCode !== undefined
        ? typeof body.patrimonyCode === 'string' && body.patrimonyCode.trim()
          ? body.patrimonyCode.trim()
          : undefined
        : tool.patrimonyCode;

    if (!name || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      throw new Error('Informe nome e valor unitário válido da ferramenta.');
    }

    const reservedMap = getReservedToolQuantities(db.toolNotes ?? []);
    const checkedOutQty = reservedMap.get(tool.id) ?? 0;
    if (quantity < checkedOutQty) {
      throw new Error(
        `Existem ${checkedOutQty} unidade(s) desta ferramenta em posse de funcionários ou aguardando assinatura no momento. Não é possível reduzir o estoque abaixo de ${checkedOutQty}.`,
      );
    }

    if (!Array.isArray(db.toolCategories)) {
      db.toolCategories = [...DEFAULT_TOOL_CATEGORIES];
    }
    if (!db.toolCategories.includes(category)) {
      db.toolCategories.push(category);
    }

    tool.name = name;
    tool.unit = unit;
    tool.quantity = quantity;
    tool.unitPrice = Number(unitPrice.toFixed(2));
    tool.category = category;
    tool.itemKind = itemKind;
    tool.patrimonyCode = patrimonyCode;
    saveDb(db);
    return tool;
  }

  const toolCatDeleteMatch = path.match(/^\/api\/admin\/tool-catalog\/([^/]+)$/);
  if (toolCatDeleteMatch && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    const reservedMap = getReservedToolQuantities(db.toolNotes ?? []);
    const checkedOutQty = reservedMap.get(toolCatDeleteMatch[1]) ?? 0;
    if (checkedOutQty > 0) {
      throw new Error(
        'Não é possível excluir esta ferramenta enquanto houver unidades em posse de funcionário ou aguardando assinatura.',
      );
    }
    db.toolCatalog = (db.toolCatalog ?? []).filter((t) => t.id !== toolCatDeleteMatch[1]);
    saveDb(db);
    return { ok: true };
  }

  // Notas de Ferramentas (Retirada e Devolução: Funcionário <-> Almoxarifado/Admin)
  if (path === '/api/tool-notes' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin' && current.role !== 'employee') {
      throw new Error('Acesso restrito ao Administrador e funcionários.');
    }

    const targetEmployeeId =
      current.role === 'employee'
        ? current.id
        : typeof body?.employeeId === 'string' && body.employeeId.trim()
          ? body.employeeId.trim()
          : '';
    const employee = db.users.find(
      (u) => u.id === targetEmployeeId && u.role === 'employee',
    );
    if (!employee) {
      throw new Error('Selecione um funcionário válido para a nota de ferramentas.');
    }

    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length === 0) {
      throw new Error('Selecione ao menos uma ferramenta e informe a quantidade.');
    }

    if (!Array.isArray(db.toolCatalog)) {
      db.toolCatalog = buildInitialToolCatalog();
    }
    if (!Array.isArray(db.toolNotes)) {
      db.toolNotes = [];
    }

    const reservedMap = getReservedToolQuantities(db.toolNotes);
    const items: ToolNoteItem[] = [];

    for (const raw of rawItems as Array<Record<string, unknown>>) {
      const toolId = typeof raw.toolId === 'string' ? raw.toolId : '';
      const qty = Math.max(1, Math.round(Number(raw.quantity ?? 0)));
      const tool = db.toolCatalog.find((t) => t.id === toolId);
      if (!tool) {
        throw new Error('Uma das ferramentas selecionadas não foi encontrada no almoxarifado.');
      }
      const inUse = reservedMap.get(tool.id) ?? 0;
      const available = Math.max(0, tool.quantity - inUse);
      if (qty > available) {
        throw new Error(
          `Quantidade indisponível para "${tool.name}". Disponível no almoxarifado: ${available} ${tool.unit}.`,
        );
      }
      reservedMap.set(tool.id, inUse + qty);
      items.push({
        toolId: tool.id,
        name: tool.name,
        unit: tool.unit,
        quantity: qty,
        unitPrice: tool.unitPrice,
        itemKind: tool.itemKind ?? 'retornavel',
        patrimonyCode: tool.patrimonyCode,
      });
    }

    const primarySig = parseCancellationSignature(body?.signature, current.name);
    if (!primarySig) {
      throw new Error('Assinatura digital obrigatória para registrar a retirada de ferramentas.');
    }
    const counterSig = body?.counterSignature
      ? parseCancellationSignature(
          body.counterSignature,
          current.role === 'employee' ? 'Almoxarifado / Administrador' : employee.name,
        )
      : null;

    const nowIso = new Date().toISOString();
    const nextNum = db.toolNotes.length + 1;
    const noteNumber = `FER-${new Date().getFullYear()}-${String(nextNum).padStart(4, '0')}`;

    const employeeSig =
      current.role === 'employee' ? primarySig : counterSig;
    const adminSig =
      current.role === 'admin' ? primarySig : counterSig;
    const bothSigned = Boolean(employeeSig && adminSig);

    const totalAmount = Number(
      items.reduce((acc, it) => acc + Number(it.quantity || 0) * Number(it.unitPrice || 0), 0).toFixed(2),
    );
    const hasReturnable = items.some((i) => i.itemKind !== 'descartavel');
    const initialDecision: ToolFinancialDecision = hasReturnable
      ? 'must_return'
      : 'pending_admin';

    const note: ToolNote = {
      id: randomId('tnote'),
      noteNumber,
      employeeId: employee.id,
      employeeName: employee.name,
      items,
      totalAmount,
      notes: typeof body?.notes === 'string' && body.notes.trim() ? body.notes.trim() : undefined,
      status: 'Aguardando Assinatura (Retirada)',
      checkoutRequestedAt: nowIso,
      employeeCheckoutSignature: employeeSig,
      adminCheckoutSignature: adminSig,
      financialDecision: initialDecision,
      chargedAmount: totalAmount,
      usageScope: 'Uso Geral',
      createdByRole: current.role,
      createdByName: current.name,
      createdAt: nowIso,
    };

    if (bothSigned) {
      finalizeToolCheckoutNote(db, note, nowIso);
    }

    db.toolNotes.unshift(note);

    if (!bothSigned) {
      if (current.role === 'employee') {
        addNotification(db, {
          userId: 'admin',
          title: `Nota de Ferramentas ${noteNumber} aguardando assinatura`,
          message: `${employee.name} solicitou a retirada de ${items.length} item(ns) de ferramenta (R$ ${totalAmount.toFixed(2)}). O valor já foi lançado no Financeiro do colaborador até devolução/decisão.`,
          level: 'warning',
          relatedTab: 'employees',
        });
      } else {
        addNotification(db, {
          userId: employee.id,
          title: `Nota de Ferramentas ${noteNumber} para assinar`,
          message: `O Almoxarifado emitiu uma nota com ${items.length} ferramenta(s) para você. Assine para confirmar que pegou.`,
          level: 'warning',
          relatedTab: 'materials',
        });
      }
    }

    saveDb(db);
    return note;
  }

  const toolSignCheckoutMatch = path.match(/^\/api\/tool-notes\/([^/]+)\/sign-checkout$/);
  if (toolSignCheckoutMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin' && current.role !== 'employee') {
      throw new Error('Acesso restrito.');
    }
    const note = (db.toolNotes ?? []).find((n) => n.id === toolSignCheckoutMatch[1]);
    if (!note) throw new Error('Nota de ferramentas não encontrada.');
    if (current.role === 'employee' && note.employeeId !== current.id) {
      throw new Error('Você só pode assinar suas próprias notas de ferramentas.');
    }
    if (note.status !== 'Aguardando Assinatura (Retirada)') {
      throw new Error('Esta nota de ferramentas já teve a retirada confirmada.');
    }
    const sig = parseCancellationSignature(body?.signature, current.name);
    if (!sig) throw new Error('Assinatura digital inválida ou ausente.');

    const nowIso = new Date().toISOString();
    if (current.role === 'admin') {
      note.adminCheckoutSignature = sig;
    } else {
      note.employeeCheckoutSignature = sig;
    }

    if (note.employeeCheckoutSignature && note.adminCheckoutSignature) {
      finalizeToolCheckoutNote(db, note, nowIso);
    }

    addNotification(db, {
      userId: current.role === 'admin' ? note.employeeId : 'admin',
      title: `Retirada Assinada · ${note.noteNumber}`,
      message: `${current.name} assinou a retirada da nota de ferramentas ${note.noteNumber}. Status atual: ${note.status}.`,
      level: 'info',
      relatedTab: 'materials',
    });

    saveDb(db);
    return note;
  }

  const toolReturnMatch = path.match(/^\/api\/tool-notes\/([^/]+)\/return$/);
  if (toolReturnMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin' && current.role !== 'employee') {
      throw new Error('Acesso restrito.');
    }
    const note = (db.toolNotes ?? []).find((n) => n.id === toolReturnMatch[1]);
    if (!note) throw new Error('Nota de ferramentas não encontrada.');
    if (current.role === 'employee' && note.employeeId !== current.id) {
      throw new Error('Você só pode devolver suas próprias notas de ferramentas.');
    }
    if (
      note.status !== 'Em Posse do Funcionário' &&
      note.status !== 'Aguardando Assinatura (Devolução)'
    ) {
      throw new Error('Esta nota não está apta para devolução no momento.');
    }

    const sig = parseCancellationSignature(body?.signature, current.name);
    if (!sig) throw new Error('Assinatura digital obrigatória para registrar a devolução.');

    const counterSig = body?.counterSignature
      ? parseCancellationSignature(
          body.counterSignature,
          current.role === 'employee' ? 'Almoxarifado / Administrador' : note.employeeName,
        )
      : null;

    const nowIso = new Date().toISOString();
    if (!note.returnRequestedAt) {
      note.returnRequestedAt = nowIso;
    }
    if (typeof body?.returnNotes === 'string' && body.returnNotes.trim()) {
      note.returnNotes = body.returnNotes.trim();
    }

    if (current.role === 'admin') {
      note.adminReturnSignature = sig;
      if (counterSig) note.employeeReturnSignature = counterSig;
    } else {
      note.employeeReturnSignature = sig;
      if (counterSig) note.adminReturnSignature = counterSig;
    }

    const bothReturned = Boolean(
      note.employeeReturnSignature && note.adminReturnSignature,
    );
    if (bothReturned) {
      note.status = 'Devolvida ao Almoxarifado';
      note.returnDate = nowIso;
      note.financialDecision = 'returned';
      note.chargedAmount = 0;
      note.financialDecisionBy = current.name;
      note.financialDecisionAt = nowIso;
      note.financialDecisionNote = 'Ferramentas devolvidas ao almoxarifado com assinatura.';
    } else {
      note.status = 'Aguardando Assinatura (Devolução)';
      addNotification(db, {
        userId: current.role === 'admin' ? note.employeeId : 'admin',
        title: `Devolução de Ferramentas · ${note.noteNumber}`,
        message: `${current.name} assinou a devolução das ferramentas da nota ${note.noteNumber}. Falta sua assinatura para concluir o retorno ao almoxarifado.`,
        level: 'warning',
        relatedTab: 'materials',
      });
    }

    saveDb(db);
    return note;
  }

  // Admin: Decisão Financeira sobre Nota de Ferramentas (Obrigatório Devolver / Descontar / Autorizar Não Cobrar)
  const toolFinDecisionMatch = path.match(/^\/api\/admin\/tool-notes\/([^/]+)\/financial-decision$/);
  if (toolFinDecisionMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') {
      throw new Error('Somente o Administrador pode alterar ou liberar cobranças de ferramentas.');
    }
    const note = (db.toolNotes ?? []).find((n) => n.id === toolFinDecisionMatch[1]);
    if (!note) throw new Error('Nota de ferramentas não encontrada.');

    const decision = body?.decision as ToolFinancialDecision;
    if (
      decision !== 'must_return' &&
      decision !== 'charge_employee' &&
      decision !== 'no_charge_authorized' &&
      decision !== 'pending_admin' &&
      decision !== 'cancelled'
    ) {
      throw new Error('Decisão financeira inválida para nota de ferramentas.');
    }

    const adminSig = parseCancellationSignature(body?.signature, current.name);
    if (!adminSig) {
      throw new Error(
        'Assinatura digital do Administrador obrigatória para confirmar esta decisão.',
      );
    }

    const baseTotal = Number(
      (
        note.totalAmount ??
        note.items.reduce((s, i) => s + Number(i.quantity || 0) * Number(i.unitPrice || 0), 0)
      ).toFixed(2),
    );
    note.totalAmount = baseTotal;

    const customAmount =
      body?.customAmount !== undefined && Number.isFinite(Number(body.customAmount))
        ? Math.max(0, Number(Number(body.customAmount).toFixed(2)))
        : baseTotal;

    const nowIso = new Date().toISOString();
    note.financialAdminSignature = adminSig;
    if (note.status === 'Aguardando Assinatura (Retirada)' && !note.adminCheckoutSignature) {
      note.adminCheckoutSignature = adminSig;
    }

    note.financialDecision = decision;
    note.chargedAmount =
      decision === 'no_charge_authorized' || decision === 'cancelled' ? 0 : customAmount;
    note.financialDecisionBy = current.name;
    note.financialDecisionAt = nowIso;
    note.financialDecisionNote =
      typeof body?.note === 'string' && body.note.trim() ? body.note.trim() : undefined;

    if (decision === 'cancelled') {
      note.status = 'Cancelada pelo Admin';
      note.cancelledAt = nowIso;
      note.cancelledByName = current.name;
    } else if (note.status === 'Cancelada pelo Admin') {
      const hasReturnable = note.items.some((i) => i.itemKind !== 'descartavel');
      note.status =
        note.employeeCheckoutSignature && note.adminCheckoutSignature
          ? hasReturnable
            ? 'Em Posse do Funcionário'
            : 'Consumo Descartável (Sem Devolução)'
          : 'Aguardando Assinatura (Retirada)';
      note.cancelledAt = undefined;
      note.cancelledByName = undefined;
    }

    addNotification(db, {
      userId: note.employeeId,
      title:
        decision === 'cancelled'
          ? `Nota Cancelada pelo Admin · ${note.noteNumber}`
          : `Ferramentas · ${note.noteNumber}`,
      message:
        decision === 'cancelled'
          ? `Administrador cancelou e assinou a nota de ferramentas ${note.noteNumber}.`
          : decision === 'no_charge_authorized'
            ? `Administrador autorizou a nota de ferramentas ${note.noteNumber} sem cobrança.`
            : decision === 'charge_employee'
              ? `Administrador atualizou a nota de ferramentas ${note.noteNumber}.`
              : `Nota ${note.noteNumber} mantida como devolução obrigatória ao almoxarifado.`,
      level: decision === 'no_charge_authorized' || decision === 'cancelled' ? 'info' : 'warning',
      relatedTab: 'materials',
    });

    saveDb(db);
    return note;
  }

  const toolNoteDeleteMatch = path.match(/^\/api\/tool-notes\/([^/]+)$/);
  if (toolNoteDeleteMatch && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') {
      throw new Error(
        'Não é possível voltar atrás pelo funcionário. Somente o Administrador pode cancelar ou reverter notas — acione o Suporte WhatsApp.',
      );
    }
    const idx = (db.toolNotes ?? []).findIndex((n) => n.id === toolNoteDeleteMatch[1]);
    if (idx === -1) throw new Error('Nota de ferramentas não encontrada.');
    db.toolNotes!.splice(idx, 1);
    saveDb(db);
    return { ok: true };
  }

  // Notas de Material do Funcionário (Retirada no Almoxarifado ou Compra de Material — separada da nota do cliente e da nota de ferramentas)
  if (path === '/api/employee-material-notes' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin' && current.role !== 'employee') {
      throw new Error('Acesso restrito ao Administrador e funcionários.');
    }
    const purpose: EmployeeMaterialNotePurpose =
      body?.purpose === 'Devolução ao Almoxarifado'
        ? 'Devolução ao Almoxarifado'
        : body?.purpose === 'Compra de Material'
          ? 'Compra de Material'
          : body?.purpose === 'Retirada do Almoxarifado'
            ? 'Retirada do Almoxarifado'
            : 'Retirar do Almoxarifado';

    const targetEmployeeId =
      current.role === 'employee'
        ? current.id
        : typeof body?.employeeId === 'string' && body.employeeId.trim()
          ? body.employeeId.trim()
          : '';
    const employee = db.users.find(
      (u) => u.id === targetEmployeeId && u.role === 'employee',
    );
    if (!employee) {
      throw new Error('Selecione um funcionário válido para a nota de material.');
    }

    const client =
      typeof body?.clientId === 'string' && body.clientId.trim()
        ? db.users.find((u) => u.id === body.clientId && u.role === 'client') ?? null
        : null;

    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length === 0) {
      throw new Error('Adicione ao menos um material na nota.');
    }

    const catalog = db.materialCatalog ?? buildInitialMaterialCatalog();
    const items: MaterialUsedItem[] = [];
    for (const raw of rawItems as Array<Record<string, unknown>>) {
      const matId = typeof raw.materialId === 'string' ? raw.materialId : randomId('mcat');
      const catalogItem = catalog.find((m) => m.id === matId);
      if (current.role === 'employee' && !catalogItem) {
        throw new Error(
          'Selecione apenas materiais já cadastrados no catálogo. Caso precise incluir ou alterar algum item, envie mensagem para o suporte.',
        );
      }
      const name =
        current.role === 'employee'
          ? catalogItem!.name
          : typeof raw.name === 'string' && raw.name.trim()
            ? raw.name.trim()
            : catalogItem?.name ?? '';
      const unit =
        current.role === 'employee'
          ? catalogItem!.unit
          : typeof raw.unit === 'string' && raw.unit.trim()
            ? raw.unit.trim()
            : catalogItem?.unit ?? 'un';
      const quantity = Math.max(0.01, Number(Number(raw.quantity ?? 0).toFixed(2)));
      const unitPrice =
        current.role === 'employee'
          ? catalogItem!.unitPrice
          : raw.unitPrice !== undefined && Number(raw.unitPrice) > 0
            ? Number(Number(raw.unitPrice).toFixed(2))
            : (catalogItem?.unitPrice ?? 0);

      if (!name || !Number.isFinite(unitPrice) || unitPrice <= 0) {
        throw new Error('Todos os materiais da nota devem ter nome, quantidade e valor válido.');
      }
      items.push({
        materialId: catalogItem?.id ?? matId,
        name,
        unit,
        quantity,
        unitPrice,
        subtotal: Number((quantity * unitPrice).toFixed(2)),
      });
    }

    const totalAmount = Number(
      items.reduce((acc, item) => acc + item.subtotal, 0).toFixed(2),
    );
    const primarySig = parseCancellationSignature(body?.signature, current.name);
    if (!primarySig) {
      throw new Error('Assinatura digital obrigatória para gerar a nota de material.');
    }
    const counterSig = body?.counterSignature
      ? parseCancellationSignature(
          body.counterSignature,
          current.role === 'employee' ? 'Almoxarifado / Administrador' : employee.name,
        )
      : null;

    if (!Array.isArray(db.employeeMaterialNotes)) {
      db.employeeMaterialNotes = [];
    }

    const nowIso = new Date().toISOString();
    const nextNum = db.employeeMaterialNotes.length + 1;
    const noteNumber = `MAT-ALM-${new Date().getFullYear()}-${String(nextNum).padStart(4, '0')}`;
    const employeeSig = current.role === 'employee' ? primarySig : counterSig;
    const adminSig = current.role === 'admin' ? primarySig : counterSig;
    const bothSigned = Boolean(employeeSig && adminSig);

    const usageScope: 'Uso Geral' | 'Estoque Interno' | 'Uso Geral / Interno' | 'Cliente / Obra' =
      body?.usageScope === 'Estoque Interno'
        ? 'Estoque Interno'
        : body?.usageScope === 'Uso Geral'
          ? 'Uso Geral'
          : body?.usageScope === 'Cliente / Obra' || client
            ? 'Cliente / Obra'
            : 'Uso Geral';

    const isReturnNote = purpose === 'Devolução ao Almoxarifado';
    const isClientOrderNote = Boolean(client) || usageScope === 'Cliente / Obra';

    const linkedServiceReq =
      typeof body?.serviceRequestId === 'string' && body.serviceRequestId.trim()
        ? db.serviceRequests.find((r) => r.id === body.serviceRequestId) ?? null
        : null;
    const linkedAppointment =
      typeof body?.appointmentId === 'string' && body.appointmentId.trim()
        ? db.appointments.find((a) => a.id === body.appointmentId) ?? null
        : null;
    const linkedInspection =
      typeof body?.inspectionId === 'string' && body.inspectionId.trim()
        ? db.inspections.find((i) => i.id === body.inspectionId) ?? null
        : null;

    const rawMedia = Array.isArray(body?.media) ? (body.media as ServiceRequestMedia[]) : [];
    const baseClientMedia =
      rawMedia.length > 0
        ? rawMedia
        : linkedServiceReq?.media ?? linkedInspection?.clientRequestMedia ?? [];

    const requestedAdminDecision: MaterialFinancialDecision = isReturnNote
      ? bothSigned
        ? 'returned_to_warehouse'
        : 'return_required'
      : current.role === 'admin' &&
          (body?.financialDecision === 'no_charge_authorized' ||
            body?.financialDecision === 'charge_employee' ||
            body?.financialDecision === 'return_required' ||
            body?.financialDecision === 'pending_admin' ||
            body?.financialDecision === 'cancelled')
        ? (body.financialDecision as MaterialFinancialDecision)
        : 'pending_admin';

    const note: EmployeeMaterialNote = {
      id: randomId('emnote'),
      noteNumber,
      purpose,
      usageScope,
      employeeId: employee.id,
      employeeName: employee.name,
      clientId: client?.id,
      clientName: client?.name,
      appointmentId:
        linkedAppointment?.id ??
        (typeof body?.appointmentId === 'string' && body.appointmentId.trim()
          ? body.appointmentId.trim()
          : undefined),
      appointmentTitle:
        (typeof body?.appointmentTitle === 'string' && body.appointmentTitle.trim()
          ? body.appointmentTitle.trim()
          : undefined) ?? linkedAppointment?.title,
      inspectionId:
        linkedInspection?.id ??
        (typeof body?.inspectionId === 'string' && body.inspectionId.trim()
          ? body.inspectionId.trim()
          : undefined),
      serviceRequestId:
        linkedServiceReq?.id ??
        (typeof body?.serviceRequestId === 'string' && body.serviceRequestId.trim()
          ? body.serviceRequestId.trim()
          : undefined),
      protocol:
        (typeof body?.protocol === 'string' && body.protocol.trim()
          ? body.protocol.trim()
          : undefined) ??
        linkedAppointment?.protocol ??
        linkedInspection?.protocol,
      scheduledDate:
        (typeof body?.scheduledDate === 'string' && body.scheduledDate.trim()
          ? body.scheduledDate.trim()
          : undefined) ??
        linkedAppointment?.date ??
        linkedServiceReq?.scheduledDate,
      scheduledTime:
        (typeof body?.scheduledTime === 'string' && body.scheduledTime.trim()
          ? body.scheduledTime.trim()
          : undefined) ??
        linkedAppointment?.time ??
        linkedServiceReq?.scheduledTime,
      serviceName:
        (typeof body?.serviceName === 'string' && body.serviceName.trim()
          ? body.serviceName.trim()
          : undefined) ?? linkedServiceReq?.serviceName,
      roomName:
        (typeof body?.roomName === 'string' && body.roomName.trim()
          ? body.roomName.trim()
          : undefined) ?? linkedServiceReq?.roomName,
      media: baseClientMedia.length > 0 ? baseClientMedia : undefined,
      items,
      totalAmount,
      notes: typeof body?.notes === 'string' && body.notes.trim() ? body.notes.trim() : undefined,
      status:
        requestedAdminDecision === 'cancelled'
          ? 'Cancelada pelo Admin'
          : bothSigned
            ? 'Concluída e Assinada'
            : current.role === 'employee'
              ? 'Aguardando Assinatura do Almoxarifado'
              : 'Aguardando Assinatura do Funcionário',
      employeeSignature: employeeSig,
      adminSignature: adminSig,
      signedAt: bothSigned ? nowIso : undefined,
      returnedAt: isReturnNote && bothSigned ? nowIso : undefined,
      financialDecision: requestedAdminDecision,
      chargedAmount:
        isReturnNote ||
        isClientOrderNote ||
        requestedAdminDecision === 'no_charge_authorized' ||
        requestedAdminDecision === 'cancelled'
          ? 0
          : totalAmount,
      financialDecisionBy:
        isReturnNote && bothSigned
          ? current.name
          : requestedAdminDecision !== 'pending_admin' && !isReturnNote
            ? current.name
            : undefined,
      financialDecisionAt:
        isReturnNote && bothSigned
          ? nowIso
          : requestedAdminDecision !== 'pending_admin' && !isReturnNote
            ? nowIso
            : undefined,
      financialAdminSignature:
        requestedAdminDecision !== 'pending_admin' && adminSig ? adminSig : undefined,
      sentToClientAt: isClientOrderNote && client ? nowIso : undefined,
      createdByRole: current.role,
      createdByName: current.name,
      createdAt: nowIso,
    };

    db.employeeMaterialNotes.unshift(note);

    if (isClientOrderNote && client) {
      addNotification(db, {
        userId: client.id,
        title: `Materiais Separados para Seu Serviço · ${noteNumber}`,
        message: `${current.name} enviou a lista de materiais (${items.length} item(ns) — R$ ${totalAmount.toFixed(2)}) para seu serviço agendado${note.serviceName ? ` (${note.serviceName})` : ''}. Acompanhe na Agenda ou Vistoria de Serviço e confirme após a chegada do técnico.`,
        level: 'info',
        relatedTab: 'agenda',
      });
    }

    if (!bothSigned || (isClientOrderNote && current.role === 'employee')) {
      const targetIsAdmin = current.role === 'employee';
      addNotification(db, {
        userId: targetIsAdmin ? 'admin' : employee.id,
        title: isClientOrderNote && client
          ? `Nota de Cliente ao Almoxarifado · ${client.name} · ${noteNumber}`
          : `Nota de Material (${purpose} · ${usageScope}) · ${noteNumber}`,
        message: isReturnNote
          ? targetIsAdmin
            ? `${current.name} registrou devolução de material (${noteNumber} — R$ ${totalAmount.toFixed(2)}). Falta assinatura para concluir no almoxarifado.`
            : `${current.name} registrou devolução de material (${noteNumber}). Falta assinatura para concluir no almoxarifado.`
          : isClientOrderNote && client
            ? targetIsAdmin
              ? `${current.name} gerou a nota ${noteNumber} para o serviço agendado de ${client.name} (R$ ${totalAmount.toFixed(2)}) e enviou para o Almoxarifado e para o Cliente.`
              : `${current.name} gerou a nota ${noteNumber} para o serviço agendado de ${client.name} e enviou para o Almoxarifado e para o Cliente.`
            : targetIsAdmin
              ? `${current.name} gerou a nota avulsa ${noteNumber} (R$ ${totalAmount.toFixed(2)} — ${usageScope}). O valor foi lançado no Financeiro para sua conferência e assinatura.`
              : `${current.name} gerou a nota avulsa ${noteNumber} (${usageScope}) para sua conferência e assinatura.`,
        level: 'warning',
        relatedTab: 'materials',
      });
    }

    saveDb(db);
    return note;
  }

  // Funcionário: Confirmar materiais levados para o cliente (somente após chegada no local confirmada e assinada por Funcionário + Cliente)
  const empMatConfirmEmpMatch = path.match(
    /^\/api\/employee-material-notes\/([^/]+)\/confirm-delivery-employee$/,
  );
  if (empMatConfirmEmpMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'employee' && current.role !== 'admin') {
      throw new Error('Acesso restrito à equipe Fabik Premium.');
    }
    const note = (db.employeeMaterialNotes ?? []).find(
      (n) => n.id === empMatConfirmEmpMatch[1],
    );
    if (!note) throw new Error('Nota de material não encontrada.');
    if (note.status === 'Cancelada pelo Admin' || note.financialDecision === 'cancelled') {
      throw new Error('Esta nota foi cancelada pelo Administrador.');
    }
    if (!note.clientId && note.usageScope !== 'Cliente / Obra') {
      throw new Error('Apenas notas de materiais para clientes podem ser confirmadas no atendimento.');
    }

    const linkedApt =
      (note.appointmentId
        ? db.appointments.find((a) => a.id === note.appointmentId)
        : undefined) ??
      (note.inspectionId
        ? db.appointments.find((a) => a.inspectionId === note.inspectionId)
        : undefined) ??
      (note.serviceRequestId
        ? db.appointments.find((a) => a.serviceRequestId === note.serviceRequestId)
        : undefined);

    if (linkedApt && !isAppointmentArrivalConfirmed(linkedApt)) {
      throw new Error(
        'Confirme e assine a chegada no local (Funcionário + Cliente) antes de confirmar os materiais para o cliente.',
      );
    }

    const sig = parseCancellationSignature(body?.signature, current.name);
    if (!sig) throw new Error('Assinatura digital obrigatória para confirmar os materiais.');

    const nowIso = new Date().toISOString();
    note.employeeDeliverySignature = sig;
    note.employeeDeliveredAt = nowIso;
    if (!note.employeeSignature && current.role === 'employee') {
      note.employeeSignature = sig;
    }
    if (note.employeeSignature && note.adminSignature) {
      note.status = 'Concluída e Assinada';
      note.signedAt = note.signedAt || nowIso;
    }

    if (note.clientId) {
      addNotification(db, {
        userId: note.clientId,
        title: `Materiais Confirmados em Campo · ${note.noteNumber}`,
        message: `${current.name} confirmou os materiais separados para seu atendimento (R$ ${note.totalAmount.toFixed(2)}). Acesse Minha Agenda ou Vistoria de Serviço para assinar o recebimento.`,
        level: 'warning',
        relatedTab: 'agenda',
      });
    }
    addNotification(db, {
      userId: 'admin',
      title: `Materiais Confirmados para ${note.clientName || 'Cliente'} · ${note.noteNumber}`,
      message: `${current.name} confirmou em campo os materiais da nota ${note.noteNumber}.`,
      level: 'info',
      relatedTab: 'materials',
    });

    saveDb(db);
    return note;
  }

  // Cliente: Confirmar recebimento dos materiais levados para o serviço
  const empMatConfirmClientMatch = path.match(
    /^\/api\/employee-material-notes\/([^/]+)\/confirm-client-receipt$/,
  );
  if (empMatConfirmClientMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') {
      throw new Error('Apenas o cliente titular pode assinar o recebimento dos materiais.');
    }
    const note = (db.employeeMaterialNotes ?? []).find(
      (n) => n.id === empMatConfirmClientMatch[1],
    );
    if (!note) throw new Error('Nota de material não encontrada.');
    if (note.clientId !== current.id) {
      throw new Error('Você não tem permissão para confirmar esta nota.');
    }
    if (note.status === 'Cancelada pelo Admin' || note.financialDecision === 'cancelled') {
      throw new Error('Esta nota foi cancelada pelo Administrador.');
    }

    const linkedApt =
      (note.appointmentId
        ? db.appointments.find((a) => a.id === note.appointmentId)
        : undefined) ??
      (note.inspectionId
        ? db.appointments.find((a) => a.inspectionId === note.inspectionId)
        : undefined) ??
      (note.serviceRequestId
        ? db.appointments.find((a) => a.serviceRequestId === note.serviceRequestId)
        : undefined);

    if (linkedApt && !isAppointmentArrivalConfirmed(linkedApt)) {
      throw new Error(
        'Confirme e assine primeiro o recebimento do técnico no local antes de confirmar os materiais.',
      );
    }
    if (!note.employeeDeliverySignature) {
      throw new Error(
        'Aguarde o funcionário confirmar os materiais para o cliente no local primeiro.',
      );
    }

    const sig = parseCancellationSignature(body?.signature, current.name);
    if (!sig) throw new Error('Assinatura digital obrigatória para confirmar o recebimento.');

    const nowIso = new Date().toISOString();
    note.clientConfirmationSignature = sig;
    note.clientConfirmedAt = nowIso;

    addNotification(db, {
      userId: note.employeeId,
      title: `Cliente Confirmou Recebimento dos Materiais · ${note.noteNumber}`,
      message: `${current.name} assinou o recebimento dos materiais da nota ${note.noteNumber}.`,
      level: 'info',
      relatedTab: 'agenda',
    });
    addNotification(db, {
      userId: 'admin',
      title: `Recebimento de Materiais Assinado pelo Cliente · ${note.noteNumber}`,
      message: `${current.name} confirmou e assinou o recebimento dos materiais separados na nota ${note.noteNumber}.`,
      level: 'info',
      relatedTab: 'materials',
    });

    saveDb(db);
    return note;
  }

  const empMatNoteSignMatch = path.match(/^\/api\/employee-material-notes\/([^/]+)\/sign$/);
  if (empMatNoteSignMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin' && current.role !== 'employee') {
      throw new Error('Acesso restrito.');
    }
    const note = (db.employeeMaterialNotes ?? []).find(
      (n) => n.id === empMatNoteSignMatch[1],
    );
    if (!note) throw new Error('Nota de material não encontrada.');
    if (note.status === 'Cancelada pelo Admin' || note.financialDecision === 'cancelled') {
      throw new Error('Esta nota foi cancelada pelo Administrador e não pode ser assinada.');
    }
    if (current.role === 'employee' && note.employeeId !== current.id) {
      throw new Error('Você só pode assinar suas próprias notas.');
    }
    const sig = parseCancellationSignature(body?.signature, current.name);
    if (!sig) throw new Error('Assinatura digital inválida ou ausente.');

    const nowIso = new Date().toISOString();
    if (current.role === 'admin') {
      note.adminSignature = sig;
    } else {
      note.employeeSignature = sig;
    }
    if (note.employeeSignature && note.adminSignature) {
      note.status = 'Concluída e Assinada';
      note.signedAt = nowIso;
      if (note.purpose === 'Devolução ao Almoxarifado') {
        note.financialDecision = 'returned_to_warehouse';
        note.chargedAmount = 0;
        note.returnedAt = nowIso;
        note.financialDecisionBy = current.name;
        note.financialDecisionAt = nowIso;
        note.financialDecisionNote = 'Devolução de material ao almoxarifado assinada.';
      }
    }
    addNotification(db, {
      userId: current.role === 'admin' ? note.employeeId : 'admin',
      title: `Nota de Material Assinada · ${note.noteNumber}`,
      message: `${current.name} assinou a nota ${note.noteNumber}.`,
      level: 'info',
      relatedTab: 'materials',
    });
    saveDb(db);
    return note;
  }

  // Admin: Autorizar / Decidir Financeiro em Nota de Material (Não Descontar / Descontar / Devolver Sobra / Cancelar — sempre com assinatura do Admin)
  const empMatFinMatch = path.match(/^\/api\/admin\/employee-material-notes\/([^/]+)\/financial-decision$/);
  if (empMatFinMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') {
      throw new Error('Somente o Administrador pode autorizar isenção, desconto, cancelar ou voltar atrás em notas de materiais.');
    }
    const note = (db.employeeMaterialNotes ?? []).find((n) => n.id === empMatFinMatch[1]);
    if (!note) throw new Error('Nota de material não encontrada.');

    const decision = body?.decision as MaterialFinancialDecision;
    if (
      decision !== 'no_charge_authorized' &&
      decision !== 'charge_employee' &&
      decision !== 'return_required' &&
      decision !== 'pending_admin' &&
      decision !== 'returned_to_warehouse' &&
      decision !== 'cancelled'
    ) {
      throw new Error('Decisão financeira inválida.');
    }

    const adminSig = parseCancellationSignature(body?.signature, current.name);
    if (!adminSig) {
      throw new Error(
        'Assinatura digital do Administrador obrigatória para confirmar esta decisão.',
      );
    }

    const customAmount =
      body?.customAmount !== undefined && Number.isFinite(Number(body.customAmount))
        ? Math.max(0, Number(Number(body.customAmount).toFixed(2)))
        : note.totalAmount;

    const nowIso = new Date().toISOString();
    note.financialAdminSignature = adminSig;
    if (!note.adminSignature) {
      note.adminSignature = adminSig;
    }

    if (decision === 'cancelled') {
      note.status = 'Cancelada pelo Admin';
      note.cancelledAt = nowIso;
      note.cancelledByName = current.name;
    } else {
      note.cancelledAt = undefined;
      note.cancelledByName = undefined;
      if (note.employeeSignature && note.adminSignature) {
        note.status = 'Concluída e Assinada';
        note.signedAt = note.signedAt || nowIso;
      } else {
        note.status = note.employeeSignature
          ? 'Aguardando Assinatura do Almoxarifado'
          : 'Aguardando Assinatura do Funcionário';
      }
    }

    note.financialDecision = decision;
    note.chargedAmount =
      decision === 'no_charge_authorized' ||
      decision === 'returned_to_warehouse' ||
      decision === 'cancelled'
        ? 0
        : customAmount;
    note.financialDecisionBy = current.name;
    note.financialDecisionAt = nowIso;
    note.financialDecisionNote =
      typeof body?.note === 'string' && body.note.trim() ? body.note.trim() : undefined;

    if (decision === 'return_required' && !note.returnRequestedAt) {
      note.returnRequestedAt = nowIso;
    }

    addNotification(db, {
      userId: note.employeeId,
      title:
        decision === 'cancelled'
          ? `Nota Cancelada pelo Admin · ${note.noteNumber}`
          : `Atualização de Nota · ${note.noteNumber}`,
      message:
        decision === 'cancelled'
          ? `Administrador cancelou e assinou a nota ${note.noteNumber}.`
          : decision === 'no_charge_authorized'
            ? `Administrador autorizou os materiais da nota ${note.noteNumber}. Registrado no histórico.`
            : decision === 'charge_employee'
              ? `Administrador atualizou a conferência referente à nota ${note.noteNumber}.`
              : decision === 'return_required'
                ? `Administrador solicitou devolução ao almoxarifado referente à nota ${note.noteNumber}.`
                : `Administrador atualizou o status da nota ${note.noteNumber}.`,
      level: decision === 'no_charge_authorized' || decision === 'cancelled' ? 'info' : 'warning',
      relatedTab: 'materials',
    });

    saveDb(db);
    return note;
  }

  // Devolução de Material / Sobra ao Almoxarifado (Assinatura Funcionário + Admin)
  const empMatReturnMatch = path.match(/^\/api\/employee-material-notes\/([^/]+)\/return$/);
  if (empMatReturnMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin' && current.role !== 'employee') {
      throw new Error('Acesso restrito.');
    }
    const note = (db.employeeMaterialNotes ?? []).find((n) => n.id === empMatReturnMatch[1]);
    if (!note) throw new Error('Nota de material não encontrada.');
    if (current.role === 'employee' && note.employeeId !== current.id) {
      throw new Error('Você só pode assinar a devolução das suas próprias notas.');
    }
    const sig = parseCancellationSignature(body?.signature, current.name);
    if (!sig) throw new Error('Assinatura digital obrigatória para confirmar devolução.');

    const nowIso = new Date().toISOString();
    if (!note.returnRequestedAt) note.returnRequestedAt = nowIso;
    if (typeof body?.returnNotes === 'string' && body.returnNotes.trim()) {
      note.returnNotes = body.returnNotes.trim();
    }

    if (current.role === 'admin') {
      note.adminReturnSignature = sig;
    } else {
      note.employeeReturnSignature = sig;
    }

    if (note.employeeReturnSignature && note.adminReturnSignature) {
      note.financialDecision = 'returned_to_warehouse';
      note.chargedAmount = 0;
      note.returnedAt = nowIso;
      note.financialDecisionBy = current.name;
      note.financialDecisionAt = nowIso;
      note.financialDecisionNote =
        note.returnNotes || 'Material / sobra devolvido ao almoxarifado com assinatura.';
    } else {
      note.financialDecision = 'return_required';
      addNotification(db, {
        userId: current.role === 'admin' ? note.employeeId : 'admin',
        title: `Devolução de Material · ${note.noteNumber}`,
        message:
          current.role === 'admin'
            ? `${current.name} assinou a devolução de material da nota ${note.noteNumber}. Falta sua assinatura para concluir.`
            : `${current.name} assinou a devolução de material da nota ${note.noteNumber}. Falta sua assinatura para baixar do Financeiro.`,
        level: 'warning',
        relatedTab: current.role === 'admin' ? 'materials' : 'employees',
      });
    }

    saveDb(db);
    return note;
  }

  // Somente Administrador pode excluir/reverter nota de material do funcionário ("só eu posso voltar atrás")
  const empMatDeleteMatch = path.match(/^\/api\/admin\/employee-material-notes\/([^/]+)$/);
  if (empMatDeleteMatch && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') {
      throw new Error('Não é possível voltar atrás após assinar. Somente o Administrador pode cancelar ou reverter esta nota.');
    }
    db.employeeMaterialNotes = (db.employeeMaterialNotes ?? []).filter(
      (n) => n.id !== empMatDeleteMatch[1],
    );
    saveDb(db);
    return { ok: true };
  }

  // Admin: Gerar Carnê de Fidelidade Completo (6, 12 ou 24x) para um cliente
  const genCarneMatch = path.match(/^\/api\/admin\/clients\/([^/]+)\/generate-carne$/);
  if (genCarneMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');
    const client = db.users.find((u) => u.id === genCarneMatch[1] && u.role === 'client');
    if (!client) throw new Error('Cliente não encontrado.');

    const tier: PlanTier =
      body?.tier === 'basico' || body?.tier === 'comfort' || body?.tier === 'corporativo'
        ? body.tier
        : (client.planTier ?? 'comfort');
    const modality: PlanModality =
      body?.modality === 'Plus Cashback' || body?.modality === 'Standard'
        ? body.modality
        : (client.planModality ?? 'Standard');
    const fidelity: FidelityMonths =
      body?.fidelityMonths === 6 || body?.fidelityMonths === 12 || body?.fidelityMonths === 24
        ? body.fidelityMonths
        : (client.fidelityMonths ?? 12);

    const cfgRule = db.planPricingConfig?.tiers?.[tier];
    const defaultStd = cfgRule?.baseStandard ?? PLAN_META[tier].defaultStandard;
    const defaultExtra = cfgRule?.plusExtra ?? (PLAN_META[tier].defaultPlus - PLAN_META[tier].defaultStandard);
    const monthlyPrice =
      Number(body?.monthlyPrice ?? client.monthlyPrice ?? (modality === 'Plus Cashback' ? defaultStd + defaultExtra : defaultStd));

    if (body?.replaceOpenCarne) {
      db.invoices = db.invoices.filter(
        (inv) => !(inv.clientId === client.id && inv.status !== 'Pago' && inv.isCarneInstallment),
      );
    }

    const startDateIso =
      typeof body?.startDateIso === 'string' && body.startDateIso
        ? body.startDateIso
        : formatIsoDateLocal(new Date());

    const invoicesCreated = generateCarneInvoicesForUser(db, client, {
      tier,
      modality,
      fidelityMonths: fidelity,
      monthlyPrice,
      promoConfig: client.promoDiscountConfig ?? db.planPricingConfig?.promoDiscount,
      startDateIso,
      applyPromo: body?.applyPromo !== false,
    });
    syncClientCycleAndCredits(db, client);
    saveDb(db);
    return { invoices: invoicesCreated, client: sanitizeUser(client) };
  }

  // Admin: Ações de Plano do Cliente (Renovar Fidelidade, Aumentar Plano / Upgrade, Reduzir Plano / Downgrade)
  const planActionMatch = path.match(/^\/api\/admin\/clients\/([^/]+)\/plan-action$/);
  if (planActionMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const client = db.users.find((u) => u.id === planActionMatch[1] && u.role === 'client');
    if (!client) throw new Error('Cliente não encontrado.');

    const action = body?.action;
    if (action !== 'renew' && action !== 'upgrade' && action !== 'downgrade') {
      throw new Error('Ação inválida. Escolha Renovar, Upgrade ou Downgrade.');
    }

    const targetTier: PlanTier =
      body?.planTier === 'basico' ||
      body?.planTier === 'comfort' ||
      body?.planTier === 'corporativo'
        ? body.planTier
        : (client.planTier ?? 'comfort');
    const targetModality: PlanModality =
      body?.planModality === 'Plus Cashback' || body?.planModality === 'Standard'
        ? body.planModality
        : (client.planModality ?? 'Standard');
    const targetFidelity: FidelityMonths =
      body?.fidelityMonths === 6 ||
      body?.fidelityMonths === 12 ||
      body?.fidelityMonths === 24
        ? body.fidelityMonths
        : (client.fidelityMonths ?? 12);

    const prevTier = client.planTier ?? 'comfort';
    const prevModality = client.planModality ?? 'Standard';
    const openCarneForAction = getClientCarneInstallments(db, client.id).filter(
      (i) => i.status !== 'Pago',
    );
    const currentFidelityForAction =
      client.fidelityMonths ??
      (openCarneForAction[0]?.totalInstallments as FidelityMonths | undefined) ??
      12;

    if (action === 'renew' && openCarneForAction.length > 0) {
      throw new Error(
        `A renovação só é permitida após o término e pagamento de todas as parcelas do plano atual (restam ${openCarneForAction.length} parcela(s) em aberto).`,
      );
    }
    if (
      (action === 'upgrade' || action === 'downgrade') &&
      openCarneForAction.length > 0 &&
      targetFidelity !== currentFidelityForAction
    ) {
      throw new Error(
        `Não é possível reduzir ou alterar o prazo de fidelidade (${currentFidelityForAction} meses) enquanto restam ${openCarneForAction.length} parcela(s) em aberto no carnê atual.`,
      );
    }

    if (action === 'upgrade' && getTierRank(targetTier) < getTierRank(prevTier)) {
      throw new Error('No Upgrade, selecione um plano superior ou igual ao atual.');
    }
    if (action === 'downgrade' && getTierRank(targetTier) > getTierRank(prevTier)) {
      throw new Error('No Downgrade, selecione um plano inferior ou igual ao atual.');
    }

    // Busca valores do plano (prioriza proposta da vistoria assinada, depois tabela global)
    const signedInsp = db.inspections.find(
      (i) => i.clientId === client.id && i.category === 'Vistoria Inicial' && i.proposal,
    );
    const tierCfg = db.planPricingConfig?.tiers?.[targetTier];
    const proposalOpt = signedInsp?.proposal?.[targetTier];
    const standardMonthly =
      proposalOpt?.standardMonthly ??
      tierCfg?.baseStandard ??
      PLAN_META[targetTier].defaultStandard;
    const defaultPlusExtra =
      proposalOpt
        ? Math.max(0, Number((proposalOpt.plusMonthly - proposalOpt.standardMonthly).toFixed(2)))
        : (tierCfg?.plusExtra ?? Number((PLAN_META[targetTier].defaultPlus - PLAN_META[targetTier].defaultStandard).toFixed(2)));

    let clientContribution = 0;
    let companyBonus = 0;
    let totalMonthlyCashback = 0;
    let finalMonthlyPrice = standardMonthly;

    if (targetModality === 'Plus Cashback') {
      // REGRA DE DOWNGRADE: Se reduzir dentro do Plus Cashback, aporte mensal e bônus (+50%) permanecem os mesmos (não diminuem)
      const prevContribution = Number(
        client.cashbackClientMonthlyContribution ??
          (client.monthlyCashback > 0 ? (client.monthlyCashback * 2) / 3 : 0),
      );
      const prevBonus = Number(
        client.cashbackBonusMonthly ??
          (client.monthlyCashback > 0 ? client.monthlyCashback - prevContribution : 0),
      );

      if (
        action === 'downgrade' &&
        prevModality === 'Plus Cashback' &&
        prevContribution > defaultPlusExtra
      ) {
        clientContribution = Number(prevContribution.toFixed(2));
        companyBonus = Number((prevBonus > 0 ? prevBonus : clientContribution * 0.5).toFixed(2));
      } else {
        clientContribution = Number(defaultPlusExtra.toFixed(2));
        companyBonus = Number((clientContribution * 0.5).toFixed(2));
      }
      totalMonthlyCashback = Number((clientContribution + companyBonus).toFixed(2));
      finalMonthlyPrice = Number((standardMonthly + clientContribution).toFixed(2));
    }

    const limits = getPlanLimits(targetTier, db.planPricingConfig);
    const planLabel = getConfiguredPlanName(targetTier, db.planPricingConfig);

    client.status = 'Assinante Ativo';
    client.planTier = targetTier;
    client.planModality = targetModality;
    client.fidelityMonths = targetFidelity;
    client.monthlyPrice = finalMonthlyPrice;
    client.monthlyCashback = totalMonthlyCashback;
    client.cashbackClientMonthlyContribution = clientContribution;
    client.cashbackBonusMonthly = companyBonus;
    client.servicesLimitMonth = limits.servicesLimit;
    client.emergenciesLimitMonth = limits.emergenciesLimit;
    syncVaultTotals(client);

    if (action === 'renew') {
      // Renovação gera novo carnê após a última parcela existente (ou a partir de hoje)
      const existingCarne = getClientCarneInstallments(db, client.id);
      const lastDate =
        existingCarne[existingCarne.length - 1]?.cycleStartDate ||
        existingCarne[existingCarne.length - 1]?.dueDate;
      const nextStartIso = lastDate ? addDaysIso(lastDate, 30) : formatIsoDateLocal(new Date());
      generateCarneInvoicesForUser(db, client, {
        tier: targetTier,
        modality: targetModality,
        fidelityMonths: targetFidelity,
        monthlyPrice: finalMonthlyPrice,
        startDateIso: nextStartIso,
        applyPromo: false,
      });
    } else {
      // Upgrade / Downgrade: atualiza mensalidade das parcelas futuras ainda em aberto
      const openCarne = getClientCarneInstallments(db, client.id).filter(
        (i) => i.status !== 'Pago',
      );
      for (const inv of openCarne) {
        inv.baseMonthly = finalMonthlyPrice;
        inv.totalAmount = Number((finalMonthlyPrice + (inv.extraMaterialAmount ?? 0)).toFixed(2));
        inv.description = `Parcela ${inv.installmentNumber ?? ''}/${inv.totalInstallments ?? targetFidelity} — ${planLabel} · ${targetModality} (${action === 'upgrade' ? 'Upgrade' : 'Downgrade'})`;
        inv.pixCode = buildSimulatedPixCode(inv.id, client.name, inv.totalAmount);
      }
      if (openCarne.length === 0) {
        generateCarneInvoicesForUser(db, client, {
          tier: targetTier,
          modality: targetModality,
          fidelityMonths: targetFidelity,
          monthlyPrice: finalMonthlyPrice,
          applyPromo: false,
        });
      }
    }

    // Marca solicitações pendentes como atendidas
    if (Array.isArray(client.planChangeRequests)) {
      client.planChangeRequests = client.planChangeRequests.map((r) => ({
        ...r,
        status: 'Atendido',
      }));
    }

    syncClientCycleAndCredits(db, client);

    const actionNowIso = new Date().toISOString();
    const actionPromo = clonePromoDiscount(
      client.promoDiscountConfig ??
        signedInsp?.proposalPromoDiscount ??
        db.planPricingConfig?.promoDiscount ??
        DEFAULT_PROMO_DISCOUNT,
    );
    updateUserContractStatuses(
      client,
      ['Assinado - Ativo', 'Assinado - Pausado'],
      'Assinado - Cancelado',
    );
    prependUserContract(client, {
      contractId: nextContractId(db, client),
      createdAt: actionNowIso,
      signedAt: actionNowIso,
      status: 'Assinado - Ativo',
      personType:
        client.personType ?? (client.documentType === 'CNPJ' ? 'PJ' : 'PF'),
      clientName: client.name,
      clientEmail: client.email,
      clientPhone: client.whatsapp,
      cpf:
        client.cpf ||
        (client.documentType === 'CPF' ? client.documentNumber || '' : '') ||
        'Não informado',
      cnpj:
        client.cnpj ||
        (client.documentType === 'CNPJ' ? client.documentNumber || undefined : undefined),
      companyName: client.companyName,
      companyAddress: client.companyAddress,
      serviceAddress: signedInsp?.clientAddress || client.address,
      inspectionProtocol: signedInsp?.protocol,
      inspectionNotes: signedInsp?.proposalNotes,
      planTier: targetTier,
      planLabel,
      planModality: targetModality,
      fidelityMonths: targetFidelity,
      monthlyPrice: finalMonthlyPrice,
      promoSummary:
        actionPromo.durationMonths > 0
          ? formatPromoSummaryText(actionPromo)
          : undefined,
      servicesLimit: limits.servicesLimit,
      emergenciesLimit: limits.emergenciesLimit,
      plusClientMonthly:
        targetModality === 'Plus Cashback' ? clientContribution : 0,
      plusBonusMonthly:
        targetModality === 'Plus Cashback' ? companyBonus : 0,
      correctionRate:
        db.planPricingConfig?.clientVaultMonthlyCorrectionRate ?? 1.0,
    });

    addNotification(db, {
      userId: client.id,
      title:
        action === 'renew'
          ? `Fidelidade Renovada (${targetFidelity}m)`
          : action === 'upgrade'
            ? `Upgrade Concluído — ${planLabel}`
            : `Alteração de Plano (Downgrade) — ${planLabel}`,
      message:
        action === 'downgrade' && prevModality === 'Plus Cashback' && targetModality === 'Plus Cashback'
          ? `Seu plano foi ajustado para ${planLabel} (${targetModality}, R$ ${finalMonthlyPrice.toFixed(2)}/mês), mantendo integralmente seu aporte mensal de R$ ${clientContribution.toFixed(2)} + R$ ${companyBonus.toFixed(2)} de bônus.`
          : `Seu contrato foi atualizado para ${planLabel} (${targetModality}, ${targetFidelity} meses) por R$ ${finalMonthlyPrice.toFixed(2)}/mês.`,
      level: 'info',
      relatedTab: 'plan',
    });

    saveDb(db);
    return sanitizeUser(client);
  }

  // Admin: Simular ou Processar Cancelamento Antecipado com Encontro de Contas (1º Cofre abates materiais em aberto; 2º Cofre Bônus +50% estornado)
  const earlyCancelMatch = path.match(/^\/api\/admin\/clients\/([^/]+)\/early-cancellation$/);
  if (earlyCancelMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const client = db.users.find((u) => u.id === earlyCancelMatch[1] && u.role === 'client');
    if (!client) throw new Error('Cliente não encontrado.');

    const simulate = body?.simulate !== false;
    const carne = getClientCarneInstallments(db, client.id);
    const paidInstallments = carne.filter((i) => i.status === 'Pago').length;
    const remainingInstallments = carne.filter((i) => i.status !== 'Pago').length;
    const clientVaultBefore = Number((client.clientVaultBalance ?? 0).toFixed(2));
    const bonusVaultExpired = Number((client.bonusVaultBalance ?? 0).toFixed(2));

    const unpaidInvoicesMaterial = Number(
      db.invoices
        .filter((i) => i.clientId === client.id && i.status !== 'Pago')
        .reduce((acc, i) => acc + (i.extraMaterialAmount ?? 0), 0)
        .toFixed(2),
    );
    const unbilledMaterialExpenses = Number(
      db.materialExpenses
        .filter((m) => m.clientId === client.id)
        .reduce((acc, m) => {
          if (
            m.status === 'Aguardando Escolha do Admin' ||
            m.status === 'Aguardando Parcelamento'
          ) {
            return acc + Number(m.remainingAmount || 0);
          }
          if (m.status === 'Desconto Programado no Cashback') {
            return acc + Number(m.cashbackShortfallRemaining ?? m.remainingAmount ?? 0);
          }
          return acc;
        }, 0)
        .toFixed(2),
    );

    const openMaterialRemaining = Number(
      (unpaidInvoicesMaterial + unbilledMaterialExpenses).toFixed(2),
    );
    const vaultAbatementForMaterials = Number(
      Math.min(clientVaultBefore, openMaterialRemaining).toFixed(2),
    );
    const clientVaultRefundable = Number(
      Math.max(0, clientVaultBefore - vaultAbatementForMaterials).toFixed(2),
    );
    const netPayableByClient = Number(
      Math.max(0, openMaterialRemaining - clientVaultBefore).toFixed(2),
    );
    const netRefundableByCompany = clientVaultRefundable;

    const summary = {
      simulate,
      paidInstallments,
      remainingInstallments,
      clientVaultBefore,
      clientVaultRefundable,
      bonusVaultExpired,
      openMaterialRemaining,
      vaultAbatementForMaterials,
      netPayableByClient,
      netRefundableByCompany,
    };

    if (simulate) {
      return summary;
    }

    // 1) Encontro de Contas: abate materiais em aberto usando o 1º Cofre (Cliente) antes de qualquer devolução
    if (vaultAbatementForMaterials > 0) {
      pushVaultTx(client, {
        vault: 'client',
        type: 'uso_material',
        amount: -vaultAbatementForMaterials,
        description: `Encontro de Contas no Encerramento: abatimento de R$ ${vaultAbatementForMaterials.toFixed(2)} em materiais em aberto`,
      });

      let remToAbate = vaultAbatementForMaterials;

      // Abate primeiro despesas ainda não faturadas em boletos
      for (const exp of db.materialExpenses) {
        if (remToAbate <= 0) break;
        if (exp.clientId !== client.id) continue;
        if (
          exp.status === 'Aguardando Escolha do Admin' ||
          exp.status === 'Aguardando Parcelamento'
        ) {
          const take = Number(Math.min(remToAbate, exp.remainingAmount || 0).toFixed(2));
          if (take > 0) {
            exp.clientVaultDeducted = Number(((exp.clientVaultDeducted ?? 0) + take).toFixed(2));
            exp.cashbackDeducted = Number(((exp.cashbackDeducted ?? 0) + take).toFixed(2));
            exp.remainingAmount = Number(Math.max(0, (exp.remainingAmount || 0) - take).toFixed(2));
            if (exp.remainingAmount <= 0) {
              exp.status = 'Coberto pelo Cofre';
            }
            exp.adminDecisionSummary = `${exp.adminDecisionSummary ? `${exp.adminDecisionSummary} | ` : ''}Compensado no encerramento via 1º Cofre (R$ ${take.toFixed(2)}).`;
            remToAbate = Number((remToAbate - take).toFixed(2));
          }
        } else if (exp.status === 'Desconto Programado no Cashback') {
          const currShortfall = Number(
            (exp.cashbackShortfallRemaining ?? exp.remainingAmount ?? 0).toFixed(2),
          );
          const take = Number(Math.min(remToAbate, currShortfall).toFixed(2));
          if (take > 0) {
            exp.clientVaultDeducted = Number(((exp.clientVaultDeducted ?? 0) + take).toFixed(2));
            exp.cashbackDeducted = Number(((exp.cashbackDeducted ?? 0) + take).toFixed(2));
            exp.cashbackShortfallRemaining = Number(Math.max(0, currShortfall - take).toFixed(2));
            exp.remainingAmount = exp.cashbackShortfallRemaining;
            if (exp.cashbackShortfallRemaining <= 0) {
              exp.status = 'Coberto pelo Cofre';
            }
            exp.adminDecisionSummary = `${exp.adminDecisionSummary ? `${exp.adminDecisionSummary} | ` : ''}Compensado no encerramento via 1º Cofre (R$ ${take.toFixed(2)}).`;
            remToAbate = Number((remToAbate - take).toFixed(2));
          }
        }
      }

      // Abate o restante sobre parcelas em aberto que contenham material
      const unpaidWithMat = db.invoices
        .filter((i) => i.clientId === client.id && i.status !== 'Pago' && (i.extraMaterialAmount ?? 0) > 0)
        .sort(
          (a, b) =>
            (a.installmentNumber ?? 999) - (b.installmentNumber ?? 999) ||
            a.dueDate.localeCompare(b.dueDate),
        );
      for (const inv of unpaidWithMat) {
        if (remToAbate <= 0) break;
        const currMat = Number((inv.extraMaterialAmount ?? 0).toFixed(2));
        const take = Number(Math.min(remToAbate, currMat).toFixed(2));
        if (take > 0) {
          inv.extraMaterialAmount = Number(Math.max(0, currMat - take).toFixed(2));
          remToAbate = Number((remToAbate - take).toFixed(2));
        }
      }

      client.clientVaultBalance = Number(
        Math.max(0, clientVaultBefore - vaultAbatementForMaterials).toFixed(2),
      );
    }

    if (clientVaultRefundable > 0) {
      pushVaultTx(client, {
        vault: 'client',
        type: 'resgate',
        amount: -clientVaultRefundable,
        description: `Devolução / Resgate Líquido no Encerramento (1º Cofre após Encontro de Contas)`,
      });
      client.vaultRedeemedAt = new Date().toISOString();
      client.vaultRedeemedAmount = Number(
        ((client.vaultRedeemedAmount ?? 0) + clientVaultRefundable).toFixed(2),
      );
      client.clientVaultBalance = 0;
    }

    if (bonusVaultExpired > 0) {
      pushVaultTx(client, {
        vault: 'bonus',
        type: 'expiracao',
        amount: -bonusVaultExpired,
        description: `Estorno / Cancelamento do 2º Cofre (Bônus +50%) por encerramento do plano`,
      });
      client.bonusVaultBalance = 0;
    }

    syncVaultTotals(client);
    client.status = 'Cancelamento Solicitado';
    client.cancellationRequestedAt = new Date().toISOString();
    client.creditsActive = false;
    updateUserContractStatuses(
      client,
      ['Assinado - Ativo', 'Assinado - Pausado'],
      'Assinado - Cancelado',
    );
    updateUserContractStatuses(
      client,
      ['Não Assinado - Pendente'],
      'Não Assinado - Cancelado',
    );

    // Plano mensal é pré-pago: cessam cobranças futuras de mensalidade; parcelas de materiais restantes permanecem exigíveis
    db.invoices = db.invoices.filter((inv) => {
      if (inv.clientId !== client.id || inv.status === 'Pago') return true;
      if ((inv.extraMaterialAmount ?? 0) > 0) {
        inv.baseMonthly = 0;
        inv.totalAmount = Number((inv.extraMaterialAmount ?? 0).toFixed(2));
        inv.description = `Saldo de Material Exigível — Encerramento de Plano`;
        inv.pixCode = buildSimulatedPixCode(inv.id, client.name, inv.totalAmount);
        return true;
      }
      return false;
    });

    addNotification(db, {
      userId: client.id,
      title: 'Encerramento Processado — Encontro de Contas dos Cofres',
      message: `Plano pré-pago encerrado. 1º Cofre usado para abater materiais: R$ ${vaultAbatementForMaterials.toFixed(2)}. Saldo líquido a devolver ao cliente: R$ ${clientVaultRefundable.toFixed(2)}. Saldo líquido de materiais exigível: R$ ${netPayableByClient.toFixed(2)}. 2º Cofre Bônus +50% estornado: R$ ${bonusVaultExpired.toFixed(2)}.`,
      level: 'warning',
      relatedTab: 'invoices',
    });

    saveDb(db);
    return { ...summary, client: sanitizeUser(client) };
  }

  // Client: Solicitar Resgate do Cofre do Cliente (liberado somente quando a última parcela do carnê está PAGO)
  if (path === '/api/client/redeem-vault' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') throw new Error('Apenas clientes podem solicitar resgate.');

    const check = isClientRedemptionUnlocked(db, current);
    if (!check.unlocked) {
      throw new Error(check.reason);
    }

    const redeemedAmount = Number((current.clientVaultBalance ?? 0).toFixed(2));
    const expiredBonusAmount = Number((current.bonusVaultBalance ?? 0).toFixed(2));

    if (redeemedAmount > 0) {
      pushVaultTx(current, {
        vault: 'client',
        type: 'resgate',
        amount: -redeemedAmount,
        description: `Resgate total do Cofre do Cliente ao término da fidelidade (${check.paidCount}/${check.totalRequired} parcelas pagas)`,
      });
      current.clientVaultBalance = 0;
      current.vaultRedeemedAt = new Date().toISOString();
      current.vaultRedeemedAmount = Number(
        ((current.vaultRedeemedAmount ?? 0) + redeemedAmount).toFixed(2),
      );
    }

    if (expiredBonusAmount > 0) {
      pushVaultTx(current, {
        vault: 'bonus',
        type: 'expiracao',
        amount: -expiredBonusAmount,
        description: `Expiração automática do Bônus 50% não utilizado ao encerrar a fidelidade`,
      });
      current.bonusVaultBalance = 0;
    }

    syncVaultTotals(current);

    addNotification(db, {
      userId: 'admin',
      title: 'Resgate do Cofre do Cliente Solicitado',
      message: `${current.name} concluiu a fidelidade e solicitou o resgate de R$ ${redeemedAmount.toFixed(2)} do Cofre do Cliente (Bônus expirado: R$ ${expiredBonusAmount.toFixed(2)}).`,
      level: 'warning',
      relatedTab: 'invoices',
    });

    saveDb(db);
    return {
      redeemedAmount,
      expiredBonusAmount,
      user: sanitizeUser(current),
    };
  }

  // Client: Abrir solicitação de Suporte / Alteração ou Renovação de Plano
  if (path === '/api/client/plan-change-request' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') {
      throw new Error('Solicitação disponível apenas para clientes.');
    }

    const rawType = body?.requestType;
    const requestType: PlanChangeRequest['requestType'] =
      rawType === 'Upgrade' ||
      rawType === 'Downgrade' ||
      rawType === 'Renovação' ||
      rawType === 'Modalidade'
        ? rawType
        : 'Suporte';

    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!message) {
      throw new Error('Descreva o que deseja alterar ou solicitar antes de enviar.');
    }

    const openCarneForReq = getClientCarneInstallments(db, current.id).filter(
      (i) => i.status !== 'Pago',
    );
    if (requestType === 'Renovação' && openCarneForReq.length > 0) {
      throw new Error(
        `Você só pode renovar quando o plano atual acabar e todas as parcelas estiverem pagas (ainda restam ${openCarneForReq.length} parcela(s) em aberto).`,
      );
    }
    if (
      openCarneForReq.length > 0 &&
      typeof body?.targetFidelity === 'number' &&
      current.fidelityMonths &&
      body.targetFidelity !== current.fidelityMonths
    ) {
      throw new Error(
        `Não é possível reduzir ou alterar a fidelidade de ${current.fidelityMonths} meses enquanto restam ${openCarneForReq.length} parcela(s) em aberto.`,
      );
    }

    const reqItem: PlanChangeRequest = {
      id: randomId('pcr'),
      clientId: current.id,
      clientName: current.name,
      requestType,
      targetTier:
        body?.targetTier === 'basico' ||
        body?.targetTier === 'comfort' ||
        body?.targetTier === 'corporativo'
          ? body.targetTier
          : undefined,
      targetModality:
        body?.targetModality === 'Standard' || body?.targetModality === 'Plus Cashback'
          ? body.targetModality
          : undefined,
      targetFidelity:
        body?.targetFidelity === 6 ||
        body?.targetFidelity === 12 ||
        body?.targetFidelity === 24
          ? body.targetFidelity
          : undefined,
      message,
      status: 'Pendente',
      createdAt: new Date().toISOString(),
    };

    if (!Array.isArray(current.planChangeRequests)) {
      current.planChangeRequests = [];
    }
    current.planChangeRequests.unshift(reqItem);

    addNotification(db, {
      userId: 'admin',
      title: `Solicitação de Plano (${requestType})`,
      message: `${current.name}: "${message.slice(0, 120)}${message.length > 120 ? '...' : ''}"`,
      level: 'warning',
      relatedTab: 'invoices',
    });

    saveDb(db);
    return { request: reqItem, user: sanitizeUser(current) };
  }

  // Técnico ou Admin: Dar baixa no atendimento com materiais + 2 Assinaturas Digitais (Funcionário + Cliente)
  const aptCompleteMatch = path.match(/^\/api\/appointments\/([^/]+)\/complete$/);
  if (aptCompleteMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'employee' && current.role !== 'admin') {
      throw new Error('Apenas o técnico ou administrador pode dar baixa no atendimento.');
    }

    const apt = db.appointments.find((a) => a.id === aptCompleteMatch[1]);
    if (!apt) throw new Error('Atendimento não encontrado.');
    if (apt.clientOutOfPlan) {
      throw new Error(
        'Cliente fora do Plano atualmente. Este atendimento permanece apenas para consulta histórica.',
      );
    }
    if (
      current.role === 'admin' &&
      (apt.type === 'Vistoria de Serviço' ||
        (apt.assignedEmployeeIds && apt.assignedEmployeeIds.length > 0))
    ) {
      throw new Error(
        'Quem realiza o serviço e dá baixa no atendimento em campo é o funcionário selecionado.',
      );
    }
    if (
      current.role === 'employee' &&
      apt.assignedEmployeeIds &&
      apt.assignedEmployeeIds.length > 0 &&
      !apt.assignedEmployeeIds.includes(current.id)
    ) {
      throw new Error('Você não está designado para este atendimento.');
    }
    if (current.role === 'employee' && !isAppointmentArrivalConfirmed(apt)) {
      throw new Error(
        'Confirme e assine a chegada no local (Funcionário e Cliente) antes de dar baixa no atendimento.',
      );
    }
    if (apt.type === 'Vistoria Inicial') {
      throw new Error(
        `A baixa com nota de material não se aplica à ${apt.type}; ela é utilizada somente na Vistoria de Serviço e atendimentos de serviço.`,
      );
    }
    if (apt.status === 'Concluído') {
      throw new Error('Este atendimento já foi concluído.');
    }
    if (apt.status === 'Cancelado') {
      throw new Error('Não é possível concluir um atendimento cancelado.');
    }
    if (apt.type === 'Vistoria de Serviço' && apt.inspectionId) {
      const linkedServiceInsp = db.inspections.find((i) => i.id === apt.inspectionId);
      if (linkedServiceInsp && !linkedServiceInsp.employeeSignature) {
        validateInspectionPhotosForDelivery(db, linkedServiceInsp);
      }
    }

    const empSig = parseCancellationSignature(body?.employeeSignature, current.name);
    if (!empSig) {
      throw new Error('A assinatura digital do Funcionário é obrigatória para dar baixa.');
    }
    const clientSig = parseCancellationSignature(body?.clientSignature, apt.clientName);
    if (!clientSig) {
      throw new Error('A assinatura digital do Cliente é obrigatória na Nota de Serviço.');
    }

    const client = db.users.find((u) => u.id === apt.clientId && u.role === 'client');
    if (!client) throw new Error('Cliente não encontrado.');

    const rawMaterials = Array.isArray(body?.materialsUsed)
      ? (body.materialsUsed as Array<{ materialId?: string; quantity?: number }>)
      : [];
    const catalog = db.materialCatalog ?? buildInitialMaterialCatalog();

    const materialsUsed: MaterialUsedItem[] = [];
    for (const entry of rawMaterials) {
      const matItem = catalog.find((m) => m.id === entry?.materialId);
      const qty = Number(entry?.quantity ?? 0);
      if (matItem && Number.isFinite(qty) && qty > 0) {
        materialsUsed.push({
          materialId: matItem.id,
          name: matItem.name,
          unit: matItem.unit,
          quantity: Number(qty.toFixed(2)),
          unitPrice: matItem.unitPrice,
          subtotal: Number((matItem.unitPrice * qty).toFixed(2)),
        });
      }
    }

    const materialsTotal = Number(
      materialsUsed.reduce((sum, item) => sum + item.subtotal, 0).toFixed(2),
    );
    const receiptNumber = `#NS-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 8999))}`;

    // Desconta 1 crédito caso não tenha sido descontado previamente na solicitação
    if (!apt.creditDeducted && !apt.serviceRequestId) {
      if (apt.type === 'Chamado de Emergência') {
        if (client.emergenciesUsedMonth < client.emergenciesLimitMonth) {
          client.emergenciesUsedMonth += 1;
        }
        apt.creditDeducted = true;
      } else if (apt.type === 'Serviço Normal') {
        if (client.servicesUsedMonth < client.servicesLimitMonth) {
          client.servicesUsedMonth += 1;
        }
        apt.creditDeducted = true;
      }
    } else if (apt.serviceRequestId) {
      apt.creditDeducted = true;
    }

    const completedNow = new Date().toISOString();
    apt.status = 'Concluído';
    apt.materialsUsed = materialsUsed;
    apt.materialsTotal = materialsTotal;
    apt.employeeSignature = empSig;
    apt.clientSignature = clientSig;
    apt.completedAt = completedNow;
    apt.receiptNumber = receiptNumber;
    if (typeof body?.notes === 'string' && body.notes.trim()) {
      apt.notes = body.notes.trim();
    }

    const linkedInsp = apt.inspectionId
      ? db.inspections.find((i) => i.id === apt.inspectionId)
      : undefined;
    const isLinkedServiceInspPending =
      Boolean(linkedInsp) && !isInspectionConcluded(linkedInsp!);

    if (linkedInsp && isInspectionConcluded(linkedInsp) && !linkedInsp.concludedAt) {
      linkedInsp.concludedAt = completedNow;
    }

    if (apt.serviceRequestId && !isLinkedServiceInspPending) {
      const linkedReq = db.serviceRequests.find((r) => r.id === apt.serviceRequestId);
      if (linkedReq && linkedReq.status !== 'Cancelado') {
        linkedReq.status = 'Concluído';
        linkedReq.completedAt = linkedReq.completedAt || completedNow;
      }
    }

    let createdExpense: MaterialExpense | null = null;
    if (materialsTotal > 0) {
      const matId = randomId('mat');
      const matDescription = materialsUsed
        .map((m) => `${m.quantity}${m.unit} ${m.name}`)
        .join(', ');

      createdExpense = {
        id: matId,
        clientId: client.id,
        clientName: client.name,
        description: `${apt.title} (${receiptNumber}): ${matDescription}`,
        totalAmount: materialsTotal,
        cashbackDeducted: 0,
        clientVaultDeducted: 0,
        bonusVaultDeducted: 0,
        remainingAmount: materialsTotal,
        installments: 1,
        installmentAmount: materialsTotal,
        status: 'Aguardando Escolha do Admin',
        inspectionId: apt.inspectionId,
        appointmentId: apt.id,
        serviceRequestId: apt.serviceRequestId,
        receiptNumber,
        materialsUsed,
        employeeSignature: empSig,
        clientSignature: clientSig,
        createdAt: new Date().toISOString(),
      };
      db.materialExpenses.unshift(createdExpense);

      addNotification(db, {
        userId: 'admin',
        title: `Nota de Material Assinada (${receiptNumber})`,
        message: `${current.name} concluiu "${apt.title}" para ${client.name} com nota de R$ ${materialsTotal.toFixed(2)}. Acesse "Materiais" para definir o parcelamento ou cashback.`,
        level: 'warning',
        relatedTab: 'materials',
      });
    }

    addNotification(db, {
      userId: client.id,
      title: `Comprovante de Serviço ${receiptNumber}`,
      message: `Atendimento "${apt.title}" concluído com assinaturas digitais.${materialsTotal > 0 ? ` Nota Fiscal de Materiais: R$ ${materialsTotal.toFixed(2)} (aguardando definição do Administrador).` : ' Sem custo adicional de materiais.'}`,
      level: 'info',
      relatedTab: 'invoices',
    });

    syncUpcomingNotifications(db);
    saveDb(db);
    return { appointment: apt, expense: createdExpense, receiptNumber };
  }

  // Admin: Definir ou Reconfigurar Forma de Desconto / Parcelamento da Nota Fiscal de Material (Regras Standard 50% vs Plus Cashback 4 Opções)
  const settleMatMatch = path.match(/^\/api\/admin\/material-expenses\/([^/]+)\/settle$/);
  if (settleMatMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const expense = db.materialExpenses.find((m) => m.id === settleMatMatch[1]);
    if (!expense) throw new Error('Nota de material não encontrada.');
    const allowReconfigure = Boolean(body?.reconfigure);
    if (
      !allowReconfigure &&
      expense.status !== 'Aguardando Escolha do Admin' &&
      expense.status !== 'Aguardando Parcelamento'
    ) {
      throw new Error('Esta nota fiscal de material já foi processada pelo Administrador.');
    }

    const client = db.users.find((u) => u.id === expense.clientId && u.role === 'client');
    if (!client) throw new Error('Cliente não encontrado.');

    const openCarne = getClientCarneInstallments(db, client.id).filter(
      (i) => i.status !== 'Pago',
    );
    const remainingMonths = openCarne.length;
    const isPlus = client.planModality === 'Plus Cashback';
    const rawMode = body?.billingMode as MaterialBillingMode | undefined;
    const allowExtraInstallments = Boolean(body?.allowExtraInstallments);
    const requestedInstallments = Math.max(1, Math.round(Number(body?.installments ?? 1)));
    const settledNow = new Date().toISOString();
    let touchedInvoices: Invoice[] = [];

    // Limpa vínculos anteriores desta nota em faturas ainda em aberto para evitar duplicação
    removeMaterialExpenseFromInvoices(db, client.id, expense.id);

    if (!isPlus) {
      // PLANO STANDARD: parcelamento em até 50% das parcelas restantes (ou até 24x se Admin liberar avulsos)
      const maxStandardInstallments = allowExtraInstallments
        ? 24
        : remainingMonths > 0
          ? Math.max(1, Math.ceil(remainingMonths * 0.5))
          : 24;

      if (requestedInstallments > maxStandardInstallments) {
        throw new Error(
          `No Plano Standard, com ${remainingMonths} parcela(s) restante(s) na fidelidade, o máximo padrão é 50% (${maxStandardInstallments}x).`,
        );
      }

      const amountToCharge = Number(
        (expense.remainingAmount > 0 ? expense.remainingAmount : expense.totalAmount).toFixed(2),
      );
      touchedInvoices = applyMaterialAmountToOpenInvoices(
        db,
        client,
        expense,
        amountToCharge,
        requestedInstallments,
        true,
      );

      const instVal = Number((amountToCharge / requestedInstallments).toFixed(2));
      expense.billingMode = 'standard_parcel';
      expense.installments = requestedInstallments;
      expense.installmentAmount = instVal;
      expense.remainingAmount = amountToCharge;
      expense.extraInstallmentsAllowed = allowExtraInstallments;
      expense.status = 'Parcelado';
      expense.adminDecisionSummary = `Plano Standard (${requestedInstallments}x de R$ ${instVal.toFixed(2)}): lançado nos próximos ${requestedInstallments} boleto(s) mensal(is).`;
    } else {
      // PLANO PLUS CASHBACK: 4 opções exclusivas escolhidas pelo Administrador
      const validModes: MaterialBillingMode[] = [
        'plus_full_next_boleto',
        'plus_parcel_boletos',
        'plus_vault_plus_parcel_cashback',
        'plus_vault_plus_next_boleto',
      ];
      if (!rawMode || !validModes.includes(rawMode)) {
        throw new Error('Selecione uma das 4 opções do plano Plus Cashback.');
      }

      const maxPlusInstallments = allowExtraInstallments
        ? 24
        : remainingMonths > 0
          ? remainingMonths
          : 24;
      expense.billingMode = rawMode;

      if (rawMode === 'plus_full_next_boleto') {
        // Opção 1: Pagar valor cheio no próximo boleto e deixar cashback acumulando
        const fullAmount = Number(expense.totalAmount.toFixed(2));
        touchedInvoices = applyMaterialAmountToOpenInvoices(
          db,
          client,
          expense,
          fullAmount,
          1,
          true,
        );
        expense.installments = 1;
        expense.installmentAmount = fullAmount;
        expense.remainingAmount = fullAmount;
        expense.cashbackShortfallRemaining = 0;
        expense.status = 'Parcelado';
        expense.adminDecisionSummary = `Plus Cashback (Opção 1): valor integral R$ ${fullAmount.toFixed(2)} lançado no próximo boleto; cofres Cashback mantidos acumulando.`;
      } else if (rawMode === 'plus_parcel_boletos') {
        // Opção 2: Dividir em até 100% do restante da fidelidade (ou até 24x) nos boletos e deixar cashback acumulando
        if (requestedInstallments > maxPlusInstallments) {
          throw new Error(
            `No Plus Cashback você pode dividir em até ${maxPlusInstallments}x.`,
          );
        }
        const fullAmount = Number(expense.totalAmount.toFixed(2));
        touchedInvoices = applyMaterialAmountToOpenInvoices(
          db,
          client,
          expense,
          fullAmount,
          requestedInstallments,
          true,
        );
        const instVal = Number((fullAmount / requestedInstallments).toFixed(2));
        expense.installments = requestedInstallments;
        expense.installmentAmount = instVal;
        expense.remainingAmount = fullAmount;
        expense.cashbackShortfallRemaining = 0;
        expense.extraInstallmentsAllowed = allowExtraInstallments;
        expense.status = 'Parcelado';
        expense.adminDecisionSummary = `Plus Cashback (Opção 2): R$ ${fullAmount.toFixed(2)} dividido em ${requestedInstallments}x de R$ ${instVal.toFixed(2)} nos próximos ${requestedInstallments} boleto(s); cofres Cashback mantidos acumulando.`;
      } else if (rawMode === 'plus_vault_plus_parcel_cashback') {
        // Opção 3: Descontar do cashback agora e parcelar eventual diferença nos próximos meses usando cashback futuro
        if (requestedInstallments > maxPlusInstallments) {
          throw new Error(
            `O parcelamento no cashback futuro pode ser feito em até ${maxPlusInstallments}x.`,
          );
        }
        const needVaultDeduct = (expense.cashbackDeducted ?? 0) === 0;
        const deductRes = needVaultDeduct
          ? deductFromVaultsInOrder(client, expense.totalAmount, expense.description, expense.id)
          : {
              clientVaultDeducted: expense.clientVaultDeducted ?? 0,
              bonusVaultDeducted: expense.bonusVaultDeducted ?? 0,
              cashbackDeducted: expense.cashbackDeducted ?? 0,
              remainingAmount: Number(
                Math.max(0, expense.totalAmount - (expense.cashbackDeducted ?? 0)).toFixed(2),
              ),
            };

        expense.clientVaultDeducted = deductRes.clientVaultDeducted;
        expense.bonusVaultDeducted = deductRes.bonusVaultDeducted;
        expense.cashbackDeducted = deductRes.cashbackDeducted;
        expense.remainingAmount = deductRes.remainingAmount;

        if (deductRes.remainingAmount <= 0) {
          expense.installments = 1;
          expense.installmentAmount = 0;
          expense.cashbackShortfallRemaining = 0;
          expense.status = 'Coberto pelo Cofre';
          expense.adminDecisionSummary = `Plus Cashback (Opção 3): R$ ${expense.totalAmount.toFixed(2)} abatido integralmente do cashback acumulado (sem diferença pendente).`;
        } else {
          const shortfall = deductRes.remainingAmount;
          const partVal = Number((shortfall / requestedInstallments).toFixed(2));
          expense.installments = requestedInstallments;
          expense.installmentAmount = partVal;
          expense.cashbackShortfallRemaining = shortfall;
          expense.cashbackInstallmentsTotal = requestedInstallments;
          expense.cashbackInstallmentsPaid = 0;
          expense.cashbackInstallmentAmount = partVal;
          expense.extraInstallmentsAllowed = allowExtraInstallments;
          expense.status = 'Desconto Programado no Cashback';
          expense.adminDecisionSummary = `Plus Cashback (Opção 3): abatido R$ ${deductRes.cashbackDeducted.toFixed(2)} do cashback atual; diferença de R$ ${shortfall.toFixed(2)} dividida em ${requestedInstallments}x de R$ ${partVal.toFixed(2)} para desconto automático nos próximos meses do Cashback.`;
          syncScheduledCashbackBreakdownOnInvoices(db, client, expense);
        }
      } else {
        // Opção 4 (plus_vault_plus_next_boleto): Descontar do cashback agora e cobrar/parcelar eventual diferença nos próximos boletos (1x até N meses)
        if (requestedInstallments > maxPlusInstallments) {
          throw new Error(
            `No Plus Cashback você pode dividir a diferença nos boletos em até ${maxPlusInstallments}x.`,
          );
        }
        const needVaultDeduct = (expense.cashbackDeducted ?? 0) === 0;
        const deductRes = needVaultDeduct
          ? deductFromVaultsInOrder(client, expense.totalAmount, expense.description, expense.id)
          : {
              clientVaultDeducted: expense.clientVaultDeducted ?? 0,
              bonusVaultDeducted: expense.bonusVaultDeducted ?? 0,
              cashbackDeducted: expense.cashbackDeducted ?? 0,
              remainingAmount: Number(
                Math.max(0, expense.totalAmount - (expense.cashbackDeducted ?? 0)).toFixed(2),
              ),
            };

        expense.clientVaultDeducted = deductRes.clientVaultDeducted;
        expense.bonusVaultDeducted = deductRes.bonusVaultDeducted;
        expense.cashbackDeducted = deductRes.cashbackDeducted;
        expense.remainingAmount = deductRes.remainingAmount;
        expense.cashbackShortfallRemaining = 0;

        if (deductRes.remainingAmount <= 0) {
          expense.installments = 1;
          expense.installmentAmount = 0;
          expense.status = 'Coberto pelo Cofre';
          expense.adminDecisionSummary = `Plus Cashback (Opção 4): R$ ${expense.totalAmount.toFixed(2)} abatido integralmente do cashback acumulado (sem saldo para boleto).`;
        } else {
          const shortfall = deductRes.remainingAmount;
          touchedInvoices = applyMaterialAmountToOpenInvoices(
            db,
            client,
            expense,
            shortfall,
            requestedInstallments,
            true,
          );
          const partVal = Number((shortfall / requestedInstallments).toFixed(2));
          expense.installments = requestedInstallments;
          expense.installmentAmount = partVal;
          expense.extraInstallmentsAllowed = allowExtraInstallments;
          expense.status = 'Parcelado';
          expense.adminDecisionSummary =
            requestedInstallments === 1
              ? `Plus Cashback (Opção 4): abatido R$ ${deductRes.cashbackDeducted.toFixed(2)} do cashback atual; diferença de R$ ${shortfall.toFixed(2)} lançada no próximo boleto mensal.`
              : `Plus Cashback (Opção 4): abatido R$ ${deductRes.cashbackDeducted.toFixed(2)} do cashback atual; diferença de R$ ${shortfall.toFixed(2)} dividida em ${requestedInstallments}x de R$ ${partVal.toFixed(2)} nos próximos ${requestedInstallments} boletos.`;
        }
      }
    }

    expense.settledAt = settledNow;
    expense.settledByName = current.name;

    addNotification(db, {
      userId: client.id,
      title: `Forma de Pagamento de Material Definida (${expense.receiptNumber || 'Nota'})`,
      message: expense.adminDecisionSummary || 'O Administrador definiu a cobrança dos materiais.',
      level: 'info',
      relatedTab: 'invoices',
    });

    saveDb(db);
    return { expense, updatedInvoices: touchedInvoices, updatedClient: sanitizeUser(client) };
  }

  // Admin: Aplicar ou Alterar Desconto em N Meses ou em Qualquer Parcela Específica do Cliente
  const clientDiscountMatch = path.match(/^\/api\/admin\/clients\/([^/]+)\/apply-discount$/);
  if (clientDiscountMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const client = db.users.find(
      (u) => u.id === clientDiscountMatch[1] && u.role === 'client',
    );
    if (!client) throw new Error('Cliente não encontrado.');

    const scope = body?.scope === 'single_invoice' ? 'single_invoice' : 'multi_months';
    const mode = body?.mode === 'fixed' ? 'fixed' : 'percent';
    const rawValue = Number(body?.value ?? 0);
    if (!Number.isFinite(rawValue) || rawValue < 0) {
      throw new Error('Informe um valor de desconto válido.');
    }
    if (mode === 'percent' && rawValue > 100) {
      throw new Error('A porcentagem de desconto deve ser entre 0% e 100%.');
    }

    const invoiceId = typeof body?.invoiceId === 'string' ? body.invoiceId : '';
    const monthsCount = Math.min(24, Math.max(1, Math.round(Number(body?.monthsCount ?? 1))));

    const allOpenInvoices = db.invoices
      .filter((i) => i.clientId === client.id && i.status !== 'Pago')
      .sort(
        (a, b) =>
          (a.installmentNumber ?? 999) - (b.installmentNumber ?? 999) ||
          a.dueDate.localeCompare(b.dueDate),
      );

    if (allOpenInvoices.length === 0) {
      throw new Error(
        'Este cliente não possui parcelas em aberto para aplicar desconto. Gere o carnê ou lance uma fatura primeiro.',
      );
    }

    let targets: Invoice[] = [];
    if (scope === 'single_invoice') {
      const exact = allOpenInvoices.find((i) => i.id === invoiceId);
      if (!exact) {
        throw new Error('Parcela não encontrada ou já consta como paga.');
      }
      targets = [exact];
    } else {
      const nonAvulsoOpen = allOpenInvoices.filter((i) => !i.isAvulsoMaterial);
      const pool = nonAvulsoOpen.length > 0 ? nonAvulsoOpen : allOpenInvoices;
      const startIdx = invoiceId ? Math.max(0, pool.findIndex((i) => i.id === invoiceId)) : 0;
      targets = pool.slice(startIdx, startIdx + monthsCount);
      if (targets.length === 0) {
        targets = pool.slice(0, monthsCount);
      }
    }

    for (const inv of targets) {
      const hasMonthlyBase = inv.baseMonthly > 0 || (inv.originalMonthlyPrice ?? 0) > 0;
      if (hasMonthlyBase) {
        const regularBase = Number(
          (inv.originalMonthlyPrice ?? inv.baseMonthly).toFixed(2),
        );
        const discountAmount =
          rawValue <= 0
            ? 0
            : mode === 'percent'
              ? Number(((regularBase * rawValue) / 100).toFixed(2))
              : Number(Math.min(regularBase, rawValue).toFixed(2));
        const nextBase = Math.max(0, Number((regularBase - discountAmount).toFixed(2)));
        if (discountAmount > 0) {
          inv.originalMonthlyPrice = regularBase;
          inv.discountAmount = discountAmount;
          inv.isFirstMonthDiscount = true;
          inv.customDiscountLabel =
            mode === 'percent'
              ? `${Number(rawValue.toFixed(2))}% OFF (Admin)`
              : `-R$ ${discountAmount.toFixed(2).replace('.', ',')} (Admin)`;
          inv.baseMonthly = nextBase;
        } else {
          inv.baseMonthly = regularBase;
          delete inv.originalMonthlyPrice;
          inv.discountAmount = 0;
          inv.isFirstMonthDiscount = false;
          delete inv.customDiscountLabel;
        }
        inv.totalAmount = Number(
          (inv.baseMonthly + (inv.extraMaterialAmount ?? 0)).toFixed(2),
        );
      } else {
        const regularExtra = Number(
          (inv.originalExtraMaterialAmount ?? inv.extraMaterialAmount).toFixed(2),
        );
        const discountAmount =
          rawValue <= 0
            ? 0
            : mode === 'percent'
              ? Number(((regularExtra * rawValue) / 100).toFixed(2))
              : Number(Math.min(regularExtra, rawValue).toFixed(2));
        const nextExtra = Math.max(0, Number((regularExtra - discountAmount).toFixed(2)));
        if (discountAmount > 0) {
          inv.originalExtraMaterialAmount = regularExtra;
          inv.discountAmount = discountAmount;
          inv.isFirstMonthDiscount = true;
          inv.customDiscountLabel =
            mode === 'percent'
              ? `${Number(rawValue.toFixed(2))}% OFF (Admin)`
              : `-R$ ${discountAmount.toFixed(2).replace('.', ',')} (Admin)`;
          inv.extraMaterialAmount = nextExtra;
        } else {
          inv.extraMaterialAmount = regularExtra;
          delete inv.originalExtraMaterialAmount;
          inv.discountAmount = 0;
          inv.isFirstMonthDiscount = false;
          delete inv.customDiscountLabel;
        }
        inv.totalAmount = Number((inv.baseMonthly + inv.extraMaterialAmount).toFixed(2));
      }
      inv.pixCode = buildSimulatedPixCode(inv.id, client.name, inv.totalAmount);
    }

    const discountDesc =
      rawValue <= 0
        ? `Desconto removido de ${targets.length} parcela(s).`
        : mode === 'percent'
          ? `Desconto de ${Number(rawValue.toFixed(2))}% aplicado em ${targets.length} parcela(s).`
          : `Desconto de R$ ${Number(rawValue.toFixed(2)).toFixed(2).replace('.', ',')} aplicado em ${targets.length} parcela(s).`;

    addNotification(db, {
      userId: client.id,
      title: rawValue <= 0 ? 'Ajuste de Fatura Atualizado' : 'Novo Desconto Aplicado nas Suas Parcelas',
      message: `${discountDesc} Confira os valores atualizados em Meus Boletos.`,
      level: 'info',
      relatedTab: 'invoices',
    });

    saveDb(db);
    return { updatedInvoices: targets, summary: discountDesc };
  }

  // Admin: Parcelar gasto de material pendente na fila (mantido para compatibilidade respeitando regra Standard 50%)
  const parcelMatMatch = path.match(/^\/api\/admin\/material-expenses\/([^/]+)\/parcel$/);
  if (parcelMatMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const expense = db.materialExpenses.find((m) => m.id === parcelMatMatch[1]);
    if (!expense) throw new Error('Registro de material não encontrado.');
    if (expense.remainingAmount <= 0) {
      throw new Error('Este material já foi totalmente coberto pelos cofres.');
    }
    if (expense.status === 'Parcelado') {
      throw new Error('Este gasto de material já foi parcelado.');
    }

    const client = db.users.find((u) => u.id === expense.clientId && u.role === 'client');
    if (!client) throw new Error('Cliente não encontrado.');

    const allowExtraInstallments = Boolean(body?.allowExtraInstallments);
    const openCarne = getClientCarneInstallments(db, client.id).filter(
      (i) => i.status !== 'Pago',
    );
    const requestedInstallments = Math.max(1, Math.round(Number(body?.installments ?? 1)));

    if (!allowExtraInstallments) {
      if (openCarne.length === 0) {
        throw new Error(
          'Não há parcelas em aberto no carnê deste cliente. Ative a opção manual do Administrador para gerar boletos avulsos extras.',
        );
      }
      const maxAllowed =
        client.planModality === 'Plus Cashback'
          ? openCarne.length
          : Math.max(1, Math.ceil(openCarne.length * 0.5));
      if (requestedInstallments > maxAllowed) {
        throw new Error(
          client.planModality === 'Plus Cashback'
            ? `Restam apenas ${openCarne.length} parcela(s) em aberto no carnê.`
            : `No Plano Standard, com ${openCarne.length} parcela(s) restante(s), o máximo é 50% (${maxAllowed}x).`,
        );
      }
    } else if (requestedInstallments > 24) {
      throw new Error('Limite máximo de 24 parcelas.');
    }

    const touchedInvoices = applyMaterialAmountToOpenInvoices(
      db,
      client,
      expense,
      expense.remainingAmount,
      requestedInstallments,
      allowExtraInstallments,
    );

    expense.installments = requestedInstallments;
    expense.installmentAmount = Number((expense.remainingAmount / requestedInstallments).toFixed(2));
    expense.status = 'Parcelado';
    expense.extraInstallmentsAllowed = allowExtraInstallments;
    expense.settledAt = new Date().toISOString();
    expense.settledByName = current.name;

    addNotification(db, {
      userId: client.id,
      title: `Material Parcelado (${requestedInstallments}x)`,
      message: `O saldo restante de R$ ${expense.remainingAmount.toFixed(2)} referente a "${expense.description}" foi parcelado em ${requestedInstallments}x nas suas faturas.`,
      level: 'info',
      relatedTab: 'invoices',
    });

    saveDb(db);
    return { expense, updatedInvoices: touchedInvoices };
  }

  // Notificações lidas
  if (path === '/api/notifications/read' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    const notifId = typeof body?.id === 'string' ? body.id : null;

    for (const n of db.notifications) {
      const belongsToCurrent =
        current.role === 'admin'
          ? n.userId === 'admin'
          : current.role === 'employee'
            ? n.userId === 'employee' || n.userId === current.id
            : n.userId === current.id;
      if (belongsToCurrent && (!notifId || n.id === notifId)) {
        n.read = true;
      }
    }
    saveDb(db);
    return { ok: true };
  }

  // Avaliações: Cliente envia avaliação de serviço concluído
  if (path === '/api/reviews' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') {
      throw new Error('Apenas clientes podem registrar avaliações.');
    }

    const rating = Math.round(Number(body?.rating ?? 0));
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      throw new Error('Selecione uma nota de 1 a 5 estrelas.');
    }

    const rawType = body?.type;
    const type: ServiceReviewType =
      rawType === 'Elogio' || rawType === 'Reclamação' || rawType === 'Comentário'
        ? rawType
        : 'Comentário';

    const comment = typeof body?.comment === 'string' ? body.comment.trim() : '';
    if (!comment) {
      throw new Error('Escreva seu comentário, elogio ou reclamação antes de enviar.');
    }

    const rawPhotos = Array.isArray(body?.photos) ? body.photos : [];
    if (rawPhotos.length > 3) {
      throw new Error('Você pode enviar no máximo 3 fotos por avaliação.');
    }

    const MAX_REVIEW_PHOTO_BYTES = 5 * 1024 * 1024;
    const photos: ServiceReviewPhoto[] = rawPhotos
      .filter(
        (p: unknown): p is ServiceReviewPhoto =>
          Boolean(p) &&
          typeof p === 'object' &&
          typeof (p as ServiceReviewPhoto).dataUrl === 'string' &&
          (p as ServiceReviewPhoto).dataUrl.length > 0,
      )
      .slice(0, 3)
      .map((p) => {
        if (
          typeof p.sizeBytes === 'number' &&
          Number.isFinite(p.sizeBytes) &&
          p.sizeBytes > MAX_REVIEW_PHOTO_BYTES
        ) {
          throw new Error('Cada foto da avaliação pode ter no máximo 5 MB.');
        }
        return {
          id: typeof p.id === 'string' && p.id ? p.id : randomId('revp'),
          dataUrl: p.dataUrl,
          name: typeof p.name === 'string' ? p.name : undefined,
          sizeBytes:
            typeof p.sizeBytes === 'number' && Number.isFinite(p.sizeBytes)
              ? p.sizeBytes
              : undefined,
        };
      });

    const serviceRequestId =
      typeof body?.serviceRequestId === 'string' && body.serviceRequestId.trim()
        ? body.serviceRequestId.trim()
        : undefined;

    let serviceName =
      typeof body?.serviceName === 'string' ? body.serviceName.trim() : '';
    let roomName =
      typeof body?.roomName === 'string' ? body.roomName.trim() : undefined;
    let assignedEmployeeNames: string[] | undefined;
    let matchedServiceRequest: ServiceRequest | undefined;

    if (serviceRequestId) {
      const sReq = db.serviceRequests.find(
        (r) => r.id === serviceRequestId && r.clientId === current.id,
      );
      if (!sReq) {
        throw new Error('Solicitação de serviço não encontrada.');
      }
      if (sReq.status !== 'Concluído') {
        throw new Error('A avaliação só é liberada após a conclusão do serviço.');
      }
      if (db.reviews.some((r) => r.serviceRequestId === serviceRequestId)) {
        throw new Error('Este serviço concluído já foi avaliado.');
      }
      matchedServiceRequest = sReq;
      serviceName = sReq.serviceName;
      roomName = sReq.roomName;
      assignedEmployeeNames = sReq.assignedEmployeeNames;
    } else if (!serviceName) {
      serviceName = 'Atendimento Fabik Premium';
    }

    const shareNow = Boolean(body?.sharedWithCommunity);
    const nowIso = new Date().toISOString();

    const review: ServiceReview = {
      id: randomId('rev'),
      serviceRequestId,
      clientId: current.id,
      clientName: current.name,
      serviceName,
      roomName,
      assignedEmployeeNames,
      rating,
      type,
      comment,
      photos,
      sharedWithCommunity: shareNow,
      sharedAt: shareNow ? nowIso : undefined,
      likedByUserIds: [],
      receivedAfterClientFollowUp: Boolean(matchedServiceRequest?.reviewFollowUpAt),
      clientFollowUpAt: matchedServiceRequest?.reviewFollowUpAt,
      clientFollowUpByName: matchedServiceRequest?.reviewFollowUpByName,
      createdAt: nowIso,
    };

    db.reviews.unshift(review);
    addNotification(db, {
      userId: 'admin',
      title: `Nova Avaliação Recebida (${type} · ${rating}★)`,
      message: `${current.name} avaliou "${serviceName}" com ${rating} estrela(s): "${comment.slice(0, 90)}${comment.length > 90 ? '...' : ''}"`,
      level: type === 'Reclamação' ? 'warning' : 'info',
      relatedTab: 'reviews',
    });

    saveDb(db);
    return review;
  }

  // Admin: Registrar Retorno ao Cliente para solicitação concluída sem avaliação
  const reviewFollowUpMatch = path.match(
    /^\/api\/admin\/service-requests\/([^/]+)\/review-followup$/,
  );
  if (reviewFollowUpMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') {
      throw new Error('Apenas o Administrador pode registrar retorno ao cliente.');
    }

    const sReq = db.serviceRequests.find((r) => r.id === reviewFollowUpMatch[1]);
    if (!sReq) {
      throw new Error('Solicitação de serviço não encontrada.');
    }
    if (sReq.status !== 'Concluído') {
      throw new Error(
        'O retorno solicitando avaliação só pode ser registrado para serviços concluídos.',
      );
    }

    const note = typeof body?.note === 'string' ? body.note.trim() : '';
    const nowIso = new Date().toISOString();
    sReq.reviewFollowUpAt = nowIso;
    sReq.reviewFollowUpById = current.id;
    sReq.reviewFollowUpByName = current.name;
    if (note) {
      sReq.reviewFollowUpNote = note;
    }

    addNotification(db, {
      userId: sReq.clientId,
      title: 'Sua avaliação é muito importante para a Fabik',
      message: `Entramos em contato sobre o serviço concluído "${sReq.serviceName}". Acesse a aba Avaliações para deixar sua nota e comentário.`,
      level: 'info',
      relatedTab: 'reviews',
    });

    saveDb(db);
    return sReq;
  }

  // Avaliações: Compartilhar / remover avaliação da comunidade Amigos Fabik Premium
  const reviewShareMatch = path.match(/^\/api\/reviews\/([^/]+)\/share$/);
  if (reviewShareMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'client') {
      throw new Error('Apenas o cliente autor pode compartilhar sua avaliação na comunidade.');
    }

    const review = db.reviews.find((r) => r.id === reviewShareMatch[1]);
    if (!review) throw new Error('Avaliação não encontrada.');
    if (review.clientId !== current.id) {
      throw new Error('Você só pode compartilhar suas próprias avaliações.');
    }

    const nextShared = body?.shared !== false;
    review.sharedWithCommunity = nextShared;
    if (nextShared) {
      review.sharedAt = new Date().toISOString();
    }

    saveDb(db);
    return review;
  }

  // Avaliações: Curtir / descurtir avaliação compartilhada
  const reviewLikeMatch = path.match(/^\/api\/reviews\/([^/]+)\/like$/);
  if (reviewLikeMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    const review = db.reviews.find((r) => r.id === reviewLikeMatch[1]);
    if (!review) throw new Error('Avaliação não encontrada.');
    if (
      !review.sharedWithCommunity &&
      review.clientId !== current.id &&
      current.role !== 'admin'
    ) {
      throw new Error('Esta avaliação não está compartilhada na comunidade.');
    }

    const alreadyLiked = review.likedByUserIds.includes(current.id);
    if (alreadyLiked) {
      review.likedByUserIds = review.likedByUserIds.filter((id) => id !== current.id);
    } else {
      review.likedByUserIds = [...review.likedByUserIds, current.id];
    }

    saveDb(db);
    return review;
  }

  // Avaliações: Resposta única e não editável (1x Empresa/Admin e 1x Cliente autor após resposta da empresa)
  const reviewReplyMatch = path.match(/^\/api\/reviews\/([^/]+)\/reply$/);
  if (reviewReplyMatch && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    const review = db.reviews.find((r) => r.id === reviewReplyMatch[1]);
    if (!review) throw new Error('Avaliação não encontrada.');

    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!message) {
      throw new Error('Escreva sua resposta antes de enviar.');
    }

    const nowIso = new Date().toISOString();

    if (current.role === 'admin') {
      if (review.companyReply) {
        throw new Error(
          'A empresa já enviou uma resposta para esta avaliação. Após enviada, não é possível editar ou responder novamente.',
        );
      }
      const reply: ServiceReviewReply = {
        id: randomId('rep'),
        authorId: current.id,
        authorName: 'Fabik · Fabik Premium · Fabik Reformas',
        authorRole: 'admin',
        message,
        createdAt: nowIso,
      };
      review.companyReply = reply;

      addNotification(db, {
        userId: review.clientId,
        title: 'A Fabik Premium respondeu sua avaliação',
        message: `Resposta oficial sobre "${review.serviceName}": "${message.slice(0, 90)}${message.length > 90 ? '...' : ''}"`,
        level: 'info',
        relatedTab: 'reviews',
      });

      saveDb(db);
      return review;
    }

    if (current.role === 'client') {
      if (review.clientId !== current.id) {
        throw new Error(
          'Você não pode comentar em avaliações de outros clientes. Apenas curtir e compartilhar.',
        );
      }
      if (!review.companyReply) {
        throw new Error(
          'Você poderá enviar sua resposta única assim que o administrador responder à sua avaliação.',
        );
      }
      if (review.clientReply) {
        throw new Error(
          'Você já respondeu à mensagem da empresa nesta avaliação. Após enviada, a resposta não pode ser editada.',
        );
      }

      const reply: ServiceReviewReply = {
        id: randomId('rep'),
        authorId: current.id,
        authorName: current.name,
        authorRole: 'client',
        message,
        createdAt: nowIso,
      };
      review.clientReply = reply;

      addNotification(db, {
        userId: 'admin',
        title: `Réplica de ${current.name} na Avaliação`,
        message: `${current.name} respondeu ao seu comentário em "${review.serviceName}": "${message.slice(0, 90)}${message.length > 90 ? '...' : ''}"`,
        level: 'info',
        relatedTab: 'reviews',
      });

      saveDb(db);
      return review;
    }

    throw new Error('Somente o Administrador ou o cliente autor podem responder nesta avaliação.');
  }

  // Admin: Apagar todas as avaliações/comentários (ou lista específica)
  if (path === '/api/admin/reviews' && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const deletedCount = db.reviews.length;
    db.reviews = [];
    saveDb(db);
    return { ok: true, deletedCount };
  }

  // Admin: Apagar uma avaliação/comentário específico
  const reviewDeleteMatch = path.match(/^\/api\/admin\/reviews\/([^/]+)$/);
  if (reviewDeleteMatch && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const idx = db.reviews.findIndex((r) => r.id === reviewDeleteMatch[1]);
    if (idx === -1) throw new Error('Avaliação não encontrada.');

    db.reviews.splice(idx, 1);
    saveDb(db);
    return { ok: true };
  }

  // Admin: Salvar relatório administrativo
  if (path === '/api/admin/reports' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    const b = (body ?? {}) as {
      title?: string;
      category?: AdminReportCategory;
      dateFrom?: string;
      dateTo?: string;
      clientId?: string;
      clientName?: string;
      employeeId?: string;
      employeeName?: string;
      notes?: string;
      kpis?: AdminReportKpi[];
      columns?: string[];
      rows?: string[][];
    };

    const title = String(b.title || '').trim();
    if (!title) throw new Error('Informe o título do relatório antes de salvar.');
    if (!b.category) throw new Error('Selecione a categoria do relatório.');
    if (!Array.isArray(b.columns) || b.columns.length === 0) {
      throw new Error('O relatório precisa conter colunas válidas.');
    }

    if (!Array.isArray(db.adminReports)) {
      db.adminReports = [];
    }

    const now = new Date();
    const year = now.getFullYear();
    const sameYearCount = db.adminReports.filter((rep) =>
      rep.code.startsWith(`REL-${year}-`),
    ).length;
    const seq = String(sameYearCount + 1).padStart(3, '0');
    let code = `REL-${year}-${seq}`;
    let bump = sameYearCount + 1;
    while (db.adminReports.some((rep) => rep.code === code)) {
      bump += 1;
      code = `REL-${year}-${String(bump).padStart(3, '0')}`;
    }

    const newReport: AdminReport = {
      id: randomId('rep'),
      code,
      title,
      category: b.category,
      dateFrom: b.dateFrom?.trim() || undefined,
      dateTo: b.dateTo?.trim() || undefined,
      clientId: b.clientId?.trim() || undefined,
      clientName: b.clientName?.trim() || undefined,
      employeeId: b.employeeId?.trim() || undefined,
      employeeName: b.employeeName?.trim() || undefined,
      notes: b.notes?.trim() || undefined,
      kpis: Array.isArray(b.kpis)
        ? b.kpis.map((k) => ({
            label: String(k.label || ''),
            value: String(k.value || ''),
            hint: k.hint ? String(k.hint) : undefined,
          }))
        : [],
      columns: b.columns.map((c) => String(c)),
      rows: Array.isArray(b.rows)
        ? b.rows.map((r) => (Array.isArray(r) ? r.map((cell) => String(cell ?? '')) : []))
        : [],
      createdById: current.id,
      createdByName: current.name,
      createdAt: now.toISOString(),
    };

    db.adminReports.unshift(newReport);
    saveDb(db);
    return newReport;
  }

  // Admin: Atualizar título/observações de um relatório salvo
  const reportUpdateMatch = path.match(/^\/api\/admin\/reports\/([^/]+)$/);
  if (reportUpdateMatch && upperMethod === 'PUT') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    if (!Array.isArray(db.adminReports)) db.adminReports = [];
    const report = db.adminReports.find((r) => r.id === reportUpdateMatch[1]);
    if (!report) throw new Error('Relatório não encontrado.');

    const b = (body ?? {}) as { title?: string; notes?: string };
    const nextTitle = typeof b.title === 'string' ? b.title.trim() : report.title;
    if (!nextTitle) throw new Error('O título do relatório não pode ficar em branco.');

    report.title = nextTitle;
    if (b.notes !== undefined) {
      report.notes = b.notes.trim() || undefined;
    }
    report.updatedAt = new Date().toISOString();

    saveDb(db);
    return report;
  }

  // Admin: Excluir relatório salvo
  if (reportUpdateMatch && upperMethod === 'DELETE') {
    const current = await getCurrentUserOrThrow(db);
    if (current.role !== 'admin') throw new Error('Acesso restrito ao Administrador.');

    if (!Array.isArray(db.adminReports)) db.adminReports = [];
    const idx = db.adminReports.findIndex((r) => r.id === reportUpdateMatch[1]);
    if (idx === -1) throw new Error('Relatório não encontrado.');

    db.adminReports.splice(idx, 1);
    saveDb(db);
    return { ok: true };
  }

  // Admin: Apagar todos os dados operacionais atuais (somente Diretores)
  if (path === '/api/admin/reset-all-data' && upperMethod === 'POST') {
    const current = await getCurrentUserOrThrow(db);
    if (!isDirectorUser(current)) {
      throw new Error('Somente os Diretores têm permissão para apagar os dados atuais do sistema.');
    }

    const confirmPhrase =
      typeof body?.confirmPhrase === 'string' ? body.confirmPhrase.trim().toUpperCase() : '';
    if (confirmPhrase !== 'APAGAR') {
      throw new Error('Digite APAGAR para confirmar a exclusão de todos os dados atuais.');
    }

    const retainedAdmins: StoredUser[] = db.users
      .filter((u) => u.role === 'admin')
      .map((admin) => ({
        ...admin,
        communicationEvidences: undefined,
        dossierAdminSignature: undefined,
        dossierAdminSignedAt: undefined,
        dossierSentToClientAt: undefined,
        dossierClientDownloadedAt: undefined,
        dossierClientSignature: undefined,
        dossierClientSignedAt: undefined,
        closureStatus: undefined,
      }));

    if (retainedAdmins.length === 0) {
      retainedAdmins.push({ ...current });
    }

    db.protocolCounter = 0;
    db.users = retainedAdmins;
    db.unregisteredLeads = [];
    db.inspections = [];
    db.appointments = [];
    db.serviceRequests = [];
    db.materialExpenses = [];
    db.toolNotes = [];
    db.employeeMaterialNotes = [];
    db.invoices = [];
    db.notifications = [];
    db.reviews = [];
    db.adminReports = [];
    db.cancellationLogs = [];

    saveDb(db);
    await clearAllMediaStorage();
    return { ok: true, wipedAt: new Date().toISOString() };
  }

  throw new Error(`Operação não suportada: ${upperMethod} ${path}`);
}


