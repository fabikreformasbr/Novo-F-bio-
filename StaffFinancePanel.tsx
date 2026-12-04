import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Lock,
  MessageCircle,
  MessageSquare,
  Package,
  PenTool,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Wallet,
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
  EmployeeMaterialNote,
  InspectionSignature,
  MaterialFinancialDecision,
  ToolFinancialDecision,
  ToolNote,
  UserPublic,
  UserRole,
} from '../types';
import { DigitalSignaturePad } from './DigitalSignaturePad';

function formatDateTimeShort(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return formatDateBR(iso);
  return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

export function getToolNoteFinancialValue(note: ToolNote): number {
  const baseTotal = Number(
    (
      note.totalAmount ??
      note.items.reduce(
        (s, i) => s + Number(i.quantity || 0) * Number(i.unitPrice || 0),
        0,
      )
    ).toFixed(2),
  );
  if (
    note.status === 'Devolvida ao Almoxarifado' ||
    note.status === 'Cancelada pelo Admin' ||
    note.financialDecision === 'returned' ||
    note.financialDecision === 'cancelled'
  ) {
    return 0;
  }
  if (note.financialDecision === 'no_charge_authorized') {
    return 0;
  }
  return Number((note.chargedAmount ?? baseTotal).toFixed(2));
}

export function getMaterialNoteFinancialValue(note: EmployeeMaterialNote): number {
  if (
    note.status === 'Cancelada pelo Admin' ||
    note.financialDecision === 'no_charge_authorized' ||
    note.financialDecision === 'returned_to_warehouse' ||
    note.financialDecision === 'cancelled'
  ) {
    return 0;
  }
  if (
    (Boolean(note.clientId) || note.usageScope === 'Cliente / Obra') &&
    note.financialDecision !== 'charge_employee'
  ) {
    return 0;
  }
  return Number((note.chargedAmount ?? note.totalAmount).toFixed(2));
}

function getToolFinancialLabel(note: ToolNote): {
  label: string;
  toneClass: string;
} {
  if (note.status === 'Cancelada pelo Admin' || note.financialDecision === 'cancelled') {
    return {
      label: 'Cancelada pelo Administrador (Assinada)',
      toneClass: 'text-[#5C6561] dark:text-[#9CA6A1]',
    };
  }
  if (note.status === 'Devolvida ao Almoxarifado' || note.financialDecision === 'returned') {
    return {
      label: 'Devolvida ao Almoxarifado (Sem Cobrança)',
      toneClass: 'text-emerald-700 dark:text-emerald-400',
    };
  }
  if (note.financialDecision === 'no_charge_authorized') {
    return {
      label: 'Autorizado Não Cobrar (Admin)',
      toneClass: 'text-emerald-700 dark:text-emerald-400',
    };
  }
  if (note.financialDecision === 'charge_employee') {
    return {
      label: 'Descontar no Financeiro do Funcionário',
      toneClass: 'text-red-700 dark:text-red-400',
    };
  }
  if (note.financialDecision === 'pending_admin') {
    return {
      label: 'Aguardando Confirmação do Admin',
      toneClass: 'text-amber-700 dark:text-amber-400',
    };
  }
  return {
    label: 'Obrigatório Devolver (Em Posse)',
    toneClass: 'text-amber-800 dark:text-amber-300',
  };
}

function getMaterialFinancialLabel(note: EmployeeMaterialNote): {
  label: string;
  toneClass: string;
} {
  if (note.status === 'Cancelada pelo Admin' || note.financialDecision === 'cancelled') {
    return {
      label: 'Cancelada pelo Administrador (Assinada)',
      toneClass: 'text-[#5C6561] dark:text-[#9CA6A1]',
    };
  }
  switch (note.financialDecision) {
    case 'no_charge_authorized':
      return {
        label: 'Autorizado Não Descontar (Admin)',
        toneClass: 'text-emerald-700 dark:text-emerald-400',
      };
    case 'charge_employee':
      return {
        label: 'Descontar do Funcionário',
        toneClass: 'text-red-700 dark:text-red-400',
      };
    case 'return_required':
      return {
        label: 'Aguardando Devolução de Material / Sobra',
        toneClass: 'text-amber-800 dark:text-amber-300',
      };
    case 'returned_to_warehouse':
      return {
        label: 'Material Devolvido ao Almoxarifado',
        toneClass: 'text-emerald-700 dark:text-emerald-400',
      };
    default:
      return {
        label: 'Lançado no Financeiro — Aguardando Admin',
        toneClass: 'text-amber-700 dark:text-amber-400',
      };
  }
}

function buildWhatsappSupportHref(employeeName: string, detail?: string): string {
  const text = detail
    ? `Olá! Sou ${employeeName} (Fabik Reformas) e preciso de suporte do Administrador sobre o lançamento financeiro: ${detail}`
    : `Olá! Sou ${employeeName} (Fabik Reformas) e preciso de suporte do Administrador sobre meu Financeiro de Ferramentas/Materiais.`;
  return toWhatsappBusinessHref(SUPPORT_WHATSAPP_NUMBER, text);
}

function renderMiniSignature(sig?: InspectionSignature | null, label?: string) {
  if (!sig) return null;
  return (
    <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-2">
      {label && (
        <p className="text-[10px] font-bold uppercase tracking-wide text-[#5C6561] dark:text-[#9CA6A1] mb-1">
          {label}
        </p>
      )}
      {sig.mode === 'draw' ? (
        <img
          src={sig.data}
          alt={sig.signerName}
          className="h-10 w-auto max-w-full object-contain rounded border border-[#EEF2F0] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-1.5"
        />
      ) : (
        <p className="font-display italic text-sm text-[#161918] dark:text-[#F8FAF9] rounded border border-[#EEF2F0] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-2 py-0.5">
          {sig.data}
        </p>
      )}
      <p className="mt-1 text-[10px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
        {sig.signerName} · {formatDateTimeShort(sig.signedAt)}
      </p>
    </div>
  );
}

interface StaffFinancePanelProps {
  userRole: UserRole;
  currentUser: UserPublic;
  employees: UserPublic[];
  toolNotes: ToolNote[];
  employeeMaterialNotes: EmployeeMaterialNote[];
  onRefresh: () => Promise<void>;
}

export const StaffFinancePanel: React.FC<StaffFinancePanelProps> = ({
  userRole,
  currentUser,
  employees,
  toolNotes,
  employeeMaterialNotes,
  onRefresh,
}) => {
  const isAdmin = userRole === 'admin';
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(
    isAdmin ? 'all' : currentUser.id,
  );
  const [searchQuery, setSearchQuery] = useState('');

  // Inline support box (Employee)
  const [showSupportForm, setShowSupportForm] = useState(false);
  const [supportMsg, setSupportMsg] = useState('');
  const [sendingSupport, setSendingSupport] = useState(false);

  // Admin decision state
  const [activeAdminToolNoteId, setActiveAdminToolNoteId] = useState<string | null>(null);
  const [activeAdminMatNoteId, setActiveAdminMatNoteId] = useState<string | null>(null);
  const [customAmountInput, setCustomAmountInput] = useState('');
  const [decisionNoteInput, setDecisionNoteInput] = useState('');
  const [pendingDecisionSign, setPendingDecisionSign] = useState<{
    kind: 'tool' | 'material';
    noteId: string;
    decision: ToolFinancialDecision | MaterialFinancialDecision;
    label: string;
  } | null>(null);

  // Return signing state (Tool return or Material return)
  const [returnSignTarget, setReturnSignTarget] = useState<{
    kind: 'tool' | 'material';
    noteId: string;
    noteNumber: string;
  } | null>(null);
  const [returnNotesInput, setReturnNotesInput] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [expandedToolIds, setExpandedToolIds] = useState<Set<string>>(() => new Set());
  const [expandedMatIds, setExpandedMatIds] = useState<Set<string>>(() => new Set());

  const toggleId = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const visibleToolNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return toolNotes.filter((n) => {
      if (!isAdmin && n.employeeId !== currentUser.id) return false;
      if (isAdmin && selectedEmployeeId !== 'all' && n.employeeId !== selectedEmployeeId) {
        return false;
      }
      if (!q) return true;
      return (
        n.noteNumber.toLowerCase().includes(q) ||
        n.employeeName.toLowerCase().includes(q) ||
        n.items.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [toolNotes, isAdmin, currentUser.id, selectedEmployeeId, searchQuery]);

  const visibleMaterialNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employeeMaterialNotes.filter((n) => {
      const isClientNote = Boolean(n.clientId) || n.usageScope === 'Cliente / Obra';
      if (isClientNote && n.financialDecision !== 'charge_employee') {
        return false;
      }
      if (!isAdmin && n.employeeId !== currentUser.id) return false;
      if (isAdmin && selectedEmployeeId !== 'all' && n.employeeId !== selectedEmployeeId) {
        return false;
      }
      if (!q) return true;
      return (
        n.noteNumber.toLowerCase().includes(q) ||
        n.employeeName.toLowerCase().includes(q) ||
        (n.clientName ?? '').toLowerCase().includes(q) ||
        n.items.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [employeeMaterialNotes, isAdmin, currentUser.id, selectedEmployeeId, searchQuery]);

  const toolsTotal = useMemo(
    () =>
      Number(
        visibleToolNotes
          .reduce((sum, n) => sum + getToolNoteFinancialValue(n), 0)
          .toFixed(2),
      ),
    [visibleToolNotes],
  );

  const materialsTotal = useMemo(
    () =>
      Number(
        visibleMaterialNotes
          .reduce((sum, n) => sum + getMaterialNoteFinancialValue(n), 0)
          .toFixed(2),
      ),
    [visibleMaterialNotes],
  );

  const grandTotal = Number((toolsTotal + materialsTotal).toFixed(2));

  const handleSendSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportMsg.trim()) return;
    setError(null);
    setSendingSupport(true);
    try {
      await apiFetch('/api/employee/support-message', {
        method: 'POST',
        body: JSON.stringify({
          subject: 'Solicitação de revisão no Financeiro (Ferramentas / Materiais)',
          message: supportMsg.trim(),
        }),
      });
      setSupportMsg('');
      setShowSupportForm(false);
      await onRefresh();
      setFeedback('Mensagem enviada para o suporte / Administrador!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar mensagem.');
    } finally {
      setSendingSupport(false);
    }
  };

  const submitToolDecision = async (
    noteId: string,
    decision: ToolFinancialDecision,
    signature?: InspectionSignature,
  ) => {
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      const parsedAmount = customAmountInput.trim()
        ? Number(customAmountInput.replace(',', '.'))
        : undefined;
      await apiFetch(`/api/admin/tool-notes/${noteId}/financial-decision`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          customAmount: Number.isFinite(parsedAmount) ? parsedAmount : undefined,
          note: decisionNoteInput.trim() || undefined,
          signature,
        }),
      });
      setActiveAdminToolNoteId(null);
      setPendingDecisionSign(null);
      setCustomAmountInput('');
      setDecisionNoteInput('');
      await onRefresh();
      setFeedback('Decisão financeira da ferramenta atualizada e registrada no histórico!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar decisão da ferramenta.');
    } finally {
      setSubmitting(false);
    }
  };

  const submitMaterialDecision = async (
    noteId: string,
    decision: MaterialFinancialDecision,
    signature?: InspectionSignature,
  ) => {
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      const parsedAmount = customAmountInput.trim()
        ? Number(customAmountInput.replace(',', '.'))
        : undefined;
      await apiFetch(`/api/admin/employee-material-notes/${noteId}/financial-decision`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          customAmount: Number.isFinite(parsedAmount) ? parsedAmount : undefined,
          note: decisionNoteInput.trim() || undefined,
          signature,
        }),
      });
      setActiveAdminMatNoteId(null);
      setPendingDecisionSign(null);
      setCustomAmountInput('');
      setDecisionNoteInput('');
      await onRefresh();
      setFeedback('Autorização financeira do material salva e registrada no histórico!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar decisão do material.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReturnSign = async (sig: InspectionSignature) => {
    if (!returnSignTarget) return;
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      if (returnSignTarget.kind === 'tool') {
        await apiFetch(`/api/tool-notes/${returnSignTarget.noteId}/return`, {
          method: 'POST',
          body: JSON.stringify({
            signature: sig,
            returnNotes: returnNotesInput.trim() || undefined,
          }),
        });
      } else {
        await apiFetch(
          `/api/employee-material-notes/${returnSignTarget.noteId}/return`,
          {
            method: 'POST',
            body: JSON.stringify({
              signature: sig,
              returnNotes: returnNotesInput.trim() || undefined,
            }),
          },
        );
      }
      setReturnSignTarget(null);
      setReturnNotesInput('');
      await onRefresh();
      setFeedback(
        `Assinatura de devolução registrada na nota ${returnSignTarget.noteNumber}!`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar devolução.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminDeleteMaterialNote = async (noteId: string) => {
    if (!isAdmin) return;
    setError(null);
    try {
      await apiFetch(`/api/admin/employee-material-notes/${noteId}`, {
        method: 'DELETE',
      });
      await onRefresh();
      setFeedback('Nota removida exclusivamente pelo Administrador.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir nota.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
            <Wallet className="h-6 w-6 text-[#047857] dark:text-[#10B981]" />
            {isAdmin
              ? 'Financeiro do Almoxarifado — Ferramentas & Materiais'
              : 'Meu Financeiro do Almoxarifado — Ferramentas & Materiais'}
          </h2>
          <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
            {isAdmin
              ? 'Confira os valores em posse ou responsabilidade de cada colaborador. Autorize uso interno (sem desconto), exija devolução ou lance desconto.'
              : 'Tudo que você retira ou lança em nota aparece aqui separado por Ferramentas (devolução obrigatória) e Materiais até autorização do Administrador.'}
          </p>
        </div>

        {!isAdmin && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={buildWhatsappSupportHref(currentUser.name)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A]"
            >
              <MessageCircle className="h-4 w-4 text-[#10B981]" />
              Suporte WhatsApp
              <ExternalLink className="h-3 w-3 opacity-75" />
            </a>
            <button
              type="button"
              onClick={() => setShowSupportForm((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 cursor-pointer"
            >
              <MessageSquare className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
              Mensagem no Sistema
            </button>
          </div>
        )}
      </div>

      {/* Aviso de bloqueio para funcionário + formulário de suporte */}
      {!isAdmin && (
        <div className="rounded-xl border border-[#10B981] bg-amber-50/60 dark:bg-amber-950/40 p-4 space-y-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-100">
            <Lock className="h-4 w-4 text-[#161918] dark:text-[#F8FAF9] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                Registro Protegido — Apenas o Administrador pode liberar ou voltar atrás
              </p>
              <p className="mt-0.5">
                Após assinar uma nota de ferramenta ou material (mesmo em Uso Geral / Interno), o valor integral entra no seu Financeiro e não pode ser apagado por você. Precisa contestar ou ajustar algo? Fale com o suporte no WhatsApp acima.
              </p>
            </div>
          </div>

          {showSupportForm && (
            <form onSubmit={handleSendSupport} className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-amber-200/70">
              <input
                type="text"
                required
                value={supportMsg}
                onChange={(e) => setSupportMsg(e.target.value)}
                placeholder="Descreva o número da nota e o ajuste que precisa solicitar ao Administrador..."
                className="flex-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={sendingSupport}
                className="rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
              >
                {sendingSupport ? 'Enviando...' : 'Enviar para o Suporte'}
              </button>
            </form>
          )}
        </div>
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

      {/* Resumo Total + Separado Ferramentas / Materiais */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-[#161918] dark:border-[#10B981]/70 bg-[#161918] dark:bg-[#262B29] p-5 text-white">
          <p className="text-xs font-semibold uppercase tracking-wide text-white/80">
            Total Geral no Financeiro
          </p>
          <p className="mt-1.5 font-display text-3xl font-extrabold text-[#10B981] font-mono-num">
            {formatCurrencyBRL(grandTotal)}
          </p>
          <p className="mt-1 text-[11px] text-white/75">
            Soma de Ferramentas + Materiais em responsabilidade / desconto
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#5C6561] dark:text-[#9CA6A1]">
              Ferramentas (Separado)
            </p>
            <Wrench className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
          </div>
          <p className="mt-1.5 font-display text-2xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
            {formatCurrencyBRL(toolsTotal)}
          </p>
          <p className="mt-1 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
            Devolução obrigatória ou valor definido pelo Admin
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#5C6561] dark:text-[#9CA6A1]">
              Materiais (Separado)
            </p>
            <Package className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
          </div>
          <p className="mt-1.5 font-display text-2xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
            {formatCurrencyBRL(materialsTotal)}
          </p>
          <p className="mt-1 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
            Aguardando autorização do Admin, devolução ou desconto
          </p>
        </div>
      </div>

      {/* Filtros Admin / Busca */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        {isAdmin && (
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-[#161918] dark:text-[#F8FAF9] shrink-0" />
            <select
              value={selectedEmployeeId}
              onChange={(e) => setSelectedEmployeeId(e.target.value)}
              className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9]"
            >
              <option value="all">Todos os Colaboradores ({employees.length})</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747E7A] dark:text-[#747E7A]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Pesquisar nota, ferramenta, material ou colaborador..."
            className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] pl-9 pr-3 py-2 text-xs focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
          />
        </div>
      </div>

      {/* BLOCO 1 SEPARADO: FERRAMENTAS */}
      <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
        <div className="border-b border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
              <Wrench className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
              1. Ferramentas — Valor a Devolver &amp; Controle Financeiro ({visibleToolNotes.length})
            </h3>
            <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
              Ferramenta retornável tem devolução obrigatória: o valor cheio fica retido no Financeiro até a devolução assinada pelos dois ou decisão do Administrador.
            </p>
          </div>
          <span className="font-mono-num text-sm font-extrabold text-[#161918] dark:text-[#F8FAF9]">
            Subtotal Ferramentas: {formatCurrencyBRL(toolsTotal)}
          </span>
        </div>

        {visibleToolNotes.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
            Nenhuma nota de ferramenta registrada para este filtro.
          </div>
        ) : (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {visibleToolNotes.map((note) => {
              const finVal = getToolNoteFinancialValue(note);
              const fullTotal = Number(
                (
                  note.totalAmount ??
                  note.items.reduce((s, i) => s + i.quantity * i.unitPrice, 0)
                ).toFixed(2),
              );
              const finMeta = getToolFinancialLabel(note);
              const isAdminEditing = activeAdminToolNoteId === note.id;
              const isSigningReturn =
                returnSignTarget?.kind === 'tool' && returnSignTarget.noteId === note.id;
              const canSignReturn =
                (note.status === 'Em Posse do Funcionário' ||
                  note.status === 'Aguardando Assinatura (Devolução)') &&
                ((isAdmin && !note.adminReturnSignature) ||
                  (!isAdmin && note.employeeId === currentUser.id && !note.employeeReturnSignature));
              const isExpanded =
                expandedToolIds.has(note.id) || isAdminEditing || isSigningReturn;

              if (!isExpanded) {
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => toggleId(setExpandedToolIds, note.id)}
                    className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {note.noteNumber}
                      </span>
                      <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                        {note.employeeName}
                      </p>
                      <p className={`text-[11px] font-semibold line-clamp-1 ${finMeta.toneClass}`}>
                        {finMeta.label}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px]">
                      <span className="text-[#5C6561] dark:text-[#9CA6A1]">
                        {note.items.length} item(ns)
                      </span>
                      <span
                        className={`font-mono-num font-bold ${
                          finVal > 0 ? 'text-amber-700' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {formatCurrencyBRL(finVal)}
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
                      if (!isAdminEditing && !isSigningReturn) {
                        toggleId(setExpandedToolIds, note.id);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (!isAdminEditing && !isSigningReturn && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        toggleId(setExpandedToolIds, note.id);
                      }
                    }}
                    className="flex items-center justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-2 cursor-pointer"
                  >
                    <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                      {note.noteNumber} · {note.employeeName}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveAdminToolNoteId(null);
                        setPendingDecisionSign(null);
                        setReturnSignTarget(null);
                        toggleId(setExpandedToolIds, note.id);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] cursor-pointer"
                    >
                      Recolher
                      <ChevronUp className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {note.noteNumber}
                        </span>
                        <span className="text-[#BCC7C2] dark:text-[#5C6561]">·</span>
                        <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">{note.employeeName}</span>
                        <span className="text-[#BCC7C2] dark:text-[#5C6561]">·</span>
                        <span className="text-[#5C6561] dark:text-[#9CA6A1]">{note.status}</span>
                      </div>
                      <p className={`text-xs font-bold ${finMeta.toneClass}`}>
                        {finMeta.label}
                      </p>
                      <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                        Retirada: {formatDateTimeShort(note.checkoutDate || note.checkoutRequestedAt)}
                        {note.returnDate && ` · Devolvida: ${formatDateTimeShort(note.returnDate)}`}
                      </p>
                      {note.financialDecisionBy && (
                        <p className="text-[11px] text-[#161918] dark:text-[#F8FAF9] font-medium">
                          Decisão de {note.financialDecisionBy} em {formatDateTimeShort(note.financialDecisionAt)}
                          {note.financialDecisionNote ? ` — "${note.financialDecisionNote}"` : ''}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
                      <div className="text-right">
                        <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                          Valor Total dos Itens: {formatCurrencyBRL(fullTotal)}
                        </p>
                        <p
                          className={`font-display text-lg font-extrabold font-mono-num ${
                            finVal > 0 ? 'text-amber-700' : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          No Financeiro: {formatCurrencyBRL(finVal)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canSignReturn && !isSigningReturn && (
                          <button
                            type="button"
                            onClick={() =>
                              setReturnSignTarget({
                                kind: 'tool',
                                noteId: note.id,
                                noteNumber: note.noteNumber,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Assinar Devolução
                          </button>
                        )}

                        {isAdmin ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (isAdminEditing) {
                                setActiveAdminToolNoteId(null);
                                setPendingDecisionSign(null);
                              } else {
                                setActiveAdminToolNoteId(note.id);
                                setCustomAmountInput(String(fullTotal));
                                setDecisionNoteInput(note.financialDecisionNote ?? '');
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 cursor-pointer"
                          >
                            <ShieldCheck className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                            {isAdminEditing ? 'Fechar Decisão' : 'Decidir / Voltar Atrás (Admin)'}
                          </button>
                        ) : (
                          <a
                            href={buildWhatsappSupportHref(
                              currentUser.name,
                              `Nota de Ferramenta ${note.noteNumber} (${formatCurrencyBRL(fullTotal)})`,
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45"
                          >
                            <MessageCircle className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                            Suporte WhatsApp
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Lista dos itens da nota */}
                  <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 text-xs space-y-1">
                    {note.items.map((it) => (
                      <div key={it.toolId} className="flex justify-between gap-2 font-mono-num">
                        <span className="font-semibold text-[#222725] dark:text-[#EEF2F0]">
                          {it.quantity} {it.unit} × {it.name}{' '}
                          <span className="font-normal text-[#5C6561] dark:text-[#9CA6A1]">
                            ({it.itemKind === 'descartavel' ? 'Descartável' : 'Obrigatório Devolver'})
                          </span>
                        </span>
                        <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {formatCurrencyBRL(it.quantity * it.unitPrice)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {note.financialAdminSignature && (
                    <div className="max-w-xs">
                      {renderMiniSignature(
                        note.financialAdminSignature,
                        'Assinatura de Autorização do Admin',
                      )}
                    </div>
                  )}

                  {isSigningReturn && (
                    <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#F8FAF9] dark:bg-[#262B29] p-4 space-y-3">
                      <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                        Assinar Devolução de Ferramenta · {note.noteNumber}
                      </p>
                      <input
                        type="text"
                        value={returnNotesInput}
                        onChange={(e) => setReturnNotesInput(e.target.value)}
                        placeholder="Observação na devolução (opcional)..."
                        className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs"
                      />
                      <DigitalSignaturePad
                        defaultSignerName={currentUser.name}
                        declarationText={`Confirmo a devolução das ferramentas da nota ${note.noteNumber} ao almoxarifado.`}
                        submitLabel="Assinar Devolução"
                        submitVariant="primary"
                        submitting={submitting}
                        onCancel={() => setReturnSignTarget(null)}
                        onConfirm={handleConfirmReturnSign}
                      />
                    </div>
                  )}

                  {isAdmin && isAdminEditing && (
                    <div className="rounded-xl border border-[#161918]/30 dark:border-[#10B981]/40 bg-emerald-50/40 dark:bg-emerald-950/40 p-4 space-y-3 text-xs">
                      <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                        Decisão Exclusiva do Administrador — {note.noteNumber}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                            Valor no Financeiro (R$) se cobrar/reter
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={customAmountInput}
                            onChange={(e) => setCustomAmountInput(e.target.value)}
                            className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                            Justificativa / Observação (fica no Histórico)
                          </label>
                          <input
                            type="text"
                            value={decisionNoteInput}
                            onChange={(e) => setDecisionNoteInput(e.target.value)}
                            placeholder="Ex.: Autorizado não cobrar / Desconto por extravio..."
                            className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs"
                          />
                        </div>
                      </div>

                      {!pendingDecisionSign || pendingDecisionSign.noteId !== note.id ? (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() =>
                              setPendingDecisionSign({
                                kind: 'tool',
                                noteId: note.id,
                                decision: 'no_charge_authorized',
                                label: 'Autorizar Não Cobrar (Assinar Admin)',
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <PenTool className="h-3.5 w-3.5 text-[#10B981]" />
                            Não Cobrar (Assinar Admin)
                          </button>

                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() =>
                              setPendingDecisionSign({
                                kind: 'tool',
                                noteId: note.id,
                                decision: 'must_return',
                                label: 'Manter Devolução Obrigatória (Assinar Admin)',
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 cursor-pointer"
                          >
                            <PenTool className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                            Manter Devolução (Assinar)
                          </button>

                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() =>
                              setPendingDecisionSign({
                                kind: 'tool',
                                noteId: note.id,
                                decision: 'charge_employee',
                                label: 'Descontar / Cobrar do Funcionário (Assinar Admin)',
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 cursor-pointer"
                          >
                            <PenTool className="h-3.5 w-3.5" />
                            Descontar do Funcionário (Assinar)
                          </button>

                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() =>
                              setPendingDecisionSign({
                                kind: 'tool',
                                noteId: note.id,
                                decision: 'cancelled',
                                label: 'Cancelar Nota / Não Autorizar (Assinar Admin)',
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                            Cancelar Nota (Assinar)
                          </button>
                        </div>
                      ) : (
                        <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2">
                          <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {pendingDecisionSign.label}
                          </p>
                          <DigitalSignaturePad
                            defaultSignerName={currentUser.name}
                            declarationText={
                              pendingDecisionSign.decision === 'cancelled'
                                ? `Como Administrador, cancelo a nota de ferramenta ${note.noteNumber} sem cobrança no financeiro.`
                                : pendingDecisionSign.decision === 'charge_employee'
                                  ? `Como Administrador, confirmo o desconto referente à nota ${note.noteNumber} no financeiro do colaborador.`
                                  : pendingDecisionSign.decision === 'must_return'
                                    ? `Como Administrador, confirmo que a ferramenta da nota ${note.noteNumber} permanece de devolução obrigatória.`
                                    : `Como Administrador, autorizo não cobrar do colaborador o valor referente à nota ${note.noteNumber}.`
                            }
                            submitLabel="Assinar e Confirmar Decisão"
                            submitVariant="primary"
                            submitting={submitting}
                            onCancel={() => setPendingDecisionSign(null)}
                            onConfirm={(sig) =>
                              submitToolDecision(
                                note.id,
                                pendingDecisionSign.decision as ToolFinancialDecision,
                                sig,
                              )
                            }
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* BLOCO 2 SEPARADO: MATERIAIS */}
      <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden">
        <div className="border-b border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9] flex items-center gap-2">
              <Package className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
              2. Materiais (Uso Geral / Estoque Interno) ({visibleMaterialNotes.length})
            </h3>
            <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
              Materiais retirados e assinados pelo colaborador caem automaticamente no Financeiro até o Administrador autorizar não descontar, exigir devolução de sobra ou confirmar o desconto.
            </p>
          </div>
          <span className="font-mono-num text-sm font-extrabold text-[#161918] dark:text-[#F8FAF9]">
            Subtotal Materiais: {formatCurrencyBRL(materialsTotal)}
          </span>
        </div>

        {visibleMaterialNotes.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#5C6561] dark:text-[#9CA6A1]">
            Nenhuma nota de material registrada para este filtro.
          </div>
        ) : (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {visibleMaterialNotes.map((note) => {
              const finVal = getMaterialNoteFinancialValue(note);
              const finMeta = getMaterialFinancialLabel(note);
              const isAdminEditing = activeAdminMatNoteId === note.id;
              const isSigningReturn =
                returnSignTarget?.kind === 'material' && returnSignTarget.noteId === note.id;
              const canSignMatReturn =
                note.financialDecision === 'return_required' &&
                ((isAdmin && !note.adminReturnSignature) ||
                  (!isAdmin && note.employeeId === currentUser.id && !note.employeeReturnSignature));
              const isExpanded =
                expandedMatIds.has(note.id) || isAdminEditing || isSigningReturn;

              if (!isExpanded) {
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => toggleId(setExpandedMatIds, note.id)}
                    className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-3.5 hover:border-[#161918]/60 dark:hover:border-[#10B981]/60 hover:bg-[#EEF2F0]/80 dark:hover:bg-[#262B29]/80 transition cursor-pointer flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9]">
                        {note.noteNumber}
                      </span>
                      <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9] truncate">
                        {note.employeeName}
                      </p>
                      <p className={`text-[11px] font-semibold line-clamp-1 ${finMeta.toneClass}`}>
                        {finMeta.label}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px]">
                      <span className="text-[#5C6561] dark:text-[#9CA6A1]">
                        {note.items.length} item(ns)
                      </span>
                      <span
                        className={`font-mono-num font-bold ${
                          finVal > 0 ? 'text-amber-700' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {formatCurrencyBRL(finVal)}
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
                      if (!isAdminEditing && !isSigningReturn) {
                        toggleId(setExpandedMatIds, note.id);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (!isAdminEditing && !isSigningReturn && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        toggleId(setExpandedMatIds, note.id);
                      }
                    }}
                    className="flex items-center justify-between gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-2 cursor-pointer"
                  >
                    <span className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                      {note.noteNumber} · {note.employeeName}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveAdminMatNoteId(null);
                        setPendingDecisionSign(null);
                        setReturnSignTarget(null);
                        toggleId(setExpandedMatIds, note.id);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#161918] dark:text-[#F8FAF9] cursor-pointer"
                    >
                      Recolher
                      <ChevronUp className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono-num font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {note.noteNumber}
                        </span>
                        <span className="text-[#BCC7C2] dark:text-[#5C6561]">·</span>
                        <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">{note.employeeName}</span>
                        <span className="text-[#BCC7C2] dark:text-[#5C6561]">·</span>
                        <span className="font-semibold text-[#161918] dark:text-[#F8FAF9]">
                          {note.usageScope || (note.clientId ? 'Cliente / Obra' : 'Uso Geral / Interno')}
                        </span>
                        {note.clientName && (
                          <>
                            <span className="text-[#BCC7C2] dark:text-[#5C6561]">·</span>
                            <span className="text-[#4B5450] dark:text-[#BCC7C2]">Cliente: {note.clientName}</span>
                          </>
                        )}
                      </div>
                      <p className={`text-xs font-bold ${finMeta.toneClass}`}>
                        {finMeta.label}
                      </p>
                      <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                        Emitida: {formatDateTimeShort(note.createdAt)} · {note.purpose}
                        {note.returnedAt && ` · Devolvida: ${formatDateTimeShort(note.returnedAt)}`}
                      </p>
                      {note.financialDecisionBy && (
                        <p className="text-[11px] text-[#161918] dark:text-[#F8FAF9] font-medium">
                          Autorizado/Definido por {note.financialDecisionBy} em{' '}
                          {formatDateTimeShort(note.financialDecisionAt)}
                          {note.financialDecisionNote ? ` — "${note.financialDecisionNote}"` : ''}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
                      <div className="text-right">
                        <p className="text-[11px] text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                          Valor da Nota: {formatCurrencyBRL(note.totalAmount)}
                        </p>
                        <p
                          className={`font-display text-lg font-extrabold font-mono-num ${
                            finVal > 0 ? 'text-amber-700' : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          No Financeiro: {formatCurrencyBRL(finVal)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canSignMatReturn && !isSigningReturn && (
                          <button
                            type="button"
                            onClick={() =>
                              setReturnSignTarget({
                                kind: 'material',
                                noteId: note.id,
                                noteNumber: note.noteNumber,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3 py-1.5 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Assinar Devolução de Material
                          </button>
                        )}

                        {isAdmin ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (isAdminEditing) {
                                setActiveAdminMatNoteId(null);
                                setPendingDecisionSign(null);
                              } else {
                                setActiveAdminMatNoteId(note.id);
                                setCustomAmountInput(
                                  String(note.chargedAmount ?? note.totalAmount),
                                );
                                setDecisionNoteInput(note.financialDecisionNote ?? '');
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45 cursor-pointer"
                          >
                            <ShieldAlert className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                            {isAdminEditing
                              ? 'Fechar Autorização'
                              : 'Autorizar / Descontar / Voltar Atrás'}
                          </button>
                        ) : (
                          <a
                            href={buildWhatsappSupportHref(
                              currentUser.name,
                              `Nota de Material ${note.noteNumber} (${formatCurrencyBRL(note.totalAmount)} — ${note.usageScope || 'Uso Geral'})`,
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-2.5 py-1.5 text-[11px] font-bold text-[#161918] dark:text-[#F8FAF9] hover:bg-emerald-50 dark:hover:bg-emerald-950/45"
                          >
                            <MessageCircle className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                            Suporte WhatsApp
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Materiais na nota */}
                  <div className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-3 text-xs space-y-1">
                    {note.items.map((it) => (
                      <div key={it.materialId} className="flex justify-between gap-2 font-mono-num">
                        <span className="font-semibold text-[#222725] dark:text-[#EEF2F0]">
                          {it.quantity} {it.unit} × {it.name}
                        </span>
                        <span className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                          {formatCurrencyBRL(it.subtotal)}
                        </span>
                      </div>
                    ))}
                    {note.notes && (
                      <p className="pt-1 border-t border-[#E2E7E4] dark:border-[#262B29] text-[#4B5450] dark:text-[#BCC7C2]">
                        Obs.: {note.notes}
                      </p>
                    )}
                  </div>

                  {/* Assinaturas registradas */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {renderMiniSignature(note.employeeSignature, 'Assinatura Funcionário')}
                    {renderMiniSignature(
                      note.financialAdminSignature || note.adminSignature,
                      'Assinatura / Autorização Admin',
                    )}
                    {note.financialDecision === 'return_required' ||
                    note.financialDecision === 'returned_to_warehouse'
                      ? renderMiniSignature(
                          note.employeeReturnSignature || note.adminReturnSignature,
                          'Devolução ao Almoxarifado',
                        )
                      : null}
                  </div>

                  {isSigningReturn && (
                    <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#F8FAF9] dark:bg-[#262B29] p-4 space-y-3">
                      <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                        Assinar Devolução de Material / Sobra · {note.noteNumber}
                      </p>
                      <input
                        type="text"
                        value={returnNotesInput}
                        onChange={(e) => setReturnNotesInput(e.target.value)}
                        placeholder="Ex.: Usou 2 unidades na obra, devolvendo o restante ao almoxarifado..."
                        className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs"
                      />
                      <DigitalSignaturePad
                        defaultSignerName={currentUser.name}
                        declarationText={`Confirmo a devolução dos materiais / sobras da nota ${note.noteNumber} ao almoxarifado.`}
                        submitLabel="Assinar Devolução"
                        submitVariant="primary"
                        submitting={submitting}
                        onCancel={() => setReturnSignTarget(null)}
                        onConfirm={handleConfirmReturnSign}
                      />
                    </div>
                  )}

                  {isAdmin && isAdminEditing && (
                    <div className="rounded-xl border border-[#161918]/30 dark:border-[#10B981]/40 bg-emerald-50/40 dark:bg-emerald-950/40 p-4 space-y-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                          Autorização Exclusiva do Administrador — {note.noteNumber}
                        </p>
                        <button
                          type="button"
                          onClick={() => void handleAdminDeleteMaterialNote(note.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Excluir Nota (Admin)
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                            Valor a Devolver / Descontar (R$) — ex.: se usou parte
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={customAmountInput}
                            onChange={(e) => setCustomAmountInput(e.target.value)}
                            className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                            Observação / Motivo (fica no Histórico)
                          </label>
                          <input
                            type="text"
                            value={decisionNoteInput}
                            onChange={(e) => setDecisionNoteInput(e.target.value)}
                            placeholder="Ex.: Usado 2, devolver restante / Autorizado Uso Geral..."
                            className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs"
                          />
                        </div>
                      </div>

                      {!pendingDecisionSign || pendingDecisionSign.noteId !== note.id ? (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() =>
                              setPendingDecisionSign({
                                kind: 'material',
                                noteId: note.id,
                                decision: 'no_charge_authorized',
                                label: 'Autorizar Não Descontar do Funcionário (Assinar Admin)',
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <PenTool className="h-3.5 w-3.5 text-[#10B981]" />
                            Não Descontar (Assinar Admin)
                          </button>

                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() =>
                              setPendingDecisionSign({
                                kind: 'material',
                                noteId: note.id,
                                decision: 'return_required',
                                label: 'Exigir Devolução ao Almoxarifado (Assinar Admin)',
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-3.5 py-2 text-xs font-bold text-[#F8FAF9] border border-[#10B981]/60 hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
                          >
                            <PenTool className="h-3.5 w-3.5" />
                            Exigir Devolução (Assinar)
                          </button>

                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() =>
                              setPendingDecisionSign({
                                kind: 'material',
                                noteId: note.id,
                                decision: 'charge_employee',
                                label: 'Cobrar / Descontar do Funcionário (Assinar Admin)',
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 cursor-pointer"
                          >
                            <PenTool className="h-3.5 w-3.5" />
                            Descontar do Funcionário (Assinar)
                          </button>

                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() =>
                              setPendingDecisionSign({
                                kind: 'material',
                                noteId: note.id,
                                decision: 'cancelled',
                                label: 'Cancelar Nota / Não Autorizar (Assinar Admin)',
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800/60 bg-[#FFFFFF] dark:bg-[#1D2220] px-3.5 py-2 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/45 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                            Cancelar Nota (Assinar)
                          </button>

                          {note.financialDecision !== 'pending_admin' && (
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() =>
                                setPendingDecisionSign({
                                  kind: 'material',
                                  noteId: note.id,
                                  decision: 'pending_admin',
                                  label: 'Voltar Atrás / Reabrir Nota (Assinar Admin)',
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                            >
                              <PenTool className="h-3.5 w-3.5" />
                              Voltar Atrás (Assinar)
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-lg border border-[#161918] dark:border-[#10B981]/70 bg-[#FFFFFF] dark:bg-[#1D2220] p-3 space-y-2">
                          <p className="font-bold text-[#161918] dark:text-[#F8FAF9]">
                            {pendingDecisionSign.label}
                          </p>
                          <DigitalSignaturePad
                            defaultSignerName={currentUser.name}
                            declarationText={
                              pendingDecisionSign.decision === 'cancelled'
                                ? `Como Administrador, cancelo a nota ${note.noteNumber} sem cobrança no financeiro do colaborador.`
                                : pendingDecisionSign.decision === 'charge_employee'
                                  ? `Como Administrador, defino que os materiais da nota ${note.noteNumber} serão descontados/cobrados do colaborador conforme valor informado.`
                                  : pendingDecisionSign.decision === 'return_required'
                                    ? `Como Administrador, exijo a devolução dos materiais/sobras da nota ${note.noteNumber} ao almoxarifado.`
                                    : pendingDecisionSign.decision === 'pending_admin'
                                      ? `Como Administrador, reabro a definição financeira da nota ${note.noteNumber}.`
                                      : `Como Administrador, confirmo que os materiais da nota ${note.noteNumber} foram usados conforme autorizado e não serão descontados do colaborador.`
                            }
                            submitLabel="Assinar e Confirmar Decisão"
                            submitVariant="primary"
                            submitting={submitting}
                            onCancel={() => setPendingDecisionSign(null)}
                            onConfirm={(sig) =>
                              submitMaterialDecision(
                                note.id,
                                pendingDecisionSign.decision as MaterialFinancialDecision,
                                sig,
                              )
                            }
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
