import React, { useState } from 'react';
import {
  Ban,
  Building2,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  Edit3,
  FileSignature,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  PhoneCall,
  PhoneIncoming,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  PLAN_META,
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  getClientInitialInspectionBlock,
  isInspectionConcluded,
} from '../constants';
import { sanitizeAddressDisplay } from '../utils/documentValidator';
import { CancellationDossierModal } from './CancellationDossierModal';
import { DigitalSignaturePad } from './DigitalSignaturePad';
import type {
  Appointment,
  CancellationAuditLog,
  Inspection,
  InspectionSignature,
  UnregisteredLead,
  UserPublic,
} from '../types';

interface InteressadosViewProps {
  users: UserPublic[];
  employees?: UserPublic[];
  unregisteredLeads?: UnregisteredLead[];
  inspections?: Inspection[];
  appointments?: Appointment[];
  cancellationLogs?: CancellationAuditLog[];
  adminName?: string;
  clientIdsWithHistory?: Set<string>;
  onRefresh: () => Promise<void>;
  onScheduleForClient: (clientId: string) => void;
}

type TopSectionMode = 'registered' | 'unregistered';
type UnregisteredSubTab = 'Recém Chegados' | 'Cancelados';
type RegisteredStage = 'nao_agendado' | 'em_andamento' | 'concluido' | 'cancelado';

const STAGE_UI: Record<
  RegisteredStage,
  {
    label: string;
    collapsedClass: string;
    expandedClass: string;
    badgeClass: string;
    dotClass: string;
  }
> = {
  nao_agendado: {
    label: 'Não Agendado',
    collapsedClass: 'border-2 border-orange-300 dark:border-orange-800/60 bg-orange-50/70 dark:bg-orange-950/40 hover:border-orange-500 hover:bg-orange-50 dark:hover:bg-orange-950/45',
    expandedClass: 'border-2 border-orange-500 bg-orange-50/25 dark:bg-orange-950/40',
    badgeClass: 'border border-orange-200 dark:border-orange-800/60 bg-orange-100 dark:bg-orange-950/55 text-orange-900 dark:text-orange-200',
    dotClass: 'bg-orange-500',
  },
  em_andamento: {
    label: 'Em Andamento',
    collapsedClass: 'border-2 border-yellow-300 dark:border-yellow-800/60 bg-yellow-50/70 dark:bg-yellow-950/40 hover:border-yellow-500 hover:bg-yellow-50 dark:hover:bg-yellow-950/45',
    expandedClass: 'border-2 border-yellow-500 bg-yellow-50/25 dark:bg-yellow-950/40',
    badgeClass: 'border border-yellow-300 dark:border-yellow-800/60 bg-yellow-100 dark:bg-yellow-950/55 text-yellow-900 dark:text-yellow-200',
    dotClass: 'bg-yellow-400',
  },
  concluido: {
    label: 'Concluído',
    collapsedClass: 'border-2 border-emerald-300 dark:border-emerald-700/60 bg-emerald-50/70 dark:bg-emerald-950/30 hover:border-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/45',
    expandedClass: 'border-2 border-emerald-500 bg-emerald-50/25 dark:bg-emerald-950/40',
    badgeClass: 'border border-emerald-200 dark:border-emerald-800/60 bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  cancelado: {
    label: 'Cancelado',
    collapsedClass: 'border-2 border-red-300 dark:border-red-800/60 bg-red-50/70 dark:bg-red-950/40 hover:border-red-500 hover:bg-red-50 dark:hover:bg-red-950/45',
    expandedClass: 'border-2 border-red-500 bg-red-50/25 dark:bg-red-950/40',
    badgeClass: 'border border-red-200 dark:border-red-900/60 bg-red-100 dark:bg-red-950/55 text-red-800 dark:text-red-300',
    dotClass: 'bg-red-500',
  },
};

type RegisteredEntry =
  | {
      entryKey: string;
      kind: 'user';
      stage: RegisteredStage;
      stageSubtitle: string;
      isCnpj: boolean;
      client: UserPublic;
    }
  | {
      entryKey: string;
      kind: 'archived_cancel';
      stage: 'cancelado';
      stageSubtitle: string;
      isCnpj: boolean;
      log: CancellationAuditLog;
    };

function getLeadDisplayPhone(lead: UnregisteredLead): string {
  return lead.whatsapp || lead.cellphone || lead.phone || '';
}

function toWhatsappBusinessHref(rawPhone: string, message: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  const fullDigits = digits.startsWith('55') ? digits : `55${digits}`;
  const encodedMsg = encodeURIComponent(message);
  const webFallback = `https://wa.me/${fullDigits}?text=${encodedMsg}`;
  if (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)) {
    return `intent://send/?phone=${fullDigits}&text=${encodedMsg}#Intent;scheme=whatsapp;package=com.whatsapp.w4b;S.browser_fallback_url=${encodeURIComponent(webFallback)};end`;
  }
  return webFallback;
}

function toTelHref(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  return `tel:${digits}`;
}

function isRecemChegadoLead(lead: UnregisteredLead): boolean {
  return (
    lead.status === 'Recém Chegados' ||
    lead.status === 'Aguardando Contato' ||
    lead.status === 'Contatado' ||
    lead.status === 'Sem Retorno'
  );
}

