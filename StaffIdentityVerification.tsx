import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Eye,
  FileCheck2,
  ImageOff,
  Loader2,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { formatDateTimeBR } from '../constants';
import { getMediaUploadTimestamp, saveMediaBlob } from '../mediaStore';
import { compressImage } from '../utils/imageCompressor';
import { DigitalSignaturePad } from './DigitalSignaturePad';
import { LiveCameraModal } from './LiveCameraModal';
import { RequestMediaLightbox, useResolvedMediaState } from './MediaViewer';
import type { InspectionSignature, ServiceRequestMedia, UserPublic } from '../types';

const StaffIdThumb: React.FC<{
  src: string;
  alt: string;
  uploading?: boolean;
  onZoom?: (media: ServiceRequestMedia) => void;
}> = ({ src, alt, uploading = false, onZoom }) => {
  const { url: resolvedUrl, loading, error } = useResolvedMediaState(src);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedUrl, src]);

  if (uploading || loading) {
    return (
      <div className="flex h-20 w-28 items-center justify-center rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] shrink-0">
        <Loader2 className="h-4 w-4 animate-spin text-[#161918] dark:text-[#F8FAF9]" />
      </div>
    );
  }
  if (error || imgFailed || !resolvedUrl) {
    return (
      <div className="flex h-20 w-28 flex-col items-center justify-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 px-2 text-center text-[10px] font-medium text-amber-800 dark:text-amber-300 shrink-0">
        <ImageOff className="h-4 w-4 text-amber-600" />
        <span>Indisponível</span>
      </div>
    );
  }
  const imgEl = (
    <img
      src={resolvedUrl}
      alt={alt}
      decoding="async"
      onError={() => setImgFailed(true)}
      className="h-20 w-28 rounded-lg border border-emerald-300 dark:border-emerald-700/60 object-cover shrink-0"
    />
  );

  if (!onZoom) return imgEl;

  return (
    <button
      type="button"
      onClick={() =>
        onZoom({
          id: alt,
          name: alt,
          type: 'image',
          dataUrl: src,
          sizeBytes: 0,
        })
      }
      className="group relative rounded-lg overflow-hidden cursor-pointer shrink-0 hover:ring-2 hover:ring-[#10B981]"
      title="Ampliar foto do documento"
    >
      {imgEl}
      <span className="absolute bottom-1 right-1 rounded bg-black/70 p-1 text-white opacity-90 group-hover:opacity-100">
        <Eye className="h-3 w-3" />
      </span>
    </button>
  );
};

interface StaffIdentityPhotosFieldProps {
  idFront: string;
  idBack: string;
  confirmedByDirector: boolean;
  directorName: string;
  roleLabel: string;
  optional?: boolean;
  storageKeyPrefix?: string;
  onChangeFront: (ref: string) => void;
  onChangeBack: (ref: string) => void;
  onChangeConfirmed: (checked: boolean) => void;
}

