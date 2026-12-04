import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldOff, X } from 'lucide-react';
import { apiFetch } from '../api';
import { formatDateBR } from '../constants';
import { downloadCancellationTermPdf } from '../utils/clientDataExport';
import { DigitalSignaturePad } from './DigitalSignaturePad';
import type { InspectionSignature, UserPublic } from '../types';

interface DirectorCancellationModalProps {
  targetDirector: UserPublic | null;
  adminName: string;
  onClose: () => void;
  onCancelled: (updatedSlot2: UserPublic) => Promise<void> | void;
}

const DIRECTOR_CONDITIONS = [
  {
    id: 'revogacao_acesso',
    title: 'Revogação imediata do acesso do 2º Diretor',
    text: 'Declaro que o acesso deste 2º Diretor ao portal Fabik Reformas será revogado imediatamente após a assinatura deste termo.',
  },
  {
    id: 'preservar_aba',
    title: 'Exclusão apenas dos dados mantendo a aba fixa do 2º Diretor',
    text: 'Tenho ciência de que os dados pessoais e credenciais do 2º Diretor serão apagados, mantendo a aba fixa da 2ª Diretoria aberta para futuro preenchimento com outro diretor.',
  },
  {
    id: 'autoridade_principal',
    title: 'Assinatura formal do Diretor Principal',
    text: 'Assumo, na condição de Diretor Principal, integral responsabilidade pelo cancelamento do mandato e dos dados do 2º Diretor nesta data.',
  },
];

export const DirectorCancellationModal: React.FC<DirectorCancellationModalProps> = ({
  targetDirector,
  adminName,
  onClose,
  onCancelled,
}) => {
  const [reason, setReason] = useState('');
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const [alsoDownloadTermPdf, setAlsoDownloadTermPdf] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReason('');
    setCheckedIds(new Set());
    setAlsoDownloadTermPdf(true);
    setSubmitting(false);
    setError(null);
  }, [targetDirector]);

  if (!targetDirector) return null;

  const toggleCondition = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allConditionsChecked = DIRECTOR_CONDITIONS.every((c) => checkedIds.has(c.id));
  const reasonReady = reason.trim().length >= 5;

  const handleConfirmSignature = async (signature: InspectionSignature) => {
    if (!reasonReady) {
      setError('Informe o motivo do cancelamento do 2º Diretor (mínimo 5 caracteres).');
      return;
    }
    if (!allConditionsChecked) {
      setError('Marque todas as condições obrigatórias antes de assinar o termo.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const acceptedConditions = DIRECTOR_CONDITIONS.map(
        (c) => `${c.title}: ${c.text}`,
      );
      const directorSnapshot = { ...targetDirector };

      const updatedSlot2 = await apiFetch<UserPublic>('/api/admin/directors/2/cancel', {
        method: 'POST',
        body: JSON.stringify({
          cancellationReason: reason.trim(),
          acceptedConditions,
          adminSignature: signature,
        }),
      });

      if (alsoDownloadTermPdf) {
        await downloadCancellationTermPdf({
          user: directorSnapshot,
          closureStatus: 'Encerrado com Assinatura',
          reason: reason.trim(),
          acceptedConditions,
          adminSignature: signature,
          adminName,
          cancelledAtIso: signature.signedAt,
        });
      }

      await onCancelled(updatedSlot2);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível cancelar os dados do 2º Diretor.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-5 my-auto">
        <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 dark:bg-red-950/55 text-red-700 dark:text-red-400">
              <ShieldOff className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                Cancelar Dados do 2º Diretor
              </h3>
              <p className="mt-0.5 text-xs text-[#4B5450] dark:text-[#BCC7C2] leading-relaxed">
                <strong>{targetDirector.name}</strong> · {targetDirector.email} · Cadastro em{' '}
                <span className="font-mono-num">{formatDateBR(targetDirector.createdAt)}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 p-3.5 text-xs text-amber-950 dark:text-amber-100 space-y-1">
          <p className="font-bold flex items-center gap-1.5 text-[#161918] dark:text-[#F8FAF9]">
            <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" />
            A aba fixa do 2º Diretor não será excluída
          </p>
          <p className="leading-relaxed">
            Ao assinar este termo, apenas os dados cadastrais (nome, e-mail, WhatsApp, endereço e senha) do 2º Diretor serão apagados e seu acesso encerrado. A vaga/aba do 2º Diretor permanecerá visível para você preencher os dados de outro diretor quando desejar.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-[#161918] dark:text-[#F8FAF9] mb-1">
              Motivo do Cancelamento do 2º Diretor *
            </label>
            <textarea
              rows={3}
              value={reason}
              disabled={submitting}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Descreva o motivo do desligamento/cancelamento deste diretor (mínimo 5 caracteres)..."
              className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
              Condições Obrigatórias ({checkedIds.size}/{DIRECTOR_CONDITIONS.length})
            </p>
            {DIRECTOR_CONDITIONS.map((cond) => {
              const checked = checkedIds.has(cond.id);
              return (
                <label
                  key={cond.id}
                  className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs cursor-pointer transition ${
                    checked
                      ? 'border-[#161918] dark:border-[#10B981]/70 bg-emerald-50/40 dark:bg-emerald-950/40'
                      : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/70 dark:bg-[#262B29]/70 hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={submitting}
                    onChange={() => toggleCondition(cond.id)}
                    className="mt-0.5 h-4 w-4 accent-[#161918] dark:accent-[#10B981]"
                  />
                  <div>
                    <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">{cond.title}</p>
                    <p className="mt-0.5 text-[#4B5450] dark:text-[#BCC7C2] leading-relaxed">{cond.text}</p>
                  </div>
                </label>
              );
            })}
          </div>

          <label className="flex items-center gap-2 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-3 py-2 text-xs font-medium text-[#262B29] dark:text-[#D5DDD9] cursor-pointer">
            <input
              type="checkbox"
              checked={alsoDownloadTermPdf}
              disabled={submitting}
              onChange={(e) => setAlsoDownloadTermPdf(e.target.checked)}
              className="h-4 w-4 accent-[#161918] dark:accent-[#10B981]"
            />
            <span>Baixar Termo de Cancelamento de Diretor em PDF ao concluir</span>
          </label>
        </div>

        <div className="border-t border-[#E2E7E4] dark:border-[#262B29] pt-4">
          <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] mb-2">
            Assinatura Digital do Diretor Principal
          </p>
          <DigitalSignaturePad
            defaultSignerName={adminName}
            declarationText={`Eu, ${adminName}, Diretor Principal, assino este termo cancelando os dados e o acesso do 2º Diretor (${targetDirector.name}), mantendo a aba fixa disponível para futuro cadastro.`}
            submitLabel="Assinar Termo e Cancelar 2º Diretor"
            submitVariant="danger"
            submitting={submitting}
            onCancel={onClose}
            onConfirm={handleConfirmSignature}
          />
        </div>
      </div>
    </div>
  );
};
