import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  HardHat,
  Mail,
  Phone,
  Plus,
  Search,
  Trash2,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import { formatDateBR } from '../constants';
import { getMediaUploadTimestamp } from '../mediaStore';
import { isPrimaryDirector } from '../utils/adminPermissions';
import {
  fetchCnpjDetails,
  formatCnpj,
  formatCpf,
  isValidCnpj,
  isValidCpf,
} from '../utils/documentValidator';
import { CancellationDossierModal } from './CancellationDossierModal';
import {
  StaffFinancePanel,
  getMaterialNoteFinancialValue,
  getToolNoteFinancialValue,
} from './StaffFinancePanel';
import {
  StaffIdentityPhotosField,
  StaffIdentitySignStep,
  StaffIdentityVerifiedBadge,
} from './StaffIdentityVerification';
import type {
  EmployeeMaterialNote,
  InspectionSignature,
  ToolNote,
  UserPublic,
} from '../types';

export type EmployeesSubTab = 'team' | 'finance';

interface EmployeesViewProps {
  employees: UserPublic[];
  adminName?: string;
  currentUser?: UserPublic;
  toolNotes?: ToolNote[];
  employeeMaterialNotes?: EmployeeMaterialNote[];
  initialSubTab?: EmployeesSubTab;
  initialSubTabSeq?: number;
  onRefresh: () => Promise<void>;
}

