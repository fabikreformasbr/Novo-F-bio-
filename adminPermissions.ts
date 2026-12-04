import type {
  AdminAreaActionKey,
  AdminAreaKey,
  AdminServicePermissionKey,
  UserPublic,
} from '../types';

export interface AdminAreaOption {
  key: AdminAreaKey;
  label: string;
  description: string;
}

export interface AdminServiceOption {
  key: AdminServicePermissionKey;
  label: string;
  description: string;
}

export interface AdminAreaActionOption {
  key: AdminAreaActionKey;
  areaKey: AdminAreaKey;
  label: string;
  description: string;
  impliesService?: AdminServicePermissionKey;
  defaultSelected?: boolean;
}

export interface AdminAreaPreset {
  id: string;
  areaName: string;
  description: string;
  areas: AdminAreaKey[];
  services: AdminServicePermissionKey[];
  areaActions: AdminAreaActionKey[];
}

export const ADMIN_AREA_OPTIONS: AdminAreaOption[] = [
  {
    key: 'overview',
    label: 'Painel de Controle',
    description: 'Ver resumo e indicadores das áreas liberadas',
  },
  {
    key: 'materials',
    label: 'Almoxarifado',
    description: 'Materiais, ferramentas, estoque e notas de retirada/devolução',
  },
  {
    key: 'agenda',
    label: 'Agenda',
    description: 'Visualizar e gerenciar agendamentos e compromissos',
  },
  {
    key: 'inspections',
    label: 'Vistorias',
    description: 'Acompanhar, preencher e conferir vistorias técnicas',
  },
  {
    key: 'requests',
    label: 'Catálogo & Chamados',
    description: 'Gerenciar catálogo de serviços e chamados de clientes',
  },
  {
    key: 'clients',
    label: 'Interessados & Clientes',
    description: 'Acompanhar interessados cadastrados e sem cadastro',
  },
  {
    key: 'proposals',
    label: 'Planos & Propostas',
    description: 'Montar propostas, contratos e valores de planos',
  },
  {
    key: 'invoices',
    label: 'Financeiro & Boletos',
    description: 'Boletos, cobranças, pagamentos e parcelamento de materiais',
  },
  {
    key: 'reviews',
    label: 'Avaliações',
    description: 'Elogios, comentários e reclamações de clientes',
  },
  {
    key: 'reports',
    label: 'Relatórios',
    description: 'Gerar, consultar e exportar relatórios operacionais',
  },
  {
    key: 'employees',
    label: 'Colaboradores',
    description: 'Equipe técnica, acertos e conferências de funcionários',
  },
  {
    key: 'registrations',
    label: 'Cadastros (Clientes e Equipe)',
    description: 'Cadastrar e editar clientes e funcionários (gestores/diretores é exclusivo dos Diretores)',
  },
  {
    key: 'cancelled',
    label: 'Cancelados',
    description: 'Auditoria de clientes e atendimentos cancelados',
  },
];

export const ADMIN_SERVICE_OPTIONS: AdminServiceOption[] = [
  {
    key: 'create_edit_records',
    label: 'Cadastrar e Editar Dados',
    description: 'Criar ou alterar itens, fichas, cadastros e registros nas áreas liberadas',
  },
  {
    key: 'sign_approve_notes',
    label: 'Assinar Notas e Conferências',
    description: 'Assinar retiradas/devoluções no almoxarifado, vistorias e termos',
  },
  {
    key: 'schedule_manage',
    label: 'Agendar e Alterar Horários',
    description: 'Marcar, remarcar, iniciar e concluir agendamentos ou chamados',
  },
  {
    key: 'financial_operations',
    label: 'Operações Financeiras e Cobranças',
    description: 'Gerar/baixar boletos, parcelar materiais, decidir notas e ajustar preços',
  },
  {
    key: 'cancel_delete_records',
    label: 'Cancelar / Remover Registros',
    description: 'Cancelar ou excluir itens, notas, agendamentos e cadastros nas áreas liberadas',
  },
];

