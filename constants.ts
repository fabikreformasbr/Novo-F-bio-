import type {
  Appointment,
  FidelityMonths,
  GlobalPlanPricingConfig,
  GlobalPlanRoomItem,
  Inspection,
  InspectionCounts,
  InspectionRoom,
  PlanProposalMap,
  PlanTier,
  PromoDiscountConfig,
  RoomPricingKey,
  RoomUnitPrices,
  ServiceCategory,
  TierPricingRule,
  UserPublic,
} from './types';

export const FIRST_MONTH_DISCOUNT_RATE = 0.5;

export const DEFAULT_PROMO_DISCOUNT: PromoDiscountConfig = {
  durationMonths: 1,
  mode: 'percent',
  months: [
    { percent: 50, fixedAmount: 20 },
    { percent: 25, fixedAmount: 10 },
    { percent: 10, fixedAmount: 5 },
  ],
};

export function clonePromoDiscount(
  promo?: PromoDiscountConfig | null,
): PromoDiscountConfig {
  const src = promo ?? DEFAULT_PROMO_DISCOUNT;
  const rawDur = Number(src.durationMonths);
  const dur = Number.isFinite(rawDur)
    ? Math.min(24, Math.max(0, Math.round(rawDur)))
    : 1;
  const mode = src.mode === 'fixed' ? 'fixed' : 'percent';
  const normMonth = (m?: { percent?: number; fixedAmount?: number }) => ({
    percent: Math.min(100, Math.max(0, Number(Number(m?.percent ?? 0).toFixed(2)))),
    fixedAmount: Math.max(0, Number(Number(m?.fixedAmount ?? 0).toFixed(2))),
  });
  const baseMonths = Array.isArray(src.months) && src.months.length > 0
    ? src.months.map((m) => normMonth(m))
    : DEFAULT_PROMO_DISCOUNT.months.map((m) => normMonth(m));
  const targetLen = Math.max(3, dur, baseMonths.length);
  const lastDefined = baseMonths[baseMonths.length - 1] ?? normMonth(DEFAULT_PROMO_DISCOUNT.months[0]);
  while (baseMonths.length < targetLen) {
    const idx = baseMonths.length;
    baseMonths.push(
      idx < DEFAULT_PROMO_DISCOUNT.months.length
        ? normMonth(DEFAULT_PROMO_DISCOUNT.months[idx])
        : { ...lastDefined },
    );
  }
  return {
    durationMonths: dur,
    mode,
    months: baseMonths,
  };
}

export function calculateMonthDiscountedPrice(
  regularMonthly: number,
  monthIndex1Based: number,
  promo?: PromoDiscountConfig | null,
): {
  finalPrice: number;
  discountAmount: number;
  badgeText: string;
  hasDiscount: boolean;
} {
  const safeRegular = Math.max(0, Number(regularMonthly || 0));
  const cfg = clonePromoDiscount(promo);
  if (monthIndex1Based < 1 || monthIndex1Based > cfg.durationMonths || safeRegular <= 0) {
    return {
      finalPrice: Number(safeRegular.toFixed(2)),
      discountAmount: 0,
      badgeText: '',
      hasDiscount: false,
    };
  }
  const monthCfg =
    cfg.months[monthIndex1Based - 1] ?? cfg.months[cfg.months.length - 1] ?? { percent: 0, fixedAmount: 0 };
  if (cfg.mode === 'fixed') {
    const rawDiscount = Math.max(0, Number(monthCfg.fixedAmount || 0));
    const discountAmount = Number(Math.min(safeRegular, rawDiscount).toFixed(2));
    const finalPrice = Math.max(0, Number((safeRegular - discountAmount).toFixed(2)));
    return {
      finalPrice,
      discountAmount,
      badgeText: discountAmount > 0 ? `-R$ ${discountAmount.toFixed(2).replace('.', ',')}` : '',
      hasDiscount: discountAmount > 0,
    };
  }
  const pct = Math.min(100, Math.max(0, Number(monthCfg.percent || 0)));
  const discountAmount = Number(((safeRegular * pct) / 100).toFixed(2));
  const finalPrice = Math.max(0, Number((safeRegular - discountAmount).toFixed(2)));
  return {
    finalPrice,
    discountAmount,
    badgeText: pct > 0 ? `${pct}% OFF` : '',
    hasDiscount: discountAmount > 0,
  };
}

export function formatPromoSummaryText(promo?: PromoDiscountConfig | null): string {
  const cfg = clonePromoDiscount(promo);
  if (cfg.durationMonths === 0) {
    return 'Sem desconto promocional nos primeiros meses';
  }
  const parts: string[] = [];
  for (let i = 0; i < cfg.durationMonths; i += 1) {
    const m = cfg.months[i] ?? cfg.months[cfg.months.length - 1] ?? { percent: 0, fixedAmount: 0 };
    const label =
      cfg.mode === 'fixed'
        ? `-R$ ${Number(m.fixedAmount || 0).toFixed(2).replace('.', ',')}`
        : `${Number(m.percent || 0)}% OFF`;
    parts.push(`${i + 1}º mês: ${label}`);
  }
  return parts.join(' · ');
}

export function applyFirstMonthDiscount(
  monthlyPrice: number,
  promo?: PromoDiscountConfig | null,
): number {
  return calculateMonthDiscountedPrice(monthlyPrice, 1, promo).finalPrice;
}

export function isUserCreditsActive(user: Pick<UserPublic, 'status' | 'creditsActive'>): boolean {
  if (user.status !== 'Assinante Ativo' && user.status !== 'Cancelamento Solicitado') {
    return false;
  }
  return user.creditsActive !== false;
}

