import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  BookmarkCheck,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  HardHat,
  Layers,
  Package,
  Plus,
  Receipt,
  Save,
  Search,
  Star,
  Trash2,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { apiFetch } from '../api';
import {
  PLAN_META,
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  formatDurationMinutes,
  isInspectionConcluded,
} from '../constants';
import type {
  AdminReport,
  AdminReportCategory,
  AdminReportKpi,
  DashboardBootstrap,
} from '../types';
import {
  getMaterialNoteFinancialValue,
  getToolNoteFinancialValue,
} from './StaffFinancePanel';

interface ReportsViewProps {
  data: DashboardBootstrap;
  onRefresh: () => Promise<void>;
}

interface ReportTemplateMeta {
  id: AdminReportCategory;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}

const REPORT_TEMPLATES: ReportTemplateMeta[] = [
  {
    id: 'geral',
    label: 'Geral Executivo',
    shortDesc: 'Consolidado de operação e finanças',
    icon: Layers,
  },
  {
    id: 'financeiro',
    label: 'Financeiro & Boletos',
    shortDesc: 'Faturas, cofre e despesas',
    icon: Receipt,
  },
  {
    id: 'clientes',
    label: 'Clientes & Planos',
    shortDesc: 'Assinaturas, status e créditos',
    icon: Users,
  },
  {
    id: 'agenda',
    label: 'Agenda & Visitas',
    shortDesc: 'Atendimentos e cancelamentos',
    icon: Calendar,
  },
  {
    id: 'vistorias',
    label: 'Vistorias',
    shortDesc: 'Iniciais, de serviço e assinaturas',
    icon: ClipboardCheck,
  },
  {
    id: 'chamados',
    label: 'Chamados & Serviços',
    shortDesc: 'Solicitações, urgências e status',
    icon: Wrench,
  },
  {
    id: 'almoxarifado',
    label: 'Almoxarifado',
    shortDesc: 'Materiais, ferramentas e notas',
    icon: Package,
  },
  {
    id: 'equipe',
    label: 'Equipe & Campo',
    shortDesc: 'Produtividade por colaborador',
    icon: HardHat,
  },
  {
    id: 'avaliacoes',
    label: 'Avaliações',
    shortDesc: 'Notas, elogios e reclamações',
    icon: Star,
  },
];

const CATEGORY_LABELS: Record<AdminReportCategory, string> = {
  geral: 'Geral Executivo',
  financeiro: 'Financeiro & Boletos',
  clientes: 'Clientes & Planos',
  agenda: 'Agenda & Visitas',
  vistorias: 'Vistorias',
  chamados: 'Chamados & Serviços',
  almoxarifado: 'Almoxarifado',
  equipe: 'Equipe & Campo',
  avaliacoes: 'Avaliações',
};

function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function extractIsoDay(raw?: string | null): string {
  if (!raw) return '';
  return raw.split('T')[0].trim();
}

function isDateWithinRange(
  rawDate: string | undefined | null,
  dateFrom: string,
  dateTo: string,
): boolean {
  if (!dateFrom && !dateTo) return true;
  const day = extractIsoDay(rawDate);
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return true;
  if (dateFrom && day < dateFrom) return false;
  if (dateTo && day > dateTo) return false;
  return true;
}

function formatPeriodSummary(dateFrom?: string, dateTo?: string): string {
  if (dateFrom && dateTo) return `${formatDateBR(dateFrom)} a ${formatDateBR(dateTo)}`;
  if (dateFrom) return `A partir de ${formatDateBR(dateFrom)}`;
  if (dateTo) return `Até ${formatDateBR(dateTo)}`;
  return 'Todo o período';
}