export const ADMIN_AREA_ACTION_OPTIONS: AdminAreaActionOption[] = [
  // Painel de Controle
  {
    key: 'overview_view_metrics',
    areaKey: 'overview',
    label: 'Ver indicadores e resumo das áreas',
    description: 'Consultar cartões e números consolidados das áreas em que atua',
    defaultSelected: true,
  },

  // Almoxarifado (detalhado por função real de gestor do almoxarifado)
  {
    key: 'materials_catalog_manage',
    areaKey: 'materials',
    label: 'Cadastrar e editar materiais e ferramentas',
    description: 'Adicionar novos produtos, categorias, códigos e preços unitários no catálogo',
    impliesService: 'create_edit_records',
    defaultSelected: true,
  },
  {
    key: 'materials_stock_adjust',
    areaKey: 'materials',
    label: 'Dar entrada, saída e ajustar estoque',
    description: 'Atualizar quantidades disponíveis, repor estoque e definir estoque mínimo',
    impliesService: 'create_edit_records',
    defaultSelected: true,
  },
  {
    key: 'materials_issue_notes',
    areaKey: 'materials',
    label: 'Emitir notas de retirada / empréstimo',
    description: 'Gerar notas de ferramentas e materiais entregues aos colaboradores ou obras',
    impliesService: 'create_edit_records',
    defaultSelected: true,
  },
  {
    key: 'materials_return_sign',
    areaKey: 'materials',
    label: 'Conferir devoluções e assinar notas',
    description: 'Assinar retirada, confirmar devolução, avarias e conferência no almoxarifado',
    impliesService: 'sign_approve_notes',
    defaultSelected: true,
  },
  {
    key: 'materials_financial_decide',
    areaKey: 'materials',
    label: 'Decidir cobranças e acertos de materiais',
    description: 'Definir cobrança, desconto ou parcelamento em notas de materiais e ferramentas',
    impliesService: 'financial_operations',
  },
  {
    key: 'materials_cancel_delete',
    areaKey: 'materials',
    label: 'Cancelar notas ou excluir itens do catálogo',
    description: 'Cancelar notas emitidas e excluir materiais, ferramentas ou categorias',
    impliesService: 'cancel_delete_records',
  },

  // Agenda
  {
    key: 'agenda_create_schedule',
    areaKey: 'agenda',
    label: 'Criar novos agendamentos e vistorias',
    description: 'Marcar vistorias, atendimentos de clientes e compromissos na agenda',
    impliesService: 'schedule_manage',
    defaultSelected: true,
  },
  {
    key: 'agenda_alter_reschedule',
    areaKey: 'agenda',
    label: 'Alterar data, horário e equipe designada',
    description: 'Remarcar atendimentos, adiar compromissos e trocar técnicos escalados',
    impliesService: 'schedule_manage',
    defaultSelected: true,
  },
  {
    key: 'agenda_execute_complete',
    areaKey: 'agenda',
    label: 'Iniciar, confirmar chegada e concluir atendimentos',
    description: 'Atualizar andamento e encerrar agendamentos no painel',
    impliesService: 'schedule_manage',
    defaultSelected: true,
  },
  {
    key: 'agenda_google_sync',
    areaKey: 'agenda',
    label: 'Sincronizar eventos com o Google Agenda',
    description: 'Enviar e atualizar compromissos vinculados ao Google Agenda',
    defaultSelected: true,
  },
  {
    key: 'agenda_cancel_delete',
    areaKey: 'agenda',
    label: 'Cancelar ou excluir agendamentos',
    description: 'Cancelar visitas/compromissos e registrar ausência de colaborador',
    impliesService: 'cancel_delete_records',
  },

  // Vistorias
  {
    key: 'inspections_create_edit',
    areaKey: 'inspections',
    label: 'Criar, preencher e editar vistorias técnicas',
    description: 'Registrar cômodos, fotos, observações técnicas e laudos de vistoria',
    impliesService: 'create_edit_records',
    defaultSelected: true,
  },
  {
    key: 'inspections_sign_approve',
    areaKey: 'inspections',
    label: 'Assinar vistorias como responsável',
    description: 'Aplicar assinatura de validação administrativa na vistoria',
    impliesService: 'sign_approve_notes',
    defaultSelected: true,
  },
  {
    key: 'inspections_reschedule',
    areaKey: 'inspections',
    label: 'Alterar data e horário de vistorias',
    description: 'Remarcar vistorias pendentes ou em andamento',
    impliesService: 'schedule_manage',
  },
  {
    key: 'inspections_cancel_finalize',
    areaKey: 'inspections',
    label: 'Cancelar ou encerrar vistorias sem assinatura',
    description: 'Cancelar vistorias ou concluir por decurso de prazo',
    impliesService: 'cancel_delete_records',
  },

  // Catálogo & Chamados
  {
    key: 'requests_catalog_manage',
    areaKey: 'requests',
    label: 'Gerenciar catálogo de serviços',
    description: 'Criar, editar ou ativar/desativar serviços disponíveis aos clientes',
    impliesService: 'create_edit_records',
    defaultSelected: true,
  },
  {
    key: 'requests_schedule_attend',
    areaKey: 'requests',
    label: 'Agendar, adiar e renovar chamados',
    description: 'Definir técnico, data e atendimento para chamados abertos',
    impliesService: 'schedule_manage',
    defaultSelected: true,
  },
  {
    key: 'requests_cancel_delete',
    areaKey: 'requests',
    label: 'Cancelar chamados ou excluir serviços',
    description: 'Cancelar solicitações de clientes e excluir itens do catálogo',
    impliesService: 'cancel_delete_records',
  },

  // Interessados & Clientes
  {
    key: 'clients_manage_leads',
    areaKey: 'clients',
    label: 'Cadastrar e atualizar interessados',
    description: 'Converter leads sem cadastro e editar status de interessados',
    impliesService: 'create_edit_records',
    defaultSelected: true,
  },
  {
    key: 'clients_evidences',
    areaKey: 'clients',
    label: 'Registrar contatos e evidências de atendimento',
    description: 'Anexar históricos de WhatsApp, ligações, e-mails e status de encerramento',
    impliesService: 'create_edit_records',
    defaultSelected: true,
  },
  {
    key: 'clients_export_cancel',
    areaKey: 'clients',
    label: 'Cancelar interessados e exportar backup',
    description: 'Cancelar interessados/leads e baixar dossiê completo em arquivo',
    impliesService: 'cancel_delete_records',
  },

  // Planos & Propostas
  {
    key: 'proposals_build_send',
    areaKey: 'proposals',
    label: 'Montar propostas e ajustar tabela de preços',
    description: 'Gerar propostas comerciais após vistoria e configurar valores por cômodo',
    impliesService: 'financial_operations',
    defaultSelected: true,
  },
  {
    key: 'proposals_docs_review',
    areaKey: 'proposals',
    label: 'Aprovar/recusar documentos e aplicar descontos',
    description: 'Conferir documentos enviados pelo cliente e liberar descontos comerciais',
    impliesService: 'create_edit_records',
    defaultSelected: true,
  },
  {
    key: 'proposals_plan_actions',
    areaKey: 'proposals',
    label: 'Ativar, pausar ou encerrar planos antecipadamente',
    description: 'Executar ações contratuais e cancelamento antecipado de planos',
    impliesService: 'cancel_delete_records',
  },

  // Financeiro & Boletos
  {
    key: 'invoices_generate_bill',
    areaKey: 'invoices',
    label: 'Gerar boletos, carnês e cobranças',
    description: 'Emitir faturas mensais, carnês e lançamentos de despesas de materiais',
    impliesService: 'financial_operations',
    defaultSelected: true,
  },
  {
    key: 'invoices_confirm_payment',
    areaKey: 'invoices',
    label: 'Confirmar pagamentos e parcelamentos',
    description: 'Dar baixa em boletos pagos e gerenciar parcelas de clientes',
    impliesService: 'financial_operations',
    defaultSelected: true,
  },
  {
    key: 'invoices_adjust_cancel',
    areaKey: 'invoices',
    label: 'Estornar ou cancelar cobranças',
    description: 'Alterar status para estornado/cancelado ou excluir lançamentos financeiros',
    impliesService: 'financial_operations',
  },

  // Avaliações
  {
    key: 'reviews_reply_share',
    areaKey: 'reviews',
    label: 'Responder e compartilhar avaliações',
    description: 'Responder elogios/reclamações, registrar tratativas e compartilhar no painel',
    impliesService: 'create_edit_records',
    defaultSelected: true,
  },
  {
    key: 'reviews_moderate_delete',
    areaKey: 'reviews',
    label: 'Ocultar ou excluir avaliações',
    description: 'Remover avaliações ou respostas indevidas do sistema',
    impliesService: 'cancel_delete_records',
  },

  // Relatórios
  {
    key: 'reports_create_export',
    areaKey: 'reports',
    label: 'Gerar e exportar relatórios',
    description: 'Criar relatórios gerenciais e baixar cópias em PDF',
    impliesService: 'create_edit_records',
    defaultSelected: true,
  },
  {
    key: 'reports_delete',
    areaKey: 'reports',
    label: 'Excluir relatórios salvos',
    description: 'Remover relatórios gerenciais arquivados',
    impliesService: 'cancel_delete_records',
  },

  // Colaboradores
  {
    key: 'employees_create_edit',
    areaKey: 'employees',
    label: 'Cadastrar e editar colaboradores',
    description: 'Adicionar novos técnicos (CPF/CNPJ) e atualizar especialidade ou dados',
    impliesService: 'create_edit_records',
    defaultSelected: true,
  },
  {
    key: 'employees_finance_notes',
    areaKey: 'employees',
    label: 'Decidir acertos financeiros de ferramentas/materiais',
    description: 'Analisar e decidir cobranças ou devoluções no financeiro do almoxarifado da equipe',
    impliesService: 'financial_operations',
    defaultSelected: true,
  },
  {
    key: 'employees_dismiss_backup',
    areaKey: 'employees',
    label: 'Desligar colaborador com PDF e exportar backup',
    description: 'Registrar desligamento com termo assinado e baixar backup do colaborador',
    impliesService: 'cancel_delete_records',
  },

  // Cadastros
  {
    key: 'registrations_create_edit',
    areaKey: 'registrations',
    label: 'Cadastrar e editar clientes e funcionários',
    description: 'Incluir novos cadastros (CPF/CNPJ) e alterar dados cadastrais',
    impliesService: 'create_edit_records',
    defaultSelected: true,
  },
  {
    key: 'registrations_evidences_sign',
    areaKey: 'registrations',
    label: 'Registrar evidências e assinar dossiês',
    description: 'Documentar tratativas e assinar dossiês de cancelamento como gestor',
    impliesService: 'sign_approve_notes',
  },
  {
    key: 'registrations_cancel_backup',
    areaKey: 'registrations',
    label: 'Cancelar cadastros e exportar backups',
    description: 'Cancelar clientes com dossiê e exportar dados cadastrais completos',
    impliesService: 'cancel_delete_records',
  },

  // Cancelados
  {
    key: 'cancelled_manage_evidences',
    areaKey: 'cancelled',
    label: 'Consultar auditoria e registrar evidências',
    description: 'Visualizar histórico de cancelamentos e anexar provas de contato',
    impliesService: 'create_edit_records',
    defaultSelected: true,
  },
  {
    key: 'cancelled_sign_export',
    areaKey: 'cancelled',
    label: 'Assinar termos pendentes e exportar backups',
    description: 'Assinar termos de encerramento e baixar backups de cadastros cancelados',
    impliesService: 'sign_approve_notes',
  },
];