export const ROOM_PRICING_FIELDS: Array<{
  key: RoomPricingKey;
  label: string;
  unitLabel: string;
  defaultPrice: number;
  isRoomType: boolean;
  keywords: string[];
}> = [
  { key: 'bathrooms', label: 'Banheiro', unitLabel: 'por banheiro', defaultPrice: 12, isRoomType: true, keywords: ['banheiro', 'lavabo'] },
  { key: 'kitchens', label: 'Cozinha', unitLabel: 'por cozinha', defaultPrice: 15, isRoomType: true, keywords: ['cozinha'] },
  { key: 'bedrooms', label: 'Quarto', unitLabel: 'por quarto', defaultPrice: 8, isRoomType: true, keywords: ['quarto', 'dormitório', 'dormitorio', 'suíte', 'suite'] },
  { key: 'livingRooms', label: 'Sala', unitLabel: 'por sala', defaultPrice: 8, isRoomType: true, keywords: ['sala'] },
  { key: 'balconies', label: 'Varanda', unitLabel: 'por varanda', defaultPrice: 8, isRoomType: true, keywords: ['varanda', 'sacada'] },
  { key: 'offices', label: 'Escritório', unitLabel: 'por escritório', defaultPrice: 10, isRoomType: true, keywords: ['escritório', 'escritorio', 'home office'] },
  { key: 'serviceAreas', label: 'Área de Serviço', unitLabel: 'por área', defaultPrice: 8, isRoomType: true, keywords: ['área de serviço', 'area de servico', 'lavanderia'] },
  { key: 'penthouses', label: 'Cobertura', unitLabel: 'por cobertura', defaultPrice: 20, isRoomType: true, keywords: ['cobertura'] },
  { key: 'pools', label: 'Piscina', unitLabel: 'por piscina', defaultPrice: 30, isRoomType: true, keywords: ['piscina'] },
  { key: 'bbqs', label: 'Churrasqueira', unitLabel: 'por churrasqueira', defaultPrice: 15, isRoomType: true, keywords: ['churrasqueira', 'área gourmet', 'area gourmet'] },
  { key: 'floors', label: 'Andar / Pavimento', unitLabel: 'por andar', defaultPrice: 10, isRoomType: false, keywords: [] },
  { key: 'distanceKm', label: 'Deslocamento (KM)', unitLabel: 'por km', defaultPrice: 1.5, isRoomType: false, keywords: [] },
];

export const DEFAULT_PLAN_ROOM_ITEMS: GlobalPlanRoomItem[] = ROOM_PRICING_FIELDS.map((f) => ({
  key: f.key,
  label: f.label,
  unitLabel: f.unitLabel,
  price: f.defaultPrice,
  isRoomType: f.isRoomType,
  keywords: [...f.keywords],
}));

export const DEFAULT_ROOM_UNIT_PRICES: RoomUnitPrices = {
  bathrooms: 12,
  kitchens: 15,
  bedrooms: 8,
  livingRooms: 8,
  balconies: 8,
  offices: 10,
  serviceAreas: 8,
  penthouses: 20,
  pools: 30,
  bbqs: 15,
  floors: 10,
  distanceKm: 1.5,
};

export const DEFAULT_PLAN_PRICING_CONFIG: GlobalPlanPricingConfig = {
  unitPrices: { ...DEFAULT_ROOM_UNIT_PRICES },
  roomItems: DEFAULT_PLAN_ROOM_ITEMS.map((item) => ({
    ...item,
    keywords: item.keywords ? [...item.keywords] : undefined,
  })),
  tiers: {
    basico: {
      baseStandard: 19.9,
      plusExtra: 10,
      plusExtraMode: 'fixed',
      plusExtraPercent: 20,
      monthlyCashback: 15,
      cashbackMode: 'fixed',
      cashbackPercentOfExtra: 50,
      roomMultiplier: 1.0,
    },
    comfort: {
      baseStandard: 49.9,
      plusExtra: 20,
      plusExtraMode: 'fixed',
      plusExtraPercent: 20,
      monthlyCashback: 30,
      cashbackMode: 'fixed',
      cashbackPercentOfExtra: 50,
      roomMultiplier: 1.25,
    },
    corporativo: {
      baseStandard: 129.9,
      plusExtra: 50,
      plusExtraMode: 'fixed',
      plusExtraPercent: 25,
      monthlyCashback: 70,
      cashbackMode: 'fixed',
      cashbackPercentOfExtra: 50,
      roomMultiplier: 1.8,
    },
  },
  promoDiscount: clonePromoDiscount(DEFAULT_PROMO_DISCOUNT),
};

const STANDARD_COUNT_KEY_SET = new Set<string>(ROOM_PRICING_FIELDS.map((f) => f.key));

export function getConfiguredRoomItems(
  config?: GlobalPlanPricingConfig | null,
): GlobalPlanRoomItem[] {
  if (config?.roomItems && config.roomItems.length > 0) {
    return config.roomItems.map((item) => {
      const fallbackField = ROOM_PRICING_FIELDS.find((f) => f.key === item.key);
      const rawPrice =
        item.price !== undefined && Number.isFinite(Number(item.price))
          ? Number(item.price)
          : Number(config.unitPrices?.[item.key] ?? fallbackField?.defaultPrice ?? 0);
      const cleanLabel = (item.label || fallbackField?.label || 'Cômodo').trim();
      return {
        key: item.key,
        label: cleanLabel,
        unitLabel: (item.unitLabel || fallbackField?.unitLabel || `por ${cleanLabel.toLowerCase()}`).trim(),
        price: Number(Math.max(0, rawPrice).toFixed(2)),
        isRoomType: item.isRoomType ?? fallbackField?.isRoomType ?? true,
        keywords:
          item.keywords && item.keywords.length > 0
            ? [...item.keywords]
            : fallbackField?.keywords
              ? [...fallbackField.keywords]
              : [cleanLabel.toLowerCase()],
      };
    });
  }

  return ROOM_PRICING_FIELDS.map((f) => ({
    key: f.key,
    label: f.label,
    unitLabel: f.unitLabel,
    price: Number(Math.max(0, Number(config?.unitPrices?.[f.key] ?? f.defaultPrice)).toFixed(2)),
    isRoomType: f.isRoomType,
    keywords: [...f.keywords],
  }));
}

