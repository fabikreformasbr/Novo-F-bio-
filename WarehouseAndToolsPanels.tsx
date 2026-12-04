import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Edit3,
  ExternalLink,
  FileText,
  Filter,
  FolderPlus,
  GripVertical,
  Hammer,
  History,
  Layers,
  Lock,
  MessageCircle,
  Package,
  PenTool,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  SUPPORT_WHATSAPP_NUMBER,
  formatCurrencyBRL,
  formatDateBR,
  toWhatsappBusinessHref,
} from '../constants';
import type {
  Appointment,
  EmployeeMaterialNote,
  Inspection,
  InspectionSignature,
  Invoice,
  MaterialCatalogItem,
  MaterialExpense,
  MaterialFinancialDecision,
  ServiceRequest,
  ServiceRequestMedia,
  ToolCatalogItem,
  ToolFinancialDecision,
  ToolItemKind,
  ToolNote,
  UserPublic,
  UserRole,
} from '../types';
import { DigitalSignaturePad } from './DigitalSignaturePad';
import { LiveCameraModal } from './LiveCameraModal';
import { RequestMediaLightbox, RequestMediaThumb } from './MediaViewer';
import { compressImageToDataUrl } from '../utils/imageCompressor';
import {
  getMaterialNoteFinancialValue,
  getToolNoteFinancialValue,
} from './StaffFinancePanel';

const DEFAULT_TOOL_CATEGORIES = [
  'Geral',
  'Ferramentas Elétricas',
  'Elétrica',
  'Hidráulica',
  'Climatização',
  'Medição & Nível',
  'Pintura',
];