export const ADMIN_AREA_PRESETS: AdminAreaPreset[] = [
  {
    id: 'almoxarifado',
    areaName: 'Almoxarifado',
    description: 'Estoque, ferramentas, materiais e assinatura de notas',
    areas: ['overview', 'materials'],
    services: ['create_edit_records', 'sign_approve_notes'],
    areaActions: [
      'overview_view_metrics',
      'materials_catalog_manage',
      'materials_stock_adjust',
      'materials_issue_notes',
      'materials_return_sign',
    ],
  },
  {
    id: 'financeiro',
    areaName: 'Financeiro',
    description: 'Boletos, faturas, cobranças e propostas comerciais',
    areas: ['overview', 'invoices', 'proposals', 'reports'],
    services: ['create_edit_records', 'financial_operations'],
    areaActions: [
      'overview_view_metrics',
      'invoices_generate_bill',
      'invoices_confirm_payment',
      'proposals_build_send',
      'proposals_docs_review',
      'reports_create_export',
    ],
  },
  {
    id: 'agenda_campo',
    areaName: 'Agenda e Campo',
    description: 'Agendamentos, vistorias técnicas e chamados',
    areas: ['overview', 'agenda', 'inspections', 'requests'],
    services: ['create_edit_records', 'schedule_manage', 'sign_approve_notes'],
    areaActions: [
      'overview_view_metrics',
      'agenda_create_schedule',
      'agenda_alter_reschedule',
      'agenda_execute_complete',
      'agenda_google_sync',
      'inspections_create_edit',
      'inspections_sign_approve',
      'requests_catalog_manage',
      'requests_schedule_attend',
    ],
  },
  {
    id: 'atendimento',
    areaName: 'Atendimento ao Cliente',
    description: 'Interessados, chamados, avaliações e cadastros de clientes',
    areas: ['overview', 'clients', 'requests', 'reviews', 'registrations'],
    services: ['create_edit_records', 'schedule_manage'],
    areaActions: [
      'overview_view_metrics',
      'clients_manage_leads',
      'clients_evidences',
      'requests_catalog_manage',
      'requests_schedule_attend',
      'reviews_reply_share',
      'registrations_create_edit',
    ],
  },
  {
    id: 'equipe',
    areaName: 'Gestão de Equipe',
    description: 'Colaboradores, agenda técnica e notas de materiais',
    areas: ['overview', 'employees', 'agenda', 'materials', 'registrations'],
    services: ['create_edit_records', 'sign_approve_notes', 'schedule_manage'],
    areaActions: [
      'overview_view_metrics',
      'employees_create_edit',
      'employees_finance_notes',
      'agenda_create_schedule',
      'agenda_alter_reschedule',
      'agenda_execute_complete',
      'materials_issue_notes',
      'materials_return_sign',
      'registrations_create_edit',
    ],
  },
  {
    id: 'personalizada',
    areaName: 'Personalizada',
    description: 'Escolha livremente o nome da área, módulos e funções detalhadas abaixo',
    areas: ['overview'],
    services: ['create_edit_records'],
    areaActions: ['overview_view_metrics'],
  },
];

