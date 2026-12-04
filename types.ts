export type UserRole = 'admin' | 'employee' | 'client';

export type AdminLevel = 'master' | 'standard';

export type DirectorSlot = 1 | 2;

export type DirectorSlotStatus = 'active' | 'cancelled';

export type AdminAreaKey =
  | 'overview'
  | 'materials'
  | 'agenda'
  | 'inspections'
  | 'requests'
  | 'clients'
  | 'proposals'
  | 'invoices'
  | 'reviews'
  | 'reports'
  | 'employees'
  | 'registrations'
  | 'cancelled';

export type AdminServicePermissionKey =
  | 'create_edit_records'
  | 'sign_approve_notes'
  | 'schedule_manage'
  | 'financial_operations'
  | 'cancel_delete_records';

export type AdminAreaActionKey =
  | 'overview_view_metrics'
  | 'materials_catalog_manage'
  | 'materials_stock_adjust'
  | 'materials_issue_notes'
  | 'materials_return_sign'
  | 'materials_financial_decide'
  | 'materials_cancel_delete'
  | 'agenda_create_schedule'
  | 'agenda_alter_reschedule'
  | 'agenda_execute_complete'
  | 'agenda_google_sync'
  | 'agenda_cancel_delete'
  | 'inspections_create_edit'
  | 'inspections_sign_approve'
  | 'inspections_reschedule'
  | 'inspections_cancel_finalize'
  | 'requests_catalog_manage'
  | 'requests_schedule_attend'
  | 'requests_cancel_delete'
  | 'clients_manage_leads'
  | 'clients_evidences'
  | 'clients_export_cancel'
  | 'proposals_build_send'
  | 'proposals_docs_review'
  | 'proposals_plan_actions'
  | 'invoices_generate_bill'
  | 'invoices_confirm_payment'
  | 'invoices_adjust_cancel'
  | 'reviews_reply_share'
  | 'reviews_moderate_delete'
  | 'reports_create_export'
  | 'reports_delete'
  | 'employees_create_edit'
  | 'employees_finance_notes'
  | 'employees_dismiss_backup'
  | 'registrations_create_edit'
  | 'registrations_evidences_sign'
  | 'registrations_cancel_backup'
  | 'cancelled_manage_evidences'
  | 'cancelled_sign_export';

export type ClientStatus =
  | 'Interessado'
  | 'Em Vistoria'
  | 'Assinante Ativo'
  | 'Cancelamento Solicitado';

export type PlanTier = 'basico' | 'comfort' | 'corporativo';

export type PlanModality = 'Standard' | 'Plus Cashback';

export type FidelityMonths = 6 | 12 | 24;

export interface VaultTransaction {
  id: string;
  date: string;
  vault: 'client' | 'bonus';
  type: 'aporte' | 'bonus' | 'correcao' | 'uso_material' | 'resgate' | 'expiracao';
  amount: number;
  description: string;
  invoiceId?: string;
  materialExpenseId?: string;
}

export interface PlanChangeRequest {
  id: string;
  clientId: string;
  clientName: string;
  requestType: 'Upgrade' | 'Downgrade' | 'Renovação' | 'Modalidade' | 'Suporte';
  targetTier?: PlanTier;
  targetModality?: PlanModality;
  targetFidelity?: FidelityMonths;
  message: string;
  status: 'Pendente' | 'Atendido';
  createdAt: string;
}

export type ContractStatus =
  | 'Não Assinado - Pendente'
  | 'Não Assinado - Cancelado'
  | 'Assinado - Ativo'
  | 'Assinado - Pausado'
  | 'Assinado - Cancelado';

export interface ClientContract {
  contractId: string;
  createdAt: string;
  signedAt?: string;
  status: ContractStatus;
  personType: 'PF' | 'PJ';
  clientName: string;
  clientEmail: string;
  clientPhone?: string;
  cpf: string;
  cnpj?: string;
  companyName?: string;
  companyAddress?: string;
  serviceAddress: string;
  inspectionProtocol?: string;
  inspectionNotes?: string;
  planTier: PlanTier;
  planLabel: string;
  planModality: PlanModality;
  fidelityMonths: FidelityMonths;
  monthlyPrice: number;
  firstMonthPrice?: number;
  promoSummary?: string;
  servicesLimit: number;
  emergenciesLimit: number;
  plusClientMonthly?: number;
  plusBonusMonthly?: number;
  correctionRate?: number;
}