export const EmployeesView: React.FC<EmployeesViewProps> = ({
  employees,
  adminName = 'Administrador',
  currentUser,
  toolNotes = [],
  employeeMaterialNotes = [],
  initialSubTab = 'team',
  initialSubTabSeq = 0,
  onRefresh,
}) => {
  const [subTab, setSubTab] = useState<EmployeesSubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab, initialSubTabSeq]);

  const staffFinancePendingCount = useMemo(() => {
    const toolsCount = toolNotes.filter(
      (t) => getToolNoteFinancialValue(t) > 0 || t.financialDecision === 'must_return',
    ).length;
    const matsCount = employeeMaterialNotes.filter(
      (m) =>
        getMaterialNoteFinancialValue(m) > 0 ||
        m.financialDecision === 'return_required' ||
        m.financialDecision === 'pending_admin',
    ).length;
    return toolsCount + matsCount;
  }, [toolNotes, employeeMaterialNotes]);

  const resolvedCurrentUser: UserPublic = currentUser ?? {
    id: 'admin-1',
    name: adminName,
    email: '',
    whatsapp: '',
    address: '',
    role: 'admin',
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
  };

  const isMainDirector = isPrimaryDirector(resolvedCurrentUser);

  const [search, setSearch] = useState('');
  const [documentFilter, setDocumentFilter] = useState<'all' | 'CPF' | 'CNPJ'>('all');
  const [showNewModal, setShowNewModal] = useState(false);
  const [createStep, setCreateStep] = useState<'form' | 'sign'>('form');
  const [confirmDeleteEmp, setConfirmDeleteEmp] = useState<UserPublic | null>(null);
  const [expandedEmployeeIds, setExpandedEmployeeIds] = useState<Set<string>>(() => new Set());

  const toggleEmployee = (id: string) => {
    setExpandedEmployeeIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const [personType, setPersonType] = useState<'PF' | 'PJ'>('PF');
  const [cpf, setCpf] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [lookingUpCnpj, setLookingUpCnpj] = useState(false);
  const [name, setName] = useState('');
  const [companyFantasyName, setCompanyFantasyName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [specialty, setSpecialty] = useState('Elétrica, Hidráulica e Vistorias');
  const [password, setPassword] = useState('');
  const [idDocumentFront, setIdDocumentFront] = useState('');
  const [idDocumentBack, setIdDocumentBack] = useState('');
  const [identityConfirmedByDirector1, setIdentityConfirmedByDirector1] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  const isCnpjEmp = (emp: UserPublic): boolean =>
    emp.personType === 'PJ' || emp.documentType === 'CNPJ' || Boolean(emp.cnpj?.trim());

  const countCpf = employees.filter((e) => !isCnpjEmp(e)).length;
  const countCnpj = employees.filter((e) => isCnpjEmp(e)).length;

  const filtered = employees.filter((emp) => {
    if (documentFilter === 'CPF' && isCnpjEmp(emp)) return false;
    if (documentFilter === 'CNPJ' && !isCnpjEmp(emp)) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      emp.name.toLowerCase().includes(q) ||
      (emp.companyFantasyName ?? '').toLowerCase().includes(q) ||
      (emp.documentNumber ?? '').toLowerCase().includes(q) ||
      (emp.cpf ?? '').toLowerCase().includes(q) ||
      (emp.cnpj ?? '').toLowerCase().includes(q) ||
      emp.email.toLowerCase().includes(q) ||
      (emp.specialty ?? '').toLowerCase().includes(q)
    );
  });

  const openNewEmployeeModal = (initialType: 'PF' | 'PJ') => {
    setError(null);
    setCreateStep('form');
    setPersonType(initialType);
    setCpf('');
    setCnpj('');
    setLookingUpCnpj(false);
    setName('');
    setCompanyFantasyName('');
    setWhatsapp('');
    setEmail('');
    setSpecialty('Elétrica, Hidráulica e Vistorias');
    setPassword('');
    setIdDocumentFront('');
    setIdDocumentBack('');
    setIdentityConfirmedByDirector1(false);
    setShowNewModal(true);
  };

  const handleLookupCnpj = async () => {
    setError(null);
    if (!isValidCnpj(cnpj)) {
      setError('Informe um CNPJ válido (14 dígitos) para buscar os dados.');
      return;
    }
    setLookingUpCnpj(true);
    try {
      const details = await fetchCnpjDetails(cnpj);
      if (!details) {
        setError('Não foi possível consultar o CNPJ agora. Preencha o Nome Fantasia manualmente.');
        return;
      }
      if (!companyFantasyName.trim()) {
        setCompanyFantasyName(details.nome_fantasia || details.razao_social);
      }
    } finally {
      setLookingUpCnpj(false);
    }
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isMainDirector) {
      setError(
        'Somente o Diretor Máximo 1 pode conferir a foto de identidade, assinar e cadastrar colaboradores.',
      );
      return;
    }
    if (personType === 'PF' && !isValidCpf(cpf)) {
      setError('Informe um CPF válido (11 dígitos) para cadastrar o colaborador.');
      return;
    }
    if (personType === 'PJ' && !isValidCnpj(cnpj)) {
      setError('Informe um CNPJ válido (14 dígitos) para cadastrar o colaborador.');
      return;
    }
    if (personType === 'PJ' && !companyFantasyName.trim()) {
      setError('Para CNPJ, informe o Nome Completo da pessoa e o Nome Fantasia do CNPJ.');
      return;
    }
    if (password.trim().length < 6) {
      setError('A senha inicial deve conter pelo menos 6 caracteres.');
      return;
    }
    if (!idDocumentFront || !idDocumentBack) {
      setError('Anexe as fotos do Documento de Identidade (Frente e Verso) para continuar.');
      return;
    }
    if (!identityConfirmedByDirector1) {
      setError(
        'Confirme na caixa de seleção que o documento de identidade foi conferido pelo Diretor Máximo 1.',
      );
      return;
    }
    setCreateStep('sign');
  };

  const handleConfirmEmployeeSignature = async (sig: InspectionSignature) => {
    setError(null);
    setSaving(true);
    try {
      const created = await apiFetch<UserPublic>('/api/admin/employees', {
        method: 'POST',
        body: JSON.stringify({
          personType,
          cpf: personType === 'PF' ? formatCpf(cpf) : undefined,
          cnpj: personType === 'PJ' ? formatCnpj(cnpj) : undefined,
          companyFantasyName: personType === 'PJ' ? companyFantasyName.trim() : undefined,
          name,
          whatsapp,
          email,
          specialty,
          password,
          idDocumentFront,
          idDocumentBack,
          idDocumentFrontUploadedAt: getMediaUploadTimestamp(idDocumentFront),
          idDocumentBackUploadedAt: getMediaUploadTimestamp(idDocumentBack),
          identityConfirmedByDirector1: true,
          identityDirectorSignature: sig,
        }),
      });
      await onRefresh();
      setFeedbackNotice(
        `Colaborador ${created.name}${created.companyFantasyName ? ` (${created.companyFantasyName})` : ''} cadastrado com identidade conferida e assinada pelo Diretor Máximo 1! Acesso liberado com ${created.email}.`,
      );
      setCpf('');
      setCnpj('');
      setName('');
      setCompanyFantasyName('');
      setWhatsapp('');
      setEmail('');
      setSpecialty('Elétrica, Hidráulica e Vistorias');
      setPassword('');
      setIdDocumentFront('');
      setIdDocumentBack('');
      setIdentityConfirmedByDirector1(false);
      setCreateStep('form');
      setShowNewModal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar colaborador.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
            Equipe e Colaboradores
          </h2>
          <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
            Cadastre técnicos e colaboradores de campo e gerencie o controle financeiro do almoxarifado da equipe.
          </p>
        </div>

        {subTab === 'team' && (
          isMainDirector ? (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openNewEmployeeModal('PF')}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-4 w-4 text-[#10B981]" />
                <span>Colaborador por CPF</span>
              </button>
              <button
                type="button"
                onClick={() => openNewEmployeeModal('PJ')}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10B981] px-4 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] shadow-sm transition hover:bg-[#059669] whitespace-nowrap cursor-pointer"
              >
                <Building2 className="h-4 w-4" />
                <span>Colaborador por CNPJ</span>
              </button>
            </div>
          ) : (
            <span className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
              Cadastro exige identidade conferida e assinada pelo Diretor Máximo 1
            </span>
          )
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[#E2E7E4] dark:border-[#262B29] pb-3">
        <button
          type="button"
          onClick={() => setSubTab('team')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'team'
              ? 'bg-[#161918] dark:bg-[#262B29] text-white'
              : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
          }`}
        >
          <HardHat className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
          Equipe e Colaboradores ({employees.length})
        </button>

        <button
          type="button"
          onClick={() => setSubTab('finance')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'finance'
              ? 'bg-[#161918] dark:bg-[#262B29] text-white'
              : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
          }`}
        >
          <Wallet className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
          Financeiro do Almoxarifado
          {staffFinancePendingCount > 0 && (
            <span className="rounded bg-[#161918] dark:bg-[#262B29] px-1.5 py-0.5 text-[10px] font-extrabold text-[#F8FAF9] border border-[#10B981]/60">
              {staffFinancePendingCount}
            </span>
          )}
        </button>
      </div>

      {subTab === 'finance' ? (
        <StaffFinancePanel
          userRole="admin"
          currentUser={resolvedCurrentUser}
          employees={employees}
          toolNotes={toolNotes}
          employeeMaterialNotes={employeeMaterialNotes}
          onRefresh={onRefresh}
        />
      ) : (
        <>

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

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar colaborador por nome, CPF/CNPJ, e-mail..."
            className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] py-2 pl-10 pr-3.5 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#EEF2F0] dark:bg-[#262B29] p-1">
          {(
            [
              { id: 'all', label: `Todos (${employees.length})` },
              { id: 'CPF', label: `CPF (${countCpf})` },
              { id: 'CNPJ', label: `CNPJ (${countCnpj})` },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setDocumentFilter(opt.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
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

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-10 text-center space-y-2">
          <HardHat className="mx-auto h-9 w-9 text-[#BCC7C2] dark:text-[#5C6561]" />
          <p className="text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
            Nenhum colaborador encontrado.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map((emp) => {
            const isExpanded = expandedEmployeeIds.has(emp.id);
            if (!isExpanded) {
              return (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => toggleEmployee(emp.id)}
                  className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 text-[10px] font-bold text-white">
                      Colaborador
                    </span>
                    <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                      {emp.name}
                    </h3>
                    {emp.companyFantasyName && (
                      <p className="text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] truncate">
                        {emp.companyFantasyName}
                      </p>
                    )}
                    <p className="text-[11px] font-medium text-[#4B5450] dark:text-[#BCC7C2] truncate">
                      {emp.specialty || 'Manutenção Geral e Vistorias'}
                    </p>
                  </div>
                  <div className="pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[10px] text-[#747E7A] dark:text-[#747E7A] font-mono-num flex items-center justify-between gap-2">
                    <span className="truncate">{emp.documentNumber || emp.email}</span>
                    <span className="shrink-0">{formatDateBR(emp.createdAt)}</span>
                  </div>
                </button>
              );
            }

            return (
              <div
                key={emp.id}
                className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleEmployee(emp.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleEmployee(emp.id);
                    }
                  }}
                  className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3 cursor-pointer"
                >
                  <div>
                    <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                      {emp.name}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <Wrench className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981] shrink-0" />
                        <span>{emp.specialty || 'Manutenção Geral e Vistorias'}</span>
                      </span>
                      {emp.documentNumber && (
                        <>
                          <span>·</span>
                          <span className="font-mono-num">
                            {emp.documentType}: {emp.documentNumber}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-bold text-white whitespace-nowrap">
                      Colaborador
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]">
                      Recolher
                      <ChevronUp className="h-4 w-4" />
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                  {emp.companyFantasyName && (
                    <p className="flex items-center gap-2 font-semibold text-[#161918] dark:text-[#F8FAF9]">
                      <Building2 className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981] shrink-0" />
                      <span>Nome Fantasia (CNPJ): {emp.companyFantasyName}</span>
                    </p>
                  )}
                  <p className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                    <span>{emp.email}</span>
                  </p>
                  <p className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                    <span className="font-mono-num">{emp.whatsapp}</span>
                  </p>
                  <StaffIdentityVerifiedBadge user={emp} />
                </div>

                <div className="pt-3 border-t border-[#EEF2F0] dark:border-[#262B29] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[#747E7A] dark:text-[#747E7A] font-mono-num">
                    Cadastrado em {formatDateBR(emp.createdAt)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteEmp(emp)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-400 transition hover:bg-red-50 dark:hover:bg-red-950/45 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Cancelar / PDF
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal + Novo Colaborador */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Cadastrar Novo Colaborador
                </h3>
                <p className="mt-0.5 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  Acesso liberado para Agenda de Campo, Vistorias Técnicas e Chamados.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="rounded-lg p-1.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {createStep === 'sign' ? (
              <StaffIdentitySignStep
                personName={name}
                personEmail={email}
                personDocLabel={
                  personType === 'PJ' ? formatCnpj(cnpj) : formatCpf(cpf)
                }
                roleLabel="Funcionário / Colaborador"
                directorName={resolvedCurrentUser.name}
                idFront={idDocumentFront}
                idBack={idDocumentBack}
                submitLabel="Assinar e Cadastrar Colaborador"
                submitting={saving}
                error={error}
                onBack={() => {
                  setError(null);
                  setCreateStep('form');
                }}
                onConfirmSignature={handleConfirmEmployeeSignature}
              />
            ) : (
              <form onSubmit={handleCreate} className="mt-4 space-y-4">
                {error && (
                  <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3.5 py-2.5 text-sm text-red-800 dark:text-red-300">
                    {error}
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] mb-1.5">
                    Tipo de Cadastro *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPersonType('PF');
                        setCnpj('');
                        setCompanyFantasyName('');
                      }}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                        personType === 'PF'
                          ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                          : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                      }`}
                    >
                      Cadastro por CPF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPersonType('PJ');
                        setCpf('');
                      }}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                        personType === 'PJ'
                          ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                          : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                      }`}
                    >
                      Cadastro por CNPJ
                    </button>
                  </div>
                </div>

                {personType === 'PF' ? (
                  <div>
                    <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                      CPF *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={cpf}
                      onChange={(e) => setCpf(formatCpf(e.target.value))}
                      placeholder="000.000.000-00"
                      maxLength={14}
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                      CNPJ *
                    </label>
                    <div className="mt-1 flex gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        value={cnpj}
                        onChange={(e) => setCnpj(formatCnpj(e.target.value))}
                        placeholder="00.000.000/0000-00"
                        maxLength={18}
                        className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={lookingUpCnpj || !isValidCnpj(cnpj)}
                        onClick={() => void handleLookupCnpj()}
                        className="shrink-0 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] px-3 py-2 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] disabled:opacity-50 cursor-pointer"
                      >
                        {lookingUpCnpj ? 'Buscando...' : 'Consultar'}
                      </button>
                    </div>
                  </div>
                )}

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
                    placeholder="Ex.: Marcos Vinícius Ferreira"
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
                      placeholder="Ex.: Ferreira Instalações / Clínica Técnica"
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
                      placeholder="Ex.: 11991234567"
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                      E-mail de Acesso *
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="tecnico@fabikpremium.com.br"
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    Especialidade Técnica
                  </label>
                  <input
                    type="text"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    placeholder="Ex.: Elétrica, Hidráulica, Climatização e Vistorias"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    Senha Inicial (mínimo 6 caracteres) *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Ex.: Fabik#2026"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>

                <StaffIdentityPhotosField
                  idFront={idDocumentFront}
                  idBack={idDocumentBack}
                  confirmedByDirector={identityConfirmedByDirector1}
                  directorName={resolvedCurrentUser.name}
                  roleLabel="funcionário"
                  storageKeyPrefix="emp-id"
                  onChangeFront={setIdDocumentFront}
                  onChangeBack={setIdDocumentBack}
                  onChangeConfirmed={setIdentityConfirmedByDirector1}
                />

                <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                  <button
                    type="button"
                    onClick={() => setShowNewModal(false)}
                    className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-lg bg-[#10B981] px-5 py-2 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] transition hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                  >
                    Avançar para Conferência e Assinatura →
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <CancellationDossierModal
        targetUser={confirmDeleteEmp}
        adminName={adminName}
        onClose={() => setConfirmDeleteEmp(null)}
        onDeleted={async (deletedUser) => {
          await onRefresh();
          setFeedbackNotice(
            `Desligamento de ${deletedUser.name} registrado com assinatura digital e acesso revogado.`,
          );
          setConfirmDeleteEmp(null);
        }}
      />
        </>
      )}
    </div>
  );
};