function slugifyFilename(value: string): string {
  const normalized = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'relatorio-fabik';
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  const needsQuotes = /[;"\n\r]/.test(str);
  const safe = str.replace(/"/g, '""');
  return needsQuotes ? `"${safe}"` : safe;
}

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerBlobDownload(content: string, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface ReportDownloadPayload {
  code?: string;
  title: string;
  category: AdminReportCategory;
  dateFrom?: string;
  dateTo?: string;
  clientName?: string;
  employeeName?: string;
  notes?: string;
  kpis: AdminReportKpi[];
  columns: string[];
  rows: string[][];
  createdByName?: string;
  createdAt?: string;
}

function downloadReportCsv(report: ReportDownloadPayload): void {
  const metaRows = [
    ['Fabik Premium — Relatório Administrativo'],
    ['Código', report.code || 'Prévia não salva'],
    ['Título', report.title],
    ['Categoria', CATEGORY_LABELS[report.category]],
    ['Período', formatPeriodSummary(report.dateFrom, report.dateTo)],
    ['Cliente', report.clientName || 'Todos'],
    ['Colaborador', report.employeeName || 'Todos'],
    ['Emitido em', formatDateTimeBR(report.createdAt || new Date().toISOString())],
    ...(report.notes ? [['Observações', report.notes]] : []),
    [],
    ['Indicadores Resumidos'],
    ...report.kpis.map((k) => [k.label, k.value, k.hint || '']),
    [],
    report.columns,
    ...report.rows,
  ];
  const csvBody =
    '\uFEFF' +
    metaRows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(';')).join('\r\n');
  triggerBlobDownload(
    csvBody,
    'text/csv;charset=utf-8;',
    `${slugifyFilename(report.code ? `${report.code}-${report.title}` : report.title)}.csv`,
  );
}

function downloadReportHtml(report: ReportDownloadPayload): void {
  const kpiCardsHtml = report.kpis
    .map(
      (k) => `
      <div class="kpi">
        <div class="kpi-label">${escapeHtml(k.label)}</div>
        <div class="kpi-value">${escapeHtml(k.value)}</div>
        ${k.hint ? `<div class="kpi-hint">${escapeHtml(k.hint)}</div>` : ''}
      </div>`,
    )
    .join('');

  const headersHtml = report.columns
    .map((c) => `<th>${escapeHtml(c)}</th>`)
    .join('');

  const rowsHtml =
    report.rows.length > 0
      ? report.rows
          .map(
            (row) =>
              `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`,
          )
          .join('')
      : `<tr><td colspan="${report.columns.length}" style="text-align:center;color:#64748b;padding:16px;">Nenhum registro encontrado para os filtros aplicados.</td></tr>`;

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(report.title)} — Fabik Premium</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 24px; }
    .sheet { max-width: 1120px; margin: 0 auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 28px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2px solid #161918; padding-bottom: 16px; margin-bottom: 20px; }
    .brand { font-size: 12px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #161918; }
    h1 { margin: 6px 0 4px; font-size: 22px; color: #161918; }
    .meta { font-size: 13px; color: #475569; line-height: 1.5; }
    .code { font-family: ui-monospace, monospace; font-size: 12px; font-weight: 700; color: #161918; background: #ECFDF5; border: 1px solid #10B981; padding: 6px 10px; border-radius: 8px; white-space: nowrap; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-bottom: 20px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; background: #f8fafc; }
    .kpi-label { font-size: 12px; font-weight: 600; color: #475569; }
    .kpi-value { font-size: 20px; font-weight: 800; color: #161918; margin-top: 4px; font-variant-numeric: tabular-nums; }
    .kpi-hint { font-size: 11px; color: #64748b; margin-top: 2px; }
    .notes { margin-bottom: 20px; padding: 12px 14px; border: 1px solid #e2e8f0; border-radius: 10px; background: #fefce8; font-size: 13px; color: #334155; }
    .notes strong { color: #161918; display: block; margin-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; font-variant-numeric: tabular-nums; }
    th { background: #161918; color: #ffffff; text-align: left; padding: 9px 10px; font-weight: 600; }
    td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; color: #1e293b; vertical-align: top; }
    tr:nth-child(even) td { background: #f8fafc; }
    .footer { margin-top: 20px; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
    @media print { body { background: #ffffff; padding: 0; } .sheet { border: none; padding: 0; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="brand">Fabik Premium · Administração</div>
        <h1>${escapeHtml(report.title)}</h1>
        <div class="meta">
          Categoria: ${escapeHtml(CATEGORY_LABELS[report.category])} ·
          Período: ${escapeHtml(formatPeriodSummary(report.dateFrom, report.dateTo))} ·
          Cliente: ${escapeHtml(report.clientName || 'Todos')} ·
          Colaborador: ${escapeHtml(report.employeeName || 'Todos')}
        </div>
      </div>
      <div class="code">${escapeHtml(report.code || 'PRÉVIA')}</div>
    </div>

    <div class="kpis">${kpiCardsHtml}</div>

    ${
      report.notes
        ? `<div class="notes"><strong>Observações do Administrador</strong>${escapeHtml(report.notes).replace(/\n/g, '<br/>')}</div>`
        : ''
    }

    <table>
      <thead><tr>${headersHtml}</tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <div class="footer">
      <span>Emitido por: ${escapeHtml(report.createdByName || 'Administrador')}</span>
      <span>Data de emissão: ${escapeHtml(formatDateTimeBR(report.createdAt || new Date().toISOString()))} · ${report.rows.length} registro(s)</span>
    </div>
  </div>
</body>
</html>`;

  triggerBlobDownload(
    html,
    'text/html;charset=utf-8;',
    `${slugifyFilename(report.code ? `${report.code}-${report.title}` : report.title)}.html`,
  );
}

function downloadReportTxt(report: ReportDownloadPayload): void {
  const lines: string[] = [
    'FABIK PREMIUM — RELATÓRIO ADMINISTRATIVO',
    '====================================================',
    `Código: ${report.code || 'Prévia não salva'}`,
    `Título: ${report.title}`,
    `Categoria: ${CATEGORY_LABELS[report.category]}`,
    `Período: ${formatPeriodSummary(report.dateFrom, report.dateTo)}`,
    `Cliente: ${report.clientName || 'Todos'}`,
    `Colaborador: ${report.employeeName || 'Todos'}`,
    `Emitido em: ${formatDateTimeBR(report.createdAt || new Date().toISOString())}`,
    '',
    'INDICADORES PRINCIPAIS',
    '----------------------------------------------------',
    ...report.kpis.map(
      (k) => `• ${k.label}: ${k.value}${k.hint ? ` (${k.hint})` : ''}`,
    ),
  ];

  if (report.notes) {
    lines.push('', 'OBSERVAÇÕES DO ADMINISTRADOR', '----------------------------------------------------', report.notes);
  }

  lines.push('', `REGISTROS (${report.rows.length})`, '----------------------------------------------------');
  if (report.rows.length === 0) {
    lines.push('Nenhum registro encontrado para os filtros aplicados.');
  } else {
    report.rows.forEach((row, idx) => {
      const pairs = report.columns.map((col, colIdx) => `${col}: ${row[colIdx] ?? '—'}`);
      lines.push(`${idx + 1}. ${pairs.join(' | ')}`);
    });
  }

  triggerBlobDownload(
    lines.join('\n'),
    'text/plain;charset=utf-8;',
    `${slugifyFilename(report.code ? `${report.code}-${report.title}` : report.title)}.txt`,
  );
}

function downloadReportPdf(report: ReportDownloadPayload): void {
  const isLandscape = report.columns.length > 5;
  const doc = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  // Cabeçalho Fabik Premium
  doc.setFillColor(11, 59, 36);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setFillColor(234, 179, 8);
  doc.rect(0, 26, pageWidth, 1.5, 'F');

  doc.setTextColor(234, 179, 8);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text('FABIK PREMIUM · RELATÓRIO ADMINISTRATIVO', marginX, 8);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13.5);
  const titleLines = doc.splitTextToSize(report.title, contentWidth - 36);
  doc.text(titleLines[0] || report.title, marginX, 15.5);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  const metaText = `${CATEGORY_LABELS[report.category]}  |  Período: ${formatPeriodSummary(report.dateFrom, report.dateTo)}  |  Cliente: ${report.clientName || 'Todos'}  |  Colaborador: ${report.employeeName || 'Todos'}`;
  const metaLine = doc.splitTextToSize(metaText, contentWidth - 36);
  doc.text(metaLine[0] || metaText, marginX, 21.5);

  // Selo do código
  const badgeText = report.code || 'PRÉVIA';
  doc.setFillColor(234, 179, 8);
  doc.roundedRect(pageWidth - marginX - 32, 7, 32, 9, 2, 2, 'F');
  doc.setTextColor(11, 59, 36);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text(badgeText, pageWidth - marginX - 16, 12.8, { align: 'center' });

  let cursorY = 33;

  // KPIs
  if (report.kpis.length > 0) {
    const gap = 3;
    const colsCount = Math.min(4, report.kpis.length);
    const boxW = (contentWidth - gap * (colsCount - 1)) / colsCount;
    const boxH = 17;

    report.kpis.slice(0, 4).forEach((kpi, idx) => {
      const bx = marginX + idx * (boxW + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(bx, cursorY, boxW, boxH, 1.5, 1.5, 'FD');

      doc.setTextColor(71, 85, 105);
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'bold');
      const lbl = doc.splitTextToSize(kpi.label, boxW - 4)[0] || kpi.label;
      doc.text(lbl, bx + 2.5, cursorY + 4.8);

      doc.setTextColor(11, 59, 36);
      doc.setFontSize(10.5);
      doc.setFont('helvetica', 'bold');
      const val = doc.splitTextToSize(kpi.value, boxW - 4)[0] || kpi.value;
      doc.text(val, bx + 2.5, cursorY + 10.8);

      if (kpi.hint) {
        doc.setTextColor(100, 116, 139);
        doc.setFontSize(6.5);
        doc.setFont('helvetica', 'normal');
        const hint = doc.splitTextToSize(kpi.hint, boxW - 4)[0] || kpi.hint;
        doc.text(hint, bx + 2.5, cursorY + 14.8);
      }
    });

    cursorY += boxH + 5;
  }

  // Observações
  if (report.notes) {
    const noteLines = doc.splitTextToSize(report.notes, contentWidth - 6);
    const noteH = Math.max(12, noteLines.length * 4 + 7);
    doc.setFillColor(254, 252, 232);
    doc.setDrawColor(234, 179, 8);
    doc.roundedRect(marginX, cursorY, contentWidth, noteH, 1.5, 1.5, 'FD');
    doc.setTextColor(11, 59, 36);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.text('Observações do Administrador:', marginX + 3, cursorY + 4.8);
    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'normal');
    doc.text(noteLines, marginX + 3, cursorY + 9);
    cursorY += noteH + 4;
  }

  // Tabela de dados
  const bodyRows =
    report.rows.length > 0
      ? report.rows
      : [[`Nenhum registro encontrado para os filtros aplicados.`, ...Array(Math.max(0, report.columns.length - 1)).fill('')]];

  autoTable(doc, {
    startY: cursorY,
    head: [report.columns],
    body: bodyRows,
    margin: { left: marginX, right: marginX, bottom: 14 },
    styles: {
      fontSize: isLandscape ? 7.5 : 8,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.1,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [11, 59, 36],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    didDrawPage: (hookData) => {
      const totalPages = doc.getNumberOfPages();
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Emitido por ${report.createdByName || 'Administrador'} em ${formatDateTimeBR(report.createdAt || new Date().toISOString())}`,
        marginX,
        pageHeight - 6,
      );
      doc.text(
        `Página ${hookData.pageNumber} de ${totalPages}`,
        pageWidth - marginX,
        pageHeight - 6,
        { align: 'right' },
      );
    },
  });

  doc.save(
    `${slugifyFilename(report.code ? `${report.code}-${report.title}` : report.title)}.pdf`,
  );
}

export const ReportsView: React.FC<ReportsViewProps> = ({ data, onRefresh }) => {
  const isAdmin = data.user.role === 'admin';

  const [subTab, setSubTab] = useState<'builder' | 'saved'>('builder');
  const [category, setCategory] = useState<AdminReportCategory>('geral');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [previewSearch, setPreviewSearch] = useState<string>('');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Relatórios salvos
  const [savedSearch, setSavedSearch] = useState<string>('');
  const [savedCategoryFilter, setSavedCategoryFilter] = useState<string>('all');
  const [expandedSavedIds, setExpandedSavedIds] = useState<Set<string>>(() => new Set());
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState<string>('');
  const [editNotes, setEditNotes] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [savedTableSearch, setSavedTableSearch] = useState<Record<string, string>>({});
  const [busyReportId, setBusyReportId] = useState<string | null>(null);

  const clients = useMemo(
    () =>
      [...data.users]
        .filter((u) => u.role === 'client')
        .sort((a, b) => a.name.localeCompare(b.name)),
    [data.users],
  );

  const employees = useMemo(
    () => [...data.employees].sort((a, b) => a.name.localeCompare(b.name)),
    [data.employees],
  );

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) ?? null,
    [clients, selectedClientId],
  );

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === selectedEmployeeId) ?? null,
    [employees, selectedEmployeeId],
  );

  const defaultGeneratedTitle = useMemo(() => {
    const base = `Relatório — ${CATEGORY_LABELS[category]}`;
    const parts: string[] = [];
    if (selectedClient) parts.push(selectedClient.name);
    if (selectedEmployee) parts.push(selectedEmployee.name);
    if (dateFrom || dateTo) parts.push(formatPeriodSummary(dateFrom, dateTo));
    return parts.length > 0 ? `${base} (${parts.join(' · ')})` : base;
  }, [category, selectedClient, selectedEmployee, dateFrom, dateTo]);

  const effectiveTitle = customTitle.trim() || defaultGeneratedTitle;

  const applyQuickPeriod = (preset: 'all' | 'today' | '7d' | '30d' | 'month' | 'prev-month') => {
    const now = new Date();
    if (preset === 'all') {
      setDateFrom('');
      setDateTo('');
      return;
    }
    if (preset === 'today') {
      const today = toLocalIsoDate(now);
      setDateFrom(today);
      setDateTo(today);
      return;
    }
    if (preset === '7d') {
      const from = new Date(now);
      from.setDate(from.getDate() - 6);
      setDateFrom(toLocalIsoDate(from));
      setDateTo(toLocalIsoDate(now));
      return;
    }
    if (preset === '30d') {
      const from = new Date(now);
      from.setDate(from.getDate() - 29);
      setDateFrom(toLocalIsoDate(from));
      setDateTo(toLocalIsoDate(now));
      return;
    }
    if (preset === 'month') {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      setDateFrom(toLocalIsoDate(first));
      setDateTo(toLocalIsoDate(last));
      return;
    }
    const firstPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastPrev = new Date(now.getFullYear(), now.getMonth(), 0);
    setDateFrom(toLocalIsoDate(firstPrev));
    setDateTo(toLocalIsoDate(lastPrev));
  };

  const generatedReport = useMemo<{
    kpis: AdminReportKpi[];
    columns: string[];
    rows: string[][];
  }>(() => {
    const matchClient = (cid?: string) => !selectedClientId || cid === selectedClientId;
    const matchEmployeeIds = (ids?: string[], singleId?: string) => {
      if (!selectedEmployeeId) return true;
      if (singleId && singleId === selectedEmployeeId) return true;
      return Array.isArray(ids) && ids.includes(selectedEmployeeId);
    };

    const invoicesFiltered = data.invoices.filter(
      (inv) =>
        matchClient(inv.clientId) &&
        isDateWithinRange(inv.paidAt || inv.dueDate || inv.createdAt, dateFrom, dateTo),
    );
    const appointmentsFiltered = data.appointments.filter(
      (apt) =>
        matchClient(apt.clientId) &&
        matchEmployeeIds(apt.assignedEmployeeIds, apt.signatureEmployeeId) &&
        isDateWithinRange(apt.date, dateFrom, dateTo),
    );
    const inspectionsFiltered = data.inspections.filter(
      (insp) =>
        matchClient(insp.clientId) &&
        matchEmployeeIds(insp.assignedEmployeeIds, insp.signatureEmployeeId) &&
        isDateWithinRange(insp.date || insp.createdAt, dateFrom, dateTo),
    );
    const requestsFiltered = data.serviceRequests.filter(
      (req) =>
        matchClient(req.clientId) &&
        matchEmployeeIds(req.assignedEmployeeIds, req.signatureEmployeeId) &&
        isDateWithinRange(req.scheduledDate || req.createdAt, dateFrom, dateTo),
    );
    const expensesFiltered = data.materialExpenses.filter(
      (exp) => matchClient(exp.clientId) && isDateWithinRange(exp.createdAt, dateFrom, dateTo),
    );
    const materialNotesFiltered = (data.employeeMaterialNotes ?? []).filter(
      (mn) =>
        matchClient(mn.clientId) &&
        (!selectedEmployeeId || mn.employeeId === selectedEmployeeId) &&
        isDateWithinRange(mn.scheduledDate || mn.createdAt, dateFrom, dateTo),
    );
    const toolNotesFiltered = (data.toolNotes ?? []).filter(
      (tn) =>
        (!selectedEmployeeId || tn.employeeId === selectedEmployeeId) &&
        isDateWithinRange(tn.checkoutDate || tn.createdAt, dateFrom, dateTo),
    );
    const reviewsFiltered = data.reviews.filter(
      (rev) => matchClient(rev.clientId) && isDateWithinRange(rev.createdAt, dateFrom, dateTo),
    );
    const clientsFiltered = clients.filter(
      (c) => matchClient(c.id) && isDateWithinRange(c.createdAt, dateFrom, dateTo),
    );

    if (category === 'geral') {
      const paidTotal = invoicesFiltered
        .filter((i) => i.status === 'Pago')
        .reduce((acc, i) => acc + i.totalAmount, 0);
      const openTotal = invoicesFiltered
        .filter((i) => i.status !== 'Pago')
        .reduce((acc, i) => acc + i.totalAmount, 0);
      const activeSubs = clientsFiltered.filter((c) => c.status === 'Assinante Ativo').length;
      const concludedApts = appointmentsFiltered.filter((a) => a.status === 'Concluído').length;
      const concludedInsp = inspectionsFiltered.filter((i) => isInspectionConcluded(i)).length;
      const avgRating =
        reviewsFiltered.length > 0
          ? (
              reviewsFiltered.reduce((acc, r) => acc + r.rating, 0) / reviewsFiltered.length
            ).toFixed(1)
          : '—';

      return {
        kpis: [
          {
            label: 'Clientes / Assinantes',
            value: `${clientsFiltered.length}`,
            hint: `${activeSubs} assinante(s) ativo(s)`,
          },
          {
            label: 'Receita Recebida',
            value: formatCurrencyBRL(paidTotal),
            hint: `${formatCurrencyBRL(openTotal)} em aberto/vencido`,
          },
          {
            label: 'Visitas & Vistorias',
            value: `${appointmentsFiltered.length} / ${inspectionsFiltered.length}`,
            hint: `${concludedApts} visitas · ${concludedInsp} vistorias concluídas`,
          },
          {
            label: 'Chamados & Avaliação',
            value: `${requestsFiltered.length}`,
            hint: `Nota média: ${avgRating} (${reviewsFiltered.length} aval.)`,
          },
        ],
        columns: ['Área', 'Indicador', 'Quantidade / Valor', 'Detalhamento'],
        rows: [
          [
            'Clientes',
            'Base Cadastrada',
            String(clientsFiltered.length),
            `${activeSubs} ativos · ${clientsFiltered.filter((c) => c.status === 'Em Vistoria').length} em vistoria · ${clientsFiltered.filter((c) => c.status === 'Interessado').length} interessados`,
          ],
          [
            'Financeiro',
            'Faturas Pagas',
            formatCurrencyBRL(paidTotal),
            `${invoicesFiltered.filter((i) => i.status === 'Pago').length} fatura(s) quitada(s)`,
          ],
          [
            'Financeiro',
            'Faturas em Aberto / Vencidas',
            formatCurrencyBRL(openTotal),
            `${invoicesFiltered.filter((i) => i.status === 'Em Aberto').length} em aberto · ${invoicesFiltered.filter((i) => i.status === 'Vencido').length} vencida(s)`,
          ],
          [
            'Financeiro',
            'Despesas de Materiais',
            formatCurrencyBRL(expensesFiltered.reduce((s, e) => s + e.totalAmount, 0)),
            `${expensesFiltered.length} lançamento(s) de materiais em obra`,
          ],
          [
            'Agenda',
            'Atendimentos Realizados',
            String(appointmentsFiltered.length),
            `${concludedApts} concluídos · ${appointmentsFiltered.filter((a) => a.status === 'Cancelado').length} cancelados`,
          ],
          [
            'Vistorias',
            'Vistorias Registradas',
            String(inspectionsFiltered.length),
            `${concludedInsp} concluídas · ${inspectionsFiltered.filter((i) => i.category === 'Vistoria Inicial').length} iniciais · ${inspectionsFiltered.filter((i) => i.category === 'Vistoria de Serviço').length} de serviço`,
          ],
          [
            'Chamados',
            'Solicitações de Serviço',
            String(requestsFiltered.length),
            `${requestsFiltered.filter((r) => r.urgency === 'Emergência').length} emergências · ${requestsFiltered.filter((r) => r.status === 'Concluído').length} concluídos`,
          ],
          [
            'Almoxarifado',
            'Notas de Materiais e Ferramentas',
            String(materialNotesFiltered.length + toolNotesFiltered.length),
            `${materialNotesFiltered.length} notas de material · ${toolNotesFiltered.length} notas de ferramenta`,
          ],
          [
            'Satisfação',
            'Avaliações de Clientes',
            `${avgRating} ★`,
            `${reviewsFiltered.length} avaliação(ões) registrada(s)`,
          ],
        ],
      };
    }

    if (category === 'financeiro') {
      const paid = invoicesFiltered.filter((i) => i.status === 'Pago');
      const open = invoicesFiltered.filter((i) => i.status === 'Em Aberto');
      const overdue = invoicesFiltered.filter((i) => i.status === 'Vencido');
      const paidTotal = paid.reduce((s, i) => s + i.totalAmount, 0);
      const openTotal = open.reduce((s, i) => s + i.totalAmount, 0);
      const overdueTotal = overdue.reduce((s, i) => s + i.totalAmount, 0);
      const discountsTotal = invoicesFiltered.reduce(
        (s, i) => s + Number(i.discountAmount || 0),
        0,
      );

      return {
        kpis: [
          {
            label: 'Total Recebido (Pago)',
            value: formatCurrencyBRL(paidTotal),
            hint: `${paid.length} fatura(s) paga(s)`,
          },
          {
            label: 'Em Aberto',
            value: formatCurrencyBRL(openTotal),
            hint: `${open.length} fatura(s) aguardando pagamento`,
          },
          {
            label: 'Vencido / Inadimplente',
            value: formatCurrencyBRL(overdueTotal),
            hint: `${overdue.length} fatura(s) vencida(s)`,
          },
          {
            label: 'Descontos Concedidos',
            value: formatCurrencyBRL(discountsTotal),
            hint: `${invoicesFiltered.length} faturas no filtro`,
          },
        ],
        columns: [
          'Cliente',
          'Referência',
          'Descrição',
          'Mensalidade Base',
          'Material Extra',
          'Desconto',
          'Total',
          'Vencimento',
          'Status',
          'Pago em',
        ],
        rows: invoicesFiltered.map((inv) => [
          inv.clientName,
          inv.referenceMonth || '—',
          inv.description,
          formatCurrencyBRL(inv.baseMonthly),
          formatCurrencyBRL(inv.extraMaterialAmount),
          formatCurrencyBRL(inv.discountAmount || 0),
          formatCurrencyBRL(inv.totalAmount),
          formatDateBR(inv.dueDate),
          inv.status,
          inv.paidAt ? formatDateTimeBR(inv.paidAt) : '—',
        ]),
      };
    }

    if (category === 'clientes') {
      const activeCount = clientsFiltered.filter((c) => c.status === 'Assinante Ativo').length;
      const mrr = clientsFiltered
        .filter((c) => c.status === 'Assinante Ativo')
        .reduce((s, c) => s + Number(c.monthlyPrice || 0), 0);
      const totalVault = clientsFiltered.reduce(
        (s, c) =>
          s + Number(c.clientVaultBalance ?? 0) + Number(c.bonusVaultBalance ?? 0),
        0,
      );
      const pendingInspect = clientsFiltered.filter(
        (c) => c.status === 'Interessado' || c.status === 'Em Vistoria',
      ).length;

      return {
        kpis: [
          {
            label: 'Total de Clientes',
            value: String(clientsFiltered.length),
            hint: `${activeCount} assinante(s) ativo(s)`,
          },
          {
            label: 'Receita Mensal Recorrente',
            value: formatCurrencyBRL(mrr),
            hint: 'Soma das mensalidades ativas',
          },
          {
            label: 'Em Vistoria / Interessados',
            value: String(pendingInspect),
            hint: 'Leads em funil de conversão',
          },
          {
            label: 'Saldo Total em Cofres',
            value: formatCurrencyBRL(totalVault),
            hint: 'Cofre cliente + bônus acumulado',
          },
        ],
        columns: [
          'Cliente',
          'Documento',
          'Status',
          'Plano',
          'Modalidade',
          'Fidelidade',
          'Mensalidade',
          'Créditos Normais',
          'Emergências',
          'Cofre Total',
          'Cadastro',
        ],
        rows: clientsFiltered.map((c) => [
          c.name,
          c.documentNumber || c.cpf || c.cnpj || '—',
          c.status,
          c.planTier ? PLAN_META[c.planTier]?.label || c.planTier : 'Sem plano',
          c.planModality || '—',
          c.fidelityMonths ? `${c.fidelityMonths} meses` : '—',
          c.monthlyPrice ? formatCurrencyBRL(c.monthlyPrice) : '—',
          `${c.servicesUsedMonth}/${c.servicesLimitMonth}`,
          `${c.emergenciesUsedMonth}/${c.emergenciesLimitMonth}`,
          formatCurrencyBRL(
            Number(c.clientVaultBalance ?? 0) + Number(c.bonusVaultBalance ?? 0),
          ),
          formatDateBR(c.createdAt),
        ]),
      };
    }

    if (category === 'agenda') {
      const done = appointmentsFiltered.filter((a) => a.status === 'Concluído').length;
      const scheduled = appointmentsFiltered.filter(
        (a) => a.status === 'Agendado' || a.status === 'Em Andamento',
      ).length;
      const cancelled = appointmentsFiltered.filter((a) => a.status === 'Cancelado').length;
      const totalMins = appointmentsFiltered.reduce(
        (s, a) => s + Number(a.durationMinutes || 60),
        0,
      );

      return {
        kpis: [
          {
            label: 'Total de Atendimentos',
            value: String(appointmentsFiltered.length),
            hint: `${done} concluído(s)`,
          },
          {
            label: 'Agendados / Em Campo',
            value: String(scheduled),
            hint: 'Pendentes de conclusão',
          },
          {
            label: 'Cancelados',
            value: String(cancelled),
            hint: `${appointmentsFiltered.filter((a) => a.creditForfeited).length} com perda de crédito`,
          },
          {
            label: 'Carga Horária Estimada',
            value: formatDurationMinutes(totalMins),
            hint: 'Soma das durações agendadas',
          },
        ],
        columns: [
          'Protocolo',
          'Data',
          'Horário',
          'Duração',
          'Tipo',
          'Título',
          'Cliente',
          'Colaborador(es)',
          'Status',
          'Observação / Cancelamento',
        ],
        rows: appointmentsFiltered.map((a) => [
          a.protocol || '—',
          formatDateBR(a.date),
          a.time || '—',
          formatDurationMinutes(a.durationMinutes),
          a.type,
          a.title,
          a.clientOutOfPlan
            ? `${a.clientName} (Cliente fora do Plano atualmente)`
            : a.clientName,
          a.assignedEmployeeNames?.join(', ') || 'Não atribuído',
          a.status,
          a.status === 'Cancelado'
            ? a.cancellationReason || 'Cancelado sem motivo registrado'
            : a.notes || '—',
        ]),
      };
    }

    if (category === 'vistorias') {
      const initialCount = inspectionsFiltered.filter(
        (i) => i.category === 'Vistoria Inicial',
      ).length;
      const serviceCount = inspectionsFiltered.filter(
        (i) => i.category === 'Vistoria de Serviço',
      ).length;
      const concludedCount = inspectionsFiltered.filter((i) =>
        isInspectionConcluded(i),
      ).length;
      const awaitingSigCount = inspectionsFiltered.filter(
        (i) => i.status === 'Aguardando Assinatura' || (i.status === 'Assinada' && !isInspectionConcluded(i)),
      ).length;

      return {
        kpis: [
          {
            label: 'Total de Vistorias',
            value: String(inspectionsFiltered.length),
            hint: `${concludedCount} totalmente concluída(s)`,
          },
          {
            label: 'Vistorias Iniciais',
            value: String(initialCount),
            hint: 'Levantamento inicial do imóvel',
          },
          {
            label: 'Vistorias de Serviço',
            value: String(serviceCount),
            hint: 'Acompanhamento de serviços',
          },
          {
            label: 'Pendentes de Assinatura',
            value: String(awaitingSigCount),
            hint: 'Aguardando cliente ou admin',
          },
        ],
        columns: [
          'Protocolo',
          'Data',
          'Categoria',
          'Cliente',
          'Status',
          'Cômodos',
          'Técnico',
          'Assinaturas',
          'Materiais',
        ],
        rows: inspectionsFiltered.map((insp) => {
          const sigs = [
            insp.employeeSignature ? 'Func' : '',
            insp.signature ? 'Cli' : '',
            insp.adminSignature ? 'Adm' : '',
          ]
            .filter(Boolean)
            .join(' + ');
          return [
            insp.protocol,
            formatDateBR(insp.date),
            insp.category,
            insp.clientOutOfPlan
              ? `${insp.clientName} (Cliente fora do Plano atualmente)`
              : insp.clientName,
            isInspectionConcluded(insp) ? 'Concluída (3 assin.)' : insp.status,
            String(insp.rooms?.length ?? 0),
            insp.assignedEmployeeNames?.join(', ') || 'Não atribuído',
            sigs || 'Nenhuma',
            insp.materialsTotal ? formatCurrencyBRL(insp.materialsTotal) : '—',
          ];
        }),
      };
    }

    if (category === 'chamados') {
      const emergencies = requestsFiltered.filter((r) => r.urgency === 'Emergência').length;
      const concluded = requestsFiltered.filter((r) => r.status === 'Concluído').length;
      const open = requestsFiltered.filter(
        (r) =>
          r.status === 'Solicitado' ||
          r.status === 'Agendado' ||
          r.status === 'Em Andamento',
      ).length;
      const cancelled = requestsFiltered.filter((r) => r.status === 'Cancelado').length;

      return {
        kpis: [
          {
            label: 'Total de Chamados',
            value: String(requestsFiltered.length),
            hint: `${open} em andamento/aberto`,
          },
          {
            label: 'Emergências',
            value: String(emergencies),
            hint: 'Chamados prioritários',
          },
          {
            label: 'Concluídos',
            value: String(concluded),
            hint: 'Serviços finalizados',
          },
          {
            label: 'Cancelados',
            value: String(cancelled),
            hint: `${requestsFiltered.filter((r) => r.creditForfeited).length} com perda de crédito`,
          },
        ],
        columns: [
          'Data Solicitação',
          'Cliente',
          'Serviço',
          'Categoria',
          'Urgência',
          'Cômodo',
          'Agendamento',
          'Técnico(s)',
          'Status',
        ],
        rows: requestsFiltered.map((r) => [
          formatDateBR(r.createdAt),
          r.clientName,
          r.serviceName,
          r.category,
          r.urgency,
          r.roomName || 'Geral',
          r.scheduledDate
            ? `${formatDateBR(r.scheduledDate)} ${r.scheduledTime || ''}`.trim()
            : 'Não agendado',
          r.assignedEmployeeNames?.join(', ') || 'Não atribuído',
          r.status,
        ]),
      };
    }

    if (category === 'almoxarifado') {
      const matNotesTotal = materialNotesFiltered.reduce(
        (s, n) => s + getMaterialNoteFinancialValue(n),
        0,
      );
      const toolNotesTotal = toolNotesFiltered.reduce(
        (s, n) => s + getToolNoteFinancialValue(n),
        0,
      );
      const expensesTotal = expensesFiltered.reduce((s, e) => s + e.totalAmount, 0);
      const activeToolsCount = toolNotesFiltered.filter(
        (t) =>
          t.status === 'Em Posse do Funcionário' ||
          t.status === 'Aguardando Assinatura (Retirada)' ||
          t.status === 'Aguardando Assinatura (Devolução)',
      ).length;

      const combinedRows: string[][] = [
        ...materialNotesFiltered.map((n) => [
          'Nota de Material',
          n.noteNumber,
          formatDateBR(n.scheduledDate || n.createdAt),
          n.employeeName,
          n.clientName || n.usageScope || 'Uso Geral',
          n.items.map((i) => `${i.name} (${i.quantity} ${i.unit})`).join(', '),
          formatCurrencyBRL(n.totalAmount),
          n.status,
        ]),
        ...toolNotesFiltered.map((t) => [
          'Nota de Ferramenta',
          t.noteNumber,
          formatDateBR(t.checkoutDate || t.createdAt),
          t.employeeName,
          'Uso Interno / Equipe',
          t.items.map((i) => `${i.name} (${i.quantity} ${i.unit})`).join(', '),
          formatCurrencyBRL(t.totalAmount ?? 0),
          t.status,
        ]),
        ...expensesFiltered.map((e) => [
          'Despesa de Obra (Cliente)',
          e.receiptNumber || e.id.slice(-6).toUpperCase(),
          formatDateBR(e.createdAt),
          '—',
          e.clientName,
          e.description,
          formatCurrencyBRL(e.totalAmount),
          e.status || 'Registrado',
        ]),
      ];

      return {
        kpis: [
          {
            label: 'Notas de Materiais',
            value: String(materialNotesFiltered.length),
            hint: `Valor financeiro: ${formatCurrencyBRL(matNotesTotal)}`,
          },
          {
            label: 'Notas de Ferramentas',
            value: String(toolNotesFiltered.length),
            hint: `${activeToolsCount} ativa(s) · ${formatCurrencyBRL(toolNotesTotal)}`,
          },
          {
            label: 'Materiais Faturados (Obras)',
            value: formatCurrencyBRL(expensesTotal),
            hint: `${expensesFiltered.length} despesa(s) vinculada(s)`,
          },
          {
            label: 'Itens no Catálogo',
            value: `${data.materialCatalog?.length ?? 0} mat. / ${data.toolCatalog?.length ?? 0} ferr.`,
            hint: 'Catálogo cadastrado no almoxarifado',
          },
        ],
        columns: [
          'Origem',
          'Número / Ref',
          'Data',
          'Colaborador',
          'Cliente / Escopo',
          'Itens / Descrição',
          'Valor',
          'Situação',
        ],
        rows: combinedRows,
      };
    }

    if (category === 'equipe') {
      const targetEmployees = selectedEmployee
        ? [selectedEmployee]
        : employees;
      const rows = targetEmployees.map((emp) => {
        const empApts = appointmentsFiltered.filter(
          (a) =>
            a.assignedEmployeeIds?.includes(emp.id) ||
            a.signatureEmployeeId === emp.id,
        );
        const empDone = empApts.filter((a) => a.status === 'Concluído').length;
        const empCancelled = empApts.filter((a) => a.status === 'Cancelado').length;
        const empInsps = inspectionsFiltered.filter(
          (i) =>
            i.assignedEmployeeIds?.includes(emp.id) ||
            i.signatureEmployeeId === emp.id,
        );
        const empReqs = requestsFiltered.filter(
          (r) =>
            r.assignedEmployeeIds?.includes(emp.id) ||
            r.signatureEmployeeId === emp.id,
        );
        const empMatNotes = materialNotesFiltered.filter((m) => m.employeeId === emp.id);
        const empToolNotes = toolNotesFiltered.filter((t) => t.employeeId === emp.id);
        const empFinance =
          empMatNotes.reduce((s, m) => s + getMaterialNoteFinancialValue(m), 0) +
          empToolNotes.reduce((s, t) => s + getToolNoteFinancialValue(t), 0);

        return [
          emp.name,
          emp.specialty || 'Técnico Geral',
          String(empApts.length),
          String(empDone),
          String(empCancelled),
          String(empInsps.length),
          String(empReqs.length),
          String(empMatNotes.length + empToolNotes.length),
          formatCurrencyBRL(empFinance),
        ];
      });

      return {
        kpis: [
          {
            label: 'Colaboradores Analisados',
            value: String(targetEmployees.length),
            hint: 'Equipe técnica ativa',
          },
          {
            label: 'Atendimentos Concluídos',
            value: String(
              appointmentsFiltered.filter((a) => a.status === 'Concluído').length,
            ),
            hint: `${appointmentsFiltered.length} atribuídos no período`,
          },
          {
            label: 'Vistorias Atendidas',
            value: String(inspectionsFiltered.length),
            hint: `${inspectionsFiltered.filter((i) => isInspectionConcluded(i)).length} concluídas`,
          },
          {
            label: 'Notas de Almoxarifado',
            value: String(materialNotesFiltered.length + toolNotesFiltered.length),
            hint: 'Materiais e ferramentas retiradas',
          },
        ],
        columns: [
          'Colaborador',
          'Especialidade',
          'Visitas Totais',
          'Concluídas',
          'Canceladas',
          'Vistorias',
          'Chamados',
          'Notas Almox.',
          'Saldo Financeiro Notas',
        ],
        rows,
      };
    }

    // avaliacoes
    const avg =
      reviewsFiltered.length > 0
        ? (
            reviewsFiltered.reduce((s, r) => s + r.rating, 0) / reviewsFiltered.length
          ).toFixed(2)
        : '—';
    const praises = reviewsFiltered.filter((r) => r.type === 'Elogio').length;
    const complaints = reviewsFiltered.filter((r) => r.type === 'Reclamação').length;
    const replied = reviewsFiltered.filter((r) => Boolean(r.companyReply)).length;

    return {
      kpis: [
        {
          label: 'Total de Avaliações',
          value: String(reviewsFiltered.length),
          hint: `${replied} respondida(s) pela empresa`,
        },
        {
          label: 'Média Geral',
          value: avg === '—' ? '—' : `${avg} ★`,
          hint: 'Escala de 1 a 5 estrelas',
        },
        {
          label: 'Elogios',
          value: String(praises),
          hint: 'Feedback positivo',
        },
        {
          label: 'Reclamações',
          value: String(complaints),
          hint: 'Pontos de melhoria',
        },
      ],
      columns: [
        'Data',
        'Cliente',
        'Serviço',
        'Cômodo',
        'Tipo',
        'Nota',
        'Técnico(s)',
        'Comentário',
        'Resposta Empresa',
      ],
      rows: reviewsFiltered.map((r) => [
        formatDateBR(r.createdAt),
        r.clientName,
        r.serviceName,
        r.roomName || '—',
        r.type,
        `${r.rating} ★`,
        r.assignedEmployeeNames?.join(', ') || '—',
        r.comment,
        r.companyReply?.message || 'Sem resposta',
      ]),
    };
  }, [
    category,
    clients,
    data.appointments,
    data.employeeMaterialNotes,
    data.inspections,
    data.invoices,
    data.materialCatalog,
    data.materialExpenses,
    data.reviews,
    data.serviceRequests,
    data.toolCatalog,
    data.toolNotes,
    dateFrom,
    dateTo,
    employees,
    selectedClientId,
    selectedEmployee,
    selectedEmployeeId,
  ]);

  const filteredPreviewRows = useMemo(() => {
    const q = previewSearch.trim().toLowerCase();
    if (!q) return generatedReport.rows;
    return generatedReport.rows.filter((row) =>
      row.some((cell) => cell.toLowerCase().includes(q)),
    );
  }, [generatedReport.rows, previewSearch]);

  const savedReports = useMemo(
    () => data.adminReports ?? [],
    [data.adminReports],
  );

  const filteredSavedReports = useMemo(() => {
    const q = savedSearch.trim().toLowerCase();
    return savedReports.filter((rep) => {
      if (savedCategoryFilter !== 'all' && rep.category !== savedCategoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        rep.code.toLowerCase().includes(q) ||
        rep.title.toLowerCase().includes(q) ||
        CATEGORY_LABELS[rep.category].toLowerCase().includes(q) ||
        (rep.clientName || '').toLowerCase().includes(q) ||
        (rep.employeeName || '').toLowerCase().includes(q) ||
        (rep.notes || '').toLowerCase().includes(q)
      );
    });
  }, [savedReports, savedSearch, savedCategoryFilter]);

  if (!isAdmin) {
    return null;
  }

  const handleSaveReport = async () => {
    setError(null);
    setFeedback(null);
    setSaving(true);
    try {
      const saved = await apiFetch<AdminReport>('/api/admin/reports', {
        method: 'POST',
        body: JSON.stringify({
          title: effectiveTitle,
          category,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          clientId: selectedClient?.id,
          clientName: selectedClient?.name,
          employeeId: selectedEmployee?.id,
          employeeName: selectedEmployee?.name,
          notes: notes.trim() || undefined,
          kpis: generatedReport.kpis,
          columns: generatedReport.columns,
          rows: generatedReport.rows,
        }),
      });
      await onRefresh();
      setFeedback(
        `Relatório "${saved.title}" (${saved.code}) salvo com sucesso na aba Relatórios Salvos.`,
      );
      setExpandedSavedIds(new Set([saved.id]));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar relatório.');
    } finally {
      setSaving(false);
    }
  };

  const toggleSavedExpand = (id: string) => {
    setExpandedSavedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleStartEditSaved = (rep: AdminReport) => {
    setEditingReportId(rep.id);
    setEditTitle(rep.title);
    setEditNotes(rep.notes ?? '');
    setError(null);
    setFeedback(null);
  };

  const handleSaveEditReport = async (id: string) => {
    setBusyReportId(id);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch<AdminReport>(`/api/admin/reports/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: editTitle,
          notes: editNotes,
        }),
      });
      await onRefresh();
      setEditingReportId(null);
      setFeedback('Alterações do relatório salvas com sucesso.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar relatório.');
    } finally {
      setBusyReportId(null);
    }
  };

  const handleDeleteSavedReport = async (id: string) => {
    setBusyReportId(id);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch<{ ok: boolean }>(`/api/admin/reports/${id}`, {
        method: 'DELETE',
      });
      await onRefresh();
      setConfirmDeleteId(null);
      setExpandedSavedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      setFeedback('Relatório excluído com sucesso.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir relatório.');
    } finally {
      setBusyReportId(null);
    }
  };

  const buildCurrentPreviewDownloadPayload = (): ReportDownloadPayload => ({
    title: effectiveTitle,
    category,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
    clientName: selectedClient?.name,
    employeeName: selectedEmployee?.name,
    notes: notes.trim() || undefined,
    kpis: generatedReport.kpis,
    columns: generatedReport.columns,
    rows: filteredPreviewRows,
    createdByName: data.user.name,
    createdAt: new Date().toISOString(),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
            Central de Relatórios — Administrador
          </h2>
          <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
            Gere relatórios personalizados do sistema, salve no histórico administrativo e baixe em PDF, Excel (.csv), HTML ou texto.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#EEF2F0] dark:bg-[#262B29] p-1 self-start">
          <button
            type="button"
            onClick={() => setSubTab('builder')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
              subTab === 'builder'
                ? 'bg-[#10B981] dark:bg-[#232826] text-[#161918] hover:text-[#F8FAF9] border border-[#059669] shadow-xs'
                : 'text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#FFFFFF] dark:hover:bg-[#1D2220]'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            Gerar Relatório
          </button>
          <button
            type="button"
            onClick={() => setSubTab('saved')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
              subTab === 'saved'
                ? 'bg-[#10B981] dark:bg-[#232826] text-[#161918] hover:text-[#F8FAF9] border border-[#059669] shadow-xs'
                : 'text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#FFFFFF] dark:hover:bg-[#1D2220]'
            }`}
          >
            <BookmarkCheck className="h-3.5 w-3.5" />
            Relatórios Salvos ({savedReports.length})
          </button>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200">
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>{feedback}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {subTab === 'builder' && (
              <button
                type="button"
                onClick={() => setSubTab('saved')}
                className="rounded-lg bg-emerald-700 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
              >
                Ver Salvos
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-emerald-700 dark:text-emerald-300 hover:text-emerald-900 cursor-pointer"
              aria-label="Fechar aviso"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-900 dark:text-red-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-red-700 dark:text-red-300 hover:text-red-900 cursor-pointer"
            aria-label="Fechar erro"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {subTab === 'builder' ? (
        <div className="space-y-6">
          {/* 1. Seletor de Tipo em quadradinhos compactos */}
          <section className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                  1. Escolha o tipo de relatório
                </h3>
                <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  Clique em um dos modelos abaixo para montar os indicadores e registros automaticamente.
                </p>
              </div>
              <span className="text-xs font-semibold text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                {REPORT_TEMPLATES.length} modelos disponíveis
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {REPORT_TEMPLATES.map((tpl) => {
                const Icon = tpl.icon;
                const active = category === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      setCategory(tpl.id);
                      setPreviewSearch('');
                    }}
                    className={`text-left rounded-xl border p-3 transition cursor-pointer flex flex-col justify-between min-h-[88px] ${
                      active
                        ? 'border-[#059669] bg-[#10B981] text-[#161918]'
                        : 'border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#222725] text-[#222725] dark:text-[#EEF2F0] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? 'text-[#10B981]' : 'text-[#161918] dark:text-[#10B981]/80'
                        }`}
                      />
                      {active && (
                        <Check className="h-3.5 w-3.5 text-[#10B981] shrink-0" />
                      )}
                    </div>
                    <div className="mt-2">
                      <p
                        className={`text-xs font-bold leading-snug ${
                          active ? 'text-[#F8FAF9]' : 'text-[#161918] dark:text-[#F8FAF9]'
                        }`}
                      >
                        {tpl.label}
                      </p>
                      <p
                        className={`mt-0.5 text-[11px] leading-tight line-clamp-2 ${
                          active ? 'text-[#F8FAF9]/75' : 'text-[#5C6561] dark:text-[#9CA6A1]'
                        }`}
                      >
                        {tpl.shortDesc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Filtros e Personalização */}
          <section className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                2. Filtros, Período e Identificação
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applyQuickPeriod('all')}
                  className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#2D3331] cursor-pointer whitespace-nowrap"
                >
                  Todo o período
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPeriod('today')}
                  className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#2D3331] cursor-pointer whitespace-nowrap"
                >
                  Hoje
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPeriod('7d')}
                  className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#2D3331] cursor-pointer whitespace-nowrap"
                >
                  Últimos 7 dias
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPeriod('30d')}
                  className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#2D3331] cursor-pointer whitespace-nowrap"
                >
                  Últimos 30 dias
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPeriod('month')}
                  className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#2D3331] cursor-pointer whitespace-nowrap"
                >
                  Mês atual
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPeriod('prev-month')}
                  className="rounded-lg border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-2.5 py-1 text-[11px] font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#2D3331] cursor-pointer whitespace-nowrap"
                >
                  Mês anterior
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                  Data Inicial
                </label>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] px-3 py-2 text-sm text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                  Data Final
                </label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] px-3 py-2 text-sm text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                  Filtrar por Cliente
                </label>
                <select
                  value={selectedClientId}
                  onChange={(e) => setSelectedClientId(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] px-3 py-2 text-sm text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                >
                  <option value="">Todos os clientes</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                  Filtrar por Colaborador
                </label>
                <select
                  value={selectedEmployeeId}
                  onChange={(e) => setSelectedEmployeeId(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] px-3 py-2 text-sm text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                >
                  <option value="">Todos os colaboradores</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                  Título do Relatório (opcional — preenche automático se vazio)
                </label>
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder={defaultGeneratedTitle}
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] px-3 py-2 text-sm text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                  Observações / Parecer do Administrador
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex.: Fechamento mensal conferido com equipe de campo..."
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] px-3 py-2 text-sm text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* 3. Pré-visualização, Salvamento e Download */}
          <section className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  <span className="font-semibold text-[#161918] dark:text-[#10B981]">
                    {CATEGORY_LABELS[category]}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Período: {formatPeriodSummary(dateFrom, dateTo)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">
                    {filteredPreviewRows.length} registro(s)
                  </span>
                </div>
                <h3 className="mt-1 font-display text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  {effectiveTitle}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveReport}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#10B981] border border-[#059669] px-4 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] hover:bg-[#059669] disabled:opacity-60 transition cursor-pointer whitespace-nowrap"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Salvando...' : 'Salvar Relatório'}
                </button>

                <button
                  type="button"
                  onClick={() => downloadReportPdf(buildCurrentPreviewDownloadPayload())}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] border border-[#059669] px-3.5 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] hover:bg-[#059669] transition cursor-pointer whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  Baixar PDF (.pdf)
                </button>

                <button
                  type="button"
                  onClick={() => downloadReportCsv(buildCurrentPreviewDownloadPayload())}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] px-3.5 py-2 text-xs font-bold text-[#222725] dark:text-[#EEF2F0] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] transition cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  Baixar Excel (.csv)
                </button>

                <button
                  type="button"
                  onClick={() => downloadReportHtml(buildCurrentPreviewDownloadPayload())}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] px-3.5 py-2 text-xs font-bold text-[#222725] dark:text-[#EEF2F0] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] transition cursor-pointer whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5 text-[#161918] dark:text-[#10B981]" />
                  Baixar Relatório (.html)
                </button>

                <button
                  type="button"
                  onClick={() => downloadReportTxt(buildCurrentPreviewDownloadPayload())}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] px-3.5 py-2 text-xs font-bold text-[#222725] dark:text-[#EEF2F0] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] transition cursor-pointer whitespace-nowrap"
                >
                  <FileText className="h-3.5 w-3.5 text-[#4B5450] dark:text-[#BCC7C2]" />
                  Baixar Texto (.txt)
                </button>
              </div>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {generatedReport.kpis.map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-4"
                >
                  <p className="text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">{kpi.label}</p>
                  <p className="mt-1.5 font-display text-2xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                    {kpi.value}
                  </p>
                  {kpi.hint && (
                    <p className="mt-1 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">{kpi.hint}</p>
                  )}
                </div>
              ))}
            </div>

            {/* Busca na prévia */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="relative flex-1 max-w-md">
                <Search className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={previewSearch}
                  onChange={(e) => setPreviewSearch(e.target.value)}
                  placeholder="Filtrar linhas desta prévia..."
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] pl-9 pr-3 py-1.5 text-xs text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                />
              </div>
              {previewSearch && (
                <button
                  type="button"
                  onClick={() => setPreviewSearch('')}
                  className="text-xs font-semibold text-[#161918] dark:text-[#10B981] hover:underline self-start sm:self-auto cursor-pointer"
                >
                  Limpar busca na tabela
                </button>
              )}
            </div>

            {/* Tabela de dados */}
            <div className="overflow-x-auto rounded-xl border border-[#E2E7E4] dark:border-[#262B29]">
              <table className="w-full text-left text-xs border-collapse font-mono-num">
                <thead>
                  <tr className="bg-[#161918] dark:bg-[#262B29] text-[#F8FAF9]">
                    {generatedReport.columns.map((col) => (
                      <th
                        key={col}
                        className="px-3 py-2.5 font-semibold whitespace-nowrap"
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E7E4] dark:divide-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220]">
                  {filteredPreviewRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={generatedReport.columns.length}
                        className="px-4 py-8 text-center text-[#5C6561] dark:text-[#9CA6A1]"
                      >
                        Nenhum registro encontrado para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    filteredPreviewRows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]">
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className="px-3 py-2.5 text-[#262B29] dark:text-[#D5DDD9] align-top max-w-[280px] break-words"
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : (
        /* ABA RELATÓRIOS SALVOS */
        <div className="space-y-4">
          <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={savedSearch}
                onChange={(e) => setSavedSearch(e.target.value)}
                placeholder="Buscar relatório salvo por código, título, cliente ou observação..."
                className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] pl-9 pr-3 py-2 text-sm text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
              />
            </div>

            <select
              value={savedCategoryFilter}
              onChange={(e) => setSavedCategoryFilter(e.target.value)}
              className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] px-3 py-2 text-sm text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
            >
              <option value="all">Todas as categorias</option>
              {REPORT_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setSubTab('builder')}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] border border-[#10B981]/50 px-4 py-2 text-xs font-bold text-[#F8FAF9] hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 text-[#10B981]" />
              Novo Relatório
            </button>
          </div>

          {filteredSavedReports.length === 0 ? (
            <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-10 text-center space-y-3">
              <BarChart3 className="h-10 w-10 text-[#BCC7C2] dark:text-[#5C6561] mx-auto" />
              <p className="font-display text-base font-bold text-[#262B29] dark:text-[#D5DDD9]">
                {savedReports.length === 0
                  ? 'Nenhum relatório salvo ainda'
                  : 'Nenhum relatório encontrado para esta busca'}
              </p>
              <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1] max-w-md mx-auto">
                Gere qualquer relatório na aba &quot;Gerar Relatório&quot; e clique em &quot;Salvar Relatório&quot; para manter um histórico permanente e fazer downloads quando precisar.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('builder')}
                className="inline-flex items-center gap-2 rounded-lg bg-[#161918] dark:bg-[#262B29] border border-[#10B981]/50 px-4 py-2 text-xs font-bold text-[#F8FAF9] hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 text-[#10B981]" />
                Criar Primeiro Relatório
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredSavedReports.map((rep) => {
                const isExpanded = expandedSavedIds.has(rep.id);
                const isEditing = editingReportId === rep.id;
                const isBusy = busyReportId === rep.id;
                const localQuery = (savedTableSearch[rep.id] ?? '').trim().toLowerCase();
                const visibleRows = localQuery
                  ? rep.rows.filter((row) =>
                      row.some((cell) => cell.toLowerCase().includes(localQuery)),
                    )
                  : rep.rows;

                if (!isExpanded) {
                  return (
                    <button
                      key={rep.id}
                      type="button"
                      onClick={() => toggleSavedExpand(rep.id)}
                      className="text-left rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-4 hover:border-[#161918] dark:hover:border-[#10B981]/70 hover:bg-[#EEF2F0]/70 dark:hover:bg-[#262B29] transition cursor-pointer flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#5C6561] dark:text-[#9CA6A1]">
                            <span className="font-mono-num text-[#161918] dark:text-[#10B981]">
                              {rep.code}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{CATEGORY_LABELS[rep.category]}</span>
                          </div>
                          <h4 className="mt-1 font-display text-sm font-bold text-[#161918] dark:text-[#F8FAF9] line-clamp-2">
                            {rep.title}
                          </h4>
                        </div>
                        <ChevronDown className="h-4 w-4 text-[#747E7A] dark:text-[#747E7A] shrink-0 mt-0.5" />
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EEF2F0] dark:border-[#262B29] text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                        <span className="truncate">
                          {formatPeriodSummary(rep.dateFrom, rep.dateTo)}
                        </span>
                        <span className="font-mono-num font-semibold text-[#262B29] dark:text-[#D5DDD9] shrink-0">
                          {rep.rows.length} reg.
                        </span>
                      </div>
                    </button>
                  );
                }

                return (
                  <div
                    key={rep.id}
                    className="col-span-full rounded-xl border-2 border-[#161918] dark:border-[#10B981]/60 bg-[#FFFFFF] dark:bg-[#1D2220] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => toggleSavedExpand(rep.id)}
                      className="w-full text-left bg-[#161918] dark:bg-[#262B29] px-5 py-3.5 text-[#F8FAF9] flex items-center justify-between gap-3 hover:bg-[#262B29] dark:hover:bg-[#353D3A] transition cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-white/80">
                          <span className="font-mono-num font-bold text-[#10B981]">
                            {rep.code}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{CATEGORY_LABELS[rep.category]}</span>
                          <span aria-hidden="true">·</span>
                          <span>Salvo em {formatDateTimeBR(rep.createdAt)}</span>
                        </div>
                        <h4 className="mt-0.5 font-display text-base font-bold truncate">
                          {rep.title}
                        </h4>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold text-white shrink-0">
                        <ChevronUp className="h-4 w-4" />
                        Recolher
                      </span>
                    </button>

                    <div className="p-5 space-y-4">
                      {/* Metadados e botões de ação */}
                      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5450] dark:text-[#BCC7C2]">
                          <span>Período: {formatPeriodSummary(rep.dateFrom, rep.dateTo)}</span>
                          <span aria-hidden="true">·</span>
                          <span>Cliente: {rep.clientName || 'Todos'}</span>
                          <span aria-hidden="true">·</span>
                          <span>Colaborador: {rep.employeeName || 'Todos'}</span>
                          <span aria-hidden="true">·</span>
                          <span>Por: {rep.createdByName}</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => downloadReportPdf(rep)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] border border-[#10B981]/60 px-3 py-1.5 text-xs font-bold text-[#F8FAF9] hover:bg-[#262B29] dark:hover:bg-[#353D3A] cursor-pointer whitespace-nowrap"
                          >
                            <Download className="h-3.5 w-3.5 text-[#10B981]" />
                            PDF (.pdf)
                          </button>

                          <button
                            type="button"
                            onClick={() => downloadReportCsv(rep)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] px-3 py-1.5 text-xs font-bold text-[#222725] dark:text-[#EEF2F0] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer whitespace-nowrap"
                          >
                            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                            Excel (.csv)
                          </button>

                          <button
                            type="button"
                            onClick={() => downloadReportHtml(rep)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] px-3 py-1.5 text-xs font-bold text-[#222725] dark:text-[#EEF2F0] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer whitespace-nowrap"
                          >
                            <Download className="h-3.5 w-3.5 text-[#161918] dark:text-[#10B981]" />
                            Relatório (.html)
                          </button>

                          <button
                            type="button"
                            onClick={() => downloadReportTxt(rep)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] px-3 py-1.5 text-xs font-bold text-[#222725] dark:text-[#EEF2F0] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer whitespace-nowrap"
                          >
                            <FileText className="h-3.5 w-3.5 text-[#4B5450] dark:text-[#BCC7C2]" />
                            Texto (.txt)
                          </button>

                          {!isEditing && (
                            <button
                              type="button"
                              onClick={() => handleStartEditSaved(rep)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] px-3 py-1.5 text-xs font-bold text-[#222725] dark:text-[#EEF2F0] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer whitespace-nowrap"
                            >
                              <Edit3 className="h-3.5 w-3.5 text-[#161918] dark:text-[#10B981]" />
                              Editar
                            </button>
                          )}

                          {confirmDeleteId === rep.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteSavedReport(rep.id)}
                                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                              >
                                Confirmar Exclusão
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-2.5 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(rep.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-1.5 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer whitespace-nowrap"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Excluir
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Edição inline de Título e Observações */}
                      {isEditing ? (
                        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] p-4 space-y-3">
                          <div>
                            <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                              Título do Relatório
                            </label>
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2] mb-1">
                              Observações do Administrador
                            </label>
                            <textarea
                              rows={2}
                              value={editNotes}
                              onChange={(e) => setEditNotes(e.target.value)}
                              className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-2 text-sm text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleSaveEditReport(rep.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] dark:bg-[#1D2220] border border-[#059669] px-3.5 py-1.5 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
                            >
                              <Save className="h-3.5 w-3.5" />
                              {isBusy ? 'Salvando...' : 'Salvar Alterações'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingReportId(null)}
                              className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-3 py-1.5 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#2D3331] cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      ) : (
                        rep.notes && (
                          <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs text-[#262B29] dark:text-[#D5DDD9]">
                            <span className="font-bold text-[#161918] dark:text-[#F8FAF9] block mb-0.5">
                              Observações do Administrador
                            </span>
                            {rep.notes}
                          </div>
                        )
                      )}

                      {/* KPIs salvos */}
                      {rep.kpis.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          {rep.kpis.map((kpi) => (
                            <div
                              key={kpi.label}
                              className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9]/80 dark:bg-[#262B29]/80 p-3.5"
                            >
                              <p className="text-xs font-semibold text-[#4B5450] dark:text-[#BCC7C2]">
                                {kpi.label}
                              </p>
                              <p className="mt-1 font-display text-xl font-extrabold text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                                {kpi.value}
                              </p>
                              {kpi.hint && (
                                <p className="mt-0.5 text-[11px] text-[#5C6561] dark:text-[#9CA6A1]">
                                  {kpi.hint}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Busca na tabela salva */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="relative flex-1 max-w-sm">
                          <Search className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={savedTableSearch[rep.id] ?? ''}
                            onChange={(e) =>
                              setSavedTableSearch((prev) => ({
                                ...prev,
                                [rep.id]: e.target.value,
                              }))
                            }
                            placeholder="Filtrar linhas deste relatório..."
                            className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#222725] pl-8 pr-3 py-1.5 text-xs text-[#161918] dark:text-[#F8FAF9] focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none"
                          />
                        </div>
                        <span className="text-xs text-[#5C6561] dark:text-[#9CA6A1] font-mono-num">
                          {visibleRows.length} de {rep.rows.length} linha(s)
                        </span>
                      </div>

                      {/* Tabela salva */}
                      <div className="overflow-x-auto rounded-xl border border-[#E2E7E4] dark:border-[#262B29]">
                        <table className="w-full text-left text-xs border-collapse font-mono-num">
                          <thead>
                            <tr className="bg-[#161918] dark:bg-[#262B29] text-[#F8FAF9]">
                              {rep.columns.map((col) => (
                                <th
                                  key={col}
                                  className="px-3 py-2.5 font-semibold whitespace-nowrap"
                                >
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E2E7E4] dark:divide-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220]">
                            {visibleRows.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={rep.columns.length}
                                  className="px-4 py-6 text-center text-[#5C6561] dark:text-[#9CA6A1]"
                                >
                                  Nenhum registro corresponde ao filtro.
                                </td>
                              </tr>
                            ) : (
                              visibleRows.map((row, idx) => (
                                <tr key={idx} className="hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]">
                                  {row.map((cell, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className="px-3 py-2.5 text-[#262B29] dark:text-[#D5DDD9] align-top max-w-[280px] break-words"
                                    >
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
