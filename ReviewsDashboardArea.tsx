import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  MessageCircle,
  MessageSquare,
  Reply,
  Sparkles,
  Star,
  UserCheck,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  formatDateTimeBR,
  getLocalMonthKey,
  toWhatsappBusinessHref,
} from '../constants';
import { ResizableAreaSquare, ResizableDashboardArea } from './ResizableDashboardArea';
import type { DashboardBootstrap, ServiceReview, ServiceReviewType } from '../types';

export type ReviewCategoryFilter = 'Todos' | 'Elogios' | 'Comentários' | 'Reclamações';

const REVIEW_FILTER_OPTIONS: Array<{
  id: ReviewCategoryFilter;
  label: string;
  reviewType?: ServiceReviewType;
}> = [
  { id: 'Todos', label: 'Todos' },
  { id: 'Elogios', label: 'Elogios', reviewType: 'Elogio' },
  { id: 'Comentários', label: 'Comentários', reviewType: 'Comentário' },
  { id: 'Reclamações', label: 'Reclamações', reviewType: 'Reclamação' },
];

interface ReviewsDashboardAreaProps {
  data: DashboardBootstrap;
  currentMonthKey: string;
  expandedItemIds: Set<string>;
  onToggleExpand: (id: string) => void;
  onNavigateTab: (tab: string) => void;
  onRefresh?: () => Promise<void>;
}

function matchesReviewCategory(
  rev: ServiceReview,
  filter: ReviewCategoryFilter,
): boolean {
  if (filter === 'Todos') return true;
  if (filter === 'Elogios') return rev.type === 'Elogio';
  if (filter === 'Comentários') return rev.type === 'Comentário';
  return rev.type === 'Reclamação';
}

function getReviewTypeBadgeClass(type: ServiceReviewType): string {
  if (type === 'Elogio') return 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200';
  if (type === 'Reclamação') return 'border-rose-200 dark:border-rose-900/60 bg-rose-100 dark:bg-rose-950/55 text-rose-900 dark:text-rose-200';
  return 'border-sky-200 dark:border-sky-800/60 bg-sky-100 dark:bg-sky-950/55 text-sky-900 dark:text-sky-200';
}

function getReviewTypeIcon(type: ServiceReviewType) {
  if (type === 'Elogio') return Award;
  if (type === 'Reclamação') return AlertTriangle;
  return MessageSquare;
}

function getYearKey(iso?: string | null): string {
  const monthKey = getLocalMonthKey(iso);
  return monthKey ? monthKey.slice(0, 4) : '';
}