export function buildUnitPricesFromRoomItems(items: GlobalPlanRoomItem[]): RoomUnitPrices {
  const result: RoomUnitPrices = {};
  for (const item of items) {
    const val = Number(item.price ?? 0);
    result[item.key] = Number((Number.isFinite(val) && val >= 0 ? val : 0).toFixed(2));
  }
  return result;
}

function normalizeTierRule(
  rule: Partial<TierPricingRule> | undefined,
  fallback: TierPricingRule,
): TierPricingRule {
  return {
    baseStandard: Number(rule?.baseStandard ?? fallback.baseStandard),
    plusExtra: Number(rule?.plusExtra ?? fallback.plusExtra),
    plusExtraMode: rule?.plusExtraMode === 'percent' ? 'percent' : 'fixed',
    plusExtraPercent: Number(rule?.plusExtraPercent ?? fallback.plusExtraPercent ?? 20),
    monthlyCashback: Number(rule?.monthlyCashback ?? fallback.monthlyCashback),
    cashbackMode: rule?.cashbackMode === 'percent' ? 'percent' : 'fixed',
    cashbackPercentOfExtra: Number(
      rule?.cashbackPercentOfExtra ?? fallback.cashbackPercentOfExtra ?? 50,
    ),
    roomMultiplier: Number(rule?.roomMultiplier ?? fallback.roomMultiplier),
  };
}

export function clonePlanPricingConfig(
  config?: GlobalPlanPricingConfig | null,
): GlobalPlanPricingConfig {
  const source = config ?? DEFAULT_PLAN_PRICING_CONFIG;
  const roomItems = getConfiguredRoomItems(source);
  return {
    roomItems,
    unitPrices: buildUnitPricesFromRoomItems(roomItems),
    tiers: {
      basico: normalizeTierRule(
        source.tiers?.basico,
        DEFAULT_PLAN_PRICING_CONFIG.tiers.basico,
      ),
      comfort: normalizeTierRule(
        source.tiers?.comfort,
        DEFAULT_PLAN_PRICING_CONFIG.tiers.comfort,
      ),
      corporativo: normalizeTierRule(
        source.tiers?.corporativo,
        DEFAULT_PLAN_PRICING_CONFIG.tiers.corporativo,
      ),
    },
    promoDiscount: clonePromoDiscount(source.promoDiscount),
    clientVaultMonthlyCorrectionRate: source.clientVaultMonthlyCorrectionRate,
    supportWhatsapp: source.supportWhatsapp,
    supportPhone: source.supportPhone,
    updatedAt: source.updatedAt,
  };
}

export function isCountableRoomItem(item: GlobalPlanRoomItem): boolean {
  return item.isRoomType !== false && item.key !== 'floors' && item.key !== 'distanceKm';
}

export function computeTotalRoomsCount(
  counts?: InspectionCounts | null,
  config?: GlobalPlanPricingConfig | null,
): number {
  if (!counts) return 0;
  const items = getConfiguredRoomItems(config).filter(isCountableRoomItem);
  let sum = 0;
  for (const item of items) {
    sum += Math.max(0, Math.floor(getInspectionCountValue(counts, item.key)));
  }
  return sum;
}

export function buildRoomsFromCounts(
  counts: InspectionCounts,
  existingRooms: InspectionRoom[],
  config?: GlobalPlanPricingConfig | null,
  isServiceInspection = false,
): InspectionRoom[] {
  const items = getConfiguredRoomItems(config).filter(isCountableRoomItem);
  const usedIndices = new Set<number>();
  const normalize = (val: string) => val.trim().toLowerCase();
  const nextRooms: InspectionRoom[] = [];

  for (const item of items) {
    const qty = Math.max(0, Math.floor(getInspectionCountValue(counts, item.key)));
    if (qty <= 0) continue;

    for (let i = 1; i <= qty; i += 1) {
      const expectedName = qty === 1 ? item.label.trim() : `${item.label.trim()} ${i}`;
      const deterministicId = `auto-${item.key}-${i}`;
      const expectedNorm = normalize(expectedName);
      const baseNorm = normalize(item.label);
      const numberedOneNorm = normalize(`${item.label.trim()} 1`);

      let matchIdx = existingRooms.findIndex(
        (r, idx) => !usedIndices.has(idx) && r.id === deterministicId,
      );
      if (matchIdx === -1) {
        matchIdx = existingRooms.findIndex(
          (r, idx) => !usedIndices.has(idx) && normalize(r.name) === expectedNorm,
        );
      }
      if (matchIdx === -1 && i === 1) {
        matchIdx = existingRooms.findIndex(
          (r, idx) =>
            !usedIndices.has(idx) &&
            (normalize(r.name) === baseNorm || normalize(r.name) === numberedOneNorm),
        );
      }

      if (matchIdx !== -1) {
        usedIndices.add(matchIdx);
        const existing = existingRooms[matchIdx];
        nextRooms.push({
          ...existing,
          id: deterministicId,
          name: expectedName,
          ...(isServiceInspection
            ? {
                beforePhotos: existing.beforePhotos ?? [],
                afterPhotos: existing.afterPhotos ?? [],
              }
            : {}),
        });
      } else {
        nextRooms.push({
          id: deterministicId,
          name: expectedName,
          notes: '',
          photos: [],
          ...(isServiceInspection ? { beforePhotos: [], afterPhotos: [] } : {}),
        });
      }
    }
  }

  return nextRooms;
}

export function getInspectionCountValue(
  counts: InspectionCounts | undefined,
  key: string,
): number {
  if (!counts) return 0;
  if (key === 'totalRooms') return Number(counts.totalRooms ?? 0);
  if (STANDARD_COUNT_KEY_SET.has(key)) {
    return Number((counts as unknown as Record<string, unknown>)[key] ?? 0);
  }
  return Number(counts.customCounts?.[key] ?? 0);
}