export const InteressadosView: React.FC<InteressadosViewProps> = ({
  users,
  employees = [],
  unregisteredLeads = [],
  inspections = [],
  appointments = [],
  cancellationLogs = [],
  adminName = 'Administrador',
  clientIdsWithHistory,
  onRefresh,
  onScheduleForClient,
}) => {
  const [sectionMode, setSectionMode] = useState<TopSectionMode>('registered');
  const [search, setSearch] = useState('');
  const [documentFilter, setDocumentFilter] = useState<'all' | 'CPF' | 'CNPJ'>('all');
  const [stageFilter, setStageFilter] = useState<'all' | RegisteredStage>('all');
  const [unregisteredSubTab, setUnregisteredSubTab] =
    useState<UnregisteredSubTab>('Recém Chegados');

  const [showNewModal, setShowNewModal] = useState(false);
  const [showUnregisteredModal, setShowUnregisteredModal] = useState(false);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<UserPublic | null>(null);
  const [alterTarget, setAlterTarget] = useState<{
    client: UserPublic;
    inspection: Inspection | null;
    appointment: Appointment | null;
  } | null>(null);
  const [alterDate, setAlterDate] = useState('');
  const [alterTime, setAlterTime] = useState('09:00');
  const [alterEmployeeIds, setAlterEmployeeIds] = useState<string[]>([]);
  const [alterSignatureEmployeeId, setAlterSignatureEmployeeId] = useState('');
  const [alterReason, setAlterReason] = useState('');
  const [alterSubmitting, setAlterSubmitting] = useState(false);
  const [alterError, setAlterError] = useState<string | null>(null);

  const [cancelInspTarget, setCancelInspTarget] = useState<{
    client: UserPublic;
    inspection: Inspection | null;
    appointment: Appointment | null;
  } | null>(null);
  const [cancelInspReason, setCancelInspReason] = useState('');
  const [cancelInspSubmitting, setCancelInspSubmitting] = useState(false);
  const [cancelInspError, setCancelInspError] = useState<string | null>(null);

  const [cancelLeadTarget, setCancelLeadTarget] = useState<UnregisteredLead | null>(null);
  const [cancelLeadReason, setCancelLeadReason] = useState('');
  const [cancellingLead, setCancellingLead] = useState(false);
  const [cancelLeadError, setCancelLeadError] = useState<string | null>(null);
  const [restoringLeadId, setRestoringLeadId] = useState<string | null>(null);

  const [expandedClientIds, setExpandedClientIds] = useState<Set<string>>(() => new Set());
  const [expandedLeadIds, setExpandedLeadIds] = useState<Set<string>>(() => new Set());

  const toggleClientCard = (id: string) => {
    setExpandedClientIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleLeadCard = (id: string) => {
    setExpandedLeadIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Formulário Interessado pra Cadastrar
  const [convertingLeadId, setConvertingLeadId] = useState<string | null>(null);
  const [personType, setPersonType] = useState<'PF' | 'PJ'>('PF');
  const [name, setName] = useState('');
  const [companyFantasyName, setCompanyFantasyName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Formulário Interessado sem Cadastro (dados básicos sem vistoria/senha)
  const [leadPersonType, setLeadPersonType] = useState<'PF' | 'PJ'>('PF');
  const [leadName, setLeadName] = useState('');
  const [leadCompanyFantasyName, setLeadCompanyFantasyName] = useState('');
  const [leadWhatsapp, setLeadWhatsapp] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [leadAddress, setLeadAddress] = useState('');
  const [leadNotes, setLeadNotes] = useState('');
  const [savingLead, setSavingLead] = useState(false);
  const [leadError, setLeadError] = useState<string | null>(null);

  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  const registeredClients = users.filter((u) => u.role === 'client');

  const isCnpjUser = (u: UserPublic): boolean =>
    u.personType === 'PJ' || u.documentType === 'CNPJ' || Boolean(u.cnpj?.trim());

  const isCnpjLog = (log: CancellationAuditLog): boolean =>
    log.targetPersonType === 'PJ' || Boolean(log.targetCnpj?.trim());

  const registeredEntries: RegisteredEntry[] = [
    ...registeredClients.map((u): RegisteredEntry => {
      const initialInsps = inspections.filter(
        (i) => i.clientId === u.id && i.category === 'Vistoria Inicial',
      );
      const concludedInitial = initialInsps.some((i) => isInspectionConcluded(i));
      const inProgressInitial = initialInsps.some((i) => !isInspectionConcluded(i));
      const activeInitialApt = appointments.some(
        (a) =>
          a.clientId === u.id &&
          a.type === 'Vistoria Inicial' &&
          (a.status === 'Agendado' || a.status === 'Em Andamento'),
      );
      const cancelledInitialApt = appointments.some(
        (a) =>
          a.clientId === u.id &&
          a.type === 'Vistoria Inicial' &&
          a.status === 'Cancelado',
      );

      let stage: RegisteredStage = 'nao_agendado';
      let stageSubtitle = 'Aguardando agendamento de vistoria';

      if (u.status === 'Cancelamento Solicitado') {
        stage = 'cancelado';
        stageSubtitle = u.closureStatus || 'Cancelamento solicitado';
      } else if (concludedInitial || u.status === 'Assinante Ativo') {
        stage = 'concluido';
        stageSubtitle =
          u.status === 'Assinante Ativo'
            ? 'Vistoria concluída · Assinante Ativo'
            : 'Vistoria inicial concluída';
      } else if (inProgressInitial || activeInitialApt) {
        stage = 'em_andamento';
        stageSubtitle = inProgressInitial
          ? 'Vistoria inicial em andamento'
          : 'Vistoria inicial agendada';
      } else if (cancelledInitialApt) {
        stage = 'cancelado';
        stageSubtitle = 'Vistoria inicial cancelada (pra remarcar)';
      } else if (u.status === 'Em Vistoria') {
        stage = 'em_andamento';
        stageSubtitle = 'Em vistoria';
      }

      return {
        entryKey: `usr-${u.id}`,
        kind: 'user',
        stage,
        stageSubtitle,
        isCnpj: isCnpjUser(u),
        client: u,
      };
    }),
    ...cancellationLogs
      .filter((l) => l.targetRole === 'client')
      .map(
        (l): RegisteredEntry => ({
          entryKey: `log-${l.id}`,
          kind: 'archived_cancel',
          stage: 'cancelado',
          stageSubtitle: `Cancelado em ${formatDateBR(l.cancelledAt.slice(0, 10))}`,
          isCnpj: isCnpjLog(l),
          log: l,
        }),
      ),
  ];

  const countInteressados = registeredEntries.length;
  const countCpf = registeredEntries.filter((e) => !e.isCnpj).length;
  const countCnpj = registeredEntries.filter((e) => e.isCnpj).length;
  const stageCounts: Record<RegisteredStage, number> = {
    nao_agendado: registeredEntries.filter((e) => e.stage === 'nao_agendado').length,
    em_andamento: registeredEntries.filter((e) => e.stage === 'em_andamento').length,
    concluido: registeredEntries.filter((e) => e.stage === 'concluido').length,
    cancelado: registeredEntries.filter((e) => e.stage === 'cancelado').length,
  };

  const recemChegadosLeads = unregisteredLeads.filter(isRecemChegadoLead);
  const cancelledLeads = unregisteredLeads.filter((l) => l.status === 'Cancelado');

  const filtered = registeredEntries.filter((entry) => {
    if (documentFilter === 'CPF' && entry.isCnpj) return false;
    if (documentFilter === 'CNPJ' && !entry.isCnpj) return false;
    if (stageFilter !== 'all' && entry.stage !== stageFilter) return false;

    const q = search.trim().toLowerCase();
    if (!q) return true;

    if (entry.kind === 'user') {
      const u = entry.client;
      return (
        u.name.toLowerCase().includes(q) ||
        (u.companyFantasyName ?? '').toLowerCase().includes(q) ||
        (u.companyName ?? '').toLowerCase().includes(q) ||
        (u.documentNumber ?? '').toLowerCase().includes(q) ||
        u.whatsapp.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.address.toLowerCase().includes(q)
      );
    }

    const l = entry.log;
    return (
      l.targetName.toLowerCase().includes(q) ||
      (l.targetCompanyFantasyName ?? '').toLowerCase().includes(q) ||
      (l.targetCompanyName ?? '').toLowerCase().includes(q) ||
      (l.targetDocument ?? '').toLowerCase().includes(q) ||
      (l.targetWhatsapp ?? '').toLowerCase().includes(q) ||
      l.targetEmail.toLowerCase().includes(q) ||
      (l.targetAddress ?? '').toLowerCase().includes(q) ||
      l.reason.toLowerCase().includes(q)
    );
  });

  const filteredLeads = (
    unregisteredSubTab === 'Recém Chegados' ? recemChegadosLeads : cancelledLeads
  ).filter((lead) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const phoneDisplay = getLeadDisplayPhone(lead).toLowerCase();
    return (
      (lead.name ?? '').toLowerCase().includes(q) ||
      (lead.companyFantasyName ?? '').toLowerCase().includes(q) ||
      phoneDisplay.includes(q) ||
      (lead.email ?? '').toLowerCase().includes(q) ||
      (lead.address ?? '').toLowerCase().includes(q) ||
      (lead.notes ?? '').toLowerCase().includes(q)
    );
  });

  const openNewRegisteredModal = () => {
    setError(null);
    setConvertingLeadId(null);
    setPersonType('PF');
    setName('');
    setCompanyFantasyName('');
    setWhatsapp('');
    setEmail('');
    setAddress('');
    setPassword('');
    setShowNewModal(true);
  };

  const openConvertLeadToRegisteredModal = (lead: UnregisteredLead) => {
    setError(null);
    setConvertingLeadId(lead.id);
    const nextType: 'PF' | 'PJ' = lead.personType === 'PJ' ? 'PJ' : 'PF';
    setPersonType(nextType);
    setName(lead.name ?? '');
    setCompanyFantasyName(nextType === 'PJ' ? (lead.companyFantasyName ?? '') : '');
    setWhatsapp(getLeadDisplayPhone(lead));
    setEmail(lead.email ?? '');
    setAddress(lead.address ? sanitizeAddressDisplay(lead.address) : '');
    setPassword('');
    setShowNewModal(true);
  };

  const openNewUnregisteredModal = () => {
    setLeadError(null);
    setLeadPersonType('PF');
    setLeadName('');
    setLeadCompanyFantasyName('');
    setLeadWhatsapp('');
    setLeadEmail('');
    setLeadAddress('');
    setLeadNotes('');
    setShowUnregisteredModal(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (personType === 'PJ' && !companyFantasyName.trim()) {
      setError('Para CNPJ, informe o Nome Completo da pessoa e o Nome Fantasia do CNPJ.');
      return;
    }
    if (!/^\d{6}$/.test(password.trim())) {
      setError('A senha inicial deve ter exatamente 6 dígitos numéricos.');
      return;
    }
    setSaving(true);
    try {
      const created = await apiFetch<UserPublic>('/api/admin/interessados', {
        method: 'POST',
        body: JSON.stringify({
          personType,
          name,
          companyFantasyName: personType === 'PJ' ? companyFantasyName.trim() : undefined,
          whatsapp,
          email,
          address: sanitizeAddressDisplay(address),
          password,
          convertedLeadId: convertingLeadId || undefined,
        }),
      });
      await onRefresh();
      setSectionMode('registered');
      setExpandedClientIds((prev) => {
        const next = new Set(prev);
        next.add(`usr-${created.id}`);
        return next;
      });
      setFeedbackNotice(
        `${created.name}${created.companyFantasyName ? ` (${created.companyFantasyName})` : ''} salvo(a) em "Interessados Cadastrados". Login liberado com ${created.email} e a senha de 6 dígitos definida, pronto para marcar a Vistoria Inicial.`,
      );
      setConvertingLeadId(null);
      setPersonType('PF');
      setName('');
      setCompanyFantasyName('');
      setWhatsapp('');
      setEmail('');
      setAddress('');
      setPassword('');
      setShowNewModal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar interessado.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateUnregisteredLead = async (e: React.FormEvent) => {
    e.preventDefault();
    setLeadError(null);
    if (!leadName.trim()) {
      setLeadError('Informe o Nome Completo do contato.');
      return;
    }
    if (leadPersonType === 'PJ' && !leadCompanyFantasyName.trim()) {
      setLeadError('Para CNPJ, informe o Nome Fantasia do CNPJ.');
      return;
    }
    if (leadWhatsapp.replace(/\D/g, '').length < 8) {
      setLeadError('Informe um número de WhatsApp / Telefone válido (mínimo 8 dígitos).');
      return;
    }

    setSavingLead(true);
    try {
      const created = await apiFetch<UnregisteredLead>('/api/admin/unregistered-leads', {
        method: 'POST',
        body: JSON.stringify({
          personType: leadPersonType,
          name: leadName.trim(),
          companyFantasyName:
            leadPersonType === 'PJ' ? leadCompanyFantasyName.trim() : undefined,
          whatsapp: leadWhatsapp.trim(),
          cellphone: leadWhatsapp.trim(),
          email: leadEmail.trim() || undefined,
          address: leadAddress.trim() ? sanitizeAddressDisplay(leadAddress) : undefined,
          notes: leadNotes.trim() || undefined,
          status: 'Recém Chegados',
        }),
      });
      await onRefresh();
      setSectionMode('unregistered');
      setUnregisteredSubTab('Recém Chegados');
      setFeedbackNotice(
        `${created.name || getLeadDisplayPhone(created)} salvo(a) em "Interessados sem Cadastro" na aba Recém Chegados.`,
      );
      setLeadPersonType('PF');
      setLeadName('');
      setLeadCompanyFantasyName('');
      setLeadWhatsapp('');
      setLeadEmail('');
      setLeadAddress('');
      setLeadNotes('');
      setShowUnregisteredModal(false);
    } catch (err) {
      setLeadError(
        err instanceof Error ? err.message : 'Erro ao salvar interessado sem cadastro.',
      );
    } finally {
      setSavingLead(false);
    }
  };

  const handleConfirmCancelLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelLeadTarget) return;
    setCancelLeadError(null);
    const reason = cancelLeadReason.trim();
    if (reason.length < 3) {
      setCancelLeadError('Informe a justificativa do cancelamento (mínimo 3 caracteres).');
      return;
    }

    setCancellingLead(true);
    try {
      await apiFetch<UnregisteredLead>(
        `/api/admin/unregistered-leads/${cancelLeadTarget.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            status: 'Cancelado',
            cancellationReason: reason,
          }),
        },
      );
      await onRefresh();
      setFeedbackNotice(
        `O contato de ${cancelLeadTarget.name || getLeadDisplayPhone(cancelLeadTarget)} foi cancelado com justificativa registrada.`,
      );
      setCancelLeadTarget(null);
      setCancelLeadReason('');
    } catch (err) {
      setCancelLeadError(
        err instanceof Error ? err.message : 'Erro ao cancelar interessado.',
      );
    } finally {
      setCancellingLead(false);
    }
  };

  const handleRestoreCancelledLead = async (lead: UnregisteredLead) => {
    setError(null);
    setRestoringLeadId(lead.id);
    try {
      await apiFetch<UnregisteredLead>(`/api/admin/unregistered-leads/${lead.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: 'Recém Chegados',
        }),
      });
      await onRefresh();
      setSectionMode('unregistered');
      setUnregisteredSubTab('Recém Chegados');
      setExpandedLeadIds((prev) => {
        const next = new Set(prev);
        next.add(lead.id);
        return next;
      });
      setFeedbackNotice(
        `${lead.name || getLeadDisplayPhone(lead)} voltou para "Interessados sem Cadastro" na aba Recém Chegados.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao restaurar interessado sem cadastro.',
      );
    } finally {
      setRestoringLeadId(null);
    }
  };

  const isClientOnlyInteressado = (client: UserPublic): boolean =>
    client.status === 'Interessado' && !(clientIdsWithHistory?.has(client.id) ?? false);

  const openDeleteModal = (client: UserPublic) => {
    setConfirmDeleteUser(client);
  };

  const openAlterInspectionModal = (
    client: UserPublic,
    inspection: Inspection | null,
    appointment: Appointment | null,
  ) => {
    setAlterError(null);
    setAlterDate(inspection?.date || appointment?.date || '');
    setAlterTime(inspection?.scheduledTime || appointment?.time || '09:00');
    const empIds = [
      ...(inspection?.assignedEmployeeIds ?? appointment?.assignedEmployeeIds ?? []),
    ];
    setAlterEmployeeIds(empIds);
    setAlterSignatureEmployeeId(
      inspection?.signatureEmployeeId || appointment?.signatureEmployeeId || empIds[0] || '',
    );
    setAlterReason('');
    setAlterTarget({ client, inspection, appointment });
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

  const handleConfirmAlterInspection = async (adminSignature: InspectionSignature) => {
    if (!alterTarget) return;
    setAlterError(null);
    if (!alterDate) {
      setAlterError('Informe a nova data da vistoria.');
      return;
    }
    if (!alterTime) {
      setAlterError('Informe o novo horário da vistoria.');
      return;
    }

    setAlterSubmitting(true);
    try {
      const sigEmpId = alterSignatureEmployeeId || alterEmployeeIds[0] || '';
      if (alterTarget.inspection) {
        const updated = await apiFetch<Inspection>(
          `/api/admin/inspections/${alterTarget.inspection.id}/alter-schedule`,
          {
            method: 'POST',
            body: JSON.stringify({
              date: alterDate,
              scheduledTime: alterTime,
              assignedEmployeeIds: alterEmployeeIds,
              signatureEmployeeId: sigEmpId,
              reason: alterReason.trim(),
              adminSignature,
            }),
          },
        );
        await onRefresh();
        setFeedbackNotice(
          `Alteração da ${updated.category} (${updated.protocol}) assinada e salva para ${alterTarget.client.name}!`,
        );
      } else if (alterTarget.appointment) {
        await apiFetch(
          `/api/admin/appointments/${alterTarget.appointment.id}/alter-schedule`,
          {
            method: 'POST',
            body: JSON.stringify({
              date: alterDate,
              time: alterTime,
              assignedEmployeeIds: alterEmployeeIds,
              signatureEmployeeId: sigEmpId,
              reason: alterReason.trim(),
              adminSignature,
            }),
          },
        );
        await onRefresh();
        setFeedbackNotice(
          `Agendamento da Vistoria Inicial de ${alterTarget.client.name} alterado e assinado para ${formatDateBR(alterDate)} às ${alterTime}!`,
        );
      }
      setAlterTarget(null);
      setAlterReason('');
    } catch (err) {
      setAlterError(
        err instanceof Error ? err.message : 'Erro ao salvar alteração da vistoria.',
      );
    } finally {
      setAlterSubmitting(false);
    }
  };

  const openCancelInspectionModal = (
    client: UserPublic,
    inspection: Inspection | null,
    appointment: Appointment | null,
  ) => {
    setCancelInspError(null);
    setCancelInspReason('');
    setCancelInspTarget({ client, inspection, appointment });
  };

  const handleConfirmCancelInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelInspTarget) return;
    setCancelInspError(null);
    const trimmedReason = cancelInspReason.trim();
    if (trimmedReason.length < 5) {
      setCancelInspError(
        'Informe o motivo do cancelamento da vistoria (mínimo de 5 caracteres).',
      );
      return;
    }

    setCancelInspSubmitting(true);
    try {
      const targetName = cancelInspTarget.client.name;
      if (cancelInspTarget.inspection) {
        await apiFetch(`/api/admin/inspections/${cancelInspTarget.inspection.id}/cancel`, {
          method: 'POST',
          body: JSON.stringify({ reason: trimmedReason }),
        });
      } else if (cancelInspTarget.appointment) {
        await apiFetch(`/api/appointments/${cancelInspTarget.appointment.id}/cancel`, {
          method: 'POST',
          body: JSON.stringify({
            reasonType: 'other',
            reason: trimmedReason,
            adminReasonOnly: true,
          }),
        });
      }
      setCancelInspTarget(null);
      setCancelInspReason('');
      await onRefresh();
      setFeedbackNotice(
        `Vistoria Inicial de ${targetName} cancelada com sucesso. O cadastro do cliente continua ativo caso queira remarcar depois.`,
      );
    } catch (err) {
      setCancelInspError(
        err instanceof Error ? err.message : 'Erro ao cancelar vistoria.',
      );
    } finally {
      setCancelInspSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
            Interessados e Clientes
          </h2>
          <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
            Cadastre clientes interessados na vistoria ou guarde contatos novos em{' '}
            <strong>Interessados sem Cadastro</strong> antes de fazer o cadastro completo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openNewUnregisteredModal}
            className="inline-flex items-center justify-center gap-2 rounded-lg border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-2.5 text-sm font-bold text-[#161918] dark:text-[#F8FAF9] shadow-sm transition hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PhoneIncoming className="h-4 w-4 text-[#161918] dark:text-[#F8FAF9]" />
            <span>Adicionar Interessado sem Cadastro</span>
          </button>

          <button
            type="button"
            onClick={openNewRegisteredModal}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10B981] px-4 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] shadow-sm transition hover:bg-[#059669] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Interessado pra Cadastrar</span>
          </button>
        </div>
      </div>

      {/* Botão superior de alternância: Interessados sem Cadastro primeiro, depois Interessados Cadastrados */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-1.5">
        <button
          type="button"
          onClick={() => {
            setSectionMode('unregistered');
            setUnregisteredSubTab('Recém Chegados');
          }}
          className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold transition whitespace-nowrap cursor-pointer ${
            sectionMode === 'unregistered'
              ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
              : 'text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#FFFFFF] dark:hover:bg-[#262B29] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
          }`}
        >
          <PhoneIncoming
            className={`h-4 w-4 ${
              sectionMode === 'unregistered' ? 'text-[#10B981]' : 'text-[#161918] dark:text-[#F8FAF9]'
            }`}
          />
          <span>Interessados sem Cadastro ({recemChegadosLeads.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSectionMode('registered')}
          className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold transition whitespace-nowrap cursor-pointer ${
            sectionMode === 'registered'
              ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
              : 'text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#FFFFFF] dark:hover:bg-[#262B29] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
          }`}
        >
          <UserPlus
            className={`h-4 w-4 ${
              sectionMode === 'registered' ? 'text-[#10B981]' : 'text-[#161918] dark:text-[#F8FAF9]'
            }`}
          />
          <span>Interessados Cadastrados ({countInteressados})</span>
        </button>
      </div>

      {feedbackNotice && (
        <div className="flex items-start justify-between gap-4 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200">
          <span>{feedbackNotice}</span>
          <button
            type="button"
            onClick={() => setFeedbackNotice(null)}
            className="text-emerald-700 dark:text-emerald-400 hover:text-emerald-950 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && !showNewModal && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300">
          {error}
        </div>
      )}

      {sectionMode === 'unregistered' ? (
        /* ================= SEÇÃO: INTERESSADOS SEM CADASTRO ================= */
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar em Recém Chegados por nome, telefone ou endereço..."
                className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] py-2 pl-10 pr-3.5 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#EEF2F0] dark:bg-[#262B29] p-1">
              {(
                [
                  {
                    id: 'Recém Chegados',
                    label: `Recém Chegados (${recemChegadosLeads.length})`,
                  },
                  {
                    id: 'Cancelados',
                    label: `Cancelados (${cancelledLeads.length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setUnregisteredSubTab(tab.id)}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
                    unregisteredSubTab === tab.id
                      ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                      : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredLeads.length === 0 ? (
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-10 text-center space-y-3">
              <PhoneIncoming className="mx-auto h-9 w-9 text-[#BCC7C2] dark:text-[#5C6561]" />
              <p className="text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                {unregisteredSubTab === 'Recém Chegados'
                  ? 'Nenhum contato em Recém Chegados no momento.'
                  : 'Nenhum contato cancelado nesta aba.'}
              </p>
              {unregisteredSubTab === 'Recém Chegados' && (
                <button
                  type="button"
                  onClick={openNewUnregisteredModal}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 text-[#10B981]" />
                  <span>Adicionar Interessado sem Cadastro</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredLeads.map((lead) => {
                const isExpanded = expandedLeadIds.has(lead.id);
                const phoneNumber = getLeadDisplayPhone(lead);
                const isCancelled = lead.status === 'Cancelado';
                const displayName = lead.name || 'Contato sem nome';

                if (!isExpanded) {
                  return (
                    <button
                      key={lead.id}
                      type="button"
                      onClick={() => toggleLeadCard(lead.id)}
                      className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              isCancelled
                                ? 'bg-red-100 dark:bg-red-950/55 text-red-700 dark:text-red-400'
                                : 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                            }`}
                          >
                            {isCancelled ? 'Cancelado' : 'Recém Chegados'}
                          </span>
                          <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <h3 className="mt-1.5 font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {displayName}
                        </h3>
                        {lead.companyFantasyName && (
                          <p className="text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] truncate">
                            {lead.companyFantasyName}
                          </p>
                        )}
                        <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num truncate">
                          {phoneNumber || 'Sem telefone'}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                        <span>{lead.personType === 'PJ' ? 'PJ (CNPJ)' : 'PF'}</span>
                        <span className="truncate">
                          {formatDateTimeBR(lead.createdAt)}
                        </span>
                      </div>
                    </button>
                  );
                }

                return (
                  <div
                    key={lead.id}
                    className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    <div>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleLeadCard(lead.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleLeadCard(lead.id);
                          }
                        }}
                        className="flex items-start justify-between gap-3 pb-3 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer hover:opacity-85 transition"
                      >
                        <div>
                          <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {displayName}
                          </h3>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                            <span
                              className={`font-semibold ${
                                isCancelled ? 'text-red-700 dark:text-red-400' : 'text-amber-700'
                              }`}
                            >
                              {isCancelled ? 'Cancelado' : 'Recém Chegados'}
                            </span>
                            <span>·</span>
                            <span>
                              {lead.personType === 'PJ'
                                ? 'Pessoa Jurídica (CNPJ)'
                                : 'Pessoa Física (CPF)'}
                            </span>
                            <span>·</span>
                            <span>Recebido em {formatDateTimeBR(lead.createdAt)}</span>
                          </div>
                        </div>

                        <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] shrink-0">
                          <ChevronUp className="h-3.5 w-3.5" />
                          Recolher
                        </span>
                      </div>

                      <div className="mt-4 space-y-1.5 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                        {lead.companyFantasyName && (
                          <p className="flex items-center gap-2 font-semibold text-[#161918] dark:text-[#F8FAF9]">
                            <Building2 className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981] shrink-0" />
                            <span>Nome Fantasia (CNPJ): {lead.companyFantasyName}</span>
                          </p>
                        )}
                        <p className="flex items-center gap-2">
                          <Phone className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                          <span className="font-mono-num">
                            {phoneNumber || 'Não informado'}
                          </span>
                        </p>
                        <p className="flex items-center gap-2">
                          <Mail className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                          <span>{lead.email || 'E-mail não informado'}</span>
                        </p>
                        <p className="flex items-start gap-2">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                          <span>
                            {lead.address
                              ? sanitizeAddressDisplay(lead.address)
                              : 'Endereço não informado'}
                          </span>
                        </p>
                        {lead.notes && (
                          <div className="mt-2 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-3 py-2 text-xs text-[#262B29] dark:text-[#D5DDD9]">
                            <span className="font-semibold text-[#161918] dark:text-[#F8FAF9]">Observações: </span>
                            {lead.notes}
                          </div>
                        )}
                        {isCancelled && lead.cancellationReason && (
                          <div className="mt-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-900 dark:text-red-200">
                            <span className="font-bold">Motivo do Cancelamento: </span>
                            {lead.cancellationReason}
                            {lead.cancelledAt && (
                              <span className="block mt-1 text-[11px] text-red-700 dark:text-red-400">
                                Cancelado em {formatDateTimeBR(lead.cancelledAt)}
                                {lead.cancelledByName ? ` por ${lead.cancelledByName}` : ''}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {isCancelled ? (
                      <div className="pt-3 border-t border-[#EEF2F0] dark:border-[#262B29] flex flex-wrap items-center gap-2">
                        {phoneNumber && (
                          <a
                            href={toWhatsappBusinessHref(
                              phoneNumber,
                              `Olá${lead.name ? `, ${lead.name}` : ''}! Aqui é da Fabik Reformas / Fabik Premium. Gostaria de retomar nosso atendimento?`,
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 px-3 py-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200 transition hover:bg-emerald-100 dark:hover:bg-emerald-900/40 whitespace-nowrap"
                          >
                            <MessageCircle className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                            WhatsApp Business
                          </a>
                        )}

                        <button
                          type="button"
                          disabled={restoringLeadId === lead.id}
                          onClick={() => void handleRestoreCancelledLead(lead)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] transition hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9]" />
                          {restoringLeadId === lead.id
                            ? 'Restaurando...'
                            : 'Voltar a ser Interessado sem Cadastro'}
                        </button>

                        <button
                          type="button"
                          onClick={() => openConvertLeadToRegisteredModal(lead)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-1.5 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] transition hover:bg-[#059669] whitespace-nowrap cursor-pointer"
                        >
                          <UserCheck className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9]" />
                          Virar Interessado Cadastrado
                        </button>
                      </div>
                    ) : (
                      <div className="pt-3 border-t border-[#EEF2F0] dark:border-[#262B29] flex flex-wrap items-center gap-2">
                        {phoneNumber && (
                          <a
                            href={toWhatsappBusinessHref(
                              phoneNumber,
                              `Olá${lead.name ? `, ${lead.name}` : ''}! Aqui é da Fabik Reformas / Fabik Premium. Recebemos seu contato e gostaríamos de conversar sobre o seu atendimento.`,
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 px-3 py-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200 transition hover:bg-emerald-100 dark:hover:bg-emerald-900/40 whitespace-nowrap"
                          >
                            <MessageCircle className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                            WhatsApp Business
                          </a>
                        )}

                        {phoneNumber && (
                          <a
                            href={toTelHref(phoneNumber)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-[#222725] dark:text-[#EEF2F0] transition hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] whitespace-nowrap"
                          >
                            <PhoneCall className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9]" />
                            Ligar
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() => openConvertLeadToRegisteredModal(lead)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-1.5 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] transition hover:bg-[#059669] whitespace-nowrap cursor-pointer"
                        >
                          <UserCheck className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9]" />
                          Incluir em Interessados pra Cadastrar
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setCancelLeadError(null);
                            setCancelLeadReason('');
                            setCancelLeadTarget(lead);
                          }}
                          className="ml-auto inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-400 transition hover:bg-red-50 dark:hover:bg-red-950/45 whitespace-nowrap cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Cancelar Interessado
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* ================= SEÇÃO: INTERESSADOS CADASTRADOS ================= */
        <div className="space-y-4">
          <div className="space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nome, telefone, e-mail ou endereço..."
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] py-2 pl-10 pr-3.5 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                  Filtrar por tipo de cadastro:
                </span>
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#EEF2F0] dark:bg-[#262B29] p-1">
                  {(
                    [
                      { id: 'all', label: `Todos (${countInteressados})` },
                      { id: 'CPF', label: `CPF (${countCpf})` },
                      { id: 'CNPJ', label: `CNPJ (${countCnpj})` },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDocumentFilter(opt.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                        documentFilter === opt.id
                          ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                          : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Legenda e filtro colorido por status da vistoria / cancelamento */}
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-1.5">
              <button
                type="button"
                onClick={() => setStageFilter('all')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  stageFilter === 'all'
                    ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                    : 'bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] border border-[#E2E7E4] dark:border-[#262B29] hover:border-[#161918] dark:hover:border-[#10B981]'
                }`}
              >
                <span>Todos ({countInteressados})</span>
              </button>

              {(
                [
                  { id: 'nao_agendado', label: 'Não Agendados' },
                  { id: 'em_andamento', label: 'Em Andamento' },
                  { id: 'concluido', label: 'Concluídos' },
                  { id: 'cancelado', label: 'Cancelados' },
                ] as const
              ).map((st) => {
                const ui = STAGE_UI[st.id];
                const active = stageFilter === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStageFilter(st.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      active
                        ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                        : `${ui.badgeClass} hover:opacity-90`
                    }`}
                  >
                    <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${ui.dotClass}`} />
                    <span>
                      {st.label} ({stageCounts[st.id]})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lista */}
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-10 text-center space-y-2">
              <UserPlus className="mx-auto h-9 w-9 text-[#BCC7C2] dark:text-[#5C6561]" />
              <p className="text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                Nenhum interessado cadastrado encontrado para os filtros selecionados.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filtered.map((entry) => {
                const ui = STAGE_UI[entry.stage];
                const isExpanded = expandedClientIds.has(entry.entryKey);

                if (entry.kind === 'archived_cancel') {
                  const log = entry.log;
                  if (!isExpanded) {
                    return (
                      <button
                        key={entry.entryKey}
                        type="button"
                        onClick={() => toggleClientCard(entry.entryKey)}
                        className={`text-left rounded-xl p-3.5 transition cursor-pointer flex flex-col justify-between gap-2 ${ui.collapsedClass}`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${ui.badgeClass}`}>
                              {ui.label}
                            </span>
                            <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                          </div>
                          <h3 className="mt-1.5 font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                            {log.targetName}
                          </h3>
                          {log.targetCompanyFantasyName && (
                            <p className="text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] truncate">
                              {log.targetCompanyFantasyName}
                            </p>
                          )}
                          <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] font-mono-num truncate">
                            {log.targetWhatsapp || log.targetEmail}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                          <span className="truncate">{entry.stageSubtitle}</span>
                          <span>{entry.isCnpj ? 'PJ (CNPJ)' : 'PF'}</span>
                        </div>
                      </button>
                    );
                  }

                  return (
                    <div
                      key={entry.entryKey}
                      className={`col-span-full rounded-xl p-5 flex flex-col justify-between gap-4 shadow-sm ${ui.expandedClass}`}
                    >
                      <div>
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => toggleClientCard(entry.entryKey)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleClientCard(entry.entryKey);
                            }
                          }}
                          className="flex items-start justify-between gap-3 pb-3 border-b border-red-200/70 cursor-pointer hover:opacity-85 transition"
                        >
                          <div>
                            <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                              {log.targetName}
                            </h3>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                              <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${ui.badgeClass}`}>
                                {ui.label}
                              </span>
                              <span>·</span>
                              <span>{entry.stageSubtitle}</span>
                              {log.targetDocument && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono-num">{log.targetDocument}</span>
                                </>
                              )}
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] shrink-0">
                            <ChevronUp className="h-3.5 w-3.5" />
                            Recolher
                          </span>
                        </div>

                        <div className="mt-4 space-y-1.5 text-xs text-[#262B29] dark:text-[#D5DDD9]">
                          {log.targetCompanyFantasyName && (
                            <p className="flex items-center gap-2 font-semibold text-[#161918] dark:text-[#F8FAF9]">
                              <Building2 className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981] shrink-0" />
                              <span>Nome Fantasia (CNPJ): {log.targetCompanyFantasyName}</span>
                            </p>
                          )}
                          <p className="flex items-center gap-2">
                            <Mail className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                            <span>{log.targetEmail}</span>
                          </p>
                          {log.targetWhatsapp && (
                            <p className="flex items-center gap-2">
                              <Phone className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                              <span className="font-mono-num">{log.targetWhatsapp}</span>
                            </p>
                          )}
                          <p className="flex items-start gap-2">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                            <span>{sanitizeAddressDisplay(log.targetAddress || '') || '—'}</span>
                          </p>
                          <div className="mt-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-900 dark:text-red-200">
                            <span className="font-bold">Motivo do Cancelamento: </span>
                            {log.reason}
                            <span className="block mt-1 text-[11px] text-red-700 dark:text-red-400">
                              Arquivado por {log.cancelledByAdminName} em {formatDateTimeBR(log.cancelledAt)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                const client = entry.client;
                if (!isExpanded) {
                  return (
                    <button
                      key={entry.entryKey}
                      type="button"
                      onClick={() => toggleClientCard(entry.entryKey)}
                      className={`text-left rounded-xl p-3.5 transition cursor-pointer flex flex-col justify-between gap-2 ${ui.collapsedClass}`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${ui.badgeClass}`}>
                            {ui.label}
                          </span>
                          <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <h3 className="mt-1.5 font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {client.name}
                        </h3>
                        {client.companyFantasyName && (
                          <p className="text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] truncate">
                            {client.companyFantasyName}
                          </p>
                        )}
                        <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] font-mono-num truncate">
                          {client.whatsapp}
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                        <span className="truncate">{entry.stageSubtitle}</span>
                        {client.status === 'Assinante Ativo' ? (
                          <span className="rounded bg-[#161918] dark:bg-[#262B29] px-1.5 py-0.5 text-[10px] font-bold text-[#F8FAF9] border border-[#10B981]/60 font-mono-num shrink-0">
                            {formatCurrencyBRL(client.monthlyPrice)}/mês
                          </span>
                        ) : (
                          <span className="shrink-0">
                            {client.personType === 'PJ' ? 'PJ (CNPJ)' : 'PF'}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                }

                return (
                  <div
                    key={entry.entryKey}
                    className={`col-span-full rounded-xl p-5 flex flex-col justify-between gap-4 shadow-sm ${ui.expandedClass}`}
                  >
                    <div>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleClientCard(entry.entryKey)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleClientCard(entry.entryKey);
                          }
                        }}
                        className="flex items-start justify-between gap-3 pb-3 border-b border-[#E2E7E4]/75 dark:border-[#262B29] cursor-pointer hover:opacity-85 transition"
                      >
                        <div>
                          <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {client.name}
                          </h3>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                            <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${ui.badgeClass}`}>
                              {ui.label}
                            </span>
                            <span>·</span>
                            <span className="font-medium text-[#262B29] dark:text-[#D5DDD9]">{client.status}</span>
                            {client.closureStatus && (
                              <>
                                <span>·</span>
                                <span className="rounded bg-amber-100 dark:bg-amber-950/55 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200">
                                  {client.closureStatus}
                                </span>
                              </>
                            )}
                            {client.planTier && (
                              <>
                                <span>·</span>
                                <span>
                                  {PLAN_META[client.planTier].label} ({client.planModality})
                                </span>
                              </>
                            )}
                            {client.documentNumber ? (
                              <>
                                <span>·</span>
                                <span className="font-mono-num">
                                  {client.documentType}: {client.documentNumber}
                                </span>
                              </>
                            ) : client.personType ? (
                              <>
                                <span>·</span>
                                <span>
                                  {client.personType === 'PJ' ? 'Pessoa Jurídica' : 'Pessoa Física'}
                                </span>
                              </>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {client.status === 'Assinante Ativo' && (
                            <span className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-2.5 py-1 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 font-mono-num whitespace-nowrap">
                              {formatCurrencyBRL(client.monthlyPrice)}/mês
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                            <ChevronUp className="h-3.5 w-3.5" />
                            Recolher
                          </span>
                        </div>
                      </div>

                      <div className="mt-4 space-y-1.5 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                        {client.companyFantasyName && (
                          <p className="flex items-center gap-2 font-semibold text-[#161918] dark:text-[#F8FAF9]">
                            <Building2 className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981] shrink-0" />
                            <span>Nome Fantasia (CNPJ): {client.companyFantasyName}</span>
                          </p>
                        )}
                        <p className="flex items-center gap-2">
                          <Mail className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                          <span>{client.email}</span>
                        </p>
                        <p className="flex items-center gap-2">
                          <Phone className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                          <span className="font-mono-num">{client.whatsapp}</span>
                        </p>
                        <p className="flex items-start gap-2">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                          <span>{sanitizeAddressDisplay(client.address) || '—'}</span>
                        </p>
                      </div>
                      {entry.stage === 'em_andamento' &&
                        (() => {
                          const activeInitialInsp = inspections.find(
                            (i) =>
                              i.clientId === client.id &&
                              i.category === 'Vistoria Inicial' &&
                              !isInspectionConcluded(i),
                          );
                          const activeInitialApt = appointments.find(
                            (a) =>
                              a.clientId === client.id &&
                              a.type === 'Vistoria Inicial' &&
                              (a.status === 'Agendado' || a.status === 'Em Andamento'),
                          );
                          const schedDate = activeInitialInsp?.date || activeInitialApt?.date;
                          const schedTime =
                            activeInitialInsp?.scheduledTime || activeInitialApt?.time;
                          const teamNames =
                            activeInitialInsp?.assignedEmployeeNames?.length
                              ? activeInitialInsp.assignedEmployeeNames
                              : (activeInitialApt?.assignedEmployeeNames ?? []);
                          const protocol =
                            activeInitialInsp?.protocol || activeInitialApt?.protocol;
                          if (!schedDate && !protocol && teamNames.length === 0) return null;
                          return (
                            <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-xs text-[#262B29] dark:text-[#D5DDD9] space-y-0.5">
                              <p className="font-semibold text-[#161918] dark:text-[#F8FAF9]">
                                Vistoria Inicial
                                {protocol ? ` · ${protocol}` : ''}
                                {schedDate
                                  ? ` · ${formatDateBR(schedDate)}${schedTime ? ` às ${schedTime}` : ''}`
                                  : ''}
                              </p>
                              {teamNames.length > 0 && (
                                <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                  Equipe: {teamNames.join(', ')}
                                </p>
                              )}
                            </div>
                          );
                        })()}
                    </div>

                    <div className="pt-3 border-t border-[#E2E7E4]/75 dark:border-[#262B29] flex flex-wrap items-center gap-2">
                      <a
                        href={toWhatsappBusinessHref(
                          client.whatsapp,
                          `Olá, ${client.name}! Aqui é da Fabik Premium. Podemos agendar a sua vistoria inicial sem compromisso?`,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 px-3 py-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200 transition hover:bg-emerald-100 dark:hover:bg-emerald-900/40 whitespace-nowrap"
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                        WhatsApp Business
                      </a>
                      <a
                        href={toTelHref(client.whatsapp)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-[#222725] dark:text-[#EEF2F0] transition hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] whitespace-nowrap"
                      >
                        <PhoneCall className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9]" />
                        Ligar
                      </a>
                      {entry.stage === 'em_andamento' ? (
                        (() => {
                          const activeInitialInsp = inspections.find(
                            (i) =>
                              i.clientId === client.id &&
                              i.category === 'Vistoria Inicial' &&
                              !isInspectionConcluded(i),
                          );
                          const activeInitialApt = appointments.find(
                            (a) =>
                              a.clientId === client.id &&
                              a.type === 'Vistoria Inicial' &&
                              (a.status === 'Agendado' || a.status === 'Em Andamento'),
                          );
                          const lockedByClientSignature = Boolean(
                            activeInitialInsp &&
                              (activeInitialInsp.status === 'Assinada' ||
                                activeInitialInsp.signature),
                          );
                          const canModifyInspection =
                            Boolean(
                              (activeInitialInsp && !activeInitialInsp.clientOutOfPlan) ||
                                (activeInitialApt && !activeInitialApt.clientOutOfPlan),
                            ) && !lockedByClientSignature;

                          if (canModifyInspection) {
                            return (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openAlterInspectionModal(
                                      client,
                                      activeInitialInsp ?? null,
                                      activeInitialApt ?? null,
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                                  Alterar Vistoria
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openCancelInspectionModal(
                                      client,
                                      activeInitialInsp ?? null,
                                      activeInitialApt ?? null,
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400 transition hover:bg-rose-50 dark:hover:bg-rose-950/45 whitespace-nowrap cursor-pointer"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  Cancelar Vistoria
                                </button>
                              </>
                            );
                          }

                          if (lockedByClientSignature) {
                            return (
                              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200 whitespace-nowrap">
                                <FileSignature className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                                Assinada pelo cliente · Finalize na aba Vistorias
                              </span>
                            );
                          }

                          return (
                            <button
                              type="button"
                              onClick={() => onScheduleForClient(client.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap cursor-pointer"
                            >
                              <CalendarPlus className="h-3.5 w-3.5 text-[#10B981]" />
                              Agendar Vistoria
                            </button>
                          );
                        })()
                      ) : (
                        <>
                          {(() => {
                            const initialBlock = getClientInitialInspectionBlock(
                              client.id,
                              inspections,
                              appointments,
                            );
                            if (initialBlock.blocked) {
                              return (
                                <button
                                  type="button"
                                  disabled
                                  title={initialBlock.reason}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] px-3 py-1.5 text-xs font-semibold text-[#5C6561] dark:text-[#9CA6A1] whitespace-nowrap cursor-not-allowed"
                                >
                                  <CalendarPlus className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A]" />
                                  {initialBlock.status === 'concluida'
                                    ? 'Vistoria Inicial Concluída'
                                    : 'Vistoria Inicial em Andamento'}
                                </button>
                              );
                            }
                            if (client.status === 'Cancelamento Solicitado') {
                              return null;
                            }
                            return (
                              <button
                                type="button"
                                onClick={() => onScheduleForClient(client.id)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap cursor-pointer"
                              >
                                <CalendarPlus className="h-3.5 w-3.5 text-[#10B981]" />
                                Agendar Vistoria
                              </button>
                            );
                          })()}
                          {entry.stage === 'nao_agendado' && (
                            <button
                              type="button"
                              onClick={() => openDeleteModal(client)}
                              className="ml-auto inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-400 transition hover:bg-red-50 dark:hover:bg-red-950/45 whitespace-nowrap cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              {isClientOnlyInteressado(client) ? 'Cancelar Cadastro' : 'Cancelar / Backup'}
                            </button>
                          )}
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

      {/* Modal: Adicionar Interessado sem Cadastro */}
      {showUnregisteredModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Adicionar Interessado sem Cadastro
                </h3>
                <p className="mt-0.5 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  Dados básicos de contato para ligar ou mandar mensagem depois. Não agenda vistoria nem cria acesso ao portal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowUnregisteredModal(false)}
                className="rounded-lg p-1.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateUnregisteredLead} className="mt-4 space-y-4">
              {leadError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3.5 py-2.5 text-sm text-red-800 dark:text-red-300">
                  {leadError}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] mb-1.5">
                  Tipo de Contratação *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setLeadPersonType('PF');
                      setLeadCompanyFantasyName('');
                    }}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                      leadPersonType === 'PF'
                        ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                        : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                    }`}
                  >
                    Pessoa Física (CPF)
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeadPersonType('PJ')}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                      leadPersonType === 'PJ'
                        ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                        : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                    }`}
                  >
                    Pessoa Jurídica (CNPJ)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  {leadPersonType === 'PJ'
                    ? 'Nome Completo da Pessoa (Responsável) *'
                    : 'Nome Completo *'}
                </label>
                <input
                  type="text"
                  required
                  value={leadName}
                  onChange={(e) => setLeadName(e.target.value)}
                  placeholder="Ex.: Fernanda Almeida Souza"
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              {leadPersonType === 'PJ' && (
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    Nome Fantasia do CNPJ *
                  </label>
                  <input
                    type="text"
                    required
                    value={leadCompanyFantasyName}
                    onChange={(e) => setLeadCompanyFantasyName(e.target.value)}
                    placeholder="Ex.: Mercado Central / Clínica Vida"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    WhatsApp / Telefone *
                  </label>
                  <input
                    type="tel"
                    required
                    value={leadWhatsapp}
                    onChange={(e) => setLeadWhatsapp(e.target.value)}
                    placeholder="Ex.: 11998765432"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    E-mail
                  </label>
                  <input
                    type="email"
                    value={leadEmail}
                    onChange={(e) => setLeadEmail(e.target.value)}
                    placeholder="cliente@email.com (opcional)"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Endereço Completo
                </label>
                <input
                  type="text"
                  value={leadAddress}
                  onChange={(e) => setLeadAddress(e.target.value)}
                  placeholder="Rua, número, complemento, bairro e cidade (opcional)"
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Observações do Contato
                </label>
                <textarea
                  rows={2}
                  value={leadNotes}
                  onChange={(e) => setLeadNotes(e.target.value)}
                  placeholder="Ex.: Recebido por indicação, prefere contato à tarde..."
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                <button
                  type="button"
                  onClick={() => setShowUnregisteredModal(false)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingLead}
                  className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-5 py-2 text-sm font-bold text-white transition hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer"
                >
                  {savingLead ? 'Salvando...' : 'Salvar em Recém Chegados'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Interessado pra Cadastrar (também usado na conversão de Recém Chegados) */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  {convertingLeadId
                    ? 'Incluir em Interessados pra Cadastrar'
                    : 'Novo Interessado (Interessado pra Cadastrar)'}
                </h3>
                <p className="mt-0.5 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  {convertingLeadId
                    ? 'Os dados do contato sem cadastro foram preenchidos automaticamente. Você pode editar qualquer campo antes de salvar.'
                    : 'Não exige CPF/CNPJ nem plano. Status inicial: Interessado.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowNewModal(false);
                  setConvertingLeadId(null);
                }}
                className="rounded-lg p-1.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="mt-4 space-y-4">
              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3.5 py-2.5 text-sm text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] mb-1.5">
                  Tipo de Contratação *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPersonType('PF');
                      setCompanyFantasyName('');
                    }}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                      personType === 'PF'
                        ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                        : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                    }`}
                  >
                    Pessoa Física (CPF)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPersonType('PJ')}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                      personType === 'PJ'
                        ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                        : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                    }`}
                  >
                    Pessoa Jurídica (CNPJ)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  {personType === 'PJ'
                    ? 'Nome Completo da Pessoa (Responsável) *'
                    : 'Nome Completo *'}
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: Fernanda Almeida Souza"
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              {personType === 'PJ' && (
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    Nome Fantasia do CNPJ *
                  </label>
                  <input
                    type="text"
                    required
                    value={companyFantasyName}
                    onChange={(e) => setCompanyFantasyName(e.target.value)}
                    placeholder="Ex.: Mercado Central / Clínica Vida"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    WhatsApp *
                  </label>
                  <input
                    type="tel"
                    required
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="Ex.: 11998765432"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    E-mail *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="cliente@email.com"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Endereço Completo *
                </label>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Rua, número, complemento, bairro e cidade"
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Senha Inicial de 6 Dígitos (definida pelo Administrador) *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Ex.: 482910"
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm font-mono-num tracking-widest focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
                <p className="mt-1 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  O interessado poderá acessar o portal imediatamente após salvar.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                <button
                  type="button"
                  onClick={() => {
                    setShowNewModal(false);
                    setConvertingLeadId(null);
                  }}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#10B981] px-5 py-2 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] transition hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Salvando...' : 'Cadastrar e Liberar Acesso'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal simples: Justificativa de Cancelamento de Interessado sem Cadastro */}
      {cancelLeadTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Cancelar Interessado sem Cadastro
                </h3>
                <p className="mt-0.5 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  {cancelLeadTarget.name || getLeadDisplayPhone(cancelLeadTarget)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancelLeadTarget(null)}
                className="rounded-lg p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmCancelLead} className="mt-4 space-y-4">
              {cancelLeadError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {cancelLeadError}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Justificativa do Cancelamento *
                </label>
                <textarea
                  rows={3}
                  required
                  value={cancelLeadReason}
                  onChange={(e) => setCancelLeadReason(e.target.value)}
                  placeholder="Informe o motivo pelo qual este interessado foi cancelado..."
                  className="mt-1.5 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                <button
                  type="button"
                  onClick={() => setCancelLeadTarget(null)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={cancellingLead}
                  className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                >
                  {cancellingLead ? 'Cancelando...' : 'Confirmar Cancelamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Administrador: Alterar Vistoria (Data, Horário e Equipe + Assinatura) */}
      {alterTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div>
                <div className="flex items-center gap-2 text-[#161918] dark:text-[#F8FAF9]">
                  <Edit3 className="h-5 w-5 text-[#047857] dark:text-[#10B981]" />
                  <h3 className="font-display text-lg font-bold">
                    Alterar Vistoria Inicial — {alterTarget.client.name}
                  </h3>
                </div>
                <p className="mt-0.5 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  Atualize data, horário ou funcionários designados e assine digitalmente como Administrador.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAlterTarget(null)}
                className="rounded-lg p-1.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {alterError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300">
                {alterError}
              </div>
            )}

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
                Funcionários a Ir nesta Vistoria
              </label>
              {employees.length === 0 ? (
                <p className="mt-1 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  Nenhum funcionário cadastrado no momento.
                </p>
              ) : (
                <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {employees.map((emp) => {
                    const checked = alterEmployeeIds.includes(emp.id);
                    return (
                      <label
                        key={emp.id}
                        className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer transition ${
                          checked
                            ? 'border-[#161918] dark:border-[#10B981]/70 bg-amber-50/40 dark:bg-amber-950/40 font-semibold text-[#161918] dark:text-[#F8FAF9] ring-1 ring-[#161918] dark:ring-[#10B981]'
                            : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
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
              <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50/40 dark:bg-amber-950/25 p-3 space-y-1.5">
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

            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/70 dark:bg-[#262B29]/70 p-4 space-y-2">
              <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                <FileSignature className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                Sua Assinatura (Administrador) para Confirmar a Alteração
              </p>
              <DigitalSignaturePad
                defaultSignerName={adminName}
                declarationText={`Confirmo como Administrador a alteração da Vistoria Inicial de ${alterTarget.client.name} para ${alterDate ? formatDateBR(alterDate) : '--'} às ${alterTime || '--'}.`}
                submitLabel="Assinar e Salvar Alteração"
                submitVariant="primary"
                submitting={alterSubmitting}
                onCancel={() => setAlterTarget(null)}
                onConfirm={(sig) => void handleConfirmAlterInspection(sig)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal Administrador: Cancelar apenas a Vistoria (sem cancelar o cadastro do cliente) */}
      {cancelInspTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#FFFFFF] dark:bg-[#1D2220] shadow-2xl border border-rose-200 dark:border-rose-900/60 overflow-hidden">
            <div className="bg-rose-700 px-5 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Ban className="h-5 w-5 text-rose-100" />
                <h3 className="font-display text-base font-bold">
                  Cancelar Vistoria
                  {cancelInspTarget.inspection?.protocol
                    ? ` (${cancelInspTarget.inspection.protocol})`
                    : cancelInspTarget.appointment?.protocol
                      ? ` (${cancelInspTarget.appointment.protocol})`
                      : ''}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCancelInspTarget(null);
                  setCancelInspReason('');
                  setCancelInspError(null);
                }}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmCancelInspection} className="p-5 space-y-4">
              <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-950 dark:text-rose-200 space-y-1">
                <p>
                  <strong>Vistoria Inicial</strong> — {cancelInspTarget.client.name}
                </p>
                {(cancelInspTarget.inspection?.date || cancelInspTarget.appointment?.date) && (
                  <p className="font-mono-num">
                    Agendada para{' '}
                    {formatDateBR(
                      cancelInspTarget.inspection?.date ||
                        cancelInspTarget.appointment?.date ||
                        '',
                    )}
                    {(cancelInspTarget.inspection?.scheduledTime ||
                      cancelInspTarget.appointment?.time) &&
                      ` às ${
                        cancelInspTarget.inspection?.scheduledTime ||
                        cancelInspTarget.appointment?.time
                      }`}
                  </p>
                )}
                <p className="text-rose-800 dark:text-rose-300">
                  Este cancelamento encerra apenas esta vistoria/agendamento.{' '}
                  <strong>O cadastro do cliente permanece ativo</strong> para remarcar quando quiser.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] mb-1">
                  Motivo do cancelamento da vistoria *
                </label>
                <textarea
                  rows={3}
                  required
                  value={cancelInspReason}
                  onChange={(e) => setCancelInspReason(e.target.value)}
                  placeholder="Ex.: Cliente pediu remarcação para outra semana / visita não necessária no momento..."
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-xs focus:border-rose-600 focus:outline-none"
                />
              </div>

              {cancelInspError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  {cancelInspError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                <button
                  type="button"
                  disabled={cancelInspSubmitting}
                  onClick={() => {
                    setCancelInspTarget(null);
                    setCancelInspReason('');
                    setCancelInspError(null);
                  }}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={cancelInspSubmitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-60 cursor-pointer"
                >
                  <Ban className="h-3.5 w-3.5" />
                  <span>
                    {cancelInspSubmitting
                      ? 'Cancelando Vistoria...'
                      : 'Confirmar Cancelamento da Vistoria'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <CancellationDossierModal
        targetUser={confirmDeleteUser}
        adminName={adminName}
        onClose={() => setConfirmDeleteUser(null)}
        onRefresh={onRefresh}
        onDeleted={async (deletedUser) => {
          await onRefresh();
          setFeedbackNotice(
            `O cadastro de ${deletedUser.name} foi cancelado com assinatura digital e registro do motivo.`,
          );
          setConfirmDeleteUser(null);
        }}
      />
    </div>
  );
};
