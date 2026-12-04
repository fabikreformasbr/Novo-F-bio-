import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BadgeDollarSign,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  FileCheck2,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  UserX,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  DEFAULT_PLAN_PRICING_CONFIG,
  DEFAULT_PROMO_DISCOUNT,
  PLAN_META,
  buildUnitPricesFromRoomItems,
  calculateMonthDiscountedPrice,
  calculateProposalFromConfig,
  calculateRoomPricingSubtotal,
  clonePlanPricingConfig,
  clonePromoDiscount,
  computeTierPlusAndCashback,
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  formatPromoSummaryText,
  getConfiguredRoomItems,
  getInspectionCountValue,
  isInspectionConcluded,
} from '../constants';
import type {
  DocumentsApprovalStatus,
  GlobalPlanPricingConfig,
  GlobalPlanRoomItem,
  Inspection,
  Invoice,
  PlanProposalMap,
  PlanTier,
  PromoDiscountConfig,
  RoomUnitPrices,
  ServiceRequestMedia,
  UserPublic,
} from '../types';
import { CancellationDossierModal } from './CancellationDossierModal';
import { DiscountModal } from './DiscountModal';
import { RequestMediaLightbox, useResolvedMediaState } from './MediaViewer';

interface ProposalsViewProps {
  adminName?: string;
  inspections: Inspection[];
  users: UserPublic[];
  invoices?: Invoice[];
  planPricingConfig: GlobalPlanPricingConfig;
  preselectedInspectionId?: string | null;
  onClearPreselected?: () => void;
  onRefresh: () => Promise<void>;
}

type PlanStageFilter = 'all' | 'aguardando' | 'admin_only' | 'both' | 'pending_docs';

function getClientDocumentStatus(client: UserPublic | null): DocumentsApprovalStatus {
  if (!client) return 'not_submitted';
  const hasDocs = Boolean(
    client.idDocumentFront &&
      client.idDocumentBack &&
      (client.cpf || client.documentNumber),
  );
  if (client.documentsApprovalStatus) return client.documentsApprovalStatus;
  if (hasDocs && (client.contracts?.length ?? 0) > 0) return 'approved';
  if (hasDocs) return 'pending';
  return 'not_submitted';
}

