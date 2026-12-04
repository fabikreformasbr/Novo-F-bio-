import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  DoorOpen,
  HardHat,
  History,
  Lock,
  MessageCircle,
  MessageSquare,
  Search,
  Send,
  Share2,
  Sparkles,
  Star,
  ThumbsUp,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import { formatDateTimeBR, toWhatsappBusinessHref } from '../constants';
import { useResolvedMediaUrl } from './MediaViewer';
import { ServiceReviewModal } from './ServiceReviewModal';
import type {
  ServiceRequest,
  ServiceReview,
  ServiceReviewType,
  UserPublic,
  UserRole,
} from '../types';

type QuantityLimitOption = 5 | 10 | 20 | 50 | 'all';
type StarFilterOption = 'all' | 5 | 4 | 3 | 2 | 1;

const ReviewThumbImg: React.FC<{ src: string; alt: string }> = ({ src, alt }) => {
  const resolved = useResolvedMediaUrl(src);
  if (!resolved) return null;
  return (
    <img
      src={resolved}
      alt={alt}
      loading="lazy"
      decoding="async"
      className="h-full w-full object-cover"
    />
  );
};

const ReviewLightboxImg: React.FC<{ src: string }> = ({ src }) => {
  const resolved = useResolvedMediaUrl(src);
  if (!resolved) return null;
  return (
    <img
      src={resolved}
      alt="Foto ampliada da avaliação"
      decoding="async"
      className="max-h-[85vh] rounded-xl object-contain"
    />
  );
};

function renderStarsRow(rating: number, sizeClass = 'h-4 w-4') {
  return (
    <div className="inline-flex items-center gap-0.5" aria-label={`${rating} de 5 estrelas`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`${sizeClass} ${
            n <= rating ? 'fill-[#10B981] text-[#10B981]' : 'text-[#BCC7C2] dark:text-[#5C6561]'
          }`}
        />
      ))}
    </div>
  );
}

function getTypeBadgeStyle(type: ServiceReviewType): string {
  if (type === 'Elogio') return 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60';
  if (type === 'Reclamação') return 'bg-red-100 dark:bg-red-950/55 text-red-900 dark:text-red-200 border-red-200 dark:border-red-900/60';
  return 'bg-sky-100 dark:bg-sky-950/55 text-sky-900 dark:text-sky-200 border-sky-200 dark:border-sky-800/60';
}

function getTypeIcon(type: ServiceReviewType) {
  if (type === 'Elogio') return Award;
  if (type === 'Reclamação') return AlertTriangle;
  return MessageSquare;
}

/**
 * Formato padrão oficial para compartilhamento em redes sociais e outros canais.
 */
function buildStandardizedReviewShareText(review: ServiceReview): string {
  const stars = '★'.repeat(review.rating) + '☆'.repeat(Math.max(0, 5 - review.rating));
  const portalUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://fabikpremium.com.br';

  const lines: string[] = [
    '⭐ AVALIAÇÃO OFICIAL · FABIK / FABIK PREMIUM / FABIK REFORMAS',
    '━━━━━━━━━━━━━━━━━━━━━━',
    `Nota: ${stars} (${review.rating}/5) · ${review.type}`,
    `Cliente: ${review.clientName}`,
    `Serviço: ${review.serviceName}`,
  ];

  if (review.roomName) {
    lines.push(`Cômodo: ${review.roomName}`);
  }
  lines.push(`Data: ${formatDateTimeBR(review.createdAt)}`);
  lines.push('');
  lines.push(`Avaliação do Cliente:\n"${review.comment}"`);

  if (review.companyReply) {
    lines.push('');
    lines.push(
      `Resposta Oficial (${review.companyReply.authorName}):\n"${review.companyReply.message}"`,
    );
  }

  if (review.clientReply) {
    lines.push('');
    lines.push(`Réplica de ${review.clientReply.authorName}:\n"${review.clientReply.message}"`);
  }

  lines.push('━━━━━━━━━━━━━━━━━━━━━━');
  lines.push(`Portal Fabik Premium: ${portalUrl}`);
  return lines.join('\n');
}

interface ReviewsViewProps {
  userRole: UserRole;
  currentUser: UserPublic;
  reviews: ServiceReview[];
  serviceRequests: ServiceRequest[];
  onRefresh: () => Promise<void>;
}

