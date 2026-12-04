import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileSignature,
  FileText,
  Headphones,
  ImageOff,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  Phone,
  PiggyBank,
  Receipt,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  DEFAULT_PLAN_PRICING_CONFIG,
  DEFAULT_PROMO_DISCOUNT,
  FIDELITY_OPTIONS,
  PLAN_META,
  SUPPORT_WHATSAPP_NUMBER,
  calculateMonthDiscountedPrice,
  clonePromoDiscount,
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  formatPromoSummaryText,
  isUserCreditsActive,
  toWhatsappBusinessHref,
} from '../constants';
import { getMediaUploadTimestamp, saveMediaBlob } from '../mediaStore';
import {
  type ContractDataInput,
  buildFabikContractHtml,
  downloadContractPdf,
} from '../utils/contractGenerator';
import { compressImage } from '../utils/imageCompressor';
import {
  type CnpjDetails,
  fetchCnpjDetails,
  formatCnpj,
  formatCpf,
  isValidCnpj,
  isValidCpf,
  onlyDigits,
  sanitizeAddressDisplay,
} from '../utils/documentValidator';
import { LiveCameraModal } from './LiveCameraModal';
import { useResolvedMediaState } from './MediaViewer';
import type {
  ClientContract,
  ContractStatus,
  DashboardBootstrap,
  FidelityMonths,
  GlobalPlanPricingConfig,
  Inspection,
  Invoice,
  PlanChangeRequest,
  PlanModality,
  PlanTier,
  UserPublic,
} from '../types';

interface PlanViewProps {
  user: UserPublic;
  inspections: Inspection[];
  planPricingConfig?: GlobalPlanPricingConfig;
  onRefresh: () => Promise<void>;
  onGoToInspections: () => void;
  onGoToInvoices?: () => void;
}

function normalizePersonName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesQsaPartner(
  clientName: string,
  qsa: Array<{ nome_socio: string }>,
): boolean {
  const normalizedClient = normalizePersonName(clientName);
  if (!normalizedClient || qsa.length === 0) return false;
  const clientTokens = normalizedClient.split(' ').filter((t) => t.length >= 2);
  return qsa.some((partner) => {
    const normalizedPartner = normalizePersonName(partner.nome_socio);
    if (!normalizedPartner) return false;
    if (normalizedPartner === normalizedClient) return true;
    if (
      normalizedClient.length >= 5 &&
      (normalizedPartner.includes(normalizedClient) ||
        normalizedClient.includes(normalizedPartner))
    ) {
      return true;
    }
    const partnerTokens = normalizedPartner
      .split(' ')
      .filter((t) => t.length >= 2);
    if (clientTokens.length >= 2 && partnerTokens.length >= 2) {
      return (
        clientTokens.every((t) => partnerTokens.includes(t)) ||
        partnerTokens.every((t) => clientTokens.includes(t))
      );
    }
    return false;
  });
}

const IdPhotoPreview: React.FC<{
  src: string;
  alt: string;
  uploading?: boolean;
}> = ({ src, alt, uploading = false }) => {
  const { url: resolvedUrl, loading, error } = useResolvedMediaState(src);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedUrl, src]);

  if (uploading || loading) {
    return (
      <div className="flex h-20 w-28 items-center justify-center rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29]">
        <Loader2 className="h-4 w-4 animate-spin text-[#161918] dark:text-[#F8FAF9]" />
      </div>
    );
  }
  if (error || imgFailed || !resolvedUrl) {
    return (
      <div className="flex h-20 w-28 flex-col items-center justify-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 px-2 text-center text-[10px] font-medium text-amber-800 dark:text-amber-300">
        <ImageOff className="h-4 w-4 text-amber-600" />
        <span>Reenviar foto</span>
      </div>
    );
  }
  return (
    <img
      src={resolvedUrl}
      alt={alt}
      decoding="async"
      onError={() => setImgFailed(true)}
      className="h-20 w-28 rounded-lg border border-emerald-300 object-cover"
    />
  );
};