export type ClosureStatus =
  | 'Encerrado com Assinatura'
  | 'Encerrado por Decurso de Prazo - Sem Contestação após 5 dias'
  | 'Solicitação Desistida pelo Cliente';

export type CommunicationChannel =
  | 'WhatsApp Texto'
  | 'Ligação'
  | 'E-mail'
  | 'Presencial'
  | 'Portal Fabik';

export interface CommunicationEvidence {
  id: string;
  occurredAt: string;
  channel: CommunicationChannel;
  summary: string;
  attachmentRef?: string;
  attachmentName?: string;
  attachmentMimeType?: string;
  attachmentUploadedAt?: string;
  recordedBy: string;
}

export type DocumentsApprovalStatus =
  | 'not_submitted'
  | 'pending'
  | 'approved'
  | 'rejected';

export interface UserPublic {
  id: string;
  name: string;
  email: string;
  whatsapp: string;
  address: string;
  role: UserRole;
  adminLevel?: AdminLevel;
  directorSlot?: DirectorSlot;
  directorSlotStatus?: DirectorSlotStatus;
  directorCancelledAt?: string;
  directorCancelledByName?: string;
  directorCancellationReason?: string;
  directorCancellationSignature?: InspectionSignature | null;
  areaName?: string;
  allowedAreas?: AdminAreaKey[];
  allowedServices?: AdminServicePermissionKey[];
  allowedAreaActions?: AdminAreaActionKey[];
  specialty?: string;
  status: ClientStatus;
  closureStatus?: ClosureStatus;
  cancellationRequestedAt?: string;
  communicationEvidences?: CommunicationEvidence[];
  documentType: 'CPF' | 'CNPJ' | null;
  documentNumber: string | null;
  personType?: 'PF' | 'PJ';
  cpf?: string;
  cnpj?: string;
  companyName?: string;
  companyFantasyName?: string;
  companyAddress?: string;
  idDocumentFront?: string;
  idDocumentBack?: string;
  idDocumentFrontUploadedAt?: string;
  idDocumentBackUploadedAt?: string;
  documentsApprovalStatus?: DocumentsApprovalStatus;
  documentsSubmittedAt?: string;
  documentsReviewedAt?: string;
  documentsReviewedBy?: string;
  documentsRejectionReason?: string;
  identityVerifiedByDirector1Id?: string;
  identityVerifiedByDirector1Name?: string;
  identityVerifiedByDirector1At?: string;
  identityDirectorSignature?: InspectionSignature | null;
  planTier: PlanTier | null;
  planModality: PlanModality | null;
  fidelityMonths: FidelityMonths | null;
  lockedFidelityMonths?: FidelityMonths;
  remainingFidelityInstallments?: number;
  remainingMaterialInstallments?: number;
  monthlyPrice: number;
  monthlyCashback: number;
  cashbackBalance: number;
  clientVaultBalance?: number;
  clientVaultCorrectionTotal?: number;
  bonusVaultBalance?: number;
  cashbackClientMonthlyContribution?: number;
  cashbackBonusMonthly?: number;
  vaultTransactions?: VaultTransaction[];
  fidelityStartDate?: string;
  nextCycleDate?: string;
  nextRenewalDate?: string;
  lastCorrectionMonth?: string;
  vaultRedeemedAt?: string;
  vaultRedeemedAmount?: number;
  planChangeRequests?: PlanChangeRequest[];
  contracts?: ClientContract[];
  servicesLimitMonth: number;
  servicesUsedMonth: number;
  emergenciesLimitMonth: number;
  emergenciesUsedMonth: number;
  creditsActive?: boolean;
  firstMonthDiscountApplied?: boolean;
  promoInvoicesAppliedCount?: number;
  promoDiscountConfig?: PromoDiscountConfig;
  currentCycleMonth?: string;
  normalRescheduleBlockedUntil?: string;
  lastNormalRescheduleOrCancelAt?: string;
  lastFullBackupAt?: string;
  dossierAdminSignature?: InspectionSignature | null;
  dossierAdminSignedAt?: string;
  dossierSentToClientAt?: string;
  dossierClientDownloadedAt?: string;
  dossierClientSignature?: InspectionSignature | null;
  dossierClientSignedAt?: string;
  createdAt: string;
}

export type PromoDiscountMode = 'percent' | 'fixed';

export interface PromoDiscountMonthConfig {
  percent: number;
  fixedAmount: number;
}

export interface PromoDiscountConfig {
  durationMonths: number;
  mode: PromoDiscountMode;
  months: PromoDiscountMonthConfig[];
}