const DocThumbPreview: React.FC<{
  src?: string;
  label: string;
  uploadedAt?: string;
  onZoom: (media: ServiceRequestMedia) => void;
}> = ({ src, label, uploadedAt, onZoom }) => {
  const { url, loading, error } = useResolvedMediaState(src);
  if (!src) {
    return (
      <div className="rounded-lg border border-dashed border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] p-3 text-center text-[11px] text-[#747E7A] dark:text-[#747E7A]">
        {label}: Não enviado
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5 space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">{label}</span>
        {uploadedAt && (
          <span className="font-mono-num text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
            {formatDateTimeBR(uploadedAt)}
          </span>
        )}
      </div>
      {loading ? (
        <div className="h-24 flex items-center justify-center rounded bg-[#EEF2F0] dark:bg-[#262B29] text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
          Carregando foto...
        </div>
      ) : error || !url ? (
        <div className="h-24 flex items-center justify-center rounded bg-amber-50 dark:bg-amber-950/35 text-[11px] text-amber-800 dark:text-amber-300 px-2 text-center">
          Foto armazenada localmente em outro dispositivo.
        </div>
      ) : (
        <button
          type="button"
          onClick={() =>
            onZoom({
              id: label,
              name: label,
              type: 'image',
              dataUrl: src,
              sizeBytes: 0,
            })
          }
          className="block w-full overflow-hidden rounded border border-[#E2E7E4] dark:border-[#262B29] hover:ring-2 hover:ring-[#10B981] cursor-pointer"
          title="Clique para ampliar o documento"
        >
          <img
            src={url}
            alt={label}
            className="h-28 w-full object-cover"
            decoding="async"
          />
        </button>
      )}
    </div>
  );
};

const ClientDocumentReviewPanel: React.FC<{
  client: UserPublic | null;
  onZoomMedia: (media: ServiceRequestMedia) => void;
  onApprove: (client: UserPublic) => Promise<void>;
  onReject: (client: UserPublic, reason: string) => Promise<void>;
  busyClientId: string | null;
}> = ({ client, onZoomMedia, onApprove, onReject, busyClientId }) => {
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  if (!client) return null;

  const docStatus = getClientDocumentStatus(client);
  const hasDocs = Boolean(client.idDocumentFront && client.idDocumentBack);
  const busy = busyClientId === client.id;

  return (
    <div
      className={`rounded-xl border p-4 space-y-3 ${
        docStatus === 'pending'
          ? 'border-2 border-[#10B981] bg-amber-50/70 dark:bg-amber-950/40'
          : docStatus === 'approved'
            ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/40'
            : docStatus === 'rejected'
              ? 'border-red-200 dark:border-red-800/60 bg-red-50/50 dark:bg-red-950/40'
              : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileCheck2 className="h-4 w-4 text-[#161918] dark:text-[#F8FAF9]" />
          <h4 className="font-display text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
            Documentos Enviados para Aceite do Plano
          </h4>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-bold ${
            docStatus === 'approved'
              ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
              : docStatus === 'pending'
                ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                : docStatus === 'rejected'
                  ? 'bg-red-100 dark:bg-red-950/55 text-red-900 dark:text-red-200'
                  : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#262B29] dark:text-[#D5DDD9]'
          }`}
        >
          {docStatus === 'approved' && <CheckCircle2 className="h-3 w-3" />}
          {docStatus === 'pending' && <Clock className="h-3 w-3" />}
          {docStatus === 'rejected' && <XCircle className="h-3 w-3" />}
          <span>
            {docStatus === 'approved'
              ? 'Documentos Aprovados'
              : docStatus === 'pending'
                ? 'Aguardando Sua Aprovação'
                : docStatus === 'rejected'
                  ? 'Documentos Recusados'
                  : 'Não Enviados pelo Cliente'}
          </span>
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs text-[#262B29] dark:text-[#D5DDD9]">
        <p>
          <span className="text-[#5C6561] dark:text-[#9CA6A1]">Tipo:</span>{' '}
          <strong>{client.personType === 'PJ' ? 'Pessoa Jurídica (CNPJ)' : 'Pessoa Física (CPF)'}</strong>
        </p>
        <p className="font-mono-num">
          <span className="text-[#5C6561] dark:text-[#9CA6A1] font-sans">CPF:</span>{' '}
          <strong>{client.cpf || (client.documentType === 'CPF' ? client.documentNumber : 'Não informado')}</strong>
        </p>
        {(client.personType === 'PJ' || client.cnpj) && (
          <p className="font-mono-num">
            <span className="text-[#5C6561] dark:text-[#9CA6A1] font-sans">CNPJ:</span>{' '}
            <strong>{client.cnpj || client.documentNumber || 'Não informado'}</strong>
          </p>
        )}
        {(client.companyFantasyName || client.companyName) && (
          <p className="sm:col-span-2 lg:col-span-3">
            <span className="text-[#5C6561] dark:text-[#9CA6A1]">Empresa:</span>{' '}
            <strong>{client.companyFantasyName || client.companyName}</strong>
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <DocThumbPreview
          src={client.idDocumentFront}
          label="Identidade (Frente)"
          uploadedAt={client.idDocumentFrontUploadedAt}
          onZoom={onZoomMedia}
        />
        <DocThumbPreview
          src={client.idDocumentBack}
          label="Identidade (Verso)"
          uploadedAt={client.idDocumentBackUploadedAt}
          onZoom={onZoomMedia}
        />
      </div>

      {docStatus === 'approved' && (
        <p className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-200">
          Aprovado por {client.documentsReviewedBy || 'Administradora'}
          {client.documentsReviewedAt ? ` em ${formatDateTimeBR(client.documentsReviewedAt)}` : ''}. Aceite do plano liberado para o cliente.
        </p>
      )}

      {docStatus === 'rejected' && client.documentsRejectionReason && (
        <p className="text-[11px] font-semibold text-red-800 dark:text-red-300">
          Motivo da recusa: {client.documentsRejectionReason}
        </p>
      )}

      {localError && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
          {localError}
        </div>
      )}

      {hasDocs && (
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {docStatus !== 'approved' && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setLocalError(null);
                  try {
                    await onApprove(client);
                  } catch (err) {
                    setLocalError(
                      err instanceof Error ? err.message : 'Erro ao aprovar documentos.',
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-50 cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4 text-[#10B981]" />
                <span>{busy ? 'Aprovando...' : 'Aprovar Documentos (Liberar Aceite)'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setLocalError(null);
                setRejectOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 disabled:opacity-50 cursor-pointer"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>
                {docStatus === 'approved'
                  ? 'Revogar / Solicitar Reenvio'
                  : 'Recusar / Solicitar Reenvio'}
              </span>
            </button>
          </div>

          {rejectOpen && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2">
              <label className="block text-[11px] font-bold text-red-900 dark:text-red-200">
                Informe o motivo da recusa para o cliente corrigir *
              </label>
              <textarea
                rows={2}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Ex.: Foto do verso ilegível, documento cortado ou CPF divergente..."
                className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-1.5 text-xs focus:border-red-500 focus:outline-none"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRejectOpen(false);
                    setRejectReason('');
                    setLocalError(null);
                  }}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setLocalError(null);
                    if (rejectReason.trim().length < 5) {
                      setLocalError('Informe o motivo com pelo menos 5 caracteres.');
                      return;
                    }
                    try {
                      await onReject(client, rejectReason.trim());
                      setRejectOpen(false);
                      setRejectReason('');
                    } catch (err) {
                      setLocalError(
                        err instanceof Error ? err.message : 'Erro ao recusar documentos.',
                      );
                    }
                  }}
                  className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                >
                  {busy ? 'Salvando...' : 'Confirmar Recusa'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const ProposalsView: React.FC<ProposalsViewProps> = ({
  adminName = 'Administrador',
  inspections,
  users,
  invoices = [],
  planPricingConfig,
  preselectedInspectionId,
  onClearPreselected,
  onRefresh,
}) => {
  const [viewMode, setViewMode] = useState<'clients' | 'pricing'>('clients');
  const [stageFilter, setStageFilter] = useState<PlanStageFilter>('all');
  const [discountClient, setDiscountClient] = useState<UserPublic | null>(null);
  const [cancelDossierClient, setCancelDossierClient] = useState<UserPublic | null>(null);
  const [lightboxMedia, setLightboxMedia] = useState<ServiceRequestMedia | null>(null);
  const [docBusyClientId, setDocBusyClientId] = useState<string | null>(null);
  const [globalApplyAllVal, setGlobalApplyAllVal] = useState<string>('10');
  const [clientApplyAllVal, setClientApplyAllVal] = useState<string>('10');

  // Global pricing editor state (independente de cliente)
  const [pricingDraft, setPricingDraft] = useState<GlobalPlanPricingConfig>(() =>
    clonePlanPricingConfig(planPricingConfig),
  );
  const [newRoomLabel, setNewRoomLabel] = useState('');
  const [newRoomPrice, setNewRoomPrice] = useState<number>(10);
  const [savingPricing, setSavingPricing] = useState(false);
  const [pricingError, setPricingError] = useState<string | null>(null);
  const [pricingFeedback, setPricingFeedback] = useState<string | null>(null);
  const isPricingDirtyRef = useRef(false);
  const lastSyncedUpdatedAtRef = useRef<string | undefined>(planPricingConfig.updatedAt);

  useEffect(() => {
    if (
      !isPricingDirtyRef.current ||
      planPricingConfig.updatedAt !== lastSyncedUpdatedAtRef.current
    ) {
      if (!isPricingDirtyRef.current) {
        setPricingDraft(clonePlanPricingConfig(planPricingConfig));
        lastSyncedUpdatedAtRef.current = planPricingConfig.updatedAt;
      }
    }
  }, [planPricingConfig]);

  const configuredRoomItems = getConfiguredRoomItems(planPricingConfig);

  const allInitial = inspections.filter(
    (i) => i.category === 'Vistoria Inicial' && !i.clientOutOfPlan,
  );
  const concludedInitial = allInitial.filter(
    (i) => isInspectionConcluded(i) || Boolean(i.proposal),
  );
  const inProgressCount = allInitial.filter(
    (i) => !isInspectionConcluded(i) && !i.proposal,
  ).length;

  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (
      preselectedInspectionId &&
      concludedInitial.some((i) => i.id === preselectedInspectionId)
    ) {
      return preselectedInspectionId;
    }
    return null;
  });
  const [clientFilterId, setClientFilterId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedClientCardIds, setExpandedClientCardIds] = useState<Set<string>>(() => new Set());

  const toggleClientStageCard = (id: string) => {
    setExpandedClientCardIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const activeInspection =
    concludedInitial.find((i) => i.id === selectedId) ?? null;
  const linkedClient = activeInspection
    ? users.find((u) => u.id === activeInspection.clientId) ?? null
    : null;

  const [unitPricesDraft, setUnitPricesDraft] = useState<RoomUnitPrices>(() =>
    activeInspection?.proposalRoomPricing
      ? { ...activeInspection.proposalRoomPricing }
      : buildUnitPricesFromRoomItems(configuredRoomItems),
  );

  const [proposal, setProposal] = useState<PlanProposalMap>(() => {
    if (activeInspection?.proposal) return activeInspection.proposal;
    const baseCounts = activeInspection?.counts ?? {
      floors: 1,
      totalRooms: 5,
      bedrooms: 2,
      livingRooms: 1,
      kitchens: 1,
      bathrooms: 1,
      offices: 0,
      serviceAreas: 1,
      balconies: 0,
      penthouses: 0,
      pools: 0,
      bbqs: 0,
      distanceKm: 5,
      othersNote: '',
    };
    return calculateProposalFromConfig(baseCounts, planPricingConfig);
  });

  const [proposalNotes, setProposalNotes] = useState(
    activeInspection?.proposalNotes ?? '',
  );
  const [proposalPromoDiscount, setProposalPromoDiscount] = useState<PromoDiscountConfig>(
    () =>
      clonePromoDiscount(
        activeInspection?.proposalPromoDiscount ??
          planPricingConfig.promoDiscount ??
          DEFAULT_PROMO_DISCOUNT,
      ),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const isProposalDirtyRef = useRef(false);
  const lastProposalSyncKeyRef = useRef<string>('');

  useEffect(() => {
    if (preselectedInspectionId) {
      if (concludedInitial.some((i) => i.id === preselectedInspectionId)) {
        setViewMode('clients');
        setSelectedId(preselectedInspectionId);
      }
      onClearPreselected?.();
    }
  }, [preselectedInspectionId, concludedInitial, onClearPreselected]);

  useEffect(() => {
    if (!activeInspection) {
      isProposalDirtyRef.current = false;
      lastProposalSyncKeyRef.current = '';
      return;
    }
    const syncKey = `${activeInspection.id}::${activeInspection.proposalSentAt ?? ''}::${planPricingConfig.updatedAt ?? ''}`;
    if (isProposalDirtyRef.current && lastProposalSyncKeyRef.current.startsWith(`${activeInspection.id}::`)) {
      return;
    }
    if (lastProposalSyncKeyRef.current === syncKey) {
      return;
    }
    lastProposalSyncKeyRef.current = syncKey;

    const defaultUnits = buildUnitPricesFromRoomItems(
      getConfiguredRoomItems(planPricingConfig),
    );
    const effectiveUnits = activeInspection.proposalRoomPricing
      ? { ...defaultUnits, ...activeInspection.proposalRoomPricing }
      : defaultUnits;
    setUnitPricesDraft(effectiveUnits);
    setProposal(
      activeInspection.proposal ??
        calculateProposalFromConfig(
          activeInspection.counts,
          planPricingConfig,
          effectiveUnits,
        ),
    );
    setProposalPromoDiscount(
      clonePromoDiscount(
        activeInspection.proposalPromoDiscount ??
          planPricingConfig.promoDiscount ??
          DEFAULT_PROMO_DISCOUNT,
      ),
    );
    setProposalNotes(activeInspection.proposalNotes ?? '');
    setError(null);
  }, [activeInspection?.id, activeInspection?.proposalSentAt, planPricingConfig]);

  const handleStartPlan = (insp: Inspection) => {
    isProposalDirtyRef.current = false;
    lastProposalSyncKeyRef.current = `${insp.id}::${insp.proposalSentAt ?? ''}::${planPricingConfig.updatedAt ?? ''}`;
    const defaultUnits = buildUnitPricesFromRoomItems(
      getConfiguredRoomItems(planPricingConfig),
    );
    const effectiveUnits = insp.proposalRoomPricing
      ? { ...defaultUnits, ...insp.proposalRoomPricing }
      : defaultUnits;
    setViewMode('clients');
    setSelectedId(insp.id);
    setUnitPricesDraft(effectiveUnits);
    setProposal(
      insp.proposal ??
        calculateProposalFromConfig(insp.counts, planPricingConfig, effectiveUnits),
    );
    setProposalPromoDiscount(
      clonePromoDiscount(
        insp.proposalPromoDiscount ??
          planPricingConfig.promoDiscount ??
          DEFAULT_PROMO_DISCOUNT,
      ),
    );
    setProposalNotes(insp.proposalNotes ?? '');
    setError(null);
    setFeedback(null);
  };

  const draftRoomItems = pricingDraft.roomItems ?? getConfiguredRoomItems(pricingDraft);

  const handleUpdateGlobalRoomPrice = (key: string, val: number) => {
    const safeVal = Number.isFinite(val) && val >= 0 ? Number(val.toFixed(2)) : 0;
    isPricingDirtyRef.current = true;
    setPricingFeedback(null);
    setPricingDraft((prev) => {
      const nextItems = (prev.roomItems ?? getConfiguredRoomItems(prev)).map((item) =>
        item.key === key ? { ...item, price: safeVal } : item,
      );
      return {
        ...prev,
        roomItems: nextItems,
        unitPrices: buildUnitPricesFromRoomItems(nextItems),
      };
    });
  };

  const handleStepGlobalRoomPrice = (key: string, delta: number) => {
    isPricingDirtyRef.current = true;
    setPricingFeedback(null);
    setPricingDraft((prev) => {
      const nextItems = (prev.roomItems ?? getConfiguredRoomItems(prev)).map((item) => {
        if (item.key !== key) return item;
        const nextPrice = Math.max(0, Number(((item.price || 0) + delta).toFixed(2)));
        return { ...item, price: nextPrice };
      });
      return {
        ...prev,
        roomItems: nextItems,
        unitPrices: buildUnitPricesFromRoomItems(nextItems),
      };
    });
  };

  const handleUpdateGlobalRoomLabel = (key: string, nextLabel: string) => {
    isPricingDirtyRef.current = true;
    setPricingFeedback(null);
    setPricingDraft((prev) => {
      const nextItems = (prev.roomItems ?? getConfiguredRoomItems(prev)).map((item) => {
        if (item.key !== key) return item;
        const trimmed = nextLabel.trim();
        const prevAutoUnit = `por ${item.label.trim().toLowerCase()}`;
        const keepAutoUnit = !item.unitLabel || item.unitLabel.toLowerCase() === prevAutoUnit;
        return {
          ...item,
          label: nextLabel,
          unitLabel: keepAutoUnit && trimmed ? `por ${trimmed.toLowerCase()}` : item.unitLabel,
        };
      });
      return {
        ...prev,
        roomItems: nextItems,
      };
    });
  };

  const handleAddGlobalRoom = () => {
    setPricingError(null);
    setPricingFeedback(null);
    const trimmed = newRoomLabel.trim();
    if (!trimmed) {
      setPricingError('Digite o nome do cômodo antes de adicionar.');
      return;
    }
    const existing = draftRoomItems;
    if (existing.some((item) => item.label.trim().toLowerCase() === trimmed.toLowerCase())) {
      setPricingError(`Já existe um cômodo chamado "${trimmed}" na lista global.`);
      return;
    }
    const slug = trimmed
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    const key = `custom_${slug || 'comodo'}_${Date.now().toString(36)}`;
    const safePrice =
      Number.isFinite(newRoomPrice) && newRoomPrice >= 0
        ? Number(newRoomPrice.toFixed(2))
        : 0;
    const newItem: GlobalPlanRoomItem = {
      key,
      label: trimmed,
      unitLabel: `por ${trimmed.toLowerCase()}`,
      price: safePrice,
      isRoomType: true,
      keywords: [trimmed.toLowerCase()],
    };
    isPricingDirtyRef.current = true;
    setPricingDraft((prev) => {
      const nextItems = [...(prev.roomItems ?? getConfiguredRoomItems(prev)), newItem];
      return {
        ...prev,
        roomItems: nextItems,
        unitPrices: buildUnitPricesFromRoomItems(nextItems),
      };
    });
    setNewRoomLabel('');
    setNewRoomPrice(10);
  };

  const handleRemoveGlobalRoom = (key: string) => {
    setPricingError(null);
    setPricingFeedback(null);
    if (draftRoomItems.length <= 1) {
      setPricingError('É necessário manter pelo menos 1 cômodo ou item na tabela global.');
      return;
    }
    isPricingDirtyRef.current = true;
    setPricingDraft((prev) => {
      const nextItems = (prev.roomItems ?? getConfiguredRoomItems(prev)).filter(
        (item) => item.key !== key,
      );
      return {
        ...prev,
        roomItems: nextItems,
        unitPrices: buildUnitPricesFromRoomItems(nextItems),
      };
    });
  };

  type NumericTierField =
    | 'baseStandard'
    | 'plusExtra'
    | 'plusExtraPercent'
    | 'monthlyCashback'
    | 'cashbackPercentOfExtra'
    | 'roomMultiplier';

  const handleUpdateGlobalTier = (
    tier: PlanTier,
    field: NumericTierField,
    val: number,
  ) => {
    const safeVal = Number.isFinite(val) && val >= 0 ? Number(val.toFixed(2)) : 0;
    isPricingDirtyRef.current = true;
    setPricingFeedback(null);
    setPricingDraft((prev) => ({
      ...prev,
      tiers: {
        ...prev.tiers,
        [tier]: {
          ...prev.tiers[tier],
          [field]: safeVal,
        },
      },
    }));
  };

  const handleStepGlobalTier = (
    tier: PlanTier,
    field: NumericTierField,
    delta: number,
  ) => {
    isPricingDirtyRef.current = true;
    setPricingFeedback(null);
    setPricingDraft((prev) => {
      const curr = Number(prev.tiers[tier][field] ?? 0);
      const nextVal = Math.max(0, Number((curr + delta).toFixed(2)));
      return {
        ...prev,
        tiers: {
          ...prev.tiers,
          [tier]: {
            ...prev.tiers[tier],
            [field]: nextVal,
          },
        },
      };
    });
  };

  const handleUpdateGlobalTierMode = (
    tier: PlanTier,
    field: 'plusExtraMode' | 'cashbackMode',
    mode: 'fixed' | 'percent',
  ) => {
    isPricingDirtyRef.current = true;
    setPricingFeedback(null);
    setPricingDraft((prev) => ({
      ...prev,
      tiers: {
        ...prev.tiers,
        [tier]: {
          ...prev.tiers[tier],
          [field]: mode,
        },
      },
    }));
  };

  const handleUpdateGlobalPromo = (
    updater: (prevPromo: PromoDiscountConfig) => PromoDiscountConfig,
  ) => {
    isPricingDirtyRef.current = true;
    setPricingFeedback(null);
    setPricingDraft((prev) => {
      const currentPromo = clonePromoDiscount(prev.promoDiscount);
      return {
        ...prev,
        promoDiscount: clonePromoDiscount(updater(currentPromo)),
      };
    });
  };

  const handleSaveGlobalPricing = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setPricingError(null);
    setPricingFeedback(null);

    const items = draftRoomItems.map((item) => ({
      ...item,
      label: item.label.trim(),
      price: Number((Number.isFinite(item.price) && item.price >= 0 ? item.price : 0).toFixed(2)),
    }));
    const emptyIdx = items.findIndex((item) => !item.label);
    if (emptyIdx !== -1) {
      setPricingError(`Preencha o nome do cômodo #${emptyIdx + 1} antes de salvar.`);
      return;
    }

    const payload: GlobalPlanPricingConfig = {
      roomItems: items,
      unitPrices: buildUnitPricesFromRoomItems(items),
      tiers: pricingDraft.tiers,
      promoDiscount: clonePromoDiscount(pricingDraft.promoDiscount),
    };

    setSavingPricing(true);
    try {
      const saved = await apiFetch<GlobalPlanPricingConfig>('/api/admin/plan-pricing', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      isPricingDirtyRef.current = false;
      lastSyncedUpdatedAtRef.current = saved.updatedAt;
      setPricingDraft(clonePlanPricingConfig(saved));
      await onRefresh();
      setPricingFeedback(
        'Valores globais, cômodos, Plus Cashback e descontos promocionais salvos com sucesso!',
      );
    } catch (err) {
      setPricingError(
        err instanceof Error ? err.message : 'Erro ao salvar valores dos planos.',
      );
    } finally {
      setSavingPricing(false);
    }
  };

  const handleResetDefaultPricing = async () => {
    setPricingError(null);
    setPricingFeedback(null);
    const defaultConfig = clonePlanPricingConfig(DEFAULT_PLAN_PRICING_CONFIG);
    setSavingPricing(true);
    try {
      const saved = await apiFetch<GlobalPlanPricingConfig>('/api/admin/plan-pricing', {
        method: 'PUT',
        body: JSON.stringify({
          roomItems: defaultConfig.roomItems,
          unitPrices: defaultConfig.unitPrices,
          tiers: defaultConfig.tiers,
          promoDiscount: defaultConfig.promoDiscount,
        }),
      });
      isPricingDirtyRef.current = false;
      lastSyncedUpdatedAtRef.current = saved.updatedAt;
      setPricingDraft(clonePlanPricingConfig(saved));
      await onRefresh();
      setPricingFeedback(
        'Padrão inicial restaurado e salvo! Todos os cômodos, valores de Plus Cashback e descontos voltaram ao padrão.',
      );
    } catch (err) {
      setPricingError(
        err instanceof Error ? err.message : 'Erro ao restaurar o padrão inicial.',
      );
    } finally {
      setSavingPricing(false);
    }
  };

  const handleUpdateInspectionUnitPrice = (key: string, val: number) => {
    if (!activeInspection) return;
    isProposalDirtyRef.current = true;
    setFeedback(null);
    const safeVal = Number.isFinite(val) && val >= 0 ? Number(val.toFixed(2)) : 0;
    const nextUnits: RoomUnitPrices = {
      ...unitPricesDraft,
      [key]: safeVal,
    };
    setUnitPricesDraft(nextUnits);
    setProposal(
      calculateProposalFromConfig(activeInspection.counts, planPricingConfig, nextUnits),
    );
  };

  const handleRecalculateFromGlobal = () => {
    if (!activeInspection) return;
    isProposalDirtyRef.current = true;
    const freshUnits = buildUnitPricesFromRoomItems(
      getConfiguredRoomItems(planPricingConfig),
    );
    setUnitPricesDraft(freshUnits);
    setProposal(
      calculateProposalFromConfig(
        activeInspection.counts,
        planPricingConfig,
        freshUnits,
      ),
    );
    setProposalPromoDiscount(clonePromoDiscount(planPricingConfig.promoDiscount));
    setFeedback(
      'Valores dos 3 planos e regra de desconto recalculados usando a sua tabela global atual. Agora clique em "Atualizar e Reenviar Plano" abaixo para salvar e enviar ao cliente.',
    );
  };

  const updateField = (
    tier: PlanTier,
    field: 'standardMonthly' | 'plusMonthly' | 'monthlyCashback',
    value: number,
  ) => {
    isProposalDirtyRef.current = true;
    setFeedback(null);
    setProposal((prev) => ({
      ...prev,
      [tier]: {
        ...prev[tier],
        [field]: Number.isFinite(value) && value >= 0 ? value : 0,
      },
    }));
  };

  const handleSendProposal = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeInspection) return;
    setError(null);
    setFeedback(null);

    for (const tier of ['basico', 'comfort', 'corporativo'] as PlanTier[]) {
      const opt = proposal[tier];
      if (
        !Number.isFinite(opt.standardMonthly) ||
        opt.standardMonthly <= 0 ||
        !Number.isFinite(opt.plusMonthly) ||
        opt.plusMonthly <= 0 ||
        !Number.isFinite(opt.monthlyCashback) ||
        opt.monthlyCashback < 0
      ) {
        setError(
          `Informe valores mensais maiores que zero para o ${PLAN_META[tier].label} antes de salvar/enviar.`,
        );
        return;
      }
    }

    const wasAlreadySent = Boolean(activeInspection.proposal);
    const linkedClientBefore = users.find((u) => u.id === activeInspection.clientId) ?? null;
    const hadActiveClientPlan = Boolean(
      linkedClientBefore &&
        (linkedClientBefore.status === 'Assinante Ativo' ||
          linkedClientBefore.status === 'Cancelamento Solicitado' ||
          linkedClientBefore.planTier !== null),
    );
    setSaving(true);
    try {
      await apiFetch(`/api/admin/inspections/${activeInspection.id}/proposal`, {
        method: 'POST',
        body: JSON.stringify({
          proposal,
          proposalNotes,
          proposalRoomPricing: unitPricesDraft,
          proposalPromoDiscount: clonePromoDiscount(proposalPromoDiscount),
        }),
      });
      isProposalDirtyRef.current = false;
      await onRefresh();
      const promoDesc =
        proposalPromoDiscount.durationMonths > 0
          ? ` Promoção configurada: ${formatPromoSummaryText(proposalPromoDiscount)}.`
          : ' Sem desconto promocional nos primeiros meses.';
      setFeedback(
        hadActiveClientPlan
          ? `Plano zerado e reenviado para ${activeInspection.clientName}! Cashback acumulado, parcelas de materiais nos boletos e fidelidade vigente foram preservados para a nova escolha.${promoDesc}`
          : wasAlreadySent
          ? `Plano atualizado e reenviado para ${activeInspection.clientName}!${promoDesc}`
          : `Plano criado e enviado para ${activeInspection.clientName}!${promoDesc}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar plano.');
    } finally {
      setSaving(false);
    }
  };

  const matchesFilters = (insp: Inspection) => {
    if (clientFilterId !== 'all' && insp.clientId !== clientFilterId) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      insp.clientName.toLowerCase().includes(q) ||
      insp.protocol.toLowerCase().includes(q) ||
      insp.clientAddress.toLowerCase().includes(q)
    );
  };

  const getLinkedClient = (clientId: string) =>
    users.find((u) => u.id === clientId) ?? null;

  const isClientActiveOnPlan = (insp: Inspection) => {
    const client = getLinkedClient(insp.clientId);
    return (
      Boolean(insp.proposal) &&
      (client?.status === 'Assinante Ativo' || client?.status === 'Cancelamento Solicitado')
    );
  };

  const handleApproveClientDocs = async (client: UserPublic) => {
    setError(null);
    setFeedback(null);
    setDocBusyClientId(client.id);
    try {
      await apiFetch(`/api/admin/clients/${client.id}/approve-documents`, {
        method: 'POST',
      });
      await onRefresh();
      setFeedback(
        `Documentos de ${client.name} aprovados! O cliente já pode aceitar e assinar o plano em Meu Plano.`,
      );
    } finally {
      setDocBusyClientId(null);
    }
  };

  const handleRejectClientDocs = async (client: UserPublic, reason: string) => {
    setError(null);
    setFeedback(null);
    setDocBusyClientId(client.id);
    try {
      await apiFetch(`/api/admin/clients/${client.id}/reject-documents`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      await onRefresh();
      setFeedback(
        `Documentos de ${client.name} recusados. O cliente foi notificado para corrigir e reenviar.`,
      );
    } finally {
      setDocBusyClientId(null);
    }
  };

  const filteredAllInitial = allInitial.filter(matchesFilters);
  const aguardandoList = filteredAllInitial
    .filter((i) => !i.proposal)
    .sort((a, b) => Number(isInspectionConcluded(b)) - Number(isInspectionConcluded(a)));
  const confirmedAdminOnlyList = filteredAllInitial.filter(
    (i) => Boolean(i.proposal) && !isClientActiveOnPlan(i),
  );
  const confirmedBothList = filteredAllInitial.filter((i) => isClientActiveOnPlan(i));
  const pendingDocsList = filteredAllInitial.filter(
    (i) => getClientDocumentStatus(getLinkedClient(i.clientId)) === 'pending',
  );

  const totalAguardandoCount = allInitial.filter((i) => !i.proposal).length;
  const totalAdminOnlyCount = allInitial.filter(
    (i) => Boolean(i.proposal) && !isClientActiveOnPlan(i),
  ).length;
  const totalBothCount = allInitial.filter((i) => isClientActiveOnPlan(i)).length;
  const totalPendingDocsCount = allInitial.filter(
    (i) => getClientDocumentStatus(getLinkedClient(i.clientId)) === 'pending',
  ).length;

  const activeRoomSubtotal = activeInspection
    ? calculateRoomPricingSubtotal(
        activeInspection.counts,
        unitPricesDraft,
        configuredRoomItems,
      )
    : 0;

  return (
    <div className="space-y-6">
      {/* Cabeçalho + Aba superior de Alterar Valores de Plano */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
            Planos e Precificação por Cômodo
          </h2>
          <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
            Configure os cômodos, o acréscimo e retorno do Plus Cashback (% ou R$) e os descontos promocionais dos primeiros meses na aba superior.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-xl bg-[#EEF2F0] dark:bg-[#262B29] p-1">
            <button
              type="button"
              onClick={() => {
                setViewMode('clients');
                setPricingFeedback(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                viewMode === 'clients'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                  : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
              }`}
            >
              <BadgeDollarSign className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
              <span>Iniciar Plano do Cliente</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('pricing');
                setSelectedId(null);
                setFeedback(null);
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                viewMode === 'pricing'
                  ? 'bg-[#10B981] text-[#161918] border border-[#059669] shadow-sm'
                  : 'text-[#262B29] dark:text-[#D5DDD9] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>Alterar Valores de Plano</span>
            </button>
          </div>

          {viewMode === 'clients' && activeInspection && (
            <button
              type="button"
              onClick={() => {
                setSelectedId(null);
                setFeedback(null);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Voltar à Lista</span>
            </button>
          )}
        </div>
      </div>

      {/* ABA SUPERIOR: ALTERAR VALORES DE PLANO (GLOBAL POR CÔMODO) */}
      {viewMode === 'pricing' && (
        <form onSubmit={(e) => void handleSaveGlobalPricing(e)} noValidate className="space-y-6">
          {pricingError && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300">
              {pricingError}
            </div>
          )}
          {pricingFeedback && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{pricingFeedback}</span>
            </div>
          )}

          {/* Tabela Global: Preço, Nome, Adição e Remoção de Cômodos */}
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Cômodos e Valores Globais ({draftRoomItems.length})
                </h3>
                <p className="mt-0.5 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                  Edite o nome de cada cômodo, ajuste os valores nos botões - / + (ou digitando), adicione novos cômodos ou remova os que não quiser usar.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={savingPricing}
                  onClick={() => void handleResetDefaultPricing()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restaurar Padrão
                </button>
                <button
                  type="submit"
                  disabled={savingPricing}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{savingPricing ? 'Salvando...' : 'Salvar Alterações Globais'}</span>
                </button>
              </div>
            </div>

            {/* Adicionar Novo Cômodo */}
            <div className="rounded-xl border border-dashed border-emerald-300 dark:border-emerald-700/60 bg-emerald-50/40 dark:bg-emerald-950/40 p-4 flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex-1 min-w-0">
                <label className="block text-xs font-bold text-[#161918] dark:text-[#F8FAF9] mb-1">
                  Nome do Novo Cômodo
                </label>
                <input
                  type="text"
                  value={newRoomLabel}
                  onChange={(e) => setNewRoomLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddGlobalRoom();
                    }
                  }}
                  placeholder="Ex.: Lavabo, Garagem, Área Gourmet, Suíte..."
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>
              <div className="w-full sm:w-44">
                <label className="block text-xs font-bold text-[#161918] dark:text-[#F8FAF9] mb-1">
                  Valor Unitário (R$)
                </label>
                <div className="flex items-center rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                  <button
                    type="button"
                    onClick={() =>
                      setNewRoomPrice((prev) => Math.max(0, Number((prev - 1).toFixed(2))))
                    }
                    className="px-2.5 py-2 text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                    aria-label="Diminuir valor do novo cômodo"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={newRoomPrice}
                    onChange={(e) =>
                      setNewRoomPrice(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-full min-w-0 py-2 text-center font-mono-num text-sm font-bold text-[#161918] dark:text-[#F8FAF9] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setNewRoomPrice((prev) => Number((prev + 1).toFixed(2)))
                    }
                    className="px-2.5 py-2 text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                    aria-label="Aumentar valor do novo cômodo"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={handleAddGlobalRoom}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-4 w-4 text-[#10B981]" />
                <span>Adicionar Cômodo</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {draftRoomItems.map((item) => {
                const stepAmount = item.key === 'distanceKm' ? 0.5 : 1;
                return (
                  <div
                    key={item.key}
                    className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <label className="block text-[10px] font-semibold uppercase tracking-wide text-[#5C6561] dark:text-[#9CA6A1]">
                          Nome do Cômodo
                        </label>
                        <input
                          type="text"
                          value={item.label}
                          onChange={(e) =>
                            handleUpdateGlobalRoomLabel(item.key, e.target.value)
                          }
                          placeholder="Nome do cômodo"
                          className="mt-0.5 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-sm font-bold text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveGlobalRoom(item.key)}
                        disabled={draftRoomItems.length <= 1}
                        title="Remover cômodo"
                        aria-label={`Remover ${item.label}`}
                        className="mt-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/45 disabled:opacity-40 cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px] text-[#5C6561] dark:text-[#9CA6A1] mb-1">
                        <span>Valor ({item.unitLabel})</span>
                        <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {formatCurrencyBRL(item.price)}
                        </span>
                      </div>
                      <div className="flex items-center rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                        <button
                          type="button"
                          onClick={() => handleStepGlobalRoomPrice(item.key, -stepAmount)}
                          className="px-2.5 py-2 text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] active:bg-slate-200 dark:active:bg-[#353D3A] dark:bg-[#2D3331] cursor-pointer border-r border-[#E2E7E4] dark:border-[#262B29]"
                          aria-label={`Diminuir valor de ${item.label}`}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="pl-2 text-xs font-bold text-[#747E7A] dark:text-[#747E7A] select-none">
                          R$
                        </span>
                        <input
                          type="number"
                          step="any"
                          min={0}
                          value={item.price}
                          onChange={(e) =>
                            handleUpdateGlobalRoomPrice(item.key, Number(e.target.value))
                          }
                          className="w-full min-w-0 py-2 px-1.5 text-center font-mono-num text-sm font-bold text-[#161918] dark:text-[#F8FAF9] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleStepGlobalRoomPrice(item.key, stepAmount)}
                          className="px-2.5 py-2 text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] active:bg-slate-200 dark:active:bg-[#353D3A] dark:bg-[#2D3331] cursor-pointer border-l border-[#E2E7E4] dark:border-[#262B29]"
                          aria-label={`Aumentar valor de ${item.label}`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Valores Base e Multiplicadores por Plano */}
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 sm:p-6 space-y-5">
            <div className="border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
              <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                Composição Base dos Planos (Básico, Comfort e Corporativo)
              </h3>
              <p className="mt-0.5 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                Fórmula automática:{' '}
                <strong className="text-[#161918] dark:text-[#F8FAF9]">
                  Mensalidade Standard = Valor Base + (Soma dos Cômodos × Multiplicador)
                </strong>{' '}
                · Se quiser cobrar apenas a soma exata dos cômodos sem taxa fixa, deixe o Valor Base em <strong>R$ 0,00</strong> e Multiplicador <strong>1.00</strong>.
              </p>
            </div>

            {(() => {
              const sampleCounts = {
                floors: 1,
                totalRooms: 5,
                bedrooms: 2,
                livingRooms: 1,
                kitchens: 1,
                bathrooms: 1,
                offices: 0,
                serviceAreas: 1,
                balconies: 0,
                penthouses: 0,
                pools: 0,
                bbqs: 0,
                distanceKm: 5,
                othersNote: '',
              };
              const liveSample = calculateProposalFromConfig(sampleCounts, {
                ...pricingDraft,
                roomItems: draftRoomItems,
                unitPrices: buildUnitPricesFromRoomItems(draftRoomItems),
              });
              const unitSum = draftRoomItems.reduce((acc, r) => acc + (Number(r.price) || 0), 0);

              return (
                <>
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#161918] dark:text-[#F8FAF9]">
                      Prévia em tempo real (soma de 1 unidade de cada item da tabela:{' '}
                      <strong className="font-mono-num">{formatCurrencyBRL(unitSum)}</strong>):
                    </span>
                    <div className="flex flex-wrap items-center gap-3 font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                      <span>Básico: {formatCurrencyBRL(liveSample.basico.standardMonthly)}</span>
                      <span>· Comfort: {formatCurrencyBRL(liveSample.comfort.standardMonthly)}</span>
                      <span>· Corporativo: {formatCurrencyBRL(liveSample.corporativo.standardMonthly)}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {(['basico', 'comfort', 'corporativo'] as PlanTier[]).map((tier) => {
                      const meta = PLAN_META[tier];
                      const rule = pricingDraft.tiers[tier];
                      const sampleStd = liveSample[tier].standardMonthly;
                      const plusSummary = computeTierPlusAndCashback(sampleStd, rule);
                      const isPlusPercent = rule.plusExtraMode === 'percent';
                      const isCashbackPercent = rule.cashbackMode === 'percent';
                      return (
                        <div
                          key={tier}
                          className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/60 dark:bg-[#262B29]/60 p-4 space-y-3"
                        >
                          <div>
                            <p className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                              {meta.label}
                            </p>
                            <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                              {meta.servicesLimit} serv. + {meta.emergenciesLimit} emerg./mês
                            </p>
                          </div>

                          <div className="space-y-2.5 text-xs">
                            <div>
                              <label className="block font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                                Valor Base Standard (R$)
                              </label>
                              <div className="mt-1 flex items-center rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleStepGlobalTier(tier, 'baseStandard', -5)
                                  }
                                  className="px-2.5 py-1.5 text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer border-r border-[#E2E7E4] dark:border-[#262B29]"
                                  aria-label={`Diminuir Valor Base de ${meta.label}`}
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <input
                                  type="number"
                                  step="any"
                                  min={0}
                                  value={rule.baseStandard}
                                  onChange={(e) =>
                                    handleUpdateGlobalTier(
                                      tier,
                                      'baseStandard',
                                      Number(e.target.value),
                                    )
                                  }
                                  className="w-full min-w-0 px-2 py-1.5 text-center font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleStepGlobalTier(tier, 'baseStandard', 5)
                                  }
                                  className="px-2.5 py-1.5 text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer border-l border-[#E2E7E4] dark:border-[#262B29]"
                                  aria-label={`Aumentar Valor Base de ${meta.label}`}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            <div>
                              <label className="block font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                                Multiplicador dos Cômodos (x)
                              </label>
                              <div className="mt-1 flex items-center rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleStepGlobalTier(tier, 'roomMultiplier', -0.05)
                                  }
                                  className="px-2.5 py-1.5 text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer border-r border-[#E2E7E4] dark:border-[#262B29]"
                                  aria-label={`Diminuir Multiplicador de ${meta.label}`}
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <input
                                  type="number"
                                  step="any"
                                  min={0}
                                  value={rule.roomMultiplier}
                                  onChange={(e) =>
                                    handleUpdateGlobalTier(
                                      tier,
                                      'roomMultiplier',
                                      Number(e.target.value),
                                    )
                                  }
                                  className="w-full min-w-0 px-2 py-1.5 text-center font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleStepGlobalTier(tier, 'roomMultiplier', 0.05)
                                  }
                                  className="px-2.5 py-1.5 text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer border-l border-[#E2E7E4] dark:border-[#262B29]"
                                  aria-label={`Aumentar Multiplicador de ${meta.label}`}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Adicional Plus Cashback (o que o cliente paga a mais) */}
                            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5 space-y-2">
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  Acréscimo Plus Cashback
                                </span>
                                <div className="inline-flex rounded-md bg-[#EEF2F0] dark:bg-[#262B29] p-0.5 text-[10px] font-bold">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateGlobalTierMode(tier, 'plusExtraMode', 'fixed')
                                    }
                                    className={`px-2 py-0.5 rounded cursor-pointer ${
                                      !isPlusPercent
                                        ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                                        : 'text-[#4B5450] dark:text-[#BCC7C2]'
                                    }`}
                                  >
                                    +R$
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateGlobalTierMode(tier, 'plusExtraMode', 'percent')
                                    }
                                    className={`px-2 py-0.5 rounded cursor-pointer ${
                                      isPlusPercent
                                        ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                                        : 'text-[#4B5450] dark:text-[#BCC7C2]'
                                    }`}
                                  >
                                    +%
                                  </button>
                                </div>
                              </div>

                              <div className="flex items-center rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleStepGlobalTier(
                                      tier,
                                      isPlusPercent ? 'plusExtraPercent' : 'plusExtra',
                                      isPlusPercent ? -5 : -5,
                                    )
                                  }
                                  className="px-2.5 py-1.5 text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer border-r border-[#E2E7E4] dark:border-[#262B29]"
                                  aria-label={`Diminuir Acréscimo Plus de ${meta.label}`}
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="pl-2 text-[11px] font-bold text-[#747E7A] dark:text-[#747E7A] select-none">
                                  {isPlusPercent ? '+%' : '+R$'}
                                </span>
                                <input
                                  type="number"
                                  step="any"
                                  min={0}
                                  value={isPlusPercent ? (rule.plusExtraPercent ?? 0) : rule.plusExtra}
                                  onChange={(e) =>
                                    handleUpdateGlobalTier(
                                      tier,
                                      isPlusPercent ? 'plusExtraPercent' : 'plusExtra',
                                      Number(e.target.value),
                                    )
                                  }
                                  className="w-full min-w-0 px-2 py-1.5 text-center font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleStepGlobalTier(
                                      tier,
                                      isPlusPercent ? 'plusExtraPercent' : 'plusExtra',
                                      5,
                                    )
                                  }
                                  className="px-2.5 py-1.5 text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer border-l border-[#E2E7E4] dark:border-[#262B29]"
                                  aria-label={`Aumentar Acréscimo Plus de ${meta.label}`}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                                Prévia: +{formatCurrencyBRL(plusSummary.plusExtraAmount)} → Plus por{' '}
                                <strong className="text-[#161918] dark:text-[#F8FAF9]">
                                  {formatCurrencyBRL(plusSummary.plusMonthly)}/mês
                                </strong>
                              </p>
                            </div>

                            {/* Retorno de Cashback para Material */}
                            <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/25 p-2.5 space-y-2">
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-bold text-amber-900 dark:text-amber-200">
                                  Cashback p/ Material
                                </span>
                                <div className="inline-flex rounded-md bg-[#FFFFFF] dark:bg-[#1D2220] border border-amber-200 dark:border-amber-800/60 p-0.5 text-[10px] font-bold">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateGlobalTierMode(tier, 'cashbackMode', 'fixed')
                                    }
                                    className={`px-2 py-0.5 rounded cursor-pointer ${
                                      !isCashbackPercent
                                        ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                                        : 'text-[#4B5450] dark:text-[#BCC7C2]'
                                    }`}
                                  >
                                    R$
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateGlobalTierMode(tier, 'cashbackMode', 'percent')
                                    }
                                    className={`px-2 py-0.5 rounded cursor-pointer ${
                                      isCashbackPercent
                                        ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                                        : 'text-[#4B5450] dark:text-[#BCC7C2]'
                                    }`}
                                  >
                                    % do extra
                                  </button>
                                </div>
                              </div>

                              <div className="flex items-center rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleStepGlobalTier(
                                      tier,
                                      isCashbackPercent
                                        ? 'cashbackPercentOfExtra'
                                        : 'monthlyCashback',
                                      -5,
                                    )
                                  }
                                  className="px-2.5 py-1.5 text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer border-r border-[#E2E7E4] dark:border-[#262B29]"
                                  aria-label={`Diminuir Cashback de ${meta.label}`}
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="pl-2 text-[11px] font-bold text-[#747E7A] dark:text-[#747E7A] select-none">
                                  {isCashbackPercent ? '%' : 'R$'}
                                </span>
                                <input
                                  type="number"
                                  step="any"
                                  min={0}
                                  value={
                                    isCashbackPercent
                                      ? (rule.cashbackPercentOfExtra ?? 50)
                                      : rule.monthlyCashback
                                  }
                                  onChange={(e) =>
                                    handleUpdateGlobalTier(
                                      tier,
                                      isCashbackPercent
                                        ? 'cashbackPercentOfExtra'
                                        : 'monthlyCashback',
                                      Number(e.target.value),
                                    )
                                  }
                                  className="w-full min-w-0 px-2 py-1.5 text-center font-mono-num font-semibold text-amber-800 dark:text-amber-300 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleStepGlobalTier(
                                      tier,
                                      isCashbackPercent
                                        ? 'cashbackPercentOfExtra'
                                        : 'monthlyCashback',
                                      5,
                                    )
                                  }
                                  className="px-2.5 py-1.5 text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer border-l border-[#E2E7E4] dark:border-[#262B29]"
                                  aria-label={`Aumentar Cashback de ${meta.label}`}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <p className="text-[11px] text-amber-900 dark:text-amber-200">
                                Cliente paga <strong>+{formatCurrencyBRL(plusSummary.plusExtraAmount)}</strong> e ganha{' '}
                                <strong className="font-mono-num">
                                  {formatCurrencyBRL(plusSummary.monthlyCashback)}/mês
                                </strong>{' '}
                                grátis só para gastar com material.
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desconto Promocional nos Primeiros Meses (0 a 24 meses) */}
                  {(() => {
                    const promoCfg = clonePromoDiscount(pricingDraft.promoDiscount);
                    const applyAllGlobalMonths = () => {
                      const v = Math.max(0, Number(globalApplyAllVal) || 0);
                      const isPct = promoCfg.mode === 'percent';
                      const clamped = isPct ? Math.min(100, Number(v.toFixed(2))) : Number(v.toFixed(2));
                      handleUpdateGlobalPromo((p) => ({
                        ...p,
                        months: p.months.map((m) =>
                          isPct ? { ...m, percent: clamped } : { ...m, fixedAmount: clamped },
                        ),
                      }));
                    };
                    return (
                      <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 p-4 sm:p-5 space-y-4">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-emerald-200/70 pb-3">
                          <div>
                            <h4 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                              Desconto Promocional por Quantidade de Meses (0 a 24 meses)
                            </h4>
                            <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                              Defina quantos meses o desconto vale e se será em <strong>% da parcela</strong> ou em <strong>valor fixo (R$)</strong>.
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <div className="inline-flex flex-wrap items-center rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] p-0.5 text-xs font-bold">
                              {([0, 1, 2, 3, 6, 12] as const).map((dur) => (
                                <button
                                  key={dur}
                                  type="button"
                                  onClick={() =>
                                    handleUpdateGlobalPromo((p) => ({
                                      ...p,
                                      durationMonths: dur,
                                    }))
                                  }
                                  className={`px-2.5 py-1.5 rounded-md cursor-pointer transition whitespace-nowrap ${
                                    promoCfg.durationMonths === dur
                                      ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                                      : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                                  }`}
                                >
                                  {dur === 0 ? 'Sem desc.' : `${dur} ${dur === 1 ? 'mês' : 'meses'}`}
                                </button>
                              ))}
                              <div className="inline-flex items-center border-l border-[#E2E7E4] dark:border-[#262B29] pl-1.5 ml-1 gap-1">
                                <span className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-semibold">Qtd:</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={24}
                                  value={promoCfg.durationMonths}
                                  onChange={(e) =>
                                    handleUpdateGlobalPromo((p) => ({
                                      ...p,
                                      durationMonths: Math.min(
                                        24,
                                        Math.max(0, Math.round(Number(e.target.value) || 0)),
                                      ),
                                    }))
                                  }
                                  className="w-12 rounded border border-[#E2E7E4] dark:border-[#262B29] py-1 text-center font-mono-num text-xs font-bold text-[#161918] dark:text-[#F8FAF9] focus:outline-none"
                                  aria-label="Quantidade personalizada de meses"
                                />
                              </div>
                            </div>

                            <div className="inline-flex items-center rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] p-0.5 text-xs font-bold">
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateGlobalPromo((p) => ({
                                    ...p,
                                    mode: 'percent',
                                  }))
                                }
                                className={`px-2.5 py-1.5 rounded-md cursor-pointer transition whitespace-nowrap ${
                                  promoCfg.mode === 'percent'
                                    ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                                    : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                                }`}
                              >
                                Porcentagem (%)
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateGlobalPromo((p) => ({
                                    ...p,
                                    mode: 'fixed',
                                  }))
                                }
                                className={`px-2.5 py-1.5 rounded-md cursor-pointer transition whitespace-nowrap ${
                                  promoCfg.mode === 'fixed'
                                    ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                                    : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                                }`}
                              >
                                Valor Fixo (R$)
                              </button>
                            </div>
                          </div>
                        </div>

                        {promoCfg.durationMonths === 0 ? (
                          <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                            Nenhum desconto promocional aplicado — o cliente paga o valor mensal integral desde o 1º mês.
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {promoCfg.durationMonths > 1 && (
                              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs">
                                <span className="font-semibold text-[#161918] dark:text-[#F8FAF9]">
                                  Preencher todos os {promoCfg.durationMonths} meses com:
                                </span>
                                <input
                                  type="number"
                                  step="any"
                                  min={0}
                                  max={promoCfg.mode === 'percent' ? 100 : undefined}
                                  value={globalApplyAllVal}
                                  onChange={(e) => setGlobalApplyAllVal(e.target.value)}
                                  className="w-20 rounded border border-[#D4DDD8] dark:border-[#353D3A] px-2 py-1 text-center font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]"
                                />
                                <span className="font-bold text-[#5C6561] dark:text-[#9CA6A1]">
                                  {promoCfg.mode === 'percent' ? '%' : 'R$'}
                                </span>
                                <button
                                  type="button"
                                  onClick={applyAllGlobalMonths}
                                  className="rounded-md bg-[#161918] dark:bg-[#262B29] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                                >
                                  Aplicar a todos
                                </button>
                              </div>
                            )}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                              {Array.from(
                                { length: promoCfg.durationMonths },
                                (_, idx) => idx,
                              ).map((idx) => {
                                const mCfg = promoCfg.months[idx] ?? {
                                  percent: 0,
                                  fixedAmount: 0,
                                };
                                const isPct = promoCfg.mode === 'percent';
                                const activeVal = isPct ? mCfg.percent : mCfg.fixedAmount;
                                const bDisc = calculateMonthDiscountedPrice(
                                  liveSample.basico.standardMonthly,
                                  idx + 1,
                                  promoCfg,
                                );
                                const cDisc = calculateMonthDiscountedPrice(
                                  liveSample.comfort.standardMonthly,
                                  idx + 1,
                                  promoCfg,
                                );
                                const corpDisc = calculateMonthDiscountedPrice(
                                  liveSample.corporativo.standardMonthly,
                                  idx + 1,
                                  promoCfg,
                                );

                                const setMonthVal = (nextVal: number) => {
                                  handleUpdateGlobalPromo((p) => {
                                    const nextMonths = p.months.map((m) => ({ ...m }));
                                    while (nextMonths.length <= idx) {
                                      nextMonths.push({ percent: 0, fixedAmount: 0 });
                                    }
                                    if (isPct) {
                                      nextMonths[idx].percent = Math.min(
                                        100,
                                        Math.max(0, Number(nextVal.toFixed(2))),
                                      );
                                    } else {
                                      nextMonths[idx].fixedAmount = Math.max(
                                        0,
                                        Number(nextVal.toFixed(2)),
                                      );
                                    }
                                    return { ...p, months: nextMonths };
                                  });
                                };

                                return (
                                  <div
                                    key={idx}
                                    className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 space-y-2.5"
                                  >
                                    <div className="flex items-center justify-between">
                                      <span className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                                        {idx + 1}º Mês
                                      </span>
                                      <span className="rounded bg-emerald-100 dark:bg-emerald-950/55 px-2 py-0.5 text-[11px] font-bold text-emerald-900 dark:text-emerald-200 font-mono-num">
                                        {isPct
                                          ? `${mCfg.percent}% OFF`
                                          : `-${formatCurrencyBRL(mCfg.fixedAmount)}`}
                                      </span>
                                    </div>

                                    <div className="flex items-center rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                                      <button
                                        type="button"
                                        onClick={() => setMonthVal(activeVal - 5)}
                                        className="px-2.5 py-2 text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer border-r border-[#E2E7E4] dark:border-[#262B29]"
                                        aria-label={`Diminuir desconto do ${idx + 1}º mês`}
                                      >
                                        <Minus className="h-3.5 w-3.5" />
                                      </button>
                                      <span className="pl-2 text-xs font-bold text-[#747E7A] dark:text-[#747E7A] select-none">
                                        {isPct ? '%' : 'R$'}
                                      </span>
                                      <input
                                        type="number"
                                        step="any"
                                        min={0}
                                        max={isPct ? 100 : undefined}
                                        value={activeVal}
                                        onChange={(e) => setMonthVal(Number(e.target.value) || 0)}
                                        className="w-full min-w-0 px-2 py-2 text-center font-mono-num text-sm font-bold text-[#161918] dark:text-[#F8FAF9] focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => setMonthVal(activeVal + 5)}
                                        className="px-2.5 py-2 text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer border-l border-[#E2E7E4] dark:border-[#262B29]"
                                        aria-label={`Aumentar desconto do ${idx + 1}º mês`}
                                      >
                                        <Plus className="h-3.5 w-3.5" />
                                      </button>
                                    </div>

                                    <div className="pt-1 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px] text-[#4B5450] dark:text-[#BCC7C2] font-mono-num space-y-0.5">
                                      <p>Básico Standard: <strong>{formatCurrencyBRL(bDisc.finalPrice)}</strong></p>
                                      <p>Comfort Standard: <strong>{formatCurrencyBRL(cDisc.finalPrice)}</strong></p>
                                      <p>Corporativo Standard: <strong>{formatCurrencyBRL(corpDisc.finalPrice)}</strong></p>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </>
              );
            })()}

            {pricingError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300">
                {pricingError}
              </div>
            )}
            {pricingFeedback && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{pricingFeedback}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#E2E7E4] dark:border-[#262B29]">
              <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                Regra promocional ativa:{' '}
                <strong className="text-[#161918] dark:text-[#F8FAF9]">
                  {formatPromoSummaryText(pricingDraft.promoDiscount)}
                </strong>
                .
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingPricing}
                  onClick={() => void handleResetDefaultPricing()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-2.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Restaurar Padrão</span>
                </button>
                <button
                  type="submit"
                  disabled={savingPricing}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10B981] px-5 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  <Save className="h-4 w-4" />
                  <span>
                    {savingPricing ? 'Salvando...' : 'Salvar Valores de Plano'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* TELA 1: LISTA DE PLANOS POR ETAPA (AGUARDANDO / CONFIRMADO ADMIN / CONFIRMADO ADMIN + CLIENTE) */}
      {viewMode === 'clients' && !activeInspection && (
        <>
          {feedback && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {feedback}
              </span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:underline cursor-pointer"
              >
                Fechar
              </button>
            </div>
          )}

          {/* Botões de Etapa do Plano */}
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStageFilter('all')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                stageFilter === 'all'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                  : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
              }`}
            >
              <span>Todos</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-mono-num ${
                  stageFilter === 'all'
                    ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                    : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#262B29] dark:text-[#D5DDD9]'
                }`}
              >
                {allInitial.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setStageFilter('aguardando')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                stageFilter === 'aguardando'
                  ? 'bg-[#10B981] text-[#161918] border border-[#059669] shadow-sm'
                  : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
              }`}
            >
              <span>Aguardando</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-mono-num ${
                  stageFilter === 'aguardando'
                    ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                    : 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                }`}
              >
                {totalAguardandoCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setStageFilter('admin_only')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                stageFilter === 'admin_only'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                  : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
              }`}
            >
              <span>Confirmado pela administradora</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-mono-num ${
                  stageFilter === 'admin_only'
                    ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                    : 'bg-sky-100 dark:bg-sky-950/55 text-sky-900 dark:text-sky-200'
                }`}
              >
                {totalAdminOnlyCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setStageFilter('both')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                stageFilter === 'both'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                  : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
              }`}
            >
              <span>Confirmado pela administradora e o cliente</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-mono-num ${
                  stageFilter === 'both'
                    ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                    : 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                }`}
              >
                {totalBothCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setStageFilter('pending_docs')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                stageFilter === 'pending_docs'
                  ? 'bg-[#10B981] text-[#161918] border border-[#059669] shadow-sm'
                  : totalPendingDocsCount > 0
                    ? 'border-2 border-[#10B981] bg-amber-50 dark:bg-amber-950/35 text-[#161918] dark:text-[#F8FAF9] hover:bg-amber-100 dark:hover:bg-amber-950/45'
                    : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
              }`}
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              <span>Docs p/ Aprovar</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-mono-num ${
                  stageFilter === 'pending_docs'
                    ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                    : totalPendingDocsCount > 0
                      ? 'bg-[#161918] dark:bg-[#262B29] text-[#10B981]'
                      : 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#262B29] dark:text-[#D5DDD9]'
                }`}
              >
                {totalPendingDocsCount}
              </span>
            </button>
          </div>

          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#5C6561] dark:text-[#9CA6A1] mb-1">
                Filtrar por Cliente
              </label>
              <select
                value={clientFilterId}
                onChange={(e) => setClientFilterId(e.target.value)}
                className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs font-medium text-[#222725] dark:text-[#EEF2F0] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
              >
                <option value="all">
                  Todos os clientes ({allInitial.length})
                </option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#5C6561] dark:text-[#9CA6A1] mb-1">
                Buscar por nome ou protocolo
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

          {allInitial.length === 0 ? (
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-10 text-center space-y-2">
              <ClipboardCheck className="mx-auto h-10 w-10 text-[#BCC7C2] dark:text-[#5C6561]" />
              <p className="text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                Nenhuma Vistoria Inicial registrada para iniciar plano ainda.
              </p>
              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                Assim que uma Vistoria Inicial for criada e concluída na aba Vistorias, ela aparecerá aqui para você acompanhar e iniciar o plano.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* 0. FILTRO DEDICADO: DOCUMENTOS PENDENTES DE APROVAÇÃO */}
              {stageFilter === 'pending_docs' && (
                <div className="space-y-3">
                  <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Documentos Enviados Aguardando Sua Aprovação ({pendingDocsList.length})
                  </h3>
                  {pendingDocsList.length === 0 ? (
                    <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                      Nenhum cliente com documentos pendentes de aprovação no momento.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {pendingDocsList.map((insp) => {
                        const clientObj = getLinkedClient(insp.clientId);
                        return (
                          <div
                            key={insp.id}
                            className="rounded-xl border-2 border-[#10B981] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4 shadow-sm"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                              <div>
                                <p className="font-mono-num text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  {insp.protocol}
                                </p>
                                <p className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  {insp.clientName}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleStartPlan(insp)}
                                className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                              >
                                Abrir Plano
                              </button>
                            </div>
                            <ClientDocumentReviewPanel
                              client={clientObj}
                              onZoomMedia={setLightboxMedia}
                              onApprove={handleApproveClientDocs}
                              onReject={handleRejectClientDocs}
                              busyClientId={docBusyClientId}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* 1. AGUARDANDO */}
              {(stageFilter === 'all' || stageFilter === 'aguardando') && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                      Aguardando Início do Plano ({aguardandoList.length})
                    </h3>
                    {inProgressCount > 0 && (
                      <span className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                        {inProgressCount} vistoria(s) ainda aguardando assinaturas na aba Vistorias
                      </span>
                    )}
                  </div>

                  {aguardandoList.length === 0 ? (
                    <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                      Nenhum cliente aguardando início de plano no momento.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {aguardandoList.map((insp) => {
                        const ready = isInspectionConcluded(insp);
                        const clientObj = getLinkedClient(insp.clientId);
                        const docStatus = getClientDocumentStatus(clientObj);
                        const autoPreview = calculateProposalFromConfig(
                          insp.counts,
                          planPricingConfig,
                        );
                        const isCardExpanded = expandedClientCardIds.has(insp.id);
                        if (!isCardExpanded) {
                          return (
                            <button
                              key={insp.id}
                              type="button"
                              onClick={() => toggleClientStageCard(insp.id)}
                              className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                            >
                              <div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono-num text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    {insp.protocol}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    {docStatus === 'pending' && (
                                      <span className="rounded bg-[#161918] dark:bg-[#262B29] px-1.5 py-0.5 text-[10px] font-bold text-[#F8FAF9] border border-[#10B981]/60">
                                        Docs p/ Aprovar
                                      </span>
                                    )}
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                        ready
                                          ? 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                                          : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                                      }`}
                                    >
                                      {ready ? 'Pronto' : 'Assinaturas'}
                                    </span>
                                    <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A]" />
                                  </div>
                                </div>
                                <p className="mt-1.5 font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                                  {insp.clientName}
                                </p>
                              </div>
                              <p className="text-[11px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                                {insp.counts.totalRooms} cômodos · Básico {formatCurrencyBRL(autoPreview.basico.standardMonthly)}
                              </p>
                            </button>
                          );
                        }
                        return (
                          <div
                            key={insp.id}
                            className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4 flex flex-col justify-between shadow-sm"
                          >
                            <div className="space-y-2">
                              <div
                                role="button"
                                tabIndex={0}
                                onClick={() => toggleClientStageCard(insp.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    toggleClientStageCard(insp.id);
                                  }
                                }}
                                className="flex items-center justify-between gap-2 pb-2 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer hover:opacity-85 transition"
                              >
                                <span className="font-mono-num text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  {insp.protocol} · {formatDateBR(insp.date)}
                                </span>
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                                      ready
                                        ? 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                                        : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                                    }`}
                                  >
                                    {ready ? 'Aguardando Admin Iniciar' : 'Aguardando Assinaturas'}
                                  </span>
                                  <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                                    <ChevronUp className="h-3.5 w-3.5" />
                                    Recolher
                                  </span>
                                </div>
                              </div>

                              <div>
                                <p className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  {insp.clientName}
                                </p>
                                <p className="mt-0.5 flex items-start gap-1.5 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                  <span>{insp.clientAddress}</span>
                                </p>
                              </div>

                              <div className="rounded-lg border border-[#EEF2F0] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-3 py-2 text-xs text-[#262B29] dark:text-[#D5DDD9] flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono-num font-semibold text-[#161918] dark:text-[#F8FAF9]">
                                  {insp.counts.totalRooms} cômodos · {insp.counts.distanceKm} km
                                </span>
                                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  Básico auto: {formatCurrencyBRL(autoPreview.basico.standardMonthly)}
                                </span>
                              </div>
                            </div>

                            <ClientDocumentReviewPanel
                              client={clientObj}
                              onZoomMedia={setLightboxMedia}
                              onApprove={handleApproveClientDocs}
                              onReject={handleRejectClientDocs}
                              busyClientId={docBusyClientId}
                            />

                            <div className="flex flex-wrap items-center gap-2">
                              {ready ? (
                                <button
                                  type="button"
                                  onClick={() => handleStartPlan(insp)}
                                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#10B981] px-4 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] transition cursor-pointer"
                                >
                                  <BadgeDollarSign className="h-4 w-4" />
                                  <span>Iniciar Plano</span>
                                </button>
                              ) : (
                                <div className="flex-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-3 py-2 text-[11px] font-medium text-[#4B5450] dark:text-[#BCC7C2] text-center">
                                  Conclua e assine a Vistoria Inicial na aba Vistorias para liberar.
                                </div>
                              )}
                              {clientObj && (
                                <button
                                  type="button"
                                  onClick={() => setCancelDossierClient(clientObj)}
                                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2.5 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 cursor-pointer whitespace-nowrap"
                                >
                                  <UserX className="h-3.5 w-3.5" />
                                  <span>Cancelar Cliente</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* 2. CONFIRMADO PELA ADMINISTRADORA (AGUARDANDO CLIENTE) */}
              {(stageFilter === 'all' || stageFilter === 'admin_only') && (
                <div className="space-y-3">
                  <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Confirmado pela administradora ({confirmedAdminOnlyList.length})
                  </h3>
                  {confirmedAdminOnlyList.length === 0 ? (
                    <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                      Nenhum plano aguardando confirmação do cliente neste filtro.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {confirmedAdminOnlyList.map((insp) => {
                        const clientObj = getLinkedClient(insp.clientId);
                        const docStatus = getClientDocumentStatus(clientObj);
                        const isCardExpanded = expandedClientCardIds.has(insp.id);
                        if (!isCardExpanded) {
                          return (
                            <button
                              key={insp.id}
                              type="button"
                              onClick={() => toggleClientStageCard(insp.id)}
                              className={`text-left rounded-xl border p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2 ${
                                docStatus === 'pending'
                                  ? 'border-2 border-[#10B981] bg-amber-50/30 dark:bg-amber-950/40'
                                  : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220]'
                              }`}
                            >
                              <div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono-num text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    {insp.protocol}
                                  </span>
                                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                    {docStatus === 'pending' ? (
                                      <span className="rounded bg-[#161918] dark:bg-[#262B29] px-1.5 py-0.5 text-[10px] font-bold text-[#F8FAF9] border border-[#10B981]/60">
                                        Docs p/ Aprovar
                                      </span>
                                    ) : docStatus === 'approved' ? (
                                      <span className="rounded bg-emerald-100 dark:bg-emerald-950/55 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900 dark:text-emerald-200">
                                        Docs OK
                                      </span>
                                    ) : docStatus === 'rejected' ? (
                                      <span className="rounded bg-red-100 dark:bg-red-950/55 px-1.5 py-0.5 text-[10px] font-bold text-red-900 dark:text-red-200">
                                        Docs Recusados
                                      </span>
                                    ) : (
                                      <span className="rounded bg-sky-100 dark:bg-sky-950/55 px-1.5 py-0.5 text-[10px] font-bold text-sky-900 dark:text-sky-200">
                                        Aguard. Docs
                                      </span>
                                    )}
                                    <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A]" />
                                  </div>
                                </div>
                                <p className="mt-1.5 font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                                  {insp.clientName}
                                </p>
                              </div>
                              <p className="text-[11px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                                {insp.counts.totalRooms} cômodos · {insp.counts.distanceKm} km
                              </p>
                            </button>
                          );
                        }
                        return (
                        <div
                          key={insp.id}
                          className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-3 flex flex-col justify-between shadow-sm"
                        >
                          <div className="space-y-1.5">
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() => toggleClientStageCard(insp.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  toggleClientStageCard(insp.id);
                                }
                              }}
                              className="flex items-center justify-between gap-2 pb-2 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer hover:opacity-85 transition"
                            >
                              <span className="font-mono-num text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                {insp.protocol}
                              </span>
                              <div className="flex items-center gap-2">
                                <span className="rounded bg-sky-100 dark:bg-sky-950/55 px-2 py-0.5 text-[11px] font-bold text-sky-900 dark:text-sky-200">
                                  Confirmado pela administradora
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                                  <ChevronUp className="h-3.5 w-3.5" />
                                  Recolher
                                </span>
                              </div>
                            </div>
                            <p className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                              {insp.clientName}
                            </p>
                            <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                              {insp.counts.totalRooms} cômodos · {insp.counts.distanceKm} km
                              {insp.proposalSentAt
                                ? ` · Enviado em ${formatDateTimeBR(insp.proposalSentAt)}`
                                : ''}
                            </p>
                            {insp.proposalPromoDiscount &&
                              insp.proposalPromoDiscount.durationMonths > 0 && (
                                <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  Promo: {formatPromoSummaryText(insp.proposalPromoDiscount)}
                                </p>
                              )}
                          </div>

                          <ClientDocumentReviewPanel
                            client={clientObj}
                            onZoomMedia={setLightboxMedia}
                            onApprove={handleApproveClientDocs}
                            onReject={handleRejectClientDocs}
                            busyClientId={docBusyClientId}
                          />

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleStartPlan(insp)}
                              className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                            >
                              <span>Abrir / Ajustar Plano</span>
                            </button>
                            {clientObj && (
                              <button
                                type="button"
                                onClick={() => setCancelDossierClient(clientObj)}
                                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 cursor-pointer whitespace-nowrap"
                              >
                                <UserX className="h-3.5 w-3.5" />
                                <span>Cancelar Cliente</span>
                              </button>
                            )}
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* 3. CONFIRMADO PELA ADMINISTRADORA E O CLIENTE */}
              {(stageFilter === 'all' || stageFilter === 'both') && (
                <div className="space-y-3">
                  <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Confirmado pela administradora e o cliente ({confirmedBothList.length})
                  </h3>
                  {confirmedBothList.length === 0 ? (
                    <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                      Nenhum plano confirmado por ambas as partes neste filtro.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {confirmedBothList.map((insp) => {
                        const clientObj = getLinkedClient(insp.clientId);
                        const isCardExpanded = expandedClientCardIds.has(insp.id);
                        if (!isCardExpanded) {
                          return (
                            <button
                              key={insp.id}
                              type="button"
                              onClick={() => toggleClientStageCard(insp.id)}
                              className="text-left rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918] dark:hover:border-[#10B981] hover:bg-emerald-50/30 dark:hover:bg-emerald-950/45 transition cursor-pointer flex flex-col justify-between gap-2"
                            >
                              <div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono-num text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    {insp.protocol}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <span className="rounded bg-[#161918] dark:bg-[#262B29] px-1.5 py-0.5 text-[10px] font-bold text-[#10B981]">
                                      Ativo
                                    </span>
                                    <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A]" />
                                  </div>
                                </div>
                                <p className="mt-1.5 font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                                  {insp.clientName}
                                </p>
                              </div>
                              <p className="text-[11px] font-mono-num text-emerald-800 dark:text-emerald-300 font-semibold truncate">
                                {clientObj?.planTier
                                  ? `${PLAN_META[clientObj.planTier].label.replace('Plano ', '')} · ${formatCurrencyBRL(clientObj.monthlyPrice)}`
                                  : 'Assinante Ativo'}
                              </p>
                            </button>
                          );
                        }
                        return (
                          <div
                            key={insp.id}
                            className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-3 flex flex-col justify-between shadow-sm"
                          >
                            <div className="space-y-1.5">
                              <div
                                role="button"
                                tabIndex={0}
                                onClick={() => toggleClientStageCard(insp.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    toggleClientStageCard(insp.id);
                                  }
                                }}
                                className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer hover:opacity-85 transition"
                              >
                                <span className="font-mono-num text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  {insp.protocol}
                                </span>
                                <div className="flex items-center gap-2">
                                  <span className="rounded bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-bold text-[#10B981]">
                                    Confirmado pela administradora e o cliente
                                  </span>
                                  <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                                    <ChevronUp className="h-3.5 w-3.5" />
                                    Recolher
                                  </span>
                                </div>
                              </div>
                              <p className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                                {insp.clientName}
                              </p>
                              <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                                {clientObj?.planTier
                                  ? `${PLAN_META[clientObj.planTier].label} · ${clientObj.planModality ?? 'Standard'} · ${clientObj.fidelityMonths ?? 12} meses`
                                  : 'Assinante Ativo'}
                                {clientObj
                                  ? ` · Mensalidade ${formatCurrencyBRL(clientObj.monthlyPrice)}`
                                  : ''}
                              </p>
                              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                                {insp.counts.totalRooms} cômodos · {insp.counts.distanceKm} km
                                {insp.proposalSentAt
                                  ? ` · Enviado em ${formatDateTimeBR(insp.proposalSentAt)}`
                                  : ''}
                              </p>
                            </div>

                            <ClientDocumentReviewPanel
                              client={clientObj}
                              onZoomMedia={setLightboxMedia}
                              onApprove={handleApproveClientDocs}
                              onReject={handleRejectClientDocs}
                              busyClientId={docBusyClientId}
                            />

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleStartPlan(insp)}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                              >
                                <span>Abrir / Ajustar Plano</span>
                              </button>
                              {clientObj && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setDiscountClient(clientObj)}
                                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#10B981] px-3 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer whitespace-nowrap"
                                  >
                                    <Tag className="h-3.5 w-3.5" />
                                    <span>Alterar / Dar Desconto</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setCancelDossierClient(clientObj)}
                                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 cursor-pointer whitespace-nowrap"
                                  >
                                    <UserX className="h-3.5 w-3.5" />
                                    <span>Cancelar Cliente</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* TELA 2: MONTAGEM AUTOMÁTICA POR CÔMODO + ENVIO DOS 3 PLANOS */}
      {viewMode === 'clients' && activeInspection && (
        <form
          onSubmit={(e) => void handleSendProposal(e)}
          noValidate
          className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 sm:p-6 space-y-6"
        >
          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300">
              {error}
            </div>
          )}
          {feedback && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#E2E7E4] dark:border-[#262B29] pb-4">
            <div>
              <p className="font-mono-num text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                {activeInspection.protocol} · Concluída em{' '}
                {formatDateBR(activeInspection.date)}
              </p>
              <h3 className="font-display text-xl font-bold text-[#161918] dark:text-[#F8FAF9]">
                Montar Plano — {activeInspection.clientName}
              </h3>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span>{activeInspection.clientAddress}</span>
              </p>
            </div>

            <div className="text-left sm:text-right text-xs text-[#4B5450] dark:text-[#BCC7C2] space-y-1">
              <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                Vistoria Concluída e Assinada
              </p>
              {linkedClient && <p>Status do cliente: {linkedClient.status}</p>}
              {activeInspection.proposalSentAt && (
                <p className="font-mono-num text-[#161918] dark:text-[#F8FAF9] font-semibold">
                  Enviado em {formatDateTimeBR(activeInspection.proposalSentAt)}
                </p>
              )}
              {linkedClient && (
                <div className="mt-1 flex flex-wrap sm:justify-end gap-2">
                  {isClientActiveOnPlan(activeInspection) && (
                    <button
                      type="button"
                      onClick={() => setDiscountClient(linkedClient)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer"
                    >
                      <Tag className="h-3.5 w-3.5" />
                      <span>Alterar / Dar Desconto nas Parcelas</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCancelDossierClient(linkedClient)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 cursor-pointer"
                  >
                    <UserX className="h-3.5 w-3.5" />
                    <span>Cancelar Cadastro do Cliente</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <ClientDocumentReviewPanel
            client={linkedClient}
            onZoomMedia={setLightboxMedia}
            onApprove={handleApproveClientDocs}
            onReject={handleRejectClientDocs}
            busyClientId={docBusyClientId}
          />

          {/* Detalhamento automático por cômodo */}
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                  <Calculator className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                  <span>
                    Cômodos da Vistoria e Cálculo Automático (Total dos Cômodos:{' '}
                    {formatCurrencyBRL(activeRoomSubtotal)})
                  </span>
                </h4>
                <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  Os valores unitários vêm da aba &quot;Alterar Valores de Plano&quot;. Você também pode ajustar qualquer cômodo abaixo para este cliente.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRecalculateFromGlobal}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                  Aplicar Tabela Global Atual
                </button>
              </div>
            </div>

            {activeInspection.proposal &&
              planPricingConfig.updatedAt &&
              activeInspection.proposalSentAt &&
              planPricingConfig.updatedAt > activeInspection.proposalSentAt && (
                <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 px-3.5 py-2.5 text-xs text-amber-950 dark:text-amber-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>
                    <strong>Tabela global atualizada:</strong> os ajustes globais foram alterados após o envio deste plano. Clique em <strong>Aplicar Tabela Global Atual</strong> se desejar recalcular os valores deste cliente com as novas regras.
                  </span>
                </div>
              )}

            <div className="overflow-x-auto rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220]">
              <table className="min-w-full text-xs">
                <thead className="bg-[#EEF2F0] dark:bg-[#262B29] text-[#4B5450] dark:text-[#BCC7C2]">
                  <tr>
                    <th className="px-3 py-2 text-left font-bold">Cômodo / Item</th>
                    <th className="px-3 py-2 text-center font-bold">Qtd. Vistoria</th>
                    <th className="px-3 py-2 text-left font-bold">Valor Unitário (R$)</th>
                    <th className="px-3 py-2 text-right font-bold">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F0] dark:divide-[#262B29]">
                  {configuredRoomItems.map((item) => {
                    const qty = getInspectionCountValue(activeInspection.counts, item.key);
                    const unit = Number(unitPricesDraft[item.key] ?? item.price ?? 0);
                    const subtotal = Number((qty * unit).toFixed(2));
                    return (
                      <tr
                        key={item.key}
                        className={qty > 0 ? 'bg-[#FFFFFF] dark:bg-[#1D2220]' : 'bg-[#F8FAF9]/60 dark:bg-[#262B29]/60 text-[#747E7A] dark:text-[#747E7A]'}
                      >
                        <td className="px-3 py-2 font-semibold text-[#222725] dark:text-[#EEF2F0]">
                          {item.label}
                        </td>
                        <td className="px-3 py-2 text-center font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {qty}
                        </td>
                        <td className="px-3 py-2">
                          <div className="inline-flex items-center rounded border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateInspectionUnitPrice(
                                  item.key,
                                  Math.max(0, unit - (item.key === 'distanceKm' ? 0.5 : 1)),
                                )
                              }
                              className="px-2 py-1 text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer border-r border-[#E2E7E4] dark:border-[#262B29]"
                              aria-label={`Diminuir ${item.label}`}
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <input
                              type="number"
                              step="any"
                              min={0}
                              value={unit}
                              onChange={(e) =>
                                handleUpdateInspectionUnitPrice(
                                  item.key,
                                  Number(e.target.value),
                                )
                              }
                              className="w-20 px-2 py-1 text-center font-mono-num font-semibold text-[#161918] dark:text-[#F8FAF9] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateInspectionUnitPrice(
                                  item.key,
                                  unit + (item.key === 'distanceKm' ? 0.5 : 1),
                                )
                              }
                              className="px-2 py-1 text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer border-l border-[#E2E7E4] dark:border-[#262B29]"
                              aria-label={`Aumentar ${item.label}`}
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {formatCurrencyBRL(subtotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {activeInspection.rooms.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Ambientes Mapeados em Campo ({activeInspection.rooms.length}):
                </p>
                <div className="flex flex-wrap gap-2">
                  {activeInspection.rooms.map((rm) => (
                    <span
                      key={rm.id}
                      className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-xs text-[#262B29] dark:text-[#D5DDD9]"
                    >
                      <strong className="text-[#161918] dark:text-[#F8FAF9]">{rm.name}</strong>
                      {rm.notes ? ` — ${rm.notes}` : ''}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {activeInspection.technicalSummary && (
              <p className="text-xs text-[#262B29] dark:text-[#D5DDD9] leading-relaxed">
                <strong>Parecer da Vistoria:</strong>{' '}
                {activeInspection.technicalSummary}
              </p>
            )}
            {activeInspection.counts.othersNote && (
              <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                <strong>Detalhes adicionais:</strong>{' '}
                {activeInspection.counts.othersNote}
              </p>
            )}
          </div>

          {/* 3 Planos Calculados / Editáveis + Promoção do Cliente */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Valores dos 3 Planos (Fidelidade 6, 12 ou 24 meses)
                </h4>
                <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  Montados automaticamente pelos cômodos e regras globais. Regra promocional atual:{' '}
                  <strong className="text-[#161918] dark:text-[#F8FAF9]">
                    {formatPromoSummaryText(proposalPromoDiscount)}
                  </strong>
                  .
                </p>
              </div>
            </div>

            {/* Configuração de Desconto Promocional para este Cliente (0 a 24 meses) */}
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Desconto Promocional para este Cliente (0 a 24 meses)
                  </p>
                  <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                    Escolha a duração em meses e o valor em % ou R$ por mês.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex flex-wrap items-center rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] p-0.5 text-[11px] font-bold">
                    {([0, 1, 2, 3, 6, 12] as const).map((dur) => (
                      <button
                        key={dur}
                        type="button"
                        onClick={() => {
                          isProposalDirtyRef.current = true;
                          setFeedback(null);
                          setProposalPromoDiscount((prev) => ({
                            ...clonePromoDiscount(prev),
                            durationMonths: dur,
                          }));
                        }}
                        className={`px-2 py-1 rounded cursor-pointer ${
                          proposalPromoDiscount.durationMonths === dur
                            ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                            : 'text-[#4B5450] dark:text-[#BCC7C2]'
                        }`}
                      >
                        {dur === 0 ? 'Sem desc.' : `${dur}m`}
                      </button>
                    ))}
                    <div className="inline-flex items-center border-l border-[#E2E7E4] dark:border-[#262B29] pl-1.5 ml-1 gap-1">
                      <span className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">Meses:</span>
                      <input
                        type="number"
                        min={0}
                        max={24}
                        value={proposalPromoDiscount.durationMonths}
                        onChange={(e) => {
                          isProposalDirtyRef.current = true;
                          setFeedback(null);
                          const nextDur = Math.min(
                            24,
                            Math.max(0, Math.round(Number(e.target.value) || 0)),
                          );
                          setProposalPromoDiscount((prev) => ({
                            ...clonePromoDiscount(prev),
                            durationMonths: nextDur,
                          }));
                        }}
                        className="w-11 rounded border border-[#E2E7E4] dark:border-[#262B29] py-0.5 text-center font-mono-num text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] focus:outline-none"
                        aria-label="Meses de desconto para o cliente"
                      />
                    </div>
                  </div>
                  <div className="inline-flex rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] p-0.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        isProposalDirtyRef.current = true;
                        setFeedback(null);
                        setProposalPromoDiscount((prev) => ({
                          ...clonePromoDiscount(prev),
                          mode: 'percent',
                        }));
                      }}
                      className={`px-2 py-1 rounded cursor-pointer ${
                        proposalPromoDiscount.mode === 'percent'
                          ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                          : 'text-[#4B5450] dark:text-[#BCC7C2]'
                      }`}
                    >
                      %
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        isProposalDirtyRef.current = true;
                        setFeedback(null);
                        setProposalPromoDiscount((prev) => ({
                          ...clonePromoDiscount(prev),
                          mode: 'fixed',
                        }));
                      }}
                      className={`px-2 py-1 rounded cursor-pointer ${
                        proposalPromoDiscount.mode === 'fixed'
                          ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                          : 'text-[#4B5450] dark:text-[#BCC7C2]'
                      }`}
                    >
                      R$
                    </button>
                  </div>
                </div>
              </div>

              {proposalPromoDiscount.durationMonths > 1 && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs">
                  <span className="font-semibold text-[#161918] dark:text-[#F8FAF9]">
                    Aplicar nos {proposalPromoDiscount.durationMonths} meses:
                  </span>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    max={proposalPromoDiscount.mode === 'percent' ? 100 : undefined}
                    value={clientApplyAllVal}
                    onChange={(e) => setClientApplyAllVal(e.target.value)}
                    className="w-16 rounded border border-[#D4DDD8] dark:border-[#353D3A] px-2 py-0.5 text-center font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]"
                  />
                  <span className="font-bold text-[#5C6561] dark:text-[#9CA6A1]">
                    {proposalPromoDiscount.mode === 'percent' ? '%' : 'R$'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const v = Math.max(0, Number(clientApplyAllVal) || 0);
                      const isPct = proposalPromoDiscount.mode === 'percent';
                      const clamped = isPct ? Math.min(100, Number(v.toFixed(2))) : Number(v.toFixed(2));
                      isProposalDirtyRef.current = true;
                      setFeedback(null);
                      setProposalPromoDiscount((prev) => {
                        const cloned = clonePromoDiscount(prev);
                        cloned.months = cloned.months.map((m) =>
                          isPct ? { ...m, percent: clamped } : { ...m, fixedAmount: clamped },
                        );
                        return cloned;
                      });
                    }}
                    className="rounded bg-[#161918] dark:bg-[#262B29] px-2.5 py-0.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                  >
                    Aplicar a todos
                  </button>
                </div>
              )}

              {proposalPromoDiscount.durationMonths > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {Array.from(
                    { length: proposalPromoDiscount.durationMonths },
                    (_, idx) => idx,
                  ).map((idx) => {
                    const isPct = proposalPromoDiscount.mode === 'percent';
                    const mObj = proposalPromoDiscount.months[idx] ?? {
                      percent: 0,
                      fixedAmount: 0,
                    };
                    const val = isPct ? mObj.percent : mObj.fixedAmount;
                    const updateClientMonth = (nextVal: number) => {
                      isProposalDirtyRef.current = true;
                      setFeedback(null);
                      setProposalPromoDiscount((prev) => {
                        const cloned = clonePromoDiscount(prev);
                        while (cloned.months.length <= idx) {
                          cloned.months.push({ percent: 0, fixedAmount: 0 });
                        }
                        if (isPct) {
                          cloned.months[idx].percent = Math.min(
                            100,
                            Math.max(0, Number(nextVal.toFixed(2))),
                          );
                        } else {
                          cloned.months[idx].fixedAmount = Math.max(
                            0,
                            Number(nextVal.toFixed(2)),
                          );
                        }
                        return cloned;
                      });
                    };
                    return (
                      <div
                        key={idx}
                        className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5 flex items-center justify-between gap-2"
                      >
                        <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] whitespace-nowrap">
                          {idx + 1}º Mês
                        </span>
                        <div className="flex items-center rounded border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                          <button
                            type="button"
                            onClick={() => updateClientMonth(val - 5)}
                            className="px-2 py-1 text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer border-r border-[#E2E7E4] dark:border-[#262B29]"
                            aria-label={`Diminuir desconto do ${idx + 1}º mês`}
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="pl-1.5 text-[11px] font-bold text-[#747E7A] dark:text-[#747E7A]">
                            {isPct ? '%' : 'R$'}
                          </span>
                          <input
                            type="number"
                            step="any"
                            min={0}
                            max={isPct ? 100 : undefined}
                            value={val}
                            onChange={(e) => updateClientMonth(Number(e.target.value) || 0)}
                            className="w-16 px-1 py-1 text-center font-mono-num text-xs font-bold text-[#161918] dark:text-[#F8FAF9] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => updateClientMonth(val + 5)}
                            className="px-2 py-1 text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer border-l border-[#E2E7E4] dark:border-[#262B29]"
                            aria-label={`Aumentar desconto do ${idx + 1}º mês`}
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(['basico', 'comfort', 'corporativo'] as PlanTier[]).map((tier) => {
                const meta = PLAN_META[tier];
                const opt = proposal[tier];
                const plusDiff = Math.max(0, Number((opt.plusMonthly - opt.standardMonthly).toFixed(2)));
                return (
                  <div
                    key={tier}
                    className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-3"
                  >
                    <div>
                      <p className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {meta.label}
                      </p>
                      <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                        {meta.docRequired} · {meta.servicesLimit} serv. +{' '}
                        {meta.emergenciesLimit} emerg./mês (não acumulativos)
                      </p>
                    </div>

                    <div className="space-y-2.5 text-xs">
                      <div>
                        <label className="block font-medium text-[#4B5450] dark:text-[#BCC7C2]">
                          Mensalidade Standard (R$)
                        </label>
                        <input
                          type="number"
                          step="any"
                          min={1}
                          required
                          value={opt.standardMonthly}
                          onChange={(e) =>
                            updateField(
                              tier,
                              'standardMonthly',
                              Number(e.target.value),
                            )
                          }
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-1.5 font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between">
                          <label className="block font-medium text-[#4B5450] dark:text-[#BCC7C2]">
                            Mensalidade Plus Cashback (R$)
                          </label>
                          <span className="text-[10px] font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                            +{formatCurrencyBRL(plusDiff)}
                          </span>
                        </div>
                        <input
                          type="number"
                          step="any"
                          min={1}
                          required
                          value={opt.plusMonthly}
                          onChange={(e) =>
                            updateField(
                              tier,
                              'plusMonthly',
                              Number(e.target.value),
                            )
                          }
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-1.5 font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block font-medium text-[#4B5450] dark:text-[#BCC7C2]">
                          Cashback p/ Material/mês (R$)
                        </label>
                        <input
                          type="number"
                          step="any"
                          min={0}
                          required
                          value={opt.monthlyCashback}
                          onChange={(e) =>
                            updateField(
                              tier,
                              'monthlyCashback',
                              Number(e.target.value),
                            )
                          }
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-1.5 font-mono-num font-semibold text-amber-800 dark:text-amber-300 focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#EEF2F0] dark:border-[#262B29] space-y-1 text-[11px] font-mono-num">
                      <p className="text-[#5C6561] dark:text-[#9CA6A1]">
                        Regular ({proposalPromoDiscount.durationMonths > 0 ? `${proposalPromoDiscount.durationMonths + 1}º mês+` : 'Mensal'}):{' '}
                        {formatCurrencyBRL(opt.standardMonthly)} /{' '}
                        {formatCurrencyBRL(opt.plusMonthly)}
                      </p>
                      {Array.from(
                        { length: proposalPromoDiscount.durationMonths },
                        (_, idx) => idx + 1,
                      ).map((mIdx) => {
                        const s = calculateMonthDiscountedPrice(
                          opt.standardMonthly,
                          mIdx,
                          proposalPromoDiscount,
                        );
                        const p = calculateMonthDiscountedPrice(
                          opt.plusMonthly,
                          mIdx,
                          proposalPromoDiscount,
                        );
                        return (
                          <p key={mIdx} className="font-bold text-emerald-700 dark:text-emerald-400">
                            {mIdx}º mês ({s.badgeText}): {formatCurrencyBRL(s.finalPrice)} /{' '}
                            {formatCurrencyBRL(p.finalPrice)}
                          </p>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
              Observação Comercial para o Cliente (opcional)
            </label>
            <textarea
              rows={2}
              value={proposalNotes}
              onChange={(e) => {
                isProposalDirtyRef.current = true;
                setProposalNotes(e.target.value);
              }}
              placeholder="Ex.: Condição especial personalizada conforme vistoria e desconto promocional..."
              className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300">
              {error}
            </div>
          )}
          {feedback && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#E2E7E4] dark:border-[#262B29]">
            <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
              {linkedClient?.status === 'Assinante Ativo' ||
              linkedClient?.status === 'Cancelamento Solicitado'
                ? 'Este cliente já possui assinatura ativa — ao atualizar e reenviar, o plano atual será zerado para ele escolher novamente entre os 3 planos, mantendo integralmente o cashback acumulado, os valores extras de material nos boletos e a trava de fidelidade.'
                : 'Ao enviar, o cliente verá os 3 planos personalizados na aba "Meu Plano".'}
            </p>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10B981] px-5 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <Send className="h-4 w-4" />
              <span>
                {saving
                  ? 'Enviando...'
                  : activeInspection.proposal
                    ? 'Atualizar e Reenviar Plano'
                    : 'Criar e Enviar Plano para o Cliente'}
              </span>
            </button>
          </div>
        </form>
      )}

      {discountClient && (
        <DiscountModal
          client={discountClient}
          invoices={invoices}
          onClose={() => setDiscountClient(null)}
          onApplied={async (msg) => {
            await onRefresh();
            setFeedback(msg);
          }}
        />
      )}

      <RequestMediaLightbox
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
      />

      <CancellationDossierModal
        targetUser={cancelDossierClient}
        adminName={adminName}
        onClose={() => setCancelDossierClient(null)}
        onRefresh={onRefresh}
        onDeleted={async (deletedUser) => {
          setSelectedId(null);
          await onRefresh();
          setFeedback(
            `O cancelamento de ${deletedUser.name} foi concluído e arquivado na aba Cancelados.`,
          );
          setCancelDossierClient(null);
        }}
      />
    </div>
  );
};