export const StaffIdentityPhotosField: React.FC<StaffIdentityPhotosFieldProps> = ({
  idFront,
  idBack,
  confirmedByDirector,
  directorName,
  roleLabel,
  optional = false,
  storageKeyPrefix = 'staff-id',
  onChangeFront,
  onChangeBack,
  onChangeConfirmed,
}) => {
  const [cameraSide, setCameraSide] = useState<'front' | 'back' | null>(null);
  const [uploadingSide, setUploadingSide] = useState<'front' | 'back' | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lightboxMedia, setLightboxMedia] = useState<ServiceRequestMedia | null>(null);

  const handleCaptureFile = async (side: 'front' | 'back', file: File) => {
    setUploadError(null);
    setUploadingSide(side);
    try {
      const uploadedAt = new Date().toISOString();
      const compressedBlob = await compressImage(file);
      const mediaRef = await saveMediaBlob(
        `${storageKeyPrefix}-${side}-${Date.now()}`,
        compressedBlob,
        undefined,
        uploadedAt,
      );
      if (side === 'front') {
        onChangeFront(mediaRef);
      } else {
        onChangeBack(mediaRef);
      }
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Não foi possível processar a foto do documento de identidade.',
      );
    } finally {
      setUploadingSide(null);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border-2 border-[#161918]/20 dark:border-[#10B981]/45 bg-emerald-50/35 dark:bg-emerald-950/25 p-4">
      <div className="flex items-start gap-2.5">
        <ShieldCheck className="h-5 w-5 text-[#047857] dark:text-[#10B981] shrink-0 mt-0.5" />
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
            Foto de Identidade &amp; Conferência do Diretor Máximo 1 {optional ? '(Opcional ao editar)' : '*'}
          </p>
          <p className="mt-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2] leading-relaxed">
            Para cadastrar {roleLabel}, anexe a foto do RG ou CNH (Frente e Verso). Na etapa seguinte, o Diretor Máximo 1 ({directorName}) assinará digitalmente confirmando a conferência.
          </p>
        </div>
      </div>

      {uploadError && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
          {uploadError}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Frente */}
        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
              Identidade (Frente) {optional ? '' : '*'}
            </span>
            {idFront && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Anexada
              </span>
            )}
          </div>

          {idFront ? (
            <div className="flex items-center gap-2.5">
              <StaffIdThumb
                src={idFront}
                alt="Identidade (Frente)"
                uploading={uploadingSide === 'front'}
                onZoom={setLightboxMedia}
              />
              <div className="flex flex-col gap-1.5 min-w-0">
                <button
                  type="button"
                  disabled={uploadingSide !== null}
                  onClick={() => setCameraSide('front')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] px-2.5 py-1.5 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] disabled:opacity-50 cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                  <span>Trocar Foto</span>
                </button>
                <button
                  type="button"
                  disabled={uploadingSide !== null}
                  onClick={() => onChangeFront('')}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Remover</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={uploadingSide !== null}
              onClick={() => setCameraSide('front')}
              className="w-full flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] p-3.5 text-center hover:border-[#10B981] disabled:opacity-50 cursor-pointer transition"
            >
              {uploadingSide === 'front' ? (
                <Loader2 className="h-5 w-5 animate-spin text-[#047857] dark:text-[#10B981]" />
              ) : (
                <Camera className="h-5 w-5 text-[#047857] dark:text-[#10B981]" />
              )}
              <span className="text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]">
                {uploadingSide === 'front' ? 'Salvando...' : 'Foto da Frente (Câmera / Galeria)'}
              </span>
            </button>
          )}
        </div>

        {/* Verso */}
        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
              Identidade (Verso) {optional ? '' : '*'}
            </span>
            {idBack && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Anexada
              </span>
            )}
          </div>

          {idBack ? (
            <div className="flex items-center gap-2.5">
              <StaffIdThumb
                src={idBack}
                alt="Identidade (Verso)"
                uploading={uploadingSide === 'back'}
                onZoom={setLightboxMedia}
              />
              <div className="flex flex-col gap-1.5 min-w-0">
                <button
                  type="button"
                  disabled={uploadingSide !== null}
                  onClick={() => setCameraSide('back')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] px-2.5 py-1.5 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] disabled:opacity-50 cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                  <span>Trocar Foto</span>
                </button>
                <button
                  type="button"
                  disabled={uploadingSide !== null}
                  onClick={() => onChangeBack('')}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Remover</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={uploadingSide !== null}
              onClick={() => setCameraSide('back')}
              className="w-full flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] p-3.5 text-center hover:border-[#10B981] disabled:opacity-50 cursor-pointer transition"
            >
              {uploadingSide === 'back' ? (
                <Loader2 className="h-5 w-5 animate-spin text-[#047857] dark:text-[#10B981]" />
              ) : (
                <Camera className="h-5 w-5 text-[#047857] dark:text-[#10B981]" />
              )}
              <span className="text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]">
                {uploadingSide === 'back' ? 'Salvando...' : 'Foto do Verso (Câmera / Galeria)'}
              </span>
            </button>
          )}
        </div>
      </div>

      {(!optional || idFront || idBack) && (
        <label className="flex items-start gap-2.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#262B29] dark:text-[#D5DDD9] cursor-pointer">
          <input
            type="checkbox"
            checked={confirmedByDirector}
            onChange={(e) => onChangeConfirmed(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[#10B981]"
          />
          <span>
            Eu, <strong>{directorName}</strong> (Diretor Máximo 1), conferi pessoalmente as fotos do documento de identidade (Frente e Verso) do {roleLabel}.
          </span>
        </label>
      )}

      <LiveCameraModal
        open={cameraSide !== null}
        title={
          cameraSide === 'front'
            ? 'Identidade (Frente) — Câmera ou Galeria'
            : 'Identidade (Verso) — Câmera ou Galeria'
        }
        subtitle="Tire uma foto nítida do documento de identidade (RG ou CNH) ou selecione da galeria. Data e hora do envio são registradas."
        maxCount={1}
        onClose={() => setCameraSide(null)}
        onConfirm={async (files) => {
          if (!cameraSide || !files[0]) return;
          await handleCaptureFile(cameraSide, files[0]);
        }}
      />

      <RequestMediaLightbox
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
      />
    </div>
  );
};

interface StaffIdentitySignStepProps {
  personName: string;
  personEmail: string;
  personDocLabel?: string;
  roleLabel: string;
  directorName: string;
  idFront: string;
  idBack: string;
  submitLabel: string;
  submitting: boolean;
  error?: string | null;
  onBack: () => void;
  onConfirmSignature: (sig: InspectionSignature) => Promise<void>;
}

export const StaffIdentitySignStep: React.FC<StaffIdentitySignStepProps> = ({
  personName,
  personEmail,
  personDocLabel,
  roleLabel,
  directorName,
  idFront,
  idBack,
  submitLabel,
  submitting,
  error,
  onBack,
  onConfirmSignature,
}) => {
  const [lightboxMedia, setLightboxMedia] = useState<ServiceRequestMedia | null>(null);
  const frontTs = getMediaUploadTimestamp(idFront);
  const backTs = getMediaUploadTimestamp(idBack);

  return (
    <div className="mt-4 space-y-4">
      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3.5 py-2.5 text-sm text-red-800 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/30 p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#047857] dark:text-[#10B981]">
            <FileCheck2 className="h-4 w-4" />
            Conferência de Identidade — Diretor Máximo 1
          </span>
          <span className="rounded bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 text-[10px] font-bold text-[#10B981]">
            Etapa 2 de 2
          </span>
        </div>
        <div className="text-xs text-[#262B29] dark:text-[#D5DDD9] space-y-0.5">
          <p>
            <strong>Cadastrado:</strong> {personName} ({roleLabel})
          </p>
          <p>
            <strong>E-mail de acesso:</strong> {personEmail}
          </p>
          {personDocLabel && (
            <p className="font-mono-num">
              <strong className="font-sans">Documento:</strong> {personDocLabel}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 flex items-center gap-3">
          <StaffIdThumb src={idFront} alt="Identidade (Frente)" onZoom={setLightboxMedia} />
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">Identidade (Frente)</p>
            {frontTs && (
              <p className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                {formatDateTimeBR(frontTs)}
              </p>
            )}
            <p className="mt-1 text-[10px] text-[#047857] dark:text-[#10B981]">
              Clique na imagem para ampliar
            </p>
          </div>
        </div>
        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 flex items-center gap-3">
          <StaffIdThumb src={idBack} alt="Identidade (Verso)" onZoom={setLightboxMedia} />
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">Identidade (Verso)</p>
            {backTs && (
              <p className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                {formatDateTimeBR(backTs)}
              </p>
            )}
            <p className="mt-1 text-[10px] text-[#047857] dark:text-[#10B981]">
              Clique na imagem para ampliar
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4">
        <DigitalSignaturePad
          defaultSignerName={directorName}
          declarationText={`Declaro, na qualidade de Diretor Máximo 1 (${directorName}), que conferi pessoalmente o documento de identidade (Frente e Verso) acima anexado e assino autorizando este cadastro de ${roleLabel}.`}
          submitLabel={submitLabel}
          submitVariant="primary"
          agreementErrorText="Marque a declaração de conferência pelo Diretor Máximo 1 antes de assinar."
          submitting={submitting}
          onCancel={onBack}
          onConfirm={onConfirmSignature}
        />
      </div>

      <RequestMediaLightbox
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
      />
    </div>
  );
};

export const StaffIdentityVerifiedBadge: React.FC<{ user: UserPublic }> = ({ user }) => {
  const [lightboxMedia, setLightboxMedia] = useState<ServiceRequestMedia | null>(null);
  const hasFullVerification = Boolean(
    user.idDocumentFront && user.idDocumentBack && user.identityDirectorSignature,
  );

  if (!hasFullVerification) {
    if (user.directorSlot === 1 || user.id === 'usr-admin-1') {
      return null;
    }
    return (
      <div className="mt-2 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200">
        Identidade sem conferência assinada pelo Diretor Máximo 1 (cadastro anterior à exigência).
      </div>
    );
  }

  const sig = user.identityDirectorSignature!;

  return (
    <div className="mt-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/30 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-900 dark:text-emerald-200">
          <ShieldCheck className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
          Identidade Conferida e Assinada pelo Diretor Máximo 1
        </span>
        {user.identityVerifiedByDirector1At && (
          <span className="font-mono-num text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
            {formatDateTimeBR(user.identityVerifiedByDirector1At)}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <StaffIdThumb
            src={user.idDocumentFront!}
            alt={`Identidade Frente — ${user.name}`}
            onZoom={setLightboxMedia}
          />
          <StaffIdThumb
            src={user.idDocumentBack!}
            alt={`Identidade Verso — ${user.name}`}
            onZoom={setLightboxMedia}
          />
        </div>

        <div className="min-w-0 flex-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#5C6561] dark:text-[#9CA6A1]">
            Assinatura · {user.identityVerifiedByDirector1Name || sig.signerName}
          </p>
          {sig.mode === 'draw' ? (
            <img
              src={sig.data}
              alt={`Assinatura de ${sig.signerName}`}
              className="h-10 max-w-[180px] object-contain bg-white rounded px-1"
            />
          ) : (
            <p className="font-serif italic text-sm text-[#161918] dark:text-[#F8FAF9] truncate">
              {sig.data}
            </p>
          )}
        </div>
      </div>

      <RequestMediaLightbox
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
      />
    </div>
  );
};
