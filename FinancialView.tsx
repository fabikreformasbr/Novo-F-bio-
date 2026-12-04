import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  FileText,
  Lock,
  Package,
  Plus,
  QrCode,
  Receipt,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Trash2,
  Unlock,
  User as UserIcon,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, gerarCarneFidelidade, gerarCobrancaPix } from '../api';
import {
  calculateMonthDiscountedPrice,
  clonePromoDiscount,
  formatCurrencyBRL,
  formatDateBR,
  PLAN_META,
} from '../constants';
import { DiscountModal } from './DiscountModal';
import { MaterialSettlementPanel } from './MaterialsView';
import {
  StaffFinancePanel,
  getMaterialNoteFinancialValue,
  getToolNoteFinancialValue,
} from './StaffFinancePanel';
import type {
  Appointment,
  DashboardBootstrap,
  EmployeeMaterialNote,
  FidelityMonths,
  GlobalPlanPricingConfig,
  InspectionSignature,
  Invoice,
  InvoiceStatus,
  MaterialCatalogItem,
  MaterialExpense,
  PlanModality,
  PlanTier,
  ToolNote,
  UserPublic,
} from '../types';

interface FinancialViewProps {
  isAdmin: boolean;
  currentUser: UserPublic;
  users: UserPublic[];
  invoices: Invoice[];
  materialExpenses: MaterialExpense[];
  onRefresh: () => Promise<void>;
}

type AdminFinTab = 'clients' | 'materials' | 'team-finance' | 'plan-config' | 'catalog';

interface EarlyCancellationSummary {
  simulate: boolean;
  paidInstallments: number;
  remainingInstallments: number;
  clientVaultBefore?: number;
  vaultAbatementForMaterials?: number;
  clientVaultRefundable: number;
  bonusVaultExpired: number;
  openMaterialRemaining: number;
  netPayableByClient?: number;
  netRefundableByCompany?: number;
}

interface PixModalState {
  invoice: Invoice;
  pixCode: string;
  amount: number;
  secondsLeft: number;
  confirmed: boolean;
  confirming: boolean;
  confirmNow: () => Promise<{ invoice: Invoice; client: UserPublic | null }>;
  cancelAutoConfirm: () => void;
}

const ALL_TIERS: PlanTier[] = ['basico', 'comfort', 'corporativo'];
const MATERIAL_CATEGORIES: string[] = [
  'Geral',
  'Elétrica',
  'Hidráulica',
  'Climatização',
  'Pintura',
  'Reparos Gerais',
  'Descartáveis de Ferramentas',
];

const TIER_RANK: Record<PlanTier, number> = {
  basico: 1,
  comfort: 2,
  corporativo: 3,
};

function renderSignaturePreview(sig?: InspectionSignature | null, label?: string) {
  if (!sig) return null;
  return (
    <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-2.5">
      {label && (
        <p className="text-[10px] font-bold uppercase tracking-wide text-[#5C6561] dark:text-[#9CA6A1] mb-1">
          {label}
        </p>
      )}
      {sig.mode === 'draw' ? (
        <img
          src={sig.data}
          alt={sig.signerName}
          className="h-12 w-auto max-w-full object-contain bg-[#FFFFFF] dark:bg-[#1D2220] rounded border border-[#E2E7E4] dark:border-[#262B29] px-2"
        />
      ) : (
        <p className="font-serif italic text-base text-[#161918] dark:text-[#F8FAF9] bg-[#FFFFFF] dark:bg-[#1D2220] rounded border border-[#E2E7E4] dark:border-[#262B29] px-2.5 py-1">
          {sig.data}
        </p>
      )}
      <p className="mt-1 text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
        {sig.signerName} · {formatDateBR(sig.signedAt)}
      </p>
    </div>
  );
}

