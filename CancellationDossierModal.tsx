import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileJson,
  FileSignature,
  Image as ImageIcon,
  Lock,
  MessageSquarePlus,
  RefreshCw,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import { formatDateBR, formatDateTimeBR } from '../constants';
import { saveMediaBlob } from '../mediaStore';
import {
  downloadCancellationTermPdf,
  downloadClientBackupJson,
  downloadUserFullPdfBackup,
} from '../utils/clientDataExport';
import { compressImage } from '../utils/imageCompressor';
import { DigitalSignaturePad } from './DigitalSignaturePad';
import type {
  AnyUserFullBackup,
  ClosureStatus,
  CommunicationChannel,
  CommunicationEvidence,
  DashboardBootstrap,
  InspectionSignature,
  UserPublic,
} from '../types';

const CLOSURE_STATUS_OPTIONS: ClosureStatus[] = [
  'Encerrado com Assinatura',
  'Encerrado por Decurso de Prazo - Sem Contestação após 5 dias',
  'Solicitação Desistida pelo Cliente',
];

const COMM_CHANNEL_OPTIONS: CommunicationChannel[] = [
  'WhatsApp Texto',
  'Ligação',
  'E-mail',
  'Presencial',
  'Portal Fabik',
];

function getNowLocalDateTimeInput(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface CancellationDossierModalProps {
  targetUser: UserPublic | null;
  adminName: string;
  onClose: () => void;
  onDeleted: (deletedUser: UserPublic) => Promise<void> | void;
  onRefresh?: () => Promise<void>;
}

interface ConditionItem {
  id: string;
  title: string;
  text: string;
}

function getConditionsForRole(user: UserPublic): ConditionItem[] {
  if (user.role === 'client') {
    return [
      {
        id: 'pdf',
        title: 'Dossiê completo em PDF baixado, conferido e assinado',
        text: 'Confirmo que baixei o Dossiê Completo em PDF contendo dados cadastrais, plano, contratos assinados, vistorias, serviços agendados e cancelados, auditoria de comunicação (Seção 10), boletos e extratos.',
      },
      {
        id: 'financeiro',
        title: 'Encontro de contas, pré-pago, cofres e materiais conferidos',
        text: 'Confirmo que foram conferidos a cessação do plano pré-pago, o abatimento dos materiais pelo 1º Cofre (Cliente), o estorno do 2º Cofre (Bônus +50%) e o saldo líquido de materiais conferidos/assinados em serviço.',
      },
      {
        id: 'cofres_agenda',
        title: 'Agenda, evidências fotográficas e status de encerramento verificados',
        text: 'Confirmo que todos os atendimentos, fotos Antes/Depois com data/hora de upload, evidências de comunicação e o Status do Encerramento foram devidamente conferidos.',
      },
      {
        id: 'ciencia_cancelamento',
        title: 'Ciência definitiva do cancelamento do cadastro e da conta',
        text: 'Declaro ter plena ciência do cancelamento definitivo do cadastro e da conta deste cliente, com encerramento irreversível do acesso ao portal.',
      },
    ];
  }

  const roleWord = user.role === 'admin' ? 'administrador' : 'colaborador';
  return [
    {
      id: 'pdf',
      title: 'Dossiê completo em PDF baixado e arquivado',
      text: `Confirmo que baixei o Dossiê Completo em PDF deste ${roleWord} com dados cadastrais, vistorias, atendimentos, agenda e histórico operacional.`,
    },
    {
      id: 'almoxarifado',
      title: 'Almoxarifado, ferramentas, materiais e patrimônio conferidos',
      text: `Confirmo que ferramentas, equipamentos, chaves, materiais e notas de almoxarifado sob responsabilidade deste ${roleWord} foram devolvidos, conferidos ou acertados.`,
    },
    {
      id: 'agenda_acertos',
      title: 'Agenda, serviços atribuídos e acertos verificados',
      text: `Confirmo que os atendimentos agendados, vistorias pendentes e eventuais acertos financeiros/comissões deste ${roleWord} foram verificados ou transferidos.`,
    },
    {
      id: 'ciencia_demissao',
      title: `Ciência formal da demissão / desligamento do ${roleWord}`,
      text: `Declaro ter plena ciência da demissão/desligamento deste ${roleWord}, autorizando a revogação imediata e irreversível da sua conta e acesso ao sistema.`,
    },
  ];
}

export const CancellationDossierModal: React.FC<CancellationDossierModalProps> = ({
  targetUser,
  adminName,
  onClose,
  onDeleted,
  onRefresh,
}) => {
  const [localUser, setLocalUser] = useState<UserPublic | null>(targetUser);
  const [downloadedBackup, setDownloadedBackup] = useState<AnyUserFullBackup | null>(null);
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [signingDossierAdmin, setSigningDossierAdmin] = useState(false);
  const [refreshingClientSig, setRefreshingClientSig] = useState(false);
  const [reason, setReason] = useState('');
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const [alsoDownloadTermPdf, setAlsoDownloadTermPdf] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  // Status do encerramento + Auditoria Seção 10 (Cliente)
  const [closureStatus, setClosureStatus] = useState<ClosureStatus>(
    targetUser?.closureStatus ?? 'Encerrado com Assinatura',
  );
  const [savingClosureStatus, setSavingClosureStatus] = useState(false);
  const [evOccurredAt, setEvOccurredAt] = useState<string>(() => getNowLocalDateTimeInput());
  const [evChannel, setEvChannel] = useState<CommunicationChannel>('WhatsApp Texto');
  const [evSummary, setEvSummary] = useState('');
  const [evAttachmentRef, setEvAttachmentRef] = useState<string | undefined>(undefined);
  const [evAttachmentName, setEvAttachmentName] = useState<string | undefined>(undefined);
  const [evAttachmentMimeType, setEvAttachmentMimeType] = useState<string | undefined>(undefined);
  const [evAttachmentUploadedAt, setEvAttachmentUploadedAt] = useState<string | undefined>(undefined);
  const [uploadingEvidenceFile, setUploadingEvidenceFile] = useState(false);
  const [savingEvidence, setSavingEvidence] = useState(false);
  const evidenceFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setLocalUser(targetUser);
    setClosureStatus(targetUser?.closureStatus ?? 'Encerrado com Assinatura');
    setDownloadedBackup(null);
    setDownloadingBackup(false);
    setSigningDossierAdmin(false);
    setRefreshingClientSig(false);
    setReason('');
    setCheckedIds(new Set());
    setAlsoDownloadTermPdf(true);
    setSubmitting(false);
    setError(null);
    setInfoNotice(null);
    setEvOccurredAt(getNowLocalDateTimeInput());
    setEvChannel('WhatsApp Texto');
    setEvSummary('');
    setEvAttachmentRef(undefined);
    setEvAttachmentName(undefined);
    setEvAttachmentMimeType(undefined);
    setEvAttachmentUploadedAt(undefined);
  }, [targetUser]);

  if (!targetUser || !localUser) return null;

  const isClient = localUser.role === 'client';
  const roleLabel =
    localUser.role === 'admin'
      ? 'Administrador'
      : localUser.role === 'employee'
        ? 'Colaborador / Funcionário'
        : 'Cliente';
  const conditions = getConditionsForRole(localUser);
  const allConditionsChecked = conditions.every((c) => checkedIds.has(c.id));

  const adminSignedDossier = Boolean(localUser.dossierAdminSignature);
  const clientSignedDossier = Boolean(localUser.dossierClientSignature);
  const pdfReady =
    downloadedBackup !== null ||
    (isClient && Boolean(localUser.lastFullBackupAt && localUser.dossierAdminSignature));

  const isDecursoDePrazo =
    closureStatus === 'Encerrado por Decurso de Prazo - Sem Contestação após 5 dias';
  const isDesistido = closureStatus === 'Solicitação Desistida pelo Cliente';
  const canProceedAfterSignatures =
    adminSignedDossier && (clientSignedDossier || isDecursoDePrazo || isDesistido);

  const reasonReady = reason.trim().length >= 5;
  const readyToSignStaff = !isClient && pdfReady && reasonReady && allConditionsChecked;
  const readyToFinalizeClient =
    isClient &&
    pdfReady &&
    canProceedAfterSignatures &&
    reasonReady &&
    allConditionsChecked;

  const evidences: CommunicationEvidence[] = localUser.communicationEvidences ?? [];

  const toggleCondition = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDownloadBackup = async () => {
    setDownloadingBackup(true);
    setError(null);
    setInfoNotice(null);
    try {
      const userWithStatus: UserPublic = isClient
        ? { ...localUser, closureStatus }
        : localUser;
      const backup = await downloadUserFullPdfBackup(userWithStatus);
      setDownloadedBackup(backup);
      setLocalUser((prev) =>
        prev ? { ...prev, lastFullBackupAt: backup.exportedAt } : prev,
      );
      if (onRefresh) {
        await onRefresh();
      }
      setInfoNotice('Dossiê Completo em PDF baixado! Agora siga para a assinatura do dossiê.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao gerar e baixar o dossiê completo em PDF.',
      );
    } finally {
      setDownloadingBackup(false);
    }
  };

  const handleAdminSignDossier = async (signature: InspectionSignature) => {
    if (!pdfReady) {
      setError('Baixe primeiro o Dossiê Completo em PDF antes de assinar.');
      return;
    }
    setSigningDossierAdmin(true);
    setError(null);
    setInfoNotice(null);
    try {
      const updated = await apiFetch<UserPublic>(
        `/api/admin/users/${localUser.id}/dossier-admin-sign`,
        {
          method: 'POST',
          body: JSON.stringify({ adminSignature: signature }),
        },
      );
      setLocalUser(updated);
      if (onRefresh) {
        await onRefresh();
      }
      setInfoNotice(
        `Dossiê assinado por ${signature.signerName} e enviado para assinatura de ${updated.name} no Portal do Cliente.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao assinar o dossiê.',
      );
    } finally {
      setSigningDossierAdmin(false);
    }
  };

  const handleRefreshClientSignatureStatus = async () => {
    setRefreshingClientSig(true);
    setError(null);
    setInfoNotice(null);
    try {
      const boot = await apiFetch<DashboardBootstrap>('/api/bootstrap');
      const fresh = boot.users.find((u) => u.id === localUser.id);
      if (fresh) {
        setLocalUser(fresh);
        if (fresh.closureStatus) {
          setClosureStatus(fresh.closureStatus);
        }
        if (fresh.dossierClientSignature) {
          setInfoNotice(
            `Assinatura de ${fresh.name} confirmada em ${formatDateTimeBR(fresh.dossierClientSignature.signedAt)}! Já é possível concluir o restante do encerramento.`,
          );
        } else {
          setInfoNotice(
            `O cliente ainda não assinou o Dossiê no portal. Se o prazo venceu sem assinatura, você pode declarar "Encerrado por Decurso de Prazo" na Etapa 3.`,
          );
        }
      }
      if (onRefresh) {
        await onRefresh();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao verificar assinatura do cliente.',
      );
    } finally {
      setRefreshingClientSig(false);
    }
  };

  const handleClosureStatusChange = async (nextStatus: ClosureStatus) => {
    if (!isClient) {
      setClosureStatus(nextStatus);
      return;
    }
    if (!pdfReady || !adminSignedDossier) {
      setError(
        'Primeiro baixe o Dossiê em PDF e assine o Dossiê antes de escolher o Status do Encerramento.',
      );
      return;
    }
    setSavingClosureStatus(true);
    setError(null);
    setInfoNotice(null);
    try {
      const updated = await apiFetch<UserPublic>(
        `/api/admin/users/${localUser.id}/closure-status`,
        {
          method: 'PUT',
          body: JSON.stringify({ closureStatus: nextStatus }),
        },
      );
      setLocalUser(updated);
      setClosureStatus(nextStatus);
      if (onRefresh) {
        await onRefresh();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao atualizar Status do Encerramento.',
      );
    } finally {
      setSavingClosureStatus(false);
    }
  };

  const handlePickEvidenceFile = async (file: File | null) => {
    if (!file) return;
    setUploadingEvidenceFile(true);
    setError(null);
    try {
      const uploadedAt = new Date().toISOString();
      const isImage =
        file.type.startsWith('image/') ||
        /\.(jpg|jpeg|png|webp|gif|heic|heif|bmp|avif)$/i.test(file.name || '');
      const blobToSave = isImage ? await compressImage(file) : file;
      const mimeType = isImage ? blobToSave.type || 'image/jpeg' : file.type || 'application/pdf';
      const ref = await saveMediaBlob(
        `comm-ev-${localUser.id}-${Date.now()}`,
        blobToSave,
        undefined,
        uploadedAt,
      );
      setEvAttachmentRef(ref);
      setEvAttachmentName(file.name);
      setEvAttachmentMimeType(mimeType);
      setEvAttachmentUploadedAt(uploadedAt);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível anexar o arquivo da galeria/pasta.',
      );
    } finally {
      setUploadingEvidenceFile(false);
      if (evidenceFileInputRef.current) {
        evidenceFileInputRef.current.value = '';
      }
    }
  };

  const handleAddEvidence = async () => {
    if (evSummary.trim().length < 3) {
      setError('Descreva o resumo da manifestação/atendimento (mínimo 3 caracteres).');
      return;
    }
    setSavingEvidence(true);
    setError(null);
    try {
      const occurredIso = evOccurredAt
        ? new Date(evOccurredAt).toISOString()
        : new Date().toISOString();
      const res = await apiFetch<{ evidence: CommunicationEvidence; user: UserPublic }>(
        `/api/admin/users/${localUser.id}/communication-evidences`,
        {
          method: 'POST',
          body: JSON.stringify({
            occurredAt: occurredIso,
            channel: evChannel,
            summary: evSummary.trim(),
            attachmentRef: evAttachmentRef,
            attachmentName: evAttachmentName,
            attachmentMimeType: evAttachmentMimeType,
            attachmentUploadedAt: evAttachmentUploadedAt,
          }),
        },
      );
      setLocalUser(res.user);
      setEvOccurredAt(getNowLocalDateTimeInput());
      setEvSummary('');
      setEvAttachmentRef(undefined);
      setEvAttachmentName(undefined);
      setEvAttachmentMimeType(undefined);
      setEvAttachmentUploadedAt(undefined);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao registrar evidência de atendimento.',
      );
    } finally {
      setSavingEvidence(false);
    }
  };

  const handleDeleteEvidence = async (evidenceId: string) => {
    setError(null);
    try {
      const updated = await apiFetch<UserPublic>(
        `/api/admin/users/${localUser.id}/communication-evidences/${evidenceId}`,
        { method: 'DELETE' },
      );
      setLocalUser(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover evidência.');
    }
  };

  const handleFinalizeClientCancellation = async () => {
    if (!pdfReady || !localUser.dossierAdminSignature) {
      setError('Baixe e assine primeiro o Dossiê Completo em PDF.');
      return;
    }
    if (!canProceedAfterSignatures) {
      setError(
        'Aguarde a assinatura do cliente no Dossiê ou declare "Encerrado por Decurso de Prazo - Sem Contestação após 5 dias" na Etapa 3.',
      );
      return;
    }
    if (!reasonReady) {
      setError('Descreva o motivo do cancelamento (mínimo 5 caracteres).');
      return;
    }
    if (!allConditionsChecked) {
      setError('Marque todas as condições obrigatórias antes de concluir.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const acceptedConditions = conditions.map((c) => `${c.title}: ${c.text}`);
      const adminSig = localUser.dossierAdminSignature;

      if (alsoDownloadTermPdf) {
        await downloadCancellationTermPdf({
          user: { ...localUser, closureStatus },
          closureStatus,
          reason: reason.trim(),
          acceptedConditions,
          adminSignature: adminSig,
          clientSignature: localUser.dossierClientSignature ?? null,
          adminName,
          cancelledAtIso: new Date().toISOString(),
        });
      }

      await apiFetch(`/api/admin/interessados/${localUser.id}`, {
        method: 'DELETE',
        body: JSON.stringify({
          closureStatus,
          cancellationReason: reason.trim(),
          acceptedConditions,
          adminSignature: adminSig,
        }),
      });

      await onDeleted(localUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao concluir cancelamento.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignAndDeleteStaff = async (signature: InspectionSignature) => {
    if (!pdfReady) {
      setError('Baixe primeiro o Dossiê Completo em PDF antes de assinar e confirmar.');
      return;
    }
    if (!reasonReady) {
      setError('Descreva o motivo (mínimo 5 caracteres) antes de assinar e confirmar.');
      return;
    }
    if (!allConditionsChecked) {
      setError('Marque todas as condições obrigatórias antes de assinar.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const acceptedConditions = conditions.map((c) => `${c.title}: ${c.text}`);
      const endpoint =
        localUser.role === 'employee'
          ? `/api/admin/employees/${localUser.id}`
          : `/api/admin/admins/${localUser.id}`;

      if (alsoDownloadTermPdf) {
        await downloadCancellationTermPdf({
          user: localUser,
          reason: reason.trim(),
          acceptedConditions,
          adminSignature: signature,
          adminName,
          cancelledAtIso: new Date().toISOString(),
        });
      }

      await apiFetch(endpoint, {
        method: 'DELETE',
        body: JSON.stringify({
          cancellationReason: reason.trim(),
          acceptedConditions,
          adminSignature: signature,
        }),
      });

      await onDeleted(localUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cancelar cadastro.');
    } finally {
      setSubmitting(false);
    }
  };

  const missingStaffRequirements: string[] = [];
  if (!pdfReady) missingStaffRequirements.push('baixar o Dossiê Completo em PDF');
  if (!reasonReady) missingStaffRequirements.push('preencher o motivo (mín. 5 caracteres)');
  if (!allConditionsChecked) {
    missingStaffRequirements.push(
      `marcar todas as ${conditions.length} condições obrigatórias`,
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-5 my-auto">
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 dark:bg-red-950/55 text-red-700 dark:text-red-400">
              {(isClient ? readyToFinalizeClient : readyToSignStaff) ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <Lock className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                {isClient
                  ? 'Cancelar Cadastro e Conta do Cliente'
                  : `Demissão / Cancelamento de ${roleLabel}`}
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-[#4B5450] dark:text-[#BCC7C2] leading-relaxed">
                Cadastro: <strong>{localUser.name}</strong> ({roleLabel} · {localUser.email})
                {localUser.documentNumber
                  ? ` · ${localUser.documentType}: ${localUser.documentNumber}`
                  : ''}
                {localUser.companyFantasyName
                  ? ` · Fantasia: ${localUser.companyFantasyName}`
                  : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting || signingDossierAdmin}
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {infoNotice && (
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:text-emerald-200">
            {infoNotice}
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300">
            {error}
          </div>
        )}

        {/* ETAPA 1: Dossiê Completo em PDF vem PRIMEIRO! */}
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-4 space-y-3">
          <div className="text-xs text-amber-950 dark:text-amber-100 space-y-1">
            <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
              1. Gerar e Baixar o Dossiê Completo em PDF (Primeiro Passo Obrigatório):
            </p>
            <p>
              {isClient
                ? `Inclui cadastro, CPF/CNPJ, plano pré-pago, contratos assinados, vistorias, materiais com protocolo/cômodo/técnico/assinatura/fotos, encontro de contas dos cofres, auditoria Seção 10 e assinaturas formais.`
                : `Inclui dados cadastrais, CPF/CNPJ, notas de ferramentas e materiais do almoxarifado, vistorias, atendimentos agendados e cancelados, entrada (${formatDateBR(localUser.createdAt)}) e saída.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloadingBackup || submitting}
              onClick={() => void handleDownloadBackup()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-4 w-4 text-[#10B981]" />
              <span>
                {downloadingBackup
                  ? 'Gerando Dossiê em PDF...'
                  : pdfReady
                    ? 'Baixar Dossiê PDF Atualizado'
                    : 'Baixar Dossiê Completo em PDF'}
              </span>
            </button>

            {isClient && downloadedBackup && (
              <button
                type="button"
                onClick={() => downloadClientBackupJson(downloadedBackup)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
              >
                <FileJson className="h-4 w-4 text-[#161918] dark:text-[#F8FAF9]" />
                <span>Baixar JSON Bruto</span>
              </button>
            )}
          </div>

          {pdfReady ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-3 py-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span>
                Dossiê PDF baixado e arquivado
                {localUser.lastFullBackupAt
                  ? ` (${formatDateTimeBR(localUser.lastFullBackupAt)})`
                  : ''}!
              </span>
            </div>
          ) : (
            <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
              Gere e baixe o Dossiê Completo em PDF primeiro para liberar a assinatura do dossiê e o status de encerramento.
            </p>
          )}
        </div>

        {isClient ? (
          <>
            {/* ETAPA 2: Assinatura do Dossiê (Admin + Cliente) */}
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/90 dark:bg-[#262B29]/90 p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                  <FileSignature className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                  2. Assinaturas do Dossiê (Administrador e Cliente)
                </span>
                {adminSignedDossier && clientSignedDossier && (
                  <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/55 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                    Ambos Assinaram
                  </span>
                )}
              </div>

              {!pdfReady ? (
                <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
                  <Lock className="h-4 w-4 shrink-0" />
                  <span>Baixe o Dossiê Completo em PDF na Etapa 1 para liberar as assinaturas.</span>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* 2A. Assinatura do Administrador no Dossiê */}
                  {localUser.dossierAdminSignature ? (
                    <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                          <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                          Dossiê assinado pelo Administrador ({localUser.dossierAdminSignature.signerName})
                        </span>
                        <span className="text-[11px] text-emerald-800 dark:text-emerald-300 font-mono-num">
                          {formatDateTimeBR(localUser.dossierAdminSignature.signedAt)}
                        </span>
                      </div>
                      {localUser.dossierAdminSignature.mode === 'draw' ? (
                        <img
                          src={localUser.dossierAdminSignature.data}
                          alt="Assinatura Admin no Dossiê"
                          className="h-14 rounded border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2 object-contain"
                        />
                      ) : (
                        <p className="rounded border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 font-serif italic text-base text-[#161918] dark:text-[#F8FAF9]">
                          {localUser.dossierAdminSignature.data}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 space-y-3">
                      <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                        2A. Assinar o Dossiê como Administrador e enviar para assinatura do Cliente:
                      </p>
                      <DigitalSignaturePad
                        defaultSignerName={adminName}
                        declarationText={`Declaro, como Administrador responsável, que conferi o Dossiê Completo de ${localUser.name} e o encaminho assinado para conferência e assinatura do cliente.`}
                        submitLabel="Assinar Dossiê e Enviar para Cliente"
                        agreementErrorText="Marque a declaração acima antes de assinar o Dossiê."
                        submitting={signingDossierAdmin}
                        onConfirm={handleAdminSignDossier}
                      />
                    </div>
                  )}

                  {/* 2B. Assinatura do Cliente no Dossiê */}
                  {adminSignedDossier && (
                    localUser.dossierClientSignature ? (
                      <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                            <UserCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                            Dossiê assinado pelo Cliente ({localUser.dossierClientSignature.signerName})
                          </span>
                          <span className="text-[11px] text-emerald-800 dark:text-emerald-300 font-mono-num">
                            {formatDateTimeBR(localUser.dossierClientSignature.signedAt)}
                          </span>
                        </div>
                        {localUser.dossierClientSignature.mode === 'draw' ? (
                          <img
                            src={localUser.dossierClientSignature.data}
                            alt="Assinatura do Cliente no Dossiê"
                            className="h-14 rounded border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2 object-contain"
                          />
                        ) : (
                          <p className="rounded border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 font-serif italic text-base text-[#161918] dark:text-[#F8FAF9]">
                            {localUser.dossierClientSignature.data}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 p-3.5 space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-start gap-2 text-xs text-amber-950 dark:text-amber-100">
                            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#047857] dark:text-[#10B981]" />
                            <div>
                              <p className="font-bold">
                                2B. Aguardando assinatura do Cliente no Portal Fabik
                              </p>
                              <p className="mt-0.5 text-[11px] leading-relaxed">
                                O Dossiê já está disponível na tela inicial do portal de{' '}
                                <strong>{localUser.name}</strong> para download obrigatório em PDF e assinatura. Se o cliente não assinar após a sua assinatura, você pode declarar{' '}
                                <strong>Encerrado por Decurso de Prazo</strong> na Etapa 3 abaixo.
                              </p>
                              {localUser.dossierClientDownloadedAt &&
                              (!(localUser.dossierSentToClientAt || localUser.dossierAdminSignedAt) ||
                                localUser.dossierClientDownloadedAt >=
                                  (localUser.dossierSentToClientAt || localUser.dossierAdminSignedAt || '')) ? (
                                <p className="mt-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                                  Cliente baixou o Dossiê em PDF em{' '}
                                  {formatDateTimeBR(localUser.dossierClientDownloadedAt)} (aguardando assinatura).
                                </p>
                              ) : (
                                <p className="mt-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                                  Cliente ainda não baixou o Dossiê em PDF (o download é obrigatório antes da assinatura).
                                </p>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={refreshingClientSig}
                            onClick={() => void handleRefreshClientSignatureStatus()}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] shrink-0 cursor-pointer"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${refreshingClientSig ? 'animate-spin' : ''}`}
                            />
                            <span>Verificar Assinatura</span>
                          </button>
                        </div>
                      </div>
                    )
                  )}
                </div>
              )}
            </div>

            {/* ETAPA 3: Status do Encerramento + Auditoria Seção 10 */}
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/90 dark:bg-[#262B29]/90 p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                  3. Status do Encerramento e Auditoria (Seção 10)
                </span>
              </div>

              {!pdfReady || !adminSignedDossier ? (
                <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
                  <Lock className="h-4 w-4 shrink-0" />
                  <span>
                    Baixe o Dossiê (Etapa 1) e assine o Dossiê como Administrador (Etapa 2) para liberar o Status do Encerramento.
                  </span>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-bold text-[#161918] dark:text-[#F8FAF9] mb-1">
                      Status do Encerramento (sai no Dossiê PDF e no Termo Oficial)
                    </label>
                    <select
                      value={closureStatus}
                      disabled={savingClosureStatus || submitting}
                      onChange={(e) =>
                        void handleClosureStatusChange(e.target.value as ClosureStatus)
                      }
                      className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    >
                      {CLOSURE_STATUS_OPTIONS.map((opt) => (
                        <option
                          key={opt}
                          value={opt}
                          disabled={opt === 'Encerrado com Assinatura' && !clientSignedDossier}
                        >
                          {opt}
                          {opt === 'Encerrado com Assinatura' && !clientSignedDossier
                            ? ' (requer assinatura do cliente)'
                            : ''}
                        </option>
                      ))}
                    </select>

                    {!clientSignedDossier && !isDecursoDePrazo && !isDesistido && (
                      <div className="mt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-2.5 text-[11px] text-amber-950 dark:text-amber-100">
                        <span>
                          Como o cliente ainda não assinou após a sua assinatura, aguarde a assinatura dele ou declare <strong>Decurso de Prazo</strong> caso o cliente tenha pedido e não assinado.
                        </span>
                        <button
                          type="button"
                          disabled={savingClosureStatus}
                          onClick={() =>
                            void handleClosureStatusChange(
                              'Encerrado por Decurso de Prazo - Sem Contestação após 5 dias',
                            )
                          }
                          className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Declarar Decurso de Prazo
                        </button>
                      </div>
                    )}

                    {!clientSignedDossier && isDecursoDePrazo && (
                      <p className="mt-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-3 py-2 text-[11px] font-medium text-emerald-900 dark:text-emerald-200">
                        Declarado como <strong>Encerrado por Decurso de Prazo</strong> (o cliente solicitou o encerramento e não assinou após a assinatura do Administrador). O restante do processo está liberado abaixo.
                      </p>
                    )}
                  </div>

                  {/* Auditoria Seção 10 */}
                  <div className="border-t border-[#E2E7E4] dark:border-[#262B29] pt-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                        <MessageSquarePlus className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                        Seção 10 — Auditoria de Comunicação e Evidências de Atendimento ({evidences.length})
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                          Data e Hora do Contato
                        </label>
                        <input
                          type="datetime-local"
                          value={evOccurredAt}
                          onChange={(e) => setEvOccurredAt(e.target.value)}
                          className="mt-0.5 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                          Canal de Atendimento
                        </label>
                        <select
                          value={evChannel}
                          onChange={(e) =>
                            setEvChannel(e.target.value as CommunicationChannel)
                          }
                          className="mt-0.5 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        >
                          {COMM_CHANNEL_OPTIONS.map((ch) => (
                            <option key={ch} value={ch}>
                              {ch}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                        Resumo da Manifestação (ex.: pedido do cliente, recusa, decurso de prazo)
                      </label>
                      <textarea
                        rows={2}
                        value={evSummary}
                        onChange={(e) => setEvSummary(e.target.value)}
                        placeholder="Ex.: Cliente pediu cancelamento pelo WhatsApp, recebeu o dossiê assinado e não assinou/contestou no prazo."
                        className="mt-0.5 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={evidenceFileInputRef}
                          type="file"
                          accept="image/*,application/pdf"
                          className="hidden"
                          onChange={(e) =>
                            void handlePickEvidenceFile(e.target.files?.[0] ?? null)
                          }
                        />
                        <button
                          type="button"
                          disabled={uploadingEvidenceFile || savingEvidence}
                          onClick={() => evidenceFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] disabled:opacity-60 cursor-pointer"
                        >
                          <ImageIcon className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                          <span>
                            {uploadingEvidenceFile
                              ? 'Anexando da Galeria...'
                              : evAttachmentRef
                                ? 'Trocar Print / Arquivo'
                                : 'Anexar Print / Arquivo (Galeria ou Pasta)'}
                          </span>
                        </button>
                        {evAttachmentName && (
                          <span className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                            {evAttachmentName}
                            {evAttachmentUploadedAt
                              ? ` · Upload: ${formatDateTimeBR(evAttachmentUploadedAt)}`
                              : ''}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={
                          savingEvidence ||
                          uploadingEvidenceFile ||
                          evSummary.trim().length < 3
                        }
                        onClick={() => void handleAddEvidence()}
                        className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-50 cursor-pointer"
                      >
                        {savingEvidence ? 'Salvando...' : 'Registrar Evidência'}
                      </button>
                    </div>

                    {evidences.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        {evidences.map((ev) => (
                          <div
                            key={ev.id}
                            className="flex items-start justify-between gap-2 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-[11px]"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                {ev.channel} · {formatDateTimeBR(ev.occurredAt)}
                              </p>
                              <p className="text-[#262B29] dark:text-[#D5DDD9]">{ev.summary}</p>
                              {ev.attachmentRef && (
                                <p className="text-emerald-700 dark:text-emerald-400 font-medium">
                                  Anexo: {ev.attachmentName || 'Arquivo da Galeria'}
                                  {ev.attachmentUploadedAt
                                    ? ` · Upload: ${formatDateTimeBR(ev.attachmentUploadedAt)}`
                                    : ''}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleDeleteEvidence(ev.id)}
                              className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-red-50 dark:hover:bg-red-950/45 dark:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300 cursor-pointer shrink-0"
                              title="Remover evidência"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* ETAPA 4: Restante (Motivo, Condições e Conclusão do Cancelamento) */}
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                  <ClipboardCheck className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                  4. Motivo, Condições e Conclusão do Encerramento
                </span>
                {canProceedAfterSignatures && (
                  <span className="rounded bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-bold text-[#262B29] dark:text-[#D5DDD9] font-mono-num">
                    {checkedIds.size}/{conditions.length} confirmadas
                  </span>
                )}
              </div>

              {!canProceedAfterSignatures ? (
                <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5" />
                    Restante bloqueado até concluir as assinaturas do Dossiê:
                  </p>
                  <p>
                    {!adminSignedDossier
                      ? 'Assine o Dossiê como Administrador na Etapa 2.'
                      : 'Aguarde a assinatura do Cliente no Dossiê ou declare "Encerrado por Decurso de Prazo" na Etapa 3.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="block text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                      Motivo do Cancelamento e Observações Relevantes *
                    </label>
                    <textarea
                      rows={3}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Ex.: Solicitação formal do cliente, encerramento de contrato, decurso de prazo sem assinatura, desistência..."
                      className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2.5 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-2">
                    {conditions.map((cond) => {
                      const checked = checkedIds.has(cond.id);
                      return (
                        <label
                          key={cond.id}
                          className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs transition cursor-pointer ${
                            checked
                              ? 'border-emerald-300 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-200'
                              : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:border-[#BCC7C2] dark:hover:border-[#4B5450]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCondition(cond.id)}
                            className="mt-0.5 h-4 w-4 shrink-0 accent-[#161918] dark:accent-[#10B981]"
                          />
                          <div>
                            <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">{cond.title}</p>
                            <p className="mt-0.5 leading-relaxed">{cond.text}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  <label className="flex items-center gap-2 text-xs font-medium text-[#262B29] dark:text-[#D5DDD9] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alsoDownloadTermPdf}
                      onChange={(e) => setAlsoDownloadTermPdf(e.target.checked)}
                      className="h-4 w-4 accent-[#161918] dark:accent-[#10B981]"
                    />
                    <span>
                      Baixar também uma cópia em PDF do Termo de Ciência Assinado ({closureStatus})
                    </span>
                  </label>

                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={onClose}
                      className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                    >
                      Manter em Aberto / Voltar
                    </button>
                    <button
                      type="button"
                      disabled={!readyToFinalizeClient || submitting}
                      onClick={() => void handleFinalizeClientCancellation()}
                      className="rounded-lg bg-red-600 px-5 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                    >
                      {submitting
                        ? 'Finalizando Cancelamento...'
                        : 'Concluir Cancelamento Definitivo'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          /* ================= FLUXO PARA FUNCIONÁRIO / ADMINISTRADOR ================= */
          <>
            {/* Passo 2: Motivo */}
            <div className="space-y-1.5">
              <label className="block text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                {`2. Motivo da Demissão / Desligamento (${roleLabel}) e Observações *`}
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ex.: Término de contrato, desligamento por iniciativa da empresa ou do profissional, pendências verificadas, observações relevantes..."
                className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2.5 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
              />
              <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                Esse motivo ficará registrado na auditoria e no Termo de Ciência assinado pelo Administrador.
              </p>
            </div>

            {/* Passo 3: Condições obrigatórias antes de assinar */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                  <ClipboardCheck className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                  3. Condições Obrigatórias Antes da Assinatura
                </span>
                <span className="rounded bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-0.5 text-[11px] font-bold text-[#262B29] dark:text-[#D5DDD9] font-mono-num">
                  {checkedIds.size}/{conditions.length} confirmadas
                </span>
              </div>

              <div className="space-y-2">
                {conditions.map((cond) => {
                  const checked = checkedIds.has(cond.id);
                  return (
                    <label
                      key={cond.id}
                      className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs transition cursor-pointer ${
                        checked
                          ? 'border-emerald-300 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-200'
                          : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:border-[#BCC7C2] dark:hover:border-[#4B5450]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCondition(cond.id)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[#161918] dark:accent-[#10B981]"
                      />
                      <div>
                        <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">{cond.title}</p>
                        <p className="mt-0.5 leading-relaxed">{cond.text}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Passo 4: Assinatura Digital do Administrador */}
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                  <FileSignature className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                  4. Assinatura Digital do Administrador (Declaração de Ciência)
                </span>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-[#262B29] dark:text-[#D5DDD9] cursor-pointer">
                <input
                  type="checkbox"
                  checked={alsoDownloadTermPdf}
                  onChange={(e) => setAlsoDownloadTermPdf(e.target.checked)}
                  className="h-4 w-4 accent-[#161918] dark:accent-[#10B981]"
                />
                <span>
                  Baixar também uma cópia em PDF do Termo de Ciência Assinado com motivo e assinatura
                </span>
              </label>

              {!readyToSignStaff ? (
                <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/35 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
                  <p className="font-bold flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5" />
                    Assinatura bloqueada até cumprir os requisitos anteriores:
                  </p>
                  <p>Falta: {missingStaffRequirements.join(' · ')}.</p>
                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                    >
                      Voltar
                    </button>
                  </div>
                </div>
              ) : (
                <DigitalSignaturePad
                  defaultSignerName={adminName}
                  declarationText={`Declaro, como Administrador responsável, que li e cumpri todas as condições acima, estou plenamente ciente da demissão/desligamento de ${localUser.name} (${roleLabel}) pelo motivo registrado, e assino confirmando a revogação definitiva do acesso.`}
                  submitLabel="Assinar e Confirmar Demissão"
                  submitVariant="danger"
                  agreementErrorText="Marque a caixa de declaração acima antes de assinar."
                  submitting={submitting}
                  onCancel={onClose}
                  onConfirm={handleSignAndDeleteStaff}
                />
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