function formatDateTimeShort(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return formatDateBR(iso);
  return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

export function renderStaffSignatureCard(
  sig?: InspectionSignature | null,
  label?: string,
  emptyLabel?: string,
) {
  if (!sig) {
    return (
      <div className="rounded-lg border border-dashed border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-2.5">
        {label && (
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#5C6561] dark:text-[#9CA6A1] mb-1">
            {label}
          </p>
        )}
        <p className="text-[11px] text-[#747E7A] dark:text-[#747E7A] italic">
          {emptyLabel || 'Aguardando assinatura'}
        </p>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-2.5">
      {label && (
        <p className="text-[10px] font-bold uppercase tracking-wide text-[#5C6561] dark:text-[#9CA6A1] mb-1">
          {label}
        </p>
      )}
      {sig.mode === 'draw' ? (
        <img
          src={sig.data}
          alt={sig.signerName}
          className="h-11 w-auto max-w-full object-contain rounded border border-[#EEF2F0] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-2"
        />
      ) : (
        <p className="font-display italic text-sm text-[#161918] dark:text-[#F8FAF9] rounded border border-[#EEF2F0] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-2.5 py-1">
          {sig.data}
        </p>
      )}
      <p className="mt-1 text-[10px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
        {sig.signerName} · {formatDateTimeShort(sig.signedAt)}
      </p>
    </div>
  );
}

export function computeToolAvailabilityMap(
  toolCatalog: ToolCatalogItem[],
  toolNotes: ToolNote[],
): Map<
  string,
  {
    total: number;
    inUse: number;
    available: number;
    holders: Array<{ employeeName: string; quantity: number; status: string }>;
  }
> {
  const holdersByTool = new Map<
    string,
    Array<{ employeeName: string; quantity: number; status: string }>
  >();

  for (const note of toolNotes) {
    if (
      note.status === 'Devolvida ao Almoxarifado' ||
      note.status === 'Consumo Descartável (Sem Devolução)' ||
      note.status === 'Cancelada pelo Admin' ||
      note.financialDecision === 'cancelled'
    ) {
      continue;
    }
    const isPendingInitial = note.status === 'Aguardando Assinatura (Retirada)';
    for (const item of note.items) {
      if (!isPendingInitial && item.itemKind === 'descartavel') {
        continue;
      }
      const list = holdersByTool.get(item.toolId) ?? [];
      list.push({
        employeeName: note.employeeName,
        quantity: item.quantity,
        status: note.status,
      });
      holdersByTool.set(item.toolId, list);
    }
  }

  const result = new Map<
    string,
    {
      total: number;
      inUse: number;
      available: number;
      holders: Array<{ employeeName: string; quantity: number; status: string }>;
    }
  >();
  for (const tool of toolCatalog) {
    const holders = holdersByTool.get(tool.id) ?? [];
    const inUse = holders.reduce((acc, h) => acc + h.quantity, 0);
    result.set(tool.id, {
      total: tool.quantity,
      inUse,
      available: Math.max(0, tool.quantity - inUse),
      holders,
    });
  }
  return result;
}

// ============================================================================
// 1. HELPER EXPORTADO / LEGADO (UNIFICADO EM GenerateNotesPanel ABAIXO)
// ============================================================================

// ============================================================================
// 3. FERRAMENTAS & DESCARTÁVEIS: CATÁLOGOS + POSSE + NOTAS (PEGOU / DEVOLVEU)
// ============================================================================

interface ToolsManagementPanelProps {
  userRole: UserRole;
  currentUser: UserPublic;
  employees: UserPublic[];
  toolCatalog: ToolCatalogItem[];
  toolCategories?: string[];
  toolNotes: ToolNote[];
  panelScope?: 'full' | 'catalog-and-possession' | 'checkout-only';
  preselectedToolId?: string | null;
  onClearPreselectedTool?: () => void;
  onStartToolNote?: (toolId?: string) => void;
  onRefresh: () => Promise<void>;
}

export const ToolsManagementPanel: React.FC<ToolsManagementPanelProps> = ({
  userRole,
  currentUser,
  employees,
  toolCatalog,
  toolCategories,
  toolNotes,
  panelScope = 'catalog-and-possession',
  preselectedToolId,
  onClearPreselectedTool,
  onStartToolNote,
  onRefresh,
}) => {
  const isAdmin = userRole === 'admin';
  const categories = useMemo(() => {
    const base =
      toolCategories && toolCategories.length > 0 ? toolCategories : DEFAULT_TOOL_CATEGORIES;
    const fromItems = toolCatalog.map((t) => t.category).filter(Boolean);
    return Array.from(new Set([...base, ...fromItems]));
  }, [toolCategories, toolCatalog]);

  const availabilityMap = useMemo(
    () => computeToolAvailabilityMap(toolCatalog, toolNotes),
    [toolCatalog, toolNotes],
  );

  const [viewMode, setViewMode] = useState<'checkout' | 'possession' | 'catalog'>(() => {
    if (panelScope === 'checkout-only') return 'checkout';
    if (panelScope === 'catalog-and-possession') return 'catalog';
    return preselectedToolId ? 'checkout' : isAdmin ? 'catalog' : 'checkout';
  });

  useEffect(() => {
    if (panelScope === 'checkout-only') {
      setViewMode('checkout');
    } else if (panelScope === 'catalog-and-possession' && viewMode === 'checkout') {
      setViewMode('catalog');
    }
  }, [panelScope, viewMode]);

  // Admin CRUD de Ferramentas + Catálogos
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('Todas');
  const [groupByCatalog, setGroupByCatalog] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState('');

  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);
  const [renamingCategory, setRenamingCategory] = useState<string | null>(null);
  const [renameCategoryValue, setRenameCategoryValue] = useState('');

  const [showAddTool, setShowAddTool] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUnit, setNewUnit] = useState('un');
  const [newQuantity, setNewQuantity] = useState('1');
  const [newPrice, setNewPrice] = useState('');
  const [newPatrimony, setNewPatrimony] = useState('');
  const [newCategory, setNewCategory] = useState<string>('Geral');
  const [savingTool, setSavingTool] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editUnit, setEditUnit] = useState('un');
  const [editQuantity, setEditQuantity] = useState('1');
  const [editPrice, setEditPrice] = useState('');
  const [editPatrimony, setEditPatrimony] = useState('');
  const [editCategory, setEditCategory] = useState('Geral');
  const [savingEdit, setSavingEdit] = useState(false);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);

  // Nota de Retirada de Ferramentas / Descartáveis ("Pegou")
  const [checkoutSearch, setCheckoutSearch] = useState('');
  const [checkoutCatFilter, setCheckoutCatFilter] = useState<string>('Todas');
  const [checkoutEmployeeId, setCheckoutEmployeeId] = useState(
    currentUser.role === 'employee' ? currentUser.id : employees[0]?.id ?? '',
  );
  const [checkoutNotes, setCheckoutNotes] = useState('');
  const [draftToolItems, setDraftToolItems] = useState<
    Array<{
      toolId: string;
      name: string;
      unit: string;
      quantity: number;
      maxAvail: number;
      itemKind: ToolItemKind;
      patrimonyCode?: string;
    }>
  >(() => {
    if (preselectedToolId) {
      const t = toolCatalog.find((x) => x.id === preselectedToolId);
      const av = t ? availabilityMap.get(t.id)?.available ?? t.quantity : 0;
      if (t && av > 0) {
        return [
          {
            toolId: t.id,
            name: t.name,
            unit: t.unit,
            quantity: 1,
            maxAvail: av,
            itemKind: t.itemKind ?? 'retornavel',
            patrimonyCode: t.patrimonyCode,
          },
        ];
      }
    }
    return [];
  });
  const [showCheckoutSignPad, setShowCheckoutSignPad] = useState(false);

  useEffect(() => {
    if (!preselectedToolId) return;
    const t = toolCatalog.find((x) => x.id === preselectedToolId);
    const av = t ? availabilityMap.get(t.id)?.available ?? t.quantity : 0;
    if (t && av > 0) {
      setDraftToolItems((prev) => {
        if (prev.some((d) => d.toolId === t.id)) return prev;
        return [
          ...prev,
          {
            toolId: t.id,
            name: t.name,
            unit: t.unit,
            quantity: 1,
            maxAvail: av,
            itemKind: t.itemKind ?? 'retornavel',
            patrimonyCode: t.patrimonyCode,
          },
        ];
      });
    }
    onClearPreselectedTool?.();
  }, [preselectedToolId, toolCatalog, availabilityMap, onClearPreselectedTool]);

  // Assinaturas em notas abertas
  const [activeAction, setActiveAction] = useState<{
    type: 'sign-checkout' | 'return';
    noteId: string;
  } | null>(null);
  const [returnNotesText, setReturnNotesText] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [expandedToolCatalogIds, setExpandedToolCatalogIds] = useState<Set<string>>(() => new Set());
  const [expandedPossessionEmpIds, setExpandedPossessionEmpIds] = useState<Set<string>>(() => new Set());
  const [expandedToolNoteIds, setExpandedToolNoteIds] = useState<Set<string>>(() => new Set());

  const toggleToolCatalogId = (id: string) => {
    setExpandedToolCatalogIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const togglePossessionEmpId = (id: string) => {
    setExpandedPossessionEmpIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleToolNoteId = (id: string) => {
    setExpandedToolNoteIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredToolCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return toolCatalog.filter((item) => {
      if (
        selectedCategoryFilter !== 'Todas' &&
        item.category !== selectedCategoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.patrimonyCode ?? '').toLowerCase().includes(q)
      );
    });
  }, [toolCatalog, selectedCategoryFilter, searchQuery]);

  const groupedByCatalog = useMemo(() => {
    const groups = new Map<string, ToolCatalogItem[]>();
    for (const item of filteredToolCatalog) {
      const cat = item.category || 'Geral';
      const arr = groups.get(cat) ?? [];
      arr.push(item);
      groups.set(cat, arr);
    }
    return Array.from(groups.entries());
  }, [filteredToolCatalog]);

  const filteredCheckoutTools = useMemo(() => {
    const q = checkoutSearch.trim().toLowerCase();
    return toolCatalog.filter((t) => {
      if (checkoutCatFilter !== 'Todas' && t.category !== checkoutCatFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        (t.patrimonyCode ?? '').toLowerCase().includes(q)
      );
    });
  }, [toolCatalog, checkoutCatFilter, checkoutSearch]);

  const activeToolNotes = useMemo(
    () =>
      toolNotes.filter(
        (n) =>
          n.status !== 'Devolvida ao Almoxarifado' &&
          n.status !== 'Consumo Descartável (Sem Devolução)',
      ),
    [toolNotes],
  );

  const possessionByEmployee = useMemo(() => {
    const map = new Map<
      string,
      {
        employeeName: string;
        notes: ToolNote[];
        totalUnits: number;
      }
    >();
    for (const note of activeToolNotes) {
      const cur = map.get(note.employeeId) ?? {
        employeeName: note.employeeName,
        notes: [],
        totalUnits: 0,
      };
      cur.notes.push(note);
      cur.totalUnits += note.items
        .filter((i) => i.itemKind !== 'descartavel' || note.status === 'Aguardando Assinatura (Retirada)')
        .reduce((s, i) => s + i.quantity, 0);
      map.set(note.employeeId, cur);
    }
    return Array.from(map.entries()).map(([employeeId, v]) => ({
      employeeId,
      ...v,
    }));
  }, [activeToolNotes]);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    setError(null);
    setSavingCategory(true);
    try {
      await apiFetch('/api/admin/tool-categories', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed }),
      });
      setNewCategoryName('');
      setNewCategory(trimmed);
      setShowAddCategory(false);
      await onRefresh();
      setFeedback(`Catálogo / Categoria "${trimmed}" adicionado nas ferramentas!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao adicionar categoria.');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleRenameCategory = async (oldName: string) => {
    const trimmed = renameCategoryValue.trim();
    if (!trimmed || trimmed === oldName) {
      setRenamingCategory(null);
      return;
    }
    setError(null);
    try {
      await apiFetch(`/api/admin/tool-categories/${encodeURIComponent(oldName)}`, {
        method: 'PUT',
        body: JSON.stringify({ newName: trimmed }),
      });
      if (selectedCategoryFilter === oldName) setSelectedCategoryFilter(trimmed);
      if (checkoutCatFilter === oldName) setCheckoutCatFilter(trimmed);
      setRenamingCategory(null);
      await onRefresh();
      setFeedback(`Catálogo "${oldName}" alterado para "${trimmed}"!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao renomear catálogo.');
    }
  };

  const handleDeleteCategory = async (catName: string) => {
    setError(null);
    try {
      await apiFetch(`/api/admin/tool-categories/${encodeURIComponent(catName)}`, {
        method: 'DELETE',
      });
      if (selectedCategoryFilter === catName) setSelectedCategoryFilter('Todas');
      await onRefresh();
      setFeedback(`Catálogo "${catName}" removido; eventuais itens foram movidos para Geral.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir categoria.');
    }
  };

  const handleAddTool = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavingTool(true);
    try {
      await apiFetch('/api/admin/tool-catalog', {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          unit: newUnit,
          quantity: Number(newQuantity) || 1,
          unitPrice: Number(newPrice),
          patrimonyCode: newPatrimony || undefined,
          category: newCategory,
          itemKind: 'retornavel',
        }),
      });
      setNewName('');
      setNewQuantity('1');
      setNewPrice('');
      setNewPatrimony('');
      setShowAddTool(false);
      await onRefresh();
      setFeedback('Ferramenta adicionada ao almoxarifado!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar item.');
    } finally {
      setSavingTool(false);
    }
  };

  const handleStartEdit = (tool: ToolCatalogItem) => {
    setEditingId(tool.id);
    setEditName(tool.name);
    setEditUnit(tool.unit);
    setEditQuantity(String(tool.quantity));
    setEditPrice(String(tool.unitPrice));
    setEditPatrimony(tool.patrimonyCode ?? '');
    setEditCategory(tool.category);
  };

  const handleSaveEdit = async (id: string) => {
    setError(null);
    setSavingEdit(true);
    try {
      await apiFetch(`/api/admin/tool-catalog/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editName,
          unit: editUnit,
          quantity: Number(editQuantity),
          unitPrice: Number(editPrice),
          patrimonyCode: editPatrimony,
          category: editCategory,
          itemKind: 'retornavel',
        }),
      });
      setEditingId(null);
      await onRefresh();
      setFeedback('Ferramenta atualizada com sucesso!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar ferramenta.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteTool = async (id: string) => {
    setError(null);
    try {
      await apiFetch(`/api/admin/tool-catalog/${id}`, { method: 'DELETE' });
      await onRefresh();
      setFeedback('Item excluído do catálogo de ferramentas.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir item.');
    }
  };

  const persistToolOrder = async (
    orderedIds: string[],
    moveMeta?: { moveItemId: string; newCategory: string },
  ) => {
    setError(null);
    setReordering(true);
    try {
      await apiFetch('/api/admin/tool-catalog/reorder', {
        method: 'PUT',
        body: JSON.stringify({
          orderedIds,
          ...(moveMeta ?? {}),
        }),
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao reordenar itens.');
    } finally {
      setReordering(false);
    }
  };

  const handleMoveStep = async (itemId: string, direction: 'up' | 'down') => {
    const visibleIds = filteredToolCatalog.map((t) => t.id);
    const visIdx = visibleIds.indexOf(itemId);
    if (visIdx === -1) return;
    const targetVisIdx = direction === 'up' ? visIdx - 1 : visIdx + 1;
    if (targetVisIdx < 0 || targetVisIdx >= visibleIds.length) return;
    const fullIds = toolCatalog.map((t) => t.id);
    const fromFull = fullIds.indexOf(itemId);
    const toFull = fullIds.indexOf(visibleIds[targetVisIdx]);
    if (fromFull === -1 || toFull === -1) return;
    const next = [...fullIds];
    next.splice(fromFull, 1);
    next.splice(toFull, 0, itemId);
    await persistToolOrder(next);
  };

  const handleDropOnTool = async (targetId: string) => {
    if (!draggingId || draggingId === targetId) {
      setDraggingId(null);
      return;
    }
    const fullIds = toolCatalog.map((t) => t.id);
    const fromIdx = fullIds.indexOf(draggingId);
    const toIdx = fullIds.indexOf(targetId);
    setDraggingId(null);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...fullIds];
    next.splice(fromIdx, 1);
    next.splice(toIdx, 0, draggingId);
    const draggedItem = toolCatalog.find((t) => t.id === draggingId);
    const targetItem = toolCatalog.find((t) => t.id === targetId);
    const moveMeta =
      draggedItem && targetItem && draggedItem.category !== targetItem.category
        ? { moveItemId: draggedItem.id, newCategory: targetItem.category }
        : undefined;
    await persistToolOrder(next, moveMeta);
  };

  const handleAddDraftTool = (tool: ToolCatalogItem) => {
    const avail = availabilityMap.get(tool.id)?.available ?? tool.quantity;
    if (avail <= 0) return;
    setDraftToolItems((prev) => {
      const existing = prev.find((d) => d.toolId === tool.id);
      if (existing) {
        return prev.map((d) =>
          d.toolId === tool.id
            ? { ...d, quantity: Math.min(avail, d.quantity + 1), maxAvail: avail }
            : d,
        );
      }
      return [
        ...prev,
        {
          toolId: tool.id,
          name: tool.name,
          unit: tool.unit,
          quantity: 1,
          maxAvail: avail,
          itemKind: tool.itemKind ?? 'retornavel',
          patrimonyCode: tool.patrimonyCode,
        },
      ];
    });
    onClearPreselectedTool?.();
  };

  const handleConfirmCreateToolNote = async (sig: InspectionSignature) => {
    setError(null);
    setSubmitting(true);
    try {
      const created = await apiFetch<ToolNote>('/api/tool-notes', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: isAdmin ? checkoutEmployeeId : currentUser.id,
          items: draftToolItems.map((d) => ({ toolId: d.toolId, quantity: d.quantity })),
          notes: checkoutNotes || undefined,
          signature: sig,
        }),
      });
      setDraftToolItems([]);
      setCheckoutNotes('');
      setShowCheckoutSignPad(false);
      await onRefresh();
      setFeedback(
        `Nota de Ferramentas ${created.noteNumber} emitida! (${created.status})`,
      );
      if (panelScope !== 'checkout-only') {
        setViewMode('possession');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao emitir nota de ferramentas.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteToolAction = async (sig: InspectionSignature) => {
    if (!activeAction) return;
    setError(null);
    setSubmitting(true);
    try {
      if (activeAction.type === 'sign-checkout') {
        const res = await apiFetch<ToolNote>(
          `/api/tool-notes/${activeAction.noteId}/sign-checkout`,
          {
            method: 'POST',
            body: JSON.stringify({ signature: sig }),
          },
        );
        setFeedback(`Retirada confirmada na nota ${res.noteNumber}! (${res.status})`);
      } else {
        const res = await apiFetch<ToolNote>(
          `/api/tool-notes/${activeAction.noteId}/return`,
          {
            method: 'POST',
            body: JSON.stringify({
              signature: sig,
              returnNotes: returnNotesText || undefined,
            }),
          },
        );
        setFeedback(`Devolução registrada na nota ${res.noteNumber}! (${res.status})`);
      }
      setActiveAction(null);
      setReturnNotesText('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao assinar nota de ferramentas.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelDraftToolNote = async (noteId: string) => {
    setError(null);
    try {
      await apiFetch(`/api/tool-notes/${noteId}`, { method: 'DELETE' });
      await onRefresh();
      setFeedback('Nota pendente de retirada cancelada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cancelar nota.');
    }
  };

  const renderToolRow = (tool: ToolCatalogItem, idx: number, totalInList: number) => {
    const av = availabilityMap.get(tool.id);
    const isEditing = editingId === tool.id;
    const isDisposable = tool.itemKind === 'descartavel';
    const isExpanded = isEditing || expandedToolCatalogIds.has(tool.id);
    const availQty = av?.available ?? tool.quantity;

    if (!isExpanded) {
      return (
        <button
          key={tool.id}
          type="button"
          onClick={() => toggleToolCatalogId(tool.id)}
          className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
        >
          <div className="flex items-start justify-between gap-2 w-full">
            <div className="min-w-0">
              <p className="font-bold text-xs text-[#161918] dark:text-[#F8FAF9] truncate">{tool.name}</p>
              <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] truncate mt-0.5">
                {tool.category}
                {tool.patrimonyCode ? ` · ${tool.patrimonyCode}` : ''}
              </p>
            </div>
            <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0 mt-0.5" />
          </div>
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px] font-mono-num w-full">
            <span className={`font-bold ${availQty > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
              {isDisposable
                ? `${availQty} ${tool.unit}`
                : `${availQty}/${tool.quantity} ${tool.unit}`}
            </span>
            {isAdmin && (
              <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                {formatCurrencyBRL(tool.unitPrice)}/{tool.unit}
              </span>
            )}
          </div>
        </button>
      );
    }

    return (
      <div
        key={tool.id}
        draggable={isAdmin && !isEditing}
        onDragStart={() => {
          if (isAdmin) setDraggingId(tool.id);
        }}
        onDragOver={(e) => {
          if (isAdmin) e.preventDefault();
        }}
        onDrop={() => {
          if (isAdmin) void handleDropOnTool(tool.id);
        }}
        onDragEnd={() => setDraggingId(null)}
        className={`col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 sm:p-5 text-sm shadow-sm space-y-3 transition ${
          draggingId === tool.id ? 'bg-amber-50/70 dark:bg-amber-950/40 opacity-60' : ''
        }`}
      >
        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            if (isEditing) setEditingId(null);
            setExpandedToolCatalogIds((prev) => {
              const next = new Set(prev);
              next.delete(tool.id);
              return next;
            });
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              if (isEditing) setEditingId(null);
              setExpandedToolCatalogIds((prev) => {
                const next = new Set(prev);
                next.delete(tool.id);
                return next;
              });
            }
          }}
          className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-bold text-[#161918] dark:text-[#F8FAF9] truncate">{tool.name}</span>
            <span
              className={`text-[11px] font-bold ${
                isDisposable ? 'text-[#5C6561] dark:text-[#9CA6A1]' : 'text-amber-700'
              }`}
            >
              · {isDisposable ? 'Descartável (Sem devolução)' : 'Retornável'}
            </span>
            {tool.patrimonyCode && (
              <span className="text-xs font-mono-num text-[#5C6561] dark:text-[#9CA6A1]">· {tool.patrimonyCode}</span>
            )}
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] shrink-0">
            <ChevronUp className="h-4 w-4" />
            Recolher
          </span>
        </div>

        {isAdmin && isEditing ? (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
            <div className="sm:col-span-4">
              <label className="block text-[10px] font-semibold text-[#5C6561] dark:text-[#9CA6A1]">Nome</label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-0.5 w-full rounded border border-[#D4DDD8] dark:border-[#353D3A] px-2 py-1.5 text-xs"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[10px] font-semibold text-[#5C6561] dark:text-[#9CA6A1]">Catálogo</label>
              <select
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
                className="mt-0.5 w-full rounded border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1.5 text-xs"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-1">
              <label className="block text-[10px] font-semibold text-[#5C6561] dark:text-[#9CA6A1]">Qtd</label>
              <input
                type="number"
                min={1}
                value={editQuantity}
                onChange={(e) => setEditQuantity(e.target.value)}
                className="mt-0.5 w-full rounded border border-[#D4DDD8] dark:border-[#353D3A] px-2 py-1.5 text-xs font-mono-num"
              />
            </div>
            <div className="sm:col-span-1">
              <label className="block text-[10px] font-semibold text-[#5C6561] dark:text-[#9CA6A1]">Unid.</label>
              <input
                type="text"
                value={editUnit}
                onChange={(e) => setEditUnit(e.target.value)}
                className="mt-0.5 w-full rounded border border-[#D4DDD8] dark:border-[#353D3A] px-2 py-1.5 text-xs"
              />
            </div>
            <div className="sm:col-span-1">
              <label className="block text-[10px] font-semibold text-[#5C6561] dark:text-[#9CA6A1]">Valor</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={editPrice}
                onChange={(e) => setEditPrice(e.target.value)}
                className="mt-0.5 w-full rounded border border-[#D4DDD8] dark:border-[#353D3A] px-2 py-1.5 text-xs font-mono-num"
              />
            </div>
            <div className="sm:col-span-2 flex items-center gap-1.5">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => void handleSaveEdit(tool.id)}
                className="rounded bg-[#161918] dark:bg-[#262B29] px-2.5 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                Salvar
              </button>
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="rounded border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1.5 text-xs text-[#4B5450] dark:text-[#BCC7C2] cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {isAdmin && (
                <>
                  <span className="cursor-grab text-[#BCC7C2] dark:text-[#5C6561] hover:text-slate-600 shrink-0">
                    <GripVertical className="h-4 w-4" />
                  </span>
                  <div className="flex flex-col gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0 || reordering}
                      onClick={() => void handleMoveStep(tool.id, 'up')}
                      className="rounded p-0.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-slate-200 dark:hover:bg-[#2D3331] dark:bg-[#2D3331] hover:text-[#161918] dark:hover:text-[#F8FAF9] disabled:opacity-25 cursor-pointer"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === totalInList - 1 || reordering}
                      onClick={() => void handleMoveStep(tool.id, 'down')}
                      className="rounded p-0.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-slate-200 dark:hover:bg-[#2D3331] dark:bg-[#2D3331] hover:text-[#161918] dark:hover:text-[#F8FAF9] disabled:opacity-25 cursor-pointer"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </>
              )}

              <div className="min-w-0">
                <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  {isDisposable ? 'Estoque:' : 'Disponível:'}{' '}
                  <strong
                    className={`font-mono-num ${
                      availQty > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {isDisposable
                      ? `${availQty} ${tool.unit}`
                      : `${availQty}/${tool.quantity} ${tool.unit}`}
                  </strong>
                  {(av?.holders.length ?? 0) > 0 && (
                    <span className="text-amber-800 dark:text-amber-300">
                      {' '}
                      · Com:{' '}
                      {av!.holders
                        .map((h) => `${h.employeeName} (${h.quantity})`)
                        .join(', ')}
                    </span>
                  )}{' '}
                  · Catálogo:{' '}
                  {isAdmin ? (
                    <select
                      value={tool.category}
                      disabled={reordering}
                      onChange={(e) =>
                        void persistToolOrder(
                          toolCatalog.map((t) => t.id),
                          { moveItemId: tool.id, newCategory: e.target.value },
                        )
                      }
                      className="ml-1 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-1.5 py-0.5 text-[11px] font-semibold text-[#161918] dark:text-[#F8FAF9] cursor-pointer"
                    >
                      {categories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <strong className="text-[#161918] dark:text-[#F8FAF9]">{tool.category}</strong>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {isAdmin && (
                <>
                  <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                    {formatCurrencyBRL(tool.unitPrice)} / {tool.unit}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleStartEdit(tool)}
                    className="inline-flex items-center gap-1 rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:border-[#161918] dark:hover:border-[#10B981] hover:text-[#161918] dark:hover:text-[#F8FAF9] cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteTool(tool.id)}
                    className="rounded p-1.5 text-[#747E7A] dark:text-[#747E7A] hover:bg-red-50 dark:hover:bg-red-950/45 dark:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {panelScope !== 'checkout-only' && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-xl font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
                <Wrench className="h-5 w-5 text-[#047857] dark:text-[#10B981]" />
                Ferramentas &amp; Catálogos
              </h3>
              <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2] mt-0.5">
                Separe ferramentas por catálogos (Elétrica, Hidráulica, Pintura, Medição &amp; Nível etc.) e controle retiradas e devoluções com assinatura.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onStartToolNote && (
                <button
                  type="button"
                  onClick={() => onStartToolNote()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                >
                  <ClipboardCheck className="h-4 w-4 text-[#10B981]" />
                  Gerar Nota de Ferramenta
                </button>
              )}

              {isAdmin && viewMode === 'catalog' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddCategory((p) => !p);
                      setShowAddTool(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 cursor-pointer"
                  >
                    <FolderPlus className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                    Novo Catálogo / Categoria
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddTool((p) => !p);
                      setShowAddCategory(false);
                      if (selectedCategoryFilter !== 'Todas') {
                        setNewCategory(selectedCategoryFilter);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    Adicionar Ferramenta
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Sub-abas de Ferramentas */}
          <div className="flex flex-wrap gap-2 border-b border-[#E2E7E4] dark:border-[#262B29] pb-3">
            <button
              type="button"
              onClick={() => setViewMode('catalog')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer transition whitespace-nowrap ${
                viewMode === 'catalog'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                  : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
              }`}
            >
              <Hammer className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
              Catálogos &amp; Ferramentas ({toolCatalog.length})
            </button>

            {panelScope === 'full' && (
              <button
                type="button"
                onClick={() => setViewMode('checkout')}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer transition whitespace-nowrap ${
                  viewMode === 'checkout'
                    ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                    : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                }`}
              >
                <ClipboardCheck className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                Nota de Retirada de Ferramentas
              </button>
            )}

            <button
              type="button"
              onClick={() => setViewMode('possession')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer transition whitespace-nowrap ${
                viewMode === 'possession'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                  : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
              }`}
            >
              <UserCheck className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
              Posse &amp; Devoluções ({activeToolNotes.length})
            </button>
          </div>
        </>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {feedback && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* MODO 1: CATÁLOGOS + FERRAMENTAS + DESCARTÁVEIS */}
      {panelScope !== 'checkout-only' && viewMode === 'catalog' && (
        <div className="space-y-4">
          {showAddCategory && (
            <form
              onSubmit={handleAddCategory}
              className="rounded-xl border border-[#161918] dark:border-[#10B981]/70 bg-emerald-50/40 dark:bg-emerald-950/40 p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
                  <FolderPlus className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                  Novo Catálogo / Categoria de Ferramentas
                </h4>
                <button
                  type="button"
                  onClick={() => setShowAddCategory(false)}
                  className="text-[#747E7A] dark:text-[#747E7A] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  required
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Ex.: Elétrica, Hidráulica, Marcenaria, Medição..."
                  className="flex-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={savingCategory}
                  className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-5 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  {savingCategory ? 'Salvando...' : 'Salvar Catálogo'}
                </button>
              </div>
            </form>
          )}

          {showAddTool && (
            <form
              onSubmit={handleAddTool}
              className="rounded-xl border border-[#10B981] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                <h4 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
                  <Plus className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                  Adicionar Nova Ferramenta
                </h4>
                <button
                  type="button"
                  onClick={() => setShowAddTool(false)}
                  className="text-[#747E7A] dark:text-[#747E7A] hover:text-[#222725] dark:hover:text-[#F8FAF9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-4">
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                    Nome da Ferramenta *
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ex.: Furadeira / Martelete"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                    Catálogo *
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-2 text-sm"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">Qtd *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={newQuantity}
                    onChange={(e) => setNewQuantity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-2.5 py-2 text-sm font-mono-num"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">Unid.</label>
                  <input
                    type="text"
                    required
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-2.5 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                    Valor (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                    placeholder="0,00"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                    Cód.
                  </label>
                  <input
                    type="text"
                    value={newPatrimony}
                    onChange={(e) => setNewPatrimony(e.target.value)}
                    placeholder="PAT/DESC"
                    className="mt-1 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-2 py-2 text-sm font-mono-num"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddTool(false)}
                  className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingTool}
                  className="rounded-lg bg-[#10B981] px-5 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] cursor-pointer"
                >
                  {savingTool ? 'Salvando...' : 'Salvar Item'}
                </button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
            <div className="border-b border-[#E2E7E4] dark:border-[#262B29] p-4 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                <div>
                  <h4 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Catálogos de Ferramentas ({filteredToolCatalog.length})
                  </h4>
                  <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                    {isAdmin
                      ? 'Clique no lápis em qualquer catálogo para renomear ou edite nome, quantidade, valor e posição das ferramentas. Materiais descartáveis ficam em Materiais.'
                      : 'Ferramentas cadastradas pelo Administrador. Precisa de suporte ou ajuste? Fale pelo WhatsApp abaixo da pesquisa.'}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-start gap-2">
                  <button
                    type="button"
                    onClick={() => setGroupByCatalog((p) => !p)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold cursor-pointer transition shrink-0 ${
                      groupByCatalog
                        ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                        : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                    {groupByCatalog ? 'Agrupado por Catálogo' : 'Lista Única'}
                  </button>

                  <div className="flex flex-col gap-2 w-full sm:w-64">
                    <div className="relative w-full">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Pesquisar ferramenta ou código..."
                        className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] pl-9 pr-3 py-2 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:bg-white focus:outline-none"
                      />
                    </div>

                    {!isAdmin && (
                      <a
                        href={toWhatsappBusinessHref(
                          SUPPORT_WHATSAPP_NUMBER,
                          `Olá! Sou ${currentUser.name} (Fabik Reformas) e gostaria de solicitar alteração ou suporte sobre ferramentas no almoxarifado.`,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A]"
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-[#10B981]" />
                        Solicitar Alteração (WhatsApp Business)
                        <ExternalLink className="h-3 w-3 opacity-80" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* Abas de Catálogo / Categoria (com Renomear e Excluir) */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedCategoryFilter('Todas')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                    selectedCategoryFilter === 'Todas'
                      ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                      : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                  }`}
                >
                  Todos os Catálogos ({toolCatalog.length})
                </button>
                {categories.map((cat) => {
                  const count = toolCatalog.filter((t) => t.category === cat).length;
                  const active = selectedCategoryFilter === cat;
                  const isRenamingThis = renamingCategory === cat;
                  return isRenamingThis ? (
                    <div
                      key={cat}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1"
                    >
                      <input
                        type="text"
                        value={renameCategoryValue}
                        onChange={(e) => setRenameCategoryValue(e.target.value)}
                        className="w-28 text-xs border-b border-[#D4DDD8] dark:border-[#353D3A] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleRenameCategory(cat)}
                        className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] cursor-pointer"
                      >
                        OK
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingCategory(null)}
                        className="text-[11px] text-[#747E7A] dark:text-[#747E7A] cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategoryFilter(cat)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition inline-flex items-center gap-1.5 ${
                        active
                          ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                          : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                      }`}
                    >
                      <span>
                        {cat} ({count})
                      </span>
                      {isAdmin && cat !== 'Geral' && (
                        <>
                          <span
                            role="button"
                            tabIndex={0}
                            title={`Alterar nome do catálogo ${cat}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingCategory(cat);
                              setRenameCategoryValue(cat);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                setRenamingCategory(cat);
                                setRenameCategoryValue(cat);
                              }
                            }}
                            className={`rounded p-0.5 ${
                              active
                                ? 'text-white/75 hover:text-[#10B981]'
                                : 'text-[#747E7A] dark:text-[#747E7A] hover:text-[#161918] dark:hover:text-[#F8FAF9]'
                            }`}
                          >
                            <Edit3 className="h-3 w-3" />
                          </span>
                          <span
                            role="button"
                            tabIndex={0}
                            title={`Excluir catálogo ${cat}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteCategory(cat);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                void handleDeleteCategory(cat);
                              }
                            }}
                            className={`rounded p-0.5 ${
                              active
                                ? 'text-white/75 hover:text-red-300'
                                : 'text-[#747E7A] dark:text-[#747E7A] hover:text-red-600'
                            }`}
                          >
                            <X className="h-3 w-3" />
                          </span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {filteredToolCatalog.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                Nenhum item encontrado neste catálogo ou filtro.
              </div>
            ) : groupByCatalog && selectedCategoryFilter === 'Todas' ? (
              <div className="divide-y divide-[#E2E7E4] dark:divide-[#262B29]">
                {groupedByCatalog.map(([catName, items]) => (
                  <div key={catName}>
                    <div className="bg-[#F8FAF9] dark:bg-[#262B29] px-5 py-2.5 border-b border-[#E2E7E4] dark:border-[#262B29] flex items-center justify-between">
                      <span className="font-display text-xs font-extrabold uppercase tracking-wide text-[#161918] dark:text-[#F8FAF9]">
                        Catálogo: {catName} ({items.length})
                      </span>
                      <span className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                        {items.length} {items.length === 1 ? 'ferramenta' : 'ferramentas'}
                      </span>
                    </div>
                    <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {items.map((tool, i) => renderToolRow(tool, i, items.length))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredToolCatalog.map((tool, idx) =>
                  renderToolRow(tool, idx, filteredToolCatalog.length),
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODO 2: NOTA DE RETIRADA (FERRAMENTAS) */}
      {(panelScope === 'checkout-only' || viewMode === 'checkout') && (
        <div className="space-y-5">
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4">
            <div className="border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <h4 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                Emitir Nota de Retirada — Ferramentas (Separada da Nota de Material)
              </h4>
              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1] mt-0.5">
                Ferramentas retornáveis ficam sob responsabilidade do funcionário até a devolução assinada pelos dois. Materiais descartáveis de ferramentas são lançados em Nota de Material.
              </p>
            </div>

            {isAdmin && (
              <div className="max-w-md">
                <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                  Funcionário que está pegando *
                </label>
                <select
                  value={checkoutEmployeeId}
                  onChange={(e) => setCheckoutEmployeeId(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCheckoutCatFilter('Todas')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                  checkoutCatFilter === 'Todas'
                    ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                    : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                }`}
              >
                Todos os Catálogos
              </button>
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCheckoutCatFilter(c)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                    checkoutCatFilter === c
                      ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                      : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-3 space-y-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
                    <input
                      type="text"
                      value={checkoutSearch}
                      onChange={(e) => setCheckoutSearch(e.target.value)}
                      placeholder="Pesquisar ferramenta com lupinha..."
                      className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] pl-9 pr-3 py-2 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                    />
                  </div>

                  <div className="max-h-64 overflow-y-auto divide-y divide-[#E2E7E4]/75 dark:divide-[#262B29]">
                    {filteredCheckoutTools.map((t) => {
                      const av = availabilityMap.get(t.id);
                      const avail = av?.available ?? t.quantity;
                      return (
                        <div
                          key={t.id}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-[#161918] dark:text-[#F8FAF9] truncate">
                              {t.name}
                            </p>
                            <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                              {t.category} ·{' '}
                              <span
                                className={`font-mono-num font-bold ${
                                  avail > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                                }`}
                              >
                                Disponível: {avail}/{t.quantity} {t.unit}
                              </span>
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={avail <= 0}
                            onClick={() => handleAddDraftTool(t)}
                            className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 disabled:opacity-40 cursor-pointer shrink-0"
                          >
                            {avail > 0 ? '+ Pegar' : 'Indisp.'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-col justify-between space-y-3">
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                      Itens Selecionados para Retirada ({draftToolItems.length})
                    </p>

                    {draftToolItems.length === 0 ? (
                      <p className="py-8 text-center text-xs text-[#747E7A] dark:text-[#747E7A]">
                        Selecione ao lado as ferramentas que estão sendo retiradas.
                      </p>
                  ) : (
                    <div className="max-h-52 overflow-y-auto divide-y divide-[#EEF2F0] dark:divide-[#262B29]">
                      {draftToolItems.map((d) => (
                        <div
                          key={d.toolId}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-[#161918] dark:text-[#F8FAF9] truncate">
                              {d.name}{' '}
                              <span className="text-[10px] text-[#5C6561] dark:text-[#9CA6A1]">
                                ({d.itemKind === 'descartavel' ? 'Descartável' : 'Retornável'})
                              </span>
                            </p>
                            <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                              Máx. disponível: {d.maxAvail} {d.unit}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={1}
                              max={d.maxAvail}
                              value={d.quantity}
                              onChange={(e) => {
                                const q = Math.min(
                                  d.maxAvail,
                                  Math.max(1, Math.round(Number(e.target.value) || 1)),
                                );
                                setDraftToolItems((prev) =>
                                  prev.map((x) =>
                                    x.toolId === d.toolId ? { ...x, quantity: q } : x,
                                  ),
                                );
                              }}
                              className="w-16 rounded border border-[#D4DDD8] dark:border-[#353D3A] px-2 py-1 text-xs font-mono-num text-center"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setDraftToolItems((prev) =>
                                  prev.filter((x) => x.toolId !== d.toolId),
                                )
                              }
                              className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2 border-t border-[#EEF2F0] dark:border-[#262B29] pt-2">
                  <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-950 dark:text-amber-100 flex items-start gap-2">
                    <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#161918] dark:text-[#F8FAF9]" />
                    <span>
                      {isAdmin ? (
                        <>
                          Valor integral de{' '}
                          <strong className="font-mono-num">
                            {formatCurrencyBRL(
                              draftToolItems.reduce((sum, d) => {
                                const found = toolCatalog.find((x) => x.id === d.toolId);
                                return sum + Number(d.quantity || 0) * Number(found?.unitPrice ?? 0);
                              }, 0),
                            )}
                          </strong>{' '}
                          entra automaticamente no Financeiro (Ferramentas — Devolução Obrigatória) após assinar. Não pode ser desfeito pelo funcionário.
                        </>
                      ) : (
                        'Ferramentas são de devolução obrigatória ao almoxarifado após o uso. Não pode ser desfeito pelo funcionário.'
                      )}
                    </span>
                  </div>

                  <input
                    type="text"
                    value={checkoutNotes}
                    onChange={(e) => setCheckoutNotes(e.target.value)}
                    placeholder="Observação da retirada (ex.: obra, estado da ferramenta)..."
                    className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-1.5 text-xs"
                  />

                  {!showCheckoutSignPad ? (
                    <button
                      type="button"
                      disabled={draftToolItems.length === 0}
                      onClick={() => setShowCheckoutSignPad(true)}
                      className="w-full rounded-lg bg-[#10B981] px-4 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-50 cursor-pointer"
                    >
                      Assinar Retirada de Ferramentas
                    </button>
                  ) : (
                    <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-2">
                      <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                        Assinatura Digital da Retirada ({isAdmin ? 'Almoxarifado / Admin' : 'Funcionário'})
                      </p>
                      <DigitalSignaturePad
                        defaultSignerName={currentUser.name}
                        declarationText="Declaro que conferi e estou registrando a retirada dos itens listados acima (ciente da devolução obrigatória e controle financeiro)."
                        submitLabel="Assinar Nota de Retirada"
                        submitVariant="primary"
                        submitting={submitting}
                        onCancel={() => setShowCheckoutSignPad(false)}
                        onConfirm={handleConfirmCreateToolNote}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {panelScope === 'checkout-only' &&
            activeToolNotes.some((n) => n.status === 'Aguardando Assinatura (Retirada)') && (
              <div className="rounded-xl border border-[#10B981] bg-amber-50/40 dark:bg-amber-950/25 p-4 space-y-3">
                <h4 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Notas de Retirada de Ferramentas Aguardando Assinatura
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {activeToolNotes
                    .filter((n) => n.status === 'Aguardando Assinatura (Retirada)')
                    .map((note) => {
                      const needsCheckoutSign =
                        (isAdmin && !note.adminCheckoutSignature) ||
                        (!isAdmin &&
                          note.employeeId === currentUser.id &&
                          !note.employeeCheckoutSignature);
                      const isSigningThis =
                        activeAction?.type === 'sign-checkout' &&
                        activeAction.noteId === note.id;
                      const isExpanded = isSigningThis || expandedToolNoteIds.has(`chk-${note.id}`);

                      if (!isExpanded) {
                        return (
                          <button
                            key={note.id}
                            type="button"
                            onClick={() => toggleToolNoteId(`chk-${note.id}`)}
                            className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                          >
                            <div className="flex items-start justify-between gap-2 w-full">
                              <div className="min-w-0">
                                <p className="text-[11px] font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                                  {note.noteNumber}
                                </p>
                                <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate mt-0.5">
                                  {note.employeeName}
                                </p>
                              </div>
                              <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0 mt-0.5" />
                            </div>
                            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px] font-mono-num w-full">
                              <span className="text-[#5C6561] dark:text-[#9CA6A1]">
                                {note.items.length} item(ns)
                              </span>
                              <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                {isAdmin
                                  ? formatCurrencyBRL(getToolNoteFinancialValue(note))
                                  : 'Assinar retirada'}
                              </span>
                            </div>
                          </button>
                        );
                      }

                      return (
                        <div
                          key={note.id}
                          className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-3 shadow-sm"
                        >
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              if (isSigningThis) setActiveAction(null);
                              setExpandedToolNoteIds((prev) => {
                                const next = new Set(prev);
                                next.delete(`chk-${note.id}`);
                                return next;
                              });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                if (isSigningThis) setActiveAction(null);
                                setExpandedToolNoteIds((prev) => {
                                  const next = new Set(prev);
                                  next.delete(`chk-${note.id}`);
                                  return next;
                                });
                              }
                            }}
                            className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer"
                          >
                            <div>
                              <p className="text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                                {note.noteNumber} · {note.employeeName}
                              </p>
                              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                                Solicitada em {formatDateTimeShort(note.checkoutRequestedAt)}
                                {isAdmin && (
                                  <>
                                    {' '}
                                    · Valor Financeiro:{' '}
                                    <strong className="text-[#161918] dark:text-[#F8FAF9]">
                                      {formatCurrencyBRL(getToolNoteFinancialValue(note))}
                                    </strong>
                                  </>
                                )}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {needsCheckoutSign && !isSigningThis && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActiveAction({ type: 'sign-checkout', noteId: note.id });
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                                >
                                  <PenTool className="h-3.5 w-3.5 text-[#10B981]" />
                                  Assinar Retirada
                                </button>
                              )}
                              {isAdmin ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleCancelDraftToolNote(note.id);
                                  }}
                                  className="rounded-lg border border-red-200 dark:border-red-900/60 px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 dark:bg-red-950/40 cursor-pointer"
                                >
                                  Cancelar (Admin)
                                </button>
                              ) : (
                                <a
                                  href={toWhatsappBusinessHref(
                                    SUPPORT_WHATSAPP_NUMBER,
                                    `Olá! Sou ${currentUser.name} e preciso falar sobre a nota de ferramentas ${note.noteNumber}.`,
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45"
                                >
                                  <MessageCircle className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                                  Suporte WhatsApp Business
                                </a>
                              )}
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] ml-1">
                                <ChevronUp className="h-4 w-4" />
                                Recolher
                              </span>
                            </div>
                          </div>

                          <div className="rounded-lg border border-[#EEF2F0] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-2.5 text-xs space-y-1">
                            {note.items.map((item) => (
                              <div key={item.toolId} className="flex justify-between font-mono-num">
                                <span>
                                  {item.quantity} {item.unit} × {item.name} (
                                  {item.itemKind === 'descartavel' ? 'Descartável' : 'Retornável'})
                                </span>
                                {isAdmin && (
                                  <span className="text-[#5C6561] dark:text-[#9CA6A1]">
                                    Ref.: {formatCurrencyBRL(item.unitPrice)}/{item.unit}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {renderStaffSignatureCard(
                              note.employeeCheckoutSignature,
                              'Funcionário',
                              'Aguardando funcionário',
                            )}
                            {renderStaffSignatureCard(
                              note.adminCheckoutSignature,
                              'Almoxarifado / Admin',
                              'Aguardando almoxarifado',
                            )}
                          </div>

                          {isSigningThis && (
                            <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#F8FAF9] dark:bg-[#262B29] p-3">
                              <DigitalSignaturePad
                                defaultSignerName={currentUser.name}
                                declarationText={`Confirmo a entrega/retirada dos itens da nota ${note.noteNumber}.`}
                                submitLabel="Confirmar Retirada"
                                submitVariant="primary"
                                submitting={submitting}
                                onCancel={() => setActiveAction(null)}
                                onConfirm={handleCompleteToolAction}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            )}
        </div>
      )}

      {/* MODO 3: CONTROLE POR FUNCIONÁRIO + ASSINATURA DE RETIRADA & DEVOLUÇÃO */}
      {panelScope !== 'checkout-only' && viewMode === 'possession' && (
        <div className="space-y-5">
          {possessionByEmployee.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {possessionByEmployee.map((group) => {
                const isGroupOpen = expandedPossessionEmpIds.has(group.employeeId);
                if (!isGroupOpen) {
                  return (
                    <button
                      key={group.employeeId}
                      type="button"
                      onClick={() => togglePossessionEmpId(group.employeeId)}
                      className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                    >
                      <div className="flex items-start justify-between gap-2 w-full">
                        <p className="font-display text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {group.employeeName}
                        </p>
                        <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px] font-mono-num w-full">
                        <span className="text-[#5C6561] dark:text-[#9CA6A1]">{group.notes.length} nota(s)</span>
                        <span className="font-bold text-amber-800 dark:text-amber-300">
                          {group.totalUnits} item(ns)
                        </span>
                      </div>
                    </button>
                  );
                }

                return (
                  <div
                    key={group.employeeId}
                    className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-2.5 shadow-sm"
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => togglePossessionEmpId(group.employeeId)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          togglePossessionEmpId(group.employeeId);
                        }
                      }}
                      className="flex items-center justify-between gap-2 pb-2 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <p className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {group.employeeName}
                        </p>
                        <span className="text-xs font-mono-num font-bold text-amber-800 dark:text-amber-300">
                          · {group.totalUnits} item(ns) vinculado(s)
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] shrink-0">
                        <ChevronUp className="h-4 w-4" />
                        Recolher
                      </span>
                    </div>
                    <div className="text-xs text-[#4B5450] dark:text-[#BCC7C2] space-y-1">
                      {group.notes.map((n) => (
                        <div key={n.id} className="flex justify-between gap-2">
                          <span>
                            <strong className="font-mono-num">{n.noteNumber}</strong>:{' '}
                            {n.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                          </span>
                          <span className="text-[11px] font-semibold text-[#5C6561] dark:text-[#9CA6A1] shrink-0">
                            {n.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
            <div className="border-b border-[#E2E7E4] dark:border-[#262B29] px-5 py-3.5">
              <h4 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                Notas de Ferramentas Abertas — Retirada &amp; Devolução ({activeToolNotes.length})
              </h4>
            </div>

            {activeToolNotes.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                Nenhuma ferramenta pendente de devolução ou assinatura no momento.
              </div>
            ) : (
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeToolNotes.map((note) => {
                  const needsCheckoutSign =
                    note.status === 'Aguardando Assinatura (Retirada)' &&
                    ((isAdmin && !note.adminCheckoutSignature) ||
                      (!isAdmin && note.employeeId === currentUser.id && !note.employeeCheckoutSignature));

                  const canSignOrStartReturn =
                    (note.status === 'Em Posse do Funcionário' ||
                      note.status === 'Aguardando Assinatura (Devolução)') &&
                    ((isAdmin && !note.adminReturnSignature) ||
                      (!isAdmin && note.employeeId === currentUser.id && !note.employeeReturnSignature));

                  const isSigningThis = activeAction?.noteId === note.id;
                  const isExpanded = isSigningThis || expandedToolNoteIds.has(note.id);

                  if (!isExpanded) {
                    return (
                      <button
                        key={note.id}
                        type="button"
                        onClick={() => toggleToolNoteId(note.id)}
                        className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-start justify-between gap-2 w-full">
                          <div className="min-w-0">
                            <p className="text-[11px] font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                              {note.noteNumber}
                            </p>
                            <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate mt-0.5">
                              {note.employeeName}
                            </p>
                          </div>
                          <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0 mt-0.5" />
                        </div>
                        <p
                          className={`text-[10px] font-bold truncate ${
                            note.status === 'Em Posse do Funcionário'
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-[#161918] dark:text-[#F8FAF9]'
                          }`}
                        >
                          {note.status}
                        </p>
                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px] font-mono-num w-full">
                          <span className="text-[#5C6561] dark:text-[#9CA6A1]">{note.items.length} item(ns)</span>
                          <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {isAdmin
                              ? formatCurrencyBRL(getToolNoteFinancialValue(note))
                              : 'Em posse'}
                          </span>
                        </div>
                      </button>
                    );
                  }

                  return (
                    <div
                      key={note.id}
                      className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 sm:p-5 space-y-3 shadow-sm"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          if (isSigningThis) {
                            setActiveAction(null);
                            setReturnNotesText('');
                          }
                          setExpandedToolNoteIds((prev) => {
                            const next = new Set(prev);
                            next.delete(note.id);
                            return next;
                          });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            if (isSigningThis) {
                              setActiveAction(null);
                              setReturnNotesText('');
                            }
                            setExpandedToolNoteIds((prev) => {
                              const next = new Set(prev);
                              next.delete(note.id);
                              return next;
                            });
                          }
                        }}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2.5 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                              {note.noteNumber}
                            </span>
                            <span className="text-[#BCC7C2] dark:text-[#5C6561]">·</span>
                            <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                              {note.employeeName}
                            </span>
                            <span className="text-[#BCC7C2] dark:text-[#5C6561]">·</span>
                            <span
                              className={`font-bold ${
                                note.status === 'Em Posse do Funcionário'
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-[#161918] dark:text-[#F8FAF9]'
                              }`}
                            >
                              {note.status}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                            Solicitada em: {formatDateTimeShort(note.checkoutRequestedAt)}
                            {note.checkoutDate &&
                              ` · Retirada confirmada em: ${formatDateTimeShort(note.checkoutDate)}`}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {needsCheckoutSign && !isSigningThis && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveAction({ type: 'sign-checkout', noteId: note.id });
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                            >
                              <PenTool className="h-3.5 w-3.5 text-[#10B981]" />
                              Assinar Retirada (Pegou)
                            </button>
                          )}

                          {canSignOrStartReturn && !isSigningThis && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveAction({ type: 'return', noteId: note.id });
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              {note.status === 'Aguardando Assinatura (Devolução)'
                                ? 'Assinar Devolução ao Almoxarifado'
                                : 'Devolver Ferramenta & Assinar'}
                            </button>
                          )}

                          {isAdmin && note.status === 'Aguardando Assinatura (Retirada)' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleCancelDraftToolNote(note.id);
                              }}
                              className="rounded-lg border border-red-200 dark:border-red-900/60 px-3 py-2 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 dark:bg-red-950/40 cursor-pointer"
                            >
                              Cancelar Nota (Admin)
                            </button>
                          )}

                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] ml-1">
                            <ChevronUp className="h-4 w-4" />
                            Recolher
                          </span>
                        </div>
                      </div>

                      <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 text-xs space-y-1">
                        {note.items.map((item) => (
                          <div
                            key={item.toolId}
                            className="flex items-center justify-between font-mono-num"
                          >
                            <span className="font-semibold text-[#222725] dark:text-[#EEF2F0]">
                              {item.quantity} {item.unit} × {item.name}{' '}
                              <span className="text-[11px] font-normal text-[#5C6561] dark:text-[#9CA6A1]">
                                ({item.itemKind === 'descartavel' ? 'Descartável' : 'Retornável'})
                              </span>
                            </span>
                            {isAdmin && (
                              <span className="text-[#5C6561] dark:text-[#9CA6A1]">
                                Ref.: {formatCurrencyBRL(item.unitPrice)}/{item.unit}
                              </span>
                            )}
                          </div>
                        ))}
                        {note.notes && (
                          <p className="pt-1 text-[#4B5450] dark:text-[#BCC7C2] border-t border-[#E2E7E4]/75 dark:border-[#262B29]">
                            Obs.: {note.notes}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                            Assinaturas da Retirada (Pegou)
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {renderStaffSignatureCard(
                              note.employeeCheckoutSignature,
                              'Funcionário',
                              'Aguardando funcionário',
                            )}
                            {renderStaffSignatureCard(
                              note.adminCheckoutSignature,
                              'Almoxarifado / Admin',
                              'Aguardando almoxarifado',
                            )}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                            Assinaturas da Devolução (Devolveu)
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {renderStaffSignatureCard(
                              note.employeeReturnSignature,
                              'Funcionário',
                              'Devolução não assinada',
                            )}
                            {renderStaffSignatureCard(
                              note.adminReturnSignature,
                              'Almoxarifado / Admin',
                              'Recebimento não assinado',
                            )}
                          </div>
                        </div>
                      </div>

                      {isSigningThis && (
                        <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#F8FAF9] dark:bg-[#262B29] p-4 space-y-3">
                          <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {activeAction.type === 'sign-checkout'
                              ? `Confirmar Assinatura da Retirada · ${note.noteNumber}`
                              : `Registrar e Assinar Devolução · ${note.noteNumber}`}
                          </p>
                          {activeAction.type === 'return' && (
                            <input
                              type="text"
                              value={returnNotesText}
                              onChange={(e) => setReturnNotesText(e.target.value)}
                              placeholder="Observação na devolução (ex.: ferramenta limpa, tudo certo)..."
                              className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs"
                            />
                          )}
                          <DigitalSignaturePad
                            defaultSignerName={currentUser.name}
                            declarationText={
                              activeAction.type === 'sign-checkout'
                                ? `Confirmo a entrega/retirada dos itens da nota ${note.noteNumber}.`
                                : `Confirmo que as ferramentas retornáveis da nota ${note.noteNumber} foram devolvidas ao almoxarifado.`
                            }
                            submitLabel={
                              activeAction.type === 'sign-checkout'
                                ? 'Confirmar Retirada'
                                : 'Assinar Devolução'
                            }
                            submitVariant="primary"
                            submitting={submitting}
                            onCancel={() => {
                              setActiveAction(null);
                              setReturnNotesText('');
                            }}
                            onConfirm={handleCompleteToolAction}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 4. GERAR NOTA UNIFICADA — NOVA NOTA DE MATERIAL ALMOXARIFADO (MATERIAL / FERRAMENTA)
// ============================================================================

async function readCompactWarehouseImage(file: File): Promise<string> {
  return compressImageToDataUrl(file, { maxDimension: 1280, quality: 0.75 });
}

interface ScheduledClientJob {
  jobKey: string;
  clientId: string;
  clientName: string;
  clientAddress?: string;
  clientWhatsapp?: string;
  serviceRequestId?: string;
  appointmentId?: string;
  inspectionId?: string;
  protocol?: string;
  serviceName: string;
  roomName?: string;
  date: string;
  time: string;
  status: string;
  notes?: string;
  assignedEmployeeNames: string[];
  media: ServiceRequestMedia[];
}

interface GenerateNotesPanelProps {
  userRole: UserRole;
  currentUser: UserPublic;
  employees: UserPublic[];
  users: UserPublic[];
  materialCatalog: MaterialCatalogItem[];
  materialCategories: string[];
  employeeMaterialNotes: EmployeeMaterialNote[];
  toolCatalog: ToolCatalogItem[];
  toolCategories?: string[];
  toolNotes: ToolNote[];
  serviceRequests?: ServiceRequest[];
  appointments?: Appointment[];
  inspections?: Inspection[];
  activeNoteType: 'tools' | 'materials';
  onChangeNoteType: (next: 'tools' | 'materials') => void;
  preselectedMaterialId?: string | null;
  onClearPreselectedMaterial?: () => void;
  preselectedToolId?: string | null;
  onClearPreselectedTool?: () => void;
  onRefresh: () => Promise<void>;
}

export const GenerateNotesPanel: React.FC<GenerateNotesPanelProps> = ({
  userRole,
  currentUser,
  employees,
  users,
  materialCatalog,
  materialCategories,
  employeeMaterialNotes,
  toolCatalog,
  toolCategories,
  toolNotes,
  serviceRequests = [],
  appointments = [],
  inspections = [],
  activeNoteType,
  onChangeNoteType,
  preselectedMaterialId,
  onClearPreselectedMaterial,
  preselectedToolId,
  onClearPreselectedTool,
  onRefresh,
}) => {
  const isAdmin = userRole === 'admin';

  // Separação solicitada: Notas Avulsas do Almoxarifado vs Notas de Cliente ao Almoxarifado
  const [noteOriginMode, setNoteOriginMode] = useState<'avulso' | 'client'>('avulso');

  // Controles principais Avulso:
  // 1) Finalidade da Nota (Retirar do Almoxarifado / Devolução ao Almoxarifado)
  // 2) Qual Tipo? (Material / Ferramenta)
  // 3) Para quê? (Material: Uso Geral | Estoque Interno; Ferramenta: somente Uso Geral)
  const [purpose, setPurpose] = useState<'Retirar do Almoxarifado' | 'Devolução ao Almoxarifado'>(
    'Retirar do Almoxarifado',
  );
  const [usageScope, setUsageScope] = useState<'Uso Geral' | 'Estoque Interno'>('Uso Geral');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(
    currentUser.role === 'employee' ? currentUser.id : employees[0]?.id ?? '',
  );
  const [notesText, setNotesText] = useState('');

  // Estado da aba "Gerar Notas de Cliente ao Almoxarifado"
  const [clientFilterId, setClientFilterId] = useState<string>('all');
  const [clientJobSearch, setClientJobSearch] = useState('');
  const [expandedScheduleJobKey, setExpandedScheduleJobKey] = useState<string | null>(null);
  const [clientDraftItems, setClientDraftItems] = useState<
    Array<{
      materialId: string;
      name: string;
      unit: string;
      quantity: number;
      unitPrice: number;
    }>
  >([]);
  const [clientMatSearch, setClientMatSearch] = useState('');
  const [clientMatCatFilter, setClientMatCatFilter] = useState<string>('Todas');
  const [clientNotesText, setClientNotesText] = useState('');
  const [clientExtraMedia, setClientExtraMedia] = useState<ServiceRequestMedia[]>([]);
  const [showClientSignStep, setShowClientSignStep] = useState(false);
  const [lightboxMedia, setLightboxMedia] = useState<ServiceRequestMedia | null>(null);
  const [cameraOpenForClientJob, setCameraOpenForClientJob] = useState(false);

  // Pesquisa e carrinho de Materiais (Avulso)
  const [searchMaterialCatalog, setSearchMaterialCatalog] = useState('');
  const [matCatFilter, setMatCatFilter] = useState<string>('Todas');
  const [draftMatItems, setDraftMatItems] = useState<
    Array<{
      materialId: string;
      name: string;
      unit: string;
      quantity: number;
      unitPrice: number;
    }>
  >(() => {
    if (preselectedMaterialId) {
      const found = materialCatalog.find((m) => m.id === preselectedMaterialId);
      if (found) {
        return [
          {
            materialId: found.id,
            name: found.name,
            unit: found.unit,
            quantity: 1,
            unitPrice: found.unitPrice,
          },
        ];
      }
    }
    return [];
  });

  // Pesquisa e carrinho de Ferramentas
  const [searchToolCatalog, setSearchToolCatalog] = useState('');
  const [toolCatFilter, setToolCatFilter] = useState<string>('Todas');
  const availabilityMap = useMemo(
    () => computeToolAvailabilityMap(toolCatalog, toolNotes),
    [toolCatalog, toolNotes],
  );
  const [draftToolItems, setDraftToolItems] = useState<
    Array<{
      toolId: string;
      name: string;
      unit: string;
      quantity: number;
      maxAvail: number;
      unitPrice: number;
      patrimonyCode?: string;
    }>
  >(() => {
    if (preselectedToolId) {
      const t = toolCatalog.find((x) => x.id === preselectedToolId);
      const av = t ? availabilityMap.get(t.id)?.available ?? t.quantity : 0;
      if (t && av > 0) {
        return [
          {
            toolId: t.id,
            name: t.name,
            unit: t.unit,
            quantity: 1,
            maxAvail: av,
            unitPrice: t.unitPrice,
            patrimonyCode: t.patrimonyCode,
          },
        ];
      }
    }
    return [];
  });

  // Cadastro rápido de material (Admin)
  const [showNewMatForm, setShowNewMatForm] = useState(false);
  const [newMatName, setNewMatName] = useState('');
  const [newMatCategory, setNewMatCategory] = useState(materialCategories[0] || 'Geral');
  const [newMatUnit, setNewMatUnit] = useState('un');
  const [newMatQty, setNewMatQty] = useState('1');
  const [newMatPrice, setNewMatPrice] = useState('');
  const [savingNewMat, setSavingNewMat] = useState(false);

  // Assinaturas e decisões
  const [showSignStep, setShowSignStep] = useState(false);
  const [signingMatNoteId, setSigningMatNoteId] = useState<string | null>(null);
  const [returningMatNoteId, setReturningMatNoteId] = useState<string | null>(null);
  const [matReturnNotes, setMatReturnNotes] = useState('');
  const [decidingMatNoteId, setDecidingMatNoteId] = useState<string | null>(null);
  const [decisionChoice, setDecisionChoice] =
    useState<MaterialFinancialDecision>('no_charge_authorized');
  const [decisionAmount, setDecisionAmount] = useState('');
  const [decisionComment, setDecisionComment] = useState('');

  const [toolAction, setToolAction] = useState<{
    type: 'sign-checkout' | 'return';
    noteId: string;
  } | null>(null);
  const [toolReturnNotes, setToolReturnNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [expandedReturnToolNoteIds, setExpandedReturnToolNoteIds] = useState<Set<string>>(() => new Set());
  const [expandedReturnMatNoteIds, setExpandedReturnMatNoteIds] = useState<Set<string>>(() => new Set());
  const [expandedPendingToolNoteIds, setExpandedPendingToolNoteIds] = useState<Set<string>>(() => new Set());
  const [expandedPendingMatNoteIds, setExpandedPendingMatNoteIds] = useState<Set<string>>(() => new Set());

  const toggleGenSet = (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    id: string,
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  useEffect(() => {
    if (activeNoteType === 'tools') {
      setUsageScope('Uso Geral');
    }
    setShowSignStep(false);
  }, [activeNoteType]);

  useEffect(() => {
    if (!preselectedMaterialId) return;
    const found = materialCatalog.find((m) => m.id === preselectedMaterialId);
    if (found) {
      onChangeNoteType('materials');
      setDraftMatItems((prev) => {
        if (prev.some((d) => d.materialId === found.id)) return prev;
        return [
          ...prev,
          {
            materialId: found.id,
            name: found.name,
            unit: found.unit,
            quantity: 1,
            unitPrice: found.unitPrice,
          },
        ];
      });
    }
    onClearPreselectedMaterial?.();
  }, [preselectedMaterialId, materialCatalog, onClearPreselectedMaterial, onChangeNoteType]);

  useEffect(() => {
    if (!preselectedToolId) return;
    const t = toolCatalog.find((x) => x.id === preselectedToolId);
    const av = t ? availabilityMap.get(t.id)?.available ?? t.quantity : 0;
    if (t && av > 0) {
      onChangeNoteType('tools');
      setDraftToolItems((prev) => {
        if (prev.some((d) => d.toolId === t.id)) return prev;
        return [
          ...prev,
          {
            toolId: t.id,
            name: t.name,
            unit: t.unit,
            quantity: 1,
            maxAvail: av,
            unitPrice: t.unitPrice,
            patrimonyCode: t.patrimonyCode,
          },
        ];
      });
    }
    onClearPreselectedTool?.();
  }, [preselectedToolId, toolCatalog, availabilityMap, onClearPreselectedTool, onChangeNoteType]);

  const resolvedMaterialCategories = useMemo(() => {
    const fromItems = materialCatalog.map((m) => m.category).filter(Boolean);
    return Array.from(new Set([...materialCategories, ...fromItems]));
  }, [materialCategories, materialCatalog]);

  const resolvedToolCategories = useMemo(() => {
    const base =
      toolCategories && toolCategories.length > 0 ? toolCategories : DEFAULT_TOOL_CATEGORIES;
    const fromItems = toolCatalog.map((t) => t.category).filter(Boolean);
    return Array.from(new Set([...base, ...fromItems]));
  }, [toolCategories, toolCatalog]);

  const filteredMaterials = useMemo(() => {
    const q = searchMaterialCatalog.trim().toLowerCase();
    return materialCatalog.filter((m) => {
      if (matCatFilter !== 'Todas' && m.category !== matCatFilter) return false;
      if (!q) return true;
      return m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q);
    });
  }, [materialCatalog, matCatFilter, searchMaterialCatalog]);

  const filteredTools = useMemo(() => {
    const q = searchToolCatalog.trim().toLowerCase();
    return toolCatalog.filter((t) => {
      if (toolCatFilter !== 'Todas' && t.category !== toolCatFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        (t.patrimonyCode ?? '').toLowerCase().includes(q)
      );
    });
  }, [toolCatalog, toolCatFilter, searchToolCatalog]);

  const matDraftTotal = useMemo(
    () =>
      draftMatItems.reduce(
        (acc, item) => acc + Number(item.quantity || 0) * Number(item.unitPrice || 0),
        0,
      ),
    [draftMatItems],
  );

  const toolDraftTotal = useMemo(
    () =>
      draftToolItems.reduce(
        (acc, item) => acc + Number(item.quantity || 0) * Number(item.unitPrice || 0),
        0,
      ),
    [draftToolItems],
  );

  const scheduledClientJobs = useMemo<ScheduledClientJob[]>(() => {
    const jobs: ScheduledClientJob[] = [];
    const coveredRequestIds = new Set<string>();
    const coveredInspectionIds = new Set<string>();

    const activeAppointments = appointments.filter(
      (apt) =>
        !apt.clientOutOfPlan &&
        (apt.status === 'Agendado' || apt.status === 'Em Andamento') &&
        apt.type !== 'Vistoria Inicial',
    );

    for (const apt of activeAppointments) {
      const clientObj = users.find((u) => u.id === apt.clientId);
      const linkedReq = apt.serviceRequestId
        ? serviceRequests.find((r) => r.id === apt.serviceRequestId)
        : undefined;
      if (linkedReq?.status === 'Cancelado') continue;
      if (linkedReq) coveredRequestIds.add(linkedReq.id);

      const linkedInsp = apt.inspectionId
        ? inspections.find((i) => i.id === apt.inspectionId)
        : undefined;
      if (linkedInsp) coveredInspectionIds.add(linkedInsp.id);

      const mediaMap = new Map<string, ServiceRequestMedia>();
      for (const m of linkedReq?.media ?? []) {
        mediaMap.set(m.id || m.dataUrl, m);
      }
      for (const m of linkedInsp?.clientRequestMedia ?? []) {
        mediaMap.set(m.id || m.dataUrl, m);
      }

      jobs.push({
        jobKey: `apt-${apt.id}`,
        clientId: apt.clientId,
        clientName: apt.clientName || clientObj?.name || 'Cliente',
        clientAddress: apt.address || clientObj?.address,
        clientWhatsapp:
          userRole === 'admin' ? apt.clientWhatsapp || clientObj?.whatsapp : undefined,
        serviceRequestId: linkedReq?.id ?? apt.serviceRequestId,
        appointmentId: apt.id,
        inspectionId: apt.inspectionId,
        protocol: apt.protocol || linkedInsp?.protocol,
        serviceName: linkedReq?.serviceName || apt.title || apt.type,
        roomName: linkedReq?.roomName || linkedInsp?.requestedRoomName,
        date: apt.date,
        time: apt.time,
        status: apt.status,
        notes: linkedReq?.notes || apt.notes,
        assignedEmployeeNames:
          apt.assignedEmployeeNames ?? linkedReq?.assignedEmployeeNames ?? [],
        media: Array.from(mediaMap.values()),
      });
    }

    for (const req of serviceRequests) {
      if (req.status !== 'Agendado' && req.status !== 'Em Andamento') continue;
      if (coveredRequestIds.has(req.id)) continue;
      const clientObj = users.find((u) => u.id === req.clientId);
      const linkedInsp = req.inspectionId
        ? inspections.find((i) => i.id === req.inspectionId)
        : undefined;
      const mediaMap = new Map<string, ServiceRequestMedia>();
      for (const m of req.media ?? []) {
        mediaMap.set(m.id || m.dataUrl, m);
      }
      for (const m of linkedInsp?.clientRequestMedia ?? []) {
        mediaMap.set(m.id || m.dataUrl, m);
      }
      jobs.push({
        jobKey: `req-${req.id}`,
        clientId: req.clientId,
        clientName: req.clientName || clientObj?.name || 'Cliente',
        clientAddress: clientObj?.address,
        clientWhatsapp: userRole === 'admin' ? clientObj?.whatsapp : undefined,
        serviceRequestId: req.id,
        appointmentId: req.appointmentId,
        inspectionId: req.inspectionId,
        protocol: linkedInsp?.protocol,
        serviceName: req.serviceName,
        roomName: req.roomName,
        date: req.scheduledDate || '',
        time: req.scheduledTime || '',
        status: req.status,
        notes: req.notes,
        assignedEmployeeNames: req.assignedEmployeeNames ?? [],
        media: Array.from(mediaMap.values()),
      });
    }

    return jobs.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }, [appointments, serviceRequests, inspections, users]);

  const scheduledClientsOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number }>();
    for (const job of scheduledClientJobs) {
      const existing = map.get(job.clientId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(job.clientId, { id: job.clientId, name: job.clientName, count: 1 });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [scheduledClientJobs]);

  const filteredScheduledJobs = useMemo(() => {
    const q = clientJobSearch.trim().toLowerCase();
    return scheduledClientJobs.filter((j) => {
      if (clientFilterId !== 'all' && j.clientId !== clientFilterId) return false;
      if (!q) return true;
      return (
        j.clientName.toLowerCase().includes(q) ||
        j.serviceName.toLowerCase().includes(q) ||
        (j.roomName ?? '').toLowerCase().includes(q) ||
        (j.protocol ?? '').toLowerCase().includes(q)
      );
    });
  }, [scheduledClientJobs, clientFilterId, clientJobSearch]);

  const expandedJob = useMemo(
    () =>
      filteredScheduledJobs.find((j) => j.jobKey === expandedScheduleJobKey) || null,
    [filteredScheduledJobs, expandedScheduleJobKey],
  );

  const filteredClientMaterials = useMemo(() => {
    const q = clientMatSearch.trim().toLowerCase();
    return materialCatalog.filter((m) => {
      if (clientMatCatFilter !== 'Todas' && m.category !== clientMatCatFilter) return false;
      if (!q) return true;
      return m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q);
    });
  }, [materialCatalog, clientMatCatFilter, clientMatSearch]);

  const clientDraftTotal = useMemo(
    () =>
      clientDraftItems.reduce(
        (acc, item) => acc + Number(item.quantity || 0) * Number(item.unitPrice || 0),
        0,
      ),
    [clientDraftItems],
  );

  const openToolsForReturn = useMemo(
    () =>
      toolNotes.filter((n) => {
        if (
          n.status !== 'Em Posse do Funcionário' &&
          n.status !== 'Aguardando Assinatura (Devolução)'
        ) {
          return false;
        }
        if (!isAdmin && n.employeeId !== currentUser.id) return false;
        if (isAdmin && selectedEmployeeId && n.employeeId !== selectedEmployeeId) return false;
        return true;
      }),
    [toolNotes, isAdmin, currentUser.id, selectedEmployeeId],
  );

  const pendingMaterialsForReturn = useMemo(
    () =>
      employeeMaterialNotes.filter((n) => {
        if (n.status === 'Cancelada pelo Admin' || n.financialDecision === 'cancelled') {
          return false;
        }
        if (n.financialDecision !== 'return_required') return false;
        if (!isAdmin && n.employeeId !== currentUser.id) return false;
        if (isAdmin && selectedEmployeeId && n.employeeId !== selectedEmployeeId) return false;
        return true;
      }),
    [employeeMaterialNotes, isAdmin, currentUser.id, selectedEmployeeId],
  );

  const pendingMaterialNotes = useMemo(
    () =>
      employeeMaterialNotes.filter(
        (n) =>
          n.status !== 'Cancelada pelo Admin' &&
          n.financialDecision !== 'cancelled' &&
          !n.clientId &&
          n.usageScope !== 'Cliente / Obra' &&
          (isAdmin || n.employeeId === currentUser.id) &&
          (n.status !== 'Concluída e Assinada' || n.financialDecision === 'pending_admin'),
      ),
    [employeeMaterialNotes, isAdmin, currentUser.id],
  );

  const pendingToolCheckoutNotes = useMemo(
    () =>
      toolNotes.filter(
        (n) =>
          n.status !== 'Cancelada pelo Admin' &&
          n.financialDecision !== 'cancelled' &&
          (isAdmin || n.employeeId === currentUser.id) &&
          n.status === 'Aguardando Assinatura (Retirada)',
      ),
    [toolNotes, isAdmin, currentUser.id],
  );

  const addMaterialToDraft = (item: MaterialCatalogItem) => {
    setDraftMatItems((prev) => {
      const existing = prev.find((d) => d.materialId === item.id);
      if (existing) {
        return prev.map((d) =>
          d.materialId === item.id ? { ...d, quantity: d.quantity + 1 } : d,
        );
      }
      return [
        ...prev,
        {
          materialId: item.id,
          name: item.name,
          unit: item.unit,
          quantity: 1,
          unitPrice: item.unitPrice,
        },
      ];
    });
  };

  const addToolToDraft = (tool: ToolCatalogItem) => {
    const avail = availabilityMap.get(tool.id)?.available ?? tool.quantity;
    if (avail <= 0) return;
    setDraftToolItems((prev) => {
      const existing = prev.find((d) => d.toolId === tool.id);
      if (existing) {
        return prev.map((d) =>
          d.toolId === tool.id
            ? { ...d, quantity: Math.min(avail, d.quantity + 1), maxAvail: avail }
            : d,
        );
      }
      return [
        ...prev,
        {
          toolId: tool.id,
          name: tool.name,
          unit: tool.unit,
          quantity: 1,
          maxAvail: avail,
          unitPrice: tool.unitPrice,
          patrimonyCode: tool.patrimonyCode,
        },
      ];
    });
  };

  const handleAdminAddMaterialAndSelect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setError(null);
    setSavingNewMat(true);
    try {
      const created = await apiFetch<MaterialCatalogItem>('/api/admin/material-catalog', {
        method: 'POST',
        body: JSON.stringify({
          name: newMatName,
          category: newMatCategory,
          unit: newMatUnit,
          quantity: Number(newMatQty) || 1,
          unitPrice: Number(newMatPrice),
        }),
      });
      addMaterialToDraft(created);
      setNewMatName('');
      setNewMatQty('1');
      setNewMatPrice('');
      setShowNewMatForm(false);
      await onRefresh();
      setFeedback(`Material "${created.name}" adicionado ao catálogo e incluído na nota!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao adicionar material.');
    } finally {
      setSavingNewMat(false);
    }
  };

  const handleCreateMaterialNote = async (sig: InspectionSignature) => {
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      const created = await apiFetch<EmployeeMaterialNote>('/api/employee-material-notes', {
        method: 'POST',
        body: JSON.stringify({
          purpose,
          usageScope,
          employeeId: isAdmin ? selectedEmployeeId : currentUser.id,
          items: draftMatItems,
          notes: notesText || undefined,
          signature: sig,
        }),
      });
      setDraftMatItems([]);
      setNotesText('');
      setShowSignStep(false);
      await onRefresh();
      setFeedback(
        purpose === 'Devolução ao Almoxarifado'
          ? `Nota de devolução ${created.noteNumber} registrada e enviada para confirmação!`
          : isAdmin
            ? `Nota de material ${created.noteNumber} (${created.usageScope || 'Uso Geral'}) gerada, assinada e lançada no Financeiro!`
            : `Nota de material ${created.noteNumber} (${created.usageScope || 'Uso Geral'}) gerada e assinada!`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao gerar nota de material.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateToolNote = async (sig: InspectionSignature) => {
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      const created = await apiFetch<ToolNote>('/api/tool-notes', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: isAdmin ? selectedEmployeeId : currentUser.id,
          items: draftToolItems.map((d) => ({ toolId: d.toolId, quantity: d.quantity })),
          notes: notesText || undefined,
          signature: sig,
        }),
      });
      setDraftToolItems([]);
      setNotesText('');
      setShowSignStep(false);
      await onRefresh();
      setFeedback(
        isAdmin
          ? `Nota de ferramentas ${created.noteNumber} (Uso Geral) emitida e lançada no Financeiro até devolução!`
          : `Nota de ferramentas ${created.noteNumber} (Uso Geral) emitida com devolução obrigatória!`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao emitir nota de ferramentas.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignExistingMatNote = async (noteId: string, sig: InspectionSignature) => {
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      const updated = await apiFetch<EmployeeMaterialNote>(
        `/api/employee-material-notes/${noteId}/sign`,
        {
          method: 'POST',
          body: JSON.stringify({ signature: sig }),
        },
      );
      setSigningMatNoteId(null);
      await onRefresh();
      setFeedback(`Nota ${updated.noteNumber} assinada com sucesso!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao assinar nota de material.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturnMaterialNote = async (noteId: string, sig: InspectionSignature) => {
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      const updated = await apiFetch<EmployeeMaterialNote>(
        `/api/employee-material-notes/${noteId}/return`,
        {
          method: 'POST',
          body: JSON.stringify({
            signature: sig,
            returnNotes: matReturnNotes.trim() || undefined,
          }),
        },
      );
      setReturningMatNoteId(null);
      setMatReturnNotes('');
      await onRefresh();
      setFeedback(`Devolução registrada na nota ${updated.noteNumber}!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar devolução.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminFinancialDecision = async (noteId: string, sig: InspectionSignature) => {
    if (!isAdmin) return;
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      const parsedAmount = Number(decisionAmount.replace(',', '.'));
      const updated = await apiFetch<EmployeeMaterialNote>(
        `/api/admin/employee-material-notes/${noteId}/financial-decision`,
        {
          method: 'POST',
          body: JSON.stringify({
            decision: decisionChoice,
            customAmount:
              decisionChoice !== 'no_charge_authorized' &&
              Number.isFinite(parsedAmount) &&
              parsedAmount >= 0 &&
              decisionAmount.trim() !== ''
                ? parsedAmount
                : undefined,
            note: decisionComment.trim() || undefined,
            signature: sig,
          }),
        },
      );
      setDecidingMatNoteId(null);
      setDecisionComment('');
      setDecisionAmount('');
      await onRefresh();
      setFeedback(
        decisionChoice === 'no_charge_authorized'
          ? `Nota ${updated.noteNumber} autorizada sem desconto e registrada no Histórico!`
          : `Decisão financeira registrada na nota ${updated.noteNumber}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar decisão financeira.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteToolAction = async (sig: InspectionSignature) => {
    if (!toolAction) return;
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      if (toolAction.type === 'sign-checkout') {
        const res = await apiFetch<ToolNote>(`/api/tool-notes/${toolAction.noteId}/sign-checkout`, {
          method: 'POST',
          body: JSON.stringify({ signature: sig }),
        });
        setFeedback(`Retirada assinada na nota ${res.noteNumber}! (${res.status})`);
      } else {
        const res = await apiFetch<ToolNote>(`/api/tool-notes/${toolAction.noteId}/return`, {
          method: 'POST',
          body: JSON.stringify({
            signature: sig,
            returnNotes: toolReturnNotes.trim() || undefined,
          }),
        });
        setFeedback(`Devolução registrada na nota ${res.noteNumber}! (${res.status})`);
      }
      setToolAction(null);
      setToolReturnNotes('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao assinar nota de ferramenta.');
    } finally {
      setSubmitting(false);
    }
  };

  const addMaterialToClientDraft = (item: MaterialCatalogItem) => {
    setClientDraftItems((prev) => {
      const existing = prev.find((d) => d.materialId === item.id);
      if (existing) {
        return prev.map((d) =>
          d.materialId === item.id ? { ...d, quantity: d.quantity + 1 } : d,
        );
      }
      return [
        ...prev,
        {
          materialId: item.id,
          name: item.name,
          unit: item.unit,
          quantity: 1,
          unitPrice: item.unitPrice,
        },
      ];
    });
  };

  const handleCaptureExtraClientPhotos = async (files: File[]) => {
    if (files.length === 0) return;
    setError(null);
    try {
      const added: ServiceRequestMedia[] = [];
      for (const file of files) {
        const dataUrl = await readCompactWarehouseImage(file);
        added.push({
          id: `cmat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'image',
          dataUrl,
          name: file.name,
          sizeBytes: file.size,
          uploadedAt: new Date().toISOString(),
        });
      }
      setClientExtraMedia((prev) => [...prev, ...added].slice(0, 8));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao capturar foto.');
    }
  };

  const handleCreateClientMaterialNote = async (sig: InspectionSignature) => {
    if (!expandedJob) return;
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      const combinedMediaMap = new Map<string, ServiceRequestMedia>();
      for (const m of expandedJob.media) {
        combinedMediaMap.set(m.id || m.dataUrl, m);
      }
      for (const m of clientExtraMedia) {
        combinedMediaMap.set(m.id || m.dataUrl, m);
      }

      const created = await apiFetch<EmployeeMaterialNote>('/api/employee-material-notes', {
        method: 'POST',
        body: JSON.stringify({
          purpose: 'Retirar do Almoxarifado',
          usageScope: 'Cliente / Obra',
          employeeId: isAdmin ? selectedEmployeeId : currentUser.id,
          clientId: expandedJob.clientId,
          appointmentId: expandedJob.appointmentId,
          appointmentTitle: `${expandedJob.serviceName}${expandedJob.roomName ? ` — ${expandedJob.roomName}` : ''}`,
          inspectionId: expandedJob.inspectionId,
          serviceRequestId: expandedJob.serviceRequestId,
          protocol: expandedJob.protocol,
          scheduledDate: expandedJob.date,
          scheduledTime: expandedJob.time,
          serviceName: expandedJob.serviceName,
          roomName: expandedJob.roomName,
          media: Array.from(combinedMediaMap.values()),
          items: clientDraftItems,
          notes: clientNotesText.trim() || undefined,
          signature: sig,
        }),
      });
      setClientDraftItems([]);
      setClientNotesText('');
      setClientExtraMedia([]);
      setShowClientSignStep(false);
      await onRefresh();
      setFeedback(
        `Nota de Cliente ao Almoxarifado ${created.noteNumber} para ${expandedJob.clientName} assinada e enviada ao Almoxarifado e ao Cliente!`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao gerar nota de cliente.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelToolNote = async (noteId: string) => {
    if (!isAdmin) return;
    setError(null);
    try {
      await apiFetch(`/api/tool-notes/${noteId}`, { method: 'DELETE' });
      await onRefresh();
      setFeedback('Nota de ferramenta cancelada pelo Administrador.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cancelar nota.');
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {feedback && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* SEPARAÇÃO: GERAR NOTAS AVULSAS DO ALMOXARIFADO vs GERAR NOTAS DE CLIENTE AO ALMOXARIFADO */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E2E7E4] dark:border-[#262B29] pb-3">
        <button
          type="button"
          onClick={() => setNoteOriginMode('avulso')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
            noteOriginMode === 'avulso'
              ? 'bg-[#161918] dark:bg-[#262B29] text-white'
              : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
          }`}
        >
          <Package className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
          Gerar Notas Avulsas do Almoxarifado
        </button>

        <button
          type="button"
          onClick={() => setNoteOriginMode('client')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
            noteOriginMode === 'client'
              ? 'bg-[#161918] dark:bg-[#262B29] text-white'
              : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
          }`}
        >
          <Users className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
          Gerar Notas de Cliente ao Almoxarifado ({scheduledClientJobs.length})
        </button>
      </div>

      {noteOriginMode === 'client' ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                  Gerar Notas de Cliente ao Almoxarifado (Vistoria de Serviço / Atendimentos)
                </h3>
                <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1] mt-0.5">
                  Serviços e Vistorias de Serviço agendados (sem Vistoria Inicial nem ferramentas). Clique no quadradinho do cliente para separar os materiais e enviar a nota para o Almoxarifado e para o Cliente.
                </p>
              </div>

              {!isAdmin && (
                <a
                  href={toWhatsappBusinessHref(
                    SUPPORT_WHATSAPP_NUMBER,
                    `Olá! Sou ${currentUser.name} (Fabik Reformas) e preciso de suporte sobre nota de materiais de cliente agendado.`,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] shrink-0"
                >
                  <MessageCircle className="h-4 w-4 text-[#10B981]" />
                  WhatsApp Business (Suporte)
                  <ExternalLink className="h-3 w-3 opacity-80" />
                </a>
              )}
            </div>

            {/* Filtro por Cliente + Pesquisa */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
              <div className="sm:col-span-5 flex items-center gap-2">
                <Filter className="h-4 w-4 text-[#161918] dark:text-[#F8FAF9] shrink-0" />
                <select
                  value={clientFilterId}
                  onChange={(e) => {
                    setClientFilterId(e.target.value);
                    setExpandedScheduleJobKey(null);
                  }}
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9]"
                >
                  <option value="all">
                    Filtrar por Cliente — Todos ({scheduledClientJobs.length})
                  </option>
                  {scheduledClientsOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.count})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-5 relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
                <input
                  type="text"
                  value={clientJobSearch}
                  onChange={(e) => setClientJobSearch(e.target.value)}
                  placeholder="Pesquisar cliente, serviço, cômodo ou protocolo..."
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] pl-9 pr-3 py-2 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:bg-white focus:outline-none"
                />
              </div>

              {isAdmin && (
                <div className="sm:col-span-2">
                  <select
                    value={selectedEmployeeId}
                    onChange={(e) => setSelectedEmployeeId(e.target.value)}
                    aria-label="Funcionário responsável pela retirada"
                    className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9]"
                  >
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Grade de Quadradinhos Pequenininhos */}
            {filteredScheduledJobs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-6 text-center text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                Nenhum serviço agendado para cliente encontrado neste filtro. Quando o Administrador agendar uma solicitação na Agenda/Chamados, ela aparecerá aqui.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                {filteredScheduledJobs.map((job) => {
                  const isExpanded = expandedScheduleJobKey === job.jobKey;
                  const existingNotesCount = employeeMaterialNotes.filter(
                    (n) =>
                      n.status !== 'Cancelada pelo Admin' &&
                      ((job.appointmentId && n.appointmentId === job.appointmentId) ||
                        (job.serviceRequestId && n.serviceRequestId === job.serviceRequestId)),
                  ).length;

                  return (
                    <button
                      key={job.jobKey}
                      type="button"
                      onClick={() => {
                        if (isExpanded) {
                          setExpandedScheduleJobKey(null);
                        } else {
                          setExpandedScheduleJobKey(job.jobKey);
                          setClientDraftItems([]);
                          setClientNotesText('');
                          setClientExtraMedia([]);
                          setShowClientSignStep(false);
                        }
                      }}
                      className={`text-left rounded-lg border p-2.5 transition cursor-pointer flex flex-col justify-between gap-1 min-h-[76px] ${
                        isExpanded
                          ? 'border-[#161918] dark:border-[#10B981]/70 bg-emerald-50 dark:bg-emerald-950/35 ring-2 ring-[#161918] dark:ring-[#10B981]'
                          : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#FFFFFF] dark:hover:bg-[#262B29]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] truncate leading-tight">
                          {job.clientName}
                        </p>
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9] shrink-0" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        )}
                      </div>
                      <p className="text-[10px] font-medium text-[#262B29] dark:text-[#D5DDD9] truncate">
                        {job.serviceName}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[9px] font-mono-num text-[#5C6561] dark:text-[#9CA6A1] pt-0.5">
                        <span className="truncate">
                          {job.date ? formatDateBR(job.date) : 'Agendado'}
                          {job.time ? ` ${job.time}` : ''}
                        </span>
                        <span className="inline-flex items-center gap-1 shrink-0">
                          {job.media.length > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 dark:bg-amber-950/55 px-1 py-0.5 font-bold text-amber-900 dark:text-amber-200">
                              <Camera className="h-2.5 w-2.5" />
                              {job.media.length}
                            </span>
                          )}
                          {existingNotesCount > 0 && (
                            <span className="rounded bg-[#161918] dark:bg-[#262B29] px-1 py-0.5 font-bold text-white">
                              {existingNotesCount}
                            </span>
                          )}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Espaço Grande Expandido ao Clicar no Quadradinho */}
            {expandedJob && (
              <div className="rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#161918] dark:bg-[#262B29] px-2 py-0.5 text-[10px] font-bold text-[#10B981]">
                        {expandedJob.status}
                      </span>
                      {expandedJob.protocol && (
                        <span className="rounded bg-[#EEF2F0] dark:bg-[#262B29] px-2 py-0.5 text-[10px] font-mono-num font-bold text-[#262B29] dark:text-[#D5DDD9]">
                          {expandedJob.protocol}
                        </span>
                      )}
                      {expandedJob.date && (
                        <span className="text-xs font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {formatDateBR(expandedJob.date)} {expandedJob.time && `às ${expandedJob.time}`}
                        </span>
                      )}
                    </div>
                    <h4 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                      {expandedJob.clientName} — {expandedJob.serviceName}
                    </h4>
                    <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                      {expandedJob.roomName && (
                        <>
                          Cômodo: <strong className="text-[#161918] dark:text-[#F8FAF9]">{expandedJob.roomName}</strong> ·{' '}
                        </>
                      )}
                      {expandedJob.clientAddress && <>Endereço: {expandedJob.clientAddress} · </>}
                      {expandedJob.assignedEmployeeNames.length > 0 && (
                        <>Equipe: {expandedJob.assignedEmployeeNames.join(', ')}</>
                      )}
                    </p>
                    {expandedJob.notes && (
                      <p className="text-xs text-[#262B29] dark:text-[#D5DDD9] bg-[#F8FAF9] dark:bg-[#262B29] rounded px-2.5 py-1.5 border border-[#E2E7E4] dark:border-[#262B29]">
                        Detalhes do chamado: {expandedJob.notes}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedScheduleJobKey(null)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer shrink-0"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                    Diminuir
                  </button>
                </div>

                {/* Fotos/Vídeos enviados no serviço + anexo extra */}
                <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-1.5">
                      <Camera className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                      Fotos do Atendimento / Serviço ({expandedJob.media.length + clientExtraMedia.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => setCameraOpenForClientJob(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 cursor-pointer"
                    >
                      <Camera className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                      Tirar Foto na Hora
                    </button>
                  </div>

                  {expandedJob.media.length === 0 && clientExtraMedia.length === 0 ? (
                    <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                      Nenhuma foto enviada no chamado pelo cliente ainda. Use o botão ao lado se quiser anexar foto antes de enviar ao almoxarifado.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {expandedJob.media.map((med, idx) => (
                        <RequestMediaThumb
                          key={med.id || `job-med-${idx}`}
                          media={med}
                          sizeClass="h-16 w-16"
                          borderClass="border-[#D4DDD8] dark:border-[#353D3A]"
                          showSize={med.type === 'video'}
                          onClick={() => setLightboxMedia(med)}
                        />
                      ))}
                      {clientExtraMedia.map((med) => (
                        <div key={med.id} className="relative">
                          <RequestMediaThumb
                            media={med}
                            sizeClass="h-16 w-16"
                            borderClass="border-[#10B981]"
                            onClick={() => setLightboxMedia(med)}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setClientExtraMedia((prev) =>
                                prev.filter((x) => x.id !== med.id),
                              )
                            }
                            aria-label="Remover foto extra"
                            className="absolute -right-1 -top-1 rounded-full bg-red-600 p-0.5 text-white shadow cursor-pointer"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Selecionar Materiais para este Cliente */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setClientMatCatFilter('Todas')}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                        clientMatCatFilter === 'Todas'
                          ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                          : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                      }`}
                    >
                      Todas Categorias
                    </button>
                    {resolvedMaterialCategories.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setClientMatCatFilter(c)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                          clientMatCatFilter === c
                            ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                            : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-3 space-y-2.5">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
                        <input
                          type="text"
                          value={clientMatSearch}
                          onChange={(e) => setClientMatSearch(e.target.value)}
                          placeholder="Buscar material para separar para este cliente..."
                          className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] pl-9 pr-3 py-2 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                        />
                      </div>
                      <div className="max-h-60 overflow-y-auto divide-y divide-[#E2E7E4]/75 dark:divide-[#262B29]">
                        {filteredClientMaterials.map((m) => (
                          <div
                            key={m.id}
                            className="py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-[#161918] dark:text-[#F8FAF9] truncate">{m.name}</p>
                              <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                                {m.category} ·{' '}
                                {isAdmin ? (
                                  <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                                    {formatCurrencyBRL(m.unitPrice)}/{m.unit}
                                  </span>
                                ) : (
                                  <span>{m.unit}</span>
                                )}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => addMaterialToClientDraft(m)}
                              className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 cursor-pointer shrink-0"
                            >
                              + Selecionar
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-col justify-between space-y-3">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                            Lista de Materiais para {expandedJob.clientName} ({clientDraftItems.length})
                          </p>
                          {isAdmin && (
                            <span className="font-mono-num text-sm font-extrabold text-[#161918] dark:text-[#F8FAF9]">
                              Total: {formatCurrencyBRL(clientDraftTotal)}
                            </span>
                          )}
                        </div>

                        {clientDraftItems.length === 0 ? (
                          <p className="py-8 text-center text-xs text-[#747E7A] dark:text-[#747E7A]">
                            Selecione ao lado os materiais que vai precisar levar para este cliente.
                          </p>
                        ) : (
                          <div className="max-h-48 overflow-y-auto divide-y divide-[#EEF2F0] dark:divide-[#262B29]">
                            {clientDraftItems.map((item) => (
                              <div
                                key={item.materialId}
                                className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="font-semibold text-[#161918] dark:text-[#F8FAF9] truncate">
                                    {item.name}
                                  </p>
                                  <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                                    {isAdmin ? (
                                      <>
                                        {formatCurrencyBRL(item.unitPrice)}/{item.unit} · Subtotal:{' '}
                                        <strong className="text-[#161918] dark:text-[#F8FAF9]">
                                          {formatCurrencyBRL(item.quantity * item.unitPrice)}
                                        </strong>
                                      </>
                                    ) : (
                                      <span>
                                        Qtd.: {item.quantity} {item.unit}
                                      </span>
                                    )}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0.01"
                                    value={item.quantity}
                                    onChange={(e) => {
                                      const q = Math.max(0.01, Number(e.target.value) || 0.01);
                                      setClientDraftItems((prev) =>
                                        prev.map((d) =>
                                          d.materialId === item.materialId
                                            ? { ...d, quantity: q }
                                            : d,
                                        ),
                                      );
                                    }}
                                    className="w-16 rounded border border-[#D4DDD8] dark:border-[#353D3A] px-2 py-1 text-xs font-mono-num text-center"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setClientDraftItems((prev) =>
                                        prev.filter((d) => d.materialId !== item.materialId),
                                      )
                                    }
                                    className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:text-red-600 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="space-y-2 border-t border-[#EEF2F0] dark:border-[#262B29] pt-2">
                        <input
                          type="text"
                          value={clientNotesText}
                          onChange={(e) => setClientNotesText(e.target.value)}
                          placeholder="Observações para separação no almoxarifado (opcional)..."
                          className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-1.5 text-xs"
                        />

                        {!showClientSignStep ? (
                          <button
                            type="button"
                            disabled={clientDraftItems.length === 0}
                            onClick={() => setShowClientSignStep(true)}
                            className="w-full rounded-lg bg-[#10B981] px-4 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-50 cursor-pointer"
                          >
                            {isAdmin
                              ? `Assinar e Enviar Nota ao Almoxarifado e ao Cliente (${formatCurrencyBRL(clientDraftTotal)})`
                              : 'Assinar e Enviar Nota ao Almoxarifado e ao Cliente'}
                          </button>
                        ) : (
                          <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-2">
                            <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                              Assinatura ({isAdmin ? 'Administrador' : 'Funcionário'})
                            </p>
                            <DigitalSignaturePad
                              defaultSignerName={currentUser.name}
                              declarationText={`Confirmo a separação dos materiais listados acima para o serviço agendado de ${expandedJob.clientName} (${expandedJob.serviceName}) e o envio para o Almoxarifado e para o Cliente.`}
                              submitLabel="Assinar e Enviar ao Almoxarifado e Cliente"
                              submitVariant="primary"
                              submitting={submitting}
                              onCancel={() => setShowClientSignStep(false)}
                              onConfirm={handleCreateClientMaterialNote}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
            <LiveCameraModal
              open={cameraOpenForClientJob}
              title="Foto Extra do Atendimento (Câmera ou Galeria)"
              maxCount={Math.max(1, 8 - clientExtraMedia.length)}
              onClose={() => setCameraOpenForClientJob(false)}
              onConfirm={handleCaptureExtraClientPhotos}
            />
          </div>
        </div>
      ) : (
        <>
          {/* PAINEL AVULSO: NOVA NOTA DE MATERIAL ALMOXARIFADO */}
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                  Nova Nota de Material — Almoxarifado
                </h3>
                <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1] mt-0.5">
                  {isAdmin
                    ? 'Emita retiradas ou devoluções avulsas do almoxarifado selecionando Material ou Ferramenta.'
                    : 'Escolha se vai retirar ou devolver no almoxarifado e selecione Material ou Ferramenta.'}
                </p>
              </div>

              {isAdmin ? (
                activeNoteType === 'materials' && (
                  <button
                    type="button"
                    onClick={() => setShowNewMatForm((p) => !p)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 cursor-pointer shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                    Adicionar Material (Admin)
                  </button>
                )
              ) : (
                <a
                  href={toWhatsappBusinessHref(
                    SUPPORT_WHATSAPP_NUMBER,
                    `Olá! Sou ${currentUser.name} (Fabik Reformas) e estou enviando uma mensagem para o suporte sobre nota avulsa no almoxarifado.`,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] shrink-0"
                >
                  <MessageCircle className="h-4 w-4 text-[#10B981]" />
                  WhatsApp Business (Suporte)
                  <ExternalLink className="h-3 w-3 opacity-80" />
                </a>
              )}
            </div>

        {isAdmin && showNewMatForm && activeNoteType === 'materials' && (
          <form
            onSubmit={handleAdminAddMaterialAndSelect}
            className="rounded-lg border border-[#10B981] bg-amber-50/40 dark:bg-amber-950/25 p-4 space-y-3"
          >
            <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
              Cadastrar Novo Material no Catálogo (Admin):
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-4">
                <input
                  type="text"
                  required
                  value={newMatName}
                  onChange={(e) => setNewMatName(e.target.value)}
                  placeholder="Nome do material *"
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <select
                  value={newMatCategory}
                  onChange={(e) => setNewMatCategory(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2 py-1.5 text-xs"
                >
                  {resolvedMaterialCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={newMatQty}
                  onChange={(e) => setNewMatQty(e.target.value)}
                  placeholder="Qtd"
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-mono-num"
                />
              </div>
              <div className="sm:col-span-2">
                <input
                  type="text"
                  required
                  value={newMatUnit}
                  onChange={(e) => setNewMatUnit(e.target.value)}
                  placeholder="un / m"
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={newMatPrice}
                  onChange={(e) => setNewMatPrice(e.target.value)}
                  placeholder="Valor R$ *"
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-mono-num"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewMatForm(false)}
                className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs text-[#4B5450] dark:text-[#BCC7C2] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingNewMat}
                className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                {savingNewMat ? 'Salvando...' : 'Salvar e Incluir na Nota'}
              </button>
            </div>
          </form>
        )}

        {/* 1) FINALIDADE DA NOTA · 2) QUAL TIPO · 3) PARA QUÊ */}
        <div className="space-y-4">
          <div className={`grid grid-cols-1 ${isAdmin ? 'md:grid-cols-2' : ''} gap-4`}>
            <div>
              <label className="block text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] mb-1.5">
                Finalidade da Nota *
              </label>
              <select
                value={purpose}
                onChange={(e) => {
                  setPurpose(
                    e.target.value as 'Retirar do Almoxarifado' | 'Devolução ao Almoxarifado',
                  );
                  setShowSignStep(false);
                }}
                className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9]"
              >
                <option value="Retirar do Almoxarifado">Retirar do Almoxarifado</option>
                <option value="Devolução ao Almoxarifado">Devolução ao Almoxarifado</option>
              </select>
            </div>

            {isAdmin && (
              <div>
                <label className="block text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] mb-1.5">
                  Funcionário Responsável *
                </label>
                <select
                  value={selectedEmployeeId}
                  onChange={(e) => setSelectedEmployeeId(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2.5 text-xs font-semibold text-[#222725] dark:text-[#EEF2F0]"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <span className="block text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] mb-1.5">
              Qual Tipo? *
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeNoteType('materials')}
                className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-bold transition-colors cursor-pointer ${
                  activeNoteType === 'materials'
                    ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                    : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                }`}
              >
                <Package className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                Material
              </button>
              <button
                type="button"
                onClick={() => onChangeNoteType('tools')}
                className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-bold transition-colors cursor-pointer ${
                  activeNoteType === 'tools'
                    ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                    : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
                }`}
              >
                <Wrench className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                Ferramenta
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] mb-1.5">
              Para quê? *
            </label>
            {activeNoteType === 'tools' ? (
              <select
                value="Uso Geral"
                disabled
                className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#F8FAF9] dark:bg-[#262B29] px-3 py-2.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9]"
              >
                <option value="Uso Geral">Uso Geral (Ferramenta — devolução obrigatória)</option>
              </select>
            ) : (
              <select
                value={usageScope}
                onChange={(e) => setUsageScope(e.target.value as 'Uso Geral' | 'Estoque Interno')}
                className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9]"
              >
                <option value="Uso Geral">Uso Geral</option>
                <option value="Estoque Interno">Estoque Interno</option>
              </select>
            )}
          </div>
        </div>

        {/* CONTEÚDO DINÂMICO POR FINALIDADE + QUAL TIPO */}
        {activeNoteType === 'tools' && purpose === 'Devolução ao Almoxarifado' ? (
          <div className="space-y-4 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
            <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-2.5 text-xs text-amber-950 dark:text-amber-100">
              {isAdmin
                ? 'Ferramentas têm devolução obrigatória. Selecione abaixo a nota que está em posse para assinar a devolução ao almoxarifado e baixar do Financeiro.'
                : 'Ferramentas têm devolução obrigatória. Selecione abaixo a nota que está em posse para assinar a devolução ao almoxarifado.'}
            </div>

            {openToolsForReturn.length === 0 ? (
              <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-6 text-center text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                Nenhuma ferramenta em posse pendente de devolução no momento.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {openToolsForReturn.map((note) => {
                  const isReturningThis =
                    toolAction?.type === 'return' && toolAction.noteId === note.id;
                  const canSignReturn =
                    (isAdmin && !note.adminReturnSignature) ||
                    (!isAdmin && note.employeeId === currentUser.id && !note.employeeReturnSignature);
                  const isExpanded = isReturningThis || expandedReturnToolNoteIds.has(note.id);

                  if (!isExpanded) {
                    return (
                      <button
                        key={note.id}
                        type="button"
                        onClick={() => toggleGenSet(setExpandedReturnToolNoteIds, note.id)}
                        className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-start justify-between gap-2 w-full">
                          <div className="min-w-0">
                            <p className="text-[11px] font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                              {note.noteNumber}
                            </p>
                            <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate mt-0.5">
                              {note.employeeName}
                            </p>
                          </div>
                          <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0 mt-0.5" />
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px] font-mono-num w-full">
                          <span className="text-[#5C6561] dark:text-[#9CA6A1]">{note.items.length} item(ns)</span>
                          <span className="font-bold text-amber-800 dark:text-amber-300">
                            {isAdmin
                              ? formatCurrencyBRL(getToolNoteFinancialValue(note))
                              : 'Em posse'}
                          </span>
                        </div>
                      </button>
                    );
                  }

                  return (
                    <div
                      key={note.id}
                      className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-3 text-xs shadow-sm"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          if (isReturningThis) {
                            setToolAction(null);
                            setToolReturnNotes('');
                          }
                          setExpandedReturnToolNoteIds((prev) => {
                            const next = new Set(prev);
                            next.delete(note.id);
                            return next;
                          });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            if (isReturningThis) {
                              setToolAction(null);
                              setToolReturnNotes('');
                            }
                            setExpandedReturnToolNoteIds((prev) => {
                              const next = new Set(prev);
                              next.delete(note.id);
                              return next;
                            });
                          }
                        }}
                        className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer"
                      >
                        <div>
                          <p className="font-bold text-sm text-[#161918] dark:text-[#F8FAF9]">
                            {note.noteNumber} · {note.employeeName} · {note.status}
                          </p>
                          <p className="text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                            Retirada em: {formatDateTimeShort(note.checkoutDate || note.checkoutRequestedAt)}
                            {isAdmin && (
                              <>
                                {' '}
                                · Valor no Financeiro:{' '}
                                <strong className="text-amber-800 dark:text-amber-300">
                                  {formatCurrencyBRL(getToolNoteFinancialValue(note))}
                                </strong>
                              </>
                            )}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {canSignReturn && !isReturningThis && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setToolAction({ type: 'return', noteId: note.id });
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Assinar Devolução
                            </button>
                          )}
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                            <ChevronUp className="h-4 w-4" />
                            Recolher
                          </span>
                        </div>
                      </div>

                      <div className="rounded border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-2.5 space-y-1 font-mono-num">
                        {note.items.map((it) => (
                          <div key={it.toolId} className="flex justify-between">
                            <span>
                              {it.quantity} {it.unit} × {it.name}
                            </span>
                            {isAdmin && (
                              <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                {formatCurrencyBRL(it.quantity * it.unitPrice)}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>

                      {isReturningThis && (
                        <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2.5">
                          <input
                            type="text"
                            value={toolReturnNotes}
                            onChange={(e) => setToolReturnNotes(e.target.value)}
                            placeholder="Observação na devolução (opcional)..."
                            className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-1.5 text-xs"
                          />
                          <DigitalSignaturePad
                            defaultSignerName={currentUser.name}
                            declarationText={`Confirmo a devolução das ferramentas da nota ${note.noteNumber} ao almoxarifado.`}
                            submitLabel="Assinar Devolução"
                            submitVariant="primary"
                            submitting={submitting}
                            onCancel={() => {
                              setToolAction(null);
                              setToolReturnNotes('');
                            }}
                            onConfirm={handleCompleteToolAction}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeNoteType === 'tools' ? (
          /* RETIRAR FERRAMENTA DO ALMOXARIFADO */
          <div className="space-y-4 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setToolCatFilter('Todas')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                  toolCatFilter === 'Todas'
                    ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                    : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                }`}
              >
                Todos os Catálogos
              </button>
              {resolvedToolCategories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setToolCatFilter(c)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                    toolCatFilter === c
                      ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                      : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-3 space-y-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
                  <input
                    type="text"
                    value={searchToolCatalog}
                    onChange={(e) => setSearchToolCatalog(e.target.value)}
                    placeholder="Pesquisar ferramenta com lupinha..."
                    className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] pl-9 pr-3 py-2 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-[#E2E7E4]/75 dark:divide-[#262B29]">
                  {filteredTools.map((t) => {
                    const av = availabilityMap.get(t.id);
                    const avail = av?.available ?? t.quantity;
                    return (
                      <div
                        key={t.id}
                        className="py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#161918] dark:text-[#F8FAF9] truncate">{t.name}</p>
                          <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                            {t.category} ·{' '}
                            {isAdmin && (
                              <>
                                <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  {formatCurrencyBRL(t.unitPrice)}/{t.unit}
                                </span>{' '}
                                ·{' '}
                              </>
                            )}
                            <span
                              className={`font-mono-num font-bold ${
                                avail > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                              }`}
                            >
                              Disp.: {avail}/{t.quantity}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={avail <= 0}
                          onClick={() => addToolToDraft(t)}
                          className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 disabled:opacity-40 cursor-pointer shrink-0"
                        >
                          {avail > 0 ? '+ Selecionar' : 'Indisp.'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                      Ferramentas Selecionadas ({draftToolItems.length})
                    </p>
                    {isAdmin && (
                      <span className="font-mono-num text-sm font-extrabold text-[#161918] dark:text-[#F8FAF9]">
                        Total: {formatCurrencyBRL(toolDraftTotal)}
                      </span>
                    )}
                  </div>

                  {draftToolItems.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[#747E7A] dark:text-[#747E7A]">
                      Selecione ao lado as ferramentas para retirar (Uso Geral).
                    </p>
                  ) : (
                    <div className="max-h-52 overflow-y-auto divide-y divide-[#EEF2F0] dark:divide-[#262B29]">
                      {draftToolItems.map((d) => (
                        <div
                          key={d.toolId}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-[#161918] dark:text-[#F8FAF9] truncate">{d.name}</p>
                            <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                              {isAdmin ? (
                                <>
                                  {formatCurrencyBRL(d.unitPrice)}/{d.unit} · Disp.: {d.maxAvail} · Subtotal:{' '}
                                  <strong className="text-[#161918] dark:text-[#F8FAF9]">
                                    {formatCurrencyBRL(d.quantity * d.unitPrice)}
                                  </strong>
                                </>
                              ) : (
                                <span>
                                  Disp.: {d.maxAvail} {d.unit}
                                </span>
                              )}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={1}
                              max={d.maxAvail}
                              value={d.quantity}
                              onChange={(e) => {
                                const q = Math.min(
                                  d.maxAvail,
                                  Math.max(1, Math.round(Number(e.target.value) || 1)),
                                );
                                setDraftToolItems((prev) =>
                                  prev.map((x) =>
                                    x.toolId === d.toolId ? { ...x, quantity: q } : x,
                                  ),
                                );
                              }}
                              className="w-16 rounded border border-[#D4DDD8] dark:border-[#353D3A] px-2 py-1 text-xs font-mono-num text-center"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setDraftToolItems((prev) =>
                                  prev.filter((x) => x.toolId !== d.toolId),
                                )
                              }
                              className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2 border-t border-[#EEF2F0] dark:border-[#262B29] pt-2">
                  <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-950 dark:text-amber-100 flex items-start gap-2">
                    <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#161918] dark:text-[#F8FAF9]" />
                    <span>
                      {isAdmin ? (
                        <>
                          Ferramenta é devolução obrigatória: o valor integral de{' '}
                          <strong className="font-mono-num">{formatCurrencyBRL(toolDraftTotal)}</strong>{' '}
                          entra em <strong>Financeiro do Almoxarifado (Ferramentas)</strong> até a devolução assinada ou liberação do Administrador.
                        </>
                      ) : (
                        'Ferramenta é de devolução obrigatória ao almoxarifado após o uso.'
                      )}
                    </span>
                  </div>

                  <input
                    type="text"
                    value={notesText}
                    onChange={(e) => setNotesText(e.target.value)}
                    placeholder="Observações (ex.: uso na obra, estado da ferramenta)..."
                    className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-1.5 text-xs"
                  />

                  {!showSignStep ? (
                    <button
                      type="button"
                      disabled={draftToolItems.length === 0}
                      onClick={() => setShowSignStep(true)}
                      className="w-full rounded-lg bg-[#10B981] px-4 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-50 cursor-pointer"
                    >
                      {isAdmin
                        ? `Assinar Retirada de Ferramenta (${formatCurrencyBRL(toolDraftTotal)})`
                        : 'Assinar Retirada de Ferramenta'}
                    </button>
                  ) : (
                    <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-2">
                      <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                        Assinatura Digital ({isAdmin ? 'Almoxarifado / Admin' : 'Funcionário'})
                      </p>
                      <DigitalSignaturePad
                        defaultSignerName={currentUser.name}
                        declarationText={
                          isAdmin
                            ? `Confirmo a retirada das ferramentas (Uso Geral) no valor total de ${formatCurrencyBRL(toolDraftTotal)}, ciente da devolução obrigatória ao almoxarifado.`
                            : 'Confirmo a retirada das ferramentas (Uso Geral), ciente da devolução obrigatória ao almoxarifado.'
                        }
                        submitLabel="Assinar e Emitir Nota"
                        submitVariant="primary"
                        submitting={submitting}
                        onCancel={() => setShowSignStep(false)}
                        onConfirm={handleCreateToolNote}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* MATERIAL (RETIRAR DO ALMOXARIFADO OU DEVOLUÇÃO AO ALMOXARIFADO) */
          <div className="space-y-4 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
            {purpose === 'Devolução ao Almoxarifado' && pendingMaterialsForReturn.length > 0 && (
              <div className="rounded-lg border border-[#10B981] bg-amber-50/50 dark:bg-amber-950/40 p-4 space-y-3">
                <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Notas de Material com Devolução Solicitada pelo Administrador:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {pendingMaterialsForReturn.map((note) => {
                  const isReturningThis = returningMatNoteId === note.id;
                  const canSignMatReturn =
                    (isAdmin && !note.adminReturnSignature) ||
                    (!isAdmin && note.employeeId === currentUser.id && !note.employeeReturnSignature);
                  const isExpanded = isReturningThis || expandedReturnMatNoteIds.has(note.id);

                  if (!isExpanded) {
                    return (
                      <button
                        key={note.id}
                        type="button"
                        onClick={() => toggleGenSet(setExpandedReturnMatNoteIds, note.id)}
                        className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-start justify-between gap-2 w-full">
                          <div className="min-w-0">
                            <p className="text-[11px] font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                              {note.noteNumber}
                            </p>
                            <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate mt-0.5">
                              {note.employeeName}
                            </p>
                          </div>
                          <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0 mt-0.5" />
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px] font-mono-num w-full">
                          <span className="text-[#5C6561] dark:text-[#9CA6A1] truncate">{note.usageScope || 'Uso Geral'}</span>
                          <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {isAdmin
                              ? formatCurrencyBRL(getMaterialNoteFinancialValue(note))
                              : 'Devolução'}
                          </span>
                        </div>
                      </button>
                    );
                  }

                  return (
                    <div
                      key={note.id}
                      className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 space-y-2 text-xs shadow-sm"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          if (isReturningThis) {
                            setReturningMatNoteId(null);
                            setMatReturnNotes('');
                          }
                          setExpandedReturnMatNoteIds((prev) => {
                            const next = new Set(prev);
                            next.delete(note.id);
                            return next;
                          });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            if (isReturningThis) {
                              setReturningMatNoteId(null);
                              setMatReturnNotes('');
                            }
                            setExpandedReturnMatNoteIds((prev) => {
                              const next = new Set(prev);
                              next.delete(note.id);
                              return next;
                            });
                          }
                        }}
                        className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer"
                      >
                        <div>
                          <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {note.noteNumber} · {note.employeeName} · {note.usageScope || 'Uso Geral'}
                          </p>
                          {isAdmin && (
                            <p className="text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                              Em Financeiro: {formatCurrencyBRL(getMaterialNoteFinancialValue(note))}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {canSignMatReturn && !isReturningThis && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReturningMatNoteId(note.id);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Assinar Devolução de Material
                            </button>
                          )}
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                            <ChevronUp className="h-4 w-4" />
                            Recolher
                          </span>
                        </div>
                      </div>

                      {isReturningThis && (
                        <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-2">
                          <input
                            type="text"
                            value={matReturnNotes}
                            onChange={(e) => setMatReturnNotes(e.target.value)}
                            placeholder="Observação do material devolvido..."
                            className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs"
                          />
                          <DigitalSignaturePad
                            defaultSignerName={currentUser.name}
                            declarationText={`Confirmo a devolução dos materiais / sobras da nota ${note.noteNumber} ao almoxarifado.`}
                            submitLabel="Assinar Devolução"
                            submitVariant="primary"
                            submitting={submitting}
                            onCancel={() => {
                              setReturningMatNoteId(null);
                              setMatReturnNotes('');
                            }}
                            onConfirm={(sig) => handleReturnMaterialNote(note.id, sig)}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMatCatFilter('Todas')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                  matCatFilter === 'Todas'
                    ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                    : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                }`}
              >
                Todas Categorias
              </button>
              {resolvedMaterialCategories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setMatCatFilter(c)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                    matCatFilter === c
                      ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                      : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] text-[#262B29] dark:text-[#D5DDD9]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-3 space-y-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
                  <input
                    type="text"
                    value={searchMaterialCatalog}
                    onChange={(e) => setSearchMaterialCatalog(e.target.value)}
                    placeholder="Buscar material (incl. discos, lixas, etc.) com lupinha..."
                    className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] pl-9 pr-3 py-2 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-[#E2E7E4]/75 dark:divide-[#262B29]">
                  {filteredMaterials.map((m) => (
                    <div
                      key={m.id}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#161918] dark:text-[#F8FAF9] truncate">{m.name}</p>
                        <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                          {m.category} ·{' '}
                          {isAdmin ? (
                            <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                              {formatCurrencyBRL(m.unitPrice)}/{m.unit}
                            </span>
                          ) : (
                            <span>{m.unit}</span>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => addMaterialToDraft(m)}
                        className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 cursor-pointer shrink-0"
                      >
                        + Selecionar
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                      Materiais na Nota ({draftMatItems.length})
                    </p>
                    {isAdmin && (
                      <span className="font-mono-num text-sm font-extrabold text-[#161918] dark:text-[#F8FAF9]">
                        Total: {formatCurrencyBRL(matDraftTotal)}
                      </span>
                    )}
                  </div>

                  {draftMatItems.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[#747E7A] dark:text-[#747E7A]">
                      Selecione ao lado os materiais para {purpose.toLowerCase()}.
                    </p>
                  ) : (
                    <div className="max-h-52 overflow-y-auto divide-y divide-[#EEF2F0] dark:divide-[#262B29]">
                      {draftMatItems.map((item) => (
                        <div
                          key={item.materialId}
                          className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-[#161918] dark:text-[#F8FAF9] truncate">{item.name}</p>
                            <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                              {isAdmin ? (
                                <>
                                  {formatCurrencyBRL(item.unitPrice)} / {item.unit} · Subtotal:{' '}
                                  <strong className="text-[#161918] dark:text-[#F8FAF9]">
                                    {formatCurrencyBRL(item.quantity * item.unitPrice)}
                                  </strong>
                                </>
                              ) : (
                                <span>
                                  Qtd.: {item.quantity} {item.unit}
                                </span>
                              )}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={item.quantity}
                              onChange={(e) => {
                                const q = Math.max(0.01, Number(e.target.value) || 0.01);
                                setDraftMatItems((prev) =>
                                  prev.map((d) =>
                                    d.materialId === item.materialId ? { ...d, quantity: q } : d,
                                  ),
                                );
                              }}
                              className="w-16 rounded border border-[#D4DDD8] dark:border-[#353D3A] px-2 py-1 text-xs font-mono-num text-center"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setDraftMatItems((prev) =>
                                  prev.filter((d) => d.materialId !== item.materialId),
                                )
                              }
                              className="rounded p-1 text-[#747E7A] dark:text-[#747E7A] hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2 border-t border-[#EEF2F0] dark:border-[#262B29] pt-2">
                  <input
                    type="text"
                    value={notesText}
                    onChange={(e) => setNotesText(e.target.value)}
                    placeholder="Observações (ex.: motivo da retirada ou devolução)..."
                    className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3 py-1.5 text-xs"
                  />

                  <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-950 dark:text-amber-100 flex items-start gap-2">
                    <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#161918] dark:text-[#F8FAF9]" />
                    <span>
                      {purpose === 'Devolução ao Almoxarifado'
                        ? 'Esta nota registra a devolução dos materiais ao almoxarifado após assinatura do funcionário e do Administrador.'
                        : isAdmin
                          ? 'Ao assinar, o valor integral entra automaticamente no Financeiro do Almoxarifado (Materiais). Não é possível voltar atrás pelo funcionário — apenas o Administrador pode autorizar não descontar ou reverter.'
                          : 'Ao assinar, a nota é registrada e enviada ao Administrador para conferência. Não é possível voltar atrás pelo funcionário.'}
                    </span>
                  </div>

                  {!showSignStep ? (
                    <button
                      type="button"
                      disabled={draftMatItems.length === 0}
                      onClick={() => setShowSignStep(true)}
                      className="w-full rounded-lg bg-[#10B981] px-4 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] disabled:opacity-50 cursor-pointer"
                    >
                      {purpose === 'Devolução ao Almoxarifado'
                        ? isAdmin
                          ? `Assinar Devolução de Material (${formatCurrencyBRL(matDraftTotal)})`
                          : 'Assinar Devolução de Material'
                        : isAdmin
                          ? `Assinar e Gerar Nota de Material (${formatCurrencyBRL(matDraftTotal)})`
                          : 'Assinar e Gerar Nota de Material'}
                    </button>
                  ) : (
                    <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-2">
                      <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                        Assinatura Digital ({isAdmin ? 'Almoxarifado / Admin' : 'Funcionário'})
                      </p>
                      <DigitalSignaturePad
                        defaultSignerName={currentUser.name}
                        declarationText={
                          purpose === 'Devolução ao Almoxarifado'
                            ? `Confirmo a devolução ao almoxarifado dos materiais (${usageScope}) listados acima.`
                            : isAdmin
                              ? `Confirmo os materiais (${usageScope}) e o lançamento de ${formatCurrencyBRL(matDraftTotal)} no financeiro desta nota de ${purpose}.`
                              : `Confirmo os materiais (${usageScope}) listados nesta nota de ${purpose}.`
                        }
                        submitLabel="Assinar e Emitir Nota"
                        submitVariant="primary"
                        submitting={submitting}
                        onCancel={() => setShowSignStep(false)}
                        onConfirm={handleCreateMaterialNote}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* NOTAS PENDENTES DE ASSINATURA / AUTORIZAÇÃO (FERRAMENTAS E MATERIAIS) */}
      {pendingToolCheckoutNotes.length > 0 && (
        <div className="rounded-xl border border-[#10B981] bg-amber-50/40 dark:bg-amber-950/25 p-4 space-y-3">
          <h4 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
            Notas de Ferramenta Aguardando Assinatura de Retirada
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {pendingToolCheckoutNotes.map((note) => {
              const needsCheckoutSign =
                (isAdmin && !note.adminCheckoutSignature) ||
                (!isAdmin &&
                  note.employeeId === currentUser.id &&
                  !note.employeeCheckoutSignature);
              const isSigningThis =
                toolAction?.type === 'sign-checkout' && toolAction.noteId === note.id;
              const isExpanded = isSigningThis || expandedPendingToolNoteIds.has(note.id);

              if (!isExpanded) {
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => toggleGenSet(setExpandedPendingToolNoteIds, note.id)}
                    className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-start justify-between gap-2 w-full">
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {note.noteNumber}
                        </p>
                        <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate mt-0.5">
                          {note.employeeName}
                        </p>
                      </div>
                      <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0 mt-0.5" />
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px] font-mono-num w-full">
                      <span className="text-[#5C6561] dark:text-[#9CA6A1]">{note.items.length} item(ns)</span>
                      <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {isAdmin
                          ? formatCurrencyBRL(getToolNoteFinancialValue(note))
                          : 'Assinar retirada'}
                      </span>
                    </div>
                  </button>
                );
              }

              return (
                <div
                  key={note.id}
                  className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-3 shadow-sm"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (isSigningThis) setToolAction(null);
                      setExpandedPendingToolNoteIds((prev) => {
                        const next = new Set(prev);
                        next.delete(note.id);
                        return next;
                      });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (isSigningThis) setToolAction(null);
                        setExpandedPendingToolNoteIds((prev) => {
                          const next = new Set(prev);
                          next.delete(note.id);
                          return next;
                        });
                      }
                    }}
                    className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {note.noteNumber} · Ferramenta (Uso Geral) · {note.employeeName}
                      </p>
                      <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                        Solicitada em {formatDateTimeShort(note.checkoutRequestedAt)}
                        {isAdmin && (
                          <>
                            {' '}
                            · No Financeiro:{' '}
                            <strong className="text-[#161918] dark:text-[#F8FAF9]">
                              {formatCurrencyBRL(getToolNoteFinancialValue(note))}
                            </strong>
                          </>
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {needsCheckoutSign && !isSigningThis && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setToolAction({ type: 'sign-checkout', noteId: note.id });
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <PenTool className="h-3.5 w-3.5 text-[#10B981]" />
                          Assinar Retirada
                        </button>
                      )}
                      {isAdmin ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleCancelToolNote(note.id);
                          }}
                          className="rounded-lg border border-red-200 dark:border-red-900/60 px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 dark:bg-red-950/40 cursor-pointer"
                        >
                          Cancelar (Admin)
                        </button>
                      ) : (
                        <a
                          href={toWhatsappBusinessHref(
                            SUPPORT_WHATSAPP_NUMBER,
                            `Olá! Sou ${currentUser.name} e preciso falar sobre a nota de ferramenta ${note.noteNumber}.`,
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45"
                        >
                          <MessageCircle className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                          Suporte WhatsApp Business
                        </a>
                      )}
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] ml-1">
                        <ChevronUp className="h-4 w-4" />
                        Recolher
                      </span>
                    </div>
                  </div>

                  <div className="rounded-lg border border-[#EEF2F0] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-2.5 text-xs space-y-1">
                    {note.items.map((item) => (
                      <div key={item.toolId} className="flex justify-between font-mono-num">
                        <span>
                          {item.quantity} {item.unit} × {item.name} (Devolução Obrigatória)
                        </span>
                        {isAdmin && (
                          <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {formatCurrencyBRL(item.quantity * item.unitPrice)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {renderStaffSignatureCard(
                      note.employeeCheckoutSignature,
                      'Funcionário',
                      'Aguardando funcionário',
                    )}
                    {renderStaffSignatureCard(
                      note.adminCheckoutSignature,
                      'Almoxarifado / Admin',
                      'Aguardando almoxarifado',
                    )}
                  </div>

                  {isSigningThis && (
                    <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#F8FAF9] dark:bg-[#262B29] p-3">
                      <DigitalSignaturePad
                        defaultSignerName={currentUser.name}
                        declarationText={`Confirmo a entrega/retirada das ferramentas da nota ${note.noteNumber}.`}
                        submitLabel="Confirmar Retirada"
                        submitVariant="primary"
                        submitting={submitting}
                        onCancel={() => setToolAction(null)}
                        onConfirm={handleCompleteToolAction}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {pendingMaterialNotes.length > 0 && (
        <div className="rounded-xl border border-[#10B981] bg-amber-50/40 dark:bg-amber-950/25 p-4 space-y-3">
          <h4 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
            {isAdmin
              ? 'Notas de Material Aguardando Assinatura ou Autorização Financeira do Admin'
              : 'Notas de Material Aguardando Assinatura ou Conferência do Admin'}
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {pendingMaterialNotes.map((note) => {
              const canSign =
                (isAdmin && !note.adminSignature) ||
                (!isAdmin && note.employeeId === currentUser.id && !note.employeeSignature);
              const finValue = getMaterialNoteFinancialValue(note);
              const isDecidingThis = decidingMatNoteId === note.id;
              const isSigningThis = signingMatNoteId === note.id;
              const isExpanded =
                isSigningThis || isDecidingThis || expandedPendingMatNoteIds.has(note.id);

              if (!isExpanded) {
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => toggleGenSet(setExpandedPendingMatNoteIds, note.id)}
                    className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-start justify-between gap-2 w-full">
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {note.noteNumber}
                        </p>
                        <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate mt-0.5">
                          {note.employeeName}
                        </p>
                      </div>
                      <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0 mt-0.5" />
                    </div>
                    <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] truncate">
                      {note.purpose} · {note.usageScope || 'Uso Geral'}
                    </p>
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px] font-mono-num w-full">
                      {isAdmin ? (
                        <>
                          <span className="text-[#5C6561] dark:text-[#9CA6A1]">
                            Total: {formatCurrencyBRL(note.totalAmount)}
                          </span>
                          <span className={`font-bold ${finValue > 0 ? 'text-amber-800 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-400'}`}>
                            Fin.: {formatCurrencyBRL(finValue)}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="text-[#5C6561] dark:text-[#9CA6A1]">{note.items.length} item(ns)</span>
                          <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {note.status === 'Concluída e Assinada' ? 'Assinada' : 'Pendente'}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              }

              return (
                <div
                  key={note.id}
                  className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-3 shadow-sm"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (isSigningThis) setSigningMatNoteId(null);
                      if (isDecidingThis) setDecidingMatNoteId(null);
                      setExpandedPendingMatNoteIds((prev) => {
                        const next = new Set(prev);
                        next.delete(note.id);
                        return next;
                      });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (isSigningThis) setSigningMatNoteId(null);
                        if (isDecidingThis) setDecidingMatNoteId(null);
                        setExpandedPendingMatNoteIds((prev) => {
                          const next = new Set(prev);
                          next.delete(note.id);
                          return next;
                        });
                      }
                    }}
                    className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EEF2F0] dark:border-[#262B29] cursor-pointer"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {note.noteNumber} · {note.purpose} · {note.employeeName}
                      </p>
                      <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                        Para quê: <strong className="text-[#262B29] dark:text-[#D5DDD9]">{note.usageScope || 'Uso Geral'}</strong> · Emitida em{' '}
                        {formatDateTimeShort(note.createdAt)}
                        {isAdmin && (
                          <>
                            {' '}
                            · Total:{' '}
                            <strong className="text-[#161918] dark:text-[#F8FAF9]">
                              {formatCurrencyBRL(note.totalAmount)}
                            </strong>{' '}
                            · Em Financeiro:{' '}
                            <strong className={finValue > 0 ? 'text-amber-800 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-400'}>
                              {formatCurrencyBRL(finValue)}
                            </strong>
                          </>
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {canSign && !isSigningThis && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDecidingMatNoteId(null);
                            setSigningMatNoteId(note.id);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                        >
                          <PenTool className="h-3.5 w-3.5 text-[#10B981]" />
                          Assinar Nota
                        </button>
                      )}
                      {isAdmin &&
                        note.purpose !== 'Devolução ao Almoxarifado' &&
                        !isDecidingThis && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSigningMatNoteId(null);
                              setDecidingMatNoteId(note.id);
                              setDecisionChoice('no_charge_authorized');
                              setDecisionAmount(String(note.chargedAmount ?? note.totalAmount));
                              setDecisionComment('');
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-1.5 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Autorizar / Decidir Financeiro
                          </button>
                        )}
                      {!isAdmin && (
                        <a
                          href={toWhatsappBusinessHref(
                            SUPPORT_WHATSAPP_NUMBER,
                            `Olá! Sou ${currentUser.name} e preciso falar sobre a nota de material ${note.noteNumber}.`,
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45"
                        >
                          <MessageCircle className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                          Suporte WhatsApp Business
                        </a>
                      )}
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] ml-1">
                        <ChevronUp className="h-4 w-4" />
                        Recolher
                      </span>
                    </div>
                  </div>

                  <div className="text-xs text-[#262B29] dark:text-[#D5DDD9] space-y-1 bg-[#F8FAF9] dark:bg-[#262B29] rounded-lg p-2.5 border border-[#EEF2F0] dark:border-[#262B29]">
                    {note.items.map((it) => (
                      <div key={it.materialId} className="flex justify-between font-mono-num">
                        <span>
                          {it.quantity} {it.unit} × {it.name}
                        </span>
                        {isAdmin && (
                          <span className="font-bold">{formatCurrencyBRL(it.subtotal)}</span>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {renderStaffSignatureCard(
                      note.employeeSignature,
                      'Assinatura do Funcionário',
                      'Aguardando assinatura do funcionário',
                    )}
                    {renderStaffSignatureCard(
                      note.adminSignature,
                      'Assinatura Almoxarifado / Admin',
                      'Aguardando assinatura do administrador',
                    )}
                  </div>

                  {isSigningThis && (
                    <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#F8FAF9] dark:bg-[#262B29] p-3">
                      <DigitalSignaturePad
                        defaultSignerName={currentUser.name}
                        declarationText={
                          isAdmin
                            ? `Confirmo os materiais e valores da nota ${note.noteNumber} (${note.purpose}).`
                            : `Confirmo os materiais listados na nota ${note.noteNumber} (${note.purpose}).`
                        }
                        submitLabel="Confirmar Assinatura"
                        submitVariant="primary"
                        submitting={submitting}
                        onCancel={() => setSigningMatNoteId(null)}
                        onConfirm={(sig) => handleSignExistingMatNote(note.id, sig)}
                      />
                    </div>
                  )}

                  {isAdmin && isDecidingThis && (
                    <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-3">
                      <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                        Autorização Financeira do Admin · {note.noteNumber}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                        <button
                          type="button"
                          onClick={() => setDecisionChoice('no_charge_authorized')}
                          className={`rounded-lg border px-2.5 py-2 text-xs font-bold cursor-pointer ${
                            decisionChoice === 'no_charge_authorized'
                              ? 'border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] text-white'
                              : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                          }`}
                        >
                          Autorizar Uso (Não Descontar)
                        </button>
                        <button
                          type="button"
                          onClick={() => setDecisionChoice('return_required')}
                          className={`rounded-lg border px-2.5 py-2 text-xs font-bold cursor-pointer ${
                            decisionChoice === 'return_required'
                              ? 'border-amber-700 bg-amber-600 text-white'
                              : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                          }`}
                        >
                          Exigir Devolução ao Almox.
                        </button>
                        <button
                          type="button"
                          onClick={() => setDecisionChoice('charge_employee')}
                          className={`rounded-lg border px-2.5 py-2 text-xs font-bold cursor-pointer ${
                            decisionChoice === 'charge_employee'
                              ? 'border-red-700 bg-red-600 text-white'
                              : 'border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
                          }`}
                        >
                          Descontar do Funcionário
                        </button>
                        <button
                          type="button"
                          onClick={() => setDecisionChoice('cancelled')}
                          className={`rounded-lg border px-2.5 py-2 text-xs font-bold cursor-pointer ${
                            decisionChoice === 'cancelled'
                              ? 'border-slate-900 bg-slate-800 text-white'
                              : 'border-red-200 bg-[#FFFFFF] dark:bg-[#1D2220] text-red-700 dark:text-red-400'
                          }`}
                        >
                          Cancelar Nota (Assinar)
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {decisionChoice !== 'no_charge_authorized' &&
                          decisionChoice !== 'cancelled' && (
                            <div>
                              <label className="block text-[11px] font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                                Valor em Financeiro / Fixado (R$)
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={decisionAmount}
                                onChange={(e) => setDecisionAmount(e.target.value)}
                                className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs font-mono-num"
                              />
                            </div>
                          )}
                        <div
                          className={
                            decisionChoice === 'no_charge_authorized' ||
                            decisionChoice === 'cancelled'
                              ? 'sm:col-span-2'
                              : ''
                          }
                        >
                          <label className="block text-[11px] font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                            Justificativa / Observação (fica no Histórico)
                          </label>
                          <input
                            type="text"
                            value={decisionComment}
                            onChange={(e) => setDecisionComment(e.target.value)}
                            placeholder="Ex.: Autorizado uso geral / Cobrança aprovada / Nota cancelada..."
                            className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-xs"
                          />
                        </div>
                      </div>

                      <DigitalSignaturePad
                        defaultSignerName={currentUser.name}
                        declarationText={
                          decisionChoice === 'cancelled'
                            ? `Como Administrador, cancelo a nota ${note.noteNumber} sem cobrança no financeiro do colaborador.`
                            : decisionChoice === 'no_charge_authorized'
                              ? `Autorizo o uso desta nota (${note.noteNumber}) SEM descontar do financeiro do funcionário.`
                              : `Confirmo a decisão financeira registrada acima para a nota ${note.noteNumber}.`
                        }
                        submitLabel="Assinar e Confirmar Decisão"
                        submitVariant="primary"
                        submitting={submitting}
                        onCancel={() => setDecidingMatNoteId(null)}
                        onConfirm={(sig) => handleAdminFinancialDecision(note.id, sig)}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
        </>
      )}

      <RequestMediaLightbox
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
      />
    </div>
  );
};

// ============================================================================
// 5. ABA DE NOTAS E HISTÓRICO SEPARADO:
//    1) MATERIAIS AVULSOS · 2) MATERIAIS PARA CLIENTES · 3) FERRAMENTAS
//    (Quadradinhos pequenos -> clica abre espaço grande -> clica de novo diminui)
// ============================================================================

interface NotesHistoryPanelProps {
  userRole: UserRole;
  currentUser: UserPublic;
  employees?: UserPublic[];
  materialExpenses: MaterialExpense[];
  employeeMaterialNotes: EmployeeMaterialNote[];
  toolNotes: ToolNote[];
  users: UserPublic[];
  invoices: Invoice[];
  onRefresh: () => Promise<void>;
  renderAdminSettlement?: () => React.ReactNode;
}

export const NotesHistoryPanel: React.FC<NotesHistoryPanelProps> = ({
  userRole,
  currentUser,
  employees = [],
  materialExpenses,
  employeeMaterialNotes,
  toolNotes,
  onRefresh,
  renderAdminSettlement,
}) => {
  const isAdmin = userRole === 'admin';
  const [historyTab, setHistoryTab] = useState<'avulsos' | 'clientes' | 'tools'>('avulsos');
  const [searchTerm, setSearchTerm] = useState('');
  const [clientFilterId, setClientFilterId] = useState<string>('all');
  const [employeeFilterId, setEmployeeFilterId] = useState<string>('all');
  const [toolStatusFilter, setToolStatusFilter] = useState<'all' | 'active' | 'returned'>('all');

  // IDs dos quadradinhos expandidos (clica abre espaço grande, clica de novo diminui)
  const [expandedAvulsoId, setExpandedAvulsoId] = useState<string | null>(null);
  const [expandedClientItemId, setExpandedClientItemId] = useState<string | null>(null);
  const [expandedToolId, setExpandedToolId] = useState<string | null>(null);

  // Decisão do Admin com assinatura obrigatória diretamente no Histórico (Avulso & Ferramenta)
  const [adminActionTarget, setAdminActionTarget] = useState<{
    kind: 'material' | 'tool';
    noteId: string;
    decision: MaterialFinancialDecision | ToolFinancialDecision;
  } | null>(null);
  const [adminActionAmount, setAdminActionAmount] = useState('');
  const [adminActionComment, setAdminActionComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [historyFeedback, setHistoryFeedback] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [lightboxMedia, setLightboxMedia] = useState<ServiceRequestMedia | null>(null);

  // Para funcionário: exibe apenas as próprias notas; para Admin: todas + filtro por funcionário
  const scopedMaterialNotes = useMemo(
    () =>
      isAdmin
        ? employeeMaterialNotes
        : employeeMaterialNotes.filter((n) => n.employeeId === currentUser.id),
    [employeeMaterialNotes, isAdmin, currentUser.id],
  );

  const scopedToolNotes = useMemo(
    () => (isAdmin ? toolNotes : toolNotes.filter((n) => n.employeeId === currentUser.id)),
    [toolNotes, isAdmin, currentUser.id],
  );

  const historyEmployeeOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const emp of employees) {
      map.set(emp.id, emp.name);
    }
    for (const n of employeeMaterialNotes) {
      if (n.employeeId && n.employeeName) map.set(n.employeeId, n.employeeName);
    }
    for (const t of toolNotes) {
      if (t.employeeId && t.employeeName) map.set(t.employeeId, t.employeeName);
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [employees, employeeMaterialNotes, toolNotes]);

  const avulsoMaterialNotes = useMemo(
    () =>
      scopedMaterialNotes.filter(
        (n) => !n.clientId && n.usageScope !== 'Cliente / Obra',
      ),
    [scopedMaterialNotes],
  );

  const clientWarehouseNotes = useMemo(
    () =>
      scopedMaterialNotes.filter(
        (n) => Boolean(n.clientId) || n.usageScope === 'Cliente / Obra',
      ),
    [scopedMaterialNotes],
  );

  const historyClientOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of clientWarehouseNotes) {
      if (n.clientId && n.clientName) map.set(n.clientId, n.clientName);
    }
    for (const m of materialExpenses) {
      if (m.clientId && m.clientName) map.set(m.clientId, m.clientName);
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [clientWarehouseNotes, materialExpenses]);

  const filteredAvulsoMaterials = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return avulsoMaterialNotes.filter((n) => {
      if (isAdmin && employeeFilterId !== 'all' && n.employeeId !== employeeFilterId) {
        return false;
      }
      if (!q) return true;
      return (
        n.noteNumber.toLowerCase().includes(q) ||
        n.employeeName.toLowerCase().includes(q) ||
        n.purpose.toLowerCase().includes(q) ||
        (n.usageScope ?? '').toLowerCase().includes(q) ||
        n.items.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [avulsoMaterialNotes, isAdmin, employeeFilterId, searchTerm]);

  const filteredClientWarehouseNotes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return clientWarehouseNotes.filter((n) => {
      if (clientFilterId !== 'all' && n.clientId !== clientFilterId) return false;
      if (isAdmin && employeeFilterId !== 'all' && n.employeeId !== employeeFilterId) {
        return false;
      }
      if (!q) return true;
      return (
        n.noteNumber.toLowerCase().includes(q) ||
        n.employeeName.toLowerCase().includes(q) ||
        (n.clientName ?? '').toLowerCase().includes(q) ||
        (n.serviceName ?? '').toLowerCase().includes(q) ||
        (n.protocol ?? '').toLowerCase().includes(q) ||
        n.items.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [clientWarehouseNotes, clientFilterId, isAdmin, employeeFilterId, searchTerm]);

  const selectedFilterEmployeeName = useMemo(() => {
    if (employeeFilterId === 'all') return '';
    return (
      historyEmployeeOptions.find((e) => e.id === employeeFilterId)?.name.toLowerCase() ?? ''
    );
  }, [employeeFilterId, historyEmployeeOptions]);

  const filteredClientExpenses = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return materialExpenses.filter((m) => {
      if (clientFilterId !== 'all' && m.clientId !== clientFilterId) return false;
      if (isAdmin && employeeFilterId !== 'all') {
        const signer = (m.employeeSignature?.signerName ?? '').toLowerCase();
        if (!selectedFilterEmployeeName || !signer.includes(selectedFilterEmployeeName)) {
          return false;
        }
      }
      if (!q) return true;
      return (
        m.clientName.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        (m.receiptNumber ?? '').toLowerCase().includes(q)
      );
    });
  }, [
    materialExpenses,
    clientFilterId,
    isAdmin,
    employeeFilterId,
    selectedFilterEmployeeName,
    searchTerm,
  ]);

  const isClosedToolNote = (n: ToolNote) =>
    n.status === 'Devolvida ao Almoxarifado' ||
    n.status === 'Consumo Descartável (Sem Devolução)' ||
    n.status === 'Cancelada pelo Admin';

  const filteredToolNotes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return scopedToolNotes.filter((n) => {
      if (isAdmin && employeeFilterId !== 'all' && n.employeeId !== employeeFilterId) {
        return false;
      }
      if (toolStatusFilter === 'active' && isClosedToolNote(n)) return false;
      if (toolStatusFilter === 'returned' && !isClosedToolNote(n)) return false;
      if (!q) return true;
      return (
        n.noteNumber.toLowerCase().includes(q) ||
        n.employeeName.toLowerCase().includes(q) ||
        n.items.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [scopedToolNotes, isAdmin, employeeFilterId, toolStatusFilter, searchTerm]);

  const handleConfirmAdminHistoryDecision = async (sig: InspectionSignature) => {
    if (!adminActionTarget || !isAdmin) return;
    setHistoryError(null);
    setHistoryFeedback(null);
    setSubmitting(true);
    try {
      const parsedAmount = adminActionAmount.trim()
        ? Number(adminActionAmount.replace(',', '.'))
        : undefined;
      if (adminActionTarget.kind === 'material') {
        await apiFetch(
          `/api/admin/employee-material-notes/${adminActionTarget.noteId}/financial-decision`,
          {
            method: 'POST',
            body: JSON.stringify({
              decision: adminActionTarget.decision,
              customAmount: Number.isFinite(parsedAmount) ? parsedAmount : undefined,
              note: adminActionComment.trim() || undefined,
              signature: sig,
            }),
          },
        );
      } else {
        await apiFetch(
          `/api/admin/tool-notes/${adminActionTarget.noteId}/financial-decision`,
          {
            method: 'POST',
            body: JSON.stringify({
              decision: adminActionTarget.decision,
              customAmount: Number.isFinite(parsedAmount) ? parsedAmount : undefined,
              note: adminActionComment.trim() || undefined,
              signature: sig,
            }),
          },
        );
      }
      setAdminActionTarget(null);
      setAdminActionAmount('');
      setAdminActionComment('');
      await onRefresh();
      setHistoryFeedback('Decisão assinada pelo Administrador e registrada no histórico!');
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : 'Erro ao registrar decisão assinada.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const expandedAvulsoNote =
    filteredAvulsoMaterials.find((n) => n.id === expandedAvulsoId) || null;
  const expandedClientWarehouseNote =
    filteredClientWarehouseNotes.find((n) => `cn-${n.id}` === expandedClientItemId) || null;
  const expandedClientExpense =
    filteredClientExpenses.find((m) => `ce-${m.id}` === expandedClientItemId) || null;
  const expandedToolNote =
    filteredToolNotes.find((n) => n.id === expandedToolId) || null;

  const getAvulsoBadge = (n: EmployeeMaterialNote) => {
    if (n.status === 'Cancelada pelo Admin' || n.financialDecision === 'cancelled') {
      return { text: 'Cancelada', cls: 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#262B29] dark:text-[#D5DDD9]' };
    }
    if (n.financialDecision === 'no_charge_authorized') {
      return {
        text: isAdmin ? 'Autorizado (R$ 0)' : 'Autorizado',
        cls: 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-800 dark:text-emerald-300',
      };
    }
    if (n.financialDecision === 'charge_employee') {
      return { text: 'Descontar', cls: 'bg-red-100 dark:bg-red-950/55 text-red-800 dark:text-red-300' };
    }
    if (n.financialDecision === 'returned_to_warehouse') {
      return { text: 'Devolvida', cls: 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-800 dark:text-emerald-300' };
    }
    if (n.financialDecision === 'return_required') {
      return { text: 'Devolver', cls: 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200' };
    }
    return { text: n.status === 'Concluída e Assinada' ? 'Assinada' : 'Pendente', cls: 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200' };
  };

  const getToolBadge = (n: ToolNote) => {
    if (n.status === 'Cancelada pelo Admin' || n.financialDecision === 'cancelled') {
      return { text: 'Cancelada', cls: 'bg-[#E2E7E4] dark:bg-[#2D3331] text-[#262B29] dark:text-[#D5DDD9]' };
    }
    if (n.status === 'Devolvida ao Almoxarifado' || n.financialDecision === 'returned') {
      return { text: 'Devolvida', cls: 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-800 dark:text-emerald-300' };
    }
    if (n.financialDecision === 'no_charge_authorized') {
      return { text: 'Liberada', cls: 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-800 dark:text-emerald-300' };
    }
    if (n.financialDecision === 'charge_employee') {
      return { text: 'Descontar', cls: 'bg-red-100 dark:bg-red-950/55 text-red-800 dark:text-red-300' };
    }
    return { text: 'Em Posse', cls: 'bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200' };
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
            <History className="h-5 w-5 text-[#047857] dark:text-[#10B981]" />
            Histórico de Notas Separado
          </h3>
          <p className="text-xs text-[#4B5450] dark:text-[#BCC7C2] mt-0.5">
            Notas organizadas em quadradinhos compactos: clique para abrir os detalhes, fotos e assinaturas; clique de novo para diminuir.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row flex-wrap gap-2 w-full md:w-auto">
          {isAdmin && (
            <div className="flex items-center gap-1.5">
              <Users className="h-4 w-4 text-[#161918] dark:text-[#F8FAF9] shrink-0" />
              <select
                value={employeeFilterId}
                onChange={(e) => {
                  setEmployeeFilterId(e.target.value);
                  setExpandedAvulsoId(null);
                  setExpandedClientItemId(null);
                  setExpandedToolId(null);
                }}
                aria-label="Filtrar por funcionário"
                className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9]"
              >
                <option value="all">
                  Todos os Funcionários ({historyEmployeeOptions.length})
                </option>
                {historyEmployeeOptions.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {historyTab === 'clientes' && (
            <div className="flex items-center gap-1.5">
              <Filter className="h-4 w-4 text-[#161918] dark:text-[#F8FAF9] shrink-0" />
              <select
                value={clientFilterId}
                onChange={(e) => {
                  setClientFilterId(e.target.value);
                  setExpandedClientItemId(null);
                }}
                className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9]"
              >
                <option value="all">Todos os Clientes ({historyClientOptions.length})</option>
                {historyClientOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Pesquisar nota, cliente, item ou funcionário..."
              className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] pl-9 pr-3 py-2 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {historyError && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-800 dark:text-red-300 flex items-center justify-between gap-2">
          <span>{historyError}</span>
          <button type="button" onClick={() => setHistoryError(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {historyFeedback && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {historyFeedback}
          </span>
          <button
            type="button"
            onClick={() => setHistoryFeedback(null)}
            className="cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 3 ABAS SEPARADAS NO HISTÓRICO */}
      <div className="flex flex-wrap gap-2 border-b border-[#E2E7E4] dark:border-[#262B29] pb-3">
        <button
          type="button"
          onClick={() => setHistoryTab('avulsos')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer transition whitespace-nowrap ${
            historyTab === 'avulsos'
              ? 'bg-[#161918] dark:bg-[#262B29] text-white'
              : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
          }`}
        >
          <Receipt className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
          Histórico de Notas Fiscais de Materiais Avulsos ({filteredAvulsoMaterials.length})
        </button>

        <button
          type="button"
          onClick={() => setHistoryTab('clientes')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer transition whitespace-nowrap ${
            historyTab === 'clientes'
              ? 'bg-[#161918] dark:bg-[#262B29] text-white'
              : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
          }`}
        >
          <Users className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
          Histórico de Notas de Materiais para Clientes (
          {filteredClientWarehouseNotes.length + filteredClientExpenses.length})
        </button>

        <button
          type="button"
          onClick={() => setHistoryTab('tools')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer transition whitespace-nowrap ${
            historyTab === 'tools'
              ? 'bg-[#161918] dark:bg-[#262B29] text-white'
              : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
          }`}
        >
          <Wrench className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
          Histórico de Notas de Ferramentas ({filteredToolNotes.length})
        </button>
      </div>

      {/* 1) HISTÓRICO DE NOTAS FISCAIS DE MATERIAIS AVULSOS */}
      {historyTab === 'avulsos' && (
        <div className="space-y-4">
          {filteredAvulsoMaterials.length === 0 ? (
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-8 text-center text-xs text-[#5C6561] dark:text-[#9CA6A1]">
              Nenhuma nota fiscal de material avulso registrada para este filtro.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                {filteredAvulsoMaterials.map((note) => {
                  const isOpen = expandedAvulsoId === note.id;
                  const badge = getAvulsoBadge(note);
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => {
                        setExpandedAvulsoId(isOpen ? null : note.id);
                        setAdminActionTarget(null);
                      }}
                      className={`text-left rounded-lg border p-2.5 transition cursor-pointer flex flex-col justify-between gap-1 min-h-[76px] ${
                        isOpen
                          ? 'border-[#161918] dark:border-[#10B981]/70 bg-emerald-50 dark:bg-emerald-950/35 ring-2 ring-[#161918] dark:ring-[#10B981]'
                          : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] hover:border-[#161918]/60 dark:hover:border-[#10B981]/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span className="text-[10px] font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {note.noteNumber}
                        </span>
                        {isOpen ? (
                          <ChevronUp className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9] shrink-0" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                        {note.employeeName}
                      </p>
                      <div className="flex items-center justify-between gap-1 pt-0.5">
                        <span className="text-[10px] font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {isAdmin
                            ? formatCurrencyBRL(note.totalAmount)
                            : `${note.items.length} item(ns)`}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${badge.cls}`}
                        >
                          {badge.text}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {expandedAvulsoNote && (
                <div className="rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4 text-xs">
                  {(() => {
                    const note = expandedAvulsoNote;
                    const matFinVal = getMaterialNoteFinancialValue(note);
                    const badge = getAvulsoBadge(note);
                    const isDecidingThis =
                      adminActionTarget?.kind === 'material' &&
                      adminActionTarget.noteId === note.id;

                    return (
                      <>
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                                {note.noteNumber} · {note.purpose} · {note.employeeName}
                              </span>
                              <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                                {badge.text}
                              </span>
                            </div>
                            <p className="text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                              Para quê: <strong className="text-[#262B29] dark:text-[#D5DDD9]">{note.usageScope || 'Uso Geral'}</strong> · Data:{' '}
                              {formatDateTimeShort(note.createdAt)} · Status:{' '}
                              <strong>{note.status}</strong>
                            </p>
                            {note.financialDecisionBy && (
                              <p className="text-[11px] text-[#161918] dark:text-[#F8FAF9] font-medium">
                                Decisão por {note.financialDecisionBy} em{' '}
                                {formatDateTimeShort(note.financialDecisionAt)}
                                {note.financialDecisionNote
                                  ? ` — "${note.financialDecisionNote}"`
                                  : ''}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            {isAdmin && (
                              <div className="text-right">
                                <p className="font-display text-lg font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                                  {formatCurrencyBRL(note.totalAmount)}
                                </p>
                                <p className="text-[11px] font-mono-num font-bold text-[#4B5450] dark:text-[#BCC7C2]">
                                  No Financeiro: {formatCurrencyBRL(matFinVal)}
                                </p>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => setExpandedAvulsoId(null)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-2.5 py-1.5 text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                            >
                              <ChevronUp className="h-3.5 w-3.5" />
                              Diminuir
                            </button>
                          </div>
                        </div>

                        <div className="rounded-lg border border-[#EEF2F0] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-1">
                          {note.items.map((it) => (
                            <div key={it.materialId} className="flex justify-between font-mono-num">
                              <span>
                                {it.quantity} {it.unit} × {it.name}
                                {isAdmin ? ` (${formatCurrencyBRL(it.unitPrice)}/${it.unit})` : ''}
                              </span>
                              {isAdmin && (
                                <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  {formatCurrencyBRL(it.subtotal)}
                                </span>
                              )}
                            </div>
                          ))}
                          {note.notes && (
                            <p className="pt-1 border-t border-[#E2E7E4]/75 dark:border-[#262B29] text-[#4B5450] dark:text-[#BCC7C2]">
                              Obs.: {note.notes}
                            </p>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {renderStaffSignatureCard(
                            note.employeeSignature,
                            'Assinatura do Funcionário',
                          )}
                          {renderStaffSignatureCard(
                            note.adminSignature,
                            'Assinatura Almoxarifado / Admin',
                          )}
                          {note.financialAdminSignature &&
                            renderStaffSignatureCard(
                              note.financialAdminSignature,
                              'Assinatura Decisão Admin',
                            )}
                        </div>

                        {isAdmin && (
                          <div className="rounded-xl border border-[#161918]/25 dark:border-[#10B981]/35 bg-emerald-50/40 dark:bg-emerald-950/40 p-3.5 space-y-3">
                            <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                              Decisão do Administrador (Obrigatório Assinar em Qualquer Opção):
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setAdminActionTarget({
                                    kind: 'material',
                                    noteId: note.id,
                                    decision: 'no_charge_authorized',
                                  });
                                  setAdminActionAmount('0');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                              >
                                <PenTool className="h-3.5 w-3.5 text-[#10B981]" />
                                Não Descontar (Assinar)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdminActionTarget({
                                    kind: 'material',
                                    noteId: note.id,
                                    decision: 'charge_employee',
                                  });
                                  setAdminActionAmount(String(note.chargedAmount ?? note.totalAmount));
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 cursor-pointer"
                              >
                                <PenTool className="h-3.5 w-3.5" />
                                Descontar / Fixar Valor (Assinar)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdminActionTarget({
                                    kind: 'material',
                                    noteId: note.id,
                                    decision: 'return_required',
                                  });
                                  setAdminActionAmount(String(note.totalAmount));
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                              >
                                <PenTool className="h-3.5 w-3.5" />
                                Exigir Devolução (Assinar)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdminActionTarget({
                                    kind: 'material',
                                    noteId: note.id,
                                    decision: 'cancelled',
                                  });
                                  setAdminActionAmount('0');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                                Cancelar Nota (Assinar)
                              </button>
                            </div>

                            {isDecidingThis && adminActionTarget && (
                              <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2.5">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                  {adminActionTarget.decision !== 'no_charge_authorized' &&
                                    adminActionTarget.decision !== 'cancelled' && (
                                      <div>
                                        <label className="block text-[11px] font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                                          Valor Fixado / Desconto (R$)
                                        </label>
                                        <input
                                          type="number"
                                          step="0.01"
                                          min="0"
                                          value={adminActionAmount}
                                          onChange={(e) => setAdminActionAmount(e.target.value)}
                                          className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-2.5 py-1.5 text-xs font-mono-num"
                                        />
                                      </div>
                                    )}
                                  <div
                                    className={
                                      adminActionTarget.decision === 'no_charge_authorized' ||
                                      adminActionTarget.decision === 'cancelled'
                                        ? 'sm:col-span-2'
                                        : ''
                                    }
                                  >
                                    <label className="block text-[11px] font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                                      Motivo / Observação
                                    </label>
                                    <input
                                      type="text"
                                      value={adminActionComment}
                                      onChange={(e) => setAdminActionComment(e.target.value)}
                                      placeholder="Observação do Administrador..."
                                      className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-2.5 py-1.5 text-xs"
                                    />
                                  </div>
                                </div>
                                <DigitalSignaturePad
                                  defaultSignerName={currentUser.name}
                                  declarationText={`Confirmo e assino como Administrador a decisão sobre a nota ${note.noteNumber}.`}
                                  submitLabel="Assinar e Salvar Decisão"
                                  submitVariant="primary"
                                  submitting={submitting}
                                  onCancel={() => setAdminActionTarget(null)}
                                  onConfirm={handleConfirmAdminHistoryDecision}
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 2) HISTÓRICO DE NOTAS DE MATERIAIS PARA CLIENTES */}
      {historyTab === 'clientes' && (
        <div className="space-y-5">
          {isAdmin && renderAdminSettlement && renderAdminSettlement()}

          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
                <Users className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
                Notas de Materiais Separadas / Geradas para Clientes (
                {filteredClientWarehouseNotes.length + filteredClientExpenses.length})
              </h4>
            </div>

            {filteredClientWarehouseNotes.length === 0 &&
            filteredClientExpenses.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#E2E7E4] dark:border-[#262B29] p-6 text-center text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                Nenhuma nota de material para cliente registrada neste filtro.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                {filteredClientWarehouseNotes.map((note) => {
                  const key = `cn-${note.id}`;
                  const isOpen = expandedClientItemId === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setExpandedClientItemId(isOpen ? null : key)}
                      className={`text-left rounded-lg border p-2.5 transition cursor-pointer flex flex-col justify-between gap-1 min-h-[76px] ${
                        isOpen
                          ? 'border-[#161918] dark:border-[#10B981]/70 bg-emerald-50 dark:bg-emerald-950/35 ring-2 ring-[#161918] dark:ring-[#10B981]'
                          : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#FFFFFF] dark:hover:bg-[#262B29]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span className="text-[10px] font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {note.noteNumber}
                        </span>
                        {isOpen ? (
                          <ChevronUp className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9] shrink-0" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                        {note.clientName || 'Cliente'}
                      </p>
                      <div className="flex items-center justify-between gap-1 pt-0.5 text-[9px] font-mono-num">
                        <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {isAdmin
                            ? formatCurrencyBRL(note.totalAmount)
                            : `${note.items.length} item(ns)`}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          {(note.media?.length ?? 0) > 0 && (
                            <span className="rounded bg-amber-100 dark:bg-amber-950/55 px-1 py-0.5 font-bold text-amber-900 dark:text-amber-200">
                              📷 {note.media?.length}
                            </span>
                          )}
                          <span className="rounded bg-emerald-100 dark:bg-emerald-950/55 px-1 py-0.5 font-bold text-emerald-800 dark:text-emerald-300">
                            Cliente
                          </span>
                        </span>
                      </div>
                    </button>
                  );
                })}

                {filteredClientExpenses.map((mat) => {
                  const key = `ce-${mat.id}`;
                  const isOpen = expandedClientItemId === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setExpandedClientItemId(isOpen ? null : key)}
                      className={`text-left rounded-lg border p-2.5 transition cursor-pointer flex flex-col justify-between gap-1 min-h-[76px] ${
                        isOpen
                          ? 'border-[#161918] dark:border-[#10B981]/70 bg-emerald-50 dark:bg-emerald-950/35 ring-2 ring-[#161918] dark:ring-[#10B981]'
                          : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#FFFFFF] dark:hover:bg-[#262B29]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span className="text-[10px] font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {mat.receiptNumber || '#NF'}
                        </span>
                        {isOpen ? (
                          <ChevronUp className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9] shrink-0" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                        {mat.clientName}
                      </p>
                      <div className="flex items-center justify-between gap-1 pt-0.5 text-[9px] font-mono-num">
                        <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {isAdmin
                            ? formatCurrencyBRL(mat.totalAmount)
                            : `${mat.materialsUsed?.length ?? 0} item(ns)`}
                        </span>
                        <span className="rounded bg-[#E2E7E4] dark:bg-[#2D3331] px-1 py-0.5 font-bold text-[#222725] dark:text-[#EEF2F0] truncate max-w-[70px]">
                          {mat.status || 'NF Serviço'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Espaço Grande Expandido: Nota de Cliente do Almoxarifado */}
            {expandedClientWarehouseNote && (
              <div className="rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4 text-xs">
                {(() => {
                  const note = expandedClientWarehouseNote;
                  return (
                    <>
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                        <div className="space-y-1">
                          <p className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {note.noteNumber} · Cliente: {note.clientName || '—'}
                          </p>
                          <p className="text-[#4B5450] dark:text-[#BCC7C2]">
                            {note.serviceName || note.appointmentTitle || 'Serviço agendado'}
                            {note.roomName ? ` · Cômodo: ${note.roomName}` : ''}
                            {note.protocol ? ` · ${note.protocol}` : ''}
                          </p>
                          <p className="text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                            Responsável: {note.employeeName} · Emitida:{' '}
                            {formatDateTimeShort(note.createdAt)} · Status:{' '}
                            <strong>{note.status}</strong>
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {isAdmin && (
                            <span className="font-display text-lg font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                              {formatCurrencyBRL(note.totalAmount)}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => setExpandedClientItemId(null)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-2.5 py-1.5 text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                          >
                            <ChevronUp className="h-3.5 w-3.5" />
                            Diminuir
                          </button>
                        </div>
                      </div>

                      {note.media && note.media.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                            Fotos anexadas do serviço ({note.media.length}):
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {note.media.map((med, idx) => (
                              <RequestMediaThumb
                                key={med.id || `hist-med-${idx}`}
                                media={med}
                                sizeClass="h-16 w-16"
                                borderClass="border-[#D4DDD8] dark:border-[#353D3A]"
                                onClick={() => setLightboxMedia(med)}
                              />
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="rounded-lg border border-[#EEF2F0] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-1">
                        {note.items.map((it) => (
                          <div key={it.materialId} className="flex justify-between font-mono-num">
                            <span>
                              {it.quantity} {it.unit} × {it.name}
                            </span>
                            {isAdmin && (
                              <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                {formatCurrencyBRL(it.subtotal)}
                              </span>
                            )}
                          </div>
                        ))}
                        {note.notes && (
                          <p className="pt-1 border-t border-[#E2E7E4]/75 dark:border-[#262B29] text-[#4B5450] dark:text-[#BCC7C2]">
                            Obs.: {note.notes}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        {renderStaffSignatureCard(
                          note.employeeSignature,
                          'Separação — Funcionário',
                        )}
                        {renderStaffSignatureCard(
                          note.adminSignature,
                          'Assinatura Almoxarifado / Admin',
                        )}
                        {renderStaffSignatureCard(
                          note.employeeDeliverySignature,
                          'Confirmado p/ Cliente (Técnico)',
                          'Aguardando confirmação em campo',
                        )}
                        {renderStaffSignatureCard(
                          note.clientConfirmationSignature,
                          'Recebimento — Cliente',
                          'Aguardando assinatura do cliente',
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>
            )}

            {/* Espaço Grande Expandido: Nota Fiscal de Serviço do Cliente */}
            {expandedClientExpense && (
              <div className="rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4 text-xs">
                {(() => {
                  const mat = expandedClientExpense;
                  return (
                    <>
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                        <div>
                          <p className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {mat.receiptNumber ? `${mat.receiptNumber} · ` : ''}
                            {mat.clientName} — {mat.description}
                          </p>
                          <p className="text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                            {formatDateTimeShort(mat.createdAt)} · Status:{' '}
                            <strong>{mat.status || 'Emitida'}</strong>
                          </p>
                          {mat.adminDecisionSummary && (
                            <p className="mt-1 font-medium text-[#161918] dark:text-[#F8FAF9]">
                              {mat.adminDecisionSummary}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {isAdmin && (
                            <span className="font-display text-lg font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                              {formatCurrencyBRL(mat.totalAmount)}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => setExpandedClientItemId(null)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-2.5 py-1.5 text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                          >
                            <ChevronUp className="h-3.5 w-3.5" />
                            Diminuir
                          </button>
                        </div>
                      </div>

                      {mat.materialsUsed && mat.materialsUsed.length > 0 && (
                        <div className="rounded-lg border border-[#EEF2F0] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-1">
                          {mat.materialsUsed.map((it) => (
                            <div key={it.materialId} className="flex justify-between font-mono-num">
                              <span>
                                {it.quantity} {it.unit} × {it.name}
                              </span>
                              {isAdmin && (
                                <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  {formatCurrencyBRL(it.subtotal)}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {renderStaffSignatureCard(
                          mat.employeeSignature,
                          'Assinatura do Funcionário',
                        )}
                        {renderStaffSignatureCard(
                          mat.clientSignature,
                          'Assinatura do Cliente',
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3) HISTÓRICO DE NOTAS DE FERRAMENTAS */}
      {historyTab === 'tools' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setToolStatusFilter('all')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                toolStatusFilter === 'all'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                  : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
              }`}
            >
              Todas (
              {
                scopedToolNotes.filter(
                  (n) => !isAdmin || employeeFilterId === 'all' || n.employeeId === employeeFilterId,
                ).length
              }
              )
            </button>
            <button
              type="button"
              onClick={() => setToolStatusFilter('active')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                toolStatusFilter === 'active'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                  : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
              }`}
            >
              Em Aberto / Com Funcionário (
              {
                scopedToolNotes.filter(
                  (n) =>
                    !isClosedToolNote(n) &&
                    (!isAdmin || employeeFilterId === 'all' || n.employeeId === employeeFilterId),
                ).length
              }
              )
            </button>
            <button
              type="button"
              onClick={() => setToolStatusFilter('returned')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                toolStatusFilter === 'returned'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                  : 'border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9]'
              }`}
            >
              Concluídas / Devolvidas (
              {
                scopedToolNotes.filter(
                  (n) =>
                    isClosedToolNote(n) &&
                    (!isAdmin || employeeFilterId === 'all' || n.employeeId === employeeFilterId),
                ).length
              }
              )
            </button>
          </div>

          {filteredToolNotes.length === 0 ? (
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-8 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
              Nenhuma nota de ferramenta registrada para este filtro.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                {filteredToolNotes.map((note) => {
                  const isOpen = expandedToolId === note.id;
                  const badge = getToolBadge(note);
                  const toolBaseTotal =
                    note.totalAmount ??
                    note.items.reduce(
                      (s, i) => s + Number(i.quantity || 0) * Number(i.unitPrice || 0),
                      0,
                    );
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => {
                        setExpandedToolId(isOpen ? null : note.id);
                        setAdminActionTarget(null);
                      }}
                      className={`text-left rounded-lg border p-2.5 transition cursor-pointer flex flex-col justify-between gap-1 min-h-[76px] ${
                        isOpen
                          ? 'border-[#161918] dark:border-[#10B981]/70 bg-emerald-50 dark:bg-emerald-950/35 ring-2 ring-[#161918] dark:ring-[#10B981]'
                          : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] hover:border-[#161918]/60 dark:hover:border-[#10B981]/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span className="text-[10px] font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                          {note.noteNumber}
                        </span>
                        {isOpen ? (
                          <ChevronUp className="h-3.5 w-3.5 text-[#161918] dark:text-[#F8FAF9] shrink-0" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                        {note.employeeName}
                      </p>
                      <div className="flex items-center justify-between gap-1 pt-0.5">
                        <span className="text-[10px] font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {isAdmin
                            ? formatCurrencyBRL(toolBaseTotal)
                            : `${note.items.length} item(ns)`}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${badge.cls}`}
                        >
                          {badge.text}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {expandedToolNote && (
                <div className="rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4 text-xs">
                  {(() => {
                    const note = expandedToolNote;
                    const isOnlyDisposable =
                      note.status === 'Consumo Descartável (Sem Devolução)';
                    const toolFinVal = getToolNoteFinancialValue(note);
                    const toolBaseTotal =
                      note.totalAmount ??
                      note.items.reduce(
                        (s, i) => s + Number(i.quantity || 0) * Number(i.unitPrice || 0),
                        0,
                      );
                    const badge = getToolBadge(note);
                    const isDecidingThis =
                      adminActionTarget?.kind === 'tool' &&
                      adminActionTarget.noteId === note.id;

                    return (
                      <>
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
                                {note.noteNumber} · Funcionário: {note.employeeName}
                              </span>
                              <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                                {badge.text}
                              </span>
                            </div>
                            <p className="text-[#4B5450] dark:text-[#BCC7C2] font-mono-num">
                              Pegou em:{' '}
                              <strong>
                                {formatDateTimeShort(note.checkoutDate || note.checkoutRequestedAt)}
                              </strong>
                              {!isOnlyDisposable && (
                                <>
                                  {' '}
                                  · Devolveu em:{' '}
                                  <strong
                                    className={
                                      note.returnDate ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-800 dark:text-amber-300'
                                    }
                                  >
                                    {note.returnDate
                                      ? formatDateTimeShort(note.returnDate)
                                      : 'Ainda em posse / pendente'}
                                  </strong>
                                </>
                              )}
                            </p>
                            {note.financialDecisionBy && (
                              <p className="text-[11px] text-[#161918] dark:text-[#F8FAF9] font-medium">
                                Decisão por {note.financialDecisionBy} em{' '}
                                {formatDateTimeShort(note.financialDecisionAt)}
                                {note.financialDecisionNote
                                  ? ` — "${note.financialDecisionNote}"`
                                  : ''}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            {isAdmin && (
                              <div className="text-right">
                                <span className="block font-mono-num font-bold text-sm text-[#161918] dark:text-[#F8FAF9]">
                                  Valor: {formatCurrencyBRL(toolBaseTotal)}
                                </span>
                                <span className="block font-mono-num text-[11px] text-[#4B5450] dark:text-[#BCC7C2]">
                                  Financeiro: {formatCurrencyBRL(toolFinVal)}
                                </span>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => setExpandedToolId(null)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-2.5 py-1.5 text-xs font-bold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                            >
                              <ChevronUp className="h-3.5 w-3.5" />
                              Diminuir
                            </button>
                          </div>
                        </div>

                        <div className="rounded-lg border border-[#EEF2F0] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 space-y-1">
                          {note.items.map((it) => (
                            <div key={it.toolId} className="flex justify-between font-mono-num">
                              <span>
                                {it.quantity} {it.unit} × {it.name}
                              </span>
                              {isAdmin && (
                                <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                                  {formatCurrencyBRL(it.quantity * it.unitPrice)}
                                </span>
                              )}
                            </div>
                          ))}
                          {note.notes && (
                            <p className="pt-1 text-[#4B5450] dark:text-[#BCC7C2] border-t border-[#E2E7E4]/65 dark:border-[#262B29]">
                              Obs. retirada: {note.notes}
                            </p>
                          )}
                          {note.returnNotes && (
                            <p className="text-emerald-800 dark:text-emerald-300">Obs. devolução: {note.returnNotes}</p>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                          {renderStaffSignatureCard(
                            note.employeeCheckoutSignature,
                            'Retirada — Funcionário',
                          )}
                          {renderStaffSignatureCard(
                            note.adminCheckoutSignature,
                            'Retirada — Admin',
                          )}
                          {!isOnlyDisposable &&
                            renderStaffSignatureCard(
                              note.employeeReturnSignature,
                              'Devolução — Funcionário',
                              'Ainda não assinada',
                            )}
                          {!isOnlyDisposable &&
                            renderStaffSignatureCard(
                              note.adminReturnSignature,
                              'Devolução — Admin',
                              'Ainda não assinada',
                            )}
                        </div>

                        {note.financialAdminSignature && (
                          <div className="max-w-xs">
                            {renderStaffSignatureCard(
                              note.financialAdminSignature,
                              'Assinatura Decisão Admin',
                            )}
                          </div>
                        )}

                        {isAdmin && (
                          <div className="rounded-xl border border-[#161918]/25 dark:border-[#10B981]/35 bg-emerald-50/40 dark:bg-emerald-950/40 p-3.5 space-y-3">
                            <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                              Decisão do Administrador (Obrigatório Assinar em Qualquer Opção):
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setAdminActionTarget({
                                    kind: 'tool',
                                    noteId: note.id,
                                    decision: 'no_charge_authorized',
                                  });
                                  setAdminActionAmount('0');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                              >
                                <PenTool className="h-3.5 w-3.5 text-[#10B981]" />
                                Não Cobrar (Assinar)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdminActionTarget({
                                    kind: 'tool',
                                    noteId: note.id,
                                    decision: 'charge_employee',
                                  });
                                  setAdminActionAmount(String(toolBaseTotal));
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 cursor-pointer"
                              >
                                <PenTool className="h-3.5 w-3.5" />
                                Descontar do Funcionário (Assinar)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdminActionTarget({
                                    kind: 'tool',
                                    noteId: note.id,
                                    decision: 'must_return',
                                  });
                                  setAdminActionAmount(String(toolBaseTotal));
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 cursor-pointer"
                              >
                                <PenTool className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                                Manter Devolução (Assinar)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdminActionTarget({
                                    kind: 'tool',
                                    noteId: note.id,
                                    decision: 'cancelled',
                                  });
                                  setAdminActionAmount('0');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                                Cancelar Nota (Assinar)
                              </button>
                            </div>

                            {isDecidingThis && adminActionTarget && (
                              <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2.5">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                  {adminActionTarget.decision !== 'no_charge_authorized' &&
                                    adminActionTarget.decision !== 'cancelled' && (
                                      <div>
                                        <label className="block text-[11px] font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                                          Valor no Financeiro (R$)
                                        </label>
                                        <input
                                          type="number"
                                          step="0.01"
                                          min="0"
                                          value={adminActionAmount}
                                          onChange={(e) => setAdminActionAmount(e.target.value)}
                                          className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-2.5 py-1.5 text-xs font-mono-num"
                                        />
                                      </div>
                                    )}
                                  <div
                                    className={
                                      adminActionTarget.decision === 'no_charge_authorized' ||
                                      adminActionTarget.decision === 'cancelled'
                                        ? 'sm:col-span-2'
                                        : ''
                                    }
                                  >
                                    <label className="block text-[11px] font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                                      Motivo / Observação
                                    </label>
                                    <input
                                      type="text"
                                      value={adminActionComment}
                                      onChange={(e) => setAdminActionComment(e.target.value)}
                                      placeholder="Observação do Administrador..."
                                      className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-2.5 py-1.5 text-xs"
                                    />
                                  </div>
                                </div>
                                <DigitalSignaturePad
                                  defaultSignerName={currentUser.name}
                                  declarationText={`Confirmo e assino como Administrador a decisão sobre a nota de ferramenta ${note.noteNumber}.`}
                                  submitLabel="Assinar e Salvar Decisão"
                                  submitVariant="primary"
                                  submitting={submitting}
                                  onCancel={() => setAdminActionTarget(null)}
                                  onConfirm={handleConfirmAdminHistoryDecision}
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}
            </>
          )}
          <span className="hidden">{String(Boolean(onRefresh))}</span>
        </div>
      )}

      <RequestMediaLightbox
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
      />
    </div>
  );
};