export function isDirectorUser(user?: Partial<UserPublic> | null): boolean {
  if (!user || user.role !== 'admin') return false;
  return (
    user.adminLevel === 'master' ||
    user.directorSlot === 1 ||
    user.directorSlot === 2 ||
    user.id === 'usr-admin-1' ||
    user.id === 'usr-director-2'
  );
}

export function isPrimaryDirector(user?: Partial<UserPublic> | null): boolean {
  if (!isDirectorUser(user)) return false;
  return user?.directorSlot === 1 || user?.id === 'usr-admin-1';
}

export function isAreaManagerUser(user?: Partial<UserPublic> | null): boolean {
  return Boolean(user && user.role === 'admin' && !isDirectorUser(user));
}

export function getAdminRoleDisplayLabel(user?: Partial<UserPublic> | null): string {
  if (!user || user.role !== 'admin') return '';
  if (isPrimaryDirector(user)) return 'Diretor Principal';
  if (isDirectorUser(user)) return '2º Diretor';
  return user.areaName?.trim()
    ? `Gestor de Área · ${user.areaName.trim()}`
    : 'Gestor de Área';
}

export function hasAdminAreaAccess(
  user: Partial<UserPublic> | null | undefined,
  areaKey: AdminAreaKey,
): boolean {
  if (!user || user.role !== 'admin') return false;
  if (isDirectorUser(user)) return true;
  const allowed = user.allowedAreas ?? [];
  return allowed.includes(areaKey);
}

