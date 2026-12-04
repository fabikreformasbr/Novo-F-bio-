import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GripVertical,
  Minus,
  Plus,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';

export interface HeightStep {
  id: string;
  px: number;
  label: string;
  className: string;
}

export const AREA_HEIGHT_STEPS: HeightStep[] = [
  { id: 'h-28', px: 112, label: '112px', className: 'h-28' },
  { id: 'h-32', px: 128, label: '128px', className: 'h-32' },
  { id: 'h-36', px: 144, label: '144px', className: 'h-36' },
  { id: 'h-40', px: 160, label: '160px', className: 'h-40' },
  { id: 'h-44', px: 176, label: '176px', className: 'h-44' },
  { id: 'h-48', px: 192, label: '192px', className: 'h-48' },
  { id: 'h-56', px: 224, label: '224px', className: 'h-56' },
  { id: 'h-64', px: 256, label: '256px', className: 'h-64' },
  { id: 'h-72', px: 288, label: '288px', className: 'h-72' },
  { id: 'h-80', px: 320, label: '320px', className: 'h-80' },
  { id: 'h-96', px: 384, label: '384px', className: 'h-96' },
  { id: 'h-112', px: 448, label: '448px', className: 'h-[448px]' },
  { id: 'h-128', px: 512, label: '512px', className: 'h-[512px]' },
  { id: 'h-144', px: 576, label: '576px', className: 'h-[576px]' },
];

export const SQUARE_HEIGHT_STEPS: HeightStep[] = [
  { id: 'h-20', px: 80, label: '80px', className: 'h-20' },
  { id: 'h-24', px: 96, label: '96px', className: 'h-24' },
  { id: 'h-28', px: 112, label: '112px', className: 'h-28' },
  { id: 'h-32', px: 128, label: '128px', className: 'h-32' },
  { id: 'h-40', px: 160, label: '160px', className: 'h-40' },
  { id: 'h-48', px: 192, label: '192px', className: 'h-48' },
  { id: 'h-56', px: 224, label: '224px', className: 'h-56' },
  { id: 'h-64', px: 256, label: '256px', className: 'h-64' },
];

export type SquareSpan = 1 | 2 | 3;

interface StoredAreaSquaresLayout {
  order?: string[];
  heights?: Record<string, string>;
  spans?: Record<string, SquareSpan>;
}

const AREA_HEIGHTS_STORAGE_KEY = 'fabik_admin_panel_area_heights_v1';
const AREA_SQUARES_STORAGE_KEY = 'fabik_admin_panel_square_layouts_v1';
const AREA_EXPANDED_STORAGE_KEY = 'fabik_admin_panel_expanded_areas_v1';