export const ReviewsDashboardArea: React.FC<ReviewsDashboardAreaProps> = ({
  data,
  currentMonthKey,
  expandedItemIds,
  onToggleExpand,
  onNavigateTab,
  onRefresh,
}) => {
  const { reviews, serviceRequests, users } = data;
  const currentYear = currentMonthKey.slice(0, 4) || String(new Date().getFullYear());

  const [unansweredFilter, setUnansweredFilter] =
    useState<ReviewCategoryFilter>('Todos');
  const [answeredFilter, setAnsweredFilter] =
    useState<ReviewCategoryFilter>('Todos');
  const [answeredWithClientReturnFilter, setAnsweredWithClientReturnFilter] =
    useState<ReviewCategoryFilter>('Todos');
  const [notReceivedFilter, setNotReceivedFilter] =
    useState<ReviewCategoryFilter>('Todos');
  const [afterClientReturnFilter, setAfterClientReturnFilter] =
    useState<ReviewCategoryFilter>('Todos');

  const [followUpBusyId, setFollowUpBusyId] = useState<string | null>(null);
  const [followUpError, setFollowUpError] = useState<string | null>(null);

  const clientPhoneById = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of users) {
      if (u.whatsapp) map.set(u.id, u.whatsapp);
    }
    return map;
  }, [users]);

  const {
    unansweredReviews,
    answeredReviews,
    answeredWithClientReturnReviews,
    notReceivedRequests,
    afterClientReturnReviews,
  } = useMemo(() => {
    const yearReviews = reviews.filter(
      (rev) => getYearKey(rev.createdAt) === currentYear,
    );

    const unanswered = yearReviews.filter((rev) => !rev.companyReply);
    const answered = yearReviews.filter((rev) => Boolean(rev.companyReply));
    const answeredWithClientReturn = yearReviews.filter(
      (rev) => Boolean(rev.companyReply) && Boolean(rev.clientReply),
    );
    const afterClientReturn = yearReviews.filter((rev) =>
      Boolean(rev.receivedAfterClientFollowUp),
    );

    const reviewedServiceRequestIds = new Set(
      reviews
        .map((rev) => rev.serviceRequestId)
        .filter((id): id is string => Boolean(id)),
    );

    const notReceived = serviceRequests.filter(
      (req) =>
        req.status === 'Concluído' &&
        !reviewedServiceRequestIds.has(req.id) &&
        getYearKey(req.completedAt || req.scheduledDate || req.createdAt) ===
          currentYear,
    );

    return {
      unansweredReviews: unanswered,
      answeredReviews: answered,
      answeredWithClientReturnReviews: answeredWithClientReturn,
      notReceivedRequests: notReceived,
      afterClientReturnReviews: afterClientReturn,
    };
  }, [reviews, serviceRequests, currentYear]);

  const handleRegisterFollowUp = async (serviceRequestId: string) => {
    setFollowUpError(null);
    setFollowUpBusyId(serviceRequestId);
    try {
      await apiFetch(`/api/admin/service-requests/${serviceRequestId}/review-followup`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (onRefresh) {
        await onRefresh();
      }
    } catch (err) {
      setFollowUpError(
        err instanceof Error ? err.message : 'Erro ao registrar retorno ao cliente.',
      );
    } finally {
      setFollowUpBusyId(null);
    }
  };

  const countByCategory = (list: ServiceReview[]): Record<ReviewCategoryFilter, number> => ({
    Todos: list.length,
    Elogios: list.filter((r) => r.type === 'Elogio').length,
    Comentários: list.filter((r) => r.type === 'Comentário').length,
    Reclamações: list.filter((r) => r.type === 'Reclamação').length,
  });

  const renderFilterButtons = (
    activeFilter: ReviewCategoryFilter,
    onChangeFilter: (next: ReviewCategoryFilter) => void,
    counts: Record<ReviewCategoryFilter, number>,
  ) => (
    <div
      onClick={(e) => e.stopPropagation()}
      className="inline-flex flex-wrap self-start rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-1 gap-1 cursor-default"
    >
      {REVIEW_FILTER_OPTIONS.map((opt) => {
        const isActive = activeFilter === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeFilter(opt.id);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-bold transition cursor-pointer ${
              isActive
                ? 'bg-[#161918] dark:bg-[#262B29] text-white shadow-sm'
                : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
            }`}
          >
            <span>{opt.label}</span>
            <span
              className={`rounded px-1.5 py-0.2 font-mono-num text-[10px] ${
                isActive ? 'bg-white/15 text-white' : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#4B5450] dark:text-[#BCC7C2]'
              }`}
            >
              {counts[opt.id]}
            </span>
          </button>
        );
      })}
    </div>
  );

  const renderReviewList = (
    list: ServiceReview[],
    emptyMessage: string,
    options?: {
      highlightClientReturn?: boolean;
      highlightAfterFollowUp?: boolean;
    },
  ) => {
    if (list.length === 0) {
      return (
        <p
          onClick={(e) => e.stopPropagation()}
          className="rounded-lg border border-[#E2E7E4]/85 dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2.5 text-xs text-[#5C6561] dark:text-[#9CA6A1] cursor-default"
        >
          {emptyMessage}
        </p>
      );
    }

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-64 overflow-y-auto rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] divide-y divide-[#EEF2F0] dark:divide-[#262B29] cursor-default"
      >
        {list.map((rev) => {
          const TypeIcon = getReviewTypeIcon(rev.type);
          return (
            <div key={rev.id} className="px-3 py-2.5 space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span
                    className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${getReviewTypeBadgeClass(
                      rev.type,
                    )}`}
                  >
                    <TypeIcon className="h-3 w-3" />
                    {rev.type}
                  </span>
                  <span className="inline-flex items-center gap-0.5 font-mono-num text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                    {rev.rating}/5
                    <Star className="h-3 w-3 fill-[#10B981] text-[#047857] dark:text-[#10B981]" />
                  </span>
                  <span className="font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                    {rev.clientName}
                  </span>
                  {rev.clientReply && !options?.highlightClientReturn && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-100 dark:bg-amber-950/55 px-1.5 py-0.5 text-[10px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                      <UserCheck className="h-3 w-3" />
                      Com Retorno do Cliente
                    </span>
                  )}
                  {options?.highlightAfterFollowUp && rev.clientFollowUpAt && (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-100 dark:bg-emerald-950/55 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900 dark:text-emerald-200">
                      <Sparkles className="h-3 w-3" />
                      Retorno em {formatDateTimeBR(rev.clientFollowUpAt)}
                    </span>
                  )}
                </div>
                <span className="font-mono-num text-[10px] text-[#5C6561] dark:text-[#9CA6A1] shrink-0">
                  {formatDateTimeBR(rev.createdAt)}
                </span>
              </div>

              <p className="text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9]">
                {rev.serviceName}
                {rev.roomName ? ` · Cômodo: ${rev.roomName}` : ''}
              </p>

              <p className="text-xs text-[#262B29] dark:text-[#D5DDD9] leading-relaxed">&ldquo;{rev.comment}&rdquo;</p>

              {rev.companyReply && (
                <div className="rounded-md border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-2.5 py-1.5 text-[11px] text-emerald-950 dark:text-emerald-100 space-y-0.5">
                  <div className="flex items-center justify-between gap-2 font-bold text-[#161918] dark:text-[#F8FAF9]">
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="h-3 w-3 text-[#047857] dark:text-[#10B981]" />
                      Resposta Oficial
                    </span>
                    <span className="font-mono-num text-[10px] font-normal text-[#5C6561] dark:text-[#9CA6A1]">
                      {formatDateTimeBR(rev.companyReply.createdAt)}
                    </span>
                  </div>
                  <p className="text-[#262B29] dark:text-[#D5DDD9]">{rev.companyReply.message}</p>
                </div>
              )}

              {rev.clientReply && (
                <div
                  className={`rounded-md border px-2.5 py-1.5 text-[11px] space-y-0.5 ${
                    options?.highlightClientReturn
                      ? 'border-amber-300 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/40 text-amber-950 dark:text-amber-200'
                      : 'border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/40 text-amber-950 dark:text-amber-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-bold text-[#161918] dark:text-[#F8FAF9]">
                    <span className="inline-flex items-center gap-1">
                      <Reply className="h-3 w-3 text-[#161918] dark:text-[#F8FAF9]" />
                      Retorno de {rev.clientReply.authorName}
                    </span>
                    <span className="font-mono-num text-[10px] font-normal text-[#5C6561] dark:text-[#9CA6A1]">
                      {formatDateTimeBR(rev.clientReply.createdAt)}
                    </span>
                  </div>
                  <p className="text-[#222725] dark:text-[#EEF2F0]">{rev.clientReply.message}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <ResizableDashboardArea
      areaId="avaliacoes"
      title="Avaliações"
      subtitle={`Dados consolidados do ano de ${currentYear} (reinicia em 1º de janeiro)`}
      icon={<Star className="h-4 w-4" />}
      defaultSquareIds={[
        'rev-unanswered',
        'rev-answered',
        'rev-answered-client-return',
        'rev-not-received',
        'rev-after-client-return',
      ]}
      headerAction={
        <button
          type="button"
          onClick={() => onNavigateTab('reviews')}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
        >
          <span>Abrir Avaliações</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      }
    >
      {(orderedSquareIds) => (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {orderedSquareIds.map((squareId) => {
            if (squareId === 'rev-unanswered') {
              const isExpanded = expandedItemIds.has(squareId);
              const counts = countByCategory(unansweredReviews);
              const filtered = unansweredReviews.filter((r) =>
                matchesReviewCategory(r, unansweredFilter),
              );

              return (
                <ResizableAreaSquare
                  key={squareId}
                  squareId={squareId}
                  compact={true}
                  isExpanded={isExpanded}
                  onToggleExpand={() => onToggleExpand(squareId)}
                  collapsedClassName="border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/25 hover:border-amber-400 hover:bg-amber-50/70 dark:hover:bg-amber-950/45"
                  expandedClassName="rounded-xl border-2 border-amber-400 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/25 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                >
                  {!isExpanded ? (
                    <>
                      <div className="flex items-start justify-between gap-1">
                        <span className="text-[10.5px] font-bold text-[#161918] dark:text-[#F8FAF9] leading-tight line-clamp-2">
                          Avaliações Recebidas (Sem Resposta)
                        </span>
                        <ChevronDown className="h-3 w-3 text-[#747E7A] dark:text-[#747E7A] shrink-0 mt-0.5" />
                      </div>
                      <p className="font-display text-lg sm:text-xl font-extrabold text-amber-800 dark:text-amber-300 font-mono-num leading-none">
                        {unansweredReviews.length}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
                        <span className="truncate">aguardando resposta</span>
                        <Clock className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981] shrink-0" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Avaliações Recebidas (Sem Resposta)
                            </span>
                            <span className="rounded bg-amber-100 dark:bg-amber-950/55 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-amber-900 dark:text-amber-200">
                              {unansweredReviews.length}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Avaliações enviadas em {currentYear} que ainda aguardam resposta oficial da empresa.
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      {renderFilterButtons(unansweredFilter, setUnansweredFilter, counts)}

                      {renderReviewList(
                        filtered,
                        unansweredFilter === 'Todos'
                          ? `Nenhuma avaliação sem resposta registrada em ${currentYear}.`
                          : `Nenhuma avaliação do tipo "${unansweredFilter}" sem resposta em ${currentYear}.`,
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-amber-200/70 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                        <span className="font-mono-num">
                          Elogios: {counts.Elogios} · Coment.: {counts.Comentários} · Recl.:{' '}
                          {counts.Reclamações}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigateTab('reviews');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <span>Responder em Avaliações</span>
                          <ArrowRight className="h-3 w-3 text-[#10B981]" />
                        </button>
                      </div>
                    </>
                  )}
                </ResizableAreaSquare>
              );
            }

            if (squareId === 'rev-answered') {
              const isExpanded = expandedItemIds.has(squareId);
              const counts = countByCategory(answeredReviews);
              const filtered = answeredReviews.filter((r) =>
                matchesReviewCategory(r, answeredFilter),
              );

              return (
                <ResizableAreaSquare
                  key={squareId}
                  squareId={squareId}
                  compact={true}
                  isExpanded={isExpanded}
                  onToggleExpand={() => onToggleExpand(squareId)}
                  collapsedClassName="border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 hover:border-emerald-400 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/45"
                  expandedClassName="rounded-xl border-2 border-emerald-400 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                >
                  {!isExpanded ? (
                    <>
                      <div className="flex items-start justify-between gap-1">
                        <span className="text-[10.5px] font-bold text-[#161918] dark:text-[#F8FAF9] leading-tight line-clamp-2">
                          Avaliações Respondidas
                        </span>
                        <ChevronDown className="h-3 w-3 text-[#747E7A] dark:text-[#747E7A] shrink-0 mt-0.5" />
                      </div>
                      <p className="font-display text-lg sm:text-xl font-extrabold text-emerald-800 dark:text-emerald-300 font-mono-num leading-none">
                        {answeredReviews.length}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
                        <span className="truncate">com resposta oficial</span>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Avaliações Respondidas
                            </span>
                            <span className="rounded bg-emerald-100 dark:bg-emerald-950/55 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-emerald-900 dark:text-emerald-200">
                              {answeredReviews.length}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Avaliações recebidas em {currentYear} que já contam com resposta oficial da Fabik.
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      {renderFilterButtons(answeredFilter, setAnsweredFilter, counts)}

                      {renderReviewList(
                        filtered,
                        answeredFilter === 'Todos'
                          ? `Nenhuma avaliação respondida em ${currentYear}.`
                          : `Nenhuma avaliação respondida do tipo "${answeredFilter}" em ${currentYear}.`,
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-200/70 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                        <span className="font-mono-num">
                          Elogios: {counts.Elogios} · Coment.: {counts.Comentários} · Recl.:{' '}
                          {counts.Reclamações}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigateTab('reviews');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <span>Ver em Avaliações</span>
                          <ArrowRight className="h-3 w-3 text-[#10B981]" />
                        </button>
                      </div>
                    </>
                  )}
                </ResizableAreaSquare>
              );
            }

            if (squareId === 'rev-answered-client-return') {
              const isExpanded = expandedItemIds.has(squareId);
              const counts = countByCategory(answeredWithClientReturnReviews);
              const filtered = answeredWithClientReturnReviews.filter((r) =>
                matchesReviewCategory(r, answeredWithClientReturnFilter),
              );

              return (
                <ResizableAreaSquare
                  key={squareId}
                  squareId={squareId}
                  compact={true}
                  isExpanded={isExpanded}
                  onToggleExpand={() => onToggleExpand(squareId)}
                  collapsedClassName="border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/70 dark:bg-[#262B29]/70 hover:border-[#161918] dark:hover:border-[#10B981] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]"
                  expandedClassName="rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                >
                  {!isExpanded ? (
                    <>
                      <div className="flex items-start justify-between gap-1">
                        <span className="text-[10.5px] font-bold text-[#161918] dark:text-[#F8FAF9] leading-tight line-clamp-2">
                          Avaliações Respondidas com Retorno (do cliente)
                        </span>
                        <ChevronDown className="h-3 w-3 text-[#747E7A] dark:text-[#747E7A] shrink-0 mt-0.5" />
                      </div>
                      <p className="font-display text-lg sm:text-xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num leading-none">
                        {answeredWithClientReturnReviews.length}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
                        <span className="truncate">réplica do cliente</span>
                        <UserCheck className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9] shrink-0" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Avaliações Respondidas com Retorno (do cliente)
                            </span>
                            <span className="rounded bg-[#EEF2F0] dark:bg-[#262B29] px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                              {answeredWithClientReturnReviews.length}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Avaliações de {currentYear} respondidas pela empresa em que o cliente enviou réplica de retorno.
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      {renderFilterButtons(
                        answeredWithClientReturnFilter,
                        setAnsweredWithClientReturnFilter,
                        counts,
                      )}

                      {renderReviewList(
                        filtered,
                        answeredWithClientReturnFilter === 'Todos'
                          ? `Nenhuma avaliação respondida com retorno do cliente em ${currentYear}.`
                          : `Nenhuma avaliação do tipo "${answeredWithClientReturnFilter}" com retorno do cliente em ${currentYear}.`,
                        { highlightClientReturn: true },
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E7E4] dark:border-[#262B29] text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                        <span className="font-mono-num">
                          Elogios: {counts.Elogios} · Coment.: {counts.Comentários} · Recl.:{' '}
                          {counts.Reclamações}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigateTab('reviews');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <span>Abrir Avaliações</span>
                          <ArrowRight className="h-3 w-3 text-[#10B981]" />
                        </button>
                      </div>
                    </>
                  )}
                </ResizableAreaSquare>
              );
            }

            if (squareId === 'rev-not-received') {
              const isExpanded = expandedItemIds.has(squareId);
              const notReceivedCounts: Record<ReviewCategoryFilter, number> = {
                Todos: notReceivedRequests.length,
                Elogios: 0,
                Comentários: 0,
                Reclamações: 0,
              };
              const filteredNotReceived =
                notReceivedFilter === 'Todos' ? notReceivedRequests : [];

              return (
                <ResizableAreaSquare
                  key={squareId}
                  squareId={squareId}
                  compact={true}
                  isExpanded={isExpanded}
                  onToggleExpand={() => onToggleExpand(squareId)}
                  collapsedClassName="border-sky-200 dark:border-sky-800/60 bg-sky-50/40 dark:bg-sky-950/40 hover:border-sky-400 hover:bg-sky-50/70 dark:hover:bg-sky-950/45"
                  expandedClassName="rounded-xl border-2 border-sky-400 dark:border-sky-800/60 bg-sky-50/40 dark:bg-sky-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                >
                  {!isExpanded ? (
                    <>
                      <div className="flex items-start justify-between gap-1">
                        <span className="text-[10.5px] font-bold text-[#161918] dark:text-[#F8FAF9] leading-tight line-clamp-2">
                          Avaliações Não Recebidas
                        </span>
                        <ChevronDown className="h-3 w-3 text-[#747E7A] dark:text-[#747E7A] shrink-0 mt-0.5" />
                      </div>
                      <p className="font-display text-lg sm:text-xl font-extrabold text-sky-900 dark:text-sky-200 font-mono-num leading-none">
                        {notReceivedRequests.length}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
                        <span className="truncate">serviços sem avaliação</span>
                        <MessageSquare className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                              Avaliações Não Recebidas
                            </span>
                            <span className="rounded bg-sky-100 dark:bg-sky-950/55 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-sky-900 dark:text-sky-200">
                              {notReceivedRequests.length}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Serviços concluídos em {currentYear} que ainda não receberam avaliação. Registre o retorno ao cliente para acompanhar novas respostas.
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      {renderFilterButtons(
                        notReceivedFilter,
                        setNotReceivedFilter,
                        notReceivedCounts,
                      )}

                      {followUpError && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300 cursor-default"
                        >
                          {followUpError}
                        </div>
                      )}

                      {filteredNotReceived.length === 0 ? (
                        <p
                          onClick={(e) => e.stopPropagation()}
                          className="rounded-lg border border-[#E2E7E4]/85 dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2.5 text-xs text-[#5C6561] dark:text-[#9CA6A1] cursor-default"
                        >
                          {notReceivedFilter === 'Todos'
                            ? `Todos os serviços concluídos de ${currentYear} já receberam avaliação.`
                            : `Chamados concluídos ainda não avaliados pelo cliente não possuem classificação "${notReceivedFilter}" até o envio da avaliação. Selecione "Todos" para ver os serviços pendentes.`}
                        </p>
                      ) : (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="max-h-64 overflow-y-auto rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] divide-y divide-[#EEF2F0] dark:divide-[#262B29] cursor-default"
                        >
                          {filteredNotReceived.map((req) => {
                            const clientPhone = clientPhoneById.get(req.clientId) || '';
                            const isBusy = followUpBusyId === req.id;
                            const whatsappText = `Olá ${req.clientName}! Tudo bem? Aqui é da Fabik Reformas. Gostaríamos de saber como foi o atendimento do serviço "${req.serviceName}". Quando puder, deixe sua avaliação no portal na aba Avaliações!`;

                            return (
                              <div
                                key={req.id}
                                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 text-xs"
                              >
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                                      {req.clientName}
                                    </span>
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                        req.urgency === 'Emergência'
                                          ? 'bg-red-100 dark:bg-red-950/55 text-red-800 dark:text-red-200'
                                          : 'bg-[#EEF2F0] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                                      }`}
                                    >
                                      {req.urgency}
                                    </span>
                                    {req.reviewFollowUpAt ? (
                                      <span className="inline-flex items-center gap-1 rounded bg-emerald-100 dark:bg-emerald-950/55 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900 dark:text-emerald-200">
                                        <CheckCircle2 className="h-3 w-3" />
                                        Retorno em {formatDateTimeBR(req.reviewFollowUpAt)}
                                      </span>
                                    ) : (
                                      <span className="rounded bg-sky-100 dark:bg-sky-950/55 px-1.5 py-0.5 text-[10px] font-bold text-sky-900 dark:text-sky-200">
                                        Sem Avaliação
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] truncate">
                                    {req.serviceName}
                                    {req.roomName ? ` · Cômodo: ${req.roomName}` : ''}
                                  </p>
                                  <p className="font-mono-num text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
                                    Concluído em{' '}
                                    {formatDateTimeBR(req.completedAt || req.createdAt)}
                                  </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  {clientPhone && (
                                    <a
                                      href={toWhatsappBusinessHref(
                                        clientPhone,
                                        whatsappText,
                                      )}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={() => void handleRegisterFollowUp(req.id)}
                                      className="inline-flex items-center gap-1 rounded-md border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 px-2.5 py-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer"
                                    >
                                      <MessageCircle className="h-3 w-3 text-emerald-700 dark:text-emerald-400" />
                                      <span>WhatsApp + Retorno</span>
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleRegisterFollowUp(req.id)}
                                    className="inline-flex items-center gap-1 rounded-md bg-[#161918] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-60 cursor-pointer"
                                  >
                                    <Reply className="h-3 w-3 text-[#10B981]" />
                                    <span>
                                      {isBusy
                                        ? 'Registrando...'
                                        : req.reviewFollowUpAt
                                          ? 'Reenviar Retorno'
                                          : 'Registrar Retorno ao Cliente'}
                                    </span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-sky-200/70 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                        <span className="font-mono-num">
                          {notReceivedRequests.length} serviço(s) concluído(s) aguardando avaliação
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigateTab('reviews');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <span>Abrir Avaliações</span>
                          <ArrowRight className="h-3 w-3 text-[#10B981]" />
                        </button>
                      </div>
                    </>
                  )}
                </ResizableAreaSquare>
              );
            }

            // rev-after-client-return: Avaliações Recebidas após Retorno ao cliente
            const isExpanded = expandedItemIds.has(squareId);
            const counts = countByCategory(afterClientReturnReviews);
            const filtered = afterClientReturnReviews.filter((r) =>
              matchesReviewCategory(r, afterClientReturnFilter),
            );

            return (
              <ResizableAreaSquare
                key={squareId}
                squareId={squareId}
                compact={true}
                isExpanded={isExpanded}
                onToggleExpand={() => onToggleExpand(squareId)}
                collapsedClassName="border-emerald-300 dark:border-emerald-700/60 bg-emerald-50/60 dark:bg-emerald-950/30 hover:border-[#161918] dark:hover:border-[#10B981] hover:bg-emerald-50 dark:hover:bg-emerald-950/45"
                expandedClassName="rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-emerald-50/40 dark:bg-emerald-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
              >
                {!isExpanded ? (
                  <>
                    <div className="flex items-start justify-between gap-1">
                      <span className="text-[10.5px] font-bold text-[#161918] dark:text-[#F8FAF9] leading-tight line-clamp-2">
                        Avaliações Recebidas após Retorno ao cliente
                      </span>
                      <ChevronDown className="h-3 w-3 text-[#747E7A] dark:text-[#747E7A] shrink-0 mt-0.5" />
                    </div>
                    <p className="font-display text-lg sm:text-xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num leading-none">
                      {afterClientReturnReviews.length}
                    </p>
                    <div className="flex items-center justify-between gap-1 text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
                      <span className="truncate">pós-retorno enviado</span>
                      <Sparkles className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981] shrink-0" />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                            Avaliações Recebidas após Retorno ao cliente
                          </span>
                          <span className="rounded bg-emerald-100 dark:bg-emerald-950/55 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-emerald-900 dark:text-emerald-200">
                            {afterClientReturnReviews.length}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                          Avaliações de {currentYear} enviadas pelo cliente após a equipe Fabik registrar um retorno de acompanhamento.
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                        Recolher
                        <ChevronUp className="h-3.5 w-3.5" />
                      </span>
                    </div>

                    {renderFilterButtons(
                      afterClientReturnFilter,
                      setAfterClientReturnFilter,
                      counts,
                    )}

                    {renderReviewList(
                      filtered,
                      afterClientReturnFilter === 'Todos'
                        ? `Nenhuma avaliação recebida após retorno ao cliente em ${currentYear}.`
                        : `Nenhuma avaliação do tipo "${afterClientReturnFilter}" recebida após retorno ao cliente em ${currentYear}.`,
                      { highlightAfterFollowUp: true },
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-200/70 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                      <span className="font-mono-num">
                        Elogios: {counts.Elogios} · Coment.: {counts.Comentários} · Recl.:{' '}
                        {counts.Reclamações}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigateTab('reviews');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                      >
                        <span>Abrir Avaliações</span>
                        <ArrowRight className="h-3 w-3 text-[#10B981]" />
                      </button>
                    </div>
                  </>
                )}
              </ResizableAreaSquare>
            );
          })}
        </div>
      )}
    </ResizableDashboardArea>
  );
};
