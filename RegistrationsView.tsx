import React, { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  ChevronUp,
  Crown,
  Download,
  HardHat,
  Lock,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import { PLAN_META, formatDateBR, formatDateTimeBR } from '../constants';
import { getMediaUploadTimestamp } from '../mediaStore';
import {
  ADMIN_AREA_ACTION_OPTIONS,
  ADMIN_AREA_OPTIONS,
  ADMIN_AREA_PRESETS,
  deriveLegacyServicesFromAreaActions,
  getActionsForArea,
  getAreaActionLabel,
  getAreaLabel,
  getDefaultActionsForArea,
  getEffectiveAreaActionsForUser,
  hasAdminServiceAccess,
  isDirectorUser,
  isPrimaryDirector,
} from '../utils/adminPermissions';
import { downloadCancellationTermPdf } from '../utils/clientDataExport';
import {
  fetchCnpjDetails,
  formatCnpj,
  formatCpf,
  isValidCnpj,
  isValidCpf,
  sanitizeAddressDisplay,
} from '../utils/documentValidator';
import { CancellationDossierModal } from './CancellationDossierModal';
import { DirectorCancellationModal } from './DirectorCancellationModal';
import {
  StaffIdentityPhotosField,
  StaffIdentitySignStep,
  StaffIdentityVerifiedBadge,
} from './StaffIdentityVerification';
import type {
  AdminAreaActionKey,
  AdminAreaKey,
  InspectionSignature,
  UserPublic,
  UserRole,
} from '../types';

interface RegistrationsViewProps {
  currentUser: UserPublic;
  clients: UserPublic[];
  employees: UserPublic[];
  admins: UserPublic[];
  clientIdsWithHistory?: Set<string>;
  onRefresh: () => Promise<void>;
}

type SectionKey = 'clients' | 'employees' | 'admins';

export const RegistrationsView: React.FC<RegistrationsViewProps> = ({
  currentUser,
  clients,
  employees,
  admins,
  clientIdsWithHistory,
  onRefresh,
}) => {
  const canManageAdmins = isDirectorUser(currentUser);
  const isMainDirector = isPrimaryDirector(currentUser);
  const canCreateEditRecords = hasAdminServiceAccess(currentUser, 'create_edit_records');
  const canCancelDeleteRecords = hasAdminServiceAccess(currentUser, 'cancel_delete_records');

  const [activeSection, setActiveSection] = useState<SectionKey>('clients');
  const effectiveSection: SectionKey =
    !canManageAdmins && activeSection === 'admins' ? 'clients' : activeSection;

  const [documentFilter, setDocumentFilter] = useState<'all' | 'CPF' | 'CNPJ'>('all');
  const [search, setSearch] = useState('');
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [expandedPersonIds, setExpandedPersonIds] = useState<Set<string>>(() => new Set());
  const [confirmCancelTarget, setConfirmCancelTarget] = useState<UserPublic | null>(null);
  const [confirmCancelDirector2, setConfirmCancelDirector2] = useState<UserPublic | null>(null);

  const isClientOnlyInteressado = (client: UserPublic): boolean =>
    client.status === 'Interessado' && !(clientIdsWithHistory?.has(client.id) ?? false);

  const togglePerson = (id: string) => {
    setExpandedPersonIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Create Modal state
  const [createRole, setCreateRole] = useState<UserRole | null>(null);
  const [createStep, setCreateStep] = useState<'form' | 'sign'>('form');
  const [createPersonType, setCreatePersonType] = useState<'PF' | 'PJ'>('PF');
  const [createCpf, setCreateCpf] = useState('');
  const [createCnpj, setCreateCnpj] = useState('');
  const [lookingUpCnpj, setLookingUpCnpj] = useState(false);
  const [name, setName] = useState('');
  const [companyFantasyName, setCompanyFantasyName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [specialty, setSpecialty] = useState('Elétrica, Hidráulica e Vistorias');
  const [createAreaName, setCreateAreaName] = useState('');
  const [createAllowedAreas, setCreateAllowedAreas] = useState<AdminAreaKey[]>(['overview']);
  const [createAllowedAreaActions, setCreateAllowedAreaActions] = useState<AdminAreaActionKey[]>([
    'overview_view_metrics',
  ]);
  const [password, setPassword] = useState('');
  const [createIdFront, setCreateIdFront] = useState('');
  const [createIdBack, setCreateIdBack] = useState('');
  const [createIdConfirmed, setCreateIdConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Edit Modal state
  const [editingUser, setEditingUser] = useState<UserPublic | null>(null);
  const [editStep, setEditStep] = useState<'form' | 'sign'>('form');
  const [editPersonType, setEditPersonType] = useState<'PF' | 'PJ'>('PF');
  const [editCpf, setEditCpf] = useState('');
  const [editCnpj, setEditCnpj] = useState('');
  const [lookingUpEditCnpj, setLookingUpEditCnpj] = useState(false);
  const [editName, setEditName] = useState('');
  const [editCompanyFantasyName, setEditCompanyFantasyName] = useState('');
  const [editWhatsapp, setEditWhatsapp] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editSpecialty, setEditSpecialty] = useState('');
  const [editAreaName, setEditAreaName] = useState('');
  const [editAllowedAreas, setEditAllowedAreas] = useState<AdminAreaKey[]>(['overview']);
  const [editAllowedAreaActions, setEditAllowedAreaActions] = useState<AdminAreaActionKey[]>([]);
  const [editPassword, setEditPassword] = useState('');
  const [editIdFront, setEditIdFront] = useState('');
  const [editIdBack, setEditIdBack] = useState('');
  const [editIdConfirmed, setEditIdConfirmed] = useState(false);

  // Modal de preenchimento / edição do 2º Diretor (somente Diretor Principal)
  const [slot2ModalMode, setSlot2ModalMode] = useState<'assign' | 'edit' | null>(null);
  const [slot2Step, setSlot2Step] = useState<'form' | 'sign'>('form');
  const [slot2Name, setSlot2Name] = useState('');
  const [slot2Whatsapp, setSlot2Whatsapp] = useState('');
  const [slot2Email, setSlot2Email] = useState('');
  const [slot2Address, setSlot2Address] = useState('');
  const [slot2Password, setSlot2Password] = useState('');
  const [slot2IdFront, setSlot2IdFront] = useState('');
  const [slot2IdBack, setSlot2IdBack] = useState('');
  const [slot2IdConfirmed, setSlot2IdConfirmed] = useState(false);
  const [savingSlot2, setSavingSlot2] = useState(false);
  const [slot2Error, setSlot2Error] = useState<string | null>(null);

  // Reset all data modal state
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resettingData, setResettingData] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const directorSlot1 =
    admins.find((a) => a.directorSlot === 1 || a.id === 'usr-admin-1') ?? null;
  const directorSlot2 =
    admins.find((a) => a.directorSlot === 2 || a.id === 'usr-director-2') ?? null;
  const areaManagers = admins.filter((a) => !isDirectorUser(a));

  const sectionItems =
    effectiveSection === 'clients'
      ? clients
      : effectiveSection === 'employees'
        ? employees
        : areaManagers;

  const isCnpjRecord = (item: UserPublic): boolean =>
    item.personType === 'PJ' ||
    item.documentType === 'CNPJ' ||
    Boolean(item.cnpj?.trim());

  const countCpf = sectionItems.filter((item) => !isCnpjRecord(item)).length;
  const countCnpj = sectionItems.filter((item) => isCnpjRecord(item)).length;

  const filteredItems = sectionItems.filter((item) => {
    if (effectiveSection === 'clients' || effectiveSection === 'employees') {
      if (documentFilter === 'CPF' && isCnpjRecord(item)) return false;
      if (documentFilter === 'CNPJ' && !isCnpjRecord(item)) return false;
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const areaTokens = (item.allowedAreas ?? []).map((k) => getAreaLabel(k).toLowerCase()).join(' ');
    return (
      item.name.toLowerCase().includes(q) ||
      (item.companyFantasyName ?? '').toLowerCase().includes(q) ||
      (item.companyName ?? '').toLowerCase().includes(q) ||
      (item.documentNumber ?? '').toLowerCase().includes(q) ||
      (item.cpf ?? '').toLowerCase().includes(q) ||
      (item.cnpj ?? '').toLowerCase().includes(q) ||
      item.email.toLowerCase().includes(q) ||
      item.whatsapp.toLowerCase().includes(q) ||
      item.address.toLowerCase().includes(q) ||
      (item.specialty ?? '').toLowerCase().includes(q) ||
      (item.areaName ?? '').toLowerCase().includes(q) ||
      areaTokens.includes(q)
    );
  });

  const openCreateModal = (role: UserRole, initialPersonType: 'PF' | 'PJ' = 'PF') => {
    setCreateRole(role);
    setCreateStep('form');
    setCreatePersonType(initialPersonType);
    setCreateCpf('');
    setCreateCnpj('');
    setLookingUpCnpj(false);
    setName('');
    setCompanyFantasyName('');
    setWhatsapp('');
    setEmail('');
    setAddress('');
    setSpecialty('Elétrica, Hidráulica e Vistorias');
    setCreateAreaName('');
    setCreateAllowedAreas(['overview']);
    setCreateAllowedAreaActions(['overview_view_metrics']);
    setPassword('');
    setCreateIdFront('');
    setCreateIdBack('');
    setCreateIdConfirmed(false);
    setModalError(null);
  };

  const openEditModal = (u: UserPublic) => {
    setEditingUser(u);
    setEditStep('form');
    setEditPersonType(u.personType === 'PJ' || u.documentType === 'CNPJ' ? 'PJ' : 'PF');
    setEditCpf(u.cpf ?? (u.documentType === 'CPF' ? u.documentNumber ?? '' : ''));
    setEditCnpj(u.cnpj ?? (u.documentType === 'CNPJ' ? u.documentNumber ?? '' : ''));
    setLookingUpEditCnpj(false);
    setEditName(u.name);
    setEditCompanyFantasyName(u.companyFantasyName ?? '');
    setEditWhatsapp(u.whatsapp);
    setEditEmail(u.email);
    setEditAddress(sanitizeAddressDisplay(u.address));
    setEditSpecialty(u.specialty ?? '');
    setEditAreaName(u.areaName ?? '');
    setEditAllowedAreas(u.allowedAreas && u.allowedAreas.length > 0 ? u.allowedAreas : ['overview']);
    setEditAllowedAreaActions(getEffectiveAreaActionsForUser(u));
    setEditPassword('');
    setEditIdFront(u.idDocumentFront ?? '');
    setEditIdBack(u.idDocumentBack ?? '');
    setEditIdConfirmed(false);
    setModalError(null);
  };

  const openSlot2Modal = (mode: 'assign' | 'edit') => {
    setSlot2ModalMode(mode);
    setSlot2Step('form');
    if (mode === 'edit' && directorSlot2 && directorSlot2.directorSlotStatus !== 'cancelled') {
      setSlot2Name(directorSlot2.name);
      setSlot2Whatsapp(directorSlot2.whatsapp);
      setSlot2Email(directorSlot2.email);
      setSlot2Address(sanitizeAddressDisplay(directorSlot2.address));
      setSlot2IdFront(directorSlot2.idDocumentFront ?? '');
      setSlot2IdBack(directorSlot2.idDocumentBack ?? '');
    } else {
      setSlot2Name('');
      setSlot2Whatsapp('');
      setSlot2Email('');
      setSlot2Address('Gestão Administrativa Fabik Premium');
      setSlot2IdFront('');
      setSlot2IdBack('');
    }
    setSlot2IdConfirmed(false);
    setSlot2Password('');
    setSlot2Error(null);
  };

  const handleLookupCreateCnpj = async () => {
    setModalError(null);
    if (!isValidCnpj(createCnpj)) {
      setModalError('Informe um CNPJ válido (14 dígitos) para buscar os dados.');
      return;
    }
    setLookingUpCnpj(true);
    try {
      const details = await fetchCnpjDetails(createCnpj);
      if (!details) {
        setModalError('Não foi possível consultar o CNPJ agora. Preencha o Nome Fantasia manualmente.');
        return;
      }
      if (!companyFantasyName.trim()) {
        setCompanyFantasyName(details.nome_fantasia || details.razao_social);
      }
      if (createRole === 'client' && !address.trim() && details.endereco_completo) {
        setAddress(sanitizeAddressDisplay(details.endereco_completo));
      }
    } finally {
      setLookingUpCnpj(false);
    }
  };

  const handleLookupEditCnpj = async () => {
    setModalError(null);
    if (!isValidCnpj(editCnpj)) {
      setModalError('Informe um CNPJ válido (14 dígitos) para buscar os dados.');
      return;
    }
    setLookingUpEditCnpj(true);
    try {
      const details = await fetchCnpjDetails(editCnpj);
      if (!details) {
        setModalError('Não foi possível consultar o CNPJ agora. Preencha o Nome Fantasia manualmente.');
        return;
      }
      if (!editCompanyFantasyName.trim()) {
        setEditCompanyFantasyName(details.nome_fantasia || details.razao_social);
      }
    } finally {
      setLookingUpEditCnpj(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createRole) return;
    setModalError(null);

    const supportsCpfCnpj = createRole === 'client' || createRole === 'employee';
    if (supportsCpfCnpj && createPersonType === 'PF' && !isValidCpf(createCpf)) {
      setModalError('Informe um CPF válido (11 dígitos) para concluir o cadastro.');
      return;
    }
    if (supportsCpfCnpj && createPersonType === 'PJ' && !isValidCnpj(createCnpj)) {
      setModalError('Informe um CNPJ válido (14 dígitos) para concluir o cadastro.');
      return;
    }
    if (supportsCpfCnpj && createPersonType === 'PJ' && !companyFantasyName.trim()) {
      setModalError('Para CNPJ, informe o Nome Completo da pessoa e o Nome Fantasia do CNPJ.');
      return;
    }
    if (createRole === 'client' && !/^\d{6}$/.test(password.trim())) {
      setModalError('Para clientes, a senha inicial deve ter exatamente 6 dígitos numéricos.');
      return;
    }
    if (createRole !== 'client' && password.trim().length < 6) {
      setModalError('A senha inicial deve conter pelo menos 6 caracteres.');
      return;
    }

    if (createRole === 'admin') {
      if (createAreaName.trim().length < 2) {
        setModalError('Informe o nome da área do Gestor (ex.: Almoxarifado, Financeiro).');
        return;
      }
      if (createAllowedAreas.length === 0) {
        setModalError('Selecione pelo menos uma área do sistema para liberar o acesso deste Gestor.');
        return;
      }
    }

    if (createRole === 'employee' || createRole === 'admin') {
      if (!isMainDirector) {
        setModalError(
          'Somente o Diretor Máximo 1 pode conferir a foto de identidade, assinar e cadastrar funcionários ou gestores.',
        );
        return;
      }
      if (!createIdFront || !createIdBack) {
        setModalError('Anexe as fotos do Documento de Identidade (Frente e Verso) para continuar.');
        return;
      }
      if (!createIdConfirmed) {
        setModalError(
          'Marque a confirmação de conferência do documento de identidade pelo Diretor Máximo 1.',
        );
        return;
      }
      setCreateStep('sign');
      return;
    }

    setSaving(true);
    try {
      const created = await apiFetch<UserPublic>('/api/admin/interessados', {
        method: 'POST',
        body: JSON.stringify({
          personType: createPersonType,
          cpf: createPersonType === 'PF' ? formatCpf(createCpf) : undefined,
          cnpj: createPersonType === 'PJ' ? formatCnpj(createCnpj) : undefined,
          name,
          companyFantasyName: createPersonType === 'PJ' ? companyFantasyName.trim() : undefined,
          whatsapp,
          email,
          address: sanitizeAddressDisplay(address),
          password,
        }),
      });
      setFeedbackNotice(
        `Cliente ${created.name}${created.companyFantasyName ? ` (${created.companyFantasyName})` : ''} cadastrado por ${createPersonType === 'PJ' ? 'CNPJ' : 'CPF'}! Acesso liberado em "Acesso para Cliente" com ${created.email}.`,
      );
      await onRefresh();
      setCreateRole(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erro ao salvar cadastro.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateStaffWithSignature = async (sig: InspectionSignature) => {
    if (!createRole || (createRole !== 'employee' && createRole !== 'admin')) return;
    setModalError(null);
    setSaving(true);
    try {
      const identityPayload = {
        idDocumentFront: createIdFront,
        idDocumentBack: createIdBack,
        idDocumentFrontUploadedAt: getMediaUploadTimestamp(createIdFront),
        idDocumentBackUploadedAt: getMediaUploadTimestamp(createIdBack),
        identityConfirmedByDirector1: true,
        identityDirectorSignature: sig,
      };
      if (createRole === 'employee') {
        const created = await apiFetch<UserPublic>('/api/admin/employees', {
          method: 'POST',
          body: JSON.stringify({
            personType: createPersonType,
            cpf: createPersonType === 'PF' ? formatCpf(createCpf) : undefined,
            cnpj: createPersonType === 'PJ' ? formatCnpj(createCnpj) : undefined,
            companyFantasyName: createPersonType === 'PJ' ? companyFantasyName.trim() : undefined,
            name,
            whatsapp,
            email,
            specialty,
            password,
            ...identityPayload,
          }),
        });
        setFeedbackNotice(
          `Funcionário ${created.name}${created.companyFantasyName ? ` (${created.companyFantasyName})` : ''} cadastrado com identidade conferida e assinada pelo Diretor Máximo 1! Acesso liberado com ${created.email}.`,
        );
      } else {
        const filteredAreaActions = createAllowedAreaActions.filter((actKey) => {
          const opt = ADMIN_AREA_ACTION_OPTIONS.find((item) => item.key === actKey);
          return Boolean(opt && createAllowedAreas.includes(opt.areaKey));
        });
        const created = await apiFetch<UserPublic>('/api/admin/admins', {
          method: 'POST',
          body: JSON.stringify({
            name,
            whatsapp,
            email,
            address: sanitizeAddressDisplay(address),
            areaName: createAreaName.trim(),
            allowedAreas: createAllowedAreas,
            allowedAreaActions: filteredAreaActions,
            allowedServices: deriveLegacyServicesFromAreaActions(filteredAreaActions),
            password,
            ...identityPayload,
          }),
        });
        setFeedbackNotice(
          `Gestor de Área (${created.areaName || createAreaName.trim()}) ${created.name} cadastrado com identidade conferida e assinada pelo Diretor Máximo 1! Acesso liberado com ${created.email}.`,
        );
      }
      await onRefresh();
      setCreateRole(null);
      setCreateStep('form');
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erro ao salvar cadastro.');
    } finally {
      setSaving(false);
    }
  };

  const submitEditRequest = async (identitySignature?: InspectionSignature) => {
    if (!editingUser) return;
    const supportsCpfCnpj = editingUser.role === 'client' || editingUser.role === 'employee';
    const isEditingAreaManager = editingUser.role === 'admin' && !isDirectorUser(editingUser);
    const existingEditingCpf = (
      editingUser.cpf ||
      (editingUser.documentType === 'CPF' ? editingUser.documentNumber : '') ||
      ''
    ).trim();

    setSaving(true);
    try {
      const updated = await apiFetch<UserPublic>(`/api/admin/users/${editingUser.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editName,
          whatsapp: editWhatsapp,
          email: editEmail,
          address: sanitizeAddressDisplay(editAddress),
          specialty: editSpecialty,
          personType: supportsCpfCnpj ? editPersonType : undefined,
          cpf:
            supportsCpfCnpj && editPersonType === 'PF'
              ? existingEditingCpf
                ? formatCpf(existingEditingCpf)
                : editCpf.trim()
                  ? formatCpf(editCpf)
                  : ''
              : undefined,
          cnpj:
            supportsCpfCnpj && editPersonType === 'PJ'
              ? editCnpj.trim()
                ? formatCnpj(editCnpj)
                : ''
              : undefined,
          companyFantasyName: supportsCpfCnpj
            ? editPersonType === 'PJ'
              ? editCompanyFantasyName.trim()
              : ''
            : undefined,
          areaName: isEditingAreaManager ? editAreaName.trim() : undefined,
          allowedAreas: isEditingAreaManager ? editAllowedAreas : undefined,
          allowedAreaActions: isEditingAreaManager
            ? editAllowedAreaActions.filter((actKey) => {
                const opt = ADMIN_AREA_ACTION_OPTIONS.find((item) => item.key === actKey);
                return Boolean(opt && editAllowedAreas.includes(opt.areaKey));
              })
            : undefined,
          allowedServices: isEditingAreaManager
            ? deriveLegacyServicesFromAreaActions(
                editAllowedAreaActions.filter((actKey) => {
                  const opt = ADMIN_AREA_ACTION_OPTIONS.find((item) => item.key === actKey);
                  return Boolean(opt && editAllowedAreas.includes(opt.areaKey));
                }),
              )
            : undefined,
          password: editPassword.trim() || undefined,
          ...(identitySignature
            ? {
                idDocumentFront: editIdFront,
                idDocumentBack: editIdBack,
                idDocumentFrontUploadedAt: getMediaUploadTimestamp(editIdFront),
                idDocumentBackUploadedAt: getMediaUploadTimestamp(editIdBack),
                identityConfirmedByDirector1: true,
                identityDirectorSignature: identitySignature,
              }
            : {}),
        }),
      });
      await onRefresh();
      setFeedbackNotice(`Cadastro de ${updated.name} atualizado com sucesso.`);
      setEditingUser(null);
      setEditStep('form');
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erro ao atualizar cadastro.');
    } finally {
      setSaving(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setModalError(null);
    const supportsCpfCnpj = editingUser.role === 'client' || editingUser.role === 'employee';
    const isEditingAreaManager = editingUser.role === 'admin' && !isDirectorUser(editingUser);
    if (supportsCpfCnpj && editPersonType === 'PF' && editCpf.trim() && !isValidCpf(editCpf)) {
      setModalError('Informe um CPF válido (11 dígitos) ou deixe em branco.');
      return;
    }
    if (supportsCpfCnpj && editPersonType === 'PJ' && editCnpj.trim() && !isValidCnpj(editCnpj)) {
      setModalError('Informe um CNPJ válido (14 dígitos) ou deixe em branco.');
      return;
    }
    if (supportsCpfCnpj && editPersonType === 'PJ' && !editCompanyFantasyName.trim()) {
      setModalError('Para CNPJ, informe o Nome Fantasia do CNPJ.');
      return;
    }
    if (isEditingAreaManager) {
      if (editAreaName.trim().length < 2) {
        setModalError('Informe o nome da área de atuação do Gestor.');
        return;
      }
      if (editAllowedAreas.length === 0) {
        setModalError('Selecione pelo menos uma área do sistema para o Gestor.');
        return;
      }
    }
    if (editPassword.trim() && editPassword.trim().length < 6) {
      setModalError('A nova senha deve conter pelo menos 6 caracteres.');
      return;
    }

    const canVerifyIdentityOnEdit =
      isMainDirector &&
      (editingUser.role === 'employee' ||
        (editingUser.role === 'admin' && editingUser.directorSlot !== 1));
    const hasTouchedIdentity =
      editIdFront !== (editingUser.idDocumentFront ?? '') ||
      editIdBack !== (editingUser.idDocumentBack ?? '') ||
      editIdConfirmed;

    if (canVerifyIdentityOnEdit && hasTouchedIdentity) {
      if (!editIdFront || !editIdBack) {
        setModalError('Anexe ambas as fotos do Documento de Identidade (Frente e Verso).');
        return;
      }
      if (!editIdConfirmed) {
        setModalError(
          'Marque a confirmação de conferência do documento de identidade pelo Diretor Máximo 1.',
        );
        return;
      }
      setEditStep('sign');
      return;
    }

    await submitEditRequest();
  };

  const submitSlot2Request = async (identitySignature?: InspectionSignature) => {
    if (!slot2ModalMode) return;
    setSlot2Error(null);
    setSavingSlot2(true);
    try {
      const updated = await apiFetch<UserPublic>('/api/admin/directors/2/assign', {
        method: 'PUT',
        body: JSON.stringify({
          name: slot2Name.trim(),
          whatsapp: slot2Whatsapp.trim(),
          email: slot2Email.trim(),
          address: sanitizeAddressDisplay(slot2Address),
          password: slot2Password.trim() || undefined,
          ...(identitySignature
            ? {
                idDocumentFront: slot2IdFront,
                idDocumentBack: slot2IdBack,
                idDocumentFrontUploadedAt: getMediaUploadTimestamp(slot2IdFront),
                idDocumentBackUploadedAt: getMediaUploadTimestamp(slot2IdBack),
                identityConfirmedByDirector1: true,
                identityDirectorSignature: identitySignature,
              }
            : {}),
        }),
      });
      await onRefresh();
      setFeedbackNotice(
        slot2ModalMode === 'assign'
          ? `2º Diretor (${updated.name}) cadastrado na vaga fixa com identidade conferida e assinada pelo Diretor Máximo 1!`
          : `Dados do 2º Diretor (${updated.name}) atualizados com sucesso.`,
      );
      setSlot2ModalMode(null);
      setSlot2Step('form');
    } catch (err) {
      setSlot2Error(err instanceof Error ? err.message : 'Erro ao salvar dados do 2º Diretor.');
    } finally {
      setSavingSlot2(false);
    }
  };

  const handleSaveSlot2Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slot2ModalMode) return;
    setSlot2Error(null);
    if (!slot2Name.trim() || !slot2Whatsapp.trim() || !slot2Email.trim()) {
      setSlot2Error('Preencha Nome Completo, WhatsApp e E-mail do 2º Diretor.');
      return;
    }
    if (slot2ModalMode === 'assign' && slot2Password.trim().length < 6) {
      setSlot2Error('Informe uma senha inicial de no mínimo 6 caracteres.');
      return;
    }
    if (slot2Password.trim() && slot2Password.trim().length < 6) {
      setSlot2Error('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }

    const slot2HasVerifiedId = Boolean(
      directorSlot2?.idDocumentFront &&
        directorSlot2?.idDocumentBack &&
        directorSlot2?.identityDirectorSignature,
    );
    const hasTouchedSlot2Id =
      slot2IdFront !== (directorSlot2?.idDocumentFront ?? '') ||
      slot2IdBack !== (directorSlot2?.idDocumentBack ?? '') ||
      slot2IdConfirmed;
    const requiresSignature =
      slot2ModalMode === 'assign' || !slot2HasVerifiedId || hasTouchedSlot2Id;

    if (requiresSignature) {
      if (!isMainDirector) {
        setSlot2Error(
          'Somente o Diretor Máximo 1 pode conferir a foto de identidade, assinar e cadastrar o 2º Diretor.',
        );
        return;
      }
      if (!slot2IdFront || !slot2IdBack) {
        setSlot2Error('Anexe as fotos do Documento de Identidade (Frente e Verso) do 2º Diretor.');
        return;
      }
      if (!slot2IdConfirmed) {
        setSlot2Error(
          'Marque a confirmação de conferência do documento de identidade pelo Diretor Máximo 1.',
        );
        return;
      }
      setSlot2Step('sign');
      return;
    }

    await submitSlot2Request();
  };

  const sectionMeta = {
    clients: {
      title: 'Clientes',
      subtitle: 'Interessados, imóveis em vistoria e assinantes com login ativo.',
      addLabel: '+ Novo Cliente',
      role: 'client' as UserRole,
      icon: UserCheck,
    },
    employees: {
      title: 'Funcionários',
      subtitle: 'Colaboradores técnicos com acesso à Agenda de Campo, Vistorias e Chamados.',
      addLabel: '+ Novo Funcionário',
      role: 'employee' as UserRole,
      icon: HardHat,
    },
    admins: {
      title: 'Diretores e Gestores de Área',
      subtitle: 'Dois Diretores fixos e Gestores de Área com permissões e serviços escolhidos por você.',
      addLabel: '+ Novo Gestor de Área',
      role: 'admin' as UserRole,
      icon: ShieldCheck,
    },
  }[effectiveSection];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
            Cadastros Gerais
          </h2>
          <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
            {canManageAdmins
              ? 'Gerencie Clientes, Funcionários, os 2 Diretores fixos e os Gestores de Área com permissões personalizadas.'
              : 'Gerencie os cadastros de Clientes e Funcionários liberados para sua área.'}
          </p>
        </div>

        {effectiveSection === 'admins' ? (
          isMainDirector ? (
            <button
              type="button"
              onClick={() => openCreateModal('admin')}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10B981] px-4 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] shadow-sm transition hover:bg-[#059669] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{sectionMeta.addLabel}</span>
            </button>
          ) : (
            canManageAdmins && (
              <span className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                Somente o Diretor Máximo 1 pode cadastrar Gestores e Administradores
              </span>
            )
          )
        ) : effectiveSection === 'employees' ? (
          isMainDirector ? (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openCreateModal('employee', 'PF')}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-4 w-4 text-[#10B981]" />
                <span>Funcionário por CPF</span>
              </button>
              <button
                type="button"
                onClick={() => openCreateModal('employee', 'PJ')}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10B981] px-4 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] shadow-sm transition hover:bg-[#059669] whitespace-nowrap cursor-pointer"
              >
                <Building2 className="h-4 w-4" />
                <span>Funcionário por CNPJ</span>
              </button>
            </div>
          ) : (
            canCreateEditRecords && (
              <span className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                Cadastro de funcionário exige identidade conferida e assinada pelo Diretor Máximo 1
              </span>
            )
          )
        ) : (
          canCreateEditRecords && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openCreateModal(sectionMeta.role, 'PF')}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-4 w-4 text-[#10B981]" />
                <span>Cliente por CPF</span>
              </button>
              <button
                type="button"
                onClick={() => openCreateModal(sectionMeta.role, 'PJ')}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10B981] px-4 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] shadow-sm transition hover:bg-[#059669] whitespace-nowrap cursor-pointer"
              >
                <Building2 className="h-4 w-4" />
                <span>Cliente por CNPJ</span>
              </button>
            </div>
          )
        )}
      </div>

      {/* Seções: Clientes, Funcionários e (somente para Diretores) Diretores / Gestores de Área */}
      <div
        className={`grid grid-cols-1 ${canManageAdmins ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-4`}
        role="tablist"
        aria-label="Seções de cadastro"
      >
        {(
          [
            {
              key: 'clients' as SectionKey,
              label: 'Clientes',
              count: clients.length,
              desc: 'Interessados e assinantes',
              icon: UserCheck,
            },
            {
              key: 'employees' as SectionKey,
              label: 'Funcionários',
              count: employees.length,
              desc: 'Colaboradores de campo',
              icon: HardHat,
            },
            ...(canManageAdmins
              ? [
                  {
                    key: 'admins' as SectionKey,
                    label: 'Diretores e Gestores',
                    count: admins.filter(
                      (a) => a.directorSlotStatus !== 'cancelled' && Boolean(a.email?.trim()),
                    ).length,
                    desc: '2 Diretores fixos e Gestores de Área',
                    icon: ShieldCheck,
                  },
                ]
              : []),
          ]
        ).map((sec) => {
          const Icon = sec.icon;
          const active = effectiveSection === sec.key;
          return (
            <button
              key={sec.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveSection(sec.key);
                setDocumentFilter('all');
                setSearch('');
                setPageError(null);
                setExpandedPersonIds(new Set());
              }}
              className={`rounded-xl border p-4 text-left transition cursor-pointer ${
                active
                  ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                  : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#222725] dark:text-[#EEF2F0] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-display text-base font-bold">
                  <Icon
                    className={`h-4 w-4 ${active ? 'text-[#10B981]' : 'text-[#161918] dark:text-[#F8FAF9]'}`}
                  />
                  {sec.label}
                </span>
                <span
                  className={`rounded px-2 py-0.5 text-xs font-bold font-mono-num ${
                    active
                      ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                      : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#161918] dark:text-[#F8FAF9]'
                  }`}
                >
                  {sec.count}
                </span>
              </div>
              <p
                className={`mt-1.5 text-xs ${
                  active ? 'text-white/80' : 'text-[#5C6561] dark:text-[#9CA6A1]'
                }`}
              >
                {sec.desc}
              </p>
            </button>
          );
        })}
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

      {pageError && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300">
          {pageError}
        </div>
      )}

      {/* Diretores Fixos (2 Vagas Permanentes) — visível na aba Diretores e Gestores */}
      {effectiveSection === 'admins' && canManageAdmins && (
        <div className="space-y-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/35 dark:bg-amber-950/40 p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-200/80 pb-3">
            <div>
              <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
                <Crown className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                <span>Diretores Fixos da Plataforma (2 Vagas Permanentes)</span>
              </h3>
              <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2] mt-0.5">
                O 1º Diretor é o Diretor Principal e não pode ser removido. O 2º Diretor possui uma aba fixa permanente: o Diretor Principal pode cancelar apenas seus dados mediante assinatura de termo e preencher outro diretor quando desejar.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {/* Slot 1 — Diretor Principal */}
            {directorSlot1 && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-2.5">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                        1º Diretor · Diretor Principal · Fixo
                      </p>
                      <h4 className="mt-0.5 font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                        {directorSlot1.name}
                      </h4>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 text-[10px] font-bold text-[#F8FAF9] border border-[#10B981]/60 shrink-0">
                      <Crown className="h-3 w-3" />
                      {directorSlot1.id === currentUser.id ? 'Principal (Você)' : 'Principal'}
                    </span>
                  </div>

                  <div className="space-y-1 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                    <p className="flex items-center gap-2">
                      <Mail className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      <span className="truncate">{directorSlot1.email}</span>
                    </p>
                    <p className="flex items-center gap-2 font-mono-num">
                      <Phone className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      <span>{directorSlot1.whatsapp || '—'}</span>
                    </p>
                    {sanitizeAddressDisplay(directorSlot1.address) && (
                      <p className="flex items-start gap-2">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        <span>{sanitizeAddressDisplay(directorSlot1.address)}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[#EEF2F0] dark:border-[#262B29] flex items-center justify-between gap-2 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                  <span className="font-mono-num">
                    Autoridade Máxima · Desde {formatDateBR(directorSlot1.createdAt)}
                  </span>
                  {isMainDirector && (
                    <button
                      type="button"
                      onClick={() => openEditModal(directorSlot1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Editar Dados</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Slot 2 — 2º Diretor Fixo (sempre visível, mesmo quando dados cancelados) */}
            {(() => {
              const isSlot2Cancelled =
                !directorSlot2 ||
                directorSlot2.directorSlotStatus === 'cancelled' ||
                !directorSlot2.email?.trim();

              return (
                <div
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                    isSlot2Cancelled
                      ? 'border-dashed border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220]'
                      : 'border-amber-300 bg-[#FFFFFF] dark:bg-[#1D2220]'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-2.5">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#4B5450] dark:text-[#BCC7C2]">
                          2º Diretor · Aba Fixa Permanente
                        </p>
                        <h4 className="mt-0.5 font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {isSlot2Cancelled
                            ? 'Vaga Aberta para Novo Diretor'
                            : directorSlot2?.name}
                        </h4>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                          isSlot2Cancelled
                            ? 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#262B29] dark:text-[#D5DDD9]'
                            : 'bg-[#161918] dark:bg-[#262B29] text-[#10B981]'
                        }`}
                      >
                        <Crown className="h-3 w-3" />
                        {isSlot2Cancelled
                          ? directorSlot2?.directorCancelledAt
                            ? 'Dados Cancelados'
                            : 'Vaga Disponível'
                          : directorSlot2?.id === currentUser.id
                            ? '2º Diretor (Você)'
                            : '2º Diretor Ativo'}
                      </span>
                    </div>

                    {isSlot2Cancelled ? (
                      <div className="space-y-2 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                        <p className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-3 py-2 text-[#262B29] dark:text-[#D5DDD9] leading-relaxed">
                          {directorSlot2?.directorCancelledAt
                            ? 'Os dados do antigo 2º Diretor foram cancelados mediante termo assinado, mas esta aba permanece ativa no sistema. Preencha novos dados abaixo quando desejar nomear outro diretor.'
                            : 'Esta vaga fixa do 2º Diretor está disponível. Preencha os dados abaixo quando desejar nomear um 2º Diretor.'}
                        </p>
                        {directorSlot2?.directorCancelledAt && (
                          <div className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] space-y-0.5">
                            <p className="font-mono-num">
                              Cancelado em {formatDateTimeBR(directorSlot2.directorCancelledAt)} · Por{' '}
                              {directorSlot2.directorCancelledByName || 'Diretor Principal'}
                            </p>
                            {directorSlot2.directorCancellationReason && (
                              <p className="text-[#4B5450] dark:text-[#BCC7C2]">
                                Motivo: {directorSlot2.directorCancellationReason}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      directorSlot2 && (
                        <div className="space-y-1 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                          <p className="flex items-center gap-2">
                            <Mail className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                            <span className="truncate">{directorSlot2.email}</span>
                          </p>
                          <p className="flex items-center gap-2 font-mono-num">
                            <Phone className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                            <span>{directorSlot2.whatsapp || '—'}</span>
                          </p>
                          {sanitizeAddressDisplay(directorSlot2.address) && (
                            <p className="flex items-start gap-2">
                              <MapPin className="mt-0.5 h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                              <span>{sanitizeAddressDisplay(directorSlot2.address)}</span>
                            </p>
                          )}
                          <StaffIdentityVerifiedBadge user={directorSlot2} />
                        </div>
                      )
                    )}
                  </div>

                  <div className="pt-2.5 border-t border-[#EEF2F0] dark:border-[#262B29] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                      {isSlot2Cancelled
                        ? 'Aba preservada sem dados ativos'
                        : `Desde ${formatDateBR(directorSlot2?.createdAt ?? '')}`}
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      {isSlot2Cancelled ? (
                        <>
                          {directorSlot2?.directorCancellationSignature && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!directorSlot2.directorCancellationSignature) return;
                                void downloadCancellationTermPdf({
                                  user: {
                                    ...directorSlot2,
                                    name: '2º Diretor (Dados Cancelados)',
                                  },
                                  closureStatus: 'Encerrado com Assinatura',
                                  reason:
                                    directorSlot2.directorCancellationReason ||
                                    'Cancelamento formal pelo Diretor Principal',
                                  acceptedConditions: [
                                    'Revogação imediata do acesso do 2º Diretor ao portal.',
                                    'Exclusão dos dados pessoais preservando a aba fixa da 2ª Diretoria.',
                                  ],
                                  adminSignature: directorSlot2.directorCancellationSignature,
                                  adminName:
                                    directorSlot2.directorCancelledByName || currentUser.name,
                                  cancelledAtIso: directorSlot2.directorCancelledAt,
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>Termo PDF</span>
                            </button>
                          )}
                          {isMainDirector && (
                            <button
                              type="button"
                              onClick={() => openSlot2Modal('assign')}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                            >
                              <UserPlus className="h-3.5 w-3.5 text-[#10B981]" />
                              <span>Preencher Novo Diretor</span>
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          {(isMainDirector || directorSlot2?.id === currentUser.id) && (
                            <button
                              type="button"
                              onClick={() => openSlot2Modal('edit')}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Editar Dados</span>
                            </button>
                          )}
                          {isMainDirector && directorSlot2 && (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelDirector2(directorSlot2)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 cursor-pointer"
                            >
                              <ShieldOff className="h-3.5 w-3.5" />
                              <span>Cancelar Diretor</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Cabeçalho da seção ativa + Filtros CPF/CNPJ + Busca */}
      <div className="space-y-3 rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 px-4 py-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
              {effectiveSection === 'admins'
                ? `Gestores de Área Cadastrados (${areaManagers.length})`
                : `Seção: ${sectionMeta.title}`}
            </h3>
            <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
              {effectiveSection === 'admins'
                ? 'Crie gestores para qualquer área (ex.: Almoxarifado, Financeiro) escolhendo exatamente os módulos e serviços que cada um poderá executar.'
                : sectionMeta.subtitle}
            </p>
          </div>

          <div className="relative w-full md:w-80">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                effectiveSection === 'admins'
                  ? 'Buscar gestor ou área...'
                  : `Buscar em ${sectionMeta.title.toLowerCase()}...`
              }
              className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] py-2 pl-10 pr-3.5 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
            />
          </div>
        </div>

        {(effectiveSection === 'clients' || effectiveSection === 'employees') && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E7E4]/85 dark:border-[#262B29]">
            <span className="text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
              Filtrar por tipo de documento:
            </span>
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#FFFFFF] dark:bg-[#1D2220] border border-[#E2E7E4] dark:border-[#262B29] p-1">
              {(
                [
                  { id: 'all', label: `Todos (${sectionItems.length})` },
                  { id: 'CPF', label: `Cadastrados com CPF (${countCpf})` },
                  { id: 'CNPJ', label: `Cadastrados com CNPJ (${countCnpj})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDocumentFilter(opt.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    documentFilter === opt.id
                      ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                      : 'text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Lista de registros da seção ativa */}
      {filteredItems.length === 0 ? (
        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-10 text-center space-y-2">
          <sectionMeta.icon className="mx-auto h-9 w-9 text-[#BCC7C2] dark:text-[#5C6561]" />
          <p className="text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
            {effectiveSection === 'admins'
              ? 'Nenhum Gestor de Área cadastrado no momento.'
              : `Nenhum registro encontrado na seção ${sectionMeta.title}.`}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredItems.map((person) => {
            const isSelf = person.id === currentUser.id;
            const isExpanded = expandedPersonIds.has(person.id);
            const personAreaName = person.areaName?.trim() || 'Área não definida';
            const personAllowedAreas = person.allowedAreas ?? [];
            const personAllowedActions =
              person.role === 'admin' ? getEffectiveAreaActionsForUser(person) : [];

            if (!isExpanded) {
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => togglePerson(person.id)}
                  className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold whitespace-nowrap truncate max-w-[85%] ${
                        person.role === 'admin'
                          ? 'bg-indigo-100 dark:bg-indigo-950/55 text-indigo-900 dark:text-indigo-200'
                          : person.role === 'employee'
                            ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                            : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#161918] dark:text-[#F8FAF9]'
                      }`}
                    >
                      {person.role === 'admin'
                        ? isSelf
                          ? `Gestor · ${personAreaName} (Você)`
                          : `Gestor · ${personAreaName}`
                        : person.role === 'employee'
                          ? 'Funcionário'
                          : person.status}
                    </span>
                    <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                      {person.name}
                    </h4>
                    {person.companyFantasyName && (
                      <p className="text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] truncate">
                        {person.companyFantasyName}
                      </p>
                    )}
                    <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] truncate">{person.email}</p>
                    {person.role === 'admin' && (
                      <p className="mt-1 text-[10px] text-[#4B5450] dark:text-[#BCC7C2] truncate">
                        {personAllowedAreas.length} área(s) · {personAllowedActions.length} função(ões)
                      </p>
                    )}
                  </div>
                  <div className="pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] flex items-center justify-between gap-2 text-[10px] text-[#747E7A] dark:text-[#747E7A] font-mono-num">
                    <span className="truncate">{person.whatsapp}</span>
                    <span className="shrink-0">{formatDateBR(person.createdAt)}</span>
                  </div>
                </button>
              );
            }

            return (
              <div
                key={person.id}
                className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
              >
                <div>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => togglePerson(person.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        togglePerson(person.id);
                      }
                    }}
                    className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <h4 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                        {person.name}
                      </h4>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                        {person.role === 'client' && (
                          <>
                            <span className="font-semibold text-[#161918] dark:text-[#F8FAF9]">
                              {person.status}
                            </span>
                            {person.planTier && (
                              <>
                                <span>·</span>
                                <span>
                                  {PLAN_META[person.planTier].label} ({person.planModality})
                                </span>
                              </>
                            )}
                            {person.documentNumber && (
                              <>
                                <span>·</span>
                                <span className="font-mono-num">
                                  {person.documentType}: {person.documentNumber}
                                </span>
                              </>
                            )}
                          </>
                        )}
                        {person.role === 'employee' && (
                          <>
                            <span className="font-medium text-[#4B5450] dark:text-[#BCC7C2]">
                              {person.specialty || 'Manutenção Geral e Vistorias'}
                            </span>
                            {person.documentNumber && (
                              <>
                                <span>·</span>
                                <span className="font-mono-num">
                                  {person.documentType}: {person.documentNumber}
                                </span>
                              </>
                            )}
                          </>
                        )}
                        {person.role === 'admin' && (
                          <span className="font-medium text-[#4B5450] dark:text-[#BCC7C2]">
                            Gestor de Área · {personAreaName}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold whitespace-nowrap ${
                          person.role === 'admin'
                            ? 'bg-indigo-100 dark:bg-indigo-950/55 text-indigo-900 dark:text-indigo-200'
                            : person.role === 'employee'
                              ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                              : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#161918] dark:text-[#F8FAF9]'
                        }`}
                      >
                        {person.role === 'admin'
                          ? isSelf
                            ? 'Gestor de Área (Você)'
                            : 'Gestor de Área'
                          : person.role === 'employee'
                            ? 'Funcionário'
                            : 'Cliente'}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]">
                        Recolher
                        <ChevronUp className="h-4 w-4" />
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1.5 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                    {person.companyFantasyName && (
                      <p className="flex items-center gap-2 font-semibold text-[#161918] dark:text-[#F8FAF9]">
                        <Building2 className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981] shrink-0" />
                        <span>Nome Fantasia (CNPJ): {person.companyFantasyName}</span>
                      </p>
                    )}
                    <p className="flex items-center gap-2">
                      <Mail className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      <span className="truncate">{person.email}</span>
                    </p>
                    <p className="flex items-center gap-2">
                      <Phone className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      <span className="font-mono-num">{person.whatsapp}</span>
                    </p>
                    {sanitizeAddressDisplay(person.address) && (
                      <p className="flex items-start gap-2">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        <span>{sanitizeAddressDisplay(person.address)}</span>
                      </p>
                    )}

                    {person.role === 'admin' && (
                      <div className="mt-2 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29] space-y-1.5">
                        <p className="text-[11px] text-[#262B29] dark:text-[#D5DDD9]">
                          <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">Áreas Liberadas: </span>
                          {personAllowedAreas.length > 0
                            ? personAllowedAreas.map(getAreaLabel).join(' · ')
                            : 'Nenhuma área liberada'}
                        </p>
                        <p className="text-[11px] text-[#262B29] dark:text-[#D5DDD9]">
                          <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">Funções Permitidas ({personAllowedActions.length}): </span>
                          {personAllowedActions.length > 0
                            ? personAllowedActions.map(getAreaActionLabel).join(' · ')
                            : 'Somente visualização (nenhuma ação operacional marcada)'}
                        </p>
                      </div>
                    )}

                    {(person.role === 'employee' || person.role === 'admin') && (
                      <StaffIdentityVerifiedBadge user={person} />
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#EEF2F0] dark:border-[#262B29] flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#747E7A] dark:text-[#747E7A] font-mono-num">
                    Cadastro em {formatDateBR(person.createdAt)}
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    {(person.role === 'admin' ? canManageAdmins : canCreateEditRecords) && (
                      <button
                        type="button"
                        onClick={() => openEditModal(person)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] transition hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] whitespace-nowrap cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>{person.role === 'admin' ? 'Editar Área e Permissões' : 'Editar'}</span>
                      </button>
                    )}
                    {person.role === 'client' && canCancelDeleteRecords && (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelTarget(person)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-400 transition hover:bg-red-50 dark:hover:bg-red-950/45 whitespace-nowrap cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {isClientOnlyInteressado(person) ? 'Cancelar Cadastro' : 'Cancelar / Backup'}
                      </button>
                    )}
                    {person.role === 'admin' && canManageAdmins && !isSelf && (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelTarget(person)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-400 transition hover:bg-red-50 dark:hover:bg-red-950/45 whitespace-nowrap cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Desligar / Cancelar</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Zona de Manutenção — Apagar Todos os Dados Atuais (exclusivo para Diretores) */}
      {canManageAdmins && (
        <div className="mt-8 rounded-xl border-2 border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/40 p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-red-700 dark:text-red-400 shrink-0" />
                <h3 className="font-display text-base font-bold text-red-900 dark:text-red-200">
                  Apagar Todos os Dados Atuais
                </h3>
              </div>
              <p className="text-xs text-red-800 dark:text-red-300 max-w-2xl">
                Remove permanentemente todos os clientes, interessados (com e sem cadastro),
                funcionários, vistorias, agendamentos, chamados, faturas/boletos, movimentações
                financeiras, avaliações, relatórios salvos, mídias e registros de cancelados. O seu
                acesso de Diretor, a tabela de preços e os catálogos base são mantidos.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setResetConfirmText('');
                setResetError(null);
                setShowResetModal(true);
              }}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-red-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              <span>Apagar Todos os Dados Atuais</span>
            </button>
          </div>
        </div>
      )}

      {/* Modal Novo Cadastro (Cliente, Funcionário ou Administrador) */}
      {createRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  {createRole === 'client'
                    ? 'Cadastrar Novo Cliente'
                    : createRole === 'employee'
                      ? 'Cadastrar Novo Funcionário'
                      : 'Cadastrar Novo Gestor de Área'}
                </h3>
                <p className="mt-0.5 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  {createRole === 'client'
                    ? 'Acesso liberado imediatamente na opção "Acesso para Cliente".'
                    : createRole === 'employee'
                      ? 'Acesso liberado na opção "Acessar como Colaborador".'
                      : 'Escolha qualquer área e selecione exatamente quais módulos e serviços este Gestor poderá acessar.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateRole(null)}
                className="rounded-lg p-1.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {createStep === 'sign' && (createRole === 'employee' || createRole === 'admin') ? (
              <StaffIdentitySignStep
                personName={name}
                personEmail={email}
                personDocLabel={
                  createRole === 'employee'
                    ? createPersonType === 'PJ'
                      ? formatCnpj(createCnpj)
                      : formatCpf(createCpf)
                    : createAreaName.trim()
                      ? `Gestor · ${createAreaName.trim()}`
                      : undefined
                }
                roleLabel={
                  createRole === 'employee'
                    ? 'Funcionário'
                    : `Gestor de Área (${createAreaName.trim()})`
                }
                directorName={currentUser.name}
                idFront={createIdFront}
                idBack={createIdBack}
                submitLabel={
                  createRole === 'employee'
                    ? 'Assinar e Cadastrar Funcionário'
                    : 'Assinar e Cadastrar Gestor'
                }
                submitting={saving}
                error={modalError}
                onBack={() => {
                  setModalError(null);
                  setCreateStep('form');
                }}
                onConfirmSignature={handleCreateStaffWithSignature}
              />
            ) : (
            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              {modalError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3.5 py-2.5 text-sm text-red-800 dark:text-red-300">
                  {modalError}
                </div>
              )}

              {(createRole === 'client' || createRole === 'employee') && (
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] mb-1.5">
                    Tipo de Cadastro *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCreatePersonType('PF');
                        setCreateCnpj('');
                        setCompanyFantasyName('');
                      }}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                        createPersonType === 'PF'
                          ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                          : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                      }`}
                    >
                      Cadastro por CPF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatePersonType('PJ');
                        setCreateCpf('');
                      }}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                        createPersonType === 'PJ'
                          ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                          : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                      }`}
                    >
                      Cadastro por CNPJ
                    </button>
                  </div>
                </div>
              )}

              {(createRole === 'client' || createRole === 'employee') && createPersonType === 'PF' && (
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    CPF *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={createCpf}
                    onChange={(e) => setCreateCpf(formatCpf(e.target.value))}
                    placeholder="000.000.000-00"
                    maxLength={14}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              )}

              {(createRole === 'client' || createRole === 'employee') && createPersonType === 'PJ' && (
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    CNPJ *
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={createCnpj}
                      onChange={(e) => setCreateCnpj(formatCnpj(e.target.value))}
                      placeholder="00.000.000/0000-00"
                      maxLength={18}
                      className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={lookingUpCnpj || !isValidCnpj(createCnpj)}
                      onClick={() => void handleLookupCreateCnpj()}
                      className="shrink-0 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] px-3 py-2 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] disabled:opacity-50 cursor-pointer"
                    >
                      {lookingUpCnpj ? 'Buscando...' : 'Consultar'}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  {(createRole === 'client' || createRole === 'employee') &&
                  createPersonType === 'PJ'
                    ? 'Nome Completo da Pessoa (Responsável) *'
                    : 'Nome Completo *'}
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Digite o nome completo"
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              {(createRole === 'client' || createRole === 'employee') &&
                createPersonType === 'PJ' && (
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
                    placeholder="11999990000"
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
                    placeholder="nome@dominio.com.br"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>

              {createRole === 'employee' ? (
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    Especialidade Técnica
                  </label>
                  <input
                    type="text"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    placeholder="Elétrica, Hidráulica e Vistorias"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    {createRole === 'client' ? 'Endereço Completo *' : 'Endereço / Unidade'}
                  </label>
                  <input
                    type="text"
                    required={createRole === 'client'}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={
                      createRole === 'client'
                        ? 'Rua, número, complemento, bairro e cidade'
                        : 'Sede Administrativa Fabik Premium'
                    }
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              )}

              {createRole === 'admin' && (
                <div className="space-y-4 rounded-xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/35 dark:bg-indigo-950/40 p-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] mb-1.5">
                      Modelos Rápidos de Área (ou personalize livremente abaixo)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {ADMIN_AREA_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setCreateAreaName(
                              preset.id === 'personalizada' ? '' : preset.areaName,
                            );
                            setCreateAllowedAreas([...preset.areas]);
                            setCreateAllowedAreaActions([...preset.areaActions]);
                          }}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                            createAreaName.trim().toLowerCase() === preset.areaName.toLowerCase()
                              ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                              : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                          }`}
                        >
                          {preset.areaName}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                      Nome da Área do Gestor *
                    </label>
                    <input
                      type="text"
                      required
                      value={createAreaName}
                      onChange={(e) => setCreateAreaName(e.target.value)}
                      placeholder="Ex.: Almoxarifado, Financeiro, Obras, Atendimento..."
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                        1. Áreas do Sistema Liberadas ({createAllowedAreas.length}) *
                      </span>
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            const allAreas = ADMIN_AREA_OPTIONS.map((o) => o.key);
                            setCreateAllowedAreas(allAreas);
                            setCreateAllowedAreaActions(
                              ADMIN_AREA_ACTION_OPTIONS.filter((a) => a.defaultSelected).map(
                                (a) => a.key,
                              ),
                            );
                          }}
                          className="font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
                        >
                          Selecionar Todas
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCreateAllowedAreas(['overview']);
                            setCreateAllowedAreaActions(['overview_view_metrics']);
                          }}
                          className="font-semibold text-[#5C6561] dark:text-[#9CA6A1] hover:underline cursor-pointer"
                        >
                          Apenas Painel
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                      {ADMIN_AREA_OPTIONS.map((opt) => {
                        const checked = createAllowedAreas.includes(opt.key);
                        return (
                          <label
                            key={opt.key}
                            className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition ${
                              checked
                                ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220]'
                                : 'border-[#E2E7E4] dark:border-[#262B29] bg-white/70 hover:bg-[#FFFFFF] dark:hover:bg-[#262B29]'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                if (checked) {
                                  const areaActionKeys = new Set(
                                    getActionsForArea(opt.key).map((a) => a.key),
                                  );
                                  setCreateAllowedAreas((prev) =>
                                    prev.filter((k) => k !== opt.key),
                                  );
                                  setCreateAllowedAreaActions((prev) =>
                                    prev.filter((a) => !areaActionKeys.has(a)),
                                  );
                                } else {
                                  const defaults = getDefaultActionsForArea(opt.key);
                                  setCreateAllowedAreas((prev) => [...prev, opt.key]);
                                  setCreateAllowedAreaActions((prev) =>
                                    Array.from(new Set([...prev, ...defaults])),
                                  );
                                }
                              }}
                              className="mt-0.5 h-3.5 w-3.5 accent-[#161918] dark:accent-[#10B981]"
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-[#161918] dark:text-[#F8FAF9] leading-tight">
                                {opt.label}
                              </p>
                              <p className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1] leading-snug">
                                {opt.description}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2.5 border-t border-indigo-200/80 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                          2. O que o Gestor pode fazer em cada Área Selecionada ({createAllowedAreaActions.length})
                        </span>
                        <p className="text-[10px] text-[#4B5450] dark:text-[#BCC7C2]">
                          Escolha exatamente quais funções este gestor poderá executar dentro das áreas marcadas acima.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            setCreateAllowedAreaActions(
                              ADMIN_AREA_ACTION_OPTIONS.filter((a) =>
                                createAllowedAreas.includes(a.areaKey),
                              ).map((a) => a.key),
                            )
                          }
                          className="font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
                        >
                          Liberar Tudo das Áreas
                        </button>
                        <button
                          type="button"
                          onClick={() => setCreateAllowedAreaActions([])}
                          className="font-semibold text-[#5C6561] dark:text-[#9CA6A1] hover:underline cursor-pointer"
                        >
                          Somente Leitura
                        </button>
                      </div>
                    </div>

                    {createAllowedAreas.length === 0 ? (
                      <p className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                        Selecione pelo menos uma área acima para escolher as funções específicas do gestor.
                      </p>
                    ) : (
                      <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                        {createAllowedAreas.map((areaKey) => {
                          const areaActions = getActionsForArea(areaKey);
                          const selectedCount = areaActions.filter((a) =>
                            createAllowedAreaActions.includes(a.key),
                          ).length;
                          return (
                            <div
                              key={areaKey}
                              className="rounded-lg border border-indigo-200 dark:border-indigo-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-1.5">
                                <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  {getAreaLabel(areaKey)} ({selectedCount}/{areaActions.length})
                                </span>
                                <div className="flex items-center gap-2 text-[10px]">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCreateAllowedAreaActions((prev) =>
                                        Array.from(
                                          new Set([
                                            ...prev,
                                            ...areaActions.map((a) => a.key),
                                          ]),
                                        ),
                                      )
                                    }
                                    className="font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
                                  >
                                    Marcar Todas
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const areaSet = new Set(areaActions.map((a) => a.key));
                                      setCreateAllowedAreaActions((prev) =>
                                        prev.filter((k) => !areaSet.has(k)),
                                      );
                                    }}
                                    className="font-semibold text-[#5C6561] dark:text-[#9CA6A1] hover:underline cursor-pointer"
                                  >
                                    Só Visualizar
                                  </button>
                                </div>
                              </div>
                              <div className="space-y-1.5">
                                {areaActions.map((act) => {
                                  const checked = createAllowedAreaActions.includes(act.key);
                                  return (
                                    <label
                                      key={act.key}
                                      className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition ${
                                        checked
                                          ? 'border-[#161918] dark:border-[#10B981]/70 bg-emerald-50/40 dark:bg-emerald-950/40'
                                          : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/70 dark:bg-[#262B29]/70 hover:bg-[#FFFFFF] dark:hover:bg-[#262B29]'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() =>
                                          setCreateAllowedAreaActions((prev) =>
                                            prev.includes(act.key)
                                              ? prev.filter((k) => k !== act.key)
                                              : [...prev, act.key],
                                          )
                                        }
                                        className="mt-0.5 h-3.5 w-3.5 accent-[#161918] dark:accent-[#10B981]"
                                      />
                                      <div className="min-w-0">
                                        <p className="font-semibold text-[#161918] dark:text-[#F8FAF9] leading-tight">
                                          {act.label}
                                        </p>
                                        <p className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1] leading-snug">
                                          {act.description}
                                        </p>
                                      </div>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  {createRole === 'client'
                    ? 'Senha Inicial (6 dígitos numéricos) *'
                    : 'Senha Inicial (mínimo 6 caracteres) *'}
                </label>
                {createRole === 'client' ? (
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={password}
                    onChange={(e) =>
                      setPassword(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="6 dígitos"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm font-mono-num tracking-widest focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                ) : (
                  <input
                    type="text"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                )}
              </div>

              {(createRole === 'employee' || createRole === 'admin') && (
                <StaffIdentityPhotosField
                  idFront={createIdFront}
                  idBack={createIdBack}
                  confirmedByDirector={createIdConfirmed}
                  directorName={currentUser.name}
                  roleLabel={
                    createRole === 'employee' ? 'funcionário' : 'gestor de área'
                  }
                  storageKeyPrefix={`reg-${createRole}`}
                  onChangeFront={setCreateIdFront}
                  onChangeBack={setCreateIdBack}
                  onChangeConfirmed={setCreateIdConfirmed}
                />
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                <button
                  type="button"
                  onClick={() => setCreateRole(null)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#10B981] px-5 py-2 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] transition hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                >
                  {saving
                    ? 'Salvando...'
                    : createRole === 'employee' || createRole === 'admin'
                      ? 'Avançar para Conferência e Assinatura →'
                      : 'Salvar Cadastro'}
                </button>
              </div>
            </form>
            )}
          </div>
        </div>
      )}

      {/* Modal Editar Cadastro */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Editar Cadastro ({editingUser.name})
                </h3>
                <p className="mt-0.5 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  Atualize os dados ou redefina a senha de acesso se necessário.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-lg p-1.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {editStep === 'sign' ? (
              <StaffIdentitySignStep
                personName={editName}
                personEmail={editEmail}
                roleLabel={
                  editingUser.role === 'employee'
                    ? 'Funcionário'
                    : isDirectorUser(editingUser)
                      ? 'Administrador (Diretor)'
                      : `Gestor de Área (${editAreaName.trim() || editingUser.areaName || 'Área'})`
                }
                directorName={currentUser.name}
                idFront={editIdFront}
                idBack={editIdBack}
                submitLabel="Assinar e Salvar Alterações"
                submitting={saving}
                error={modalError}
                onBack={() => {
                  setModalError(null);
                  setEditStep('form');
                }}
                onConfirmSignature={async (sig) => {
                  await submitEditRequest(sig);
                }}
              />
            ) : (
            <form onSubmit={handleEditSubmit} className="mt-4 space-y-4">
              {modalError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3.5 py-2.5 text-sm text-red-800 dark:text-red-300">
                  {modalError}
                </div>
              )}

              {(editingUser.role === 'client' || editingUser.role === 'employee') && (() => {
                const hasLockedCpf = Boolean(
                  (
                    editingUser.cpf ||
                    (editingUser.documentType === 'CPF' ? editingUser.documentNumber : '') ||
                    ''
                  ).trim(),
                );
                const lockSwitch = hasLockedCpf && (editingUser.personType ?? 'PF') === 'PF';
                return (
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] mb-1.5">
                    Tipo de Cadastro
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={lockSwitch}
                      onClick={() => {
                        setEditPersonType('PF');
                        setEditCnpj('');
                        setEditCompanyFantasyName('');
                      }}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                        editPersonType === 'PF'
                          ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                          : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                      } ${lockSwitch ? 'opacity-80 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      Cadastro por CPF
                    </button>
                    <button
                      type="button"
                      disabled={lockSwitch}
                      onClick={() => {
                        if (lockSwitch) return;
                        setEditPersonType('PJ');
                        setEditCpf('');
                      }}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                        editPersonType === 'PJ'
                          ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                          : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                      } ${lockSwitch ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      Cadastro por CNPJ
                    </button>
                  </div>
                </div>
                );
              })()}

              {(editingUser.role === 'client' || editingUser.role === 'employee') &&
                editPersonType === 'PF' && (() => {
                const hasLockedCpf = Boolean(
                  (
                    editingUser.cpf ||
                    (editingUser.documentType === 'CPF' ? editingUser.documentNumber : '') ||
                    ''
                  ).trim(),
                );
                return (
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                      CPF
                    </label>
                    {hasLockedCpf && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                        <Lock className="h-3 w-3" />
                        CPF bloqueado após cadastro
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    readOnly={hasLockedCpf}
                    disabled={hasLockedCpf}
                    value={editCpf}
                    onChange={(e) => {
                      if (hasLockedCpf) return;
                      setEditCpf(formatCpf(e.target.value));
                    }}
                    placeholder="000.000.000-00"
                    maxLength={14}
                    className={`mt-1 w-full rounded-lg border px-3.5 py-2 text-sm font-mono-num focus:outline-none ${
                      hasLockedCpf
                        ? 'border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] text-[#4B5450] dark:text-[#BCC7C2] cursor-not-allowed'
                        : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] focus:border-[#161918]'
                    }`}
                  />
                  {hasLockedCpf && (
                    <p className="mt-1 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                      Depois que um CPF é cadastrado, não é possível editá-lo.
                    </p>
                  )}
                </div>
                );
              })()}

              {(editingUser.role === 'client' || editingUser.role === 'employee') &&
                editPersonType === 'PJ' && (
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    CNPJ
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={editCnpj}
                      onChange={(e) => setEditCnpj(formatCnpj(e.target.value))}
                      placeholder="00.000.000/0000-00"
                      maxLength={18}
                      className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={lookingUpEditCnpj || !isValidCnpj(editCnpj)}
                      onClick={() => void handleLookupEditCnpj()}
                      className="shrink-0 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] px-3 py-2 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] disabled:opacity-50 cursor-pointer"
                    >
                      {lookingUpEditCnpj ? 'Buscando...' : 'Consultar'}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  {(editingUser.role === 'client' || editingUser.role === 'employee') &&
                  editPersonType === 'PJ'
                    ? 'Nome Completo da Pessoa (Responsável) *'
                    : 'Nome Completo *'}
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              {(editingUser.role === 'client' || editingUser.role === 'employee') &&
                editPersonType === 'PJ' && (
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    Nome Fantasia do CNPJ *
                  </label>
                  <input
                    type="text"
                    required
                    value={editCompanyFantasyName}
                    onChange={(e) => setEditCompanyFantasyName(e.target.value)}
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
                    value={editWhatsapp}
                    onChange={(e) => setEditWhatsapp(e.target.value)}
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
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>

              {editingUser.role === 'employee' ? (
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    Especialidade Técnica
                  </label>
                  <input
                    type="text"
                    value={editSpecialty}
                    onChange={(e) => setEditSpecialty(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    Endereço
                  </label>
                  <input
                    type="text"
                    value={editAddress}
                    onChange={(e) => setEditAddress(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              )}

              {editingUser.role === 'admin' && !isDirectorUser(editingUser) && (
                <div className="space-y-4 rounded-xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/35 dark:bg-indigo-950/40 p-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] mb-1.5">
                      Aplicar Modelo Rápido ou Personalizar Abaixo
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {ADMIN_AREA_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            if (preset.id !== 'personalizada') {
                              setEditAreaName(preset.areaName);
                            }
                            setEditAllowedAreas([...preset.areas]);
                            setEditAllowedAreaActions([...preset.areaActions]);
                          }}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                            editAreaName.trim().toLowerCase() === preset.areaName.toLowerCase()
                              ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                              : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                          }`}
                        >
                          {preset.areaName}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                      Nome da Área do Gestor *
                    </label>
                    <input
                      type="text"
                      required
                      value={editAreaName}
                      onChange={(e) => setEditAreaName(e.target.value)}
                      placeholder="Ex.: Almoxarifado, Financeiro..."
                      className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                        1. Áreas do Sistema Liberadas ({editAllowedAreas.length}) *
                      </span>
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            const allAreas = ADMIN_AREA_OPTIONS.map((o) => o.key);
                            setEditAllowedAreas(allAreas);
                            setEditAllowedAreaActions((prev) =>
                              Array.from(
                                new Set([
                                  ...prev,
                                  ...ADMIN_AREA_ACTION_OPTIONS.filter((a) => a.defaultSelected).map(
                                    (a) => a.key,
                                  ),
                                ]),
                              ),
                            );
                          }}
                          className="font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
                        >
                          Selecionar Todas
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditAllowedAreas(['overview']);
                            setEditAllowedAreaActions(['overview_view_metrics']);
                          }}
                          className="font-semibold text-[#5C6561] dark:text-[#9CA6A1] hover:underline cursor-pointer"
                        >
                          Apenas Painel
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                      {ADMIN_AREA_OPTIONS.map((opt) => {
                        const checked = editAllowedAreas.includes(opt.key);
                        return (
                          <label
                            key={opt.key}
                            className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition ${
                              checked
                                ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220]'
                                : 'border-[#E2E7E4] dark:border-[#262B29] bg-white/70 hover:bg-[#FFFFFF] dark:hover:bg-[#262B29]'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                if (checked) {
                                  const areaActionKeys = new Set(
                                    getActionsForArea(opt.key).map((a) => a.key),
                                  );
                                  setEditAllowedAreas((prev) =>
                                    prev.filter((k) => k !== opt.key),
                                  );
                                  setEditAllowedAreaActions((prev) =>
                                    prev.filter((a) => !areaActionKeys.has(a)),
                                  );
                                } else {
                                  const defaults = getDefaultActionsForArea(opt.key);
                                  setEditAllowedAreas((prev) => [...prev, opt.key]);
                                  setEditAllowedAreaActions((prev) =>
                                    Array.from(new Set([...prev, ...defaults])),
                                  );
                                }
                              }}
                              className="mt-0.5 h-3.5 w-3.5 accent-[#161918] dark:accent-[#10B981]"
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-[#161918] dark:text-[#F8FAF9] leading-tight">
                                {opt.label}
                              </p>
                              <p className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1] leading-snug">
                                {opt.description}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2.5 border-t border-indigo-200/80 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                          2. O que o Gestor pode fazer em cada Área Selecionada ({editAllowedAreaActions.length})
                        </span>
                        <p className="text-[10px] text-[#4B5450] dark:text-[#BCC7C2]">
                          Escolha ou altere exatamente quais funções este gestor executa dentro das áreas acima.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            setEditAllowedAreaActions(
                              ADMIN_AREA_ACTION_OPTIONS.filter((a) =>
                                editAllowedAreas.includes(a.areaKey),
                              ).map((a) => a.key),
                            )
                          }
                          className="font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
                        >
                          Liberar Tudo das Áreas
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditAllowedAreaActions([])}
                          className="font-semibold text-[#5C6561] dark:text-[#9CA6A1] hover:underline cursor-pointer"
                        >
                          Somente Leitura
                        </button>
                      </div>
                    </div>

                    {editAllowedAreas.length === 0 ? (
                      <p className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                        Selecione pelo menos uma área acima para escolher as funções específicas do gestor.
                      </p>
                    ) : (
                      <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                        {editAllowedAreas.map((areaKey) => {
                          const areaActions = getActionsForArea(areaKey);
                          const selectedCount = areaActions.filter((a) =>
                            editAllowedAreaActions.includes(a.key),
                          ).length;
                          return (
                            <div
                              key={areaKey}
                              className="rounded-lg border border-indigo-200 dark:border-indigo-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-1.5">
                                <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  {getAreaLabel(areaKey)} ({selectedCount}/{areaActions.length})
                                </span>
                                <div className="flex items-center gap-2 text-[10px]">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditAllowedAreaActions((prev) =>
                                        Array.from(
                                          new Set([
                                            ...prev,
                                            ...areaActions.map((a) => a.key),
                                          ]),
                                        ),
                                      )
                                    }
                                    className="font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
                                  >
                                    Marcar Todas
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const areaSet = new Set(areaActions.map((a) => a.key));
                                      setEditAllowedAreaActions((prev) =>
                                        prev.filter((k) => !areaSet.has(k)),
                                      );
                                    }}
                                    className="font-semibold text-[#5C6561] dark:text-[#9CA6A1] hover:underline cursor-pointer"
                                  >
                                    Só Visualizar
                                  </button>
                                </div>
                              </div>
                              <div className="space-y-1.5">
                                {areaActions.map((act) => {
                                  const checked = editAllowedAreaActions.includes(act.key);
                                  return (
                                    <label
                                      key={act.key}
                                      className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition ${
                                        checked
                                          ? 'border-[#161918] dark:border-[#10B981]/70 bg-emerald-50/40 dark:bg-emerald-950/40'
                                          : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/70 dark:bg-[#262B29]/70 hover:bg-[#FFFFFF] dark:hover:bg-[#262B29]'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() =>
                                          setEditAllowedAreaActions((prev) =>
                                            prev.includes(act.key)
                                              ? prev.filter((k) => k !== act.key)
                                              : [...prev, act.key],
                                          )
                                        }
                                        className="mt-0.5 h-3.5 w-3.5 accent-[#161918] dark:accent-[#10B981]"
                                      />
                                      <div className="min-w-0">
                                        <p className="font-semibold text-[#161918] dark:text-[#F8FAF9] leading-tight">
                                          {act.label}
                                        </p>
                                        <p className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1] leading-snug">
                                          {act.description}
                                        </p>
                                      </div>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Redefinir Senha (opcional — deixe em branco para manter a atual)
                </label>
                <input
                  type="text"
                  minLength={6}
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Nova senha (mínimo 6 caracteres)"
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              {isMainDirector &&
                (editingUser.role === 'employee' ||
                  (editingUser.role === 'admin' && editingUser.directorSlot !== 1)) && (
                <StaffIdentityPhotosField
                  idFront={editIdFront}
                  idBack={editIdBack}
                  confirmedByDirector={editIdConfirmed}
                  directorName={currentUser.name}
                  roleLabel={
                    editingUser.role === 'employee' ? 'funcionário' : 'gestor de área'
                  }
                  optional
                  storageKeyPrefix={`edit-${editingUser.id}`}
                  onChangeFront={setEditIdFront}
                  onChangeBack={setEditIdBack}
                  onChangeConfirmed={setEditIdConfirmed}
                />
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#10B981] px-5 py-2 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] transition hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
            )}
          </div>
        </div>
      )}

      {/* Modal de Confirmação — Apagar Todos os Dados Atuais */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-lg rounded-xl border-2 border-red-300 dark:border-red-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-red-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-red-100 dark:bg-red-950/55 text-red-700 dark:text-red-400 shrink-0">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-red-900 dark:text-red-200">
                    Confirmar Exclusão Total dos Dados
                  </h3>
                  <p className="text-xs text-red-700 dark:text-red-400">
                    Esta ação é irreversível e limpa todos os registros operacionais atuais.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={resettingData}
                onClick={() => setShowResetModal(false)}
                className="rounded-lg p-1.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/40 p-3.5 text-xs text-red-900 dark:text-red-200 space-y-1.5">
              <p className="font-bold">O que será apagado imediatamente:</p>
              <ul className="list-disc pl-4 space-y-0.5 text-red-800 dark:text-red-300">
                <li>Todos os clientes, interessados cadastrados e interessados sem cadastro</li>
                <li>Todos os funcionários cadastrados</li>
                <li>Vistorias, agendamentos, fotos, documentos e assinaturas</li>
                <li>Chamados de serviço, faturas, boletos, despesas e relatórios salvos</li>
                <li>Avaliações, notificações e histórico de clientes cancelados</li>
              </ul>
              <p className="pt-1 font-semibold text-emerald-900 dark:text-emerald-200">
                Mantidos: acesso de Administrador, configurações de preços dos planos e catálogos base.
              </p>
            </div>

            {resetError && (
              <div className="rounded-lg border border-red-300 dark:border-red-800/60 bg-red-100 dark:bg-red-950/55 px-3.5 py-2.5 text-xs font-semibold text-red-900 dark:text-red-200">
                {resetError}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] mb-1.5">
                Digite <span className="font-mono-num text-red-700 dark:text-red-400">APAGAR</span> para confirmar:
              </label>
              <input
                type="text"
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder="APAGAR"
                autoFocus
                className="w-full rounded-lg border border-red-300 dark:border-red-800/60 px-3.5 py-2 text-sm font-mono-num font-bold uppercase tracking-wider text-red-900 dark:text-red-200 focus:border-red-600 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
              <button
                type="button"
                disabled={resettingData}
                onClick={() => setShowResetModal(false)}
                className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={resettingData || resetConfirmText.trim().toUpperCase() !== 'APAGAR'}
                onClick={async () => {
                  setResetError(null);
                  setResettingData(true);
                  try {
                    await apiFetch<{ ok: boolean }>('/api/admin/reset-all-data', {
                      method: 'POST',
                      body: JSON.stringify({ confirmPhrase: resetConfirmText.trim() }),
                    });
                    setShowResetModal(false);
                    setResetConfirmText('');
                    setFeedbackNotice(
                      'Todos os dados atuais foram apagados com sucesso. O sistema está limpo para novos cadastros.',
                    );
                    await onRefresh();
                  } catch (err) {
                    setResetError(
                      err instanceof Error
                        ? err.message
                        : 'Não foi possível apagar os dados atuais.',
                    );
                  } finally {
                    setResettingData(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-5 py-2 text-sm font-bold text-white transition hover:bg-red-800 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                <span>{resettingData ? 'Apagando...' : 'Confirmar e Apagar Tudo'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Preencher / Editar 2º Diretor (Vaga Fixa) */}
      {slot2ModalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  {slot2ModalMode === 'assign'
                    ? 'Preencher Novo 2º Diretor'
                    : 'Editar Dados do 2º Diretor'}
                </h3>
                <p className="mt-0.5 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  {slot2ModalMode === 'assign'
                    ? 'Os dados preenchidos aqui ativam o acesso da 2ª Diretoria na opção "Administrador · Diretor" no login.'
                    : 'Atualize os dados cadastrais ou defina uma nova senha para o 2º Diretor.'}
                </p>
              </div>
              <button
                type="button"
                disabled={savingSlot2}
                onClick={() => setSlot2ModalMode(null)}
                className="rounded-lg p-1.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {slot2Step === 'sign' ? (
              <StaffIdentitySignStep
                personName={slot2Name}
                personEmail={slot2Email}
                roleLabel="2º Diretor (Administrador)"
                directorName={currentUser.name}
                idFront={slot2IdFront}
                idBack={slot2IdBack}
                submitLabel={
                  slot2ModalMode === 'assign'
                    ? 'Assinar e Ativar 2º Diretor'
                    : 'Assinar e Salvar 2º Diretor'
                }
                submitting={savingSlot2}
                error={slot2Error}
                onBack={() => {
                  setSlot2Error(null);
                  setSlot2Step('form');
                }}
                onConfirmSignature={async (sig) => {
                  await submitSlot2Request(sig);
                }}
              />
            ) : (
            <form onSubmit={handleSaveSlot2Submit} className="mt-4 space-y-4">
              {slot2Error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3.5 py-2.5 text-sm text-red-800 dark:text-red-300">
                  {slot2Error}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Nome Completo do 2º Diretor *
                </label>
                <input
                  type="text"
                  required
                  value={slot2Name}
                  onChange={(e) => setSlot2Name(e.target.value)}
                  placeholder="Digite o nome completo"
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                    WhatsApp *
                  </label>
                  <input
                    type="tel"
                    required
                    value={slot2Whatsapp}
                    onChange={(e) => setSlot2Whatsapp(e.target.value)}
                    placeholder="11999990000"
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
                    value={slot2Email}
                    onChange={(e) => setSlot2Email(e.target.value)}
                    placeholder="diretor2@fabikpremium.com.br"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Endereço / Unidade
                </label>
                <input
                  type="text"
                  value={slot2Address}
                  onChange={(e) => setSlot2Address(e.target.value)}
                  placeholder="Gestão Administrativa Fabik Premium"
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  {slot2ModalMode === 'assign'
                    ? 'Senha Inicial de Acesso (mínimo 6 caracteres) *'
                    : 'Redefinir Senha (opcional — deixe em branco para manter)'}
                </label>
                <input
                  type="text"
                  required={slot2ModalMode === 'assign'}
                  minLength={6}
                  value={slot2Password}
                  onChange={(e) => setSlot2Password(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2 text-sm font-mono-num focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              {isMainDirector && (
                <StaffIdentityPhotosField
                  idFront={slot2IdFront}
                  idBack={slot2IdBack}
                  confirmedByDirector={slot2IdConfirmed}
                  directorName={currentUser.name}
                  roleLabel="2º Diretor (administrador)"
                  optional={
                    slot2ModalMode === 'edit' &&
                    Boolean(
                      directorSlot2?.idDocumentFront &&
                        directorSlot2?.idDocumentBack &&
                        directorSlot2?.identityDirectorSignature,
                    )
                  }
                  storageKeyPrefix="director2-id"
                  onChangeFront={setSlot2IdFront}
                  onChangeBack={setSlot2IdBack}
                  onChangeConfirmed={setSlot2IdConfirmed}
                />
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                <button
                  type="button"
                  disabled={savingSlot2}
                  onClick={() => setSlot2ModalMode(null)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingSlot2}
                  className="rounded-lg bg-[#10B981] px-5 py-2 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] transition hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                >
                  {savingSlot2
                    ? 'Salvando...'
                    : slot2ModalMode === 'assign' ||
                        !(
                          directorSlot2?.idDocumentFront &&
                          directorSlot2?.idDocumentBack &&
                          directorSlot2?.identityDirectorSignature
                        ) ||
                        slot2IdFront !== (directorSlot2?.idDocumentFront ?? '') ||
                        slot2IdBack !== (directorSlot2?.idDocumentBack ?? '') ||
                        slot2IdConfirmed
                      ? 'Avançar para Conferência e Assinatura →'
                      : 'Salvar Alterações'}
                </button>
              </div>
            </form>
            )}
          </div>
        </div>
      )}

      <CancellationDossierModal
        targetUser={confirmCancelTarget}
        adminName={currentUser.name}
        onClose={() => setConfirmCancelTarget(null)}
        onRefresh={onRefresh}
        onDeleted={async (deletedUser) => {
          await onRefresh();
          setFeedbackNotice(
            `O cadastro de ${deletedUser.name} foi cancelado com assinatura digital e registro do motivo.`,
          );
          setConfirmCancelTarget(null);
        }}
      />

      <DirectorCancellationModal
        targetDirector={confirmCancelDirector2}
        adminName={currentUser.name}
        onClose={() => setConfirmCancelDirector2(null)}
        onCancelled={async () => {
          await onRefresh();
          setFeedbackNotice(
            'Os dados do 2º Diretor foram cancelados mediante assinatura do termo. A aba fixa permanece aberta para novo preenchimento.',
          );
          setConfirmCancelDirector2(null);
        }}
      />
    </div>
  );
};