export type RoomPricingKey =
  | 'bathrooms'
  | 'kitchens'
  | 'bedrooms'
  | 'livingRooms'
  | 'balconies'
  | 'offices'
  | 'serviceAreas'
  | 'penthouses'
  | 'pools'
  | 'bbqs'
  | 'floors'
  | 'distanceKm';

export type RoomUnitPrices = Record<string, number>;

export interface GlobalPlanRoomItem {
  key: string;
  label: string;
  unitLabel: string;
  price: number;
  isRoomType?: boolean;
  keywords?: string[];
}

export interface TierPricingRule {
  name?: string;
  baseStandard: number;
  plusExtra: number;
  plusExtraMode?: 'fixed' | 'percent';
  plusExtraPercent?: number;
  monthlyCashback: number;
  cashbackMode?: 'fixed' | 'percent';
  cashbackPercentOfExtra?: number;
  roomMultiplier: number;
  servicesLimitMonth?: number;
  emergenciesLimitMonth?: number;
}

export interface GlobalPlanPricingConfig {
  unitPrices: RoomUnitPrices;
  roomItems?: GlobalPlanRoomItem[];
  tiers: Record<PlanTier, TierPricingRule>;
  promoDiscount?: PromoDiscountConfig;
  clientVaultMonthlyCorrectionRate?: number;
  supportWhatsapp?: string;
  supportPhone?: string;
  updatedAt?: string;
}

export type InspectionCategory =
  | 'Vistoria Inicial'
  | 'Vistoria de Serviço';

export type InspectionStatus =
  | 'Em Preenchimento'
  | 'Aguardando Assinatura'
  | 'Assinada';

export interface InspectionRoom {
  id: string;
  name: string;
  notes: string;
  photos: string[];
  beforePhotos?: string[];
  afterPhotos?: string[];
  photoUploadTimestamps?: Record<string, string>;
}

export interface InspectionCounts {
  floors: number;
  totalRooms: number;
  bedrooms: number;
  livingRooms: number;
  kitchens: number;
  bathrooms: number;
  offices: number;
  serviceAreas: number;
  balconies: number;
  penthouses: number;
  pools: number;
  bbqs: number;
  distanceKm: number;
  othersNote: string;
  customCounts?: Record<string, number>;
}

export interface PlanProposalOption {
  tier: PlanTier;
  standardMonthly: number;
  plusMonthly: number;
  monthlyCashback: number;
}

export type PlanProposalMap = Record<PlanTier, PlanProposalOption>;

export interface InspectionSignature {
  mode: 'draw' | 'type';
  data: string;
  signerName: string;
  signedAt: string;
}

export interface InspectionScheduleAlteration {
  id: string;
  previousDate: string;
  previousTime?: string;
  previousEmployeeIds?: string[];
  previousEmployeeNames?: string[];
  previousSignatureEmployeeName?: string;
  newDate: string;
  newTime: string;
  newEmployeeIds: string[];
  newEmployeeNames: string[];
  newEmployeePhones?: string[];
  newSignatureEmployeeName?: string;
  reason?: string;
  adminSignature: InspectionSignature;
  clientSignature?: InspectionSignature | null;
  requiresEmployeeSignature?: boolean;
  employeeSignature?: InspectionSignature | null;
  requestedAt: string;
}

export interface Inspection {
  id: string;
  protocol: string;
  clientId: string;
  clientName: string;
  clientAddress: string;
  category: InspectionCategory;
  status: InspectionStatus;
  date: string;
  scheduledTime?: string;
  assignedEmployeeIds?: string[];
  assignedEmployeeNames?: string[];
  assignedEmployeePhones?: string[];
  signatureEmployeeId?: string;
  signatureEmployeeName?: string;
  appointmentId?: string;
  serviceRequestId?: string;
  requestedServiceName?: string;
  requestedRoomName?: string;
  clientRequestMedia?: ServiceRequestMedia[];
  counts: InspectionCounts;
  rooms: InspectionRoom[];
  technicalSummary: string;
  proposal: PlanProposalMap | null;
  proposalSentAt?: string | null;
  proposalNotes?: string;
  proposalRoomPricing?: RoomUnitPrices;
  proposalPromoDiscount?: PromoDiscountConfig;
  employeeSignature?: InspectionSignature | null;
  signature: InspectionSignature | null;
  adminSignature?: InspectionSignature | null;
  scheduleAlterations?: InspectionScheduleAlteration[];
  materialsUsed?: MaterialUsedItem[];
  materialsTotal?: number;
  materialReceiptNumber?: string;
  materialNoteGeneratedAt?: string;
  materialExpenseId?: string;
  arrivedAt?: string;
  enteredAt?: string;
  submittedAt?: string;
  concludedAt?: string;
  cancellationPending?: boolean;
  cancellationRequestedAt?: string;
  cancellationReason?: string;
  cancellationAdminSignature?: InspectionSignature | null;
  cancellationClientSignature?: InspectionSignature | null;
  cancellationEmployeeSignature?: InspectionSignature | null;
  cancellationRequiresEmployeeSignature?: boolean;
  cancellationClientNotSignedEvidence?: boolean;
  clientOutOfPlan?: boolean;
  clientOutOfPlanAt?: string;
  createdAt: string;
}