export const PlanView: React.FC<PlanViewProps> = ({
  user,
  inspections,
  planPricingConfig,
  onRefresh,
  onGoToInspections,
  onGoToInvoices,
}) => {
  const signedInitial = inspections.find(
    (i) =>
      i.category === 'Vistoria Inicial' &&
      i.status === 'Assinada' &&
      i.proposal !== null,
  );
  const pendingInitial = inspections.find(
    (i) => i.category === 'Vistoria Inicial' && i.status !== 'Assinada',
  );

  const [selectedTier, setSelectedTier] = useState<PlanTier>('comfort');
  const [selectedModality, setSelectedModality] = useState<PlanModality>('Plus Cashback');
  const [selectedFidelity, setSelectedFidelity] = useState<FidelityMonths>(12);
  const lockedPersonType: 'PF' | 'PJ' | null =
    user.personType ??
    (user.documentType === 'CNPJ'
      ? 'PJ'
      : user.documentType === 'CPF'
        ? 'PF'
        : null);
  const [personType, setPersonType] = useState<'PF' | 'PJ'>(
    lockedPersonType ?? 'PF',
  );
  const [cpf, setCpf] = useState(
    user.cpf || (user.documentType === 'CPF' ? user.documentNumber || '' : ''),
  );
  const [cnpj, setCnpj] = useState(
    user.cnpj || (user.documentType === 'CNPJ' ? user.documentNumber || '' : ''),
  );
  const [cnpjDetails, setCnpjDetails] = useState<CnpjDetails | null>(null);
  const [cnpjLoading, setCnpjLoading] = useState(false);
  const [cnpjLookupFailed, setCnpjLookupFailed] = useState(false);
  const [confirmAuthorization, setConfirmAuthorization] = useState(false);
  const [idDocumentFront, setIdDocumentFront] = useState(user.idDocumentFront || '');
  const [idDocumentBack, setIdDocumentBack] = useState(user.idDocumentBack || '');
  const [uploadingSide, setUploadingSide] = useState<'front' | 'back' | null>(null);
  const [cameraSide, setCameraSide] = useState<'front' | 'back' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittingDocs, setSubmittingDocs] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'plan' | 'contracts'>('plan');
  const [contractModalData, setContractModalData] = useState<ContractDataInput | null>(null);
  const [expandedPlanTiers, setExpandedPlanTiers] = useState<Set<PlanTier>>(() => new Set());
  const [expandedContractIds, setExpandedContractIds] = useState<Set<string>>(() => new Set());
  const [expandedSupportReqIds, setExpandedSupportReqIds] = useState<Set<string>>(() => new Set());
  const [vaultExpanded, setVaultExpanded] = useState(false);
  const [creditRuleExpanded, setCreditRuleExpanded] = useState(false);

  const togglePlanTier = (tier: PlanTier) => {
    setExpandedPlanTiers((prev) => {
      const next = new Set(prev);
      if (next.has(tier)) next.delete(tier);
      else next.add(tier);
      return next;
    });
  };

  const toggleSetKey = (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    key: string,
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Dados complementares do carnê (para trava/liberação de resgate)
  const [clientInvoices, setClientInvoices] = useState<Invoice[]>([]);

  // Modal Suporte / Alterar ou Renovar Plano
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [reqType, setReqType] = useState<PlanChangeRequest['requestType']>('Renovação');
  const [reqTargetTier, setReqTargetTier] = useState<PlanTier>(user.planTier || 'comfort');
  const [reqTargetModality, setReqTargetModality] = useState<PlanModality>(
    user.planModality || 'Plus Cashback',
  );
  const [reqTargetFidelity, setReqTargetFidelity] = useState<FidelityMonths>(
    user.fidelityMonths || 12,
  );
  const [reqMessage, setReqMessage] = useState('');
  const [redeemConfirmOpen, setRedeemConfirmOpen] = useState(false);

  const syncedDocRefs = useRef({
    userId: user.id,
    front: user.idDocumentFront || '',
    back: user.idDocumentBack || '',
  });

  useEffect(() => {
    const userChanged = syncedDocRefs.current.userId !== user.id;
    if (user.personType) {
      setPersonType(user.personType);
    } else if (user.documentType === 'CNPJ') {
      setPersonType('PJ');
    }
    if (user.cpf) {
      setCpf(user.cpf);
    } else if (user.documentType === 'CPF' && user.documentNumber) {
      setCpf(user.documentNumber);
    }
    if (user.cnpj) {
      setCnpj(user.cnpj);
    } else if (user.documentType === 'CNPJ' && user.documentNumber) {
      setCnpj(user.documentNumber);
    }

    const nextFront = user.idDocumentFront || '';
    const nextBack = user.idDocumentBack || '';
    if (userChanged || nextFront !== syncedDocRefs.current.front) {
      setIdDocumentFront(nextFront);
      syncedDocRefs.current.front = nextFront;
    }
    if (userChanged || nextBack !== syncedDocRefs.current.back) {
      setIdDocumentBack(nextBack);
      syncedDocRefs.current.back = nextBack;
    }
    syncedDocRefs.current.userId = user.id;
  }, [
    user.id,
    user.personType,
    user.documentType,
    user.documentNumber,
    user.cpf,
    user.cnpj,
    user.idDocumentFront,
    user.idDocumentBack,
  ]);

  useEffect(() => {
    if (personType !== 'PJ' || !isValidCnpj(cnpj)) {
      setCnpjDetails(null);
      setCnpjLoading(false);
      setCnpjLookupFailed(false);
      return;
    }

    let active = true;
    setCnpjLoading(true);
    setCnpjLookupFailed(false);

    void fetchCnpjDetails(cnpj).then((details) => {
      if (!active) return;
      setCnpjDetails(details);
      setCnpjLookupFailed(!details);
      setCnpjLoading(false);
    });

    return () => {
      active = false;
    };
  }, [personType, cnpj]);

  useEffect(() => {
    let active = true;
    apiFetch<DashboardBootstrap>('/api/bootstrap')
      .then((res) => {
        if (!active) return;
        setClientInvoices(res.invoices || []);
      })
      .catch(() => {
        // Silencioso
      });
    return () => {
      active = false;
    };
  }, [
    user.id,
    user.cashbackBalance,
    user.status,
    user.creditsActive,
    user.planTier,
    user.lockedFidelityMonths,
    user.remainingFidelityInstallments,
  ]);

  const getTierLabel = (tier: PlanTier) =>
    planPricingConfig?.tiers?.[tier]?.name?.trim() || PLAN_META[tier].label;

  const getTierCredits = (tier: PlanTier) => {
    const cfg = planPricingConfig?.tiers?.[tier];
    return {
      services: cfg?.servicesLimitMonth ?? PLAN_META[tier].servicesLimit,
      emergencies: cfg?.emergenciesLimitMonth ?? PLAN_META[tier].emergenciesLimit,
    };
  };

  const carneInvoicesAll = clientInvoices
    .filter((i) => !i.isAvulsoMaterial)
    .sort(
      (a, b) =>
        (a.installmentNumber ?? 0) - (b.installmentNumber ?? 0) ||
        a.dueDate.localeCompare(b.dueDate),
    );
  const carneOnlyAll = carneInvoicesAll.filter((i) => i.isCarneInstallment);
  const relevantCarneAll = carneOnlyAll.length > 0 ? carneOnlyAll : carneInvoicesAll;
  const openCarneInvoices = relevantCarneAll.filter((i) => i.status !== 'Pago');
  const openCarneCount = Math.max(
    openCarneInvoices.length,
    user.remainingFidelityInstallments ?? 0,
  );
  let computedMaxMatPos = 0;
  for (let idx = 0; idx < openCarneInvoices.length; idx += 1) {
    const inv = openCarneInvoices[idx];
    const hasMat =
      (inv.extraMaterialAmount ?? 0) > 0 ||
      (inv.materialBreakdown?.length ?? 0) > 0 ||
      (inv.scheduledCashbackBreakdown?.length ?? 0) > 0;
    if (hasMat) {
      computedMaxMatPos = idx + 1;
    }
  }
  const remainingMaterialCount = Math.max(
    computedMaxMatPos,
    user.remainingMaterialInstallments ?? 0,
  );
  const openMaterialExtraTotal = Number(
    clientInvoices
      .filter((i) => i.status !== 'Pago')
      .reduce((acc, i) => acc + (i.extraMaterialAmount ?? 0), 0)
      .toFixed(2),
  );
  const preservedClientVault = Number((user.clientVaultBalance ?? 0).toFixed(2));
  const preservedBonusVault = Number((user.bonusVaultBalance ?? 0).toFixed(2));
  const preservedVaultTotal = Number(
    (preservedClientVault + preservedBonusVault).toFixed(2),
  );

  const lockedFidelity: FidelityMonths | null =
    openCarneCount > 0 || Boolean(user.lockedFidelityMonths)
      ? (() => {
          const minNeeded = Math.max(
            user.lockedFidelityMonths ?? 0,
            openCarneInvoices[0]?.totalInstallments ?? 0,
            openCarneCount,
            remainingMaterialCount,
          );
          return minNeeded <= 6 ? 6 : minNeeded <= 12 ? 12 : 24;
        })()
      : null;

  useEffect(() => {
    if (lockedFidelity !== null && selectedFidelity !== lockedFidelity) {
      setSelectedFidelity(lockedFidelity);
    }
  }, [lockedFidelity, selectedFidelity]);

  const serviceAddress = sanitizeAddressDisplay(signedInitial?.clientAddress || user.address);
  const registeredCpf = (
    user.cpf ||
    (user.documentType === 'CPF' ? user.documentNumber || '' : '')
  ).trim();
  const hasLockedCpf = Boolean(registeredCpf);
  const isCpfValid = isValidCpf(cpf);
  const isCnpjValid = isValidCnpj(cnpj);
  const areDocsValid = personType === 'PF' ? isCpfValid : isCnpjValid && isCpfValid;
  const hasBothIdPhotos = Boolean(idDocumentFront && idDocumentBack);
  const hasSubmittedDocsOnServer = Boolean(
    user.idDocumentFront &&
      user.idDocumentBack &&
      (user.cpf || user.documentNumber),
  );
  const docApprovalStatus =
    user.documentsApprovalStatus ??
    (hasSubmittedDocsOnServer && (user.contracts?.length ?? 0) > 0
      ? 'approved'
      : hasSubmittedDocsOnServer
        ? 'pending'
        : 'not_submitted');
  const photosMatchServer =
    idDocumentFront === (user.idDocumentFront || '') &&
    idDocumentBack === (user.idDocumentBack || '');
  const isDocsApprovedForAcceptance =
    docApprovalStatus === 'approved' && photosMatchServer;
  const canSubmitDocuments =
    areDocsValid &&
    confirmAuthorization &&
    hasBothIdPhotos &&
    !submitting &&
    !submittingDocs &&
    uploadingSide === null;
  const isFidelitySelectionValid =
    lockedFidelity === null || selectedFidelity === lockedFidelity;
  const canSubmitPlan =
    areDocsValid &&
    confirmAuthorization &&
    hasBothIdPhotos &&
    isDocsApprovedForAcceptance &&
    isFidelitySelectionValid &&
    !submitting &&
    !submittingDocs &&
    uploadingSide === null;

  const correctionRate = planPricingConfig?.clientVaultMonthlyCorrectionRate ?? 1.0;
  const supportWhatsapp = (
    planPricingConfig?.supportWhatsapp || SUPPORT_WHATSAPP_NUMBER
  ).replace(/\D/g, '');
  const supportPhone = planPricingConfig?.supportPhone || '(31) 98838-4631';

  const handleIdPhotoUpload = async (side: 'front' | 'back', file: File | null) => {
    if (!file) return;
    const lowerName = (file.name || '').toLowerCase();
    const isImage =
      file.type.startsWith('image/') ||
      /\.(jpg|jpeg|png|webp|gif|heic|heif|bmp|avif)$/i.test(lowerName);
    if (!isImage || file.size <= 0) {
      setError('Selecione uma foto válida (JPG, PNG ou WebP) do documento.');
      return;
    }
    setError(null);
    setUploadingSide(side);
    try {
      const uploadedAt = new Date().toISOString();
      const compressedBlob = await compressImage(file);
      const mediaRef = await saveMediaBlob(
        `id-doc-${user.id}-${side}-${Date.now()}`,
        compressedBlob,
        undefined,
        uploadedAt,
      );
      if (side === 'front') {
        setIdDocumentFront(mediaRef);
      } else {
        setIdDocumentBack(mediaRef);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível processar a foto do documento.',
      );
    } finally {
      setUploadingSide(null);
    }
  };

  const handleSubmitDocuments = async () => {
    setError(null);
    setFeedback(null);

    if (personType === 'PF' && !isCpfValid) {
      setError('Informe um CPF válido para enviar os documentos.');
      return;
    }
    if (personType === 'PJ' && (!isCnpjValid || !isCpfValid)) {
      setError('Informe um CNPJ válido e o CPF válido do responsável para enviar os documentos.');
      return;
    }
    if (!confirmAuthorization) {
      setError('Marque a caixa de confirmação de titularidade/autorização antes de enviar.');
      return;
    }
    if (!idDocumentFront || !idDocumentBack) {
      setError(
        'Anexe as fotos do Documento de Identidade (Frente e Verso) antes de enviar para aprovação.',
      );
      return;
    }

    setSubmittingDocs(true);
    try {
      const formattedCpf = formatCpf(hasLockedCpf ? registeredCpf : cpf);
      const formattedCnpj = formatCnpj(cnpj);
      await apiFetch('/api/client/submit-documents', {
        method: 'POST',
        body: JSON.stringify({
          personType,
          cpf: formattedCpf,
          cnpj: personType === 'PJ' ? formattedCnpj : undefined,
          companyName:
            personType === 'PJ'
              ? cnpjDetails?.razao_social || user.companyName
              : undefined,
          companyAddress:
            personType === 'PJ'
              ? sanitizeAddressDisplay(
                  cnpjDetails?.endereco_completo || user.companyAddress,
                ) || undefined
              : undefined,
          idDocumentFront,
          idDocumentBack,
          idDocumentFrontUploadedAt: getMediaUploadTimestamp(idDocumentFront),
          idDocumentBackUploadedAt: getMediaUploadTimestamp(idDocumentBack),
          documentNumber: personType === 'PJ' ? formattedCnpj : formattedCpf,
        }),
      });
      await onRefresh();
      setFeedback(
        'Documentos enviados para análise! Assim que a administradora aprovar na aba Planos, o aceite do plano será liberado.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar documentos para aprovação.');
    } finally {
      setSubmittingDocs(false);
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    if (personType === 'PF' && !isCpfValid) {
      setError('Informe um CPF válido para continuar.');
      return;
    }
    if (personType === 'PJ' && (!isCnpjValid || !isCpfValid)) {
      setError('Informe um CNPJ válido e o CPF válido do responsável para continuar.');
      return;
    }
    if (!confirmAuthorization) {
      setError('Marque a caixa de confirmação de titularidade/autorização para continuar.');
      return;
    }
    if (!idDocumentFront || !idDocumentBack) {
      setError(
        'Anexe as fotos do Documento de Identidade (Frente e Verso) antes de aceitar o plano.',
      );
      return;
    }
    if (!isDocsApprovedForAcceptance) {
      setError(
        'A administradora precisa aprovar os documentos enviados na aba Planos antes de aceitar o plano.',
      );
      return;
    }
    if (lockedFidelity !== null && selectedFidelity !== lockedFidelity) {
      setError(
        `Com ${openCarneCount} parcela(s) em aberto do contrato atual, a fidelidade obrigatória é ${lockedFidelity} meses (renovação liberada apenas após o término do plano).`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const formattedCpf = formatCpf(cpf);
      const formattedCnpj = formatCnpj(cnpj);
      await apiFetch('/api/client/activate-plan', {
        method: 'POST',
        body: JSON.stringify({
          planTier: selectedTier,
          planModality: selectedModality,
          fidelityMonths: selectedFidelity,
          personType,
          cpf: formattedCpf,
          cnpj: personType === 'PJ' ? formattedCnpj : undefined,
          companyName:
            personType === 'PJ'
              ? cnpjDetails?.razao_social || user.companyName
              : undefined,
          companyAddress:
            personType === 'PJ'
              ? sanitizeAddressDisplay(
                  cnpjDetails?.endereco_completo || user.companyAddress,
                ) || undefined
              : undefined,
          idDocumentFront,
          idDocumentBack,
          idDocumentFrontUploadedAt: getMediaUploadTimestamp(idDocumentFront),
          idDocumentBackUploadedAt: getMediaUploadTimestamp(idDocumentBack),
          documentNumber: personType === 'PJ' ? formattedCnpj : formattedCpf,
        }),
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao ativar plano.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestCancellation = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/client/request-cancellation', {
        method: 'POST',
      });
      await onRefresh();
      setConfirmCancelOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao solicitar cancelamento.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRedeemVault = async () => {
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        redeemedAmount: number;
        expiredBonusAmount: number;
      }>('/api/client/redeem-vault', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setRedeemConfirmOpen(false);
      await onRefresh();
      setFeedback(
        `Resgate solicitado com sucesso! Valor liberado do Cofre do Cliente: ${formatCurrencyBRL(res.redeemedAmount)}${res.expiredBonusAmount > 0 ? ` (Bônus não utilizado expirado: ${formatCurrencyBRL(res.expiredBonusAmount)})` : ''}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao solicitar resgate.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendPlanChangeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/client/plan-change-request', {
        method: 'POST',
        body: JSON.stringify({
          requestType: reqType,
          targetTier: reqTargetTier,
          targetModality: reqTargetModality,
          targetFidelity: reqTargetFidelity,
          message: reqMessage,
        }),
      });
      setReqMessage('');
      setSupportModalOpen(false);
      await onRefresh();
      setFeedback('Sua solicitação de suporte / alteração de plano foi enviada para o Administrador.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar solicitação.');
    } finally {
      setSubmitting(false);
    }
  };

  const buildLiveDraftContract = (): ContractDataInput | null => {
    if (!signedInitial?.proposal) return null;
    const opt = signedInitial.proposal[selectedTier];
    const monthly =
      selectedModality === 'Plus Cashback' ? opt.plusMonthly : opt.standardMonthly;
    const tierCredits = getTierCredits(selectedTier);
    const promoCfgLocal = clonePromoDiscount(
      signedInitial.proposalPromoDiscount ??
        planPricingConfig?.promoDiscount ??
        DEFAULT_PROMO_DISCOUNT,
    );
    const appliedCountLocal =
      user.promoInvoicesAppliedCount ?? (user.firstMonthDiscountApplied ? 1 : 0);
    const firstPromo = calculateMonthDiscountedPrice(
      monthly,
      appliedCountLocal + 1,
      promoCfgLocal,
    );
    const plusExtra = Math.max(
      0,
      Number((opt.plusMonthly - opt.standardMonthly).toFixed(2)),
    );
    const plusBonus = Number((plusExtra * 0.5).toFixed(2));
    return {
      contractId: 'PRÉVIA',
      createdAt:
        signedInitial.proposalSentAt ||
        signedInitial.createdAt ||
        new Date().toISOString(),
      status: 'Não Assinado - Pendente',
      personType,
      clientName: user.name,
      clientEmail: user.email,
      clientPhone: user.whatsapp,
      cpf: cpf ? formatCpf(cpf) : 'A preencher',
      cnpj:
        personType === 'PJ'
          ? cnpj
            ? formatCnpj(cnpj)
            : 'A preencher'
          : undefined,
      companyName:
        personType === 'PJ'
          ? cnpjDetails?.razao_social || user.companyName
          : undefined,
      companyAddress:
        personType === 'PJ'
          ? sanitizeAddressDisplay(
              cnpjDetails?.endereco_completo || user.companyAddress,
            ) || undefined
          : undefined,
      serviceAddress,
      inspectionProtocol: signedInitial.protocol,
      inspectionNotes: signedInitial.proposalNotes || signedInitial.technicalSummary,
      planTier: selectedTier,
      planLabel: getTierLabel(selectedTier),
      planModality: selectedModality,
      fidelityMonths: selectedFidelity,
      monthlyPrice: monthly,
      firstMonthPrice: firstPromo.hasDiscount ? firstPromo.finalPrice : undefined,
      promoSummary:
        promoCfgLocal.durationMonths > 0
          ? formatPromoSummaryText(promoCfgLocal)
          : undefined,
      servicesLimit: tierCredits.services,
      emergenciesLimit: tierCredits.emergencies,
      plusClientMonthly:
        selectedModality === 'Plus Cashback' ? plusExtra : undefined,
      plusBonusMonthly:
        selectedModality === 'Plus Cashback' ? plusBonus : undefined,
      correctionRate,
    };
  };

  const persistedContracts: ClientContract[] = user.contracts ?? [];
  const isAlreadySubscribed =
    (user.status === 'Assinante Ativo' ||
      user.status === 'Cancelamento Solicitado') &&
    Boolean(user.planTier);
  const liveDraftContract = !isAlreadySubscribed ? buildLiveDraftContract() : null;
  const displayedContracts: ClientContract[] =
    liveDraftContract &&
    !persistedContracts.some((c) => c.status === 'Não Assinado - Pendente')
      ? [
          {
            ...liveDraftContract,
            contractId: `PEND-${signedInitial?.protocol || 'PROPOSTA'}`,
          },
          ...persistedContracts,
        ]
      : persistedContracts;

  const activeUserContract: ContractDataInput | null = (() => {
    const found =
      persistedContracts.find((c) => c.status === 'Assinado - Ativo') ??
      persistedContracts[0];
    if (found) return found;
    if (!isAlreadySubscribed || !user.planTier) return null;
    const activePromoFallback = clonePromoDiscount(
      user.promoDiscountConfig ??
        planPricingConfig?.promoDiscount ??
        DEFAULT_PROMO_DISCOUNT,
    );
    const firstPromoFallback = calculateMonthDiscountedPrice(
      user.monthlyPrice,
      1,
      activePromoFallback,
    );
    const fallbackClientMonthly =
      user.cashbackClientMonthlyContribution ??
      Number(((user.monthlyCashback * 2) / 3).toFixed(2));
    const fallbackBonusMonthly =
      user.cashbackBonusMonthly ??
      Number((user.monthlyCashback - fallbackClientMonthly).toFixed(2));
    return {
      contractId: `CTR-${user.id.slice(-6).toUpperCase()}`,
      createdAt: user.fidelityStartDate || user.createdAt,
      signedAt: user.fidelityStartDate || user.createdAt,
      status:
        user.status === 'Cancelamento Solicitado'
          ? 'Assinado - Pausado'
          : 'Assinado - Ativo',
      personType:
        user.personType ??
        (user.documentType === 'CNPJ' ? 'PJ' : 'PF'),
      clientName: user.name,
      clientEmail: user.email,
      clientPhone: user.whatsapp,
      cpf:
        user.cpf ||
        (user.documentType === 'CPF' ? user.documentNumber || '' : '') ||
        'Não informado',
      cnpj:
        user.cnpj ||
        (user.documentType === 'CNPJ' ? user.documentNumber || undefined : undefined),
      companyName: user.companyName,
      companyAddress: user.companyAddress
        ? sanitizeAddressDisplay(user.companyAddress) || undefined
        : undefined,
      serviceAddress: sanitizeAddressDisplay(user.address),
      inspectionProtocol: signedInitial?.protocol,
      inspectionNotes: signedInitial?.proposalNotes || signedInitial?.technicalSummary,
      planTier: user.planTier,
      planLabel: getTierLabel(user.planTier),
      planModality: user.planModality || 'Plus Cashback',
      fidelityMonths: user.fidelityMonths || 12,
      monthlyPrice: user.monthlyPrice,
      firstMonthPrice: firstPromoFallback.hasDiscount
        ? firstPromoFallback.finalPrice
        : undefined,
      promoSummary:
        activePromoFallback.durationMonths > 0
          ? formatPromoSummaryText(activePromoFallback)
          : undefined,
      servicesLimit: user.servicesLimitMonth,
      emergenciesLimit: user.emergenciesLimitMonth,
      plusClientMonthly:
        user.planModality === 'Plus Cashback' ? fallbackClientMonthly : undefined,
      plusBonusMonthly:
        user.planModality === 'Plus Cashback' ? fallbackBonusMonthly : undefined,
      correctionRate,
    };
  })();

  let mainPlanContent: React.ReactNode = null;

  // Caso já seja Assinante Ativo ou Cancelamento Solicitado
  if (
    (user.status === 'Assinante Ativo' || user.status === 'Cancelamento Solicitado') &&
    user.planTier
  ) {
    const meta = PLAN_META[user.planTier];
    const planDisplayName = getTierLabel(user.planTier);
    const creditsUnlocked = isUserCreditsActive(user);
    const activePromo = clonePromoDiscount(
      user.promoDiscountConfig ?? planPricingConfig?.promoDiscount ?? DEFAULT_PROMO_DISCOUNT,
    );
    const firstMonthPromo = calculateMonthDiscountedPrice(
      user.monthlyPrice,
      1,
      activePromo,
    );
    const servicesRemaining = creditsUnlocked
      ? Math.max(0, user.servicesLimitMonth - user.servicesUsedMonth)
      : 0;
    const emergenciesRemaining = creditsUnlocked
      ? Math.max(0, user.emergenciesLimitMonth - user.emergenciesUsedMonth)
      : 0;

    // Separação rigorosa dos dois cofres
    const clientVaultBalance =
      user.clientVaultBalance !== undefined
        ? user.clientVaultBalance
        : Number(((user.cashbackBalance * 2) / 3).toFixed(2));
    const bonusVaultBalance =
      user.bonusVaultBalance !== undefined
        ? user.bonusVaultBalance
        : Number((user.cashbackBalance - clientVaultBalance).toFixed(2));
    const clientMonthlyContribution =
      user.cashbackClientMonthlyContribution ??
      Number(((user.monthlyCashback * 2) / 3).toFixed(2));
    const companyMonthlyBonus =
      user.cashbackBonusMonthly ??
      Number((user.monthlyCashback - clientMonthlyContribution).toFixed(2));

    // Regra de Resgate: destrava apenas quando TODAS as parcelas do carnê (inclusive a última) estão 'Pago'
    const carneInvoices = clientInvoices
      .filter((i) => !i.isAvulsoMaterial)
      .sort(
        (a, b) =>
          (a.installmentNumber ?? 0) - (b.installmentNumber ?? 0) ||
          a.dueDate.localeCompare(b.dueDate),
      );
    const carneOnly = carneInvoices.filter((i) => i.isCarneInstallment);
    const relevantCarne = carneOnly.length > 0 ? carneOnly : carneInvoices;
    const totalFidelityInstallments = Math.max(
      user.fidelityMonths ?? 0,
      relevantCarne.length,
    );
    const paidFidelityInstallments = relevantCarne.filter((i) => i.status === 'Pago').length;
    const lastInstallment = relevantCarne[relevantCarne.length - 1];
    const isFidelityComplete =
      user.planModality === 'Plus Cashback' &&
      totalFidelityInstallments > 0 &&
      relevantCarne.length >= (user.fidelityMonths ?? 1) &&
      relevantCarne.every((i) => i.status === 'Pago') &&
      lastInstallment?.status === 'Pago';
    const canRedeemNow = isFidelityComplete && clientVaultBalance > 0;

    const supportWhatsappHref = toWhatsappBusinessHref(
      supportWhatsapp,
      `Olá, Suporte Fabik Premium! Sou ${user.name} (${planDisplayName} · ${user.planModality} · ${user.fidelityMonths}m) e gostaria de atendimento sobre alteração ou renovação do meu plano.`,
    );

    mainPlanContent = (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
              Meu Plano e Fidelidade
            </h2>
            <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
              Condições contratadas sob medida para o seu imóvel após a Vistoria Inicial.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeUserContract && (
              <button
                type="button"
                onClick={() => setContractModalData(activeUserContract)}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-2.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] shadow-sm hover:bg-emerald-50 dark:hover:bg-emerald-950/45 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileText className="h-4 w-4" />
                <span>Ver Contrato</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSupportModalOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Headphones className="h-4 w-4 text-[#10B981]" />
              <span>Suporte / Alterar ou Renovar Plano</span>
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

        {!creditsUnlocked && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border-2 border-[#10B981] bg-amber-50 dark:bg-amber-950/35 p-5 text-sm text-amber-950 dark:text-amber-100">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#047857] dark:text-[#10B981]" />
              <div>
                <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Créditos Bloqueados (0/{user.servicesLimitMonth}) — Fatura do Ciclo Pendente ou Vencida
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#262B29] dark:text-[#D5DDD9]">
                  Os créditos de serviço nunca acumulam e são liberados/resetados na data do ciclo somente com a fatura do mês <strong>Paga</strong>. Regularize o pagamento em <strong>Meus Boletos</strong> para liberar seus{' '}
                  <strong>{user.servicesLimitMonth} créditos de serviço</strong> e{' '}
                  <strong>{user.emergenciesLimitMonth} de emergência</strong>
                  {firstMonthPromo.hasDiscount && paidFidelityInstallments === 0
                    ? ` (1ª parcela com desconto: ${formatCurrencyBRL(firstMonthPromo.finalPrice)})`
                    : ''}
                  .
                </p>
              </div>
            </div>
            {onGoToInvoices && (
              <button
                type="button"
                onClick={onGoToInvoices}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Receipt className="h-4 w-4 text-[#10B981]" />
                <span>Pagar Fatura em Meus Boletos</span>
              </button>
            )}
          </div>
        )}

        {user.status === 'Cancelamento Solicitado' && (
          <div className="flex items-start gap-3 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 p-4 text-sm text-amber-950 dark:text-amber-100">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#047857] dark:text-[#10B981]" />
            <div>
              <p className="font-bold">Cancelamento Solicitado</p>
              <p className="mt-0.5">
                Sua solicitação foi registrada e encaminhada para a equipe Fabik Premium. Seu contrato não é encerrado automaticamente até a conclusão do atendimento administrativo.
              </p>
            </div>
          </div>
        )}

        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#EEF2F0] dark:border-[#262B29] pb-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-block rounded bg-[#161918] dark:bg-[#262B29] px-2.5 py-0.5 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60">
                  {creditsUnlocked ? user.status : 'Créditos Bloqueados'}
                </span>
                {activePromo.durationMonths > 0 && (
                  <span className="inline-block rounded bg-emerald-100 dark:bg-emerald-950/55 px-2.5 py-0.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    Promoção: {formatPromoSummaryText(activePromo)}
                  </span>
                )}
              </div>
              <h3 className="mt-2 font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
                {planDisplayName} · {user.planModality}
              </h3>
              <p className="text-sm text-[#4B5450] dark:text-[#BCC7C2]">{meta.audience}</p>
            </div>

            <div className="text-left sm:text-right">
              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                {activePromo.durationMonths > 0
                  ? `Mensalidade Regular (${activePromo.durationMonths + 1}º mês+)`
                  : 'Mensalidade do Plano'}
              </p>
              <p className="font-display text-3xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                {formatCurrencyBRL(user.monthlyPrice)}
                <span className="text-sm font-normal text-[#5C6561] dark:text-[#9CA6A1]">/mês</span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4">
              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">Fidelidade Contratada</p>
              <p className="mt-1 font-display text-xl font-bold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                {user.fidelityMonths} meses
              </p>
              <p className="mt-0.5 text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                {totalFidelityInstallments > 0
                  ? `${paidFidelityInstallments}/${totalFidelityInstallments} parcelas pagas`
                  : user.nextRenewalDate
                    ? `Renovação: ${formatDateBR(user.nextRenewalDate)}`
                    : 'Carnê 30 em 30 dias'}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4">
              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">Créditos de Serviço (Mês)</p>
              <p className="mt-1 font-display text-xl font-bold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                {creditsUnlocked
                  ? `${servicesRemaining} / ${user.servicesLimitMonth}`
                  : `0 / ${user.servicesLimitMonth}`}
              </p>
              <p className="mt-0.5 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                {creditsUnlocked
                  ? user.nextCycleDate
                    ? `Não acumula · vira em ${formatDateBR(user.nextCycleDate)}`
                    : 'Não acumulativos · renova todo mês'
                  : 'Zerado/bloqueado até compensação'}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4">
              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">Emergências (Mês)</p>
              <p className="mt-1 font-display text-xl font-bold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                {creditsUnlocked
                  ? `${emergenciesRemaining} / ${user.emergenciesLimitMonth}`
                  : `0 / ${user.emergenciesLimitMonth}`}
              </p>
              <p className="mt-0.5 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                {creditsUnlocked
                  ? 'Não acumulativos · renova todo mês'
                  : 'Bloqueado até pagamento do ciclo'}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4">
              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">Total Acumulado (2 Cofres)</p>
              <p className="mt-1 font-display text-xl font-bold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                {formatCurrencyBRL(clientVaultBalance + bonusVaultBalance)}
              </p>
              {user.planModality === 'Plus Cashback' ? (
                <p className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                  +{formatCurrencyBRL(clientMonthlyContribution)} seu +{' '}
                  {formatCurrencyBRL(companyMonthlyBonus)} bônus/mês pago
                </p>
              ) : (
                <p className="mt-0.5 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                  Subplano Standard (materiais cobrados à parte)
                </p>
              )}
            </div>
          </div>

          {/* Dois Cofres Separados (Plus Cashback) + Botão Solicitar Resgate */}
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-4 space-y-3">
            <div
              role="button"
              tabIndex={0}
              onClick={() => setVaultExpanded((v) => !v)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setVaultExpanded((v) => !v);
                }
              }}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer hover:opacity-85 transition"
            >
              <div className="flex items-center gap-2">
                <PiggyBank className="h-5 w-5 text-[#161918] dark:text-[#F8FAF9] shrink-0" />
                <div>
                  <h4 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Carteira Plus Cashback — Cofres Separados ({formatCurrencyBRL(clientVaultBalance + bonusVaultBalance)})
                  </h4>
                  <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                    Cofre Cliente: <strong>{formatCurrencyBRL(clientVaultBalance)}</strong> · Cashback: <strong>{formatCurrencyBRL(bonusVaultBalance)}</strong>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {user.planModality === 'Plus Cashback' && (
                  <button
                    type="button"
                    disabled={!canRedeemNow || submitting}
                    onClick={(e) => {
                      e.stopPropagation();
                      setRedeemConfirmOpen(true);
                    }}
                    className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition ${
                      canRedeemNow
                        ? 'bg-[#10B981] text-[#161918] border border-[#059669] hover:bg-[#059669] hover:text-[#F8FAF9] cursor-pointer shadow-sm'
                        : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#E2E7E4] dark:bg-[#2D3331] text-[#5C6561] dark:text-[#9CA6A1] cursor-not-allowed'
                    }`}
                  >
                    {canRedeemNow ? (
                      <Unlock className="h-3.5 w-3.5" />
                    ) : (
                      <Lock className="h-3.5 w-3.5" />
                    )}
                    <span>Solicitar Resgate</span>
                  </button>
                )}
                <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                  {vaultExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  {vaultExpanded ? 'Recolher' : 'Detalhes'}
                </span>
              </div>
            </div>

            {vaultExpanded && (
              <div className="space-y-4 pt-3 border-t border-[#E2E7E4] dark:border-[#262B29]">
                <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                  Os aportes só entram após a fatura mudar para <strong>Pago</strong>. No gasto de material, desconta primeiro 100% do Cofre do Cliente e depois do Cofre Cashback.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-lg border border-[#161918]/25 dark:border-[#10B981]/35 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                        1º Cofre do Cliente (Saldo Próprio)
                      </span>
                      <span className="rounded bg-emerald-100 dark:bg-emerald-950/55 px-2 py-0.5 text-[10px] font-bold text-emerald-900 dark:text-emerald-200">
                        Correção {correctionRate.toFixed(2)}%/mês
                      </span>
                    </div>
                    <p className="font-display text-2xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                      {formatCurrencyBRL(clientVaultBalance)}
                    </p>
                    <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                      Soma seus aportes pagos ({formatCurrencyBRL(clientMonthlyContribution)}/mês) + correção monetária acumulada ({formatCurrencyBRL(user.clientVaultCorrectionTotal ?? 0)}). <strong>Resgatável</strong> ao fim da fidelidade.
                    </p>
                  </div>

                  <div className="rounded-lg border border-amber-300/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                        2º Cofre Cashback (Bônus +50%)
                      </span>
                      <span className="rounded bg-amber-100 dark:bg-amber-950/55 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200">
                        Sem juros · Uso em Material
                      </span>
                    </div>
                    <p className="font-display text-2xl font-extrabold text-amber-800 dark:text-amber-300 font-mono-num">
                      {formatCurrencyBRL(bonusVaultBalance)}
                    </p>
                    <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                      Soma o bônus de +50% da empresa ({formatCurrencyBRL(companyMonthlyBonus)}/mês). Usado após o Cofre do Cliente e <strong>expira se não for utilizado</strong> até o resgate/cancelamento.
                    </p>
                  </div>
                </div>

                {user.planModality === 'Plus Cashback' && !isFidelityComplete && (
                  <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                    <span>
                      O botão <strong>Solicitar Resgate</strong> fica bloqueado durante toda a fidelidade ({paidFidelityInstallments}/{totalFidelityInstallments} parcelas pagas) e é liberado automaticamente após o pagamento da última parcela do carnê.
                    </span>
                  </p>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setCreditRuleExpanded((v) => !v)}
            className="w-full text-left rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-4 py-3 text-xs text-[#4B5450] dark:text-[#BCC7C2] hover:bg-slate-100/70 dark:hover:bg-[#2D3331] transition cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <strong className="text-[#161918] dark:text-[#F8FAF9]">
                Regra dos Créditos Mensais ({user.servicesLimitMonth} serv. / {user.emergenciesLimitMonth} emerg. — Não Acumulativos)
              </strong>
              {creditRuleExpanded ? (
                <ChevronUp className="h-4 w-4 text-[#5C6561] dark:text-[#9CA6A1] shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
              )}
            </div>
            {creditRuleExpanded && (
              <p className="mt-2 leading-relaxed">
                Os créditos ({user.servicesLimitMonth} serviços normais e {user.emergenciesLimitMonth} emergência(s)) nunca acumulam de um mês para o outro (mesmo se pagar parcelas adiantadas). Na data de virada do ciclo de 30 dias, o saldo só é resetado se a fatura daquele mês estiver <strong>Paga</strong>; caso contrário, fica zerado (0) até a compensação.
              </p>
            )}
          </button>

          {user.status === 'Assinante Ativo' && (
            <div className="pt-4 border-t border-[#EEF2F0] dark:border-[#262B29] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="text-xs text-[#5C6561] dark:text-[#9CA6A1] space-y-0.5">
                <p>
                  Documento vinculado ({user.documentType}):{' '}
                  <span className="font-mono-num font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                    {user.documentNumber}
                  </span>
                </p>
                {user.personType === 'PJ' && user.companyName && (
                  <p>
                    Empresa: <strong className="text-[#262B29] dark:text-[#D5DDD9]">{user.companyName}</strong>
                    {user.cpf ? (
                      <>
                        {' '}
                        · Responsável: <span className="font-mono-num">{user.cpf}</span>
                      </>
                    ) : null}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setConfirmCancelOpen(true)}
                className="rounded-lg border border-red-300 dark:border-red-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-2 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 cursor-pointer"
              >
                Solicitar Cancelamento
              </button>
            </div>
          )}
        </div>

        {/* Histórico de Solicitações de Alteração/Renovação */}
        {Array.isArray(user.planChangeRequests) && user.planChangeRequests.length > 0 && (
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
              Minhas Solicitações de Suporte / Plano ({user.planChangeRequests.length})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {user.planChangeRequests.map((req) => {
                const isReqExp = expandedSupportReqIds.has(req.id);
                if (!isReqExp) {
                  return (
                    <button
                      key={req.id}
                      type="button"
                      onClick={() => toggleSetKey(setExpandedSupportReqIds, req.id)}
                      className="text-left rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 transition cursor-pointer flex flex-col justify-between gap-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {req.requestType}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              req.status === 'Atendido'
                                ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                : 'bg-[#10B981] text-[#161918] border border-[#059669]'
                            }`}
                          >
                            {req.status}
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A]" />
                        </div>
                      </div>
                      <p className="text-[11px] font-mono-num text-[#747E7A] dark:text-[#747E7A]">
                        {formatDateBR(req.createdAt)}
                      </p>
                    </button>
                  );
                }
                return (
                <div
                  key={req.id}
                  onClick={() => toggleSetKey(setExpandedSupportReqIds, req.id)}
                  className="col-span-full rounded-lg border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs cursor-pointer shadow-sm"
                >
                  <div>
                    <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">{req.requestType}</span>{' '}
                    <span className="text-[#747E7A] dark:text-[#747E7A]">· {formatDateBR(req.createdAt)}</span>
                    <p className="text-[#262B29] dark:text-[#D5DDD9] mt-1">{req.message}</p>
                  </div>
                  <div className="flex items-center gap-2 self-start sm:self-center">
                    <span
                      className={`rounded px-2 py-0.5 font-bold ${
                        req.status === 'Atendido'
                          ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                          : 'bg-[#10B981] text-[#161918] border border-[#059669]'
                      }`}
                    >
                      {req.status}
                    </span>
                    <ChevronUp className="h-4 w-4 text-[#5C6561] dark:text-[#9CA6A1]" />
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Modal Confirmar Resgate */}
        {redeemConfirmOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-md rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
              <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                Confirmar Resgate do Cofre do Cliente
              </h3>
              <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3.5 text-xs space-y-1.5">
                <p>
                  • Valor resgatável no <strong>Cofre do Cliente</strong>:{' '}
                  <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                    {formatCurrencyBRL(clientVaultBalance)}
                  </strong>
                </p>
                <p>
                  • Saldo no <strong>Cofre Cashback (Bônus 50%)</strong> que será expirado:{' '}
                  <strong className="font-mono-num text-amber-800 dark:text-amber-300">
                    {formatCurrencyBRL(bonusVaultBalance)}
                  </strong>
                </p>
              </div>
              <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2] leading-relaxed">
                Conforme a regra do plano Plus Cashback, ao concluir a fidelidade e resgatar seu saldo próprio com correção, o bônus promocional não utilizado em materiais é expirado.
              </p>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setRedeemConfirmOpen(false)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleRedeemVault}
                  className="rounded-lg bg-[#10B981] px-4 py-2 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Processando...' : 'Confirmar Resgate'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal Suporte / Alterar ou Renovar Plano */}
        {supportModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Suporte / Alterar ou Renovar Plano
                </h3>
                <button
                  type="button"
                  onClick={() => setSupportModalOpen(false)}
                  className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <a
                  href={supportWhatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A]"
                >
                  <MessageCircle className="h-4 w-4 text-[#10B981]" />
                  <span>Atendimento via WhatsApp Business</span>
                </a>
                <a
                  href={`tel:${supportPhone.replace(/\D/g, '')}`}
                  className="flex items-center justify-center gap-2 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] px-4 py-2.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]"
                >
                  <Phone className="h-4 w-4 text-[#161918] dark:text-[#F8FAF9]" />
                  <span>Ligar: {supportPhone}</span>
                </a>
              </div>

              <form onSubmit={handleSendPlanChangeRequest} className="space-y-3 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                  <RefreshCw className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                  Abrir Solicitação para o Administrador
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                      Tipo de Solicitação
                    </label>
                    <select
                      value={reqType}
                      onChange={(e) =>
                        setReqType(e.target.value as PlanChangeRequest['requestType'])
                      }
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs"
                    >
                      <option value="Renovação" disabled={relevantCarne.some((i) => i.status !== 'Pago')}>
                        Renovar Fidelidade{relevantCarne.some((i) => i.status !== 'Pago') ? ' (aguardando término)' : ''}
                      </option>
                      <option value="Upgrade">Aumentar Plano (Upgrade)</option>
                      <option value="Downgrade">Reduzir Plano (Downgrade)</option>
                      <option value="Modalidade">Trocar Standard / Plus Cashback</option>
                      <option value="Suporte">Outro Assunto / Suporte</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                      Plano Desejado
                    </label>
                    <select
                      value={reqTargetTier}
                      onChange={(e) => setReqTargetTier(e.target.value as PlanTier)}
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs"
                    >
                      {(['basico', 'comfort', 'corporativo'] as PlanTier[]).map((t) => (
                        <option key={t} value={t}>
                          {getTierLabel(t)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                      Modalidade Desejada
                    </label>
                    <select
                      value={reqTargetModality}
                      onChange={(e) => setReqTargetModality(e.target.value as PlanModality)}
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs"
                    >
                      <option value="Standard">Standard</option>
                      <option value="Plus Cashback">Plus Cashback</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                      Fidelidade Desejada
                    </label>
                    <select
                      value={
                        relevantCarne.some((i) => i.status !== 'Pago') && user.fidelityMonths
                          ? user.fidelityMonths
                          : reqTargetFidelity
                      }
                      disabled={relevantCarne.some((i) => i.status !== 'Pago')}
                      onChange={(e) =>
                        setReqTargetFidelity(Number(e.target.value) as FidelityMonths)
                      }
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs disabled:bg-slate-100 disabled:text-slate-500"
                    >
                      {FIDELITY_OPTIONS.map((m) => (
                        <option key={m} value={m}>
                          {m} meses
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {relevantCarne.some((i) => i.status !== 'Pago') && (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-2.5 text-[11px] text-amber-900 dark:text-amber-200">
                    <strong>Regra de Fidelidade:</strong> Você só pode renovar ou alterar o prazo de meses após quitar todas as parcelas do plano atual ({paidFidelityInstallments}/{totalFidelityInstallments} pagas).
                  </div>
                )}

                {reqType === 'Downgrade' &&
                  user.planModality === 'Plus Cashback' &&
                  reqTargetModality === 'Plus Cashback' && (
                    <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 p-2.5 text-[11px] text-emerald-900 dark:text-emerald-200">
                      <strong>Regra de Downgrade no Plus Cashback:</strong> Ao reduzir para um plano menor mantendo o Plus Cashback, seu aporte mensal e bônus de +50% já contratados permanecem os mesmos.
                    </div>
                  )}

                <div>
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                    Mensagem / Detalhes *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={reqMessage}
                    onChange={(e) => setReqMessage(e.target.value)}
                    placeholder="Explique o ajuste ou renovação que deseja realizar no seu contrato..."
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-xs"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setSupportModalOpen(false)}
                    className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-xs font-medium text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
                  >
                    Fechar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-[#10B981] px-4 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Enviando...' : 'Enviar Solicitação'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {confirmCancelOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-md rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
              <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                Confirmar Solicitação de Cancelamento
              </h3>
              <p className="text-sm text-[#4B5450] dark:text-[#BCC7C2] leading-relaxed">
                Ao confirmar, o status do seu contrato mudará para{' '}
                <strong>Cancelamento Solicitado</strong> e nossa equipe entrará em contato para concluir os trâmites de fidelidade e devolução do Cofre do Cliente (o bônus não utilizado é expirado no cancelamento).
              </p>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmCancelOpen(false)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                >
                  Manter Plano
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleRequestCancellation}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Enviando...' : 'Solicitar Cancelamento'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  } else if (!signedInitial || !signedInitial.proposal) {
    // Caso ainda não tenha assinado a Vistoria Inicial ou o Administrador ainda não tenha enviado a proposta
    const isSignedWaitingProposal = inspections.some(
      (i) =>
        i.category === 'Vistoria Inicial' &&
        i.status === 'Assinada' &&
        i.proposal === null,
    );

    mainPlanContent = (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
            Proposta Sob Medida
          </h2>
          <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
            Os valores e opções dos planos são preparados pela equipe Fabik Premium após a Vistoria Inicial do imóvel.
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-8 text-center space-y-4">
          <FileSignature className="mx-auto h-10 w-10 text-[#047857] dark:text-[#10B981]" />
          <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
            {isSignedWaitingProposal
              ? 'Vistoria Assinada — Preparando Sua Proposta'
              : pendingInitial
                ? `Vistoria ${pendingInitial.protocol} (${pendingInitial.status})`
                : 'Aguardando Vistoria Inicial'}
          </h3>
          <p className="mx-auto max-w-lg text-sm text-[#4B5450] dark:text-[#BCC7C2]">
            {isSignedWaitingProposal
              ? 'Sua Vistoria Inicial já foi conferida e assinada! Nossa equipe está analisando o mapeamento do seu imóvel para montar e enviar os valores personalizados dos 3 planos.'
              : pendingInitial?.status === 'Aguardando Assinatura'
                ? 'Sua Vistoria Inicial já foi concluída em campo e está aguardando sua assinatura digital. Assine o protocolo para que possamos enviar sua proposta personalizada.'
                : 'Nossa equipe técnica realizará o mapeamento dos cômodos do imóvel e, em seguida, enviaremos sua proposta personalizada com os 3 planos.'}
          </p>
          <button
            type="button"
            onClick={onGoToInspections}
            className="inline-flex items-center gap-2 rounded-lg bg-[#10B981] px-5 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer"
          >
            Ir para Minhas Vistorias
          </button>
        </div>
      </div>
    );
  } else {
    // Proposta liberada após assinatura da Vistoria Inicial
    const proposal = signedInitial.proposal;
    const activeOption = proposal[selectedTier];
    const chosenMonthly =
      selectedModality === 'Plus Cashback'
        ? activeOption.plusMonthly
        : activeOption.standardMonthly;
    const promoCfg = clonePromoDiscount(
      signedInitial.proposalPromoDiscount ??
        planPricingConfig?.promoDiscount ??
        DEFAULT_PROMO_DISCOUNT,
    );
    const appliedPromoCount =
      user.promoInvoicesAppliedCount ?? (user.firstMonthDiscountApplied ? 1 : 0);
    const nextPromoMonthIdx = appliedPromoCount + 1;
    const firstMonthPromo = calculateMonthDiscountedPrice(
      chosenMonthly,
      nextPromoMonthIdx,
      promoCfg,
    );
    const isPromoEligible = promoCfg.durationMonths > 0 && firstMonthPromo.hasDiscount;

    mainPlanContent = (
      <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
          Escolha Seu Plano Sob Medida
        </h2>
        <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
          Proposta personalizada liberada com base na Vistoria Inicial{' '}
          <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
            {signedInitial.protocol}
          </span>
          .
        </p>
      </div>

      {isPromoEligible && (
        <div className="flex items-start gap-3 rounded-xl border border-[#161918]/20 dark:border-[#10B981]/30 bg-[#161918] dark:bg-[#262B29] p-4 text-white">
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[#10B981]" />
          <div className="text-xs sm:text-sm space-y-1">
            <p className="font-bold text-[#10B981]">
              Condição Especial Fabik Premium: {formatPromoSummaryText(promoCfg)}!
            </p>
            <p className="text-white/90">
              Ao escolher seu plano, o carnê completo ({selectedFidelity} parcelas) já é gerado com{' '}
              <strong>{firstMonthPromo.badgeText}</strong> na {nextPromoMonthIdx}ª parcela
              {promoCfg.durationMonths > nextPromoMonthIdx
                ? ` (e os descontos continuam até o ${promoCfg.durationMonths}º mês)`
                : ''}
              . A assinatura e seus créditos mensais passam a valer assim que a 1ª parcela for paga (créditos renovam todo mês sem acumular).
            </p>
          </div>
        </div>
      )}

      {(preservedVaultTotal > 0 || openCarneCount > 0 || openMaterialExtraTotal > 0) && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-2 text-xs text-emerald-950 dark:text-emerald-100">
          <div className="flex items-center gap-2 font-bold text-[#161918] dark:text-[#F8FAF9]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#161918] dark:text-[#F8FAF9]" />
            <span>Saldo de Cashback, Materiais e Parcelas Preservados na Atualização</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2">
              <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">Cashback Acumulado Preservado</p>
              <p className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                {formatCurrencyBRL(preservedVaultTotal)}
              </p>
            </div>
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2">
              <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">Parcelas Restantes em Aberto</p>
              <p className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                {openCarneCount > 0
                  ? `${openCarneCount} parcela(s) (${lockedFidelity ?? openCarneCount}m)`
                  : 'Nenhuma (livre para renovar)'}
              </p>
            </div>
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2">
              <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">Material Parcelado nos Boletos</p>
              <p className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                {openMaterialExtraTotal > 0
                  ? `${formatCurrencyBRL(openMaterialExtraTotal)}${remainingMaterialCount > 0 ? ` (${remainingMaterialCount} boleto(s))` : ''}`
                  : 'R$ 0,00'}
              </p>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 3 Planos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {(['basico', 'comfort', 'corporativo'] as PlanTier[]).map((tier) => {
          const meta = PLAN_META[tier];
          const tierLabel = getTierLabel(tier);
          const tierCredits = getTierCredits(tier);
          const opt = proposal[tier];
          const selected = selectedTier === tier;
          const isTierExpanded = expandedPlanTiers.has(tier);
          const displayPrice =
            selectedModality === 'Plus Cashback' ? opt.plusMonthly : opt.standardMonthly;
          const promoFirst = calculateMonthDiscountedPrice(
            displayPrice,
            nextPromoMonthIdx,
            promoCfg,
          );
          const plusExtraPaid = Math.max(
            0,
            Number((opt.plusMonthly - opt.standardMonthly).toFixed(2)),
          );
          const companyBonus50 = Number((plusExtraPaid * 0.5).toFixed(2));
          const totalVaultMonthly = Number((plusExtraPaid + companyBonus50).toFixed(2));
          const remainingPromoMonths: Array<{
            monthIdx: number;
            finalPrice: number;
            badgeText: string;
          }> = [];
          if (promoCfg.durationMonths > nextPromoMonthIdx) {
            for (let m = nextPromoMonthIdx + 1; m <= promoCfg.durationMonths; m += 1) {
              const calc = calculateMonthDiscountedPrice(displayPrice, m, promoCfg);
              if (calc.hasDiscount) {
                remainingPromoMonths.push({
                  monthIdx: m,
                  finalPrice: calc.finalPrice,
                  badgeText: calc.badgeText,
                });
              }
            }
          }

          if (!isTierExpanded) {
            return (
              <button
                key={tier}
                type="button"
                onClick={() => {
                  setSelectedTier(tier);
                  togglePlanTier(tier);
                }}
                className={`text-left rounded-xl border p-3.5 transition flex flex-col justify-between gap-2 cursor-pointer ${
                  selected
                    ? 'border-[#161918] dark:border-[#10B981]/70 bg-emerald-50/40 dark:bg-emerald-950/40 ring-2 ring-[#161918] dark:ring-[#10B981]'
                    : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                      {tierLabel}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {selected && (
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#10B981] text-[#161918] border border-[#059669]">
                          <Check className="h-3.5 w-3.5" />
                        </span>
                      )}
                      {!selected && promoFirst.hasDiscount && (
                        <span className="rounded bg-[#161918] dark:bg-[#262B29] px-1.5 py-0.5 text-[10px] font-bold text-[#F8FAF9] border border-[#10B981]/60">
                          {promoFirst.badgeText}
                        </span>
                      )}
                      <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A]" />
                    </div>
                  </div>
                  <p className="mt-1.5 font-display text-xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                    {formatCurrencyBRL(promoFirst.finalPrice)}
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 ml-1">
                      {promoFirst.hasDiscount ? `no ${nextPromoMonthIdx}º mês` : '/mês'}
                    </span>
                  </p>
                </div>
                <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] truncate">
                  {tierCredits.services} serv. + {tierCredits.emergencies} emerg./mês · Clique p/ ver
                </p>
              </button>
            );
          }

          return (
            <button
              key={tier}
              type="button"
              onClick={() => {
                setSelectedTier(tier);
                togglePlanTier(tier);
              }}
              className={`col-span-full text-left rounded-xl border-2 p-5 transition flex flex-col justify-between gap-4 cursor-pointer shadow-sm ${
                selected
                  ? 'border-[#161918] dark:border-[#10B981]/70 bg-emerald-50/40 dark:bg-emerald-950/40'
                  : 'border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#EEF2F0] dark:border-[#262B29]">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                      {tierLabel}
                    </span>
                    {selected && (
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#10B981] text-[#161918] border border-[#059669]">
                        <Check className="h-4 w-4" />
                      </span>
                    )}
                    {promoFirst.hasDiscount && (
                      <span className="rounded bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 text-[10px] font-bold text-[#F8FAF9] border border-[#10B981]/60">
                        {promoFirst.badgeText} {nextPromoMonthIdx}º mês
                      </span>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                    <ChevronUp className="h-3.5 w-3.5" />
                    Recolher
                  </span>
                </div>
                <p className="mt-2 text-xs font-medium text-[#5C6561] dark:text-[#9CA6A1]">
                  {meta.audience}
                </p>

                <div className="mt-3 space-y-1">
                  {promoFirst.hasDiscount && (
                    <p className="text-xs text-[#747E7A] dark:text-[#747E7A] line-through font-mono-num">
                      De {formatCurrencyBRL(displayPrice)}/mês
                    </p>
                  )}
                  <p className="font-display text-3xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                    {formatCurrencyBRL(promoFirst.finalPrice)}
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 ml-1">
                      {promoFirst.hasDiscount ? `no ${nextPromoMonthIdx}º mês` : '/mês'}
                    </span>
                  </p>
                  {remainingPromoMonths.map((rm) => (
                    <p key={rm.monthIdx} className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono-num font-semibold">
                      {rm.monthIdx}º mês ({rm.badgeText}): {formatCurrencyBRL(rm.finalPrice)}
                    </p>
                  ))}
                  {promoFirst.hasDiscount && (
                    <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] font-mono-num">
                      A partir do {promoCfg.durationMonths + 1}º mês:{' '}
                      <strong>{formatCurrencyBRL(displayPrice)}/mês</strong>
                    </p>
                  )}
                  {selectedModality === 'Plus Cashback' && (
                    <p className="pt-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      +{formatCurrencyBRL(plusExtraPaid)} seu +{' '}
                      {formatCurrencyBRL(companyBonus50)} bônus (+50%) ={' '}
                      <strong>{formatCurrencyBRL(totalVaultMonthly)}/mês</strong> nos cofres
                    </p>
                  )}
                </div>

                <p className="mt-3 text-xs text-[#4B5450] dark:text-[#BCC7C2] leading-relaxed">
                  {meta.summary}
                </p>
              </div>

              <div className="pt-3 border-t border-[#EEF2F0] dark:border-[#262B29] text-xs space-y-1 text-[#262B29] dark:text-[#D5DDD9]">
                <p>
                  • <strong>{tierCredits.services}</strong> créditos de serviços normais/mês (não acumulativos)
                </p>
                <p>
                  • Até <strong>{tierCredits.emergencies}</strong> emergência(s)/mês
                </p>
                <p>
                  • Contratação: <strong>Pessoa Física (CPF) ou Jurídica (CNPJ)</strong>
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Configuração de Modalidade, Fidelidade, Dados do Assinante (Asaas) e CPF/CNPJ */}
      <form
        onSubmit={handleActivate}
        className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 space-y-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Modalidade */}
          <div className="space-y-2.5">
            <label className="block text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
              1. Escolha o Subplano (Modalidade)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(['Standard', 'Plus Cashback'] as PlanModality[]).map((mod) => {
                const modRegular =
                  mod === 'Standard'
                    ? activeOption.standardMonthly
                    : activeOption.plusMonthly;
                const modPromo = calculateMonthDiscountedPrice(
                  modRegular,
                  nextPromoMonthIdx,
                  promoCfg,
                );
                const plusDiff = Math.max(
                  0,
                  Number((activeOption.plusMonthly - activeOption.standardMonthly).toFixed(2)),
                );
                const bonus50 = Number((plusDiff * 0.5).toFixed(2));
                const totalAccum = Number((plusDiff + bonus50).toFixed(2));
                return (
                  <button
                    key={mod}
                    type="button"
                    onClick={() => setSelectedModality(mod)}
                    className={`rounded-lg border p-3.5 text-left transition cursor-pointer ${
                      selectedModality === mod
                        ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                        : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#222725] dark:text-[#EEF2F0] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold">{mod}</span>
                      {mod === 'Plus Cashback' && (
                        <Wallet
                          className={`h-4 w-4 ${
                            selectedModality === mod ? 'text-[#10B981]' : 'text-[#161918] dark:text-[#F8FAF9]'
                          }`}
                        />
                      )}
                    </div>
                    <p
                      className={`mt-1 text-xs font-mono-num ${
                        selectedModality === mod ? 'text-[#10B981] font-bold' : 'text-emerald-700 dark:text-emerald-400 font-bold'
                      }`}
                    >
                      {modPromo.hasDiscount
                        ? `${nextPromoMonthIdx}º mês: ${formatCurrencyBRL(modPromo.finalPrice)} (${modPromo.badgeText})`
                        : `${formatCurrencyBRL(modRegular)}/mês`}
                    </p>
                    <p
                      className={`text-[11px] font-mono-num ${
                        selectedModality === mod ? 'text-white/80' : 'text-[#5C6561] dark:text-[#9CA6A1]'
                      }`}
                    >
                      {mod === 'Standard'
                        ? modPromo.hasDiscount
                          ? `Depois ${formatCurrencyBRL(modRegular)}/mês`
                          : 'Serviços essenciais do plano'
                        : `Depois ${formatCurrencyBRL(modRegular)}/mês (+${formatCurrencyBRL(plusDiff)} +50% bônus → ${formatCurrencyBRL(totalAccum)}/mês · correção ${correctionRate.toFixed(2)}%/mês no saldo próprio)`}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fidelidade */}
          <div className="space-y-2.5">
            <label className="block text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
              2. Prazo de Fidelidade (Carnê 30 em 30 dias)
            </label>
            <div className="grid grid-cols-3 gap-3">
              {FIDELITY_OPTIONS.map((months) => {
                const isLockedOut =
                  lockedFidelity !== null && months !== lockedFidelity;
                return (
                  <button
                    key={months}
                    type="button"
                    disabled={isLockedOut}
                    onClick={() => {
                      if (!isLockedOut) setSelectedFidelity(months);
                    }}
                    className={`rounded-lg border py-3 text-center transition ${
                      isLockedOut
                        ? 'border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] text-[#747E7A] dark:text-[#747E7A] cursor-not-allowed opacity-70'
                        : selectedFidelity === months
                          ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white cursor-pointer'
                          : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#222725] dark:text-[#EEF2F0] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer'
                    }`}
                  >
                    <span className="font-display text-lg font-bold font-mono-num">
                      {months}
                    </span>
                    <span className="block text-[11px]">
                      {isLockedOut ? 'Bloqueado' : 'meses'}
                    </span>
                  </button>
                );
              })}
            </div>
            {lockedFidelity !== null && (
              <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300 flex items-start gap-1.5">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#047857] dark:text-[#10B981]" />
                <span>
                  Fidelidade mantida em <strong>{lockedFidelity} meses</strong>: ainda restam{' '}
                  <strong>{openCarneCount} parcela(s)</strong> em aberto
                  {remainingMaterialCount > 0
                    ? ` (com material adicionado em ${remainingMaterialCount} boleto(s))`
                    : ''}
                  . Não é possível reduzir os meses nem renovar antes de quitar o plano atual.
                </span>
              </p>
            )}
          </div>
        </div>

        {/* Dados cadastrais, PF/PJ, Consulta CNPJ e Documentação Obrigatória */}
        <div className="space-y-4 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="block text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
              3. Dados do Titular e Documentação ({selectedFidelity}x)
            </label>

            {lockedPersonType ? (
              <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-3 py-1.5 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]">
                <Lock className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                <span>
                  {lockedPersonType === 'PJ'
                    ? 'Pessoa Jurídica (CNPJ + CPF do responsável)'
                    : 'Pessoa Física (CPF)'}
                </span>
                <span className="text-[11px] font-normal text-[#4B5450] dark:text-[#BCC7C2]">
                  · Definido em Interessados
                </span>
              </div>
            ) : (
              <div className="inline-flex rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setPersonType('PF');
                    setConfirmAuthorization(false);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    personType === 'PF'
                      ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-xs'
                      : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                  }`}
                >
                  Pessoa Física (CPF)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPersonType('PJ');
                    setConfirmAuthorization(false);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    personType === 'PJ'
                      ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-xs'
                      : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                  }`}
                >
                  Pessoa Jurídica (CNPJ)
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                  Nome Completo
                </label>
                <input
                  type="text"
                  readOnly
                  tabIndex={-1}
                  value={user.name || 'Não informado'}
                  className="w-full rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-3.5 py-2.5 text-sm text-[#262B29] dark:text-[#D5DDD9] cursor-not-allowed focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                  E-mail
                </label>
                <input
                  type="email"
                  readOnly
                  tabIndex={-1}
                  value={user.email || 'Não informado'}
                  className="w-full rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-3.5 py-2.5 text-sm text-[#262B29] dark:text-[#D5DDD9] cursor-not-allowed focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                  Telefone / WhatsApp
                </label>
                <input
                  type="text"
                  readOnly
                  tabIndex={-1}
                  value={user.whatsapp || 'Não informado'}
                  className="w-full rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-3.5 py-2.5 text-sm font-mono-num text-[#262B29] dark:text-[#D5DDD9] cursor-not-allowed focus:outline-none"
                />
              </div>
            </div>
            <p className="flex items-center gap-1.5 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
              <Lock className="h-3 w-3 shrink-0 text-[#047857] dark:text-[#10B981]" />
              <span>
                Nome, e-mail, telefone e endereço foram importados do cadastro de Interessados e não podem ser alterados.
              </span>
            </p>
          </div>

          {personType === 'PF' ? (
            <div className="space-y-4 rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                      CPF do Titular *
                    </label>
                    {hasLockedCpf && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                        <Lock className="h-3 w-3" />
                        Não editável após cadastro
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    readOnly={hasLockedCpf}
                    disabled={hasLockedCpf}
                    inputMode="numeric"
                    value={cpf}
                    onChange={(e) => {
                      if (hasLockedCpf) return;
                      setCpf(formatCpf(e.target.value));
                    }}
                    placeholder="000.000.000-00"
                    className={`w-full rounded-lg border px-3.5 py-2.5 text-sm font-mono-num focus:outline-none ${
                      hasLockedCpf
                        ? 'border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] text-[#4B5450] dark:text-[#BCC7C2] cursor-not-allowed'
                        : onlyDigits(cpf).length === 0
                          ? 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] focus:border-[#161918]'
                          : isCpfValid
                            ? 'border-emerald-500 bg-[#FFFFFF] dark:bg-[#1D2220] focus:border-emerald-600'
                            : 'border-red-400 bg-[#FFFFFF] dark:bg-[#1D2220] focus:border-red-500'
                    }`}
                  />
                  {onlyDigits(cpf).length > 0 && (
                    <p
                      className={`mt-1 text-[11px] font-medium ${
                        isCpfValid ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'
                      }`}
                    >
                      {hasLockedCpf
                        ? 'CPF já cadastrado — depois de registrado, não pode ser editado.'
                        : isCpfValid
                          ? 'CPF válido pela Receita Federal.'
                          : onlyDigits(cpf).length < 11
                            ? 'Digite os 11 dígitos do CPF.'
                            : 'CPF inválido. Verifique os números digitados.'}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                    Local da Assinatura / Serviço
                  </label>
                  <div className="flex items-start gap-2 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2.5 text-xs text-[#262B29] dark:text-[#D5DDD9] min-h-[42px]">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#161918] dark:text-[#F8FAF9]" />
                    <span>{serviceAddress || 'Endereço não informado'}</span>
                  </div>
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[#262B29] dark:text-[#D5DDD9] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmAuthorization}
                  onChange={(e) => setConfirmAuthorization(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#D4DDD8] dark:border-[#353D3A] text-[#161918] dark:text-[#F8FAF9] focus:ring-[#161918] dark:focus:ring-[#10B981]"
                />
                <span>
                  Confirmo que o CPF informado pertence ao titular{' '}
                  <strong>{user.name}</strong>.
                </span>
              </label>
            </div>
          ) : (
            <div className="space-y-4 rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                    CNPJ da Empresa *
                  </label>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    value={cnpj}
                    onChange={(e) => setCnpj(formatCnpj(e.target.value))}
                    placeholder="00.000.000/0000-00"
                    className={`w-full rounded-lg border bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2.5 text-sm font-mono-num focus:outline-none ${
                      onlyDigits(cnpj).length === 0
                        ? 'border-[#D4DDD8] dark:border-[#353D3A] focus:border-[#161918]'
                        : isCnpjValid
                          ? 'border-emerald-500 focus:border-emerald-600'
                          : 'border-red-400 focus:border-red-500'
                    }`}
                  />
                  {onlyDigits(cnpj).length > 0 && (
                    <p
                      className={`mt-1 text-[11px] font-medium ${
                        isCnpjValid ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'
                      }`}
                    >
                      {isCnpjValid
                        ? 'CNPJ matematicamente válido.'
                        : onlyDigits(cnpj).length < 14
                          ? 'Digite os 14 dígitos do CNPJ.'
                          : 'CNPJ inválido. Verifique os números digitados.'}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                      CPF do Responsável / Solicitante *
                    </label>
                    {hasLockedCpf && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                        <Lock className="h-3 w-3" />
                        Não editável
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    readOnly={hasLockedCpf}
                    disabled={hasLockedCpf}
                    inputMode="numeric"
                    value={cpf}
                    onChange={(e) => {
                      if (hasLockedCpf) return;
                      setCpf(formatCpf(e.target.value));
                    }}
                    placeholder="000.000.000-00"
                    className={`w-full rounded-lg border px-3.5 py-2.5 text-sm font-mono-num focus:outline-none ${
                      hasLockedCpf
                        ? 'border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] text-[#4B5450] dark:text-[#BCC7C2] cursor-not-allowed'
                        : onlyDigits(cpf).length === 0
                          ? 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] focus:border-[#161918]'
                          : isCpfValid
                            ? 'border-emerald-500 bg-[#FFFFFF] dark:bg-[#1D2220] focus:border-emerald-600'
                            : 'border-red-400 bg-[#FFFFFF] dark:bg-[#1D2220] focus:border-red-500'
                    }`}
                  />
                  {onlyDigits(cpf).length > 0 && (
                    <p
                      className={`mt-1 text-[11px] font-medium ${
                        isCpfValid ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'
                      }`}
                    >
                      {hasLockedCpf
                        ? 'CPF já cadastrado — não pode ser alterado.'
                        : isCpfValid
                          ? 'CPF do responsável válido.'
                          : onlyDigits(cpf).length < 11
                            ? 'Digite os 11 dígitos do CPF.'
                            : 'CPF inválido. Verifique os números digitados.'}
                    </p>
                  )}
                </div>
              </div>

              {isCnpjValid && (
                <div className="space-y-3">
                  {cnpjLoading ? (
                    <div className="flex items-center gap-2 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-3 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                      <Loader2 className="h-4 w-4 animate-spin text-[#161918] dark:text-[#F8FAF9]" />
                      <span>Consultando dados cadastrais da empresa na Receita Federal...</span>
                    </div>
                  ) : cnpjDetails ? (
                    <>
                      <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                            <Building2 className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                            Dados Cadastrais (Receita Federal)
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                              cnpjDetails.descricao_situacao_cadastral
                                .toUpperCase()
                                .includes('ATIVA')
                                ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                : 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                            }`}
                          >
                            {cnpjDetails.descricao_situacao_cadastral}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-[#262B29] dark:text-[#D5DDD9]">
                          <p>
                            <span className="text-[#5C6561] dark:text-[#9CA6A1]">Razão Social:</span>{' '}
                            <strong className="text-[#161918] dark:text-[#F8FAF9]">{cnpjDetails.razao_social}</strong>
                          </p>
                          <p>
                            <span className="text-[#5C6561] dark:text-[#9CA6A1]">Nome Fantasia:</span>{' '}
                            <strong>{cnpjDetails.nome_fantasia}</strong>
                          </p>
                        </div>
                        <p className="text-xs text-[#262B29] dark:text-[#D5DDD9]">
                          <span className="text-[#5C6561] dark:text-[#9CA6A1]">Endereço Oficial da Empresa:</span>{' '}
                          {cnpjDetails.endereco_completo}
                        </p>
                      </div>

                      <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 space-y-1.5">
                        <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                          Conferência de Responsável (QSA)
                        </p>
                        {matchesQsaPartner(user.name, cnpjDetails.qsa) ? (
                          <div className="inline-flex items-center gap-1.5 rounded bg-emerald-100 dark:bg-emerald-950/55 px-2.5 py-1 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>
                              Titular ({user.name}) encontrado no Quadro de Sócios (QSA).
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-start gap-2 rounded border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-2.5 py-2 text-xs text-amber-900 dark:text-amber-200">
                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#047857] dark:text-[#10B981]" />
                            <span>
                              O nome <strong>{user.name}</strong> não consta diretamente no Quadro de Sócios (QSA) retornado. Confirme abaixo que você possui autorização para assinar por este CNPJ.
                            </span>
                          </div>
                        )}
                      </div>
                    </>
                  ) : cnpjLookupFailed ? (
                    <div className="flex items-start gap-2 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2.5 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#747E7A] dark:text-[#747E7A]" />
                      <span>
                        Consulta automática à Receita Federal indisponível no momento (modo offline ou instabilidade temporária). Você pode prosseguir preenchendo a confirmação abaixo.
                      </span>
                    </div>
                  ) : null}
                </div>
              )}

              <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 space-y-1">
                <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                  Local da Assinatura / Execução do Serviço
                </p>
                <p className="text-xs text-[#262B29] dark:text-[#D5DDD9]">
                  {serviceAddress || 'Endereço não informado'}
                </p>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[#262B29] dark:text-[#D5DDD9] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmAuthorization}
                  onChange={(e) => setConfirmAuthorization(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#D4DDD8] dark:border-[#353D3A] text-[#161918] dark:text-[#F8FAF9] focus:ring-[#161918] dark:focus:ring-[#10B981]"
                />
                <span>
                  Declaro que o CPF informado tem autorização para assinar por este CNPJ.
                </span>
              </label>
            </div>
          )}

          {/* Fotos obrigatórias do Documento de Identidade (Frente e Verso) */}
          <div className="space-y-2.5 pt-2">
            <div>
              <label className="block text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                4. Foto do Documento de Identidade (Obrigatório — Frente e Verso) *
              </label>
              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                Tire foto na hora do RG ou CNH (Frente e Verso) usando a câmera ao vivo. Fotos do álbum/galeria não são permitidas.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Frente */}
              <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Identidade (Frente) *
                  </span>
                  {idDocumentFront && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Anexada
                    </span>
                  )}
                </div>

                {idDocumentFront ? (
                  <div className="flex items-center gap-3">
                    <IdPhotoPreview
                      src={idDocumentFront}
                      alt="Identidade Frente"
                      uploading={uploadingSide === 'front'}
                    />
                    <div className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        disabled={uploadingSide !== null}
                        onClick={() => setCameraSide('front')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] disabled:opacity-50 cursor-pointer"
                      >
                        <Camera className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9]" />
                        <span>
                          {uploadingSide === 'front' ? 'Salvando...' : 'Tirar Nova Foto'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={uploadingSide !== null}
                        onClick={() => setIdDocumentFront('')}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remover
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={uploadingSide !== null}
                    onClick={() => setCameraSide('front')}
                    className="w-full flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 text-center hover:border-[#161918] dark:hover:border-[#10B981] disabled:opacity-50 cursor-pointer transition"
                  >
                    {uploadingSide === 'front' ? (
                      <Loader2 className="h-5 w-5 animate-spin text-[#161918] dark:text-[#F8FAF9]" />
                    ) : (
                      <Camera className="h-5 w-5 text-[#161918] dark:text-[#F8FAF9]" />
                    )}
                    <span className="text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]">
                      {uploadingSide === 'front'
                        ? 'Salvando foto...'
                        : 'Tirar Foto da Frente (Câmera ao Vivo)'}
                    </span>
                  </button>
                )}
              </div>

              {/* Verso */}
              <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Identidade (Verso) *
                  </span>
                  {idDocumentBack && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Anexada
                    </span>
                  )}
                </div>

                {idDocumentBack ? (
                  <div className="flex items-center gap-3">
                    <IdPhotoPreview
                      src={idDocumentBack}
                      alt="Identidade Verso"
                      uploading={uploadingSide === 'back'}
                    />
                    <div className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        disabled={uploadingSide !== null}
                        onClick={() => setCameraSide('back')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] disabled:opacity-50 cursor-pointer"
                      >
                        <Camera className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9]" />
                        <span>
                          {uploadingSide === 'back' ? 'Salvando...' : 'Tirar Nova Foto'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={uploadingSide !== null}
                        onClick={() => setIdDocumentBack('')}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remover
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={uploadingSide !== null}
                    onClick={() => setCameraSide('back')}
                    className="w-full flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 text-center hover:border-[#161918] dark:hover:border-[#10B981] disabled:opacity-50 cursor-pointer transition"
                  >
                    {uploadingSide === 'back' ? (
                      <Loader2 className="h-5 w-5 animate-spin text-[#161918] dark:text-[#F8FAF9]" />
                    ) : (
                      <Camera className="h-5 w-5 text-[#161918] dark:text-[#F8FAF9]" />
                    )}
                    <span className="text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]">
                      {uploadingSide === 'back'
                        ? 'Salvando foto...'
                        : 'Tirar Foto do Verso (Câmera ao Vivo)'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
          {/* Status da Aprovação dos Documentos pela Administradora */}
          <div className="pt-2">
            {isDocsApprovedForAcceptance ? (
              <div className="rounded-xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 p-4 flex items-start gap-3 text-xs text-emerald-950 dark:text-emerald-100">
                <CheckCircle2 className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-emerald-900 dark:text-emerald-200">
                    Documentos Aprovados pela Administradora
                  </p>
                  <p className="mt-0.5 text-emerald-800 dark:text-emerald-300">
                    {user.documentsReviewedBy
                      ? `Aprovado por ${user.documentsReviewedBy}${user.documentsReviewedAt ? ` em ${formatDateTimeBR(user.documentsReviewedAt)}` : ''}. `
                      : ''}
                    O botão para aceitar e assinar o plano abaixo já está liberado.
                  </p>
                </div>
              </div>
            ) : docApprovalStatus === 'approved' && !photosMatchServer ? (
              <div className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 p-4 flex items-start gap-3 text-xs text-amber-950 dark:text-amber-100">
                <AlertCircle className="h-5 w-5 text-[#047857] dark:text-[#10B981] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-amber-900 dark:text-amber-200">
                    Fotos alteradas após aprovação — reenvio obrigatório
                  </p>
                  <p className="mt-0.5">
                    Você substituiu uma das fotos do documento. Clique em{' '}
                    <strong>&quot;Enviar Documentos para Aprovação&quot;</strong> para que a administradora aprove novamente antes de aceitar o plano.
                  </p>
                </div>
              </div>
            ) : docApprovalStatus === 'pending' ? (
              <div className="rounded-xl border-2 border-[#10B981] bg-amber-50 dark:bg-amber-950/35 p-4 flex items-start gap-3 text-xs text-amber-950 dark:text-amber-100">
                <Clock className="h-5 w-5 text-[#161918] dark:text-[#F8FAF9] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Documentos Enviados — Aguardando Aprovação em Planos
                  </p>
                  <p className="mt-0.5 text-[#262B29] dark:text-[#D5DDD9]">
                    {user.documentsSubmittedAt
                      ? `Enviado em ${formatDateTimeBR(user.documentsSubmittedAt)}. `
                      : ''}
                    Assim que a administradora aprovar seus documentos na aba Planos, o aceite do plano será liberado automaticamente aqui.
                  </p>
                </div>
              </div>
            ) : docApprovalStatus === 'rejected' ? (
              <div className="rounded-xl border-2 border-red-300 dark:border-red-800/60 bg-red-50 dark:bg-red-950/35 p-4 flex items-start gap-3 text-xs text-red-950 dark:text-red-200">
                <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-red-900 dark:text-red-200">
                    Documentos Recusados — Corrija e Reenvie para Aprovação
                  </p>
                  <p className="mt-0.5 text-red-800 dark:text-red-300">
                    <strong>Motivo:</strong>{' '}
                    {user.documentsRejectionReason || 'Documentos ilegíveis ou divergentes.'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4 flex items-start gap-3 text-xs text-[#262B29] dark:text-[#D5DDD9]">
                <ShieldCheck className="h-5 w-5 text-[#161918] dark:text-[#F8FAF9] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Passo Obrigatório: Enviar Documentos para Aprovação
                  </p>
                  <p className="mt-0.5">
                    Preencha seu documento, marque a confirmação e envie as fotos Frente e Verso. Após o envio, a administradora aprovará seus documentos em Planos para liberar o aceite.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-[#EEF2F0] dark:border-[#262B29]">
          <div className="flex items-start gap-2.5 text-sm text-[#262B29] dark:text-[#D5DDD9]">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#161918] dark:text-[#F8FAF9]" />
            <div>
              <p>
                {firstMonthPromo.hasDiscount ? (
                  <>
                    {nextPromoMonthIdx}ª parcela ({firstMonthPromo.badgeText}):{' '}
                    <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                      {formatCurrencyBRL(firstMonthPromo.finalPrice)}
                    </strong>{' '}
                    · Regular ({promoCfg.durationMonths + 1}º mês+):{' '}
                    <strong className="font-mono-num text-[#161918] dark:text-[#F8FAF9]">
                      {formatCurrencyBRL(chosenMonthly)}/mês
                    </strong>
                  </>
                ) : (
                  <>
                    Total mensal selecionado:{' '}
                    <strong className="font-mono-num text-[#161918] dark:text-[#F8FAF9]">
                      {formatCurrencyBRL(chosenMonthly)}/mês
                    </strong>
                  </>
                )}{' '}
                · Carnê de {selectedFidelity}x (30 em 30 dias)
              </p>
              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                As {selectedFidelity} parcelas do carnê serão geradas após aprovação dos documentos e aceite do contrato; os créditos são liberados após o pagamento da 1ª parcela.
              </p>
              {!isDocsApprovedForAcceptance ? (
                <p className="mt-1 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                  {docApprovalStatus === 'pending' && photosMatchServer
                    ? 'Aguardando aprovação dos documentos pela administradora para liberar o aceite do plano.'
                    : 'Envie os documentos válidos (CPF/CNPJ, confirmação e Identidade Frente e Verso) para aprovação da administradora antes de aceitar o plano.'}
                </p>
              ) : (
                !canSubmitPlan &&
                !submitting && (
                  <p className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    Para liberar o aceite: informe documento(s) válido(s), marque a confirmação e anexe a Identidade (Frente e Verso).
                  </p>
                )
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const draft = buildLiveDraftContract();
                if (draft) setContractModalData(draft);
              }}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-3 text-sm font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="h-4 w-4" />
              <span>Ver Contrato</span>
            </button>

            {!isDocsApprovedForAcceptance && (
              <button
                type="button"
                disabled={!canSubmitDocuments}
                onClick={() => void handleSubmitDocuments()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#161918] dark:bg-[#262B29] px-5 py-3 text-sm font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="h-4 w-4 text-[#10B981]" />
                <span>
                  {submittingDocs
                    ? 'Enviando Documentos...'
                    : docApprovalStatus === 'pending' && photosMatchServer
                      ? 'Reenviar Documentos'
                      : 'Enviar Documentos para Aprovação'}
                </span>
              </button>
            )}

            <button
              type="submit"
              disabled={!canSubmitPlan}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10B981] px-6 py-3 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>
                {submitting
                  ? 'Gerando Carnê...'
                  : !isDocsApprovedForAcceptance
                    ? 'Aceitar Plano (Aguard. Aprovação)'
                    : `Assinar e Gerar Carnê (${selectedFidelity}x)`}
              </span>
            </button>
          </div>
        </div>
      </form>

      <LiveCameraModal
        open={cameraSide !== null}
        title={
          cameraSide === 'front'
            ? 'Identidade (Frente) — Câmera ou Galeria'
            : 'Identidade (Verso) — Câmera ou Galeria'
        }
        subtitle="Tire uma foto na hora ou selecione da galeria/álbum do dispositivo. Data e hora do upload serão registradas."
        maxCount={1}
        onClose={() => setCameraSide(null)}
        onConfirm={async (files) => {
          if (!cameraSide || !files[0]) return;
          await handleIdPhotoUpload(cameraSide, files[0]);
        }}
      />
    </div>
    );
  }

  const getContractStatusBadgeClass = (status: ContractStatus) => {
    if (status === 'Assinado - Ativo') {
      return 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700/60';
    }
    if (status === 'Assinado - Pausado') {
      return 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700/60';
    }
    if (status === 'Não Assinado - Pendente') {
      return 'bg-sky-100 dark:bg-sky-950/55 text-sky-900 dark:text-sky-200 border-sky-300 dark:border-sky-800/60';
    }
    return 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] border-[#D4DDD8] dark:border-[#353D3A]';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E2E7E4] dark:border-[#262B29] pb-3">
        <button
          type="button"
          onClick={() => setActiveSubTab('plan')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer ${
            activeSubTab === 'plan'
              ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
              : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
          }`}
        >
          <ShieldCheck className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
          <span>Meu Plano</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('contracts')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer ${
            activeSubTab === 'contracts'
              ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
              : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
          }`}
        >
          <FileText className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
          <span>Meus Contratos</span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-mono-num font-bold ${
              activeSubTab === 'contracts'
                ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
            }`}
          >
            {displayedContracts.length}
          </span>
        </button>
      </div>

      {activeSubTab === 'contracts' ? (
        <div className="space-y-5">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
              Meus Contratos
            </h2>
            <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
              Histórico completo de contratos emitidos, pendentes, pausados, cancelados e ativos da sua assinatura Fabik Premium.
            </p>
          </div>

          {displayedContracts.length === 0 ? (
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-8 text-center space-y-3">
              <FileText className="mx-auto h-10 w-10 text-[#047857] dark:text-[#10B981]" />
              <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                Nenhum Contrato Gerado Ainda
              </h3>
              <p className="mx-auto max-w-md text-sm text-[#4B5450] dark:text-[#BCC7C2]">
                Assim que a Vistoria Inicial for assinada e a proposta de planos for liberada, você poderá visualizar o contrato completo e baixá-lo em PDF aqui.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {displayedContracts.map((contract) => {
                const cKey = `${contract.contractId}-${contract.createdAt}`;
                const isContractExp = expandedContractIds.has(cKey);
                if (!isContractExp) {
                  return (
                    <button
                      key={cKey}
                      type="button"
                      onClick={() => toggleSetKey(setExpandedContractIds, cKey)}
                      className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold ${getContractStatusBadgeClass(contract.status)}`}
                          >
                            {contract.status}
                          </span>
                          <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="mt-1.5 font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {contract.planLabel} · {contract.planModality}
                        </p>
                        <p className="text-[11px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1] truncate">
                          Contrato nº {contract.contractId}
                        </p>
                      </div>
                      <p className="text-xs font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {formatCurrencyBRL(contract.monthlyPrice)}/mês · {contract.fidelityMonths}m
                      </p>
                    </button>
                  );
                }
                return (
                <div
                  key={cKey}
                  className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4 shadow-sm"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleSetKey(setExpandedContractIds, cKey)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleSetKey(setExpandedContractIds, cKey);
                      }
                    }}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-4 cursor-pointer hover:opacity-85 transition"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-block rounded border px-2.5 py-0.5 text-[11px] font-bold ${getContractStatusBadgeClass(contract.status)}`}
                        >
                          {contract.status}
                        </span>
                        <span className="font-mono-num text-xs font-semibold text-[#5C6561] dark:text-[#9CA6A1]">
                          Contrato nº {contract.contractId}
                        </span>
                      </div>
                      <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {contract.planLabel} · {contract.planModality}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setContractModalData(contract);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 cursor-pointer"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>Ver Contrato</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          downloadContractPdf(contract);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Baixar PDF</span>
                      </button>
                      <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-2.5 py-1.5 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                        <ChevronUp className="h-3.5 w-3.5" />
                        Recolher
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div className="rounded-lg bg-[#F8FAF9] dark:bg-[#262B29] p-3 border border-[#EEF2F0] dark:border-[#262B29]">
                      <p className="text-[#5C6561] dark:text-[#9CA6A1]">Mensalidade & Fidelidade</p>
                      <p className="mt-0.5 font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {formatCurrencyBRL(contract.monthlyPrice)}/mês · {contract.fidelityMonths}m
                      </p>
                    </div>
                    <div className="rounded-lg bg-[#F8FAF9] dark:bg-[#262B29] p-3 border border-[#EEF2F0] dark:border-[#262B29]">
                      <p className="text-[#5C6561] dark:text-[#9CA6A1]">Titularidade</p>
                      <p className="mt-0.5 font-semibold text-[#222725] dark:text-[#EEF2F0]">
                        {contract.personType === 'PJ'
                          ? `PJ · ${contract.cnpj || 'CNPJ'}`
                          : `PF · ${contract.cpf}`}
                      </p>
                    </div>
                    <div className="rounded-lg bg-[#F8FAF9] dark:bg-[#262B29] p-3 border border-[#EEF2F0] dark:border-[#262B29]">
                      <p className="text-[#5C6561] dark:text-[#9CA6A1]">Local da Execução</p>
                      <p className="mt-0.5 font-medium text-[#222725] dark:text-[#EEF2F0] truncate" title={contract.serviceAddress}>
                        {contract.serviceAddress}
                      </p>
                    </div>
                    <div className="rounded-lg bg-[#F8FAF9] dark:bg-[#262B29] p-3 border border-[#EEF2F0] dark:border-[#262B29]">
                      <p className="text-[#5C6561] dark:text-[#9CA6A1]">
                        {contract.signedAt ? 'Assinado em' : 'Emitido em'}
                      </p>
                      <p className="mt-0.5 font-mono-num font-semibold text-[#222725] dark:text-[#EEF2F0]">
                        {formatDateBR(contract.signedAt || contract.createdAt)}
                      </p>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        mainPlanContent
      )}

      {contractModalData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-[#FFFFFF] dark:bg-[#1D2220] shadow-2xl border border-[#E2E7E4] dark:border-[#262B29]">
            <div className="flex items-center justify-between gap-3 border-b border-[#E2E7E4] dark:border-[#262B29] bg-[#161918] dark:bg-[#262B29] px-5 py-4 text-white">
              <div className="flex flex-wrap items-center gap-2.5">
                <FileText className="h-5 w-5 text-[#10B981]" />
                <div>
                  <h3 className="font-display text-base font-bold">
                    Contrato Fabik Premium — Nº {contractModalData.contractId}
                  </h3>
                  <p className="text-[11px] text-white/80">
                    {contractModalData.planLabel} ({contractModalData.planModality}) · {contractModalData.status}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setContractModalData(null)}
                className="rounded-lg p-1.5 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer"
                aria-label="Fechar visualização do contrato"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-hidden bg-[#EEF2F0] dark:bg-[#262B29] p-3 sm:p-4">
              <iframe
                title="Visualização do Contrato Fabik Premium"
                srcDoc={buildFabikContractHtml(contractModalData)}
                sandbox="allow-same-origin"
                className="h-[62vh] w-full rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-5 py-3.5">
              <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                Você pode salvar em PDF ou imprimir este documento a qualquer momento.
              </p>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setContractModalData(null)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-2 text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  onClick={() => downloadContractPdf(contractModalData)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#10B981] px-4 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>Baixar / Imprimir PDF</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
