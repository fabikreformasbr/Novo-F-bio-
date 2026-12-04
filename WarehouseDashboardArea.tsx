import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Package,
  Receipt,
  RotateCcw,
  Wrench,
} from 'lucide-react';
import { formatCurrencyBRL, formatDateTimeBR } from '../constants';
import { ResizableAreaSquare, ResizableDashboardArea } from './ResizableDashboardArea';
import type { DashboardBootstrap } from '../types';

type PendingSignerFilter = 'all' | 'admin' | 'employee';

interface WarehouseDashboardAreaProps {
  data: DashboardBootstrap;
  expandedItemIds: Set<string>;
  onToggleExpand: (id: string) => void;
  onNavigateTab: (tab: string) => void;
}

export const WarehouseDashboardArea: React.FC<WarehouseDashboardAreaProps> = ({
  data,
  expandedItemIds,
  onToggleExpand,
  onNavigateTab,
}) => {
  const toolNotes = data.toolNotes ?? [];
  const employeeMaterialNotes = data.employeeMaterialNotes ?? [];
  const materialExpenses = data.materialExpenses ?? [];

  const [toolCheckoutFilter, setToolCheckoutFilter] = useState<PendingSignerFilter>('all');
  const [toolReturnFilter, setToolReturnFilter] = useState<PendingSignerFilter>('all');
  const [materialNotesFilter, setMaterialNotesFilter] = useState<PendingSignerFilter>('all');

  const {
    toolCheckoutPending,
    toolReturnPending,
    materialNotesPending,
    materialExpensesPending,
    totalPendingCount,
  } = useMemo(() => {
    const checkoutPending = toolNotes.filter(
      (n) =>
        n.status === 'Aguardando Assinatura (Retirada)' &&
        (!n.adminCheckoutSignature || !n.employeeCheckoutSignature),
    );
    const returnPending = toolNotes.filter(
      (n) =>
        n.status === 'Aguardando Assinatura (Devolução)' &&
        (!n.adminReturnSignature || !n.employeeReturnSignature),
    );
    const matNotesPending = employeeMaterialNotes.filter(
      (n) =>
        n.status !== 'Cancelada pelo Admin' &&
        n.status !== 'Concluída e Assinada' &&
        (!n.adminSignature || !n.employeeSignature),
    );
    const matExpPending = materialExpenses.filter(
      (m) =>
        m.status === 'Aguardando Escolha do Admin' ||
        m.status === 'Aguardando Parcelamento',
    );
    return {
      toolCheckoutPending: checkoutPending,
      toolReturnPending: returnPending,
      materialNotesPending: matNotesPending,
      materialExpensesPending: matExpPending,
      totalPendingCount:
        checkoutPending.length +
        returnPending.length +
        matNotesPending.length +
        matExpPending.length,
    };
  }, [toolNotes, employeeMaterialNotes, materialExpenses]);

  const filteredCheckoutTools = useMemo(() => {
    if (toolCheckoutFilter === 'admin') {
      return toolCheckoutPending.filter((n) => !n.adminCheckoutSignature);
    }
    if (toolCheckoutFilter === 'employee') {
      return toolCheckoutPending.filter((n) => !n.employeeCheckoutSignature);
    }
    return toolCheckoutPending;
  }, [toolCheckoutPending, toolCheckoutFilter]);

  const filteredReturnTools = useMemo(() => {
    if (toolReturnFilter === 'admin') {
      return toolReturnPending.filter((n) => !n.adminReturnSignature);
    }
    if (toolReturnFilter === 'employee') {
      return toolReturnPending.filter((n) => !n.employeeReturnSignature);
    }
    return toolReturnPending;
  }, [toolReturnPending, toolReturnFilter]);

  const filteredMaterialNotes = useMemo(() => {
    if (materialNotesFilter === 'admin') {
      return materialNotesPending.filter((n) => !n.adminSignature);
    }
    if (materialNotesFilter === 'employee') {
      return materialNotesPending.filter((n) => !n.employeeSignature);
    }
    return materialNotesPending;
  }, [materialNotesPending, materialNotesFilter]);

  return (
    <ResizableDashboardArea
      areaId="almoxarifado"
      title="Almoxarifado"
      subtitle={`${totalPendingCount} pendência(s) entre ferramentas e materiais`}
      icon={<Package className="h-4 w-4" />}
      defaultSquareIds={[
        'almox-tools-checkout-sign',
        'almox-tools-return-sign',
        'almox-materials-notes-sign',
        'almox-materials-expenses-pending',
      ]}
      headerAction={
        <button
          type="button"
          onClick={() => onNavigateTab('materials')}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] hover:underline cursor-pointer"
        >
          <span>Abrir Almoxarifado</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      }
    >
      {(orderedSquareIds) => (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {orderedSquareIds.map((squareId) => {
            if (squareId === 'almox-tools-checkout-sign') {
              const isExpanded = expandedItemIds.has(squareId);
              const awaitingAdmin = toolCheckoutPending.filter(
                (n) => !n.adminCheckoutSignature,
              ).length;
              const awaitingEmp = toolCheckoutPending.filter(
                (n) => !n.employeeCheckoutSignature,
              ).length;

              return (
                <ResizableAreaSquare
                  key={squareId}
                  squareId={squareId}
                  compact
                  isExpanded={isExpanded}
                  onToggleExpand={() => onToggleExpand(squareId)}
                  collapsedClassName="border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/25 hover:border-amber-400 hover:bg-amber-50/70 dark:hover:bg-amber-950/45"
                  expandedClassName="rounded-xl border-2 border-amber-400 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/25 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
                >
                  {!isExpanded ? (
                    <>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                          Ferramentas · Retirada
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      </div>
                      <p className="font-display text-xl sm:text-2xl font-extrabold text-amber-800 dark:text-amber-300 font-mono-num">
                        {toolCheckoutPending.length}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-amber-900/80 dark:text-amber-300">
                        <span className="truncate">Para assinar</span>
                        <Wrench className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                            Ferramentas para Assinar — Retirada ({toolCheckoutPending.length})
                          </span>
                          <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Notas de retirada de ferramentas aguardando assinatura de Almoxarifado/Admin ou Funcionário
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'all', label: `Todos (${toolCheckoutPending.length})` },
                            { id: 'admin', label: `Falta Admin (${awaitingAdmin})` },
                            { id: 'employee', label: `Falta Funcionário (${awaitingEmp})` },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setToolCheckoutFilter(opt.id);
                            }}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                              toolCheckoutFilter === opt.id
                                ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                                : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:border-[#161918] dark:hover:border-[#10B981]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      {filteredCheckoutTools.length === 0 ? (
                        <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                          Nenhuma nota de retirada de ferramentas pendente neste filtro.
                        </div>
                      ) : (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="space-y-2 max-h-72 overflow-y-auto pr-1 cursor-default"
                        >
                          {filteredCheckoutTools.map((note) => (
                            <div
                              key={note.id}
                              className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    Nota {note.noteNumber} · {note.employeeName}
                                  </p>
                                  <p className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                                    Solicitada em {formatDateTimeBR(note.checkoutRequestedAt)}
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold ${
                                      note.adminCheckoutSignature
                                        ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                        : 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                                    }`}
                                  >
                                    {note.adminCheckoutSignature ? (
                                      <CheckCircle2 className="h-3 w-3" />
                                    ) : (
                                      <Clock className="h-3 w-3" />
                                    )}
                                    {note.adminCheckoutSignature ? 'Admin OK' : 'Falta Admin'}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold ${
                                      note.employeeCheckoutSignature
                                        ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                        : 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                                    }`}
                                  >
                                    {note.employeeCheckoutSignature ? (
                                      <CheckCircle2 className="h-3 w-3" />
                                    ) : (
                                      <Clock className="h-3 w-3" />
                                    )}
                                    {note.employeeCheckoutSignature
                                      ? 'Funcionário OK'
                                      : 'Falta Funcionário'}
                                  </span>
                                </div>
                              </div>
                              <p className="text-[11px] text-[#262B29] dark:text-[#D5DDD9]">
                                {note.items
                                  .map((it) => `${it.quantity} ${it.unit} × ${it.name}`)
                                  .join(' · ')}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-amber-200/70 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                        <span>
                          {filteredCheckoutTools.length} nota(s) de retirada exibida(s)
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigateTab('tools');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <span>Assinar em Ferramentas</span>
                          <ArrowRight className="h-3 w-3 text-[#10B981]" />
                        </button>
                      </div>
                    </>
                  )}
                </ResizableAreaSquare>
              );
            }

            if (squareId === 'almox-tools-return-sign') {
              const isExpanded = expandedItemIds.has(squareId);
              const awaitingAdmin = toolReturnPending.filter(
                (n) => !n.adminReturnSignature,
              ).length;
              const awaitingEmp = toolReturnPending.filter(
                (n) => !n.employeeReturnSignature,
              ).length;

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
                          Ferramentas · Devolução
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      </div>
                      <p className="font-display text-xl sm:text-2xl font-extrabold text-sky-800 dark:text-sky-300 font-mono-num">
                        {toolReturnPending.length}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-sky-900/80 dark:text-sky-300">
                        <span className="truncate">Para assinar</span>
                        <RotateCcw className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                            Ferramentas para Assinar — Devolução ({toolReturnPending.length})
                          </span>
                          <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Devoluções de ferramentas ao almoxarifado aguardando assinatura
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'all', label: `Todos (${toolReturnPending.length})` },
                            { id: 'admin', label: `Falta Admin (${awaitingAdmin})` },
                            { id: 'employee', label: `Falta Funcionário (${awaitingEmp})` },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setToolReturnFilter(opt.id);
                            }}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                              toolReturnFilter === opt.id
                                ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                                : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:border-[#161918] dark:hover:border-[#10B981]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      {filteredReturnTools.length === 0 ? (
                        <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                          Nenhuma devolução de ferramentas pendente neste filtro.
                        </div>
                      ) : (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="space-y-2 max-h-72 overflow-y-auto pr-1 cursor-default"
                        >
                          {filteredReturnTools.map((note) => (
                            <div
                              key={note.id}
                              className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    Nota {note.noteNumber} · {note.employeeName}
                                  </p>
                                  <p className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                                    Devolução solicitada em{' '}
                                    {formatDateTimeBR(note.returnRequestedAt || note.createdAt)}
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold ${
                                      note.adminReturnSignature
                                        ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                        : 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                                    }`}
                                  >
                                    {note.adminReturnSignature ? (
                                      <CheckCircle2 className="h-3 w-3" />
                                    ) : (
                                      <Clock className="h-3 w-3" />
                                    )}
                                    {note.adminReturnSignature ? 'Admin OK' : 'Falta Admin'}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold ${
                                      note.employeeReturnSignature
                                        ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                        : 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                                    }`}
                                  >
                                    {note.employeeReturnSignature ? (
                                      <CheckCircle2 className="h-3 w-3" />
                                    ) : (
                                      <Clock className="h-3 w-3" />
                                    )}
                                    {note.employeeReturnSignature
                                      ? 'Funcionário OK'
                                      : 'Falta Funcionário'}
                                  </span>
                                </div>
                              </div>
                              <p className="text-[11px] text-[#262B29] dark:text-[#D5DDD9]">
                                {note.items
                                  .map((it) => `${it.quantity} ${it.unit} × ${it.name}`)
                                  .join(' · ')}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-sky-200/70 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                        <span>
                          {filteredReturnTools.length} devolução(ões) exibida(s)
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigateTab('tools');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <span>Assinar em Ferramentas</span>
                          <ArrowRight className="h-3 w-3 text-[#10B981]" />
                        </button>
                      </div>
                    </>
                  )}
                </ResizableAreaSquare>
              );
            }

            if (squareId === 'almox-materials-notes-sign') {
              const isExpanded = expandedItemIds.has(squareId);
              const awaitingAdmin = materialNotesPending.filter((n) => !n.adminSignature).length;
              const awaitingEmp = materialNotesPending.filter((n) => !n.employeeSignature).length;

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
                          Materiais · Assinar
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      </div>
                      <p className="font-display text-xl sm:text-2xl font-extrabold text-emerald-900 dark:text-emerald-200 font-mono-num">
                        {materialNotesPending.length}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-emerald-900/80 dark:text-emerald-300">
                        <span className="truncate">Notas pendentes</span>
                        <ClipboardCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                            Materiais para Assinar — Notas ({materialNotesPending.length})
                          </span>
                          <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                            Notas de retirada, devolução ou compra de materiais aguardando assinatura
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                          Recolher
                          <ChevronUp className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'all', label: `Todos (${materialNotesPending.length})` },
                            { id: 'admin', label: `Falta Almoxarifado (${awaitingAdmin})` },
                            { id: 'employee', label: `Falta Funcionário (${awaitingEmp})` },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setMaterialNotesFilter(opt.id);
                            }}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                              materialNotesFilter === opt.id
                                ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                                : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:border-[#161918] dark:hover:border-[#10B981]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      {filteredMaterialNotes.length === 0 ? (
                        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                          Nenhuma nota de material aguardando assinatura neste filtro.
                        </div>
                      ) : (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="space-y-2 max-h-72 overflow-y-auto pr-1 cursor-default"
                        >
                          {filteredMaterialNotes.map((note) => (
                            <div
                              key={note.id}
                              className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    Nota {note.noteNumber} · {note.purpose}
                                  </p>
                                  <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                    Funcionário: <strong>{note.employeeName}</strong>
                                    {note.clientName ? ` · Cliente: ${note.clientName}` : ''}
                                    {note.usageScope ? ` · ${note.usageScope}` : ''}
                                  </p>
                                  <p className="text-[10px] text-[#747E7A] dark:text-[#747E7A] font-mono-num">
                                    Emitida em {formatDateTimeBR(note.createdAt)} ·{' '}
                                    {formatCurrencyBRL(note.totalAmount)}
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold ${
                                      note.adminSignature
                                        ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                        : 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                                    }`}
                                  >
                                    {note.adminSignature ? (
                                      <CheckCircle2 className="h-3 w-3" />
                                    ) : (
                                      <Clock className="h-3 w-3" />
                                    )}
                                    {note.adminSignature ? 'Almoxarifado OK' : 'Falta Almoxarifado'}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold ${
                                      note.employeeSignature
                                        ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-900 dark:text-emerald-200'
                                        : 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200'
                                    }`}
                                  >
                                    {note.employeeSignature ? (
                                      <CheckCircle2 className="h-3 w-3" />
                                    ) : (
                                      <Clock className="h-3 w-3" />
                                    )}
                                    {note.employeeSignature
                                      ? 'Funcionário OK'
                                      : 'Falta Funcionário'}
                                  </span>
                                </div>
                              </div>
                              <p className="text-[11px] text-[#262B29] dark:text-[#D5DDD9]">
                                {note.items
                                  .map((it) => `${it.quantity} ${it.unit} × ${it.name}`)
                                  .join(' · ')}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-emerald-200/70 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                        <span>
                          {filteredMaterialNotes.length} nota(s) de material exibida(s)
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigateTab('materials-notas');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <span>Abrir Notas de Materiais</span>
                          <ArrowRight className="h-3 w-3 text-[#10B981]" />
                        </button>
                      </div>
                    </>
                  )}
                </ResizableAreaSquare>
              );
            }

            // almox-materials-expenses-pending
            const isExpanded = expandedItemIds.has(squareId);
            return (
              <ResizableAreaSquare
                key={squareId}
                squareId={squareId}
                compact
                isExpanded={isExpanded}
                onToggleExpand={() => onToggleExpand(squareId)}
                collapsedClassName="border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/40 hover:border-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-950/45"
                expandedClassName="rounded-xl border-2 border-rose-400 dark:border-rose-800/60 bg-rose-50/40 dark:bg-rose-950/40 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm"
              >
                {!isExpanded ? (
                  <>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9] leading-tight">
                        Materiais · Cobrança
                      </span>
                      <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                    </div>
                    <p className="font-display text-xl sm:text-2xl font-extrabold text-rose-800 dark:text-rose-300 font-mono-num">
                      {materialExpensesPending.length}
                    </p>
                    <div className="flex items-center justify-between gap-1 text-[10px] text-rose-900/80 dark:text-rose-300">
                      <span className="truncate">Decisão do admin</span>
                      <Receipt className="h-3.5 w-3.5 text-rose-700 dark:text-rose-400 shrink-0" />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                          Materiais Aguardando Decisão Financeira ({materialExpensesPending.length})
                        </span>
                        <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                          Notas fiscais de materiais já assinadas aguardando definição de cobrança/parcelamento pelo Admin
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                        Recolher
                        <ChevronUp className="h-3.5 w-3.5" />
                      </span>
                    </div>

                    {materialExpensesPending.length === 0 ? (
                      <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                        Nenhuma nota fiscal de material aguardando definição financeira.
                      </div>
                    ) : (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="space-y-2 max-h-72 overflow-y-auto pr-1 cursor-default"
                      >
                        {materialExpensesPending.map((exp) => (
                          <div
                            key={exp.id}
                            className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                                {exp.clientName}
                                {exp.receiptNumber ? ` · Recibo ${exp.receiptNumber}` : ''}
                              </p>
                              <p className="text-[11px] text-[#4B5450] dark:text-[#BCC7C2] truncate">
                                {exp.description}
                              </p>
                              <p className="text-[10px] text-[#747E7A] dark:text-[#747E7A] font-mono-num">
                                Registrado em {formatDateTimeBR(exp.createdAt)} ·{' '}
                                {exp.status || 'Pendente'}
                              </p>
                            </div>
                            <span className="font-mono-num text-sm font-extrabold text-rose-800 dark:text-rose-300 shrink-0">
                              {formatCurrencyBRL(exp.totalAmount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-rose-200/70 text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                      <span>
                        {materialExpensesPending.length} nota(s) aguardando decisão
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigateTab('materials-notas');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                      >
                        <span>Definir no Almoxarifado</span>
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
