import React, { useState } from 'react';
import {
  AlertTriangle,
  Award,
  Camera,
  MessageSquare,
  Send,
  Star,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import { compressImageToDataUrl } from '../utils/imageCompressor';
import { LiveCameraModal } from './LiveCameraModal';
import type {
  ServiceRequest,
  ServiceReview,
  ServiceReviewPhoto,
  ServiceReviewType,
} from '../types';

const MAX_REVIEW_PHOTOS = 3;

const REVIEW_TYPES: Array<{
  value: ServiceReviewType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: 'Elogio', label: 'Elogio', icon: Award },
  { value: 'Comentário', label: 'Comentário', icon: MessageSquare },
  { value: 'Reclamação', label: 'Reclamação', icon: AlertTriangle },
];

async function compressReviewPhoto(file: File): Promise<string> {
  return compressImageToDataUrl(file, { maxDimension: 1280, quality: 0.75 });
}

interface ServiceReviewModalProps {
  serviceRequest: ServiceRequest;
  onClose: () => void;
  onSubmitted: (review: ServiceReview) => void | Promise<void>;
}

export const ServiceReviewModal: React.FC<ServiceReviewModalProps> = ({
  serviceRequest,
  onClose,
  onSubmitted,
}) => {
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [type, setType] = useState<ServiceReviewType>('Elogio');
  const [comment, setComment] = useState('');
  const [photos, setPhotos] = useState<ServiceReviewPhoto[]>([]);
  const [shareWithCommunity, setShareWithCommunity] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);

  const handlePhotoSelect = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    const remaining = MAX_REVIEW_PHOTOS - photos.length;
    if (remaining <= 0) {
      setError(`Limite máximo de ${MAX_REVIEW_PHOTOS} fotos por avaliação atingido.`);
      return;
    }

    const chosen = Array.from(files).slice(0, remaining);
    if (files.length > remaining) {
      setError(
        `Apenas as primeiras ${remaining} foto(s) foram adicionadas (máximo de ${MAX_REVIEW_PHOTOS} fotos).`,
      );
    }

    try {
      const added: ServiceReviewPhoto[] = [];
      for (const file of chosen) {
        const lowerName = file.name.toLowerCase();
        const isImage =
          file.type.startsWith('image/') ||
          /\.(jpg|jpeg|png|webp|gif|heic|heif|bmp)$/.test(lowerName);
        if (!isImage) {
          throw new Error(
            `O arquivo "${file.name}" não é uma foto válida. Envie apenas imagens.`,
          );
        }
        const dataUrl = await compressReviewPhoto(file);
        added.push({
          id: `revp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          dataUrl,
          name: file.name,
          sizeBytes: file.size,
          uploadedAt: new Date().toISOString(),
        });
      }
      if (added.length > 0) {
        setPhotos((prev) => [...prev, ...added].slice(0, MAX_REVIEW_PHOTOS));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao processar foto.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (rating < 1 || rating > 5) {
      setError('Selecione uma nota de 1 a 5 estrelas.');
      return;
    }
    if (!comment.trim()) {
      setError('Escreva seu comentário, elogio ou reclamação antes de enviar.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await apiFetch<ServiceReview>('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({
          serviceRequestId: serviceRequest.id,
          rating,
          type,
          comment: comment.trim(),
          photos,
          sharedWithCommunity: shareWithCommunity,
        }),
      });
      await onSubmitted(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar avaliação.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeStars = hoverRating || rating;

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
        <div className="w-full max-w-lg rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
          <div className="flex items-start justify-between gap-4 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
            <div>
              <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                Avaliar Serviço Concluído
              </h3>
              <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                {serviceRequest.serviceName}
                {serviceRequest.roomName ? ` · Cômodo: ${serviceRequest.roomName}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              aria-label="Fechar avaliação"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Tipo da avaliação */}
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                Tipo da Avaliação *
              </label>
              <div className="grid grid-cols-3 gap-2">
                {REVIEW_TYPES.map((opt) => {
                  const Icon = opt.icon;
                  const selected = type === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setType(opt.value)}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs font-bold transition cursor-pointer ${
                        selected
                          ? opt.value === 'Reclamação'
                            ? 'border-red-600 bg-red-600 text-white'
                            : 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                          : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 ${
                          selected
                            ? opt.value === 'Reclamação'
                              ? 'text-white'
                              : 'text-[#10B981]'
                            : 'text-[#5C6561] dark:text-[#9CA6A1]'
                        }`}
                      />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Estrelas */}
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                Sua Nota (Estrelas) *
              </label>
              <div className="flex items-center gap-2 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-4 py-3">
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((starValue) => {
                    const filled = starValue <= activeStars;
                    return (
                      <button
                        key={starValue}
                        type="button"
                        onMouseEnter={() => setHoverRating(starValue)}
                        onMouseLeave={() => setHoverRating(0)}
                        onClick={() => setRating(starValue)}
                        className="p-1 transition-transform hover:scale-110 cursor-pointer"
                        aria-label={`${starValue} estrela(s)`}
                      >
                        <Star
                          className={`h-7 w-7 transition-colors ${
                            filled
                              ? 'fill-[#10B981] text-[#10B981]'
                              : 'text-[#BCC7C2] dark:text-[#5C6561]'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
                <span className="ml-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                  {rating === 5
                    ? '5/5 · Excelente'
                    : rating === 4
                      ? '4/5 · Muito Bom'
                      : rating === 3
                        ? '3/5 · Regular'
                        : rating === 2
                          ? '2/5 · Precisa Melhorar'
                          : '1/5 · Insatisfeito'}
                </span>
              </div>
            </div>

            {/* Texto */}
            <div>
              <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                Seu {type} *
              </label>
              <textarea
                rows={4}
                required
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={
                  type === 'Elogio'
                    ? 'Conte o que você mais gostou no atendimento e na execução do serviço...'
                    : type === 'Reclamação'
                      ? 'Descreva o que não saiu como esperado para que possamos resolver...'
                      : 'Escreva seu comentário sobre o serviço concluído...'
                }
                className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
              />
            </div>

            {/* Até 3 fotos tiradas na hora pela câmera (qualquer tamanho) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
                  Fotos do Serviço (opcional)
                </label>
                <span className="font-mono-num text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                  {photos.length}/{MAX_REVIEW_PHOTOS} fotos · qualquer tamanho
                </span>
              </div>

              {photos.length < MAX_REVIEW_PHOTOS && (
                <button
                  type="button"
                  onClick={() => setCameraOpen(true)}
                  className="w-full flex items-center justify-center gap-2 rounded-lg border border-dashed border-[#161918]/40 dark:border-[#10B981]/45 bg-emerald-50/40 dark:bg-emerald-950/40 px-4 py-3 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 cursor-pointer transition text-center"
                >
                  <Camera className="h-4 w-4 text-[#047857] dark:text-[#10B981] shrink-0" />
                  <span>Tirar Foto na Hora (até 3 fotos · câmera ao vivo)</span>
                </button>
              )}

              {photos.length > 0 && (
                <div className="grid grid-cols-3 gap-2.5">
                  {photos.map((photo) => (
                    <div
                      key={photo.id}
                      className="relative aspect-square rounded-lg border border-[#E2E7E4] dark:border-[#262B29] overflow-hidden bg-[#EEF2F0] dark:bg-[#262B29]"
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewPhoto(photo.dataUrl)}
                        className="h-full w-full cursor-pointer"
                      >
                        <img
                          src={photo.dataUrl}
                          alt={photo.name || 'Foto da avaliação'}
                          className="h-full w-full object-cover"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPhotos((prev) => prev.filter((p) => p.id !== photo.id))
                        }
                        className="absolute right-1 top-1 rounded-full bg-black/75 p-1 text-white hover:bg-red-600 cursor-pointer"
                        aria-label="Remover foto"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/30 p-3 text-xs text-[#262B29] dark:text-[#D5DDD9] cursor-pointer">
              <input
                type="checkbox"
                checked={shareWithCommunity}
                onChange={(e) => setShareWithCommunity(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#161918] dark:accent-[#10B981]"
              />
              <span>
                <strong className="text-[#161918] dark:text-[#F8FAF9]">
                  Compartilhar também na Comunidade de avaliadores:
                </strong>{' '}
                ao marcar esta opção, sua avaliação já aparece na Comunidade de avaliadores para outros clientes curtirem. (Você também poderá compartilhar depois na aba Avaliações.)
              </span>
            </label>

            {error && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-5 py-2 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? 'Enviando...' : 'Enviar Avaliação'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {previewPhoto && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="relative max-w-3xl max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewPhoto(null)}
              className="absolute -right-2 -top-2 rounded-full bg-[#FFFFFF] dark:bg-[#1D2220] p-1.5 text-[#161918] dark:text-[#F8FAF9] shadow cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={previewPhoto}
              alt="Ampliação da foto"
              className="max-h-[85vh] rounded-xl object-contain"
            />
          </div>
        </div>
      )}
      <LiveCameraModal
        open={cameraOpen}
        title="Foto da Avaliação (Câmera ou Galeria)"
        maxCount={Math.max(1, MAX_REVIEW_PHOTOS - photos.length)}
        onClose={() => setCameraOpen(false)}
        onConfirm={async (files) => {
          await handlePhotoSelect(files);
        }}
      />
    </>
  );
};