export function hasAdminServiceAccess(
  user: Partial<UserPublic> | null | undefined,
  serviceKey: AdminServicePermissionKey,
): boolean {
  if (!user || user.role !== 'admin') return false;
  if (isDirectorUser(user)) return true;
  if (Array.isArray(user.allowedAreaActions)) {
    const allowedAreas = new Set(user.allowedAreas ?? []);
    return user.allowedAreaActions.some((actKey) => {
      const opt = ADMIN_AREA_ACTION_OPTIONS.find((item) => item.key === actKey);
      return Boolean(
        opt &&
          opt.impliesService === serviceKey &&
          allowedAreas.has(opt.areaKey),
      );
    });
  }
  const allowed = user.allowedServices ?? [];
  return allowed.includes(serviceKey);
}

export function hasAdminAreaActionAccess(
  user: Partial<UserPublic> | null | undefined,
  areaKey: AdminAreaKey,
  actionKey: AdminAreaActionKey,
): boolean {
  if (!user || user.role !== 'admin') return false;
  if (isDirectorUser(user)) return true;
  if (!hasAdminAreaAccess(user, areaKey)) return false;

  if (Array.isArray(user.allowedAreaActions)) {
    return user.allowedAreaActions.includes(actionKey);
  }

  // Fallback para gestores antigos que só tinham allowedServices
  const opt = ADMIN_AREA_ACTION_OPTIONS.find((item) => item.key === actionKey);
  if (!opt?.impliesService) return true;
  return (user.allowedServices ?? []).includes(opt.impliesService);
}