export function setInspectionCountValue(
  counts: InspectionCounts,
  key: string,
  value: number,
): InspectionCounts {
  const safeVal = Math.max(0, Number.isFinite(value) ? value : 0);
  if (key === 'totalRooms') {
    return { ...counts, totalRooms: safeVal };
  }
  if (STANDARD_COUNT_KEY_SET.has(key)) {
    return {
      ...counts,
      [key]: safeVal,
    } as InspectionCounts;
  }
  return {
    ...counts,
    customCounts: {
      ...(counts.customCounts ?? {}),
      [key]: safeVal,
    },
  };
}

export const PLAN_META: Record<
  PlanTier,
  {
    label: string;
    audience: string;
    docRequired: 'CPF' | 'CNPJ';
    servicesLimit: number;
    emergenciesLimit: number;
    defaultStandard: number;
    defaultPlus: number;
    defaultCashback: number;
    summary: string;
  }
> = {
  basico: {
    label: 'Plano Básico',
    audience: 'Exclusivo CPF · Apartamentos pequenos e casinhas',
    docRequired: 'CPF',
    servicesLimit: 5,
    emergenciesLimit: 1,
    defaultStandard: 49.9,
    defaultPlus: 59.9,
    defaultCashback: 15.0,
    summary: 'Lista essencial de manutenção residencial com até 5 serviços normais diferentes e 1 emergência por mês (créditos não acumulativos).',
  },
  comfort: {
    label: 'Plano Comfort',
    audience: 'Exclusivo CPF · Casas maiores e famílias',
    docRequired: 'CPF',
    servicesLimit: 10,
    emergenciesLimit: 3,
    defaultStandard: 89.9,
    defaultPlus: 109.9,
    defaultCashback: 30.0,
    summary: 'Cobertura ampliada com até 10 serviços normais diferentes e até 3 chamados de emergência por mês (créditos não acumulativos).',
  },
  corporativo: {
    label: 'Plano Corporativo',
    audience: 'Exclusivo CNPJ · Empresas e imóveis comerciais',
    docRequired: 'CNPJ',
    servicesLimit: 20,
    emergenciesLimit: 5,
    defaultStandard: 199.9,
    defaultPlus: 249.9,
    defaultCashback: 70.0,
    summary: 'Catálogo completo (+25 serviços) com até 20 serviços normais diferentes e até 5 emergências por mês (créditos não acumulativos).',
  },
};

export const FIDELITY_OPTIONS: FidelityMonths[] = [6, 12, 24];

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  'Elétrica',
  'Hidráulica',
  'Climatização',
  'Pintura',
  'Reparos Gerais',
];

export const INSPECTION_TERM_TEXT =
  'TERMO DE CONFERÊNCIA E ACEITE DE VISTORIA — FABIK PREMIUM: Declaro que acompanhei e conferi todas as informações registradas neste protocolo de vistoria, incluindo o mapeamento dos ambientes/cômodos, as observações técnicas, os registros fotográficos e o escopo de atendimento descrito pela equipe da Fabik Premium. Confirmo que todos os dados levantados estão corretos e refletem fielmente as condições atuais do imóvel nesta data.';

export const EMPLOYEE_INSPECTION_TERM_TEXT =
  'DECLARAÇÃO DO RESPONSÁVEL TÉCNICO — FABIK PREMIUM: Confirmo que realizei presencialmente a vistoria no imóvel, registrei fielmente os ambientes, medidas e fotos apresentadas e encaminho este relatório para conferência e assinatura do cliente.';

export const ADMIN_INSPECTION_TERM_TEXT =
  'TERMO DE RESPONSABILIDADE E VALIDAÇÃO ADMINISTRATIVA — FABIK PREMIUM: Declaro, como Administrador da Fabik Premium, que revisei este protocolo de vistoria e assino em total confiança à vistoria técnica realizada pelo funcionário responsável e à conferência e assinatura registradas pelo cliente, validando integralmente a conclusão deste atendimento.';

export function isInspectionConcluded(insp: Inspection): boolean {
  const hasEmployeeSig =
    !insp.assignedEmployeeIds?.length || Boolean(insp.employeeSignature);
  return (
    insp.status === 'Assinada' &&
    hasEmployeeSig &&
    Boolean(insp.signature) &&
    Boolean(insp.adminSignature)
  );
}

export interface InitialInspectionBlockResult {
  blocked: boolean;
  status: 'concluida' | 'em_andamento' | null;
  inspection?: Inspection;
  appointment?: Appointment;
  reason: string;
}

export function getClientInitialInspectionBlock(
  clientId: string,
  inspections: Inspection[],
  appointments: Appointment[] = [],
): InitialInspectionBlockResult {
  if (!clientId) {
    return { blocked: false, status: null, reason: '' };
  }

  const clientInitialInsps = inspections.filter(
    (i) => i.clientId === clientId && i.category === 'Vistoria Inicial',
  );

  const concluded = clientInitialInsps.find(
    (i) => isInspectionConcluded(i) || i.status === 'Assinada',
  );
  if (concluded) {
    return {
      blocked: true,
      status: 'concluida',
      inspection: concluded,
      reason: `Este cliente já possui uma Vistoria Inicial concluída (${concluded.protocol}). Não é possível agendar outra Vistoria Inicial.`,
    };
  }

  const inProgressInsp = clientInitialInsps.find((insp) => {
    const linkedApt = appointments.find(
      (a) => a.id === insp.appointmentId || a.inspectionId === insp.id,
    );
    return linkedApt?.status !== 'Cancelado';
  });
  if (inProgressInsp) {
    return {
      blocked: true,
      status: 'em_andamento',
      inspection: inProgressInsp,
      reason: `Este cliente já possui uma Vistoria Inicial em andamento (${inProgressInsp.protocol}). Não é possível agendar outra Vistoria Inicial.`,
    };
  }

  const activeInitialApt = appointments.find(
    (a) =>
      a.clientId === clientId &&
      a.type === 'Vistoria Inicial' &&
      a.status !== 'Cancelado',
  );
  if (activeInitialApt) {
    return {
      blocked: true,
      status: 'em_andamento',
      appointment: activeInitialApt,
      reason:
        'Este cliente já possui um agendamento de Vistoria Inicial em andamento. Não é possível agendar outra Vistoria Inicial.',
    };
  }

  return { blocked: false, status: null, reason: '' };
}

