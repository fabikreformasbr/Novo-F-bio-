import React, { useMemo } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Crown,
  HardHat,
  Mail,
  Phone,
  ShieldCheck,
  UserCheck,
  UsersRound,
} from 'lucide-react';
import { formatDateBR } from '../constants';
import {
  getAreaLabel,
  hasAdminAreaAccess,
  isDirectorUser,
  isPrimaryDirector,
} from '../utils/adminPermissions';
import { ResizableAreaSquare, ResizableDashboardArea } from './ResizableDashboardArea';
import type { DashboardBootstrap, UserPublic } from '../types';

interface RegistrationsDashboardAreaProps {
  data: DashboardBootstrap;
  expandedItemIds: Set<string>;
  onToggleExpand: (id: string) => void;
  onNavigateTab: (tab: string) => void;
}

export const RegistrationsDashboardArea: React.FC<RegistrationsDashboardAreaProps> = ({
  data,
  expandedItemIds,
  onToggleExpand,
  onNavigateTab,
}) => {
  const { user, users, employees, admins } = data;
  const canOpenRegistrations = isDirectorUser(user) || hasAdminAreaAccess(user, 'registrations');
  const canOpenEmployees = isDirectorUser(user) || hasAdminAreaAccess(user, 'employees');

  const clients = useMemo(
    () => users.filter((u) => u.role === 'client'),
    [users],
  );

  const { directorAdmins, areaManagers, activeDirectorsCount } = useMemo(() => {
    const directors: UserPublic[] = [];
    const managers: UserPublic[] = [];
    for (const adm of admins) {
      if (isDirectorUser(adm)) {
        directors.push(adm);
      } else {
        managers.push(adm);
      }
    }
    directors.sort((a, b) => (a.directorSlot ?? 9) - (b.directorSlot ?? 9));
    const activeCount = directors.filter(
      (d) => d.directorSlotStatus !== 'cancelled' && Boolean(d.email?.trim()),
    ).length;
    return {
      directorAdmins: directors,
      areaManagers: managers,
      activeDirectorsCount: activeCount,
    };
  }, [admins]);

  return (
    <ResizableDashboardArea
      areaId="cadastros"
      title="Cadastros"
      subtitle={`${clients.length} cliente(s) · ${employees.length} funcionário(s) · ${activeDirectorsCount}/2 diretor(es) · ${areaManagers.length} gestor(es)`}
      icon={<UsersRound className="h-4 w-4" />}
      defaultSquareIds={[
        'cad-clients-count',
        'cad-employees-count',
        'cad-admins-regular',
        'cad-admins-master',
      ]}
      headerAction={
        canOpenRegistrations ? (
          <button
            type="button"
            onClick={() => onNavigateTab('registrations')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
          >
            <span>Abrir Cadastros</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : undefined
      }
    >
      {(orderedSquareIds) => (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {orderedSquareIds.map((squareId) => {
            if (squareId === 'cad-clients-count') {
              const isExpanded = expandedItemIds.has(squareId);
              return (
                <ResizableAreaSquare
                  key={squareId}
                  squareId={squareId}
                  compact
                  isExpanded={isExpanded}
                  onToggleExpand={() => onToggleExpand(squareId)}
                  collapsedClassName="border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 hover:border-emerald-400 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/45"
                  expandedClassName="rounded-xl border-2 border-emerald-400 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                >
                  {!isExpanded ? (
                    <>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                          Clientes Cadastrados
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      </div>
                      <p className="font-display text-xl sm:text-2xl font-extrabold text-emerald-900 dark:text-emerald-200 font-mono-num">
                        {clients.length}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-emerald-900/80 dark:text-emerald-300">
                        <span className="truncate">Total no sistema</span>
                        <UserCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                            Clientes Cadastrados
                          </span>
                          <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Quantidade total de clientes cadastrados na plataforma
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C6561] dark:text-[#9CA6A1]">
                            Quantidade de Clientes
                          </p>
                          <p className="mt-1 font-display text-4xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                            {clients.length}
                          </p>
                        </div>
                        {canOpenRegistrations && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('registrations');
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Abrir Cadastros</span>
                            <ArrowRight className="h-3.5 w-3.5 text-[#10B981]" />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </ResizableAreaSquare>
              );
            }

            if (squareId === 'cad-employees-count') {
              const isExpanded = expandedItemIds.has(squareId);
              return (
                <ResizableAreaSquare
                  key={squareId}
                  squareId={squareId}
                  compact
                  isExpanded={isExpanded}
                  onToggleExpand={() => onToggleExpand(squareId)}
                  collapsedClassName="border-sky-200 dark:border-sky-800/60 bg-sky-50/40 dark:bg-sky-950/40 hover:border-sky-400 hover:bg-sky-50/70 dark:hover:bg-sky-950/45"
                  expandedClassName="rounded-xl border-2 border-sky-400 dark:border-sky-800/60 bg-sky-50/40 dark:bg-sky-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                >
                  {!isExpanded ? (
                    <>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                          Funcionários
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      </div>
                      <p className="font-display text-xl sm:text-2xl font-extrabold text-sky-900 dark:text-sky-200 font-mono-num">
                        {employees.length}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-sky-900/80 dark:text-sky-300">
                        <span className="truncate">Equipe cadastrada</span>
                        <HardHat className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                            Funcionários Cadastrados ({employees.length})
                          </span>
                          <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Quantidade e relação de colaboradores cadastrados no sistema
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      {employees.length === 0 ? (
                        <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                          Nenhum funcionário cadastrado no momento.
                        </div>
                      ) : (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1 cursor-default"
                        >
                          {employees.map((emp) => (
                            <div
                              key={emp.id}
                              className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                                  {emp.name}
                                </p>
                                <span className="rounded bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 text-[10px] font-bold text-white shrink-0">
                                  Funcionário
                                </span>
                              </div>
                              {emp.specialty && (
                                <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] truncate">
                                  {emp.specialty}
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
                                <span className="inline-flex items-center gap-1 font-mono-num">
                                  <Phone className="h-3 w-3" />
                                  {emp.whatsapp || '—'}
                                </span>
                                {emp.documentNumber && (
                                  <span className="font-mono-num">
                                    {emp.documentType}: {emp.documentNumber}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-sky-200/70 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                        <span className="font-semibold">
                          Total: {employees.length} funcionário(s)
                        </span>
                        {canOpenEmployees && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('employees');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Gerenciar Equipe</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </ResizableAreaSquare>
              );
            }

            if (squareId === 'cad-admins-regular') {
              const isExpanded = expandedItemIds.has(squareId);
              return (
                <ResizableAreaSquare
                  key={squareId}
                  squareId={squareId}
                  compact
                  isExpanded={isExpanded}
                  onToggleExpand={() => onToggleExpand(squareId)}
                  collapsedClassName="border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/40 dark:bg-indigo-950/40 hover:border-indigo-400 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/45"
                  expandedClassName="rounded-xl border-2 border-indigo-400 dark:border-indigo-800/60 bg-indigo-50/40 dark:bg-indigo-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                >
                  {!isExpanded ? (
                    <>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                          Gestores de Área
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      </div>
                      <p className="font-display text-xl sm:text-2xl font-extrabold text-indigo-900 dark:text-indigo-200 font-mono-num">
                        {areaManagers.length}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-indigo-900/80 dark:text-indigo-300">
                        <span className="truncate">Áreas delegadas</span>
                        <ShieldCheck className="h-3.5 w-3.5 text-indigo-700 dark:text-indigo-400 shrink-0" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                            Gestores de Área ({areaManagers.length})
                          </span>
                          <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Gestores com acesso apenas às áreas e serviços definidos pelos Diretores
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      {areaManagers.length === 0 ? (
                        <div className="rounded-lg border border-indigo-200 dark:border-indigo-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                          Nenhum Gestor de Área cadastrado além dos 2 Diretores fixos.
                        </div>
                      ) : (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1 cursor-default"
                        >
                          {areaManagers.map((adm) => {
                            const isSelf = adm.id === user.id;
                            const areaLabel = adm.areaName?.trim() || 'Área personalizada';
                            const areasSummary = (adm.allowedAreas ?? [])
                              .map(getAreaLabel)
                              .join(' · ');
                            return (
                              <div
                                key={adm.id}
                                className="rounded-lg border border-indigo-200 dark:border-indigo-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1.5"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                                    {adm.name}
                                  </p>
                                  <span className="rounded bg-indigo-100 dark:bg-indigo-950/55 px-2 py-0.5 text-[10px] font-bold text-indigo-900 dark:text-indigo-200 shrink-0">
                                    {isSelf ? `${areaLabel} (Você)` : areaLabel}
                                  </span>
                                </div>
                                {areasSummary && (
                                  <p className="text-[10px] text-[#4B5450] dark:text-[#BCC7C2] leading-snug">
                                    Áreas: {areasSummary}
                                  </p>
                                )}
                                <div className="space-y-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                  <p className="flex items-center gap-1.5 truncate">
                                    <Mail className="h-3 w-3 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                                    <span className="truncate">{adm.email}</span>
                                  </p>
                                  <p className="flex items-center gap-1.5 font-mono-num">
                                    <Phone className="h-3 w-3 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                                    <span>{adm.whatsapp || '—'}</span>
                                  </p>
                                </div>
                                <p className="text-[10px] text-[#747E7A] dark:text-[#747E7A] font-mono-num">
                                  Cadastro em {formatDateBR(adm.createdAt)}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-indigo-200/70 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                        <span>{areaManagers.length} gestor(es) de área</span>
                        {isDirectorUser(user) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateTab('registrations');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <span>Gerenciar Gestores</span>
                            <ArrowRight className="h-3 w-3 text-[#10B981]" />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </ResizableAreaSquare>
              );
            }

            // cad-admins-master (2 Diretores Fixos)
            const isExpanded = expandedItemIds.has(squareId);
            return (
              <ResizableAreaSquare
                key={squareId}
                squareId={squareId}
                compact
                isExpanded={isExpanded}
                onToggleExpand={() => onToggleExpand(squareId)}
                collapsedClassName="border-amber-300 dark:border-amber-700/60 bg-amber-50/50 dark:bg-amber-950/40 hover:border-amber-500 hover:bg-amber-50/80 dark:hover:bg-amber-950/45"
                expandedClassName="rounded-xl border-2 border-amber-400 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/25 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
              >
                {!isExpanded ? (
                  <>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                        Diretores Fixos
                      </span>
                      <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                    </div>
                    <p className="font-display text-xl sm:text-2xl font-extrabold text-amber-900 dark:text-amber-200 font-mono-num">
                      {activeDirectorsCount}/2
                    </p>
                    <div className="flex items-center justify-between gap-1 text-[10px] text-amber-900/80 dark:text-amber-300">
                      <span className="truncate">2 vagas fixas</span>
                      <Crown className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                          Diretores Fixos ({activeDirectorsCount}/2 ativos)
                        </span>
                        <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                          Dois diretores permanentes com hierarquia do 1º Diretor sobre o 2º Diretor
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                        Recolher
                        <ChevronUp className="h-3.5 w-3.5" />
                      </span>
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1 cursor-default"
                    >
                      {directorAdmins.map((adm) => {
                        const isSelf = adm.id === user.id;
                        const isPrimary = isPrimaryDirector(adm);
                        const isCancelledSlot =
                          !isPrimary &&
                          (adm.directorSlotStatus === 'cancelled' || !adm.email?.trim());
                        return (
                          <div
                            key={adm.id}
                            className={`rounded-lg bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-1.5 ${
                              isCancelledSlot
                                ? 'border border-dashed border-[#D4DDD8] dark:border-[#353D3A]'
                                : 'border-2 border-amber-300'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                                {isCancelledSlot ? 'Vaga Aberta (2º Diretor)' : adm.name}
                              </p>
                              <span
                                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                                  isCancelledSlot
                                    ? 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#262B29] dark:text-[#D5DDD9]'
                                    : isPrimary
                                      ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
                                      : 'bg-[#161918] dark:bg-[#262B29] text-[#10B981]'
                                }`}
                              >
                                <Crown className="h-3 w-3" />
                                {isCancelledSlot
                                  ? 'Dados Cancelados'
                                  : isPrimary
                                    ? isSelf
                                      ? 'Principal (Você)'
                                      : 'Principal'
                                    : isSelf
                                      ? '2º Diretor (Você)'
                                      : '2º Diretor'}
                              </span>
                            </div>
                            {isCancelledSlot ? (
                              <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] leading-snug">
                                Aba fixa mantida aberta para o Diretor Principal preencher outro diretor.
                              </p>
                            ) : (
                              <div className="space-y-0.5 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                <p className="flex items-center gap-1.5 truncate">
                                  <Mail className="h-3 w-3 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                                  <span className="truncate">{adm.email}</span>
                                </p>
                                <p className="flex items-center gap-1.5 font-mono-num">
                                  <Phone className="h-3 w-3 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                                  <span>{adm.whatsapp || '—'}</span>
                                </p>
                              </div>
                            )}
                            <p className="text-[10px] text-[#747E7A] dark:text-[#747E7A] font-mono-num">
                              {isCancelledSlot
                                ? 'Aba permanente sem dados ativos'
                                : `Cadastro em ${formatDateBR(adm.createdAt)}`}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-amber-200/70 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                      <span>2 vagas fixas permanentes</span>
                      {isDirectorUser(user) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigateTab('registrations');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <span>Gerenciar Diretoria</span>
                          <ArrowRight className="h-3 w-3 text-[#10B981]" />
                        </button>
                      )}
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