export function getActionsForArea(areaKey: AdminAreaKey): AdminAreaActionOption[] {
  return ADMIN_AREA_ACTION_OPTIONS.filter((opt) => opt.areaKey === areaKey);
}

export function getDefaultActionsForArea(areaKey: AdminAreaKey): AdminAreaActionKey[] {
  return ADMIN_AREA_ACTION_OPTIONS.filter(
    (opt) => opt.areaKey === areaKey && opt.defaultSelected,
  ).map((opt) => opt.key);
}

export function deriveLegacyServicesFromAreaActions(
  actions: AdminAreaActionKey[],
): AdminServicePermissionKey[] {
  const services = new Set<AdminServicePermissionKey>();
  actions.forEach((actKey) => {
    const opt = ADMIN_AREA_ACTION_OPTIONS.find((o) => o.key === actKey);
    if (opt?.impliesService) {
      services.add(opt.impliesService);
    }
  });
  return Array.from(services);
}

export function getEffectiveAreaActionsForUser(
  user: Partial<UserPublic> | null | undefined,
): AdminAreaActionKey[] {
  if (!user || user.role !== 'admin') return [];
  if (isDirectorUser(user)) {
    return ADMIN_AREA_ACTION_OPTIONS.map((o) => o.key);
  }
  const allowedAreas = new Set(user.allowedAreas ?? []);
  if (Array.isArray(user.allowedAreaActions)) {
    return user.allowedAreaActions.filter((actKey) => {
      const opt = ADMIN_AREA_ACTION_OPTIONS.find((o) => o.key === actKey);
      return Boolean(opt && allowedAreas.has(opt.areaKey));
    });
  }
  const legacyServices = new Set(user.allowedServices ?? []);
  return ADMIN_AREA_ACTION_OPTIONS.filter(
    (opt) =>
      allowedAreas.has(opt.areaKey) &&
      (!opt.impliesService || legacyServices.has(opt.impliesService)),
  ).map((o) => o.key);
}

export function getAreaLabel(key: AdminAreaKey): string {
  return ADMIN_AREA_OPTIONS.find((opt) => opt.key === key)?.label ?? key;
}

export function getServiceLabel(key: AdminServicePermissionKey): string {
  return ADMIN_SERVICE_OPTIONS.find((opt) => opt.key === key)?.label ?? key;
}

export function getAreaActionLabel(key: AdminAreaActionKey): string {
  return ADMIN_AREA_ACTION_OPTIONS.find((opt) => opt.key === key)?.label ?? key;
}