export function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('T')[0].split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

export function formatDateTimeBR(isoDateTime: string): string {
  if (!isoDateTime) return '—';
  const dt = new Date(isoDateTime);
  if (Number.isNaN(dt.getTime())) return isoDateTime;
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const DEFAULT_SERVICE_DURATION_MINUTES = 60;

export function normalizeDurationMinutes(
  raw?: unknown,
  fallback: number = DEFAULT_SERVICE_DURATION_MINUTES,
): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(1440, Math.max(15, Math.round(n)));
}

export function formatDurationMinutes(minutes?: number): string {
  const safe = normalizeDurationMinutes(minutes, DEFAULT_SERVICE_DURATION_MINUTES);
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${String(mins).padStart(2, '0')}min`;
}

export function computeEndTime(
  startTime?: string,
  durationMinutes?: number,
): string | null {
  if (!startTime || !/^\d{1,2}:\d{2}$/.test(startTime.trim())) return null;
  const [hhStr, mmStr] = startTime.trim().split(':');
  const hh = Number(hhStr);
  const mm = Number(mmStr);
  if (Number.isNaN(hh) || Number.isNaN(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  const safeDur = normalizeDurationMinutes(durationMinutes, DEFAULT_SERVICE_DURATION_MINUTES);
  const totalMins = (hh * 60 + mm + safeDur) % 1440;
  const endH = String(Math.floor(totalMins / 60)).padStart(2, '0');
  const endM = String(totalMins % 60).padStart(2, '0');
  return `${endH}:${endM}`;
}

export function formatTimeRangeWithDuration(
  startTime?: string,
  durationMinutes?: number,
): string {
  const durLabel = formatDurationMinutes(durationMinutes);
  const endTime = computeEndTime(startTime, durationMinutes);
  if (!startTime || !endTime) return durLabel;
  return `${startTime} – ${endTime} (${durLabel})`;
}

export function calculateRoomPricingSubtotal(
  counts: InspectionCounts,
  unitPrices: RoomUnitPrices,
  roomItems?: GlobalPlanRoomItem[],
): number {
  const items =
    roomItems && roomItems.length > 0
      ? roomItems
      : ROOM_PRICING_FIELDS.map((f) => ({
          key: f.key,
          label: f.label,
          unitLabel: f.unitLabel,
          price: Number(unitPrices[f.key] ?? f.defaultPrice),
        }));

  let total = 0;
  for (const item of items) {
    const qty = getInspectionCountValue(counts, item.key);
    const unit = Number(unitPrices[item.key] ?? item.price ?? 0);
    if (qty > 0 && unit > 0) {
      total += qty * unit;
    }
  }
  return Number(total.toFixed(2));
}

export function computeTierPlusAndCashback(
  standardMonthly: number,
  rule: TierPricingRule,
): {
  plusExtraAmount: number;
  plusMonthly: number;
  monthlyCashback: number;
} {
  const safeStd = Math.max(0, Number(standardMonthly || 0));
  const extraMode = rule.plusExtraMode === 'percent' ? 'percent' : 'fixed';
  const extraAmount =
    extraMode === 'percent'
      ? Number(((safeStd * Math.max(0, Number(rule.plusExtraPercent ?? 0))) / 100).toFixed(2))
      : Math.max(0, Number(rule.plusExtra ?? 0));
  const plusMonthly = Math.max(safeStd, Number((safeStd + extraAmount).toFixed(2)));
  const cbMode = rule.cashbackMode === 'percent' ? 'percent' : 'fixed';
  const monthlyCashback =
    cbMode === 'percent'
      ? Number(
          ((extraAmount * Math.max(0, Number(rule.cashbackPercentOfExtra ?? 50))) / 100).toFixed(
            2,
          ),
        )
      : Math.max(0, Number(rule.monthlyCashback ?? 0));
  return {
    plusExtraAmount: Number(extraAmount.toFixed(2)),
    plusMonthly,
    monthlyCashback: Number(monthlyCashback.toFixed(2)),
  };
}

export function calculateProposalFromConfig(
  counts: InspectionCounts,
  config: GlobalPlanPricingConfig = DEFAULT_PLAN_PRICING_CONFIG,
  overrideUnitPrices?: RoomUnitPrices,
): PlanProposalMap {
  const roomItems = getConfiguredRoomItems(config);
  const unitPrices = overrideUnitPrices ?? buildUnitPricesFromRoomItems(roomItems);
  const roomSubtotal = calculateRoomPricingSubtotal(counts, unitPrices, roomItems);

  const buildTier = (tier: PlanTier) => {
    const rule = normalizeTierRule(
      config.tiers?.[tier],
      DEFAULT_PLAN_PRICING_CONFIG.tiers[tier],
    );
    const standard = Math.max(
      1,
      Number((rule.baseStandard + roomSubtotal * rule.roomMultiplier).toFixed(2)),
    );
    const { plusMonthly, monthlyCashback } = computeTierPlusAndCashback(standard, rule);
    return {
      tier,
      standardMonthly: standard,
      plusMonthly,
      monthlyCashback,
    };
  };

  return {
    basico: buildTier('basico'),
    comfort: buildTier('comfort'),
    corporativo: buildTier('corporativo'),
  };
}

export function calculateSuggestedProposal(counts: InspectionCounts): PlanProposalMap {
  return calculateProposalFromConfig(counts, DEFAULT_PLAN_PRICING_CONFIG);
}

export function toWhatsappBusinessHref(rawPhone: string, message?: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  const fullDigits = !digits
    ? ''
    : digits.length >= 10 && digits.length <= 11 && !digits.startsWith('55')
      ? `55${digits}`
      : digits;
  const encodedMsg = message ? encodeURIComponent(message) : '';
  const query = encodedMsg ? `?text=${encodedMsg}` : '';
  const webFallback = fullDigits
    ? `https://wa.me/${fullDigits}${query}`
    : `https://wa.me/${query}`;
  if (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)) {
    const phoneParam = fullDigits ? `phone=${fullDigits}&` : '';
    const textParam = encodedMsg ? `text=${encodedMsg}` : '';
    const params = `${phoneParam}${textParam}`.replace(/&$/, '');
    return `intent://send/${params ? `?${params}` : ''}#Intent;scheme=whatsapp;package=com.whatsapp.w4b;S.browser_fallback_url=${encodeURIComponent(webFallback)};end`;
  }
  return webFallback;
}

