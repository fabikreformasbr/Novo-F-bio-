export interface RoleAgendaFunctionOption {
  key: string;
  category: string;
  label: string;
  description: string;
  supportsCatalogPick?: boolean;
}

// Colaborador não agenda serviços, atendimentos ou vistorias — somente Lembretes Pessoais
export const EMPLOYEE_AGENDA_FUNCTION_OPTIONS: RoleAgendaFunctionOption[] = [
  {
    key: 'emp_personal_reminder',
    category: 'Lembrete Pessoal',
    label: 'Lembrete Pessoal',
    description:
      'Colaboradores não podem agendar serviços, atendimentos ou vistorias — somente lembretes pessoais na sua agenda.',
  },
];

// Funções já existentes no painel do Cliente (sem vistoria, sem funções de colaborador ou admin)
export const CLIENT_AGENDA_FUNCTION_OPTIONS: RoleAgendaFunctionOption[] = [
  {
    key: 'cli_service_followup',
    category: 'Acompanhamento de Serviço',
    label: 'Acompanhamento de Serviço',
    description:
      'Organizar horário pessoal para acompanhar um serviço do Catálogo & Chamados no seu imóvel.',
    supportsCatalogPick: true,
  },
  {
    key: 'cli_receive_visit',
    category: 'Recebimento no Imóvel',
    label: 'Recebimento de Técnico / Material',
    description:
      'Reservar horário pessoal para receber equipe técnica ou entrega de materiais no imóvel.',
  },
  {
    key: 'cli_plan',
    category: 'Lembrete de Plano',
    label: 'Meu Plano (Renovação / Alteração)',
    description:
      'Lembrete pessoal referente a vencimento, renovação ou solicitação em Meu Plano.',
  },
  {
    key: 'cli_invoice',
    category: 'Lembrete de Boleto',
    label: 'Meus Boletos (Pagamento)',
    description:
      'Lembrete pessoal para conferência ou pagamento em Meus Boletos.',
  },
  {
    key: 'cli_review',
    category: 'Avaliação de Atendimento',
    label: 'Avaliações (Pós-Atendimento)',
    description:
      'Lembrete pessoal para registrar sua avaliação após conclusão do atendimento.',
  },
];

export function isEmployeeCategoryAllowed(category: string): boolean {
  const normalized = category.trim().toLowerCase();
  if (!normalized) return false;
  return EMPLOYEE_AGENDA_FUNCTION_OPTIONS.some(
    (opt) => opt.category.toLowerCase() === normalized,
  );
}

export function isClientCategoryAllowed(category: string): boolean {
  const normalized = category.trim().toLowerCase();
  if (!normalized) return false;
  return CLIENT_AGENDA_FUNCTION_OPTIONS.some(
    (opt) => opt.category.toLowerCase() === normalized,
  );
}