export type AppointmentType =
  | 'Vistoria Inicial'
  | 'Vistoria de Serviço'
  | 'Serviço Normal'
  | 'Chamado de Emergência'
  | 'Compromisso Livre'
  | (string & {});

export type AppointmentStatus =
  | 'Agendado'
  | 'Em Andamento'
  | 'Concluído'
  | 'Cancelado';

export interface MaterialCatalogItem {
  id: string;
  name: string;
  unit: string;
  quantity?: number;
  unitPrice: number;
  category: string;
}

export interface MaterialUsedItem {
  materialId: string;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export type ToolItemKind = 'retornavel' | 'descartavel';

export interface ToolCatalogItem {
  id: string;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  category: string;
  itemKind?: ToolItemKind;
  patrimonyCode?: string;
}

export interface ToolNoteItem {
  toolId: string;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  itemKind?: ToolItemKind;
  patrimonyCode?: string;
}

export type ToolNoteStatus =
  | 'Aguardando Assinatura (Retirada)'
  | 'Em Posse do Funcionário'
  | 'Aguardando Assinatura (Devolução)'
  | 'Devolvida ao Almoxarifado'
  | 'Consumo Descartável (Sem Devolução)'
  | 'Cancelada pelo Admin';

export type ToolFinancialDecision =
  | 'pending_admin'
  | 'must_return'
  | 'returned'
  | 'no_charge_authorized'
  | 'charge_employee'
  | 'cancelled';

export type MaterialFinancialDecision =
  | 'pending_admin'
  | 'no_charge_authorized'
  | 'return_required'
  | 'returned_to_warehouse'
  | 'charge_employee'
  | 'cancelled';

export interface ToolNote {
  id: string;
  noteNumber: string;
  employeeId: string;
  employeeName: string;
  items: ToolNoteItem[];
  totalAmount?: number;
  notes?: string;
  status: ToolNoteStatus;
  checkoutRequestedAt: string;
  checkoutDate?: string;
  employeeCheckoutSignature?: InspectionSignature | null;
  adminCheckoutSignature?: InspectionSignature | null;
  returnRequestedAt?: string;
  returnDate?: string;
  returnNotes?: string;
  employeeReturnSignature?: InspectionSignature | null;
  adminReturnSignature?: InspectionSignature | null;
  financialDecision?: ToolFinancialDecision;
  chargedAmount?: number;
  financialDecisionBy?: string;
  financialDecisionAt?: string;
  financialDecisionNote?: string;
  financialAdminSignature?: InspectionSignature | null;
  cancelledAt?: string;
  cancelledByName?: string;
  usageScope?: 'Uso Geral';
  createdByRole: UserRole;
  createdByName: string;
  createdAt: string;
}

export type EmployeeMaterialNotePurpose =
  | 'Retirar do Almoxarifado'
  | 'Devolução ao Almoxarifado'
  | 'Retirada do Almoxarifado'
  | 'Compra de Material';

export type EmployeeMaterialNoteStatus =
  | 'Aguardando Assinatura do Almoxarifado'
  | 'Aguardando Assinatura do Funcionário'
  | 'Concluída e Assinada'
  | 'Cancelada pelo Admin';

export interface EmployeeMaterialNote {
  id: string;
  noteNumber: string;
  purpose: EmployeeMaterialNotePurpose;
  usageScope?: 'Uso Geral' | 'Estoque Interno' | 'Uso Geral / Interno' | 'Cliente / Obra';
  employeeId: string;
  employeeName: string;
  clientId?: string;
  clientName?: string;
  appointmentId?: string;
  appointmentTitle?: string;
  inspectionId?: string;
  serviceRequestId?: string;
  protocol?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  serviceName?: string;
  roomName?: string;
  media?: ServiceRequestMedia[];
  linkedExpenseId?: string;
  items: MaterialUsedItem[];
  totalAmount: number;
  notes?: string;
  status: EmployeeMaterialNoteStatus;
  employeeSignature?: InspectionSignature | null;
  adminSignature?: InspectionSignature | null;
  signedAt?: string;
  financialDecision?: MaterialFinancialDecision;
  chargedAmount?: number;
  financialDecisionBy?: string;
  financialDecisionAt?: string;
  financialDecisionNote?: string;
  financialAdminSignature?: InspectionSignature | null;
  cancelledAt?: string;
  cancelledByName?: string;
  returnRequestedAt?: string;
  returnedAt?: string;
  returnNotes?: string;
  employeeReturnSignature?: InspectionSignature | null;
  adminReturnSignature?: InspectionSignature | null;
  sentToClientAt?: string;
  employeeDeliverySignature?: InspectionSignature | null;
  employeeDeliveredAt?: string;
  clientConfirmationSignature?: InspectionSignature | null;
  clientConfirmedAt?: string;
  createdByRole: UserRole;
  createdByName: string;
  createdAt: string;
}

export interface Appointment {
  id: string;
  clientId: string;
  clientName: string;
  clientWhatsapp: string;
  address: string;
  protocol: string;
  type: AppointmentType;
  isCustom?: boolean;
  title: string;
  date: string;
  time: string;
  durationMinutes?: number;
  status: AppointmentStatus;
  notes: string;
  serviceRequestId?: string;
  assignedEmployeeIds?: string[];
  assignedEmployeeNames?: string[];
  assignedEmployeePhones?: string[];
  signatureEmployeeId?: string;
  signatureEmployeeName?: string;
  inspectionId?: string;
  materialsUsed?: MaterialUsedItem[];
  materialsTotal?: number;
  employeeSignature?: InspectionSignature | null;
  clientSignature?: InspectionSignature | null;
  completedAt?: string;
  receiptNumber?: string;
  creditDeducted?: boolean;
  startedAt?: string;
  startedByEmployeeId?: string;
  startedByEmployeeName?: string;
  arrivalCheckinAt?: string;
  arrivalCheckinPhoto?: ServiceRequestMedia | null;
  arrivalCheckinEmployeeSignature?: InspectionSignature | null;
  arrivalPending?: boolean;
  arrivalRequestedAt?: string;
  arrivalEmployeeSignature?: InspectionSignature | null;
  arrivalClientSignature?: InspectionSignature | null;
  cancelledAt?: string;
  cancelledByRole?: UserRole;
  cancelledByName?: string;
  cancellationReason?: string;
  cancellationPending?: boolean;
  cancellationRequestedAt?: string;
  cancellationAdminSignature?: InspectionSignature | null;
  cancellationEmployeeSignature?: InspectionSignature | null;
  cancellationClientSignature?: InspectionSignature | null;
  cancellationRequiresEmployeeSignature?: boolean;
  cancellationClientNotSignedEvidence?: boolean;
  cancellationPhoto?: ServiceRequestMedia | null;
  cancellationClientAbsent?: boolean;
  cancellationEmployeeNoShow?: boolean;
  creditRefunded?: boolean;
  creditForfeited?: boolean;
  renewedToRequestId?: string;
  scheduleAlterations?: InspectionScheduleAlteration[];
  clientOutOfPlan?: boolean;
  clientOutOfPlanAt?: string;
  createdByUserId?: string;
  createdByRole?: UserRole;
  createdByName?: string;
  googleCalendarSyncByUserId?: Record<
    string,
    {
      eventId?: string;
      htmlLink?: string;
      syncedAt: string;
      accountEmail?: string;
    }
  >;
}

export type ServiceCategory =
  | 'Elétrica'
  | 'Hidráulica'
  | 'Climatização'
  | 'Pintura'
  | 'Reparos Gerais';

export interface ServiceCatalogItem {
  id: string;
  name: string;
  category: ServiceCategory;
  description: string;
  allowedPlans: PlanTier[];
  durationMinutes?: number;
  pinned?: boolean;
}

export type ServiceRequestUrgency = 'Normal' | 'Emergência';

export type ServiceRequestStatus =
  | 'Solicitado'
  | 'Agendado'
  | 'Em Andamento'
  | 'Concluído'
  | 'Cancelado';

export interface ServiceRequestMedia {
  id: string;
  type: 'image' | 'video';
  dataUrl: string;
  name?: string;
  sizeBytes?: number;
  uploadedAt?: string;
}

export interface ServiceRequest {
  id: string;
  clientId: string;
  clientName: string;
  serviceId: string;
  serviceName: string;
  category: ServiceCategory;
  urgency: ServiceRequestUrgency;
  roomId?: string;
  roomName?: string;
  cycleMonth?: string;
  notes: string;
  media?: ServiceRequestMedia[];
  status: ServiceRequestStatus;
  appointmentId?: string;
  inspectionId?: string;
  assignedEmployeeIds?: string[];
  assignedEmployeeNames?: string[];
  signatureEmployeeId?: string;
  signatureEmployeeName?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  durationMinutes?: number;
  startedAt?: string;
  startedByEmployeeId?: string;
  startedByEmployeeName?: string;
  arrivalCheckinAt?: string;
  arrivalCheckinPhoto?: ServiceRequestMedia | null;
  arrivalCheckinEmployeeSignature?: InspectionSignature | null;
  arrivalPending?: boolean;
  arrivalRequestedAt?: string;
  arrivalEmployeeSignature?: InspectionSignature | null;
  arrivalClientSignature?: InspectionSignature | null;
  cancelledAt?: string;
  cancelledByRole?: UserRole;
  cancelledByName?: string;
  cancellationReason?: string;
  cancellationPending?: boolean;
  cancellationRequestedAt?: string;
  cancellationRequestedWithinFreeWindow?: boolean;
  cancellationAdminSignature?: InspectionSignature | null;
  cancellationEmployeeSignature?: InspectionSignature | null;
  cancellationClientSignature?: InspectionSignature | null;
  cancellationRequiresEmployeeSignature?: boolean;
  cancellationPhoto?: ServiceRequestMedia | null;
  cancellationClientAbsent?: boolean;
  cancellationClientNotSignedEvidence?: boolean;
  cancellationEmployeeNoShow?: boolean;
  creditRefunded?: boolean;
  creditForfeited?: boolean;
  renewedToRequestId?: string;
  renewedFromRequestId?: string;
  renewedFromAppointmentId?: string;
  skipCreditDeduction?: boolean;
  completedAt?: string;
  reviewFollowUpAt?: string;
  reviewFollowUpById?: string;
  reviewFollowUpByName?: string;
  reviewFollowUpNote?: string;
  createdAt: string;
}

export type MaterialExpenseStatus =
  | 'Aguardando Escolha do Admin'
  | 'Coberto pelo Cofre'
  | 'Aguardando Parcelamento'
  | 'Parcelado'
  | 'Desconto Programado no Cashback';

export type MaterialBillingMode =
  | 'standard_parcel'
  | 'plus_full_next_boleto'
  | 'plus_parcel_boletos'
  | 'plus_vault_plus_parcel_cashback'
  | 'plus_vault_plus_next_boleto';

export interface MaterialExpense {
  id: string;
  clientId: string;
  clientName: string;
  description: string;
  totalAmount: number;
  cashbackDeducted: number;
  clientVaultDeducted?: number;
  bonusVaultDeducted?: number;
  remainingAmount: number;
  installments: number;
  installmentAmount: number;
  status?: MaterialExpenseStatus;
  billingMode?: MaterialBillingMode;
  adminDecisionSummary?: string;
  settledAt?: string;
  settledByName?: string;
  cashbackShortfallRemaining?: number;
  cashbackInstallmentsTotal?: number;
  cashbackInstallmentsPaid?: number;
  cashbackInstallmentAmount?: number;
  extraInstallmentsAllowed?: boolean;
  inspectionId?: string;
  appointmentId?: string;
  serviceRequestId?: string;
  receiptNumber?: string;
  materialsUsed?: MaterialUsedItem[];
  employeeSignature?: InspectionSignature | null;
  clientSignature?: InspectionSignature | null;
  createdAt: string;
}

export type InvoiceStatus = 'Em Aberto' | 'Pago' | 'Vencido';

export interface Invoice {
  id: string;
  clientId: string;
  clientName: string;
  referenceMonth: string;
  description: string;
  baseMonthly: number;
  originalMonthlyPrice?: number;
  discountAmount?: number;
  isFirstMonthDiscount?: boolean;
  customDiscountLabel?: string;
  cashbackCredited?: boolean;
  creditsGrantedForInvoice?: boolean;
  extraMaterialAmount: number;
  originalExtraMaterialAmount?: number;
  totalAmount: number;
  dueDate: string;
  barcode: string;
  paymentLink: string;
  status: InvoiceStatus;
  installmentNumber?: number;
  totalInstallments?: number;
  isCarneInstallment?: boolean;
  isAvulsoMaterial?: boolean;
  carneId?: string;
  cycleStartDate?: string;
  pixCode?: string;
  pixGeneratedAt?: string;
  materialBreakdown?: Array<{
    expenseId: string;
    description: string;
    amount: number;
  }>;
  scheduledCashbackBreakdown?: Array<{
    expenseId: string;
    description: string;
    amount: number;
    installmentIndex: number;
    totalInstallments: number;
  }>;
  createdAt: string;
  paidAt?: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  level: 'info' | 'warning' | 'urgent';
  read: boolean;
  createdAt: string;
  relatedTab?: string;
}

export type ServiceReviewType = 'Elogio' | 'Comentário' | 'Reclamação';

export interface ServiceReviewPhoto {
  id: string;
  dataUrl: string;
  name?: string;
  sizeBytes?: number;
  uploadedAt?: string;
}

export interface ServiceReviewReply {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: 'admin' | 'client';
  message: string;
  createdAt: string;
}

export interface ServiceReview {
  id: string;
  serviceRequestId?: string;
  clientId: string;
  clientName: string;
  serviceName: string;
  roomName?: string;
  assignedEmployeeNames?: string[];
  rating: number;
  type: ServiceReviewType;
  comment: string;
  photos?: ServiceReviewPhoto[];
  sharedWithCommunity: boolean;
  sharedAt?: string;
  likedByUserIds: string[];
  companyReply?: ServiceReviewReply;
  clientReply?: ServiceReviewReply;
  receivedAfterClientFollowUp?: boolean;
  clientFollowUpAt?: string;
  clientFollowUpByName?: string;
  createdAt: string;
}

export type AdminReportCategory =
  | 'geral'
  | 'financeiro'
  | 'clientes'
  | 'agenda'
  | 'vistorias'
  | 'chamados'
  | 'almoxarifado'
  | 'equipe'
  | 'avaliacoes';

export interface AdminReportKpi {
  label: string;
  value: string;
  hint?: string;
}

export interface AdminReport {
  id: string;
  code: string;
  title: string;
  category: AdminReportCategory;
  dateFrom?: string;
  dateTo?: string;
  clientId?: string;
  clientName?: string;
  employeeId?: string;
  employeeName?: string;
  notes?: string;
  kpis: AdminReportKpi[];
  columns: string[];
  rows: string[][];
  createdById: string;
  createdByName: string;
  createdAt: string;
  updatedAt?: string;
}

export type UnregisteredLeadStatus =
  | 'Recém Chegados'
  | 'Aguardando Contato'
  | 'Contatado'
  | 'Sem Retorno'
  | 'Convertido'
  | 'Cancelado';

export interface UnregisteredLead {
  id: string;
  personType?: 'PF' | 'PJ';
  name?: string;
  companyFantasyName?: string;
  whatsapp?: string;
  cellphone?: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
  status: UnregisteredLeadStatus;
  lastContactedAt?: string;
  convertedClientId?: string;
  cancellationReason?: string;
  cancelledAt?: string;
  cancelledByName?: string;
  createdByName: string;
  createdAt: string;
  updatedAt?: string;
}

export interface DashboardBootstrap {
  user: UserPublic;
  users: UserPublic[];
  employees: UserPublic[];
  admins: UserPublic[];
  unregisteredLeads?: UnregisteredLead[];
  inspections: Inspection[];
  appointments: Appointment[];
  catalog: ServiceCatalogItem[];
  serviceRequests: ServiceRequest[];
  materialExpenses: MaterialExpense[];
  materialCatalog?: MaterialCatalogItem[];
  materialCategories?: string[];
  toolCatalog?: ToolCatalogItem[];
  toolCategories?: string[];
  toolNotes?: ToolNote[];
  employeeMaterialNotes?: EmployeeMaterialNote[];
  invoices: Invoice[];
  notifications: NotificationItem[];
  reviews: ServiceReview[];
  adminReports?: AdminReport[];
  planPricingConfig?: GlobalPlanPricingConfig;
  cancellationLogs?: CancellationAuditLog[];
}

export interface ClientFullBackup {
  backupVersion: string;
  exportedAt: string;
  exportedBy: string;
  entryDate: string;
  exitDate: string;
  summary: {
    inspectionsCount: number;
    appointmentsCount: number;
    serviceRequestsCount: number;
    reviewsCount: number;
    invoicesCount: number;
    materialExpensesCount: number;
    employeeMaterialNotesCount: number;
    contractsCount: number;
    notificationsCount: number;
    totalPaidAmount: number;
    totalOpenAmount: number;
  };
  client: UserPublic;
  contracts: ClientContract[];
  inspections: Inspection[];
  appointments: Appointment[];
  serviceRequests: ServiceRequest[];
  reviews: ServiceReview[];
  invoices: Invoice[];
  materialExpenses: MaterialExpense[];
  employeeMaterialNotes: EmployeeMaterialNote[];
  notifications: NotificationItem[];
  mediaUploadTimestamps?: Record<string, string>;
}

export interface StaffFullBackup {
  backupVersion: string;
  exportedAt: string;
  exportedBy: string;
  entryDate: string;
  exitDate: string;
  targetRole: 'employee' | 'admin';
  summary: {
    inspectionsCount: number;
    appointmentsCount: number;
    scheduledAppointmentsCount: number;
    cancelledAppointmentsCount: number;
    serviceRequestsCount: number;
    reviewsCount: number;
    toolNotesCount: number;
    toolNotesTotalValue: number;
    employeeMaterialNotesCount: number;
    employeeMaterialNotesTotalValue: number;
    adminReportsCount: number;
    notificationsCount: number;
  };
  user: UserPublic;
  inspections: Inspection[];
  appointments: Appointment[];
  serviceRequests: ServiceRequest[];
  reviews: ServiceReview[];
  toolNotes: ToolNote[];
  employeeMaterialNotes: EmployeeMaterialNote[];
  adminReports: AdminReport[];
  notifications: NotificationItem[];
}

export type AnyUserFullBackup = ClientFullBackup | StaffFullBackup;

export type ClientCancellationPhase =
  | 'sem_cadastro'
  | 'interessados'
  | 'vistoria'
  | 'plano'
  | 'assinante';

export interface CancellationAuditLog {
  id: string;
  targetUserId: string;
  targetName: string;
  targetEmail: string;
  targetRole: UserRole;
  targetDirectorSlot?: DirectorSlot;
  targetAreaName?: string;
  targetDocument?: string | null;
  targetPersonType?: 'PF' | 'PJ';
  targetCpf?: string;
  targetCnpj?: string;
  targetCompanyName?: string;
  targetCompanyFantasyName?: string;
  targetCompanyAddress?: string;
  targetWhatsapp?: string;
  targetAddress?: string;
  targetCreatedAt?: string;
  cancellationPhase?: ClientCancellationPhase;
  clientStatusAtCancellation?: ClientStatus;
  closureStatus?: ClosureStatus;
  reason: string;
  acceptedConditions: string[];
  adminSignature: InspectionSignature;
  dossierAdminSignedAt?: string;
  dossierSentToClientAt?: string;
  clientSignature?: InspectionSignature | null;
  dossierClientSignedAt?: string;
  lastFullBackupAt?: string;
  communicationEvidences?: CommunicationEvidence[];
  planTier?: PlanTier | null;
  planModality?: PlanModality | null;
  fidelityMonths?: FidelityMonths | null;
  monthlyPrice?: number;
  monthlyCashback?: number;
  clientVaultBalance?: number;
  bonusVaultBalance?: number;
  cashbackBalance?: number;
  documentsApprovalStatus?: DocumentsApprovalStatus;
  contracts?: ClientContract[];
  inspectionsSummary?: Array<{
    id: string;
    protocol: string;
    category: InspectionCategory;
    status: InspectionStatus;
    createdAt: string;
    signedAt?: string;
    proposalSentAt?: string;
  }>;
  cancelledInspections?: Array<{
    id: string;
    protocol?: string;
    type: AppointmentType;
    date: string;
    time: string;
    cancellationReason?: string;
    cancelledAt?: string;
    cancelledByName?: string;
    cancelledByRole?: UserRole;
    cancellationPhoto?: ServiceRequestMedia | null;
    cancellationEmployeeSignature?: InspectionSignature | null;
    cancellationClientSignature?: InspectionSignature | null;
  }>;
  financialSummary?: {
    totalInvoicesCount: number;
    paidInvoicesCount: number;
    totalPaidAmount: number;
    openInvoicesCount: number;
    totalOpenAmount: number;
    materialExpensesCount: number;
    materialExpensesTotal: number;
  };
  cancelledByAdminId: string;
  cancelledByAdminName: string;
  cancelledAt: string;
}