export function buildWhatsappReminderUrl(params: {
  whatsapp: string;
  clientName: string;
  type: string;
  date: string;
  time: string;
  address: string;
  protocol?: string;
}): string {
  const protoText = params.protocol ? ` (Protocolo ${params.protocol})` : '';
  const msg = `Olá, ${params.clientName}! Aqui é da equipe Fabik Premium. Lembramos do seu agendamento de ${params.type}${protoText} para o dia ${formatDateBR(params.date)} às ${params.time}, no endereço: ${params.address}. Qualquer dúvida estamos à disposição!`;
  return toWhatsappBusinessHref(params.whatsapp, msg);
}

export const SUPPORT_WHATSAPP_NUMBER = '5531988384631';

export function parseScheduledDateTimeMs(
  dateStr?: string,
  timeStr?: string,
): number | null {
  if (!dateStr || !timeStr) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (!y || !m || !d || Number.isNaN(hh) || Number.isNaN(mm)) return null;
  return new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
}

export const SERVICE_POSTPONE_MINUTES = 30;

export interface PostponeWindowInfo {
  scheduledMs: number | null;
  cutoffAtMs: number | null;
  cutoffTimeFormatted: string;
  withinFreeWindow: boolean;
  minutesUntilScheduled: number;
  minutesRemainingUntilCutoff: number;
}

export function getPostponeWindowInfo(
  dateStr?: string,
  timeStr?: string,
  nowMs: number = Date.now(),
): PostponeWindowInfo {
  const scheduledMs = parseScheduledDateTimeMs(dateStr, timeStr);
  if (scheduledMs === null) {
    return {
      scheduledMs: null,
      cutoffAtMs: null,
      cutoffTimeFormatted: '',
      withinFreeWindow: false,
      minutesUntilScheduled: 0,
      minutesRemainingUntilCutoff: 0,
    };
  }
  const cutoffAtMs = scheduledMs - SERVICE_POSTPONE_MINUTES * 60 * 1000;
  const cutoffDate = new Date(cutoffAtMs);
  const cutoffTimeFormatted = `${String(cutoffDate.getHours()).padStart(2, '0')}:${String(
    cutoffDate.getMinutes(),
  ).padStart(2, '0')}`;
  const minutesUntilScheduled = Math.floor((scheduledMs - nowMs) / 60000);
  const remainingCutoffMs = Math.max(0, cutoffAtMs - nowMs);
  const minutesRemainingUntilCutoff = Math.ceil(remainingCutoffMs / 60000);
  return {
    scheduledMs,
    cutoffAtMs,
    cutoffTimeFormatted,
    withinFreeWindow: nowMs <= cutoffAtMs,
    minutesUntilScheduled,
    minutesRemainingUntilCutoff,
  };
}

export function isWithinFreeCancellationWindow(
  dateStr?: string,
  timeStr?: string,
  nowMs: number = Date.now(),
): boolean {
  const scheduledMs = parseScheduledDateTimeMs(dateStr, timeStr);
  if (scheduledMs === null) return false;
  const thirtyMinMs = SERVICE_POSTPONE_MINUTES * 60 * 1000;
  return scheduledMs - nowMs >= thirtyMinMs;
}

export const EMPLOYEE_CLIENT_NOSHOW_MINUTES = 15;

export interface ClientNoShowWindowInfo {
  scheduledMs: number | null;
  unlockAtMs: number | null;
  unlockTimeFormatted: string;
  available: boolean;
  minutesSinceScheduled: number;
  minutesRemaining: number;
}

export function getClientNoShowWindowInfo(
  dateStr?: string,
  timeStr?: string,
  nowMs: number = Date.now(),
): ClientNoShowWindowInfo {
  const scheduledMs = parseScheduledDateTimeMs(dateStr, timeStr);
  if (scheduledMs === null) {
    return {
      scheduledMs: null,
      unlockAtMs: null,
      unlockTimeFormatted: '',
      available: false,
      minutesSinceScheduled: 0,
      minutesRemaining: EMPLOYEE_CLIENT_NOSHOW_MINUTES,
    };
  }
  const unlockAtMs = scheduledMs + EMPLOYEE_CLIENT_NOSHOW_MINUTES * 60 * 1000;
  const unlockDate = new Date(unlockAtMs);
  const unlockTimeFormatted = `${String(unlockDate.getHours()).padStart(2, '0')}:${String(
    unlockDate.getMinutes(),
  ).padStart(2, '0')}`;
  const diffMs = nowMs - scheduledMs;
  const minutesSinceScheduled = Math.floor(diffMs / 60000);
  const remainingMs = Math.max(0, unlockAtMs - nowMs);
  const minutesRemaining = Math.ceil(remainingMs / 60000);
  return {
    scheduledMs,
    unlockAtMs,
    unlockTimeFormatted,
    available: nowMs >= unlockAtMs,
    minutesSinceScheduled,
    minutesRemaining,
  };
}