export const ReviewsView: React.FC<ReviewsViewProps> = ({
  userRole,
  currentUser,
  reviews,
  serviceRequests,
  onRefresh,
}) => {
  const isAdmin = userRole === 'admin';

  // Client mode: "Minhas avaliações" (esquerda) e "Comunidade de avaliadores" (direita)
  const [clientSection, setClientSection] = useState<'mine' | 'community'>('mine');

  // Admin filters: pessoa, estrelinhas, tipo, busca e quantidade exibida
  const [personFilter, setPersonFilter] = useState<string>('all');
  const [starFilter, setStarFilter] = useState<StarFilterOption>('all');
  const [typeFilter, setTypeFilter] = useState<'Todas' | ServiceReviewType>('Todas');
  const [quantityLimit, setQuantityLimit] = useState<QuantityLimitOption>(10);
  const [adminSearch, setAdminSearch] = useState('');

  // Reply drafts (1x não editável por lado)
  const [openReplyId, setOpenReplyId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Actions & modals
  const [reviewingReq, setReviewingReq] = useState<ServiceRequest | null>(null);
  const [socialShareReview, setSocialShareReview] = useState<ServiceReview | null>(null);
  const [copiedShareId, setCopiedShareId] = useState<string | null>(null);
  const [photoLightboxUrl, setPhotoLightboxUrl] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deletingReview, setDeletingReview] = useState<ServiceReview | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [deletingReviewsBusy, setDeletingReviewsBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedReviewIds, setExpandedReviewIds] = useState<Set<string>>(() => new Set());
  const [expandedPendingReqIds, setExpandedPendingReqIds] = useState<Set<string>>(() => new Set());

  const toggleId = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const myReviews = useMemo(
    () => reviews.filter((r) => r.clientId === currentUser.id),
    [reviews, currentUser.id],
  );

  const myUnsharedReviews = useMemo(
    () => myReviews.filter((r) => !r.sharedWithCommunity),
    [myReviews],
  );

  const communityReviews = useMemo(
    () =>
      reviews
        .filter((r) => r.sharedWithCommunity)
        .sort((a, b) =>
          (b.sharedAt || b.createdAt).localeCompare(a.sharedAt || a.createdAt),
        ),
    [reviews],
  );

  const pendingConcludedRequests = useMemo(() => {
    if (isAdmin) return [];
    return serviceRequests.filter(
      (req) =>
        req.clientId === currentUser.id &&
        req.status === 'Concluído' &&
        !reviews.some((rev) => rev.serviceRequestId === req.id),
    );
  }, [isAdmin, serviceRequests, currentUser.id, reviews]);

  // Lista única de pessoas que enviaram avaliações (para filtro do Administrador)
  const distinctReviewers = useMemo(() => {
    const map = new Map<string, string>();
    for (const rev of reviews) {
      if (!map.has(rev.clientId)) {
        map.set(rev.clientId, rev.clientName);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [reviews]);

  // Admin stats & filtered list
  const adminFilteredReviews = useMemo(() => {
    const q = adminSearch.trim().toLowerCase();
    return reviews.filter((rev) => {
      const matchesPerson = personFilter === 'all' || rev.clientId === personFilter;
      const matchesStars = starFilter === 'all' || rev.rating === starFilter;
      const matchesType = typeFilter === 'Todas' || rev.type === typeFilter;
      const matchesQuery =
        !q ||
        rev.clientName.toLowerCase().includes(q) ||
        rev.serviceName.toLowerCase().includes(q) ||
        (rev.roomName || '').toLowerCase().includes(q) ||
        rev.comment.toLowerCase().includes(q);
      return matchesPerson && matchesStars && matchesType && matchesQuery;
    });
  }, [reviews, personFilter, starFilter, typeFilter, adminSearch]);

  const adminDisplayedReviews = useMemo(() => {
    if (quantityLimit === 'all') return adminFilteredReviews;
    return adminFilteredReviews.slice(0, quantityLimit);
  }, [adminFilteredReviews, quantityLimit]);

  const averageRating = useMemo(() => {
    if (reviews.length === 0) return '0.0';
    const total = reviews.reduce((acc, r) => acc + r.rating, 0);
    return (total / reviews.length).toFixed(1);
  }, [reviews]);

  const handleToggleLike = async (review: ServiceReview) => {
    setError(null);
    setBusyId(`like-${review.id}`);
    try {
      await apiFetch<ServiceReview>(`/api/reviews/${review.id}/like`, {
        method: 'POST',
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao curtir avaliação.');
    } finally {
      setBusyId(null);
    }
  };

  const handleShareToCommunity = async (
    review: ServiceReview,
    shared = true,
    switchToCommunity = true,
  ) => {
    setError(null);
    setBusyId(`share-${review.id}`);
    try {
      await apiFetch<ServiceReview>(`/api/reviews/${review.id}/share`, {
        method: 'POST',
        body: JSON.stringify({ shared }),
      });
      await onRefresh();
      if (shared) {
        setFeedback(
          'Avaliação publicada na Comunidade de avaliadores! Outros clientes e a Fabik Premium já podem visualizar e curtir.',
        );
        if (switchToCommunity) {
          setClientSection('community');
        }
      } else {
        setFeedback('Avaliação removida da Comunidade de avaliadores.');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao atualizar compartilhamento.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitReply = async (review: ServiceReview) => {
    const message = (replyDrafts[review.id] || '').trim();
    if (!message) {
      setError('Escreva sua resposta antes de enviar.');
      return;
    }
    setError(null);
    setBusyId(`reply-${review.id}`);
    try {
      await apiFetch<ServiceReview>(`/api/reviews/${review.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ message }),
      });
      setReplyDrafts((prev) => {
        const next = { ...prev };
        delete next[review.id];
        return next;
      });
      setOpenReplyId(null);
      await onRefresh();
      setFeedback(
        isAdmin
          ? 'Resposta oficial da Fabik Premium enviada! (Envio único e permanente.)'
          : 'Sua réplica foi enviada para a Fabik Premium! (Envio único e permanente.)',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar resposta.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyShareText = async (review: ServiceReview) => {
    const text = buildStandardizedReviewShareText(review);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        setCopiedShareId(review.id);
        setFeedback('Avaliação no padrão oficial copiada! Cole em qualquer rede social.');
      }
    } catch {
      setError('Não foi possível copiar automaticamente. Copie o texto exibido na caixa.');
    }
  };

  const handleNativeShare = async (review: ServiceReview) => {
    const text = buildStandardizedReviewShareText(review);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Avaliação Fabik Premium — ${review.serviceName}`,
          text,
        });
        return;
      } catch {
        // Fallback: usuário cancelou ou ambiente bloqueou Web Share
      }
    }
    await handleCopyShareText(review);
  };

  const handleDeleteSingleReview = async () => {
    if (!deletingReview) return;
    setError(null);
    setFeedback(null);
    setDeletingReviewsBusy(true);
    try {
      await apiFetch(`/api/admin/reviews/${deletingReview.id}`, {
        method: 'DELETE',
      });
      setDeletingReview(null);
      await onRefresh();
      setFeedback('Avaliação e comentários apagados com sucesso.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao apagar avaliação.');
    } finally {
      setDeletingReviewsBusy(false);
    }
  };

  const handleDeleteAllReviews = async () => {
    setError(null);
    setFeedback(null);
    setDeletingReviewsBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; deletedCount: number }>('/api/admin/reviews', {
        method: 'DELETE',
      });
      setConfirmDeleteAll(false);
      await onRefresh();
      setFeedback(`Todas as avaliações e comentários (${res.deletedCount}) foram apagados.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao apagar todas as avaliações.');
    } finally {
      setDeletingReviewsBusy(false);
    }
  };

  const renderReviewCard = (
    review: ServiceReview,
    options: {
      showCommunityPublish?: boolean;
      showClientName?: boolean;
    },
  ) => {
    const TypeIcon = getTypeIcon(review.type);
    const likedByMe = review.likedByUserIds.includes(currentUser.id);
    const likeCount = review.likedByUserIds.length;
    const isMine = review.clientId === currentUser.id;

    // Regras de resposta única e não editável:
    // - Admin: pode responder 1 única vez se !review.companyReply
    // - Cliente autor: pode responder 1 única vez se review.companyReply && !review.clientReply
    // - Outro cliente: nunca pode responder
    const canAdminReply = isAdmin && !review.companyReply;
    const canAuthorClientReply =
      !isAdmin && isMine && Boolean(review.companyReply) && !review.clientReply;
    const isReplyBoxOpen = openReplyId === review.id;
    const draftValue = replyDrafts[review.id] || '';
    const isExpanded = expandedReviewIds.has(review.id);

    if (!isExpanded) {
      return (
        <button
          key={review.id}
          type="button"
          onClick={() => toggleId(setExpandedReviewIds, review.id)}
          className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${getTypeBadgeStyle(
                  review.type,
                )}`}
              >
                <TypeIcon className="h-3 w-3" />
                {review.type}
              </span>
              <span className="font-mono-num text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                {review.rating}★
              </span>
            </div>
            <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
          </div>

          <div className="min-w-0 space-y-0.5">
            <h3 className="font-display text-xs font-bold text-[#161918] dark:text-[#F8FAF9] line-clamp-1">
              {review.serviceName}
            </h3>
            <p className="text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] truncate">
              {options.showClientName || !isMine ? review.clientName : 'Sua avaliação'}
            </p>
            <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] line-clamp-2">{review.comment}</p>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
            <span className="font-mono-num">{formatDateTimeBR(review.createdAt)}</span>
            <span className="font-semibold text-[#161918] dark:text-[#F8FAF9]">👍 {likeCount}</span>
          </div>
        </button>
      );
    }

    return (
      <article
        key={review.id}
        className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 sm:p-5 space-y-3.5 shadow-sm"
      >
        <div
          role="button"
          tabIndex={0}
          onClick={() => toggleId(setExpandedReviewIds, review.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleId(setExpandedReviewIds, review.id);
            }
          }}
          className="flex items-center justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-2 cursor-pointer"
        >
          <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
            {review.serviceName} · {review.rating}/5★
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]">
            Recolher
            <ChevronUp className="h-4 w-4" />
          </span>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-bold ${getTypeBadgeStyle(
                  review.type,
                )}`}
              >
                <TypeIcon className="h-3 w-3" />
                {review.type}
              </span>
              {renderStarsRow(review.rating)}
              <span className="font-mono-num text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                {review.rating}/5
              </span>
              {review.sharedWithCommunity && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-100 dark:bg-amber-950/55 px-2 py-0.5 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                  <Users className="h-3 w-3 text-[#161918] dark:text-[#F8FAF9]" />
                  Comunidade de avaliadores
                </span>
              )}
            </div>

            <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
              {review.serviceName}
            </h3>

            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
              {(options.showClientName || !isMine) && (
                <span className="font-semibold text-[#161918] dark:text-[#F8FAF9]">
                  {review.clientName}
                  {isMine ? ' (Você)' : ''}
                </span>
              )}
              {isMine && !options.showClientName && (
                <span className="font-semibold text-[#161918] dark:text-[#F8FAF9]">Sua avaliação</span>
              )}
              {review.roomName && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-[#161918] dark:text-[#F8FAF9] font-medium">
                    <DoorOpen className="h-3 w-3" />
                    {review.roomName}
                  </span>
                </>
              )}
              {review.assignedEmployeeNames && review.assignedEmployeeNames.length > 0 && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <HardHat className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                    {review.assignedEmployeeNames.join(', ')}
                  </span>
                </>
              )}
              <span>·</span>
              <span className="font-mono-num">{formatDateTimeBR(review.createdAt)}</span>
            </div>
          </div>

          {/* Curtir e Excluir (Admin) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyId === `like-${review.id}`}
              onClick={() => void handleToggleLike(review)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                likedByMe
                  ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                  : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
              }`}
            >
              <ThumbsUp
                className={`h-3.5 w-3.5 ${
                  likedByMe ? 'text-[#10B981] fill-[#10B981]' : 'text-[#5C6561] dark:text-[#9CA6A1]'
                }`}
              />
              <span>{likedByMe ? 'Curtido' : 'Curtir'}</span>
              <span
                className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] ${
                  likedByMe ? 'bg-white/15 text-white' : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                }`}
              >
                {likeCount}
              </span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setDeletingReview(review);
                }}
                title="Apagar avaliação / comentário"
                aria-label={`Apagar avaliação de ${review.clientName}`}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-2.5 py-1.5 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 transition cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Apagar</span>
              </button>
            )}
          </div>
        </div>

        {/* Texto da avaliação do cliente */}
        <p className="rounded-lg bg-[#F8FAF9] dark:bg-[#262B29] border border-[#EEF2F0] dark:border-[#262B29] px-3.5 py-3 text-sm text-[#262B29] dark:text-[#D5DDD9] leading-relaxed">
          {review.comment}
        </p>

        {/* Até 3 fotos da avaliação */}
        {review.photos && review.photos.length > 0 && (
          <div className="flex flex-wrap gap-2.5">
            {review.photos.map((photo, idx) => (
              <button
                key={photo.id || `rev-photo-${idx}`}
                type="button"
                onClick={() => setPhotoLightboxUrl(photo.dataUrl)}
                className="h-20 w-20 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] overflow-hidden bg-[#EEF2F0] dark:bg-[#262B29] hover:ring-2 hover:ring-[#10B981] transition cursor-pointer"
                title="Ampliar foto da avaliação"
              >
                <ReviewThumbImg
                  src={photo.dataUrl}
                  alt={photo.name || `Foto ${idx + 1} da avaliação`}
                />
              </button>
            ))}
          </div>
        )}

        {/* Resposta Oficial da Empresa (1x não editável) e Réplica do Cliente Autor (1x não editável) */}
        {(review.companyReply || review.clientReply) && (
          <div className="space-y-2.5 pl-3 border-l-2 border-[#161918]/30 dark:border-[#10B981]/40">
            {review.companyReply && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#161918] dark:text-[#F8FAF9]">
                    <Building2 className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                    {review.companyReply.authorName}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                    <Lock className="h-3 w-3 text-[#161918] dark:text-[#F8FAF9]" />
                    Resposta única · {formatDateTimeBR(review.companyReply.createdAt)}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[#222725] dark:text-[#EEF2F0] leading-relaxed">
                  {review.companyReply.message}
                </p>
              </div>
            )}

            {review.clientReply && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/40 p-3 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#161918] dark:text-[#F8FAF9]">
                    <UserCheck className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9]" />
                    Réplica de {review.clientReply.authorName}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                    <Lock className="h-3 w-3 text-amber-700 dark:text-amber-400" />
                    Resposta única · {formatDateTimeBR(review.clientReply.createdAt)}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[#222725] dark:text-[#EEF2F0] leading-relaxed">
                  {review.clientReply.message}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Formulário de resposta (exclusivo para Admin responder 1x OU Cliente autor responder 1x à empresa) */}
        {(canAdminReply || canAuthorClientReply) && isReplyBoxOpen && (
          <div className="rounded-lg border border-[#161918]/30 dark:border-[#10B981]/40 bg-[#F8FAF9] dark:bg-[#262B29] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                {isAdmin
                  ? 'Responder como Fabik / Fabik Premium / Fabik Reformas'
                  : 'Responder à mensagem da Fabik Premium'}
              </p>
              <span className="inline-flex items-center gap-1 rounded bg-amber-100 dark:bg-amber-950/55 px-2 py-0.5 text-[10px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                <Lock className="h-3 w-3" />
                Envio único · não pode ser editado depois
              </span>
            </div>
            <textarea
              rows={3}
              value={draftValue}
              onChange={(e) =>
                setReplyDrafts((prev) => ({
                  ...prev,
                  [review.id]: e.target.value,
                }))
              }
              placeholder={
                isAdmin
                  ? 'Escreva o posicionamento oficial da Fabik Premium sobre esta avaliação...'
                  : 'Escreva sua resposta para a mensagem enviada pela Fabik Premium...'
              }
              className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={busyId === `reply-${review.id}`}
                onClick={() => setOpenReplyId(null)}
                className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyId === `reply-${review.id}`}
                onClick={() => void handleSubmitReply(review)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5 text-[#10B981]" />
                {busyId === `reply-${review.id}`
                  ? 'Enviando...'
                  : isAdmin
                    ? 'Enviar Resposta Oficial'
                    : 'Enviar Réplica'}
              </button>
            </div>
          </div>
        )}

        {/* Barra de ações da avaliação */}
        <div className="pt-2 border-t border-[#EEF2F0] dark:border-[#262B29] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Compartilhamento padronizado (disponível para Clientes e Administrador) */}
            <button
              type="button"
              onClick={() => {
                setCopiedShareId(null);
                setSocialShareReview(review);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
              Compartilhar (Padrão / Redes Sociais)
            </button>

            {/* Botão para o Cliente publicar na Comunidade de avaliadores */}
            {options.showCommunityPublish && isMine && !review.sharedWithCommunity && (
              <button
                type="button"
                disabled={busyId === `share-${review.id}`}
                onClick={() => void handleShareToCommunity(review, true, true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-1.5 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
              >
                <Users className="h-3.5 w-3.5" />
                Enviar para Comunidade de avaliadores
              </button>
            )}

            {options.showCommunityPublish && isMine && review.sharedWithCommunity && (
              <button
                type="button"
                disabled={busyId === `share-${review.id}`}
                onClick={() => void handleShareToCommunity(review, false, false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-3 py-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                Na Comunidade de avaliadores (clique para ocultar)
              </button>
            )}

            {/* Botão de resposta única para Admin ou Cliente autor */}
            {canAdminReply && !isReplyBoxOpen && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setOpenReplyId(review.id);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
              >
                <Building2 className="h-3.5 w-3.5 text-[#10B981]" />
                Responder como Empresa (1x)
              </button>
            )}

            {canAuthorClientReply && !isReplyBoxOpen && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setOpenReplyId(review.id);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-1.5 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Responder à Fabik Premium (1x)
              </button>
            )}
          </div>

          {!isAdmin && !isMine && (
            <span className="text-[11px] font-medium text-[#747E7A] dark:text-[#747E7A]">
              Somente curtir e compartilhar em avaliações de outros clientes
            </span>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
            {isAdmin ? 'Controle de Avaliações · Fabik Premium' : 'Avaliações'}
          </h2>
          <p className="text-sm text-[#4B5450] dark:text-[#BCC7C2]">
            {isAdmin
              ? 'Visualize todas as avaliações, filtre por pessoa, estrelinhas ou quantidade, curta, compartilhe no padrão oficial, envie resposta oficial ou apague avaliações.'
              : 'Gerencie suas avaliações ou navegue na Comunidade de avaliadores para curtir e compartilhar.'}
          </p>
        </div>

        {isAdmin && reviews.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setConfirmDeleteAll(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-red-300 dark:border-red-800/60 bg-red-50 dark:bg-red-950/35 px-4 py-2 text-xs sm:text-sm font-bold text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
            Apagar Todos os Comentários ({reviews.length})
          </button>
        )}
      </div>

      {/* CLIENTE: Dois botões em lados opostos ("Minhas avaliações" | "Comunidade de avaliadores") */}
      {!isAdmin && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-2.5">
          <button
            type="button"
            onClick={() => setClientSection('mine')}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs sm:text-sm font-bold transition whitespace-nowrap cursor-pointer ${
              clientSection === 'mine'
                ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#161918] dark:text-[#F8FAF9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
            }`}
          >
            <History
              className={`h-4 w-4 ${
                clientSection === 'mine' ? 'text-[#10B981]' : 'text-[#161918] dark:text-[#F8FAF9]'
              }`}
            />
            <span>Minhas avaliações ({myReviews.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setClientSection('community')}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs sm:text-sm font-bold transition whitespace-nowrap cursor-pointer ${
              clientSection === 'community'
                ? 'bg-[#10B981] text-[#161918] border border-[#059669] shadow-sm'
                : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#161918] dark:text-[#F8FAF9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
            }`}
          >
            <Users className="h-4 w-4 text-[#161918] dark:text-[#F8FAF9]" />
            <span>Comunidade de avaliadores ({communityReviews.length})</span>
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300">
          {error}
        </div>
      )}
      {feedback && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* VISÃO DO ADMINISTRADOR */}
      {isAdmin && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4">
              <p className="text-xs font-semibold text-[#5C6561] dark:text-[#9CA6A1]">Total de Avaliações</p>
              <p className="mt-1 font-display text-2xl font-bold font-mono-num text-[#161918] dark:text-[#F8FAF9]">
                {reviews.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4">
              <p className="text-xs font-semibold text-[#5C6561] dark:text-[#9CA6A1]">Média Geral</p>
              <p className="mt-1 flex items-center gap-1.5 font-display text-2xl font-bold font-mono-num text-[#161918] dark:text-[#F8FAF9]">
                {averageRating}
                <Star className="h-5 w-5 fill-[#10B981] text-[#047857] dark:text-[#10B981]" />
              </p>
            </div>
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4">
              <p className="text-xs font-semibold text-[#5C6561] dark:text-[#9CA6A1]">Elogios / Reclamações</p>
              <p className="mt-1 font-display text-lg font-bold font-mono-num text-[#161918] dark:text-[#F8FAF9]">
                {reviews.filter((r) => r.type === 'Elogio').length} elogio(s) ·{' '}
                <span className="text-red-700 dark:text-red-400">
                  {reviews.filter((r) => r.type === 'Reclamação').length}
                </span>{' '}
                recl.
              </p>
            </div>
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4">
              <p className="text-xs font-semibold text-[#5C6561] dark:text-[#9CA6A1]">Na Comunidade</p>
              <p className="mt-1 font-display text-2xl font-bold font-mono-num text-[#161918] dark:text-[#F8FAF9]">
                {communityReviews.length}
              </p>
            </div>
          </div>

          {/* Filtros do Administrador: Pessoa, Estrelinhas, Tipo, Busca e Quantidade */}
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {/* Busca textual */}
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
                <input
                  type="text"
                  value={adminSearch}
                  onChange={(e) => setAdminSearch(e.target.value)}
                  placeholder="Buscar serviço, cômodo ou texto..."
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] py-2 pl-9 pr-3 text-xs sm:text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              {/* Filtro por Pessoa */}
              <div>
                <select
                  aria-label="Filtrar por pessoa"
                  value={personFilter}
                  onChange={(e) => setPersonFilter(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs sm:text-sm font-semibold text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none cursor-pointer"
                >
                  <option value="all">Todas as pessoas ({distinctReviewers.length})</option>
                  {distinctReviewers.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Filtro por Estrelinhas (5, 4, 3, 2, 1) */}
              <div>
                <select
                  aria-label="Filtrar por estrelinhas"
                  value={String(starFilter)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setStarFilter(
                      val === 'all' ? 'all' : (Number(val) as StarFilterOption),
                    );
                  }}
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs sm:text-sm font-semibold text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none cursor-pointer"
                >
                  <option value="all">Todas as estrelas (1 a 5★)</option>
                  <option value="5">★★★★★ · 5 estrelas</option>
                  <option value="4">★★★★☆ · 4 estrelas</option>
                  <option value="3">★★★☆☆ · 3 estrelas</option>
                  <option value="2">★★☆☆☆ · 2 estrelas</option>
                  <option value="1">★☆☆☆☆ · 1 estrela</option>
                </select>
              </div>

              {/* Filtro por Quantidade Exibida */}
              <div>
                <select
                  aria-label="Quantidade exibida"
                  value={String(quantityLimit)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setQuantityLimit(
                      val === 'all' ? 'all' : (Number(val) as QuantityLimitOption),
                    );
                  }}
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs sm:text-sm font-semibold text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none cursor-pointer"
                >
                  <option value="5">Exibir 5 avaliações</option>
                  <option value="10">Exibir 10 avaliações</option>
                  <option value="20">Exibir 20 avaliações</option>
                  <option value="50">Exibir 50 avaliações</option>
                  <option value="all">Exibir todas ({adminFilteredReviews.length})</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#EEF2F0] dark:bg-[#262B29] p-1">
                {(['Todas', 'Elogio', 'Comentário', 'Reclamação'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      typeFilter === t
                        ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                        : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {(['all', 5, 4, 3, 2, 1] as const).map((s) => (
                  <button
                    key={String(s)}
                    type="button"
                    onClick={() => setStarFilter(s)}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                      starFilter === s
                        ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                        : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                    }`}
                  >
                    {s === 'all' ? (
                      'Todas ★'
                    ) : (
                      <>
                        <span>{s}</span>
                        <Star className="h-3 w-3 fill-[#10B981] text-[#047857] dark:text-[#10B981]" />
                      </>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <p className="text-xs font-medium text-[#5C6561] dark:text-[#9CA6A1]">
            Exibindo{' '}
            <strong className="font-mono-num text-[#161918] dark:text-[#F8FAF9]">
              {adminDisplayedReviews.length}
            </strong>{' '}
            de{' '}
            <strong className="font-mono-num text-[#161918] dark:text-[#F8FAF9]">
              {adminFilteredReviews.length}
            </strong>{' '}
            avaliação(ões) encontrada(s).
          </p>

          {adminDisplayedReviews.length === 0 ? (
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-10 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
              Nenhuma avaliação encontrada com os filtros atuais.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {adminDisplayedReviews.map((review) =>
                renderReviewCard(review, {
                  showCommunityPublish: false,
                  showClientName: true,
                }),
              )}
            </div>
          )}
        </div>
      )}

      {/* VISÃO DO CLIENTE — MINHAS AVALIAÇÕES */}
      {!isAdmin && clientSection === 'mine' && (
        <div className="space-y-5">
          {pendingConcludedRequests.length > 0 && (
            <div className="rounded-xl border-2 border-[#10B981] bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#161918] dark:text-[#F8FAF9]" />
                <h3 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Serviços Concluídos Disponíveis para Avaliar ({pendingConcludedRequests.length})
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {pendingConcludedRequests.map((req) => {
                  const isExpanded = expandedPendingReqIds.has(req.id);
                  if (!isExpanded) {
                    return (
                      <button
                        key={req.id}
                        type="button"
                        onClick={() => toggleId(setExpandedPendingReqIds, req.id)}
                        className="text-left rounded-lg border border-amber-200 dark:border-amber-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 hover:border-[#161918] dark:hover:border-[#10B981] transition cursor-pointer flex flex-col justify-between gap-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded bg-amber-100 dark:bg-amber-950/55 px-1.5 py-0.5 text-[10px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                            Avaliar
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        </div>
                        <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {req.serviceName}
                        </p>
                        <p className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1] truncate">
                          {req.roomName || 'Concluído'}
                        </p>
                      </button>
                    );
                  }
                  return (
                    <div
                      key={req.id}
                      className="col-span-full rounded-lg border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleId(setExpandedPendingReqIds, req.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleId(setExpandedPendingReqIds, req.id);
                          }
                        }}
                        className="min-w-0 flex-1 cursor-pointer"
                      >
                        <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">{req.serviceName}</p>
                        <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                          {req.roomName ? `Cômodo: ${req.roomName} · ` : ''}
                          Concluído · Clique para recolher
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setReviewingReq(req)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <Star className="h-3.5 w-3.5" />
                          Avaliar Agora
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleId(setExpandedPendingReqIds, req.id)}
                          className="rounded p-1 text-[#161918] dark:text-[#F8FAF9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
                        >
                          <ChevronUp className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {myReviews.length === 0 ? (
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                Você ainda não enviou nenhuma avaliação.
              </p>
              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                Assim que um serviço for concluído na aba Catálogo &amp; Chamados (Concluído), você poderá avaliar com estrelas, texto e até 3 fotos de até 5 MB.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {myReviews.map((review) =>
                renderReviewCard(review, {
                  showCommunityPublish: true,
                  showClientName: false,
                }),
              )}
            </div>
          )}
        </div>
      )}

      {/* VISÃO DO CLIENTE — COMUNIDADE DE AVALIADORES */}
      {!isAdmin && clientSection === 'community' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-3">
            <div className="flex items-start gap-3">
              <Users className="h-5 w-5 text-[#161918] dark:text-[#F8FAF9] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Comunidade de avaliadores · Fabik Premium
                </h3>
                <p className="text-xs text-[#262B29] dark:text-[#D5DDD9] leading-relaxed">
                  Compartilhe sua avaliação para outros clientes e acompanhe os retornos oficiais da Fabik Premium. Aqui você pode curtir e compartilhar avaliações; apenas a empresa responde à avaliação (1x) e somente o autor da avaliação pode responder de volta à empresa (1x, sem edição).
                </p>
              </div>
            </div>

            {myUnsharedReviews.length > 0 && (
              <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2">
                <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Enviar sua avaliação direto para a Comunidade de avaliadores:
                </p>
                <div className="flex flex-wrap gap-2">
                  {myUnsharedReviews.map((rev) => (
                    <button
                      key={rev.id}
                      type="button"
                      disabled={busyId === `share-${rev.id}`}
                      onClick={() => void handleShareToCommunity(rev, true, false)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>
                        Compartilhar: {rev.serviceName} ({rev.rating}★)
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {communityReviews.length === 0 ? (
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-10 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
              Ainda não há avaliações compartilhadas na Comunidade de avaliadores.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {communityReviews.map((review) =>
                renderReviewCard(review, {
                  showCommunityPublish: true,
                  showClientName: true,
                }),
              )}
            </div>
          )}
        </div>
      )}

      {/* Modal Avaliar Serviço Concluído */}
      {reviewingReq && (
        <ServiceReviewModal
          serviceRequest={reviewingReq}
          onClose={() => setReviewingReq(null)}
          onSubmitted={async () => {
            setReviewingReq(null);
            await onRefresh();
            setFeedback(
              'Avaliação enviada com sucesso! Ela já está em Minhas avaliações pronta para compartilhar.',
            );
          }}
        />
      )}

      {/* Modal Compartilhar no Padrão Oficial (Redes Sociais e Outros Locais) */}
      {socialShareReview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Compartilhar Avaliação (Padrão Oficial)
                </h3>
                <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  Formato padronizado para WhatsApp, Instagram, Facebook e outros locais
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSocialShareReview(null)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <pre className="whitespace-pre-wrap rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3.5 text-xs text-[#262B29] dark:text-[#D5DDD9] font-sans leading-relaxed">
              {buildStandardizedReviewShareText(socialShareReview)}
            </pre>

            <div className="flex flex-col gap-2">
              <a
                href={toWhatsappBusinessHref(
                  '',
                  buildStandardizedReviewShareText(socialShareReview),
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A]"
              >
                <MessageCircle className="h-4 w-4 text-[#10B981]" />
                Enviar no WhatsApp Business
              </a>

              <button
                type="button"
                onClick={() => void handleCopyShareText(socialShareReview)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-2.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
              >
                {copiedShareId === socialShareReview.id ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                    Padrão Oficial Copiado!
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                    Copiar Padrão para Rede Social (Instagram / Facebook / Status)
                  </>
                )}
              </button>

              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={() => void handleNativeShare(socialShareReview)}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#10B981] px-4 py-2.5 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer"
                >
                  <Share2 className="h-4 w-4" />
                  Compartilhar pelo Dispositivo
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Lightbox para foto da avaliação */}
      {photoLightboxUrl && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPhotoLightboxUrl(null)}
        >
          <div
            className="relative max-w-3xl max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPhotoLightboxUrl(null)}
              className="absolute -right-2 -top-2 rounded-full bg-[#FFFFFF] dark:bg-[#1D2220] p-1.5 text-[#161918] dark:text-[#F8FAF9] shadow cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <ReviewLightboxImg src={photoLightboxUrl} />
          </div>
        </div>
      )}
      {/* Modal Confirmar Exclusão de Avaliação Individual (Admin) */}
      {isAdmin && deletingReview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div className="flex items-center gap-2">
                <Trash2 className="h-5 w-5 text-red-600" />
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Apagar Avaliação e Comentários
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeletingReview(null)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-sm text-[#262B29] dark:text-[#D5DDD9]">
              Tem certeza que deseja apagar a avaliação de{' '}
              <strong className="text-[#161918] dark:text-[#F8FAF9]">{deletingReview.clientName}</strong> sobre{' '}
              <strong>{deletingReview.serviceName}</strong>?
            </p>
            <p className="rounded-lg bg-[#F8FAF9] dark:bg-[#262B29] border border-[#E2E7E4] dark:border-[#262B29] p-3 text-xs text-[#4B5450] dark:text-[#BCC7C2] italic">
              &ldquo;{deletingReview.comment}&rdquo;
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeletingReview(null)}
                disabled={deletingReviewsBusy}
                className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingReviewsBusy}
                onClick={() => void handleDeleteSingleReview()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                {deletingReviewsBusy ? 'Apagando...' : 'Apagar Avaliação'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Confirmar Apagar Todas as Avaliações (Admin) */}
      {isAdmin && confirmDeleteAll && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-red-600" />
                <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Apagar Todos os Comentários
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteAll(false)}
                className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 p-3 text-xs text-red-900 dark:text-red-200">
              Esta ação apagará permanentemente todas as{' '}
              <strong className="font-mono-num">{reviews.length}</strong> avaliações, fotos, respostas e comentários exibidos no portal e na Comunidade de avaliadores.
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteAll(false)}
                disabled={deletingReviewsBusy}
                className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingReviewsBusy}
                onClick={() => void handleDeleteAllReviews()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                {deletingReviewsBusy ? 'Apagando...' : 'Apagar Tudo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