export const FinancialView: React.FC<FinancialViewProps> = ({
  isAdmin,
  currentUser,
  users,
  invoices,
  materialExpenses,
  onRefresh,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [expandedInvoiceIds, setExpandedInvoiceIds] = useState<Set<string>>(() => new Set());
  const [expandedMaterialIds, setExpandedMaterialIds] = useState<Set<string>>(() => new Set());
  const [expandedServiceIds, setExpandedServiceIds] = useState<Set<string>>(() => new Set());
  const [expandedVaultTxIds, setExpandedVaultTxIds] = useState<Set<string>>(() => new Set());
  const [expandedPlanTiers, setExpandedPlanTiers] = useState<Set<PlanTier>>(() => new Set());
  const [expandedCatalogIds, setExpandedCatalogIds] = useState<Set<string>>(() => new Set());

  const toggleId = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const togglePlanTier = (tier: PlanTier) => {
    setExpandedPlanTiers((prev) => {
      const next = new Set(prev);
      if (next.has(tier)) next.delete(tier);
      else next.add(tier);
      return next;
    });
  };

  // Extended bootstrap state (appointments, materialCatalog, materialCategories, planPricingConfig, equipe)
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [materialCatalog, setMaterialCatalog] = useState<MaterialCatalogItem[]>([]);
  const [materialCategories, setMaterialCategories] = useState<string[]>(MATERIAL_CATEGORIES);
  const [planPricingConfig, setPlanPricingConfig] = useState<GlobalPlanPricingConfig | null>(null);
  const [employees, setEmployees] = useState<UserPublic[]>([]);
  const [toolNotes, setToolNotes] = useState<ToolNote[]>([]);
  const [employeeMaterialNotes, setEmployeeMaterialNotes] = useState<EmployeeMaterialNote[]>([]);

  const loadExtendedBootstrap = useCallback(async () => {
    try {
      const boot = await apiFetch<DashboardBootstrap>('/api/bootstrap');
      setAppointments(boot.appointments || []);
      setMaterialCatalog(boot.materialCatalog || []);
      setEmployees(boot.employees || []);
      setToolNotes(boot.toolNotes || []);
      setEmployeeMaterialNotes(boot.employeeMaterialNotes || []);
      if (boot.materialCategories && boot.materialCategories.length > 0) {
        setMaterialCategories(boot.materialCategories);
      }
      if (boot.planPricingConfig) {
        setPlanPricingConfig(boot.planPricingConfig);
      }
    } catch {
      // Ignora erro silenciosamente caso sessão expire
    }
  }, []);

  useEffect(() => {
    void loadExtendedBootstrap();
  }, [loadExtendedBootstrap, users, invoices, materialExpenses, currentUser]);

  // Client-only state
  const [clientVaultFilter, setClientVaultFilter] = useState<'all' | 'client' | 'bonus'>('all');
  const [redeemingVault, setRedeemingVault] = useState(false);

  // Pix modal state & timer cleanup
  const [pixModal, setPixModal] = useState<PixModalState | null>(null);
  const pixCountdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pixCancelRef = useRef<(() => void) | null>(null);

  const closePixModal = useCallback(() => {
    if (pixCountdownRef.current) {
      clearInterval(pixCountdownRef.current);
      pixCountdownRef.current = null;
    }
    if (pixCancelRef.current) {
      pixCancelRef.current();
      pixCancelRef.current = null;
    }
    setPixModal(null);
    setCopiedPix(false);
  }, []);

  useEffect(() => {
    return () => {
      if (pixCountdownRef.current) clearInterval(pixCountdownRef.current);
      if (pixCancelRef.current) pixCancelRef.current();
    };
  }, []);

  // Admin navigation & client selection
  const clientUsers = useMemo(
    () => users.filter((u) => u.role === 'client'),
    [users],
  );
  const activeClients = useMemo(
    () => clientUsers.filter((u) => u.status === 'Assinante Ativo'),
    [clientUsers],
  );
  const [adminTab, setAdminTab] = useState<AdminFinTab>('clients');
  const [selectedClientId, setSelectedClientId] = useState<string>(
    activeClients[0]?.id || clientUsers[0]?.id || '',
  );
  const [clientSearch, setClientSearch] = useState('');
  const [adminVaultFilter, setAdminVaultFilter] = useState<'all' | 'client' | 'bonus'>('all');

  useEffect(() => {
    if (clientUsers.length > 0 && !clientUsers.some((u) => u.id === selectedClientId)) {
      setSelectedClientId(activeClients[0]?.id || clientUsers[0].id);
    }
  }, [clientUsers, activeClients, selectedClientId]);

  const selectedClient = useMemo(
    () => clientUsers.find((u) => u.id === selectedClientId) || null,
    [clientUsers, selectedClientId],
  );

  // Admin: Inline due-date editor
  const [editingDueId, setEditingDueId] = useState<string | null>(null);
  const [editingDueValue, setEditingDueValue] = useState<string>('');
  const [savingDue, setSavingDue] = useState(false);

  // Admin: Plan Action Modal (Renovar / Upgrade / Downgrade)
  const [planActionModal, setPlanActionModal] = useState<'renew' | 'upgrade' | 'downgrade' | null>(null);
  const [actionTier, setActionTier] = useState<PlanTier>('comfort');
  const [actionModality, setActionModality] = useState<PlanModality>('Plus Cashback');
  const [actionFidelity, setActionFidelity] = useState<FidelityMonths>(12);
  const [savingPlanAction, setSavingPlanAction] = useState(false);

  // Admin: Early Cancellation Simulation / Processing
  const [cancelSim, setCancelSim] = useState<EarlyCancellationSummary | null>(null);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [processingCancel, setProcessingCancel] = useState(false);
  const [generatingCarne, setGeneratingCarne] = useState(false);

  // Admin: Discount Modal (Por N meses ou Parcela Específica)
  const [discountModalState, setDiscountModalState] = useState<{
    client: UserPublic;
    invoiceId?: string;
    scope?: 'multi_months' | 'single_invoice';
  } | null>(null);

  // Admin: Manual Material Expense Form
  const [matClientId, setMatClientId] = useState<string>(
    activeClients[0]?.id || clientUsers[0]?.id || '',
  );
  const [matDescription, setMatDescription] = useState('');
  const [matTotal, setMatTotal] = useState<string>('');
  const [matInstallments, setMatInstallments] = useState<number>(1);
  const [matAllowExtra, setMatAllowExtra] = useState(false);
  const [savingMat, setSavingMat] = useState(false);

  useEffect(() => {
    if (clientUsers.length > 0 && !clientUsers.some((u) => u.id === matClientId)) {
      setMatClientId(activeClients[0]?.id || clientUsers[0].id);
    }
  }, [clientUsers, activeClients, matClientId]);

  // Admin: Invoice Form
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [invClientId, setInvClientId] = useState<string>(
    activeClients[0]?.id || clientUsers[0]?.id || '',
  );
  const [invRefMonth, setInvRefMonth] = useState(() =>
    new Date().toISOString().slice(0, 7),
  );
  const [invDescription, setInvDescription] = useState('Mensalidade Fabik Premium');
  const [invBaseMonthly, setInvBaseMonthly] = useState<number>(
    activeClients[0]?.monthlyPrice || 0,
  );
  const [invExtraMaterial, setInvExtraMaterial] = useState<number>(0);
  const [invDueDate, setInvDueDate] = useState(() => {
    const d = new Date();
    d.setDate(28);
    return d.toISOString().slice(0, 10);
  });
  const [invBarcode, setInvBarcode] = useState('');
  const [invLink, setInvLink] = useState('');
  const [invApplyPromo, setInvApplyPromo] = useState(false);
  const [savingInv, setSavingInv] = useState(false);

  // Admin: Plan Config Editor
  const [draftConfig, setDraftConfig] = useState<GlobalPlanPricingConfig | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => {
    if (planPricingConfig) {
      setDraftConfig(JSON.parse(JSON.stringify(planPricingConfig)) as GlobalPlanPricingConfig);
    }
  }, [planPricingConfig]);

  // Admin: Material Catalog Form
  const [newMatName, setNewMatName] = useState('');
  const [newMatUnit, setNewMatUnit] = useState('un');
  const [newMatPrice, setNewMatPrice] = useState('');
  const [newMatCategory, setNewMatCategory] = useState<string>('Geral');
  const [savingCatalog, setSavingCatalog] = useState(false);

  const getTierName = useCallback(
    (tier: PlanTier | null | undefined): string => {
      if (!tier) return 'Sem Plano';
      return planPricingConfig?.tiers?.[tier]?.name || PLAN_META[tier].label;
    },
    [planPricingConfig],
  );

  const getOpenCarneCount = useCallback(
    (clientId: string): number => {
      const carne = invoices.filter(
        (i) => i.clientId === clientId && i.isCarneInstallment && !i.isAvulsoMaterial,
      );
      const list =
        carne.length > 0
          ? carne
          : invoices.filter((i) => i.clientId === clientId && !i.isAvulsoMaterial);
      return list.filter((i) => i.status !== 'Pago').length;
    },
    [invoices],
  );

  const getClientRedemptionStatus = useCallback(
    (user: UserPublic) => {
      const fidelityRequired = user.fidelityMonths ?? 0;
      if (!fidelityRequired || user.planModality !== 'Plus Cashback') {
        return {
          unlocked: false,
          paidCount: 0,
          totalRequired: fidelityRequired,
          reason: 'Disponível apenas para planos Plus Cashback.',
        };
      }
      const allCarne = invoices
        .filter((i) => i.clientId === user.id && !i.isAvulsoMaterial)
        .sort(
          (a, b) =>
            (a.installmentNumber ?? 0) - (b.installmentNumber ?? 0) ||
            a.dueDate.localeCompare(b.dueDate),
        );
      const strictCarne = allCarne.filter((i) => i.isCarneInstallment);
      const relevant = strictCarne.length > 0 ? strictCarne : allCarne;
      const totalRequired = Math.max(fidelityRequired, relevant.length);
      const paidCount = relevant.filter((i) => i.status === 'Pago').length;
      const lastInst = relevant[relevant.length - 1];
      const allPaid =
        relevant.length >= fidelityRequired &&
        relevant.every((i) => i.status === 'Pago') &&
        lastInst?.status === 'Pago';
      const clientVault = Number(user.clientVaultBalance ?? 0);

      if (!allPaid) {
        return {
          unlocked: false,
          paidCount,
          totalRequired,
          reason: `Travado durante a fidelidade (${paidCount}/${totalRequired} parcelas pagas). Libera após quitar a última parcela.`,
        };
      }
      if (clientVault <= 0) {
        return {
          unlocked: false,
          paidCount,
          totalRequired,
          reason: 'Fidelidade concluída, sem saldo restante no Cofre do Cliente.',
        };
      }
      return {
        unlocked: true,
        paidCount,
        totalRequired,
        reason: 'Última parcela paga! Cofre do Cliente liberado para resgate.',
      };
    },
    [invoices],
  );

  const getPendingClientPromo = (client?: UserPublic | null) => {
    if (!client || !client.promoDiscountConfig || client.monthlyPrice <= 0) return null;
    const promo = clonePromoDiscount(client.promoDiscountConfig);
    const applied =
      client.promoInvoicesAppliedCount ?? (client.firstMonthDiscountApplied ? 1 : 0);
    const nextIdx = applied + 1;
    if (nextIdx > promo.durationMonths) return null;
    const calc = calculateMonthDiscountedPrice(client.monthlyPrice, nextIdx, promo);
    if (!calc.hasDiscount) return null;
    return { nextIdx, promo, calc };
  };

  // Manual material deduction preview (1st Client Vault -> 2nd Bonus Vault -> 3rd Remaining)
  const selectedMatClient = users.find((u) => u.id === matClientId) || null;
  const parsedMatTotal = Number(matTotal) || 0;
  const matClientVaultAvail = selectedMatClient
    ? Number(selectedMatClient.clientVaultBalance ?? selectedMatClient.cashbackBalance ?? 0)
    : 0;
  const matBonusVaultAvail = selectedMatClient
    ? Number(selectedMatClient.bonusVaultBalance ?? 0)
    : 0;
  const previewClientDeducted =
    parsedMatTotal > 0 ? Math.min(matClientVaultAvail, parsedMatTotal) : 0;
  const previewAfterClient = Math.max(0, parsedMatTotal - previewClientDeducted);
  const previewBonusDeducted =
    previewAfterClient > 0 ? Math.min(matBonusVaultAvail, previewAfterClient) : 0;
  const previewDeducted = Number((previewClientDeducted + previewBonusDeducted).toFixed(2));
  const previewRemaining = Number(Math.max(0, parsedMatTotal - previewDeducted).toFixed(2));
  const matOpenCarneCount = selectedMatClient ? getOpenCarneCount(selectedMatClient.id) : 0;
  const maxDefaultMatInstallments =
    matOpenCarneCount > 0 ? matOpenCarneCount : (selectedMatClient?.fidelityMonths ?? 6);
  const effectiveMaxMatInstallments = matAllowExtra ? 24 : Math.max(1, maxDefaultMatInstallments);

  const pendingMaterialQueue = useMemo(
    () =>
      materialExpenses.filter(
        (m) =>
          m.status === 'Aguardando Escolha do Admin' ||
          m.status === 'Aguardando Parcelamento',
      ),
    [materialExpenses],
  );

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clientUsers;
    return clientUsers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (c.documentNumber || '').toLowerCase().includes(q),
    );
  }, [clientUsers, clientSearch]);

  const selectedClientInvoices = useMemo(() => {
    if (!selectedClient) return [];
    return invoices
      .filter((i) => i.clientId === selectedClient.id)
      .sort(
        (a, b) =>
          a.dueDate.localeCompare(b.dueDate) ||
          (a.installmentNumber ?? 0) - (b.installmentNumber ?? 0),
      );
  }, [invoices, selectedClient]);

  const selectedClientServices = useMemo(() => {
    if (!selectedClient) return [];
    return appointments
      .filter((a) => a.clientId === selectedClient.id && a.status === 'Concluído')
      .sort((a, b) => (b.completedAt || b.date).localeCompare(a.completedAt || a.date));
  }, [appointments, selectedClient]);

  const handleCopyBarcode = async (inv: Invoice) => {
    try {
      await navigator.clipboard.writeText(inv.barcode);
      setCopiedId(inv.id);
      setTimeout(() => setCopiedId((prev) => (prev === inv.id ? null : prev)), 2500);
    } catch {
      setError('Não foi possível copiar automaticamente. Selecione o código manualmente.');
    }
  };

  const handleStartPixPayment = async (inv: Invoice, owner?: UserPublic | null) => {
    closePixModal();
    setError(null);
    setFeedback(null);
    const targetOwner = owner || users.find((u) => u.id === inv.clientId) || currentUser;

    try {
      const res = await gerarCobrancaPix(
        inv.id,
        {
          clientId: targetOwner.id,
          name: targetOwner.name,
          email: targetOwner.email,
          documentNumber: targetOwner.documentNumber,
        },
        inv.totalAmount,
        {
          delayMs: 5000,
          onConfirmed: async () => {
            if (pixCountdownRef.current) {
              clearInterval(pixCountdownRef.current);
              pixCountdownRef.current = null;
            }
            setPixModal((prev) =>
              prev ? { ...prev, secondsLeft: 0, confirmed: true, confirming: false } : null,
            );
            await onRefresh();
            setFeedback(
              `Pix de ${formatCurrencyBRL(inv.totalAmount)} confirmado! Fatura ${inv.referenceMonth} marcada como Paga.`,
            );
          },
        },
      );

      pixCancelRef.current = res.cancelAutoConfirm;
      setPixModal({
        invoice: res.invoice,
        pixCode: res.pixCode,
        amount: res.amount,
        secondsLeft: 5,
        confirmed: false,
        confirming: false,
        confirmNow: res.confirmNow,
        cancelAutoConfirm: res.cancelAutoConfirm,
      });

      pixCountdownRef.current = setInterval(() => {
        setPixModal((prev) => {
          if (!prev || prev.confirmed) return prev;
          const nextSec = Math.max(0, prev.secondsLeft - 1);
          return { ...prev, secondsLeft: nextSec };
        });
      }, 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao gerar Pix Copia e Cola.');
    }
  };

  const handleConfirmPixNow = async () => {
    if (!pixModal || pixModal.confirmed || pixModal.confirming) return;
    pixModal.cancelAutoConfirm();
    if (pixCountdownRef.current) {
      clearInterval(pixCountdownRef.current);
      pixCountdownRef.current = null;
    }
    setPixModal((prev) => (prev ? { ...prev, confirming: true } : null));
    try {
      await pixModal.confirmNow();
      setPixModal((prev) =>
        prev ? { ...prev, secondsLeft: 0, confirmed: true, confirming: false } : null,
      );
      await onRefresh();
      setFeedback(
        `Pix de ${formatCurrencyBRL(pixModal.amount)} compensado com sucesso!`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao confirmar Pix.');
      setPixModal((prev) => (prev ? { ...prev, confirming: false } : null));
    }
  };

  const handleClientRedeemVault = async () => {
    setError(null);
    setFeedback(null);
    setRedeemingVault(true);
    try {
      const res = await apiFetch<{
        redeemedAmount: number;
        expiredBonusAmount: number;
      }>('/api/client/redeem-vault', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      await onRefresh();
      setFeedback(
        `Resgate solicitado com sucesso! Cofre do Cliente devolvido: ${formatCurrencyBRL(res.redeemedAmount)}. Bônus 50% não utilizado expirado: ${formatCurrencyBRL(res.expiredBonusAmount)}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível solicitar o resgate.');
    } finally {
      setRedeemingVault(false);
    }
  };

  const handleRegisterMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSavingMat(true);
    try {
      const res = await apiFetch<{ expense: MaterialExpense }>(
        '/api/admin/material-expenses',
        {
          method: 'POST',
          body: JSON.stringify({
            clientId: matClientId,
            description: matDescription,
            totalAmount: parsedMatTotal,
            installments: matInstallments,
            allowExtraInstallments: matAllowExtra,
          }),
        },
      );
      await onRefresh();
      setMatDescription('');
      setMatTotal('');
      setMatInstallments(1);
      setMatAllowExtra(false);
      setFeedback(
        res.expense.remainingAmount > 0
          ? `Material registrado! 1º Cofre do Cliente: -${formatCurrencyBRL(res.expense.clientVaultDeducted ?? 0)} · 2º Cofre Bônus: -${formatCurrencyBRL(res.expense.bonusVaultDeducted ?? 0)}. Diferença de ${formatCurrencyBRL(res.expense.remainingAmount)} lançada em ${res.expense.installments}x de ${formatCurrencyBRL(res.expense.installmentAmount)}.`
          : `Material coberto integralmente pelos cofres (Cofre Cliente: ${formatCurrencyBRL(res.expense.clientVaultDeducted ?? 0)} · Cofre Bônus: ${formatCurrencyBRL(res.expense.bonusVaultDeducted ?? 0)}).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar material.');
    } finally {
      setSavingMat(false);
    }
  };

  const handleOpenInvoiceModal = (client?: UserPublic, extraAmount = 0, extraDesc = '') => {
    const target = client || activeClients[0] || clientUsers[0];
    if (target) {
      setInvClientId(target.id);
      const pendingPromo = getPendingClientPromo(target);
      if (pendingPromo) {
        setInvApplyPromo(true);
        setInvBaseMonthly(pendingPromo.calc.finalPrice);
        setInvDescription(
          extraDesc
            ? `${pendingPromo.nextIdx}º Mês (${pendingPromo.calc.badgeText}) · ${getTierName(target.planTier)} + ${extraDesc}`
            : `${pendingPromo.nextIdx}º Mês (${pendingPromo.calc.badgeText}) — Mensalidade ${getTierName(target.planTier)} (${target.planModality || 'Standard'})`,
        );
      } else {
        setInvApplyPromo(false);
        setInvBaseMonthly(target.monthlyPrice || 0);
        setInvDescription(
          extraDesc
            ? `Mensalidade ${getTierName(target.planTier)} + ${extraDesc}`
            : `Mensalidade ${getTierName(target.planTier)} (${target.planModality || 'Standard'})`,
        );
      }
    } else {
      setInvApplyPromo(false);
    }
    setInvExtraMaterial(extraAmount);
    setInvBarcode('');
    setInvLink('');
    setError(null);
    setShowInvoiceModal(true);
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavingInv(true);
    try {
      await apiFetch('/api/admin/invoices', {
        method: 'POST',
        body: JSON.stringify({
          clientId: invClientId,
          referenceMonth: invRefMonth,
          description: invDescription,
          baseMonthly: invBaseMonthly,
          extraMaterialAmount: invExtraMaterial,
          applyPromoDiscount: invApplyPromo,
          dueDate: invDueDate,
          barcode: invBarcode,
          paymentLink: invLink,
        }),
      });
      await onRefresh();
      setShowInvoiceModal(false);
      setFeedback('Fatura / boleto mensal lançado e notificado ao cliente.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao lançar fatura.');
    } finally {
      setSavingInv(false);
    }
  };

  const handleInvoiceStatus = async (inv: Invoice, status: InvoiceStatus) => {
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/invoices/${inv.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await onRefresh();
      if (status === 'Pago') {
        setFeedback(
          `Pagamento de ${inv.clientName} confirmado! Aporte + bônus (se Plus Cashback) creditados nos cofres e ciclo de créditos atualizado (sem acúmulo).`,
        );
      } else {
        setFeedback(`Status da fatura atualizado para ${status}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar status da fatura.');
    }
  };

  const handleSaveDueDate = async (inv: Invoice) => {
    if (!editingDueValue) return;
    setError(null);
    setFeedback(null);
    setSavingDue(true);
    try {
      await apiFetch(`/api/admin/invoices/${inv.id}/due-date`, {
        method: 'PATCH',
        body: JSON.stringify({ dueDate: editingDueValue }),
      });
      setEditingDueId(null);
      await onRefresh();
      setFeedback(`Data de vencimento atualizada para ${formatDateBR(editingDueValue)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao editar vencimento.');
    } finally {
      setSavingDue(false);
    }
  };

  const openPlanAction = (action: 'renew' | 'upgrade' | 'downgrade') => {
    if (!selectedClient) return;
    const currentTier = selectedClient.planTier ?? 'comfort';
    setActionTier(currentTier);
    setActionModality(selectedClient.planModality ?? 'Standard');
    setActionFidelity(selectedClient.fidelityMonths ?? 12);
    setPlanActionModal(action);
    setError(null);
  };

  const handleSubmitPlanAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient || !planActionModal) return;
    setError(null);
    setFeedback(null);
    setSavingPlanAction(true);
    try {
      await apiFetch(`/api/admin/clients/${selectedClient.id}/plan-action`, {
        method: 'POST',
        body: JSON.stringify({
          action: planActionModal,
          planTier: actionTier,
          planModality: actionModality,
          fidelityMonths: actionFidelity,
        }),
      });
      setPlanActionModal(null);
      await onRefresh();
      setFeedback(
        planActionModal === 'renew'
          ? `Fidelidade de ${selectedClient.name} renovada por ${actionFidelity} meses!`
          : planActionModal === 'upgrade'
            ? `Upgrade de ${selectedClient.name} para ${getTierName(actionTier)} (${actionModality}) aplicado!`
            : `Downgrade de ${selectedClient.name} aplicado! Valores do Plus Cashback preservados conforme regra.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar plano do cliente.');
    } finally {
      setSavingPlanAction(false);
    }
  };

  const handleGenerateCarne = async (replaceOpenCarne: boolean) => {
    if (!selectedClient) return;
    setError(null);
    setFeedback(null);
    setGeneratingCarne(true);
    try {
      const res = await gerarCarneFidelidade(
        {
          clientId: selectedClient.id,
          name: selectedClient.name,
          email: selectedClient.email,
          documentNumber: selectedClient.documentNumber,
        },
        {
          tier: selectedClient.planTier ?? 'comfort',
          modality: selectedClient.planModality ?? 'Standard',
          fidelityMonths: selectedClient.fidelityMonths ?? 12,
          monthlyPrice: selectedClient.monthlyPrice || undefined,
          replaceOpenCarne,
          applyPromo: false,
        },
      );
      await onRefresh();
      setFeedback(
        `Carnê com ${res.invoices.length} parcela(s) gerado para ${selectedClient.name}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao gerar carnê.');
    } finally {
      setGeneratingCarne(false);
    }
  };

  const handleOpenEarlyCancellation = async () => {
    if (!selectedClient) return;
    setError(null);
    try {
      const sim = await apiFetch<EarlyCancellationSummary>(
        `/api/admin/clients/${selectedClient.id}/early-cancellation`,
        {
          method: 'POST',
          body: JSON.stringify({ simulate: true }),
        },
      );
      setCancelSim(sim);
      setCancelModalOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao simular cancelamento.');
    }
  };

  const handleConfirmEarlyCancellation = async () => {
    if (!selectedClient) return;
    setError(null);
    setProcessingCancel(true);
    try {
      const res = await apiFetch<EarlyCancellationSummary>(
        `/api/admin/clients/${selectedClient.id}/early-cancellation`,
        {
          method: 'POST',
          body: JSON.stringify({ simulate: false }),
        },
      );
      setCancelModalOpen(false);
      setCancelSim(null);
      await onRefresh();
      const netPayable = res.netPayableByClient ?? Math.max(0, res.openMaterialRemaining);
      const netRefund = res.netRefundableByCompany ?? res.clientVaultRefundable;
      const abated = res.vaultAbatementForMaterials ?? 0;
      setFeedback(
        `Cancelamento processado para ${selectedClient.name}. Encontro de Contas: Abatimento 1º Cofre em Materiais: ${formatCurrencyBRL(abated)} · Saldo Final Líquido: ${
          netPayable > 0
            ? `${formatCurrencyBRL(netPayable)} a pagar pelo cliente`
            : `${formatCurrencyBRL(netRefund)} a devolver pela empresa`
        } · 2º Cofre Bônus +50% estornado: ${formatCurrencyBRL(res.bonusVaultExpired)}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao processar cancelamento.');
    } finally {
      setProcessingCancel(false);
    }
  };

  const handleSavePlanConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftConfig) return;
    setError(null);
    setFeedback(null);
    setSavingConfig(true);
    try {
      const saved = await apiFetch<GlobalPlanPricingConfig>('/api/admin/plan-pricing', {
        method: 'PUT',
        body: JSON.stringify({
          tiers: draftConfig.tiers,
          clientVaultMonthlyCorrectionRate: draftConfig.clientVaultMonthlyCorrectionRate ?? 1.0,
          supportWhatsapp: draftConfig.supportWhatsapp,
          supportPhone: draftConfig.supportPhone,
        }),
      });
      setPlanPricingConfig(saved);
      await onRefresh();
      setFeedback('Configurações de planos, créditos, Plus Cashback e correção (%) salvas!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar configuração de planos.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleAddMaterialCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSavingCatalog(true);
    try {
      await apiFetch('/api/admin/material-catalog', {
        method: 'POST',
        body: JSON.stringify({
          name: newMatName,
          unit: newMatUnit,
          unitPrice: Number(newMatPrice),
          category: newMatCategory,
        }),
      });
      setNewMatName('');
      setNewMatPrice('');
      await loadExtendedBootstrap();
      setFeedback('Material adicionado ao catálogo para uso dos técnicos na Agenda!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar material.');
    } finally {
      setSavingCatalog(false);
    }
  };

  const handleDeleteCatalogItem = async (id: string) => {
    setError(null);
    try {
      await apiFetch(`/api/admin/material-catalog/${id}`, { method: 'DELETE' });
      await loadExtendedBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover material.');
    }
  };

  const invoiceBadgeClass = (status: InvoiceStatus) => {
    if (status === 'Pago') return 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200';
    if (status === 'Vencido') return 'bg-red-100 dark:bg-red-950/55 text-red-900 dark:text-red-200';
    return 'bg-[#10B981] text-[#161918] border border-[#059669]';
  };

  const renderVaultTransactions = (
    user: UserPublic,
    filter: 'all' | 'client' | 'bonus',
    onFilterChange: (next: 'all' | 'client' | 'bonus') => void,
  ) => {
    const list = (user.vaultTransactions ?? []).filter((tx) =>
      filter === 'all' ? true : tx.vault === filter,
    );
    return (
      <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
        <div className="border-b border-[#E2E7E4] dark:border-[#262B29] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
              Extrato Separado dos Cofres ({list.length})
            </h4>
            <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
              1º Consome Cofre do Cliente (Saldo Próprio + Correção) · 2º Consome Cofre Cashback (Bônus +50%)
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-0.5 text-xs">
            {(
              [
                ['all', 'Todos'],
                ['client', 'Cofre Cliente'],
                ['bonus', 'Cofre Bônus 50%'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => onFilterChange(k)}
                className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                  filter === k
                    ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                    : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {list.length === 0 ? (
          <div className="p-5 text-center text-xs text-[#5C6561] dark:text-[#9CA6A1]">
            Nenhuma movimentação registrada neste cofre até o momento. Os aportes e bônus entram na compensação de cada fatura como &quot;Pago&quot;.
          </div>
        ) : (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-96 overflow-y-auto">
            {list.map((tx) => {
              const isPositive = tx.amount >= 0;
              const isExpanded = expandedVaultTxIds.has(tx.id);
              if (!isExpanded) {
                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => toggleId(setExpandedVaultTxIds, tx.id)}
                    className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          tx.vault === 'client'
                            ? 'bg-[#161918]/10 text-[#161918] dark:text-[#F8FAF9]'
                            : 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                        }`}
                      >
                        {tx.vault === 'client' ? 'Cofre Cliente' : 'Cofre Bônus 50%'}
                      </span>
                      <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                    </div>
                    <p className="text-xs font-medium text-[#222725] dark:text-[#EEF2F0] line-clamp-1">
                      {tx.description}
                    </p>
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px]">
                      <span className="font-mono-num text-[#747E7A] dark:text-[#747E7A]">{formatDateBR(tx.date)}</span>
                      <span
                        className={`font-mono-num font-bold ${
                          isPositive ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {isPositive ? '+' : ''}
                        {formatCurrencyBRL(tx.amount)}
                      </span>
                    </div>
                  </button>
                );
              }
              return (
                <div
                  key={tx.id}
                  className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 space-y-2 text-xs shadow-sm"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleId(setExpandedVaultTxIds, tx.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleId(setExpandedVaultTxIds, tx.id);
                      }
                    }}
                    className="flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isPositive ? (
                        <ArrowUpCircle className="h-4 w-4 text-emerald-600 shrink-0" />
                      ) : (
                        <ArrowDownCircle className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" />
                      )}
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          tx.vault === 'client'
                            ? 'bg-[#161918]/10 text-[#161918] dark:text-[#F8FAF9]'
                            : 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                        }`}
                      >
                        {tx.vault === 'client' ? 'Cofre Cliente' : 'Cofre Bônus 50%'}
                      </span>
                      <span className="font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                        {formatDateBR(tx.date)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-mono-num font-bold ${
                          isPositive ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {isPositive ? '+' : ''}
                        {formatCurrencyBRL(tx.amount)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9]">
                        Recolher
                        <ChevronUp className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                  <p className="font-medium text-[#222725] dark:text-[#EEF2F0]">{tx.description}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderInvoiceCard = (inv: Invoice, owner?: UserPublic | null) => {
    const isExpanded = expandedInvoiceIds.has(inv.id);
    if (!isExpanded) {
      return (
        <button
          key={inv.id}
          type="button"
          onClick={() => toggleId(setExpandedInvoiceIds, inv.id)}
          className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${invoiceBadgeClass(inv.status)}`}>
                {inv.status}
              </span>
              {inv.isCarneInstallment && inv.installmentNumber ? (
                <span className="rounded bg-[#EEF2F0] dark:bg-[#262B29] px-1.5 py-0.5 text-[10px] font-mono-num font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                  {inv.installmentNumber}/{inv.totalInstallments}
                </span>
              ) : (
                <span className="text-[10px] font-mono-num font-semibold text-[#5C6561] dark:text-[#9CA6A1]">
                  {inv.referenceMonth}
                </span>
              )}
            </div>
            <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
          </div>

          <div className="min-w-0">
            <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] line-clamp-1">{inv.description}</p>
            {isAdmin && (
              <p className="text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] truncate">{inv.clientName}</p>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px]">
            <span className="text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
              Venc. {formatDateBR(inv.dueDate)}
            </span>
            <span className="font-display text-sm font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
              {formatCurrencyBRL(inv.totalAmount)}
            </span>
          </div>
        </button>
      );
    }

    return (
      <div
        key={inv.id}
        className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 sm:p-5 space-y-4 shadow-sm"
      >
        <div
          role="button"
          tabIndex={0}
          onClick={() => toggleId(setExpandedInvoiceIds, inv.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleId(setExpandedInvoiceIds, inv.id);
            }
          }}
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-2.5 cursor-pointer"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`rounded px-2 py-0.5 font-bold ${invoiceBadgeClass(inv.status)}`}>
              {inv.status}
            </span>
            <span className="font-mono-num font-semibold text-[#262B29] dark:text-[#D5DDD9]">
              Ref. {inv.referenceMonth}
            </span>
            <span className="font-bold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
              {formatCurrencyBRL(inv.totalAmount)}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]">
            Recolher
            <ChevronUp className="h-4 w-4" />
          </span>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className={`rounded px-2 py-0.5 font-bold ${invoiceBadgeClass(inv.status)}`}>
            {inv.status}
          </span>
          {inv.isCarneInstallment && inv.installmentNumber && (
            <span className="rounded bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-0.5 font-mono-num font-semibold text-[#262B29] dark:text-[#D5DDD9]">
              Parcela {inv.installmentNumber}/{inv.totalInstallments}
            </span>
          )}
          {inv.isAvulsoMaterial && (
            <span className="rounded bg-amber-100 dark:bg-amber-950/55 px-2 py-0.5 font-bold text-amber-900 dark:text-amber-200">
              Boleto Avulso (Material)
            </span>
          )}
          {(inv.isFirstMonthDiscount || inv.customDiscountLabel) && (inv.discountAmount ?? 0) > 0 && (
            <span className="rounded bg-emerald-100 dark:bg-emerald-950/55 px-2 py-0.5 font-bold text-emerald-900 dark:text-emerald-200">
              {inv.customDiscountLabel
                ? `${inv.customDiscountLabel} (-${formatCurrencyBRL(inv.discountAmount ?? 0)})`
                : `Desconto Promocional (-${formatCurrencyBRL(inv.discountAmount ?? 0)})`}
            </span>
          )}
          <span className="font-mono-num font-semibold text-[#262B29] dark:text-[#D5DDD9]">
            Ref. {inv.referenceMonth}
          </span>
          <span className="text-[#747E7A] dark:text-[#747E7A]">·</span>

          {isAdmin && editingDueId === inv.id ? (
            <span className="inline-flex items-center gap-1.5">
              <input
                type="date"
                value={editingDueValue}
                onChange={(e) => setEditingDueValue(e.target.value)}
                className="rounded border border-[#D4DDD8] dark:border-[#353D3A] px-2 py-0.5 text-xs font-mono-num"
              />
              <button
                type="button"
                disabled={savingDue}
                onClick={() => void handleSaveDueDate(inv)}
                className="rounded bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-semibold text-white cursor-pointer"
              >
                Salvar
              </button>
              <button
                type="button"
                onClick={() => setEditingDueId(null)}
                className="rounded border border-[#D4DDD8] dark:border-[#353D3A] px-2 py-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2] cursor-pointer"
              >
                Cancelar
              </button>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[#4B5450] dark:text-[#BCC7C2]">
              Vencimento: <strong className="font-mono-num">{formatDateBR(inv.dueDate)}</strong>
              {isAdmin && inv.status !== 'Pago' && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingDueId(inv.id);
                    setEditingDueValue(inv.dueDate);
                  }}
                  title="Editar data de vencimento"
                  className="ml-1 inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
                >
                  <Edit3 className="h-3 w-3" />
                  Editar
                </button>
              )}
            </span>
          )}

          {isAdmin && (
            <>
              <span className="text-[#747E7A] dark:text-[#747E7A]">·</span>
              <span className="font-semibold text-[#161918] dark:text-[#F8FAF9]">{inv.clientName}</span>
            </>
          )}
        </div>

        <p className="text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">{inv.description}</p>
        <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2] font-mono-num">
          {inv.isFirstMonthDiscount && inv.originalMonthlyPrice
            ? `Regular ${formatCurrencyBRL(inv.originalMonthlyPrice)} (-${formatCurrencyBRL(inv.discountAmount ?? 0)}) = Mensalidade ${formatCurrencyBRL(inv.baseMonthly)}`
            : `Mensalidade ${formatCurrencyBRL(inv.baseMonthly)}`}
          {inv.originalExtraMaterialAmount
            ? ` + Material ${formatCurrencyBRL(inv.originalExtraMaterialAmount)} (-${formatCurrencyBRL(inv.discountAmount ?? 0)} = ${formatCurrencyBRL(inv.extraMaterialAmount)}) = `
            : ` + Parcela de Material ${formatCurrencyBRL(inv.extraMaterialAmount)} = `}
          <strong className="text-[#161918] dark:text-[#F8FAF9]">{formatCurrencyBRL(inv.totalAmount)}</strong>
        </p>

        {inv.materialBreakdown && inv.materialBreakdown.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {inv.materialBreakdown.map((mb, idx) => (
              <span
                key={`${mb.expenseId}-${idx}`}
                className="rounded border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-2 py-0.5 text-[11px] text-amber-900 dark:text-amber-200"
              >
                {mb.description}: <strong className="font-mono-num">{formatCurrencyBRL(mb.amount)}</strong>
              </span>
            ))}
          </div>
        )}

        {inv.scheduledCashbackBreakdown && inv.scheduledCashbackBreakdown.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {inv.scheduledCashbackBreakdown.map((sc, idx) => (
              <span
                key={`${sc.expenseId}-cb-${idx}`}
                className="rounded border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-2 py-0.5 text-[11px] text-emerald-900 dark:text-emerald-200"
              >
                Desconto no Cashback futuro ({sc.installmentIndex}/{sc.totalInstallments}):{' '}
                <strong className="font-mono-num">{formatCurrencyBRL(sc.amount)}</strong> · {sc.description}
              </span>
            ))}
          </div>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <code className="rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-2.5 py-1 text-xs font-mono-num text-[#262B29] dark:text-[#D5DDD9] break-all">
            {inv.barcode}
          </code>
          <button
            type="button"
            onClick={() => void handleCopyBarcode(inv)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] whitespace-nowrap cursor-pointer"
          >
            {copiedId === inv.id ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Copiado!
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copiar Código
              </>
            )}
          </button>

          {inv.status !== 'Pago' && (
            <button
              type="button"
              onClick={() => void handleStartPixPayment(inv, owner)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap cursor-pointer"
            >
              <QrCode className="h-3.5 w-3.5 text-[#10B981]" />
              {isAdmin ? 'Pix (Simulado 5s)' : 'Pagar com Pix (5s)'}
            </button>
          )}

          <a
            href={inv.paymentLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-1.5 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] whitespace-nowrap"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Link do Boleto
          </a>
        </div>
      </div>

      <div className="flex flex-col items-start lg:items-end gap-2 shrink-0">
        <p className="font-display text-2xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
          {formatCurrencyBRL(inv.totalAmount)}
        </p>
        {inv.paidAt && (
          <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
            Pago em {formatDateBR(inv.paidAt)}
          </p>
        )}

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-1.5">
            {inv.status !== 'Pago' && (
              <button
                type="button"
                onClick={() => {
                  const targetOwner =
                    owner || users.find((u) => u.id === inv.clientId) || null;
                  if (targetOwner) {
                    setDiscountModalState({
                      client: targetOwner,
                      invoiceId: inv.id,
                      scope: 'single_invoice',
                    });
                  }
                }}
                className="inline-flex items-center gap-1 rounded border border-[#10B981] bg-amber-50 dark:bg-amber-950/35 px-2.5 py-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-amber-100 dark:hover:bg-amber-950/45 cursor-pointer"
              >
                <Tag className="h-3 w-3" />
                Dar / Alterar Desconto
              </button>
            )}
            {inv.status !== 'Pago' && (
              <button
                type="button"
                onClick={() => void handleInvoiceStatus(inv, 'Pago')}
                className="rounded border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer"
              >
                Marcar Pago
              </button>
            )}
            {inv.status !== 'Vencido' && inv.status !== 'Pago' && (
              <button
                type="button"
                onClick={() => void handleInvoiceStatus(inv, 'Vencido')}
                className="rounded border border-red-300 dark:border-red-800/60 bg-red-50 dark:bg-red-950/35 px-2.5 py-1 text-[11px] font-semibold text-red-800 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
              >
                Vencido
              </button>
            )}
            {inv.status !== 'Em Aberto' && (
              <button
                type="button"
                onClick={() => void handleInvoiceStatus(inv, 'Em Aberto')}
                className="rounded border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
              >
                Reabrir
              </button>
            )}
          </div>
        )}
          </div>
        </div>
      </div>
    );
  };

  const clientRedemption = !isAdmin ? getClientRedemptionStatus(currentUser) : null;
  const correctionRate = planPricingConfig?.clientVaultMonthlyCorrectionRate ?? 1.0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
            {isAdmin
              ? 'Financeiro, Carnê Pix e Cofres Plus Cashback'
              : 'Meus Boletos, Pix e Cofres Plus Cashback'}
          </h2>
          <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
            {isAdmin
              ? 'Gerencie clientes, carnês de fidelidade, parcelas de material, cofres separados, edição de vencimentos e regras dos planos.'
              : 'Pague por Pix ou código de barras e acompanhe seu Cofre do Cliente (com correção) e seu Cofre Cashback (Bônus +50%).'}
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => handleOpenInvoiceModal(selectedClient || undefined)}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10B981] px-4 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] shadow-sm hover:bg-[#059669] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Lançar Boleto / Fatura
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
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

      {/* ==================== CLIENTE VIEW ==================== */}
      {!isAdmin && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Cofre 1: Cofre do Cliente (Saldo Próprio + Correção) */}
            <div className="rounded-xl border border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] p-5 text-white flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#10B981]">
                    1º Cofre · Cofre do Cliente (Saldo Próprio)
                  </p>
                  <p className="mt-1 font-display text-3xl font-extrabold text-white font-mono-num">
                    {formatCurrencyBRL(currentUser.clientVaultBalance ?? 0)}
                  </p>
                  <p className="mt-1 text-xs text-white/80">
                    {currentUser.planModality === 'Plus Cashback'
                      ? `Aporte mensal: ${formatCurrencyBRL(currentUser.cashbackClientMonthlyContribution ?? 0)} + correção de ${correctionRate.toFixed(2)}%/mês (acumulado: ${formatCurrencyBRL(currentUser.clientVaultCorrectionTotal ?? 0)})`
                      : 'Disponível na modalidade Plus Cashback'}
                  </p>
                </div>
                <Wallet className="h-9 w-9 text-[#059669]/90 dark:text-[#10B981]/90 shrink-0" />
              </div>

              {currentUser.planModality === 'Plus Cashback' && clientRedemption && (
                <div className="border-t border-white/15 pt-3 space-y-2">
                  <button
                    type="button"
                    disabled={!clientRedemption.unlocked || redeemingVault}
                    onClick={() => void handleClientRedeemVault()}
                    className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                      clientRedemption.unlocked
                        ? 'bg-[#10B981] text-[#161918] border border-[#059669] hover:bg-[#059669] hover:text-[#F8FAF9] cursor-pointer'
                        : 'bg-white/10 text-white/60 cursor-not-allowed'
                    }`}
                  >
                    {clientRedemption.unlocked ? (
                      <>
                        <Unlock className="h-3.5 w-3.5" />
                        {redeemingVault ? 'Solicitando...' : 'Solicitar Resgate do Saldo Próprio'}
                      </>
                    ) : (
                      <>
                        <Lock className="h-3.5 w-3.5" />
                        Solicitar Resgate (Travado: {clientRedemption.paidCount}/{clientRedemption.totalRequired} pagas)
                      </>
                    )}
                  </button>
                  <p className="text-[11px] text-white/70">{clientRedemption.reason}</p>
                </div>
              )}
            </div>

            {/* Cofre 2: Cofre Cashback (Bônus +50% sem correção) */}
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-5 flex flex-col justify-between gap-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-900 dark:text-amber-200">
                    2º Cofre · Cofre Cashback (Bônus +50%)
                  </p>
                  <p className="mt-1 font-display text-3xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                    {formatCurrencyBRL(currentUser.bonusVaultBalance ?? 0)}
                  </p>
                  <p className="mt-1 text-xs text-amber-950/80 dark:text-amber-300">
                    {currentUser.planModality === 'Plus Cashback'
                      ? `Bônus da empresa: +${formatCurrencyBRL(currentUser.cashbackBonusMonthly ?? 0)}/mês (sem correção monetária)`
                      : 'Bônus exclusivo do subplano Plus Cashback'}
                  </p>
                </div>
                <ShieldCheck className="h-9 w-9 text-amber-700/80 dark:text-amber-300 shrink-0" />
              </div>
              <p className="text-[11px] text-amber-900/80 dark:text-amber-300 border-t border-amber-200 dark:border-amber-800/60 pt-2">
                Consumido somente após 100% do Cofre do Cliente. Saldo não utilizado expira no resgate final ou cancelamento.
              </p>
            </div>

            {/* Faturas em Aberto */}
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 flex flex-col justify-between gap-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[#5C6561] dark:text-[#9CA6A1]">Faturas em Aberto</p>
                  <p className="mt-1 font-display text-3xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                    {invoices.filter((i) => i.status !== 'Pago').length}
                  </p>
                  <p className="mt-1 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                    Créditos não acumulativos: renovam na virada do ciclo se o mês estiver Pago.
                  </p>
                </div>
                <Receipt className="h-9 w-9 text-[#BCC7C2] dark:text-[#5C6561] shrink-0" />
              </div>
              <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] border-t border-[#EEF2F0] dark:border-[#262B29] pt-2">
                Use &quot;Pagar com Pix (5s)&quot; ou copie o código de barras abaixo.
              </p>
            </div>
          </div>

          {currentUser.planModality === 'Plus Cashback' &&
            renderVaultTransactions(currentUser, clientVaultFilter, setClientVaultFilter)}

          {/* Lista de Boletos / Faturas do Cliente */}
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
            <div className="border-b border-[#E2E7E4] dark:border-[#262B29] px-5 py-4">
              <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                Boletos e Carnê de Fidelidade ({invoices.length})
              </h3>
            </div>
            {invoices.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                Nenhuma fatura lançada ainda.
              </div>
            ) : (
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {invoices.map((inv) => renderInvoiceCard(inv, currentUser))}
              </div>
            )}
          </div>

          {/* Histórico de Materiais do Cliente */}
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
            <div className="border-b border-[#E2E7E4] dark:border-[#262B29] px-5 py-4">
              <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                Histórico de Materiais, Notas Fiscais e Abatimentos nos Cofres ({materialExpenses.length})
              </h3>
            </div>
            {materialExpenses.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                Nenhum gasto de material registrado até o momento.
              </div>
            ) : (
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {materialExpenses.map((mat) => {
                  const isExpanded = expandedMaterialIds.has(mat.id);
                  if (!isExpanded) {
                    return (
                      <button
                        key={mat.id}
                        type="button"
                        onClick={() => toggleId(setExpandedMaterialIds, mat.id)}
                        className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold truncate ${
                              mat.status === 'Coberto pelo Cofre'
                                ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                : mat.status === 'Aguardando Escolha do Admin' ||
                                    mat.status === 'Aguardando Parcelamento'
                                  ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                                  : mat.status === 'Desconto Programado no Cashback'
                                    ? 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                                    : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                            }`}
                          >
                            {mat.status || 'Material'}
                          </span>
                          <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] line-clamp-1">
                            {mat.description}
                          </p>
                          {mat.receiptNumber && (
                            <p className="text-[11px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                              {mat.receiptNumber}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px]">
                          <span className="text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                            {formatDateBR(mat.createdAt)}
                          </span>
                          <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {formatCurrencyBRL(mat.totalAmount)}
                          </span>
                        </div>
                      </button>
                    );
                  }

                  return (
                    <div
                      key={mat.id}
                      className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-3 text-sm shadow-sm"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleId(setExpandedMaterialIds, mat.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleId(setExpandedMaterialIds, mat.id);
                          }
                        }}
                        className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-2.5 cursor-pointer"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">{mat.description}</p>
                          {mat.receiptNumber && (
                            <span className="rounded bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-mono-num text-[#262B29] dark:text-[#D5DDD9]">
                              {mat.receiptNumber}
                            </span>
                          )}
                          {mat.status && (
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                                mat.status === 'Coberto pelo Cofre'
                                  ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                  : mat.status === 'Aguardando Escolha do Admin' ||
                                      mat.status === 'Aguardando Parcelamento'
                                    ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                                    : mat.status === 'Desconto Programado no Cashback'
                                      ? 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                                      : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                              }`}
                            >
                              {mat.status}
                            </span>
                          )}
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                          Recolher
                          <ChevronUp className="h-4 w-4" />
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1.5 flex-1">
                          <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            {formatDateBR(mat.createdAt)} · Total:{' '}
                            <span className="font-mono-num font-semibold">
                              {formatCurrencyBRL(mat.totalAmount)}
                            </span>{' '}
                            · 1º Cofre Cliente:{' '}
                            <span className="font-mono-num text-emerald-700 dark:text-emerald-400 font-semibold">
                              -{formatCurrencyBRL(mat.clientVaultDeducted ?? mat.cashbackDeducted)}
                            </span>{' '}
                            · 2º Cofre Bônus:{' '}
                            <span className="font-mono-num text-amber-700 dark:text-amber-400 font-semibold">
                              -{formatCurrencyBRL(mat.bonusVaultDeducted ?? 0)}
                            </span>
                          </p>
                          {mat.materialsUsed && mat.materialsUsed.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {mat.materialsUsed.map((item) => (
                                <span
                                  key={`${mat.id}-${item.materialId}`}
                                  className="rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-2 py-0.5 text-[11px] text-[#262B29] dark:text-[#D5DDD9] font-mono-num"
                                >
                                  {item.quantity} {item.unit} × {item.name} ={' '}
                                  {formatCurrencyBRL(item.subtotal)}
                                </span>
                              ))}
                            </div>
                          )}
                          {mat.adminDecisionSummary && (
                            <p className="text-[11px] font-medium text-[#161918] dark:text-[#F8FAF9]">
                              {mat.adminDecisionSummary}
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          {mat.status === 'Aguardando Escolha do Admin' ||
                          mat.status === 'Aguardando Parcelamento' ? (
                            <p className="text-xs font-bold text-amber-800 dark:text-amber-300 font-mono-num">
                              {formatCurrencyBRL(mat.remainingAmount || mat.totalAmount)} (Aguardando definição do Admin)
                            </p>
                          ) : mat.status === 'Desconto Programado no Cashback' &&
                            (mat.cashbackShortfallRemaining ?? 0) > 0 ? (
                            <p className="text-xs font-bold text-amber-800 dark:text-amber-300 font-mono-num">
                              Restam {formatCurrencyBRL(mat.cashbackShortfallRemaining ?? 0)} no cashback (
                              {mat.cashbackInstallmentsPaid ?? 0}/
                              {mat.cashbackInstallmentsTotal ?? mat.installments})
                            </p>
                          ) : mat.remainingAmount > 0 ? (
                            <p className="text-xs font-bold text-amber-800 dark:text-amber-300 font-mono-num">
                              Cobrado em {mat.installments}x de{' '}
                              {formatCurrencyBRL(mat.installmentAmount)} nos boletos
                            </p>
                          ) : (
                            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              Quitado / Coberto pelos Cofres
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* ==================== ADMIN VIEW ==================== */}
      {isAdmin && (
        <>
          {/* Admin Sub-tabs */}
          <div className="flex flex-wrap gap-2 border-b border-[#E2E7E4] dark:border-[#262B29] pb-3">
            <button
              type="button"
              onClick={() => setAdminTab('clients')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                adminTab === 'clients'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                  : 'bg-[#FFFFFF] dark:bg-[#1D2220] border border-[#E2E7E4] dark:border-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
              }`}
            >
              <Users className="h-4 w-4" />
              Clientes &amp; Carnês ({clientUsers.length})
            </button>

            <button
              type="button"
              onClick={() => setAdminTab('materials')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                adminTab === 'materials'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                  : 'bg-[#FFFFFF] dark:bg-[#1D2220] border border-[#E2E7E4] dark:border-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
              }`}
            >
              <Package className="h-4 w-4" />
              Fila de Materiais &amp; Parcelamento
              {pendingMaterialQueue.length > 0 && (
                <span className="rounded-full bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-extrabold text-[#F8FAF9] border border-[#10B981]/60">
                  {pendingMaterialQueue.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setAdminTab('team-finance')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                adminTab === 'team-finance'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                  : 'bg-[#FFFFFF] dark:bg-[#1D2220] border border-[#E2E7E4] dark:border-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
              }`}
            >
              <Wallet className="h-4 w-4" />
              Financeiro Equipe (Ferramentas / Materiais)
              {toolNotes.filter(
                (t) => getToolNoteFinancialValue(t) > 0 || t.financialDecision === 'must_return',
              ).length +
                employeeMaterialNotes.filter(
                  (m) =>
                    getMaterialNoteFinancialValue(m) > 0 ||
                    m.financialDecision === 'pending_admin' ||
                    m.financialDecision === 'return_required',
                ).length >
                0 && (
                <span className="rounded-full bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-extrabold text-[#F8FAF9] border border-[#10B981]/60">
                  {toolNotes.filter(
                    (t) =>
                      getToolNoteFinancialValue(t) > 0 || t.financialDecision === 'must_return',
                  ).length +
                    employeeMaterialNotes.filter(
                      (m) =>
                        getMaterialNoteFinancialValue(m) > 0 ||
                        m.financialDecision === 'pending_admin' ||
                        m.financialDecision === 'return_required',
                    ).length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setAdminTab('plan-config')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                adminTab === 'plan-config'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                  : 'bg-[#FFFFFF] dark:bg-[#1D2220] border border-[#E2E7E4] dark:border-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
              }`}
            >
              <Settings className="h-4 w-4" />
              Configurar Planos &amp; Correção (%)
            </button>

            <button
              type="button"
              onClick={() => setAdminTab('catalog')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                adminTab === 'catalog'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                  : 'bg-[#FFFFFF] dark:bg-[#1D2220] border border-[#E2E7E4] dark:border-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
              }`}
            >
              <ClipboardCheck className="h-4 w-4" />
              Catálogo de Materiais ({materialCatalog.length})
            </button>
          </div>

          {/* TAB 1: CLIENTES & CARNÊS (Organização Completa por Cliente) */}
          {adminTab === 'clients' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* Lista de Clientes */}
              <div className="xl:col-span-4 rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                <div className="border-b border-[#E2E7E4] dark:border-[#262B29] p-4 space-y-2.5">
                  <h3 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Selecionar Cliente ({filteredClients.length})
                  </h3>
                  <input
                    type="text"
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    placeholder="Buscar por nome, e-mail ou CPF/CNPJ..."
                    className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-xs"
                  />
                </div>
                <div className="divide-y divide-[#EEF2F0] dark:divide-[#262B29] max-h-[680px] overflow-y-auto">
                  {filteredClients.map((client) => {
                    const isSelected = selectedClient?.id === client.id;
                    const openCount = invoices.filter(
                      (i) => i.clientId === client.id && i.status !== 'Pago',
                    ).length;
                    const pendingReqCount = (client.planChangeRequests ?? []).filter(
                      (r) => r.status === 'Pendente',
                    ).length;
                    const pendingMatCount = materialExpenses.filter(
                      (m) =>
                        m.clientId === client.id &&
                        (m.status === 'Aguardando Escolha do Admin' ||
                          m.status === 'Aguardando Parcelamento'),
                    ).length;

                    return (
                      <button
                        key={client.id}
                        type="button"
                        onClick={() => setSelectedClientId(client.id)}
                        className={`w-full text-left p-4 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#161918]/5 border-l-4 border-l-[#161918]'
                            : 'hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">{client.name}</p>
                            <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">{client.email}</p>
                            {client.documentNumber && (
                              <p className="text-[11px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1] mt-0.5">
                                {client.documentType || 'Doc'}: {client.documentNumber}
                              </p>
                            )}
                          </div>
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                              client.status === 'Assinante Ativo'
                                ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                : client.status === 'Cancelamento Solicitado'
                                  ? 'bg-red-100 dark:bg-red-950/55 text-red-900 dark:text-red-200'
                                  : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                            }`}
                          >
                            {client.status}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                          {client.planTier && (
                            <span className="rounded bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 font-semibold text-white">
                              {getTierName(client.planTier)} · {client.planModality}
                            </span>
                          )}
                          {openCount > 0 && (
                            <span className="rounded bg-amber-100 dark:bg-amber-950/55 px-2 py-0.5 font-semibold text-amber-900 dark:text-amber-200">
                              {openCount} aberta(s)
                            </span>
                          )}
                          {pendingReqCount > 0 && (
                            <span className="rounded bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 font-bold text-[#F8FAF9] border border-[#10B981]/60">
                              {pendingReqCount} solicitação(ões)
                            </span>
                          )}
                          {pendingMatCount > 0 && (
                            <span className="rounded bg-red-100 dark:bg-red-950/55 px-2 py-0.5 font-bold text-red-900 dark:text-red-200">
                              {pendingMatCount} mat. na fila
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Painel Detalhado do Cliente Selecionado */}
              <div className="xl:col-span-8 space-y-5">
                {!selectedClient ? (
                  <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-8 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                    Selecione um cliente na lista ao lado para visualizar cadastro, cofres, serviços e carnê completo.
                  </div>
                ) : (
                  <>
                    {/* Dados Cadastrais + Créditos + Ações de Plano */}
                    <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 space-y-5">
                      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
                        <div className="flex items-start gap-3">
                          <div className="rounded-xl bg-[#161918]/10 dark:bg-[#262B29] p-2.5 text-[#161918] dark:text-[#F8FAF9]">
                            <UserIcon className="h-6 w-6" />
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                                {selectedClient.name}
                              </h3>
                              <span className="rounded bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                                {selectedClient.status}
                              </span>
                            </div>
                            <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2] mt-0.5">
                              E-mail: <strong>{selectedClient.email}</strong> · WhatsApp:{' '}
                              <span className="font-mono-num">{selectedClient.whatsapp}</span>
                            </p>
                            <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                              {selectedClient.documentType || 'CPF/CNPJ'}:{' '}
                              <strong className="font-mono-num">
                                {selectedClient.documentNumber || 'Não informado'}
                              </strong>{' '}
                              · Endereço: {selectedClient.address}
                            </p>
                          </div>
                        </div>

                        <div className="text-left md:text-right shrink-0">
                          <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">Mensalidade Atual</p>
                          <p className="font-display text-2xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                            {formatCurrencyBRL(selectedClient.monthlyPrice)}
                          </p>
                          <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                            {selectedClient.planTier
                              ? `${getTierName(selectedClient.planTier)} · ${selectedClient.planModality} · ${selectedClient.fidelityMonths ?? 12}m`
                              : 'Sem plano ativo'}
                          </p>
                        </div>
                      </div>

                      {/* Créditos e Datas de Renovação */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3">
                          <span className="text-[#5C6561] dark:text-[#9CA6A1]">Créditos de Serviço (Não Acumulativos)</span>
                          {selectedClient.creditsActive === false ? (
                            <p className="mt-1 font-bold text-red-700 dark:text-red-400">
                              0 / {selectedClient.servicesLimitMonth} (Bloqueado — Fatura Pendente)
                            </p>
                          ) : (
                            <p className="mt-1 font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] text-sm">
                              {Math.max(
                                0,
                                selectedClient.servicesLimitMonth - selectedClient.servicesUsedMonth,
                              )}{' '}
                              / {selectedClient.servicesLimitMonth} disponíveis
                            </p>
                          )}
                          <p className="mt-0.5 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                            Emergências:{' '}
                            {selectedClient.creditsActive === false
                              ? 0
                              : Math.max(
                                  0,
                                  selectedClient.emergenciesLimitMonth -
                                    selectedClient.emergenciesUsedMonth,
                                )}{' '}
                            / {selectedClient.emergenciesLimitMonth}
                          </p>
                        </div>

                        <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3">
                          <span className="text-[#5C6561] dark:text-[#9CA6A1]">Virada do Ciclo (30 dias)</span>
                          <p className="mt-1 font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] text-sm">
                            {selectedClient.nextCycleDate
                              ? formatDateBR(selectedClient.nextCycleDate)
                              : 'A definir'}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                            Reseta apenas se o mês estiver Pago
                          </p>
                        </div>

                        <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3">
                          <span className="text-[#5C6561] dark:text-[#9CA6A1]">Término / Renovação Fidelidade</span>
                          <p className="mt-1 font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] text-sm">
                            {selectedClient.nextRenewalDate
                              ? formatDateBR(selectedClient.nextRenewalDate)
                              : 'A definir'}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                            Parcelas pagas:{' '}
                            {
                              selectedClientInvoices.filter(
                                (i) => !i.isAvulsoMaterial && i.status === 'Pago',
                              ).length
                            }
                            /{selectedClient.fidelityMonths ?? 0}
                          </p>
                        </div>
                      </div>

                      {/* Solicitações do Cliente */}
                      {(selectedClient.planChangeRequests ?? []).length > 0 && (
                        <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 space-y-2">
                          <p className="text-xs font-bold text-amber-950 dark:text-amber-100">
                            Solicitações de Alteração / Suporte enviadas pelo Cliente
                          </p>
                          {(selectedClient.planChangeRequests ?? []).map((req) => (
                            <div
                              key={req.id}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded border border-amber-200 dark:border-amber-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs"
                            >
                              <div>
                                <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  [{req.requestType}]
                                </span>{' '}
                                <span className="text-[#262B29] dark:text-[#D5DDD9]">{req.message}</span>
                              </div>
                              <span
                                className={`rounded px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                                  req.status === 'Atendido'
                                    ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                    : 'bg-[#10B981] text-[#161918] border border-[#059669]'
                                }`}
                              >
                                {req.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Ações Administrativas de Plano, Carnê e Cancelamento */}
                      {(() => {
                        const carneOnlyInv = selectedClientInvoices.filter(
                          (i) => !i.isAvulsoMaterial && i.isCarneInstallment,
                        );
                        const relevantCarneInv =
                          carneOnlyInv.length > 0
                            ? carneOnlyInv
                            : selectedClientInvoices.filter((i) => !i.isAvulsoMaterial);
                        const openCarneInvCount = relevantCarneInv.filter(
                          (i) => i.status !== 'Pago',
                        ).length;
                        return (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              disabled={openCarneInvCount > 0}
                              title={
                                openCarneInvCount > 0
                                  ? `Renovação liberada somente após quitar as ${openCarneInvCount} parcela(s) em aberto`
                                  : 'Renovar Fidelidade'
                              }
                              onClick={() => openPlanAction('renew')}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <RefreshCw className="h-3.5 w-3.5 text-[#10B981]" />
                              {openCarneInvCount > 0
                                ? `Renovar Fidelidade (restam ${openCarneInvCount}x)`
                                : 'Renovar Fidelidade'}
                            </button>
                        <button
                          type="button"
                          onClick={() => openPlanAction('upgrade')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 px-3 py-2 text-xs font-bold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer"
                        >
                          <ArrowUpCircle className="h-3.5 w-3.5" />
                          Aumentar Plano (Upgrade)
                        </button>
                        <button
                          type="button"
                          onClick={() => openPlanAction('downgrade')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-xs font-bold text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950/45 cursor-pointer"
                        >
                          <ArrowDownCircle className="h-3.5 w-3.5" />
                          Reduzir Plano (Downgrade)
                        </button>
                        <button
                          type="button"
                          disabled={generatingCarne}
                          onClick={() => void handleGenerateCarne(false)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] disabled:opacity-60 cursor-pointer"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          {generatingCarne ? 'Gerando...' : 'Gerar Carnê Completo'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleOpenEarlyCancellation()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs font-bold text-red-800 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Simular / Cancelamento Antecipado
                        </button>
                      </div>
                        );
                      })()}
                    </div>

                    {/* Dois Cofres Separados do Cliente */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded-xl border border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] p-5 text-white">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-[#10B981]">
                          1º Cofre · Cofre do Cliente (Saldo Próprio + Correção)
                        </p>
                        <p className="mt-1 font-display text-2xl font-extrabold font-mono-num">
                          {formatCurrencyBRL(selectedClient.clientVaultBalance ?? 0)}
                        </p>
                        <p className="mt-1 text-xs text-white/80">
                          Aporte mensal:{' '}
                          {formatCurrencyBRL(selectedClient.cashbackClientMonthlyContribution ?? 0)} ·
                          Correção acumulada:{' '}
                          {formatCurrencyBRL(selectedClient.clientVaultCorrectionTotal ?? 0)}
                        </p>
                      </div>

                      <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-5">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-amber-900 dark:text-amber-200">
                          2º Cofre · Cofre Cashback (Bônus +50% sem Correção)
                        </p>
                        <p className="mt-1 font-display text-2xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                          {formatCurrencyBRL(selectedClient.bonusVaultBalance ?? 0)}
                        </p>
                        <p className="mt-1 text-xs text-amber-900/80 dark:text-amber-300">
                          Bônus mensal: +{formatCurrencyBRL(selectedClient.cashbackBonusMonthly ?? 0)}/mês ·
                          Expira no cancelamento ou resgate final
                        </p>
                      </div>
                    </div>

                    {renderVaultTransactions(selectedClient, adminVaultFilter, setAdminVaultFilter)}

                    {/* Carnê Completo do Cliente */}
                    <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                      <div className="border-b border-[#E2E7E4] dark:border-[#262B29] px-5 py-4 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                            Carnê Completo e Faturas de {selectedClient.name} ({selectedClientInvoices.length})
                          </h4>
                          <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            Exibição detalhada (Mensalidade + Parcela de Material = Total), descontos por parcela/meses e Pix simulado 5s.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setDiscountModalState({
                                client: selectedClient,
                                scope: 'multi_months',
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <Tag className="h-3.5 w-3.5" />
                            Desconto em Meses / Parcelas
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenInvoiceModal(selectedClient)}
                            className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                          >
                            + Fatura Avulsa
                          </button>
                        </div>
                      </div>
                      {selectedClientInvoices.length === 0 ? (
                        <div className="p-6 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                          Nenhuma parcela ou fatura lançada para este cliente ainda. Clique em &quot;Gerar Carnê Completo&quot; acima.
                        </div>
                      ) : (
                        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {selectedClientInvoices.map((inv) =>
                            renderInvoiceCard(inv, selectedClient),
                          )}
                        </div>
                      )}
                    </div>

                    {/* Histórico de Serviços, Materiais e Assinaturas Digitais */}
                    <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                      <div className="border-b border-[#E2E7E4] dark:border-[#262B29] px-5 py-4">
                        <h4 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                          Histórico de Serviços, Materiais e Assinaturas ({selectedClientServices.length})
                        </h4>
                      </div>
                      {selectedClientServices.length === 0 ? (
                        <div className="p-6 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                          Nenhum atendimento concluído registrado para este cliente.
                        </div>
                      ) : (
                        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {selectedClientServices.map((apt) => {
                            const isExpanded = expandedServiceIds.has(apt.id);
                            if (!isExpanded) {
                              return (
                                <button
                                  key={apt.id}
                                  type="button"
                                  onClick={() => toggleId(setExpandedServiceIds, apt.id)}
                                  className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="rounded bg-emerald-100 dark:bg-emerald-950/55 px-2 py-0.5 text-[10px] font-bold text-emerald-900 dark:text-emerald-200">
                                        Concluído
                                      </span>
                                      {apt.receiptNumber && (
                                        <span className="rounded bg-[#EEF2F0] dark:bg-[#262B29] px-1.5 py-0.5 text-[10px] font-mono-num font-bold text-[#262B29] dark:text-[#D5DDD9] truncate">
                                          {apt.receiptNumber}
                                        </span>
                                      )}
                                    </div>
                                    <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                                  </div>
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] line-clamp-1">
                                    {apt.title}
                                  </p>
                                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px]">
                                    <span className="font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                                      {formatDateBR(apt.date)} {apt.time}
                                    </span>
                                    <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                                      {formatCurrencyBRL(apt.materialsTotal ?? 0)}
                                    </span>
                                  </div>
                                </button>
                              );
                            }

                            return (
                              <div
                                key={apt.id}
                                className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 sm:p-5 space-y-3 shadow-sm"
                              >
                                <div
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => toggleId(setExpandedServiceIds, apt.id)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      toggleId(setExpandedServiceIds, apt.id);
                                    }
                                  }}
                                  className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-2.5 cursor-pointer"
                                >
                                  <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <span className="rounded bg-emerald-100 dark:bg-emerald-950/55 px-2 py-0.5 font-bold text-emerald-900 dark:text-emerald-200">
                                      Concluído
                                    </span>
                                    {apt.receiptNumber && (
                                      <span className="rounded bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-0.5 font-mono-num font-bold text-[#262B29] dark:text-[#D5DDD9]">
                                        {apt.receiptNumber}
                                      </span>
                                    )}
                                    <span className="font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">
                                      {formatDateBR(apt.date)} às {apt.time}
                                    </span>
                                  </div>
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]">
                                    Recolher
                                    <ChevronUp className="h-4 w-4" />
                                  </span>
                                </div>

                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                  <div>
                                    <p className="text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">{apt.title}</p>
                                    {apt.notes && (
                                      <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2] mt-0.5">{apt.notes}</p>
                                    )}
                                  </div>
                                  <div className="text-right shrink-0">
                                    <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">Total Materiais</p>
                                    <p className="font-mono-num text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                                      {formatCurrencyBRL(apt.materialsTotal ?? 0)}
                                    </p>
                                  </div>
                                </div>

                                {apt.materialsUsed && apt.materialsUsed.length > 0 && (
                                  <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 text-xs space-y-1">
                                    <p className="font-bold text-[#262B29] dark:text-[#D5DDD9]">Materiais utilizados:</p>
                                    {apt.materialsUsed.map((mu, idx) => (
                                      <div
                                        key={`${mu.materialId}-${idx}`}
                                        className="flex justify-between text-[#4B5450] dark:text-[#BCC7C2]"
                                      >
                                        <span>
                                          {mu.quantity} {mu.unit} × {mu.name}
                                        </span>
                                        <span className="font-mono-num font-semibold">
                                          {formatCurrencyBRL(mu.subtotal)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {(apt.employeeSignature || apt.clientSignature) && (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {renderSignaturePreview(
                                      apt.employeeSignature,
                                      'Assinatura do Funcionário',
                                    )}
                                    {renderSignaturePreview(
                                      apt.clientSignature,
                                      'Assinatura do Cliente',
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: FILA DE MATERIAIS & PARCELAMENTO */}
          {adminTab === 'materials' && (
            <div className="space-y-6">
              <MaterialSettlementPanel
                materialExpenses={materialExpenses}
                users={users}
                invoices={invoices}
                onRefresh={onRefresh}
                onSuccess={setFeedback}
                onError={setError}
              />

              {/* Registro Manual de Gasto de Material */}
              <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 space-y-5">
                <div className="flex items-center gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
                  <Package className="h-5 w-5 text-[#161918] dark:text-[#F8FAF9]" />
                  <div>
                    <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                      Registrar Gasto de Material Manualmente
                    </h3>
                    <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                      Lançamento avulso pelo Administrador · Ordem dos cofres: 1º Cofre do Cliente · 2º Cofre Cashback (Bônus 50%) · 3º Parcelamento nos boletos.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleRegisterMaterial} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                        Assinante *
                      </label>
                      <select
                        value={matClientId}
                        onChange={(e) => {
                          setMatClientId(e.target.value);
                          setMatInstallments(1);
                          setMatAllowExtra(false);
                        }}
                        className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm"
                      >
                        {clientUsers.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} · Cofre Cli: {formatCurrencyBRL(u.clientVaultBalance ?? u.cashbackBalance)} · Bônus: {formatCurrencyBRL(u.bonusVaultBalance ?? 0)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                        Descrição do Material *
                      </label>
                      <input
                        type="text"
                        required
                        value={matDescription}
                        onChange={(e) => setMatDescription(e.target.value)}
                        placeholder="Ex.: Disjuntor DR + Cabos + Canaleta"
                        className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                        Valor Total do Material (R$) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={matTotal}
                        onChange={(e) => setMatTotal(e.target.value)}
                        placeholder="0,00"
                        className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num"
                      />
                    </div>
                  </div>

                  {selectedMatClient && parsedMatTotal > 0 && (
                    <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4 space-y-3 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-center">
                        <div>
                          <span className="text-[#5C6561] dark:text-[#9CA6A1]">1º Abatido Cofre do Cliente</span>
                          <p className="font-mono-num text-sm font-bold text-emerald-700 dark:text-emerald-400">
                            -{formatCurrencyBRL(previewClientDeducted)}
                          </p>
                        </div>
                        <div>
                          <span className="text-[#5C6561] dark:text-[#9CA6A1]">2º Abatido Cofre Bônus (50%)</span>
                          <p className="font-mono-num text-sm font-bold text-amber-700 dark:text-amber-400">
                            -{formatCurrencyBRL(previewBonusDeducted)}
                          </p>
                        </div>
                        <div>
                          <span className="text-[#5C6561] dark:text-[#9CA6A1]">3º Diferença p/ Cobrança</span>
                          <p className="font-mono-num text-sm font-bold text-red-700 dark:text-red-400">
                            {formatCurrencyBRL(previewRemaining)}
                          </p>
                        </div>
                        <div>
                          {previewRemaining > 0 ? (
                            <>
                              <label className="block text-[#4B5450] dark:text-[#BCC7C2] font-semibold">
                                Parcelar (até {effectiveMaxMatInstallments}x)
                              </label>
                              <select
                                value={Math.min(effectiveMaxMatInstallments, matInstallments)}
                                onChange={(e) => setMatInstallments(Number(e.target.value))}
                                className="mt-1 w-full rounded border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1 font-mono-num font-semibold"
                              >
                                {Array.from(
                                  { length: effectiveMaxMatInstallments },
                                  (_, i) => i + 1,
                                ).map((n) => (
                                  <option key={n} value={n}>
                                    {n}x de {formatCurrencyBRL(previewRemaining / n)}
                                  </option>
                                ))}
                              </select>
                            </>
                          ) : (
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              100% coberto pelos Cofres
                            </span>
                          )}
                        </div>
                      </div>

                      {previewRemaining > 0 && (
                        <label className="inline-flex items-center gap-2 font-semibold text-[#262B29] dark:text-[#D5DDD9] cursor-pointer pt-1">
                          <input
                            type="checkbox"
                            checked={matAllowExtra}
                            onChange={(e) => setMatAllowExtra(e.target.checked)}
                            className="h-4 w-4 rounded accent-[#161918] dark:accent-[#10B981]"
                          />
                          Liberar parcelamento em mais meses que as {matOpenCarneCount} parcelas restantes da fidelidade (gera boletos avulsos extras)
                        </label>
                      )}
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingMat}
                      className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer"
                    >
                      {savingMat ? 'Registrando...' : 'Registrar Material e Abater Cofres'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* TAB 3: CONFIGURAR PLANOS & CORREÇÃO (%) */}
          {adminTab === 'plan-config' && draftConfig && (
            <form onSubmit={handleSavePlanConfig} className="space-y-5">
              <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 space-y-5">
                <div className="border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
                  <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Configuração Livre dos 3 Planos, Créditos Mensais, Plus Cashback e Correção (%)
                  </h3>
                  <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1] mt-1">
                    Edite nomes, valores mensais Standard, adicional mensal Plus Cashback (+50% de bônus da empresa), créditos mensais e a taxa de correção monetária mensal (%) do Cofre do Cliente.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {ALL_TIERS.map((tier) => {
                    const rule = draftConfig.tiers[tier];
                    const bonus = Number(((rule.plusExtra || 0) * 0.5).toFixed(2));
                    const totalCb = Number(((rule.plusExtra || 0) + bonus).toFixed(2));
                    const isExpanded = expandedPlanTiers.has(tier);

                    if (!isExpanded) {
                      return (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => togglePlanTier(tier)}
                          className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#FFFFFF] dark:hover:bg-[#262B29] transition cursor-pointer flex flex-col justify-between gap-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Tier: {tier}
                            </span>
                            <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                          </div>
                          <div>
                            <p className="text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                              {rule.name || PLAN_META[tier].label}
                            </p>
                            <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2] font-mono-num">
                              Standard {formatCurrencyBRL(rule.baseStandard)} · Plus{' '}
                              {formatCurrencyBRL(rule.baseStandard + rule.plusExtra)}
                            </p>
                          </div>
                        </button>
                      );
                    }

                    return (
                      <div
                        key={tier}
                        className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-4 space-y-3 shadow-sm"
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => togglePlanTier(tier)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              togglePlanTier(tier);
                            }
                          }}
                          className="flex items-center justify-between gap-2 border-b border-[#E2E7E4] dark:border-[#262B29] pb-2 cursor-pointer"
                        >
                          <p className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                            Tier: {tier} · {rule.name || PLAN_META[tier].label}
                          </p>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]">
                            Recolher
                            <ChevronUp className="h-4 w-4" />
                          </span>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                            Nome do Plano
                          </label>
                          <input
                            type="text"
                            value={rule.name || PLAN_META[tier].label}
                            onChange={(e) =>
                              setDraftConfig((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      tiers: {
                                        ...prev.tiers,
                                        [tier]: { ...prev.tiers[tier], name: e.target.value },
                                      },
                                    }
                                  : prev,
                              )
                            }
                            className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-sm font-semibold"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                              Mensalidade Standard (R$)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={rule.baseStandard}
                              onChange={(e) =>
                                setDraftConfig((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        tiers: {
                                          ...prev.tiers,
                                          [tier]: {
                                            ...prev.tiers[tier],
                                            baseStandard: Number(e.target.value) || 0,
                                          },
                                        },
                                      }
                                    : prev,
                                )
                              }
                              className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-sm font-mono-num"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                              Extra Plus Cashback (R$)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={rule.plusExtra}
                              onChange={(e) => {
                                const val = Number(e.target.value) || 0;
                                const nextTotal = Number((val * 1.5).toFixed(2));
                                setDraftConfig((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        tiers: {
                                          ...prev.tiers,
                                          [tier]: {
                                            ...prev.tiers[tier],
                                            plusExtra: val,
                                            monthlyCashback: nextTotal,
                                          },
                                        },
                                      }
                                    : prev,
                                );
                              }}
                              className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-sm font-mono-num"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                              Créditos Serviço / Mês
                            </label>
                            <input
                              type="number"
                              min="0"
                              value={rule.servicesLimitMonth ?? PLAN_META[tier].servicesLimit}
                              onChange={(e) =>
                                setDraftConfig((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        tiers: {
                                          ...prev.tiers,
                                          [tier]: {
                                            ...prev.tiers[tier],
                                            servicesLimitMonth: Math.max(
                                              0,
                                              Math.round(Number(e.target.value) || 0),
                                            ),
                                          },
                                        },
                                      }
                                    : prev,
                                )
                              }
                              className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-sm font-mono-num"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                              Emergências / Mês
                            </label>
                            <input
                              type="number"
                              min="0"
                              value={
                                rule.emergenciesLimitMonth ?? PLAN_META[tier].emergenciesLimit
                              }
                              onChange={(e) =>
                                setDraftConfig((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        tiers: {
                                          ...prev.tiers,
                                          [tier]: {
                                            ...prev.tiers[tier],
                                            emergenciesLimitMonth: Math.max(
                                              0,
                                              Math.round(Number(e.target.value) || 0),
                                            ),
                                          },
                                        },
                                      }
                                    : prev,
                                )
                              }
                              className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-sm font-mono-num"
                            />
                          </div>
                        </div>

                        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-2.5 text-[11px] text-emerald-950 dark:text-emerald-100">
                          Plus Cashback: Cliente paga{' '}
                          <strong className="font-mono-num">
                            {formatCurrencyBRL(rule.baseStandard + rule.plusExtra)}
                          </strong>
                          /mês · Aporte{' '}
                          <strong className="font-mono-num">
                            {formatCurrencyBRL(rule.plusExtra)}
                          </strong>{' '}
                          + Bônus 50%{' '}
                          <strong className="font-mono-num">{formatCurrencyBRL(bonus)}</strong> ={' '}
                          <strong className="font-mono-num">{formatCurrencyBRL(totalCb)}</strong>/mês
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Correção Monetária e Contatos de Suporte */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-[#EEF2F0] dark:border-[#262B29] pt-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                      Correção Monetária Mensal do Cofre do Cliente (%)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={draftConfig.clientVaultMonthlyCorrectionRate ?? 1.0}
                      onChange={(e) =>
                        setDraftConfig((prev) =>
                          prev
                            ? {
                                ...prev,
                                clientVaultMonthlyCorrectionRate: Number(e.target.value) || 0,
                              }
                            : prev,
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num"
                    />
                    <p className="mt-1 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                      Incide somente no Cofre do Cliente (Saldo Próprio). Não incide sobre o Bônus 50%.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                      WhatsApp de Suporte / Alteração de Plano (DDI+DDD+Número)
                    </label>
                    <input
                      type="text"
                      value={draftConfig.supportWhatsapp || ''}
                      onChange={(e) =>
                        setDraftConfig((prev) =>
                          prev ? { ...prev, supportWhatsapp: e.target.value } : prev,
                        )
                      }
                      placeholder="5531988384631"
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                      Telefone Exibido no Botão de Suporte
                    </label>
                    <input
                      type="text"
                      value={draftConfig.supportPhone || ''}
                      onChange={(e) =>
                        setDraftConfig((prev) =>
                          prev ? { ...prev, supportPhone: e.target.value } : prev,
                        )
                      }
                      placeholder="(31) 98838-4631"
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingConfig}
                    className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer"
                  >
                    {savingConfig ? 'Salvando...' : 'Salvar Regras dos Planos e Correção'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* TAB 4: CATÁLOGO DE MATERIAIS */}
          {adminTab === 'catalog' && (
            <div className="space-y-5">
              <form
                onSubmit={handleAddMaterialCatalog}
                className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 space-y-4"
              >
                <div>
                  <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Adicionar Material ao Catálogo (Disponível na Vistoria e na Agenda)
                  </h3>
                  <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1] mt-0.5">
                    Para criar categorias, editar quantidades/valores ou reorganizar a ordem dos itens, use também a aba dedicada <strong>Materiais</strong> no menu lateral.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                      Nome do Material *
                    </label>
                    <input
                      type="text"
                      required
                      value={newMatName}
                      onChange={(e) => setNewMatName(e.target.value)}
                      placeholder="Ex.: Disjuntor Bipolar 32A"
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                      Unidade *
                    </label>
                    <input
                      type="text"
                      required
                      value={newMatUnit}
                      onChange={(e) => setNewMatUnit(e.target.value)}
                      placeholder="un / m / kit"
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                      Preço Unitário (R$) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={newMatPrice}
                      onChange={(e) => setNewMatPrice(e.target.value)}
                      placeholder="0,00"
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num"
                    />
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="w-full sm:w-56">
                    <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                      Categoria
                    </label>
                    <select
                      value={newMatCategory}
                      onChange={(e) => setNewMatCategory(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm"
                    >
                      {materialCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={savingCatalog}
                    className="rounded-lg bg-[#10B981] px-5 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                  >
                    {savingCatalog ? 'Adicionando...' : 'Adicionar ao Catálogo'}
                  </button>
                </div>
              </form>

              <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
                <div className="border-b border-[#E2E7E4] dark:border-[#262B29] px-5 py-4">
                  <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Itens Cadastrados ({materialCatalog.length})
                  </h3>
                </div>
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {materialCatalog.map((item) => {
                    const isExpanded = expandedCatalogIds.has(item.id);
                    if (!isExpanded) {
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => toggleId(setExpandedCatalogIds, item.id)}
                          className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-0.5 text-[10px] font-bold text-[#262B29] dark:text-[#D5DDD9] truncate">
                              {item.category}
                            </span>
                            <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                          </div>
                          <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] line-clamp-1">
                            {item.name}
                          </p>
                          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px]">
                            <span className="text-[#5C6561] dark:text-[#9CA6A1]">
                              Unid.: {item.unit}
                              {typeof item.quantity === 'number' ? ` (${item.quantity})` : ''}
                            </span>
                            <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                              {formatCurrencyBRL(item.unitPrice)}/{item.unit}
                            </span>
                          </div>
                        </button>
                      );
                    }

                    return (
                      <div
                        key={item.id}
                        className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-2.5 text-sm shadow-sm"
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => toggleId(setExpandedCatalogIds, item.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleId(setExpandedCatalogIds, item.id);
                            }
                          }}
                          className="flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div>
                            <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">{item.name}</p>
                            <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                              Categoria: {item.category} · Unidade: {item.unit}
                              {typeof item.quantity === 'number'
                                ? ` · Estoque: ${item.quantity} ${item.unit}`
                                : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                              {formatCurrencyBRL(item.unitPrice)} / {item.unit}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteCatalogItem(item.id);
                              }}
                              title="Excluir material"
                              className="rounded p-1.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-red-50 dark:hover:bg-red-950/45 dark:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]">
                              Recolher
                              <ChevronUp className="h-4 w-4" />
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB: FINANCEIRO DA EQUIPE (FERRAMENTAS & MATERIAIS) */}
          {adminTab === 'team-finance' && (
            <StaffFinancePanel
              userRole="admin"
              currentUser={currentUser}
              employees={employees}
              toolNotes={toolNotes}
              employeeMaterialNotes={employeeMaterialNotes}
              onRefresh={async () => {
                await onRefresh();
                await loadExtendedBootstrap();
              }}
            />
          )}
        </>
      )}

      {/* ==================== MODAL PIX SIMULADO (5 SEGUNDOS) ==================== */}
      {pixModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div className="flex items-center gap-2">
                <QrCode className="h-5 w-5 text-[#161918] dark:text-[#F8FAF9]" />
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Cobrança Pix Copia e Cola
                </h3>
              </div>
              <button
                type="button"
                onClick={closePixModal}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-lg bg-[#F8FAF9] dark:bg-[#262B29] p-4 text-center space-y-1">
              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">{pixModal.invoice.description}</p>
              <p className="font-display text-3xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                {formatCurrencyBRL(pixModal.amount)}
              </p>
              <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] flex items-center justify-center gap-1">
                <Calendar className="h-3 w-3" />
                Vencimento: {formatDateBR(pixModal.invoice.dueDate)}
              </p>
            </div>

            {pixModal.confirmed ? (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 p-4 text-center space-y-2">
                <CheckCircle2 className="h-9 w-9 text-emerald-600 mx-auto" />
                <p className="text-sm font-bold text-emerald-950 dark:text-emerald-100">
                  Pagamento Pix Confirmado!
                </p>
                <p className="text-xs text-emerald-800 dark:text-emerald-300">
                  Fatura atualizada para &quot;Pago&quot;, aportes/bônus creditados nos cofres e ciclo de créditos atualizado.
                </p>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                    Código Pix Copia e Cola (Simulado Asaas)
                  </label>
                  <textarea
                    readOnly
                    rows={3}
                    value={pixModal.pixCode}
                    className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] p-2.5 text-xs font-mono-num text-[#262B29] dark:text-[#D5DDD9]"
                  />
                </div>

                <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2.5 text-xs text-amber-950 dark:text-amber-100 flex items-center justify-between">
                  <span>Compensação automática de teste em:</span>
                  <strong className="font-mono-num text-sm">
                    {pixModal.secondsLeft}s
                  </strong>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(pixModal.pixCode);
                      setCopiedPix(true);
                      setTimeout(() => setCopiedPix(false), 2000);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2.5 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                  >
                    {copiedPix ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {copiedPix ? 'Pix Copiado!' : 'Copiar Pix Copia e Cola'}
                  </button>
                  <button
                    type="button"
                    disabled={pixModal.confirming}
                    onClick={() => void handleConfirmPixNow()}
                    className="flex-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer"
                  >
                    {pixModal.confirming ? 'Confirmando...' : 'Confirmar Agora'}
                  </button>
                </div>
              </>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={closePixModal}
                className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL RENOVAR / UPGRADE / DOWNGRADE ==================== */}
      {isAdmin && planActionModal && selectedClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                {planActionModal === 'renew'
                  ? 'Renovar Fidelidade'
                  : planActionModal === 'upgrade'
                    ? 'Aumentar Plano (Upgrade)'
                    : 'Reduzir Plano (Downgrade)'}
              </h3>
              <button
                type="button"
                onClick={() => setPlanActionModal(null)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitPlanAction} className="space-y-4">
              <div className="rounded-lg bg-[#F8FAF9] dark:bg-[#262B29] p-3 text-xs text-[#262B29] dark:text-[#D5DDD9]">
                Cliente: <strong>{selectedClient.name}</strong> · Plano atual:{' '}
                <strong>
                  {getTierName(selectedClient.planTier)} ({selectedClient.planModality || 'Standard'})
                </strong>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                  Plano Base
                </label>
                <select
                  value={actionTier}
                  onChange={(e) => setActionTier(e.target.value as PlanTier)}
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm"
                >
                  {ALL_TIERS.filter((t) => {
                    const currentRank = TIER_RANK[selectedClient.planTier ?? 'comfort'];
                    if (planActionModal === 'upgrade') return TIER_RANK[t] >= currentRank;
                    if (planActionModal === 'downgrade') return TIER_RANK[t] <= currentRank;
                    return true;
                  }).map((t) => (
                    <option key={t} value={t}>
                      {getTierName(t)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                    Subplano
                  </label>
                  <select
                    value={actionModality}
                    onChange={(e) => setActionModality(e.target.value as PlanModality)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm"
                  >
                    <option value="Standard">Standard</option>
                    <option value="Plus Cashback">Plus Cashback</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                    Fidelidade
                  </label>
                  {(() => {
                    const carneOnlyModal = selectedClientInvoices.filter(
                      (i) => !i.isAvulsoMaterial && i.isCarneInstallment,
                    );
                    const relevantModal =
                      carneOnlyModal.length > 0
                        ? carneOnlyModal
                        : selectedClientInvoices.filter((i) => !i.isAvulsoMaterial);
                    const hasOpenModal = relevantModal.some((i) => i.status !== 'Pago');
                    return (
                      <>
                        <select
                          value={actionFidelity}
                          disabled={planActionModal !== 'renew' && hasOpenModal}
                          onChange={(e) =>
                            setActionFidelity(Number(e.target.value) as FidelityMonths)
                          }
                          className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-500"
                        >
                          <option value={6}>6 meses</option>
                          <option value={12}>12 meses</option>
                          <option value={24}>24 meses</option>
                        </select>
                        {planActionModal !== 'renew' && hasOpenModal && (
                          <p className="mt-1 text-[10px] text-amber-800 dark:text-amber-300">
                            Prazo travado até quitar as parcelas atuais.
                          </p>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>

              {planActionModal === 'downgrade' &&
                selectedClient.planModality === 'Plus Cashback' &&
                actionModality === 'Plus Cashback' && (
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 p-3 text-xs text-emerald-950 dark:text-emerald-100">
                    <strong>Regra de Downgrade no Plus Cashback:</strong> O aporte mensal do cliente (
                    <span className="font-mono-num">
                      {formatCurrencyBRL(selectedClient.cashbackClientMonthlyContribution ?? 0)}
                    </span>
                    ) e o bônus +50% (
                    <span className="font-mono-num">
                      {formatCurrencyBRL(selectedClient.cashbackBonusMonthly ?? 0)}
                    </span>
                    ) já contratados serão mantidos integralmente (não diminuem).
                  </div>
                )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPlanActionModal(null)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingPlanAction}
                  className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer"
                >
                  {savingPlanAction ? 'Aplicando...' : 'Confirmar Alteração'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL SIMULAR / CANCELAMENTO ANTECIPADO ==================== */}
      {isAdmin && cancelModalOpen && cancelSim && selectedClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-red-600" />
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Cancelamento Antecipado — Simulação
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCancelModalOpen(false)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <p className="text-[#262B29] dark:text-[#D5DDD9]">
                Resumo de encerramento e encontro de contas para <strong>{selectedClient.name}</strong>:
              </p>
              <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-1.5">
                <div className="flex justify-between">
                  <span>Mensalidades Pré-Pagas (Pagas / Canceladas):</span>
                  <strong className="font-mono-num">
                    {cancelSim.paidInstallments} pagas / {cancelSim.remainingInstallments} canceladas
                  </strong>
                </div>
                <div className="flex justify-between text-amber-900 dark:text-amber-200">
                  <span>(A) Total de Materiais em Aberto:</span>
                  <strong className="font-mono-num">
                    {formatCurrencyBRL(
                      (cancelSim.openMaterialRemaining ?? 0) +
                        (cancelSim.vaultAbatementForMaterials ?? 0),
                    )}
                  </strong>
                </div>
                <div className="flex justify-between text-emerald-800 dark:text-emerald-300">
                  <span>(-) (B) Saldo do 1º Cofre (Cliente + Correção):</span>
                  <strong className="font-mono-num">
                    {formatCurrencyBRL(
                      cancelSim.clientVaultBefore ?? cancelSim.clientVaultRefundable,
                    )}
                  </strong>
                </div>
                {(cancelSim.vaultAbatementForMaterials ?? 0) > 0 && (
                  <div className="flex justify-between text-[#161918] dark:text-[#F8FAF9]">
                    <span>Compensação Automática (1º Cofre em Materiais):</span>
                    <strong className="font-mono-num">
                      - {formatCurrencyBRL(cancelSim.vaultAbatementForMaterials ?? 0)}
                    </strong>
                  </div>
                )}
                <div className="border-t border-[#E2E7E4] dark:border-[#262B29] pt-1.5 flex justify-between font-bold text-[#161918] dark:text-[#F8FAF9]">
                  <span>
                    {(cancelSim.netPayableByClient ?? cancelSim.openMaterialRemaining) > 0
                      ? '(=) Saldo Final Líquido a Pagar pelo Cliente:'
                      : '(=) Saldo Final Líquido a Devolver pela Empresa:'}
                  </span>
                  <strong className="font-mono-num">
                    {(cancelSim.netPayableByClient ?? cancelSim.openMaterialRemaining) > 0
                      ? formatCurrencyBRL(
                          cancelSim.netPayableByClient ?? cancelSim.openMaterialRemaining,
                        )
                      : formatCurrencyBRL(
                          cancelSim.netRefundableByCompany ?? cancelSim.clientVaultRefundable,
                        )}
                  </strong>
                </div>
                <div className="flex justify-between text-red-700 dark:text-red-400">
                  <span>2º Cofre (Bônus +50%) Estornado/Cancelado:</span>
                  <strong className="font-mono-num">
                    {formatCurrencyBRL(cancelSim.bonusVaultExpired)}
                  </strong>
                </div>
              </div>
              <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                Modelo pré-pago: novas mensalidades do plano e créditos cessam imediatamente. Já os materiais aplicados no imóvel seguem exigíveis até quitação integral — usando primeiro o saldo do 1º Cofre (Cliente) para abater a dívida (Encontro de Contas). O 2º Cofre (Bônus +50%) é estornado no encerramento.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelModalOpen(false)}
                className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={processingCancel}
                onClick={() => void handleConfirmEarlyCancellation()}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
              >
                {processingCancel ? 'Processando...' : 'Processar Cancelamento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL LANÇAR BOLETO / FATURA (ADMIN) ==================== */}
      {isAdmin && showInvoiceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                Lançar Fatura / Boleto Mensal
              </h3>
              <button
                type="button"
                onClick={() => setShowInvoiceModal(false)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateInvoice} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Cliente *
                </label>
                <select
                  value={invClientId}
                  onChange={(e) => {
                    const c = users.find((u) => u.id === e.target.value);
                    setInvClientId(e.target.value);
                    if (c) {
                      const pendingPromo = getPendingClientPromo(c);
                      if (pendingPromo) {
                        setInvApplyPromo(true);
                        setInvBaseMonthly(pendingPromo.calc.finalPrice);
                        setInvDescription(
                          `${pendingPromo.nextIdx}º Mês (${pendingPromo.calc.badgeText}) — Mensalidade ${getTierName(c.planTier)} (${c.planModality || 'Standard'})`,
                        );
                      } else {
                        setInvApplyPromo(false);
                        setInvBaseMonthly(c.monthlyPrice || 0);
                        setInvDescription(
                          `Mensalidade ${getTierName(c.planTier)} (${c.planModality || 'Standard'})`,
                        );
                      }
                    }
                  }}
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm"
                >
                  {clientUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({formatCurrencyBRL(u.monthlyPrice)}/mês)
                    </option>
                  ))}
                </select>
              </div>

              {(() => {
                const selectedInvClient = users.find((u) => u.id === invClientId);
                const pendingPromo = getPendingClientPromo(selectedInvClient);
                if (!pendingPromo || !selectedInvClient) return null;
                return (
                  <label className="flex items-start gap-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={invApplyPromo}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setInvApplyPromo(checked);
                        setInvBaseMonthly(
                          checked
                            ? pendingPromo.calc.finalPrice
                            : selectedInvClient.monthlyPrice || 0,
                        );
                      }}
                      className="mt-0.5 h-4 w-4 rounded accent-[#161918] dark:accent-[#10B981]"
                    />
                    <span className="text-emerald-950 dark:text-emerald-100">
                      Aplicar desconto promocional do{' '}
                      <strong>
                        {pendingPromo.nextIdx}º mês ({pendingPromo.calc.badgeText})
                      </strong>
                      : de{' '}
                      <span className="font-mono-num">
                        {formatCurrencyBRL(selectedInvClient.monthlyPrice)}
                      </span>{' '}
                      por{' '}
                      <strong className="font-mono-num text-[#161918] dark:text-[#F8FAF9]">
                        {formatCurrencyBRL(pendingPromo.calc.finalPrice)}
                      </strong>
                      .
                    </span>
                  </label>
                );
              })()}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    Mês de Referência *
                  </label>
                  <input
                    type="month"
                    required
                    value={invRefMonth}
                    onChange={(e) => setInvRefMonth(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    Data de Vencimento *
                  </label>
                  <input
                    type="date"
                    required
                    value={invDueDate}
                    onChange={(e) => setInvDueDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Descrição da Fatura *
                </label>
                <input
                  type="text"
                  required
                  value={invDescription}
                  onChange={(e) => setInvDescription(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    Mensalidade (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={invBaseMonthly}
                    onChange={(e) => setInvBaseMonthly(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    Material / Parcela Excedente (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={invExtraMaterial}
                    onChange={(e) => setInvExtraMaterial(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Linha Digitável / Código de Barras (opcional — gera automático se vazio)
                </label>
                <input
                  type="text"
                  value={invBarcode}
                  onChange={(e) => setInvBarcode(e.target.value)}
                  placeholder="23793.38128..."
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Link de Pagamento (opcional)
                </label>
                <input
                  type="url"
                  value={invLink}
                  onChange={(e) => setInvLink(e.target.value)}
                  placeholder="https://..."
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm"
                />
              </div>

              <div className="rounded-lg bg-[#F8FAF9] dark:bg-[#262B29] p-3 text-sm font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center justify-between">
                <span>Total da Fatura:</span>
                <span className="font-mono-num text-lg">
                  {formatCurrencyBRL(invBaseMonthly + invExtraMaterial)}
                </span>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowInvoiceModal(false)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingInv}
                  className="rounded-lg bg-[#10B981] px-5 py-2 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                >
                  {savingInv ? 'Lançando...' : 'Emitir Fatura'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {discountModalState && (
        <DiscountModal
          client={discountModalState.client}
          invoices={invoices}
          initialInvoiceId={discountModalState.invoiceId}
          initialScope={discountModalState.scope}
          onClose={() => setDiscountModalState(null)}
          onApplied={async (msg) => {
            await onRefresh();
            setFeedback(msg);
          }}
        />
      )}
    </div>
  );
};