export const EMPLOYEE_ARRIVAL_BEFORE_MINUTES = 15;
export const EMPLOYEE_ARRIVAL_AFTER_MINUTES = 15;

export interface EmployeeArrivalWindowInfo {
  scheduledMs: number | null;
  windowStartMs: number | null;
  windowEndMs: number | null;
  windowStartFormatted: string;
  windowEndFormatted: string;
  phase: 'unknown' | 'before_window' | 'within_window' | 'expired';
  canConfirm: boolean;
  minutesUntilOpen: number;
  minutesRemaining: number;
}

export function getEmployeeArrivalWindowInfo(
  dateStr?: string,
  timeStr?: string,
  nowMs: number = Date.now(),
): EmployeeArrivalWindowInfo {
  const scheduledMs = parseScheduledDateTimeMs(dateStr, timeStr);
  if (scheduledMs === null) {
    return {
      scheduledMs: null,
      windowStartMs: null,
      windowEndMs: null,
      windowStartFormatted: '',
      windowEndFormatted: '',
      phase: 'unknown',
      canConfirm: false,
      minutesUntilOpen: 0,
      minutesRemaining: 0,
    };
  }
  const windowStartMs =
    scheduledMs - EMPLOYEE_ARRIVAL_BEFORE_MINUTES * 60 * 1000;
  const windowEndMs =
    scheduledMs + EMPLOYEE_ARRIVAL_AFTER_MINUTES * 60 * 1000;
  const fmtTime = (ms: number) => {
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, '0')}:${String(
      d.getMinutes(),
    ).padStart(2, '0')}`;
  };
  const windowStartFormatted = fmtTime(windowStartMs);
  const windowEndFormatted = fmtTime(windowEndMs);

  if (nowMs < windowStartMs) {
    return {
      scheduledMs,
      windowStartMs,
      windowEndMs,
      windowStartFormatted,
      windowEndFormatted,
      phase: 'before_window',
      canConfirm: false,
      minutesUntilOpen: Math.ceil((windowStartMs - nowMs) / 60000),
      minutesRemaining:
        EMPLOYEE_ARRIVAL_BEFORE_MINUTES + EMPLOYEE_ARRIVAL_AFTER_MINUTES,
    };
  }

  if (nowMs <= windowEndMs) {
    return {
      scheduledMs,
      windowStartMs,
      windowEndMs,
      windowStartFormatted,
      windowEndFormatted,
      phase: 'within_window',
      canConfirm: true,
      minutesUntilOpen: 0,
      minutesRemaining: Math.ceil(Math.max(0, windowEndMs - nowMs) / 60000),
    };
  }

  return {
    scheduledMs,
    windowStartMs,
    windowEndMs,
    windowStartFormatted,
    windowEndFormatted,
    phase: 'expired',
    canConfirm: false,
    minutesUntilOpen: 0,
    minutesRemaining: 0,
  };
}

export const EMPLOYEE_NOSHOW_MINUTES = 20;

export interface EmployeeNoShowWindowInfo {
  scheduledMs: number | null;
  unlockAtMs: number | null;
  unlockTimeFormatted: string;
  available: boolean;
  minutesSinceScheduled: number;
  minutesRemaining: number;
}

export function getEmployeeNoShowWindowInfo(
  dateStr?: string,
  timeStr?: string,
  nowMs: number = Date.now(),
): EmployeeNoShowWindowInfo {
  const scheduledMs = parseScheduledDateTimeMs(dateStr, timeStr);
  if (scheduledMs === null) {
    return {
      scheduledMs: null,
      unlockAtMs: null,
      unlockTimeFormatted: '',
      available: false,
      minutesSinceScheduled: 0,
      minutesRemaining: EMPLOYEE_NOSHOW_MINUTES,
    };
  }
  const unlockAtMs = scheduledMs + EMPLOYEE_NOSHOW_MINUTES * 60 * 1000;
  const unlockDate = new Date(unlockAtMs);
  const unlockTimeFormatted = `${String(unlockDate.getHours()).padStart(2, '0')}:${String(
    unlockDate.getMinutes(),
  ).padStart(2, '0')}`;
  const diffMs = nowMs - scheduledMs;
  const minutesSinceScheduled = Math.floor(diffMs / 60000);
  const remainingMs = Math.max(0, unlockAtMs - nowMs);
  const minutesRemaining = Math.ceil(remainingMs / 60000);
  return {
    scheduledMs,
    unlockAtMs,
    unlockTimeFormatted,
    available: nowMs >= unlockAtMs,
    minutesSinceScheduled,
    minutesRemaining,
  };
}

export function buildSupportCancellationWhatsappUrl(params: {
  clientName: string;
  serviceName?: string;
  serviceTitle?: string;
  roomName?: string;
  protocol?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  date?: string;
  time?: string;
  withinFreeWindow?: boolean;
  supportPhone?: string;
}): string {
  const title = (params.serviceName || params.serviceTitle || 'Atendimento').trim();
  const rawDate = params.scheduledDate || params.date;
  const rawTime = params.scheduledTime || params.time;
  const dateBr = rawDate ? formatDateBR(rawDate) : '';
  const scheduleInfo =
    dateBr && rawTime
      ? ` agendado para ${dateBr} às ${rawTime}`
      : dateBr
        ? ` agendado para ${dateBr}`
        : '';
  const roomInfo = params.roomName ? ` no cômodo "${params.roomName}"` : '';
  const protoInfo =
    params.protocol && !title.includes(params.protocol)
      ? ` (${params.protocol})`
      : '';
  const policyNote =
    'Ciente da regra: não há perda de crédito em nenhuma situação ao cancelar.';
  const msg = `Olá, Suporte Fabik Premium! Sou ${params.clientName} e gostaria de cancelar "${title}"${protoInfo}${roomInfo}${scheduleInfo}. ${policyNote}`;
  return toWhatsappBusinessHref(params.supportPhone || SUPPORT_WHATSAPP_NUMBER, msg);
}

export function buildSupportRescheduleWhatsappUrl(params: {
  clientName: string;
  serviceName?: string;
  serviceTitle?: string;
  roomName?: string;
  protocol?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  date?: string;
  time?: string;
  supportPhone?: string;
}): string {
  const title = (params.serviceName || params.serviceTitle || 'Atendimento').trim();
  const rawDate = params.scheduledDate || params.date;
  const rawTime = params.scheduledTime || params.time;
  const dateBr = rawDate ? formatDateBR(rawDate) : '';
  const scheduleInfo =
    dateBr && rawTime
      ? ` agendado para ${dateBr} às ${rawTime}`
      : dateBr
        ? ` agendado para ${dateBr}`
        : '';
  const roomInfo = params.roomName ? ` no cômodo "${params.roomName}"` : '';
  const protoInfo =
    params.protocol && !title.includes(params.protocol)
      ? ` (${params.protocol})`
      : '';
  const msg = `Olá, Suporte Fabik Premium! Sou ${params.clientName} e gostaria de remarcar "${title}"${protoInfo}${roomInfo}${scheduleInfo}. Aguardo o novo horário e a confirmação para assinar no aplicativo.`;
  return toWhatsappBusinessHref(params.supportPhone || SUPPORT_WHATSAPP_NUMBER, msg);
}

export function buildEmployeeSupportCancellationWhatsappUrl(params: {
  employeeName: string;
  clientName: string;
  itemTitle?: string;
  serviceTitle?: string;
  serviceName?: string;
  protocol?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  date?: string;
  time?: string;
  supportPhone?: string;
}): string {
  const title = (
    params.itemTitle ||
    params.serviceTitle ||
    params.serviceName ||
    'Atendimento'
  ).trim();
  const rawDate = params.scheduledDate || params.date;
  const rawTime = params.scheduledTime || params.time;
  const dateBr = rawDate ? formatDateBR(rawDate) : '';
  const scheduleInfo =
    dateBr && rawTime
      ? ` (${dateBr} às ${rawTime})`
      : dateBr
        ? ` (${dateBr})`
        : '';
  const protoInfo =
    params.protocol && !title.includes(params.protocol)
      ? ` [${params.protocol}]`
      : '';
  const msg = `Olá, Suporte Fabik Premium! Sou o funcionário ${params.employeeName} e preciso de apoio para cancelar "${title}"${protoInfo} — cliente ${params.clientName}${scheduleInfo}.`;
  return toWhatsappBusinessHref(params.supportPhone || SUPPORT_WHATSAPP_NUMBER, msg);
}

export interface SelectableInspectionRoom {
  id: string;
  name: string;
  source: 'room' | 'count' | 'other';
}

export function getInspectionSelectableRooms(
  inspection?: Inspection | null,
  config?: GlobalPlanPricingConfig | null,
): SelectableInspectionRoom[] {
  if (!inspection) return [];
  const result: SelectableInspectionRoom[] = [];
  const seenNames = new Set<string>();

  const pushUnique = (item: SelectableInspectionRoom) => {
    const norm = item.name.trim().toLowerCase();
    if (!norm || seenNames.has(norm)) return;
    seenNames.add(norm);
    result.push({ ...item, name: item.name.trim() });
  };

  for (const r of inspection.rooms ?? []) {
    if (r.name?.trim()) {
      pushUnique({ id: r.id, name: r.name.trim(), source: 'room' });
    }
  }

  const configuredRooms = getConfiguredRoomItems(config).filter(
    (item) => item.isRoomType !== false,
  );

  const counts = inspection.counts;
  if (counts) {
    for (const def of configuredRooms) {
      const qty = Math.max(0, getInspectionCountValue(counts, def.key));
      if (qty <= 0) continue;

      const labelLower = def.label.trim().toLowerCase();
      const keywords = Array.from(
        new Set([...(def.keywords ?? []), labelLower].filter(Boolean)),
      );

      const matchedExisting = (inspection.rooms ?? []).filter((r) => {
        const lower = (r.name || '').toLowerCase();
        return keywords.some((kw) => lower.includes(kw));
      }).length;

      const remaining = Math.max(0, qty - matchedExisting);
      for (let i = 0; i < remaining; i += 1) {
        const numberIndex = matchedExisting + i + 1;
        const label =
          qty === 1 && matchedExisting === 0
            ? def.label
            : `${def.label} ${numberIndex}`;
        pushUnique({
          id: `count-${def.key}-${numberIndex}`,
          name: label,
          source: 'count',
        });
      }
    }

    const rawOthers = (counts.othersNote || '').trim();
    if (rawOthers) {
      const parts = rawOthers
        .split(/[,;\n]+/)
        .map((p) => p.trim())
        .filter(Boolean);
      parts.forEach((part, idx) => {
        const lowerPart = part.toLowerCase();
        const alreadyCovered = result.some((existing) => {
          const lowerEx = existing.name.toLowerCase();
          return (
            lowerEx === lowerPart ||
            lowerEx.includes(lowerPart) ||
            lowerPart.includes(lowerEx) ||
            (lowerPart.includes('gourmet') && lowerEx.includes('gourmet'))
          );
        });
        if (!alreadyCovered) {
          pushUnique({
            id: `count-other-${idx + 1}`,
            name: part,
            source: 'other',
          });
        }
      });
    }
  }

  return result;
}

export function getLocalMonthKey(value?: string | null): string {
  const trimmed = (value || '').trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}$/.test(trimmed)) return trimmed;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed.slice(0, 7);
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`;
  }
  return trimmed.slice(0, 7);
}

export function getCurrentLocalDateInfo(now: Date = new Date()): {
  monthKey: string;
  todayIso: string;
  monthLabel: string;
} {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const monthKey = `${year}-${month}`;
  const todayIso = `${monthKey}-${day}`;
  const monthLabel = now.toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });
  return { monthKey, todayIso, monthLabel };
}