function readStoredAreaExpanded(areaId: string): boolean {
  try {
    const raw = localStorage.getItem(AREA_EXPANDED_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return Boolean(parsed?.[areaId]);
  } catch {
    return false;
  }
}

function writeStoredAreaExpanded(areaId: string, expanded: boolean): void {
  try {
    const raw = localStorage.getItem(AREA_EXPANDED_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    parsed[areaId] = expanded;
    localStorage.setItem(AREA_EXPANDED_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage errors
  }
}

function readStoredAreaHeight(areaId: string): string {
  try {
    const raw = localStorage.getItem(AREA_HEIGHTS_STORAGE_KEY);
    if (!raw) return 'auto';
    const parsed = JSON.parse(raw) as Record<string, string>;
    const saved = parsed?.[areaId];
    if (saved && AREA_HEIGHT_STEPS.some((s) => s.id === saved)) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

function writeStoredAreaHeight(areaId: string, heightId: string): void {
  try {
    const raw = localStorage.getItem(AREA_HEIGHTS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    if (heightId === 'auto') {
      delete parsed[areaId];
    } else {
      parsed[areaId] = heightId;
    }
    localStorage.setItem(AREA_HEIGHTS_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage errors
  }
}

function readStoredSquaresLayout(areaId: string): StoredAreaSquaresLayout {
  try {
    const raw = localStorage.getItem(AREA_SQUARES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, StoredAreaSquaresLayout>;
    return parsed?.[areaId] ?? {};
  } catch {
    return {};
  }
}

function writeStoredSquaresLayout(areaId: string, layout: StoredAreaSquaresLayout): void {
  try {
    const raw = localStorage.getItem(AREA_SQUARES_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, StoredAreaSquaresLayout>) : {};
    const hasOrder = Boolean(layout.order && layout.order.length > 0);
    const hasHeights = Boolean(layout.heights && Object.keys(layout.heights).length > 0);
    const hasSpans = Boolean(layout.spans && Object.keys(layout.spans).length > 0);
    if (!hasOrder && !hasHeights && !hasSpans) {
      delete parsed[areaId];
    } else {
      parsed[areaId] = layout;
    }
    localStorage.setItem(AREA_SQUARES_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage errors
  }
}

function findClosestStepIndex(steps: HeightStep[], px: number): number {
  let bestIdx = 0;
  let bestDiff = Math.abs(steps[0].px - px);
  for (let i = 1; i < steps.length; i += 1) {
    const diff = Math.abs(steps[i].px - px);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function reconcileOrder(defaultIds: string[], savedOrder?: string[]): string[] {
  if (!savedOrder || savedOrder.length === 0) return [...defaultIds];
  const validSet = new Set(defaultIds);
  const next: string[] = [];
  for (const id of savedOrder) {
    if (validSet.has(id) && !next.includes(id)) {
      next.push(id);
    }
  }
  for (const id of defaultIds) {
    if (!next.includes(id)) {
      next.push(id);
    }
  }
  return next;
}

interface AreaContextValue {
  areaId: string;
  isEditingSquares: boolean;
  orderedSquareIds: string[];
  draggedSquareId: string | null;
  setDraggedSquareId: (id: string | null) => void;
  moveSquare: (squareId: string, delta: -1 | 1) => void;
  reorderSquare: (fromId: string, toId: string) => void;
  getSquareHeightId: (squareId: string) => string;
  setSquareHeightId: (squareId: string, heightId: string) => void;
  getSquareSpan: (squareId: string) => SquareSpan;
  setSquareSpan: (squareId: string, span: SquareSpan) => void;
}

interface ParentAreaControlContextValue {
  areaId: string;
  isEditingSquares: boolean;
  resetVersion: number;
  reportGroupCustomized: (groupId: string, isCustomized: boolean) => void;
}

const AreaContext = createContext<AreaContextValue | null>(null);
const ParentAreaControlContext = createContext<ParentAreaControlContextValue | null>(null);

interface ResizableDashboardAreaProps {
  areaId: string;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  headerAction?: React.ReactNode;
  defaultSquareIds?: string[];
  hasOrganizableSquares?: boolean;
  children: React.ReactNode | ((orderedSquareIds: string[]) => React.ReactNode);
}

export const ResizableDashboardArea: React.FC<ResizableDashboardAreaProps> = ({
  areaId,
  title,
  subtitle,
  icon,
  headerAction,
  defaultSquareIds = [],
  hasOrganizableSquares,
  children,
}) => {
  const [isAreaExpanded, setIsAreaExpanded] = useState<boolean>(() =>
    readStoredAreaExpanded(areaId),
  );
  const [heightId, setHeightId] = useState<string>(() => readStoredAreaHeight(areaId));
  const [isDraggingArea, setIsDraggingArea] = useState(false);
  const [isEditingSquares, setIsEditingSquares] = useState(false);
  const [draggedSquareId, setDraggedSquareId] = useState<string | null>(null);
  const [resetVersion, setResetVersion] = useState(0);
  const [customGroupsMap, setCustomGroupsMap] = useState<Record<string, boolean>>({});

  const [squaresLayout, setSquaresLayout] = useState<StoredAreaSquaresLayout>(() =>
    readStoredSquaresLayout(areaId),
  );

  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    writeStoredAreaExpanded(areaId, isAreaExpanded);
  }, [areaId, isAreaExpanded]);

  useEffect(() => {
    writeStoredAreaHeight(areaId, heightId);
  }, [areaId, heightId]);

  useEffect(() => {
    writeStoredSquaresLayout(areaId, squaresLayout);
  }, [areaId, squaresLayout]);

  const orderedSquareIds = reconcileOrder(defaultSquareIds, squaresLayout.order);

  const moveSquare = useCallback(
    (squareId: string, delta: -1 | 1) => {
      setSquaresLayout((prev) => {
        const currentOrder = reconcileOrder(defaultSquareIds, prev.order);
        const idx = currentOrder.indexOf(squareId);
        const targetIdx = idx + delta;
        if (idx === -1 || targetIdx < 0 || targetIdx >= currentOrder.length) return prev;
        const nextOrder = [...currentOrder];
        const [moved] = nextOrder.splice(idx, 1);
        nextOrder.splice(targetIdx, 0, moved);
        return { ...prev, order: nextOrder };
      });
    },
    [defaultSquareIds],
  );

  const reorderSquare = useCallback(
    (fromId: string, toId: string) => {
      if (fromId === toId) return;
      setSquaresLayout((prev) => {
        const currentOrder = reconcileOrder(defaultSquareIds, prev.order);
        const fromIdx = currentOrder.indexOf(fromId);
        const toIdx = currentOrder.indexOf(toId);
        if (fromIdx === -1 || toIdx === -1) return prev;
        const nextOrder = [...currentOrder];
        const [moved] = nextOrder.splice(fromIdx, 1);
        nextOrder.splice(toIdx, 0, moved);
        return { ...prev, order: nextOrder };
      });
    },
    [defaultSquareIds],
  );

  const getSquareHeightId = useCallback(
    (squareId: string) => {
      const saved = squaresLayout.heights?.[squareId];
      if (saved && SQUARE_HEIGHT_STEPS.some((s) => s.id === saved)) return saved;
      return 'auto';
    },
    [squaresLayout.heights],
  );

  const setSquareHeightId = useCallback((squareId: string, nextHeightId: string) => {
    setSquaresLayout((prev) => {
      const nextHeights = { ...(prev.heights ?? {}) };
      if (nextHeightId === 'auto') {
        delete nextHeights[squareId];
      } else {
        nextHeights[squareId] = nextHeightId;
      }
      return { ...prev, heights: nextHeights };
    });
  }, []);

  const getSquareSpan = useCallback(
    (squareId: string): SquareSpan => {
      const saved = squaresLayout.spans?.[squareId];
      if (saved === 2 || saved === 3) return saved;
      return 1;
    },
    [squaresLayout.spans],
  );

  const setSquareSpan = useCallback((squareId: string, span: SquareSpan) => {
    setSquaresLayout((prev) => {
      const nextSpans = { ...(prev.spans ?? {}) };
      if (span === 1) {
        delete nextSpans[squareId];
      } else {
        nextSpans[squareId] = span;
      }
      return { ...prev, spans: nextSpans };
    });
  }, []);

  const reportGroupCustomized = useCallback((groupId: string, isCustomized: boolean) => {
    setCustomGroupsMap((prev) => {
      if (Boolean(prev[groupId]) === isCustomized) return prev;
      return { ...prev, [groupId]: isCustomized };
    });
  }, []);

  const hasCustomSquares =
    Boolean(squaresLayout.order && squaresLayout.order.join('|') !== defaultSquareIds.join('|')) ||
    Boolean(squaresLayout.heights && Object.keys(squaresLayout.heights).length > 0) ||
    Boolean(squaresLayout.spans && Object.keys(squaresLayout.spans).length > 0) ||
    Object.values(customGroupsMap).some(Boolean);

  const canOrganize = hasOrganizableSquares ?? defaultSquareIds.length > 0;

  const handleResetSquares = () => {
    setSquaresLayout({});
    setResetVersion((v) => v + 1);
  };

  const activeStepIdx = AREA_HEIGHT_STEPS.findIndex((s) => s.id === heightId);
  const activeStep = activeStepIdx >= 0 ? AREA_HEIGHT_STEPS[activeStepIdx] : null;

  const handleAreaStep = (delta: -1 | 1) => {
    if (activeStepIdx === -1) {
      const currentPx = sectionRef.current?.getBoundingClientRect().height ?? 180;
      const baseIdx = findClosestStepIndex(AREA_HEIGHT_STEPS, currentPx);
      const nextIdx = Math.min(AREA_HEIGHT_STEPS.length - 1, Math.max(0, baseIdx + delta));
      setHeightId(AREA_HEIGHT_STEPS[nextIdx].id);
      return;
    }
    const nextIdx = Math.min(AREA_HEIGHT_STEPS.length - 1, Math.max(0, activeStepIdx + delta));
    setHeightId(AREA_HEIGHT_STEPS[nextIdx].id);
  };

  const handleAreaDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = sectionRef.current?.getBoundingClientRect().height ?? 180;
    setIsDraggingArea(true);

    const onPointerMove = (moveEvt: PointerEvent) => {
      const nextPx = startHeight + (moveEvt.clientY - startY);
      const nextIdx = findClosestStepIndex(AREA_HEIGHT_STEPS, nextPx);
      setHeightId(AREA_HEIGHT_STEPS[nextIdx].id);
    };

    const onPointerUp = () => {
      setIsDraggingArea(false);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  if (!isAreaExpanded) {
    return (
      <button
        type="button"
        onClick={() => setIsAreaExpanded(true)}
        className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918] dark:hover:border-[#10B981] hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2 min-h-[88px]"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {icon && (
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#161918]/10 dark:bg-[#262B29] text-[#161918] dark:text-[#F8FAF9]">
                {icon}
              </div>
            )}
            <h3 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] leading-tight truncate">
              {title}
            </h3>
          </div>
          <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0 mt-0.5" />
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
          <span className="capitalize truncate">{subtitle || 'Clique para expandir'}</span>
          <span className="shrink-0 font-semibold text-[#161918] dark:text-[#F8FAF9]">Abrir</span>
        </div>
      </button>
    );
  }

  return (
    <ParentAreaControlContext.Provider
      value={{
        areaId,
        isEditingSquares,
        resetVersion,
        reportGroupCustomized,
      }}
    >
      <AreaContext.Provider
        value={{
          areaId,
          isEditingSquares,
          orderedSquareIds,
          draggedSquareId,
          setDraggedSquareId,
          moveSquare,
          reorderSquare,
          getSquareHeightId,
          setSquareHeightId,
          getSquareSpan,
          setSquareSpan,
        }}
      >
        <section
          ref={sectionRef}
          className={`col-span-full rounded-xl border-2 bg-[#FFFFFF] dark:bg-[#1D2220] flex flex-col overflow-hidden transition-[border-color,box-shadow] ${
            isDraggingArea
              ? 'border-[#161918] dark:border-[#10B981]/70 shadow-md ring-2 ring-[#161918]/15'
              : 'border-[#161918]/25'
          } ${activeStep ? activeStep.className : ''}`}
        >
          <div
            onClick={() => setIsAreaExpanded(false)}
            title="Clique para recolher esta sessão"
            className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] px-3.5 py-2 sm:px-4 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              {icon && (
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#161918]/10 dark:bg-[#262B29] text-[#161918] dark:text-[#F8FAF9]">
                  {icon}
                </div>
              )}
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] leading-tight truncate">
                  {title}
                </h3>
                {subtitle && (
                  <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] capitalize truncate">{subtitle}</p>
                )}
              </div>
            </div>

            <div
              onClick={(e) => e.stopPropagation()}
              className="flex flex-wrap items-center gap-2 cursor-default"
            >
              <div
                className="inline-flex items-center rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-0.5 text-[10px]"
                aria-label={`Ajustar altura da área ${title}`}
              >
                <button
                  type="button"
                  onClick={() => handleAreaStep(-1)}
                  disabled={activeStepIdx === 0}
                  title="Diminuir altura da área"
                  aria-label="Diminuir altura da área"
                  className="rounded p-0.5 text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#FFFFFF] dark:hover:bg-[#262B29] hover:text-[#161918] dark:hover:text-[#F8FAF9] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setHeightId('auto')}
                  title={
                    activeStep
                      ? 'Voltar para altura automática da área'
                      : 'Altura da área automática (use -/+ ou arraste a barra inferior)'
                  }
                  className="px-1.5 py-0.5 font-mono-num font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:text-[#161918] dark:hover:text-[#F8FAF9] cursor-pointer inline-flex items-center gap-1"
                >
                  <span>{activeStep ? activeStep.label : 'Auto'}</span>
                  {activeStep && <RotateCcw className="h-2.5 w-2.5 text-[#747E7A] dark:text-[#747E7A]" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleAreaStep(1)}
                  disabled={activeStepIdx === AREA_HEIGHT_STEPS.length - 1}
                  title="Aumentar altura da área"
                  aria-label="Aumentar altura da área"
                  className="rounded p-0.5 text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#FFFFFF] dark:hover:bg-[#262B29] hover:text-[#161918] dark:hover:text-[#F8FAF9] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>

              {canOrganize && (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setIsEditingSquares((prev) => !prev)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition cursor-pointer ${
                      isEditingSquares
                        ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                        : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:border-[#161918] dark:hover:border-[#10B981] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                    }`}
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    <span>{isEditingSquares ? 'Concluir' : 'Organizar'}</span>
                  </button>
                  {isEditingSquares && hasCustomSquares && (
                    <button
                      type="button"
                      onClick={handleResetSquares}
                      title="Restaurar ordem e tamanho padrão dos quadrados desta área"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1 text-[10px] font-semibold text-[#4B5450] dark:text-[#BCC7C2] hover:border-[#BCC7C2] dark:hover:border-[#4B5450] hover:text-[#161918] dark:hover:text-[#F8FAF9] cursor-pointer"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      <span>Resetar</span>
                    </button>
                  )}
                </div>
              )}

              {headerAction}

              <button
                type="button"
                onClick={() => setIsAreaExpanded(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer shrink-0"
              >
                <span>Recolher</span>
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-3.5 flex flex-col">
            {typeof children === 'function' ? children(orderedSquareIds) : children}
          </div>

          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label={`Arrastar para alterar a altura da área ${title}`}
            title="Arraste para cima ou para baixo para alterar a altura da área"
            onPointerDown={handleAreaDragStart}
            className="shrink-0 h-2.5 cursor-ns-resize flex items-center justify-center border-t border-[#EEF2F0] dark:border-[#262B29] bg-[#F8FAF9]/70 dark:bg-[#262B29]/70 hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] transition select-none touch-none group"
          >
            <span className="h-0.5 w-8 rounded-full bg-slate-300 group-hover:bg-[#161918]/60 dark:group-hover:bg-[#10B981]/60 transition" />
          </div>
        </section>
      </AreaContext.Provider>
    </ParentAreaControlContext.Provider>
  );
};

interface ResizableSquareGroupProps {
  groupId: string;
  defaultSquareIds: string[];
  children: (orderedSquareIds: string[]) => React.ReactNode;
}

export const ResizableSquareGroup: React.FC<ResizableSquareGroupProps> = ({
  groupId,
  defaultSquareIds,
  children,
}) => {
  const parentCtx = useContext(ParentAreaControlContext);
  const storageKeyId = parentCtx ? `${parentCtx.areaId}__${groupId}` : groupId;
  const [draggedSquareId, setDraggedSquareId] = useState<string | null>(null);
  const [squaresLayout, setSquaresLayout] = useState<StoredAreaSquaresLayout>(() =>
    readStoredSquaresLayout(storageKeyId),
  );
  const lastResetVersionRef = useRef<number>(parentCtx?.resetVersion ?? 0);

  useEffect(() => {
    writeStoredSquaresLayout(storageKeyId, squaresLayout);
  }, [storageKeyId, squaresLayout]);

  useEffect(() => {
    if (!parentCtx) return;
    if (parentCtx.resetVersion !== lastResetVersionRef.current) {
      lastResetVersionRef.current = parentCtx.resetVersion;
      setSquaresLayout({});
    }
  }, [parentCtx]);

  const hasCustom =
    Boolean(squaresLayout.order && squaresLayout.order.join('|') !== defaultSquareIds.join('|')) ||
    Boolean(squaresLayout.heights && Object.keys(squaresLayout.heights).length > 0) ||
    Boolean(squaresLayout.spans && Object.keys(squaresLayout.spans).length > 0);

  useEffect(() => {
    parentCtx?.reportGroupCustomized(groupId, hasCustom);
  }, [parentCtx, groupId, hasCustom]);

  const orderedSquareIds = reconcileOrder(defaultSquareIds, squaresLayout.order);

  const moveSquare = useCallback(
    (squareId: string, delta: -1 | 1) => {
      setSquaresLayout((prev) => {
        const currentOrder = reconcileOrder(defaultSquareIds, prev.order);
        const idx = currentOrder.indexOf(squareId);
        const targetIdx = idx + delta;
        if (idx === -1 || targetIdx < 0 || targetIdx >= currentOrder.length) return prev;
        const nextOrder = [...currentOrder];
        const [moved] = nextOrder.splice(idx, 1);
        nextOrder.splice(targetIdx, 0, moved);
        return { ...prev, order: nextOrder };
      });
    },
    [defaultSquareIds],
  );

  const reorderSquare = useCallback(
    (fromId: string, toId: string) => {
      if (fromId === toId) return;
      setSquaresLayout((prev) => {
        const currentOrder = reconcileOrder(defaultSquareIds, prev.order);
        const fromIdx = currentOrder.indexOf(fromId);
        const toIdx = currentOrder.indexOf(toId);
        if (fromIdx === -1 || toIdx === -1) return prev;
        const nextOrder = [...currentOrder];
        const [moved] = nextOrder.splice(fromIdx, 1);
        nextOrder.splice(toIdx, 0, moved);
        return { ...prev, order: nextOrder };
      });
    },
    [defaultSquareIds],
  );

  const getSquareHeightId = useCallback(
    (squareId: string) => {
      const saved = squaresLayout.heights?.[squareId];
      if (saved && SQUARE_HEIGHT_STEPS.some((s) => s.id === saved)) return saved;
      return 'auto';
    },
    [squaresLayout.heights],
  );

  const setSquareHeightId = useCallback((squareId: string, nextHeightId: string) => {
    setSquaresLayout((prev) => {
      const nextHeights = { ...(prev.heights ?? {}) };
      if (nextHeightId === 'auto') {
        delete nextHeights[squareId];
      } else {
        nextHeights[squareId] = nextHeightId;
      }
      return { ...prev, heights: nextHeights };
    });
  }, []);

  const getSquareSpan = useCallback(
    (squareId: string): SquareSpan => {
      const saved = squaresLayout.spans?.[squareId];
      if (saved === 2 || saved === 3) return saved;
      return 1;
    },
    [squaresLayout.spans],
  );

  const setSquareSpan = useCallback((squareId: string, span: SquareSpan) => {
    setSquaresLayout((prev) => {
      const nextSpans = { ...(prev.spans ?? {}) };
      if (span === 1) {
        delete nextSpans[squareId];
      } else {
        nextSpans[squareId] = span;
      }
      return { ...prev, spans: nextSpans };
    });
  }, []);

  return (
    <AreaContext.Provider
      value={{
        areaId: storageKeyId,
        isEditingSquares: parentCtx?.isEditingSquares ?? false,
        orderedSquareIds,
        draggedSquareId,
        setDraggedSquareId,
        moveSquare,
        reorderSquare,
        getSquareHeightId,
        setSquareHeightId,
        getSquareSpan,
        setSquareSpan,
      }}
    >
      {children(orderedSquareIds)}
    </AreaContext.Provider>
  );
};

interface ResizableAreaSquareProps {
  squareId: string;
  compact?: boolean;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  collapsedClassName?: string;
  expandedClassName?: string;
  children: React.ReactNode;
}

export const ResizableAreaSquare: React.FC<ResizableAreaSquareProps> = ({
  squareId,
  compact = false,
  isExpanded = false,
  onToggleExpand,
  collapsedClassName = '',
  expandedClassName = '',
  children,
}) => {
  const ctx = useContext(AreaContext);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [isDraggingHeight, setIsDraggingHeight] = useState(false);
  const [isDragTarget, setIsDragTarget] = useState(false);

  const isEditing = ctx?.isEditingSquares ?? false;
  const heightId = ctx?.getSquareHeightId(squareId) ?? 'auto';
  const span: SquareSpan = ctx?.getSquareSpan(squareId) ?? 1;
  const orderIndex = ctx ? ctx.orderedSquareIds.indexOf(squareId) : -1;
  const totalCount = ctx ? ctx.orderedSquareIds.length : 0;

  const activeStepIdx = SQUARE_HEIGHT_STEPS.findIndex((s) => s.id === heightId);
  const activeStep = activeStepIdx >= 0 ? SQUARE_HEIGHT_STEPS[activeStepIdx] : null;

  if (isExpanded) {
    return (
      <div
        onClick={onToggleExpand}
        className={`col-span-full cursor-pointer ${expandedClassName}`}
      >
        {children}
      </div>
    );
  }

  const spanClass =
    span === 3
      ? 'col-span-2 sm:col-span-3'
      : span === 2
        ? 'col-span-2'
        : 'col-span-1';

  const handleHeightStep = (delta: -1 | 1) => {
    if (!ctx) return;
    if (activeStepIdx === -1) {
      const currentPx = cardRef.current?.getBoundingClientRect().height ?? 96;
      const baseIdx = findClosestStepIndex(SQUARE_HEIGHT_STEPS, currentPx);
      const nextIdx = Math.min(SQUARE_HEIGHT_STEPS.length - 1, Math.max(0, baseIdx + delta));
      ctx.setSquareHeightId(squareId, SQUARE_HEIGHT_STEPS[nextIdx].id);
      return;
    }
    const nextIdx = Math.min(SQUARE_HEIGHT_STEPS.length - 1, Math.max(0, activeStepIdx + delta));
    ctx.setSquareHeightId(squareId, SQUARE_HEIGHT_STEPS[nextIdx].id);
  };

  const handleHeightDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!ctx) return;
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const startHeight = cardRef.current?.getBoundingClientRect().height ?? 96;
    setIsDraggingHeight(true);

    const onPointerMove = (moveEvt: PointerEvent) => {
      const nextPx = startHeight + (moveEvt.clientY - startY);
      const nextIdx = findClosestStepIndex(SQUARE_HEIGHT_STEPS, nextPx);
      ctx.setSquareHeightId(squareId, SQUARE_HEIGHT_STEPS[nextIdx].id);
    };

    const onPointerUp = () => {
      setIsDraggingHeight(false);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  return (
    <div
      ref={cardRef}
      role={isEditing ? undefined : 'button'}
      tabIndex={isEditing ? undefined : 0}
      draggable={!isDraggingHeight}
      onDragStart={(e) => {
        if (!ctx || isDraggingHeight) return;
        ctx.setDraggedSquareId(squareId);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', squareId);
      }}
      onDragEnd={() => {
        setIsDragTarget(false);
        ctx?.setDraggedSquareId(null);
      }}
      onDragOver={(e) => {
        if (!ctx || !ctx.draggedSquareId || ctx.draggedSquareId === squareId) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setIsDragTarget(true);
      }}
      onDragLeave={() => setIsDragTarget(false)}
      onDrop={(e) => {
        if (!ctx) return;
        e.preventDefault();
        setIsDragTarget(false);
        const fromId = ctx.draggedSquareId || e.dataTransfer.getData('text/plain');
        if (fromId && fromId !== squareId) {
          ctx.reorderSquare(fromId, squareId);
        }
        ctx.setDraggedSquareId(null);
      }}
      onClick={() => {
        if (!isEditing && !isDraggingHeight && onToggleExpand) {
          onToggleExpand();
        }
      }}
      onKeyDown={(e) => {
        if (isEditing || !onToggleExpand) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onToggleExpand();
        }
      }}
      className={`${spanClass} ${
        activeStep ? activeStep.className : compact ? 'min-h-[70px]' : 'min-h-[88px]'
      } relative flex flex-col justify-between overflow-hidden rounded-xl border transition ${
        isDragTarget
          ? 'ring-2 ring-[#10B981] border-[#161918] dark:border-[#10B981]/70'
          : isDraggingHeight
            ? 'ring-2 ring-[#161918]/25 border-[#161918] dark:border-[#10B981]/70'
            : ''
      } ${isEditing ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer touch-pan-y'} ${collapsedClassName}`}
    >
      {isEditing && ctx && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="shrink-0 flex flex-wrap items-center justify-between gap-1 border-b border-[#E2E7E4]/75 dark:border-[#262B29] bg-white/90 px-2 py-1 text-[10px]"
        >
          <div className="inline-flex items-center gap-0.5">
            <GripVertical className="h-3 w-3 text-[#747E7A] dark:text-[#747E7A]" />
            <button
              type="button"
              disabled={orderIndex <= 0}
              onClick={() => ctx.moveSquare(squareId, -1)}
              title="Mover quadrado para trás"
              aria-label="Mover quadrado para trás"
              className="rounded p-0.5 text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#161918] dark:hover:text-[#F8FAF9] disabled:opacity-30 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={orderIndex === -1 || orderIndex >= totalCount - 1}
              onClick={() => ctx.moveSquare(squareId, 1)}
              title="Mover quadrado para frente"
              aria-label="Mover quadrado para frente"
              className="rounded p-0.5 text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] hover:text-[#161918] dark:hover:text-[#F8FAF9] disabled:opacity-30 cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="inline-flex items-center gap-0.5 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-0.5">
            {([1, 2, 3] as const).map((colOpt) => (
              <button
                key={colOpt}
                type="button"
                onClick={() => ctx.setSquareSpan(squareId, colOpt)}
                title={`Largura ${colOpt} coluna(s)`}
                className={`rounded px-1 font-mono-num font-bold cursor-pointer ${
                  span === colOpt
                    ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                    : 'text-[#4B5450] dark:text-[#BCC7C2] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                }`}
              >
                {colOpt}x
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-0.5 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-0.5">
            <button
              type="button"
              disabled={activeStepIdx === 0}
              onClick={() => handleHeightStep(-1)}
              title="Diminuir altura do quadrado"
              aria-label="Diminuir altura do quadrado"
              className="rounded p-0.5 text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#FFFFFF] dark:hover:bg-[#262B29] hover:text-[#161918] dark:hover:text-[#F8FAF9] disabled:opacity-30 cursor-pointer"
            >
              <Minus className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => ctx.setSquareHeightId(squareId, 'auto')}
              title="Altura automática do quadrado"
              className="px-1 font-mono-num font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:text-[#161918] dark:hover:text-[#F8FAF9] cursor-pointer"
            >
              {activeStep ? activeStep.label : 'Auto'}
            </button>
            <button
              type="button"
              disabled={activeStepIdx === SQUARE_HEIGHT_STEPS.length - 1}
              onClick={() => handleHeightStep(1)}
              title="Aumentar altura do quadrado"
              aria-label="Aumentar altura do quadrado"
              className="rounded p-0.5 text-[#4B5450] dark:text-[#BCC7C2] hover:bg-[#FFFFFF] dark:hover:bg-[#262B29] hover:text-[#161918] dark:hover:text-[#F8FAF9] disabled:opacity-30 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      <div
        className={`flex-1 min-h-0 flex flex-col justify-between ${
          compact ? 'gap-1 p-2.5' : 'gap-1.5 p-3'
        }`}
      >
        {children}
      </div>

      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Arrastar para alterar a altura do quadrado"
        title="Arraste para alterar a altura deste quadrado"
        onPointerDown={handleHeightDragStart}
        onClick={(e) => e.stopPropagation()}
        className="shrink-0 h-2 cursor-ns-resize flex items-center justify-center hover:bg-black/5 transition select-none touch-none group"
      >
        <span className="h-0.5 w-6 rounded-full bg-slate-300/80 group-hover:bg-[#161918]/60 dark:group-hover:bg-[#10B981]/60 transition" />
      </div>
    </div>
  );
};
