import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { apiFetch } from '../api';
import { PLAN_META, formatCurrencyBRL } from '../constants';
import {
  getMediaBlobUrl,
  getMediaUploadTimestamp,
  isIdbMediaRef,
} from '../mediaStore';
import { sanitizeAddressDisplay } from './documentValidator';
import type {
  AnyUserFullBackup,
  ClientContract,
  ClientFullBackup,
  ClosureStatus,
  InspectionSignature,
  StaffFullBackup,
  UserPublic,
} from '../types';

interface PreparedPdfImage {
  dataUrl: string;
  format: 'JPEG' | 'PNG';
  width: number;
  height: number;
}

function safeText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  return String(value);
}

function formatDateTimePtBr(iso?: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return String(iso);
  return parsed.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatDatePtBr(iso?: string | null): string {
  if (!iso) return '—';
  const clean = iso.split('T')[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const [y, m, d] = clean.split('-');
    return `${d}/${m}/${y}`;
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return String(iso);
  return parsed.toLocaleDateString('pt-BR');
}

function sanitizeFileSlug(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'cadastro'
  );
}

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function resolveMediaRefToDataUrl(ref?: string): Promise<string | null> {
  if (!ref) return null;
  if (ref.startsWith('data:image/')) return ref;
  if (!isIdbMediaRef(ref)) return null;
  try {
    const objectUrl = await getMediaBlobUrl(ref);
    if (!objectUrl) return null;
    const response = await fetch(objectUrl);
    const blob = await response.blob();
    if (!blob.type.startsWith('image/')) return null;
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function normalizeImageForPdf(dataUrl: string): Promise<PreparedPdfImage | null> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
  return await new Promise<PreparedPdfImage | null>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || 320;
        const h = img.naturalHeight || 240;
        const maxSide = 720;
        const scale = Math.min(1, maxSide / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const jpegUrl = canvas.toDataURL('image/jpeg', 0.82);
        resolve({
          dataUrl: jpegUrl,
          format: 'JPEG',
          width: targetW,
          height: targetH,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

async function resolveBackupImageRefs(
  backup: ClientFullBackup,
): Promise<Map<string, PreparedPdfImage>> {
  const refs = new Set<string>();
  const addRef = (v?: string) => {
    if (v && (isIdbMediaRef(v) || v.startsWith('data:image/'))) {
      refs.add(v);
    }
  };

  addRef(backup.client.idDocumentFront);
  addRef(backup.client.idDocumentBack);
  if (backup.client.dossierAdminSignature?.mode === 'draw') {
    addRef(backup.client.dossierAdminSignature.data);
  }
  if (backup.client.dossierClientSignature?.mode === 'draw') {
    addRef(backup.client.dossierClientSignature.data);
  }

  for (const ev of backup.client.communicationEvidences || []) {
    if (ev.attachmentRef) addRef(ev.attachmentRef);
  }

  for (const insp of backup.inspections) {
    for (const room of insp.rooms || []) {
      for (const p of room.photos || []) addRef(p);
      for (const p of room.beforePhotos || []) addRef(p);
      for (const p of room.afterPhotos || []) addRef(p);
    }
    for (const m of insp.clientRequestMedia || []) {
      if (m.type === 'image') addRef(m.dataUrl);
    }
    if (insp.employeeSignature?.mode === 'draw') addRef(insp.employeeSignature.data);
    if (insp.signature?.mode === 'draw') addRef(insp.signature.data);
    if (insp.adminSignature?.mode === 'draw') addRef(insp.adminSignature.data);
  }

  for (const req of backup.serviceRequests) {
    for (const m of req.media || []) {
      if (m.type === 'image') addRef(m.dataUrl);
    }
    if (req.arrivalCheckinPhoto?.type === 'image') addRef(req.arrivalCheckinPhoto.dataUrl);
    if (req.cancellationPhoto?.type === 'image') addRef(req.cancellationPhoto.dataUrl);
    if (req.arrivalCheckinEmployeeSignature?.mode === 'draw')
      addRef(req.arrivalCheckinEmployeeSignature.data);
    if (req.arrivalEmployeeSignature?.mode === 'draw') addRef(req.arrivalEmployeeSignature.data);
    if (req.arrivalClientSignature?.mode === 'draw') addRef(req.arrivalClientSignature.data);
    if (req.cancellationEmployeeSignature?.mode === 'draw')
      addRef(req.cancellationEmployeeSignature.data);
    if (req.cancellationClientSignature?.mode === 'draw')
      addRef(req.cancellationClientSignature.data);
    if (req.cancellationAdminSignature?.mode === 'draw')
      addRef(req.cancellationAdminSignature.data);
  }

  for (const apt of backup.appointments) {
    if (apt.arrivalCheckinPhoto?.type === 'image') addRef(apt.arrivalCheckinPhoto.dataUrl);
    if (apt.cancellationPhoto?.type === 'image') addRef(apt.cancellationPhoto.dataUrl);
    if (apt.arrivalCheckinEmployeeSignature?.mode === 'draw')
      addRef(apt.arrivalCheckinEmployeeSignature.data);
    if (apt.employeeSignature?.mode === 'draw') addRef(apt.employeeSignature.data);
    if (apt.clientSignature?.mode === 'draw') addRef(apt.clientSignature.data);
  }

  for (const rev of backup.reviews) {
    for (const p of rev.photos || []) {
      addRef(p.dataUrl);
    }
  }

  for (const note of backup.employeeMaterialNotes) {
    for (const m of note.media || []) {
      if (m.type === 'image') addRef(m.dataUrl);
    }
  }

  const resolvedMap = new Map<string, PreparedPdfImage>();
  const list = Array.from(refs).slice(0, 75);
  await Promise.race([
    Promise.all(
      list.map(async (ref) => {
        const raw = await resolveMediaRefToDataUrl(ref);
        if (!raw) return;
        const prepared = await normalizeImageForPdf(raw);
        if (prepared) resolvedMap.set(ref, prepared);
      }),
    ),
    new Promise<void>((resolve) => setTimeout(resolve, 6000)),
  ]);
  return resolvedMap;
}

async function resolveStaffBackupImageRefs(
  backup: StaffFullBackup,
): Promise<Map<string, PreparedPdfImage>> {
  const refs = new Set<string>();
  const addRef = (v?: string | null) => {
    if (v && (isIdbMediaRef(v) || v.startsWith('data:image/'))) {
      refs.add(v);
    }
  };

  addRef(backup.user.idDocumentFront);
  addRef(backup.user.idDocumentBack);
  if (backup.user.identityDirectorSignature?.mode === 'draw') {
    addRef(backup.user.identityDirectorSignature.data);
  }

  const resolvedMap = new Map<string, PreparedPdfImage>();
  const list = Array.from(refs);
  if (list.length === 0) return resolvedMap;

  await Promise.race([
    Promise.all(
      list.map(async (ref) => {
        const raw = await resolveMediaRefToDataUrl(ref);
        if (!raw) return;
        const prepared = await normalizeImageForPdf(raw);
        if (prepared) resolvedMap.set(ref, prepared);
      }),
    ),
    new Promise<void>((resolve) => setTimeout(resolve, 4000)),
  ]);
  return resolvedMap;
}

function getLastAutoTableY(doc: jsPDF, fallbackY: number): number {
  const internalDoc = doc as unknown as { lastAutoTable?: { finalY?: number } };
  const fy = internalDoc.lastAutoTable?.finalY;
  return typeof fy === 'number' ? fy : fallbackY;
}

class FabikPdfBuilder {
  public readonly doc: jsPDF;
  public readonly pageWidth: number;
  public readonly pageHeight: number;
  public readonly marginX = 14;
  public readonly contentWidth: number;
  public cursorY = 14;
  private readonly footerSubject: string;

  constructor(headerTitle: string, headerSubtitle: string, badgeLabel: string, footerSubject: string) {
    this.doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });
    this.pageWidth = this.doc.internal.pageSize.getWidth();
    this.pageHeight = this.doc.internal.pageSize.getHeight();
    this.contentWidth = this.pageWidth - this.marginX * 2;
    this.footerSubject = footerSubject;

    // Top Institutional Header
    this.doc.setFillColor(11, 59, 36);
    this.doc.rect(0, 0, this.pageWidth, 28, 'F');
    this.doc.setFillColor(234, 179, 8);
    this.doc.rect(0, 28, this.pageWidth, 1.8, 'F');

    this.doc.setTextColor(234, 179, 8);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8.5);
    this.doc.text('FABIK PREMIUM · ARQUIVO OFICIAL DE CANCELAMENTO DE CADASTRO', this.marginX, 8.5);

    this.doc.setTextColor(255, 255, 255);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(14);
    const titleLine = this.doc.splitTextToSize(headerTitle, this.contentWidth - 38)[0] || headerTitle;
    this.doc.text(titleLine, this.marginX, 16);

    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(8.5);
    const subLine = this.doc.splitTextToSize(headerSubtitle, this.contentWidth - 38)[0] || headerSubtitle;
    this.doc.text(subLine, this.marginX, 22.5);

    // Badge
    this.doc.setFillColor(234, 179, 8);
    this.doc.roundedRect(this.pageWidth - this.marginX - 34, 7, 34, 9, 1.8, 1.8, 'F');
    this.doc.setTextColor(11, 59, 36);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8);
    this.doc.text(badgeLabel, this.pageWidth - this.marginX - 17, 12.8, { align: 'center' });

    this.cursorY = 35;
  }

  public ensureSpace(neededMm: number): void {
    if (this.cursorY + neededMm > this.pageHeight - 18) {
      this.doc.addPage();
      this.doc.setFillColor(11, 59, 36);
      this.doc.rect(0, 0, this.pageWidth, 10, 'F');
      this.doc.setFillColor(234, 179, 8);
      this.doc.rect(0, 10, this.pageWidth, 0.9, 'F');
      this.doc.setTextColor(255, 255, 255);
      this.doc.setFont('helvetica', 'bold');
      this.doc.setFontSize(7.5);
      this.doc.text(
        `FABIK PREMIUM · DOSSIÊ DE ENCERRAMENTO — ${this.footerSubject}`,
        this.marginX,
        6.5,
      );
      this.cursorY = 16;
    }
  }

  public drawSectionHeader(title: string, subtitle?: string): void {
    this.ensureSpace(subtitle ? 16 : 12);
    this.doc.setFillColor(234, 179, 8);
    this.doc.rect(this.marginX, this.cursorY, 2.5, subtitle ? 10 : 7, 'F');

    this.doc.setTextColor(11, 59, 36);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(11);
    this.doc.text(title, this.marginX + 5, this.cursorY + 5);

    if (subtitle) {
      this.doc.setTextColor(100, 116, 139);
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(8);
      this.doc.text(subtitle, this.marginX + 5, this.cursorY + 9.2);
      this.cursorY += 12.5;
    } else {
      this.cursorY += 9;
    }
  }

  public drawInfoBanner(items: Array<{ label: string; value: string }>): void {
    const cols = 2;
    const rows: string[][] = [];
    for (let i = 0; i < items.length; i += cols) {
      const row: string[] = [];
      for (let c = 0; c < cols; c++) {
        const it = items[i + c];
        row.push(it ? `${it.label}\n${it.value}` : '');
      }
      rows.push(row);
    }
    this.ensureSpace(22);
    autoTable(this.doc, {
      startY: this.cursorY,
      body: rows,
      margin: { left: this.marginX, right: this.marginX, bottom: 16 },
      theme: 'grid',
      styles: {
        fontSize: 8.2,
        cellPadding: 2.8,
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        overflow: 'linebreak',
      },
      columnStyles: {
        0: { cellWidth: this.contentWidth / 2 },
        1: { cellWidth: this.contentWidth / 2 },
      },
    });
    this.cursorY = getLastAutoTableY(this.doc, this.cursorY) + 5;
  }

  public drawKpiGrid(kpis: Array<{ label: string; value: string; hint?: string }>): void {
    const perRow = 4;
    const gap = 3;
    const boxW = (this.contentWidth - gap * (perRow - 1)) / perRow;
    const boxH = 16;

    for (let i = 0; i < kpis.length; i += perRow) {
      this.ensureSpace(boxH + 4);
      const slice = kpis.slice(i, i + perRow);
      slice.forEach((kpi, idx) => {
        const bx = this.marginX + idx * (boxW + gap);
        this.doc.setFillColor(248, 250, 252);
        this.doc.setDrawColor(203, 213, 225);
        this.doc.roundedRect(bx, this.cursorY, boxW, boxH, 1.5, 1.5, 'FD');

        this.doc.setTextColor(71, 85, 105);
        this.doc.setFont('helvetica', 'bold');
        this.doc.setFontSize(6.8);
        const lbl = this.doc.splitTextToSize(kpi.label.toUpperCase(), boxW - 4)[0] || kpi.label;
        this.doc.text(lbl, bx + 2.5, this.cursorY + 4.5);

        this.doc.setTextColor(11, 59, 36);
        this.doc.setFont('helvetica', 'bold');
        this.doc.setFontSize(10);
        const val = this.doc.splitTextToSize(kpi.value, boxW - 4)[0] || kpi.value;
        this.doc.text(val, bx + 2.5, this.cursorY + 10.2);

        if (kpi.hint) {
          this.doc.setTextColor(100, 116, 139);
          this.doc.setFont('helvetica', 'normal');
          this.doc.setFontSize(6.3);
          const hint = this.doc.splitTextToSize(kpi.hint, boxW - 4)[0] || kpi.hint;
          this.doc.text(hint, bx + 2.5, this.cursorY + 14.2);
        }
      });
      this.cursorY += boxH + 3.5;
    }
    this.cursorY += 2;
  }

  public drawKeyValueTable(pairs: Array<[string, string]>): void {
    if (pairs.length === 0) return;
    this.ensureSpace(16);
    autoTable(this.doc, {
      startY: this.cursorY,
      body: pairs.map(([k, v]) => [k, v]),
      margin: { left: this.marginX, right: this.marginX, bottom: 16 },
      theme: 'grid',
      styles: {
        fontSize: 8,
        cellPadding: 2.2,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
        overflow: 'linebreak',
      },
      columnStyles: {
        0: {
          cellWidth: 54,
          fontStyle: 'bold',
          fillColor: [248, 250, 252],
          textColor: [11, 59, 36],
        },
        1: { cellWidth: this.contentWidth - 54 },
      },
    });
    this.cursorY = getLastAutoTableY(this.doc, this.cursorY) + 5;
  }

  public drawCompactEmptyNotice(message: string): void {
    this.ensureSpace(10);
    this.doc.setFillColor(248, 250, 252);
    this.doc.setDrawColor(226, 232, 240);
    this.doc.roundedRect(this.marginX, this.cursorY, this.contentWidth, 8, 1.2, 1.2, 'FD');
    this.doc.setTextColor(100, 116, 139);
    this.doc.setFont('helvetica', 'italic');
    this.doc.setFontSize(7.6);
    this.doc.text(message, this.marginX + 3, this.cursorY + 5.2);
    this.cursorY += 11;
  }

  public drawTable(
    columns: string[],
    rows: string[][],
    emptyMessage: string,
    fontSize = 7.6,
  ): void {
    if (rows.length === 0) {
      this.drawCompactEmptyNotice(emptyMessage);
      return;
    }
    this.ensureSpace(18);
    const body = rows;

    autoTable(this.doc, {
      startY: this.cursorY,
      head: [columns],
      body,
      margin: { left: this.marginX, right: this.marginX, bottom: 16 },
      styles: {
        fontSize,
        cellPadding: 2,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.12,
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
    });
    this.cursorY = getLastAutoTableY(this.doc, this.cursorY) + 5;
  }

  public drawNoteBox(title: string, content: string, highlight = false): void {
    if (!content.trim()) return;
    const lines = this.doc.splitTextToSize(content, this.contentWidth - 8);
    const boxH = Math.max(12, lines.length * 3.8 + 8);
    this.ensureSpace(boxH + 4);

    if (highlight) {
      this.doc.setFillColor(254, 252, 232);
      this.doc.setDrawColor(234, 179, 8);
    } else {
      this.doc.setFillColor(248, 250, 252);
      this.doc.setDrawColor(203, 213, 225);
    }
    this.doc.roundedRect(this.marginX, this.cursorY, this.contentWidth, boxH, 1.5, 1.5, 'FD');

    this.doc.setTextColor(11, 59, 36);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8);
    this.doc.text(title, this.marginX + 3.5, this.cursorY + 5);

    this.doc.setTextColor(51, 65, 85);
    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(7.8);
    this.doc.text(lines, this.marginX + 3.5, this.cursorY + 9.2);

    this.cursorY += boxH + 4;
  }

  public drawClosingBalanceBox(params: {
    openMaterialsTotal: number;
    clientVaultBalance: number;
    bonusVaultBalance: number;
    netBalance: number;
  }): void {
    const { openMaterialsTotal, clientVaultBalance, bonusVaultBalance, netBalance } = params;
    const boxH = 42;
    this.ensureSpace(boxH + 6);

    this.doc.setFillColor(240, 253, 244);
    this.doc.setDrawColor(11, 59, 36);
    this.doc.setLineWidth(0.45);
    this.doc.roundedRect(this.marginX, this.cursorY, this.contentWidth, boxH, 2, 2, 'FD');
    this.doc.setLineWidth(0.2);

    this.doc.setFillColor(11, 59, 36);
    this.doc.rect(this.marginX, this.cursorY, this.contentWidth, 7.5, 'F');
    this.doc.setTextColor(234, 179, 8);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8.5);
    this.doc.text(
      'BALANÇO DE ENCERRAMENTO — COMPENSAÇÃO DOS COFRES (ENCONTRO DE CONTAS)',
      this.marginX + 3.5,
      this.cursorY + 5.1,
    );

    const colW = (this.contentWidth - 10) / 3;
    const rowY = this.cursorY + 12.5;

    const drawCol = (
      idx: number,
      label: string,
      value: string,
      color: [number, number, number],
    ) => {
      const cx = this.marginX + 3.5 + idx * (colW + 1.5);
      this.doc.setTextColor(71, 85, 105);
      this.doc.setFont('helvetica', 'bold');
      this.doc.setFontSize(7);
      this.doc.text(label, cx, rowY);
      this.doc.setTextColor(color[0], color[1], color[2]);
      this.doc.setFont('helvetica', 'bold');
      this.doc.setFontSize(10.5);
      this.doc.text(value, cx, rowY + 6.2);
    };

    drawCol(
      0,
      '(A) TOTAL MATERIAIS EM ABERTO',
      formatCurrencyBRL(openMaterialsTotal),
      [180, 83, 9],
    );
    drawCol(
      1,
      '(-) (B) SALDO 1º COFRE (CLIENTE)',
      formatCurrencyBRL(clientVaultBalance),
      [11, 59, 36],
    );

    const netLabel =
      netBalance > 0.009
        ? '(=) SALDO LÍQUIDO A PAGAR (CLIENTE)'
        : netBalance < -0.009
          ? '(=) SALDO LÍQUIDO A DEVOLVER (EMPRESA)'
          : '(=) SALDO FINAL LÍQUIDO (QUITADO)';
    const netValue =
      netBalance > 0.009
        ? formatCurrencyBRL(netBalance)
        : netBalance < -0.009
          ? formatCurrencyBRL(Math.abs(netBalance))
          : 'R$ 0,00';
    drawCol(
      2,
      netLabel,
      netValue,
      netBalance > 0.009 ? [185, 28, 28] : [21, 128, 61],
    );

    this.doc.setDrawColor(187, 247, 208);
    this.doc.line(
      this.marginX + 3.5,
      this.cursorY + 24.5,
      this.marginX + this.contentWidth - 3.5,
      this.cursorY + 24.5,
    );

    this.doc.setTextColor(51, 65, 85);
    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(7.2);
    const ruleText = this.doc.splitTextToSize(
      `Regra de Encontro de Contas: Havendo saldo no 1º Cofre (Cliente), este abate prioritariamente os materiais em aberto antes de qualquer devolução. O 2º Cofre (Bônus +50%, saldo atual ${formatCurrencyBRL(bonusVaultBalance)}) é integralmente estornado/cancelado em caso de encerramento ou inadimplência.`,
      this.contentWidth - 7,
    );
    this.doc.text(ruleText, this.marginX + 3.5, this.cursorY + 29);

    this.cursorY += boxH + 5;
  }

  public drawClosingDualSignatureBlock(params: {
    clientName: string;
    clientDoc: string;
    closureStatusLabel: string;
    exportedAt: string;
    isInteressadoOnly?: boolean;
    adminSignature?: InspectionSignature | null;
    clientSignature?: InspectionSignature | null;
    resolvedMap?: Map<string, PreparedPdfImage>;
  }): void {
    const {
      clientName,
      clientDoc,
      closureStatusLabel,
      exportedAt,
      isInteressadoOnly,
      adminSignature,
      clientSignature,
      resolvedMap,
    } = params;
    const blockH = 44;
    this.ensureSpace(blockH + 4);

    const gap = 8;
    const colW = (this.contentWidth - gap) / 2;

    this.doc.setTextColor(11, 59, 36);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8.5);
    this.doc.text(
      `ASSINATURAS FORMAIS DE ENCERRAMENTO · ${closureStatusLabel.toUpperCase()}`,
      this.marginX,
      this.cursorY + 4,
    );

    const boxTop = this.cursorY + 7;
    const cards = [
      {
        title: 'CLIENTE / CONTRATANTE',
        name: clientSignature?.signerName || clientName,
        doc: clientSignature
          ? `Assinado em ${formatDateTimePtBr(clientSignature.signedAt)}`
          : clientDoc || (isInteressadoOnly ? 'Cadastro em fase de interesse (sem CPF/CNPJ)' : 'Aguardando assinatura do cliente'),
        sig: clientSignature ?? null,
      },
      {
        title: 'FABIK PREMIUM ASSISTÊNCIA E MANUTENÇÃO',
        name: adminSignature?.signerName || 'Responsável Administrativo Fabik Premium',
        doc: adminSignature
          ? `Assinado em ${formatDateTimePtBr(adminSignature.signedAt)}`
          : `Emitido em ${formatDateTimePtBr(exportedAt)}`,
        sig: adminSignature ?? null,
      },
    ];

    cards.forEach((card, idx) => {
      const bx = this.marginX + idx * (colW + gap);
      this.doc.setFillColor(248, 250, 252);
      this.doc.setDrawColor(203, 213, 225);
      this.doc.roundedRect(bx, boxTop, colW, 33, 1.5, 1.5, 'FD');

      this.doc.setTextColor(11, 59, 36);
      this.doc.setFont('helvetica', 'bold');
      this.doc.setFontSize(7.2);
      this.doc.text(card.title, bx + 3, boxTop + 5);

      if (card.sig?.mode === 'draw' && card.sig.data) {
        const prepared = resolvedMap?.get(card.sig.data);
        if (prepared) {
          const maxW = colW - 10;
          const maxH = 11;
          const ratio = Math.min(maxW / prepared.width, maxH / prepared.height, 1);
          const drawW = Math.max(8, prepared.width * ratio);
          const drawH = Math.max(4, prepared.height * ratio);
          const ix = bx + (colW - drawW) / 2;
          const iy = boxTop + 6.5 + (maxH - drawH) / 2;
          this.doc.addImage(prepared.dataUrl, prepared.format, ix, iy, drawW, drawH);
        }
      } else if (card.sig?.mode === 'type' && card.sig.data) {
        this.doc.setTextColor(15, 23, 42);
        this.doc.setFont('times', 'italic');
        this.doc.setFontSize(10.5);
        const sLine = this.doc.splitTextToSize(card.sig.data, colW - 8)[0] || card.sig.data;
        this.doc.text(sLine, bx + colW / 2, boxTop + 14.5, { align: 'center' });
      }

      this.doc.setDrawColor(71, 85, 105);
      this.doc.line(bx + 4, boxTop + 19, bx + colW - 4, boxTop + 19);

      this.doc.setTextColor(15, 23, 42);
      this.doc.setFont('helvetica', 'bold');
      this.doc.setFontSize(7.8);
      const nLine = this.doc.splitTextToSize(card.name, colW - 6)[0] || card.name;
      this.doc.text(nLine, bx + colW / 2, boxTop + 23.5, { align: 'center' });

      this.doc.setTextColor(100, 116, 139);
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(6.8);
      const dLine = this.doc.splitTextToSize(card.doc, colW - 6)[0] || card.doc;
      this.doc.text(dLine, bx + colW / 2, boxTop + 28, { align: 'center' });
    });

    this.cursorY += blockH;
  }

  public drawImagesRow(
    items: Array<{ caption: string; image: PreparedPdfImage }>,
    thumbW = 40,
    thumbH = 28,
  ): void {
    if (items.length === 0) return;
    const gap = 4;
    const perRow = Math.max(1, Math.floor((this.contentWidth + gap) / (thumbW + gap)));

    for (let i = 0; i < items.length; i += perRow) {
      this.ensureSpace(thumbH + 10);
      const row = items.slice(i, i + perRow);
      row.forEach((item, idx) => {
        const x = this.marginX + idx * (thumbW + gap);
        this.doc.setDrawColor(203, 213, 225);
        this.doc.setFillColor(255, 255, 255);
        this.doc.roundedRect(x, this.cursorY, thumbW, thumbH + 5.5, 1, 1, 'FD');
        try {
          const ratio = Math.min(
            (thumbW - 2) / Math.max(1, item.image.width),
            (thumbH - 2) / Math.max(1, item.image.height),
          );
          const drawW = item.image.width * ratio;
          const drawH = item.image.height * ratio;
          const offsetX = x + (thumbW - drawW) / 2;
          const offsetY = this.cursorY + 1 + (thumbH - 2 - drawH) / 2;
          this.doc.addImage(
            item.image.dataUrl,
            item.image.format,
            offsetX,
            offsetY,
            drawW,
            drawH,
          );
        } catch {
          // ignore corrupted image frame
        }
        this.doc.setTextColor(71, 85, 105);
        this.doc.setFont('helvetica', 'normal');
        this.doc.setFontSize(6.5);
        const cap = this.doc.splitTextToSize(item.caption, thumbW - 3)[0] || item.caption;
        this.doc.text(cap, x + thumbW / 2, this.cursorY + thumbH + 3.8, { align: 'center' });
      });
      this.cursorY += thumbH + 8;
    }
  }

  public drawSignaturesBlock(
    signatures: Array<{ label: string; sig?: InspectionSignature | null }>,
    resolvedImages: Map<string, PreparedPdfImage>,
  ): void {
    const valid = signatures.filter((s) => Boolean(s.sig));
    if (valid.length === 0) return;

    const gap = 4;
    const cols = Math.min(3, valid.length);
    const boxW = (this.contentWidth - gap * (cols - 1)) / cols;
    const boxH = 26;
    this.ensureSpace(boxH + 4);

    valid.slice(0, 3).forEach((entry, idx) => {
      const sig = entry.sig!;
      const bx = this.marginX + idx * (boxW + gap);
      this.doc.setFillColor(248, 250, 252);
      this.doc.setDrawColor(203, 213, 225);
      this.doc.roundedRect(bx, this.cursorY, boxW, boxH, 1.5, 1.5, 'FD');

      this.doc.setTextColor(11, 59, 36);
      this.doc.setFont('helvetica', 'bold');
      this.doc.setFontSize(7);
      this.doc.text(entry.label.toUpperCase(), bx + 2.5, this.cursorY + 4.5);

      const preparedSig =
        sig.mode === 'draw' && sig.data ? resolvedImages.get(sig.data) : undefined;
      if (preparedSig) {
        try {
          const maxW = boxW - 6;
          const maxH = 12;
          const ratio = Math.min(
            maxW / Math.max(1, preparedSig.width),
            maxH / Math.max(1, preparedSig.height),
          );
          const drawW = preparedSig.width * ratio;
          const drawH = preparedSig.height * ratio;
          this.doc.addImage(
            preparedSig.dataUrl,
            preparedSig.format,
            bx + 3,
            this.cursorY + 6.5,
            drawW,
            drawH,
          );
        } catch {
          this.doc.setFont('helvetica', 'italic');
          this.doc.setFontSize(9);
          this.doc.text(sig.signerName, bx + 3, this.cursorY + 13);
        }
      } else {
        this.doc.setTextColor(15, 23, 42);
        this.doc.setFont('times', 'italic');
        this.doc.setFontSize(10);
        const typed = this.doc.splitTextToSize(sig.data || sig.signerName, boxW - 5)[0] || sig.signerName;
        this.doc.text(typed, bx + 3, this.cursorY + 13.5);
      }

      this.doc.setTextColor(100, 116, 139);
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(6.5);
      const meta = `${sig.signerName} · ${formatDateTimePtBr(sig.signedAt)}`;
      const metaLine = this.doc.splitTextToSize(meta, boxW - 4)[0] || meta;
      this.doc.text(metaLine, bx + 2.5, this.cursorY + 23.2);
    });

    this.cursorY += boxH + 4;
  }

  public finalizeAndSave(filename: string, exportedBy: string, exportedAt: string): void {
    const totalPages = this.doc.getNumberOfPages();
    for (let page = 1; page <= totalPages; page++) {
      this.doc.setPage(page);
      this.doc.setDrawColor(226, 232, 240);
      this.doc.line(this.marginX, this.pageHeight - 11, this.pageWidth - this.marginX, this.pageHeight - 11);
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(7.2);
      this.doc.setTextColor(100, 116, 139);
      this.doc.text(
        `FABIK PREMIUM · Emitido por ${exportedBy} em ${formatDateTimePtBr(exportedAt)}`,
        this.marginX,
        this.pageHeight - 6.5,
      );
      this.doc.text(
        `Página ${page} de ${totalPages}`,
        this.pageWidth - this.marginX,
        this.pageHeight - 6.5,
        { align: 'right' },
      );
    }
    this.doc.save(filename);
  }
}

function resolveUploadTs(
  ref?: string | null,
  directTs?: string | null,
  backupMap?: Record<string, string>,
): string | null {
  if (directTs) return directTs;
  if (ref && backupMap?.[ref]) return backupMap[ref];
  if (ref) return getMediaUploadTimestamp(ref) ?? null;
  return null;
}

function buildContractFullClausesSummary(ctr: ClientContract): string {
  const isPJ = ctr.personType === 'PJ';
  const contratante = isPJ
    ? `${ctr.companyName || ctr.clientName} (CNPJ: ${ctr.cnpj || '—'}, Resp.: ${ctr.clientName}, CPF: ${ctr.cpf || '—'})`
    : `${ctr.clientName} (CPF: ${ctr.cpf || '—'})`;
  const cleanServiceAddr = sanitizeAddressDisplay(ctr.serviceAddress) || ctr.serviceAddress;
  const modalidadeDesc =
    ctr.planModality === 'Plus Cashback'
      ? `Modalidade Plus Cashback — 1º Cofre Cliente: ${formatCurrencyBRL(ctr.plusClientMonthly ?? 0)}/mês (correção ${(ctr.correctionRate ?? 1).toFixed(2)}%/mês; em encerramento com materiais em aberto, ocorre encontro de contas para abatimento); 2º Cofre Bônus +50%: ${formatCurrencyBRL(ctr.plusBonusMonthly ?? 0)}/mês (estornado/cancelado no encerramento ou inadimplência).`
      : 'Modalidade Standard — Cobertura de mão de obra pré-paga dentro da franquia mensal; materiais aplicados nos serviços são orçados e cobrados à parte.';

  return [
    `Contratada: FABIK PREMIUM ASSISTÊNCIA E MANUTENÇÃO | Contratante: ${contratante}`,
    `Local da Execução / Imóvel Coberto: ${cleanServiceAddr}${ctr.inspectionProtocol ? ` | Vistoria Inicial: ${ctr.inspectionProtocol}` : ''}`,
    `Objeto & Franquia: Plano ${ctr.planLabel} (${ctr.planModality}) com franquia mensal de ${ctr.servicesLimit} serviço(s) normal(is) e ${ctr.emergenciesLimit} emergência(s) não acumulativos.`,
    `Separação Pré-Pago vs. Materiais: A assinatura mensal funciona no modelo PRÉ-PAGO (ao cancelar, cessam os créditos e novas cobranças futuras do plano). O parcelamento de materiais refere-se aos insumos aplicados diretamente nos serviços/manutenções no imóvel do cliente e permanece ativo e exigível até a quitação integral, mesmo após o cancelamento do plano.`,
    `Valor & Fidelidade: ${ctr.fidelityMonths} meses de fidelidade · Mensalidade regular de ${formatCurrencyBRL(ctr.monthlyPrice)}/mês.${ctr.promoSummary && ctr.firstMonthPrice !== undefined ? ` Condição promocional: ${ctr.promoSummary} (1ª parcela ${formatCurrencyBRL(ctr.firstMonthPrice)}).` : ''}`,
    modalidadeDesc,
    `Condições Específicas / Notas: ${ctr.inspectionNotes || 'Nenhuma observação adicional registrada.'}`,
    ctr.signedAt
      ? `Aceite Eletrônico: ASSINADO ELETRONICAMENTE em ${formatDateTimePtBr(ctr.signedAt)} com validação documental anexada.`
      : `Aceite Eletrônico: Status atual "${ctr.status}" (sem aceite final concluído).`,
  ].join('\n');
}

export function generateClientFullPdf(
  backup: ClientFullBackup,
  resolvedImages: Map<string, PreparedPdfImage> = new Map(),
): void {
  const c = backup.client;
  const tsMap = backup.mediaUploadTimestamps;
  const cleanClientAddress = sanitizeAddressDisplay(c.address) || '—';
  const cleanCompanyAddress = sanitizeAddressDisplay(c.companyAddress) || '—';
  const hasCpf = Boolean(c.cpf || (c.documentType === 'CPF' && c.documentNumber));
  const hasCnpj = Boolean(c.cnpj || (c.documentType === 'CNPJ' && c.documentNumber));
  const isInteressadoSemDocs = c.status === 'Interessado' && !hasCpf && !hasCnpj;
  const closureStatusLabel: ClosureStatus | string =
    c.closureStatus ||
    (isInteressadoSemDocs ? 'Cadastro em fase de Interesse (Sem vínculo contratual)' : 'Encerrado com Assinatura');

  const pdf = new FabikPdfBuilder(
    `Dossiê Completo do Cliente — ${c.name}`,
    `Cadastro ID ${c.id} · Status: ${c.status} · ${closureStatusLabel}`,
    'DOSSIÊ CLIENTE',
    c.name,
  );

  // Banner de Auditoria
  pdf.drawInfoBanner([
    { label: 'CLIENTE / TITULAR', value: `${c.name} (${c.status})` },
    { label: 'STATUS DO ENCERRAMENTO', value: closureStatusLabel },
    { label: 'DATA DE ENTRADA (CADASTRO)', value: formatDateTimePtBr(backup.entryDate) },
    { label: 'DATA DE SAÍDA / EXPORTAÇÃO', value: `${formatDateTimePtBr(backup.exitDate)} · Por: ${backup.exportedBy}` },
  ]);

  const scheduledReqs = backup.serviceRequests.filter(
    (r) => r.status === 'Solicitado' || r.status === 'Agendado' || r.status === 'Em Andamento',
  );
  const completedReqs = backup.serviceRequests.filter((r) => r.status === 'Concluído');
  const cancelledReqs = backup.serviceRequests.filter((r) => r.status === 'Cancelado');
  const scheduledApts = backup.appointments.filter(
    (a) => a.status === 'Agendado' || a.status === 'Em Andamento',
  );
  const cancelledApts = backup.appointments.filter((a) => a.status === 'Cancelado');
  const signedContracts = backup.contracts.filter((ctr) => Boolean(ctr.signedAt));

  const clientVaultVal = Number((c.clientVaultBalance ?? 0).toFixed(2));
  const bonusVaultVal = Number((c.bonusVaultBalance ?? 0).toFixed(2));
  const totalVaults = Number((clientVaultVal + bonusVaultVal).toFixed(2));

  // Cálculo exato (A) Materiais em Aberto para o Balanço de Encerramento
  const unpaidInvoicesMaterial = Number(
    backup.invoices
      .filter((i) => i.status !== 'Pago')
      .reduce((acc, i) => acc + (i.extraMaterialAmount ?? 0), 0)
      .toFixed(2),
  );
  const unbilledMaterialExpenses = Number(
    backup.materialExpenses
      .reduce((acc, m) => {
        if (
          m.status === 'Aguardando Escolha do Admin' ||
          m.status === 'Aguardando Parcelamento'
        ) {
          return acc + Number(m.remainingAmount || 0);
        }
        if (m.status === 'Desconto Programado no Cashback') {
          return acc + Number(m.cashbackShortfallRemaining ?? m.remainingAmount ?? 0);
        }
        return acc;
      }, 0)
      .toFixed(2),
  );
  const openMaterialsTotalA = Number(
    (unpaidInvoicesMaterial + unbilledMaterialExpenses).toFixed(2),
  );
  const netClosureBalance = Number((openMaterialsTotalA - clientVaultVal).toFixed(2));

  // Resumo Executivo
  pdf.drawKpiGrid([
    {
      label: 'Vistorias',
      value: String(backup.inspections.length),
      hint: `${backup.inspections.filter((i) => i.status === 'Assinada').length} assinada(s)`,
    },
    {
      label: 'Contratos',
      value: String(backup.contracts.length),
      hint: `${signedContracts.length} assinado(s)`,
    },
    {
      label: 'Agendados / Ativos',
      value: String(scheduledReqs.length + scheduledApts.length),
      hint: `${scheduledReqs.length} chamado(s) · ${scheduledApts.length} agenda(s)`,
    },
    {
      label: 'Cancelados',
      value: String(cancelledReqs.length + cancelledApts.length),
      hint: `${cancelledReqs.length} chamado(s) · ${cancelledApts.length} agenda(s)`,
    },
    {
      label: 'Concluídos',
      value: String(completedReqs.length),
      hint: `${backup.reviews.length} avaliação(ões)`,
    },
    {
      label: 'Total Pago (Boletos)',
      value: formatCurrencyBRL(backup.summary.totalPaidAmount),
      hint: `${backup.invoices.filter((i) => i.status === 'Pago').length} boleto(s) quitado(s)`,
    },
    {
      label: 'Materiais em Aberto (A)',
      value: formatCurrencyBRL(openMaterialsTotalA),
      hint: `Boletos: ${formatCurrencyBRL(backup.summary.totalOpenAmount)}`,
    },
    {
      label: '1º Cofre Cliente (B)',
      value: formatCurrencyBRL(clientVaultVal),
      hint: `2º Cofre Bônus: ${formatCurrencyBRL(bonusVaultVal)} (estornado)`,
    },
  ]);

  // 1. Dados Cadastrais e Documentos
  pdf.drawSectionHeader(
    '1. Dados Cadastrais e Documentação (PF / PJ)',
    'Identificação do titular, imóvel coberto e documentos anexados com data/hora de upload',
  );
  const personTypeStr = c.personType || (c.documentType === 'CNPJ' ? 'PJ' : 'PF');
  const docPairs: Array<[string, string]> = [
    ['ID do Cliente', safeText(c.id)],
    ['Nome Completo', safeText(c.name)],
    ['Status Cadastral', safeText(c.status)],
    ['E-mail de Acesso', safeText(c.email)],
    ['WhatsApp', safeText(c.whatsapp)],
    ['Endereço do Imóvel Coberto', cleanClientAddress],
    ['Tipo de Pessoa', personTypeStr],
  ];
  if (!isInteressadoSemDocs) {
    docPairs.push(
      ['CPF', safeText(c.cpf || (c.documentType === 'CPF' ? c.documentNumber : null))],
      ['CNPJ', safeText(c.cnpj || (c.documentType === 'CNPJ' ? c.documentNumber : null))],
    );
  }
  if (personTypeStr === 'PJ' || c.companyFantasyName || c.companyName) {
    docPairs.push(
      ['Nome Fantasia (CNPJ)', safeText(c.companyFantasyName)],
      ['Razão Social / Empresa', safeText(c.companyName)],
      ['Endereço Empresarial', cleanCompanyAddress],
    );
  }
  docPairs.push(
    ['Data de Entrada (Cadastro)', formatDateTimePtBr(backup.entryDate)],
    ['Data de Saída (Exportação)', formatDateTimePtBr(backup.exitDate)],
  );
  pdf.drawKeyValueTable(docPairs);

  if (isInteressadoSemDocs) {
    pdf.drawNoteBox(
      'Observação Cadastral — Fase de Interesse',
      'Os documentos pessoais (CPF/CNPJ e foto de documento de identidade) não foram solicitados porque este cadastro permaneceu apenas na etapa inicial de Interessado, antes da contratação de plano.',
    );
  }

  const idImages: Array<{ caption: string; image: PreparedPdfImage }> = [];
  if (c.idDocumentFront && resolvedImages.has(c.idDocumentFront)) {
    const up = resolveUploadTs(c.idDocumentFront, c.idDocumentFrontUploadedAt, tsMap);
    idImages.push({
      caption: `Identidade (Frente)${up ? ` · Upload: ${formatDateTimePtBr(up)}` : ''}`,
      image: resolvedImages.get(c.idDocumentFront)!,
    });
  }
  if (c.idDocumentBack && resolvedImages.has(c.idDocumentBack)) {
    const up = resolveUploadTs(c.idDocumentBack, c.idDocumentBackUploadedAt, tsMap);
    idImages.push({
      caption: `Identidade (Verso)${up ? ` · Upload: ${formatDateTimePtBr(up)}` : ''}`,
      image: resolvedImages.get(c.idDocumentBack)!,
    });
  }
  if (idImages.length > 0) {
    pdf.drawImagesRow(idImages, 60, 38);
  }

  // 2. Plano Cadastrado, Fidelidade e Cofres
  pdf.drawSectionHeader(
    '2. Plano Cadastrado, Fidelidade, Créditos e Cofres Plus Cashback',
    'Configuração comercial, aportes, bônus e saldo vigente até a data de encerramento',
  );
  if (isInteressadoSemDocs && !c.planTier && totalVaults === 0 && (c.planChangeRequests?.length ?? 0) === 0) {
    pdf.drawCompactEmptyNotice('Nenhum plano contratado ou cofre ativo na fase de Interesse.');
  } else {
    const planName = c.planTier ? PLAN_META[c.planTier]?.label || c.planTier : 'Sem plano ativo';
    pdf.drawKeyValueTable([
      ['Plano Contratado', planName],
      ['Modalidade', safeText(c.planModality)],
      ['Modelo da Assinatura', 'Pré-Pago Mensal (no cancelamento, cessam créditos e cobranças futuras de mensalidade)'],
      ['Fidelidade', c.fidelityMonths ? `${c.fidelityMonths} meses` : '—'],
      [
        'Parcelas Restantes de Fidelidade',
        c.remainingFidelityInstallments !== undefined ? String(c.remainingFidelityInstallments) : '—',
      ],
      ['Mensalidade Regular', formatCurrencyBRL(c.monthlyPrice || 0)],
      ['Cashback Mensal Total', `${formatCurrencyBRL(c.monthlyCashback || 0)}/mês`],
      ['Aporte Mensal 1º Cofre (Cliente)', formatCurrencyBRL(c.cashbackClientMonthlyContribution ?? 0)],
      ['Bônus Mensal 2º Cofre (+50%)', formatCurrencyBRL(c.cashbackBonusMonthly ?? 0)],
      ['Saldo 1º Cofre (Cliente)', `${formatCurrencyBRL(clientVaultVal)} (Correção acum.: ${formatCurrencyBRL(c.clientVaultCorrectionTotal ?? 0)})`],
      ['Saldo 2º Cofre (Bônus +50%)', `${formatCurrencyBRL(bonusVaultVal)} (Estornado/cancelado no encerramento ou inadimplência)`],
      ['Resgate Realizado do Cofre', c.vaultRedeemedAt ? `${formatDateTimePtBr(c.vaultRedeemedAt)} (${formatCurrencyBRL(c.vaultRedeemedAmount ?? 0)})` : 'Nenhum resgate registrado'],
      ['Início Fidelidade / Próx. Ciclo / Renovação', `${formatDatePtBr(c.fidelityStartDate)} · ${formatDatePtBr(c.nextCycleDate)} · ${formatDatePtBr(c.nextRenewalDate)}`],
      ['Franquia Mensal de Serviços', `${c.servicesUsedMonth ?? 0} usado(s) de ${c.servicesLimitMonth ?? 0} (Créditos ativos: ${c.creditsActive ? 'Sim' : 'Não'})`],
      ['Franquia Mensal de Emergências', `${c.emergenciesUsedMonth ?? 0} usado(s) de ${c.emergenciesLimitMonth ?? 0}`],
    ]);

    if (c.planChangeRequests && c.planChangeRequests.length > 0) {
      pdf.drawTable(
        ['Data', 'Tipo', 'Plano / Modalidade Solicitada', 'Status', 'Mensagem'],
        c.planChangeRequests.map((req) => [
          formatDateTimePtBr(req.createdAt),
          req.requestType,
          `${req.targetTier || '—'} · ${req.targetModality || '—'} (${req.targetFidelity ? `${req.targetFidelity}m` : '—'})`,
          req.status,
          req.message || '—',
        ]),
        'Nenhuma solicitação de alteração de plano.',
      );
    }
  }

  // 3. Contratos (Assinados e Pendentes/Cancelados)
  pdf.drawSectionHeader(
    `3. Contratos Registrados e Contratos Assinados (${backup.contracts.length})`,
    'Relação contratual completa e resumo jurídico integral de cada contrato emitido',
  );
  pdf.drawTable(
    ['Nº Contrato', 'Status', 'Plano / Modalidade', 'Fidelidade', 'Mensalidade', 'Criação / Assinatura', 'Local / Endereço'],
    backup.contracts.map((ctr) => [
      ctr.contractId,
      ctr.status,
      `${ctr.planLabel}\n(${ctr.planModality})`,
      `${ctr.fidelityMonths} meses`,
      formatCurrencyBRL(ctr.monthlyPrice),
      `Criado: ${formatDateTimePtBr(ctr.createdAt)}\nAssinado: ${formatDateTimePtBr(ctr.signedAt)}`,
      sanitizeAddressDisplay(ctr.serviceAddress) || ctr.serviceAddress,
    ]),
    'Nenhum contrato registrado para este cliente.',
  );

  for (const ctr of backup.contracts) {
    pdf.drawNoteBox(
      `Instrumento Contratual ${ctr.contractId} — ${ctr.status}`,
      buildContractFullClausesSummary(ctr),
      Boolean(ctr.signedAt),
    );
  }

  // 4. Vistorias Técnicas Completas
  pdf.drawSectionHeader(
    `4. Vistorias Técnicas Completas (${backup.inspections.length})`,
    'Cômodos, propostas comerciais, materiais, evidências Antes/Depois (com Data/Hora de Upload) e assinaturas',
  );
  if (backup.inspections.length === 0) {
    pdf.drawCompactEmptyNotice('Nenhuma vistoria técnica registrada para este cliente.');
  } else {
    for (const insp of backup.inspections) {
      const cleanInspAddr = sanitizeAddressDisplay(insp.clientAddress) || insp.clientAddress;
      pdf.drawNoteBox(
        `Vistoria ${insp.protocol} · ${insp.category} · Status: ${insp.status}`,
        [
          `Data Agendada: ${formatDatePtBr(insp.date)} ${insp.scheduledTime || ''} | Endereço: ${cleanInspAddr}`,
          `Técnico(s): ${(insp.assignedEmployeeNames || []).join(', ') || 'Não atribuído'}`,
          `Criação: ${formatDateTimePtBr(insp.createdAt)} | Chegada/Entrada: ${formatDateTimePtBr(insp.enteredAt || insp.arrivedAt)} | Envio p/ Assinatura: ${formatDateTimePtBr(insp.submittedAt)} | Conclusão: ${formatDateTimePtBr(insp.concludedAt)}`,
          `Estrutura Mapeada: ${insp.counts.floors} pav., ${insp.counts.totalRooms} cômodo(s) (Quartos: ${insp.counts.bedrooms}, Salas: ${insp.counts.livingRooms}, Cozinhas: ${insp.counts.kitchens}, Banheiros: ${insp.counts.bathrooms}, Escritórios: ${insp.counts.offices}, Áreas Serv.: ${insp.counts.serviceAreas}, Varandas: ${insp.counts.balconies}, Cobertura: ${insp.counts.penthouses}, Piscinas: ${insp.counts.pools}, Churrasqueiras: ${insp.counts.bbqs}, Dist.: ${insp.counts.distanceKm} km)`,
          insp.technicalSummary ? `Resumo Técnico: ${insp.technicalSummary}` : '',
          insp.proposal
            ? `Proposta Gerada (${formatDateTimePtBr(insp.proposalSentAt)}): Básico ${formatCurrencyBRL(insp.proposal.basico.standardMonthly)} / Plus ${formatCurrencyBRL(insp.proposal.basico.plusMonthly)} | Comfort ${formatCurrencyBRL(insp.proposal.comfort.standardMonthly)} / Plus ${formatCurrencyBRL(insp.proposal.comfort.plusMonthly)} | Corporativo ${formatCurrencyBRL(insp.proposal.corporativo.standardMonthly)} / Plus ${formatCurrencyBRL(insp.proposal.corporativo.plusMonthly)}${insp.proposalNotes ? ` | Obs.: ${insp.proposalNotes}` : ''}`
            : '',
          insp.materialsUsed && insp.materialsUsed.length > 0
            ? `Materiais na Vistoria (NF ${insp.materialReceiptNumber || 'Sem NF'}): ${insp.materialsUsed.map((m) => `${m.quantity} ${m.unit} ${m.name} (${formatCurrencyBRL(m.subtotal)})`).join(', ')} — Total: ${formatCurrencyBRL(insp.materialsTotal || 0)}`
            : '',
        ]
          .filter(Boolean)
          .join('\n'),
        true,
      );

      if (insp.rooms && insp.rooms.length > 0) {
        pdf.drawTable(
          ['Cômodo', 'Observações Técnicas', 'Evidências Fotográficas (Antes / Depois / Uploads)'],
          insp.rooms.map((rm) => {
            const beforeDates = (rm.beforePhotos || [])
              .map((p) => resolveUploadTs(p, rm.photoUploadTimestamps?.[p], tsMap))
              .filter(Boolean)
              .map((d) => formatDateTimePtBr(d));
            const afterDates = (rm.afterPhotos || [])
              .map((p) => resolveUploadTs(p, rm.photoUploadTimestamps?.[p], tsMap))
              .filter(Boolean)
              .map((d) => formatDateTimePtBr(d));
            const generalDates = (rm.photos || [])
              .map((p) => resolveUploadTs(p, rm.photoUploadTimestamps?.[p], tsMap))
              .filter(Boolean)
              .map((d) => formatDateTimePtBr(d));

            return [
              rm.name,
              rm.notes || 'Sem observações.',
              [
                `Gerais: ${(rm.photos || []).length}${generalDates.length > 0 ? ` (${generalDates[0]})` : ''}`,
                `Antes: ${(rm.beforePhotos || []).length}${beforeDates.length > 0 ? ` (Upload: ${beforeDates.join(', ')})` : ''}`,
                `Depois: ${(rm.afterPhotos || []).length}${afterDates.length > 0 ? ` (Upload: ${afterDates.join(', ')})` : ''}`,
              ].join('\n'),
            ];
          }),
          'Sem cômodos cadastrados.',
          7.3,
        );

        const roomImgs: Array<{ caption: string; image: PreparedPdfImage }> = [];
        for (const rm of insp.rooms) {
          for (const [idx, p] of (rm.photos || []).entries()) {
            const img = resolvedImages.get(p);
            const up = resolveUploadTs(p, rm.photoUploadTimestamps?.[p], tsMap);
            if (img) {
              roomImgs.push({
                caption: `${rm.name} - Foto ${idx + 1}${up ? ` (${formatDateTimePtBr(up)})` : ''}`,
                image: img,
              });
            }
          }
          for (const [idx, p] of (rm.beforePhotos || []).entries()) {
            const img = resolvedImages.get(p);
            const up = resolveUploadTs(p, rm.photoUploadTimestamps?.[p], tsMap);
            if (img) {
              roomImgs.push({
                caption: `${rm.name} - Antes ${idx + 1}${up ? ` (${formatDateTimePtBr(up)})` : ''}`,
                image: img,
              });
            }
          }
          for (const [idx, p] of (rm.afterPhotos || []).entries()) {
            const img = resolvedImages.get(p);
            const up = resolveUploadTs(p, rm.photoUploadTimestamps?.[p], tsMap);
            if (img) {
              roomImgs.push({
                caption: `${rm.name} - Depois ${idx + 1}${up ? ` (${formatDateTimePtBr(up)})` : ''}`,
                image: img,
              });
            }
          }
        }
        if (roomImgs.length > 0) {
          pdf.drawImagesRow(roomImgs.slice(0, 12), 42, 29);
        }
      }

      pdf.drawSignaturesBlock(
        [
          { label: 'Assinatura Técnico', sig: insp.employeeSignature },
          { label: 'Assinatura Cliente', sig: insp.signature },
          { label: 'Assinatura Admin', sig: insp.adminSignature },
        ],
        resolvedImages,
      );
    }
  }

  // 5. Serviços Agendados, Solicitados, Em Andamento e Concluídos
  pdf.drawSectionHeader(
    `5. Serviços Agendados, Ativos e Concluídos`,
    'Chamados/agendamentos pendentes, executados, assinaturas digitais e anexos com Data/Hora de Upload',
  );
  pdf.drawTable(
    ['Origem / Protocolo', 'Serviço / Título', 'Cat. / Urgência', 'Cômodo', 'Data / Hora Agendada', 'Técnico(s)', 'Status', 'Observações / Anexos'],
    [
      ...scheduledReqs.map((r) => {
        const mediaUploads = (r.media || [])
          .map((m) => resolveUploadTs(m.dataUrl, m.uploadedAt, tsMap))
          .filter(Boolean)
          .map((d) => formatDateTimePtBr(d));
        return [
          `Chamado\n${r.id}`,
          r.serviceName,
          `${r.category}\n${r.urgency}`,
          r.roomName || 'Geral',
          r.scheduledDate ? `${formatDatePtBr(r.scheduledDate)} ${r.scheduledTime || ''}` : `Solicitado ${formatDatePtBr(r.createdAt)}`,
          (r.assignedEmployeeNames || []).join(', ') || 'A definir',
          r.status,
          [
            r.notes || '',
            mediaUploads.length > 0 ? `Anexos (${mediaUploads.length}) Upload: ${mediaUploads[0]}` : '',
          ]
            .filter(Boolean)
            .join('\n') || '—',
        ];
      }),
      ...scheduledApts.map((a) => [
        `Agenda\n${a.protocol}`,
        a.title,
        a.type,
        '—',
        `${formatDatePtBr(a.date)} ${a.time}`,
        (a.assignedEmployeeNames || []).join(', ') || 'A definir',
        a.status,
        a.notes || '—',
      ]),
    ],
    'Nenhum serviço ou agendamento pendente/agendado no momento do encerramento.',
    7.1,
  );

  if (completedReqs.length > 0 || backup.appointments.some((a) => a.status === 'Concluído')) {
    pdf.drawTable(
      ['Origem / Protocolo', 'Serviço / Título', 'Cômodo / Data', 'Início / Conclusão', 'Técnico(s) / Assinaturas', 'Observações'],
      [
        ...completedReqs.map((r) => {
          const linkedInsp = backup.inspections.find(
            (i) => i.serviceRequestId === r.id || i.id === r.inspectionId,
          );
          const clientSig = linkedInsp?.signature;
          return [
            `Chamado\n${r.id}`,
            `${r.serviceName} (${r.urgency})`,
            `${r.roomName || 'Geral'}\n${r.scheduledDate ? `${formatDatePtBr(r.scheduledDate)} ${r.scheduledTime || ''}` : '—'}`,
            `Início: ${formatDateTimePtBr(r.startedAt)}\nFim: ${formatDateTimePtBr(r.completedAt)}`,
            [
              (r.assignedEmployeeNames || []).join(', ') || '—',
              clientSig ? `Cli. Assinou: ${formatDateTimePtBr(clientSig.signedAt)}` : '',
            ]
              .filter(Boolean)
              .join('\n'),
            r.notes || '—',
          ];
        }),
        ...backup.appointments
          .filter((a) => a.status === 'Concluído')
          .map((a) => [
            `Agenda\n${a.protocol}`,
            `${a.title} (${a.type})`,
            `${formatDatePtBr(a.date)} ${a.time}`,
            `Início: ${formatDateTimePtBr(a.startedAt)}\nFim: ${formatDateTimePtBr(a.completedAt)}`,
            [
              (a.assignedEmployeeNames || []).join(', ') || '—',
              a.clientSignature ? `Cli. Assinou: ${formatDateTimePtBr(a.clientSignature.signedAt)}` : '',
            ]
              .filter(Boolean)
              .join('\n'),
            a.receiptNumber ? `Recibo ${a.receiptNumber}. ${a.notes || ''}` : a.notes || '—',
          ]),
      ],
      'Nenhum serviço concluído.',
      7.1,
    );
  }

  // 6. Serviços e Agendamentos Cancelados (Auditoria Completa)
  pdf.drawSectionHeader(
    `6. Serviços e Agendamentos Cancelados (${cancelledReqs.length + cancelledApts.length})`,
    'Registro integral de cancelamentos, motivos, no-shows, créditos e evidências',
  );
  pdf.drawTable(
    ['Origem / Protocolo', 'Serviço / Título', 'Data Original', 'Data do Cancelamento', 'Cancelado Por', 'Motivo / Ocorrência', 'Crédito'],
    [
      ...cancelledReqs.map((r) => [
        `Chamado\n${r.id}`,
        `${r.serviceName}\n(${r.category} · ${r.urgency})`,
        r.scheduledDate ? `${formatDatePtBr(r.scheduledDate)} ${r.scheduledTime || ''}` : formatDatePtBr(r.createdAt),
        formatDateTimePtBr(r.cancelledAt),
        `${r.cancelledByName || '—'} (${r.cancelledByRole || '—'})`,
        [
          r.cancellationReason || 'Sem motivo informado',
          r.cancellationClientAbsent ? '[Cliente Ausente]' : '',
          r.cancellationEmployeeNoShow ? '[Técnico Não Compareceu]' : '',
          r.cancellationPhoto?.uploadedAt ? `Foto Upload: ${formatDateTimePtBr(r.cancellationPhoto.uploadedAt)}` : '',
        ]
          .filter(Boolean)
          .join(' '),
        r.creditRefunded ? 'Devolvido' : r.creditForfeited ? 'Retido/Perdido' : 'Sem impacto',
      ]),
      ...cancelledApts.map((a) => [
        `Agenda\n${a.protocol}`,
        `${a.title}\n(${a.type})`,
        `${formatDatePtBr(a.date)} ${a.time}`,
        formatDateTimePtBr(a.cancelledAt),
        `${a.cancelledByName || '—'} (${a.cancelledByRole || '—'})`,
        [
          a.cancellationReason || 'Sem motivo informado',
          a.cancellationClientAbsent ? '[Cliente Ausente]' : '',
          a.cancellationEmployeeNoShow ? '[Técnico Não Compareceu]' : '',
          a.cancellationPhoto?.uploadedAt ? `Foto Upload: ${formatDateTimePtBr(a.cancellationPhoto.uploadedAt)}` : '',
        ]
          .filter(Boolean)
          .join(' '),
        a.creditRefunded ? 'Devolvido' : a.creditForfeited ? 'Retido/Perdido' : 'Sem impacto',
      ]),
    ],
    'Nenhum serviço ou agendamento cancelado registrado.',
    7.2,
  );

  // 7. Financeiro: Boletos, Carnês e Separação Pré-Pago vs. Parcelamento de Materiais
  const paidPlanMonthlySum = Number(
    backup.invoices
      .filter((i) => i.status === 'Pago')
      .reduce((acc, i) => acc + Number(i.baseMonthly || 0), 0)
      .toFixed(2),
  );
  const paidMaterialsSum = Number(
    backup.invoices
      .filter((i) => i.status === 'Pago')
      .reduce((acc, i) => acc + Number(i.extraMaterialAmount || 0), 0)
      .toFixed(2),
  );
  pdf.drawSectionHeader(
    `7. Financeiro — Plano Pré-Pago vs. Parcelamento de Materiais (${backup.invoices.length})`,
    `Pago Mensalidade: ${formatCurrencyBRL(paidPlanMonthlySum)} · Pago Materiais: ${formatCurrencyBRL(paidMaterialsSum)} · Materiais em Aberto: ${formatCurrencyBRL(openMaterialsTotalA)}`,
  );
  if (backup.invoices.length > 0 || !isInteressadoSemDocs) {
    pdf.drawNoteBox(
      'Regra Financeira — Modelo Pré-Pago vs. Materiais Aplicados no Imóvel',
      'A assinatura mensal funciona no modelo PRÉ-PAGO: ao cancelar o plano, cessam os créditos mensais de serviços e as cobranças futuras da mensalidade. Já o parcelamento de materiais refere-se exclusivamente aos insumos aplicados diretamente nos serviços/manutenções realizados no imóvel do cliente e permanece ativo e exigível até a quitação integral, mesmo após o cancelamento do plano.',
    );
  }
  pdf.drawTable(
    ['Parcela / Ref.', 'Natureza da Cobrança', 'Descrição & Código', 'Vencimento', 'Mensalidade / Desc. / Material', 'Valor Total', 'Status / Pagamento'],
    backup.invoices.map((inv) => {
      const hasMonthly = Number(inv.baseMonthly || 0) > 0;
      const hasMat = Number(inv.extraMaterialAmount || 0) > 0;
      const natureLabel =
        hasMonthly && hasMat
          ? 'Assinatura Pré-Paga + Material'
          : hasMat || inv.isAvulsoMaterial
            ? 'Parcelamento Material (Exigível)'
            : 'Assinatura Pré-Paga';
      return [
        `${inv.installmentNumber ? `${inv.installmentNumber}/${inv.totalInstallments || '?'}` : 'Avulso'}\nRef. ${inv.referenceMonth}`,
        natureLabel,
        `${inv.description}\n${inv.barcode || ''}`,
        formatDatePtBr(inv.dueDate),
        `Plano: ${formatCurrencyBRL(inv.baseMonthly)}\nDesc.: -${formatCurrencyBRL(inv.discountAmount ?? 0)}\nMat.: ${formatCurrencyBRL(inv.extraMaterialAmount)}`,
        formatCurrencyBRL(inv.totalAmount),
        `${inv.status}\n${formatDateTimePtBr(inv.paidAt)}`,
      ];
    }),
    'Nenhum boleto ou pagamento registrado.',
    7.0,
  );

  // 8. Notas de Materiais, Vínculo com Vistoria/Fotos/Assinatura e Extrato dos Cofres
  pdf.drawSectionHeader(
    '8. Notas de Materiais (Vínculo c/ Vistoria, Fotos e Assinatura) e Extrato dos Cofres',
    'Rastreabilidade integral de cada material cobrado/parcelado e movimentações dos cofres',
  );
  if (backup.materialExpenses.length > 0) {
    pdf.drawTable(
      [
        'Nota / Data',
        'Protocolo / Cômodo / Técnico',
        'Assinatura Cliente & Evidências (Antes/Depois)',
        'Itens & Decisão',
        'Valores / Restante',
      ],
      backup.materialExpenses.map((m) => {
        const linkedInsp = backup.inspections.find(
          (i) => i.id === m.inspectionId || i.materialExpenseId === m.id,
        );
        const linkedReq = backup.serviceRequests.find(
          (r) =>
            r.id === m.serviceRequestId ||
            (linkedInsp?.serviceRequestId && r.id === linkedInsp.serviceRequestId),
        );
        const linkedApt = backup.appointments.find(
          (a) =>
            a.id === m.appointmentId ||
            (linkedInsp?.appointmentId && a.id === linkedInsp.appointmentId) ||
            a.inspectionId === linkedInsp?.id,
        );
        const linkedNote = backup.employeeMaterialNotes.find(
          (n) => n.linkedExpenseId === m.id || n.inspectionId === linkedInsp?.id,
        );

        const protocolStr =
          [
            linkedReq ? `Chamado ${linkedReq.id}` : null,
            linkedInsp ? `Vistoria ${linkedInsp.protocol}` : null,
            linkedApt ? `Agenda ${linkedApt.protocol}` : null,
          ]
            .filter(Boolean)
            .join(' / ') || 'Sem protocolo vinculado';

        const roomNames =
          linkedInsp?.requestedRoomName ||
          linkedReq?.roomName ||
          linkedNote?.roomName ||
          (linkedInsp?.rooms && linkedInsp.rooms.length > 0
            ? linkedInsp.rooms.map((rm) => rm.name).join(', ')
            : 'Geral');

        const techName =
          m.employeeSignature?.signerName ||
          linkedInsp?.employeeSignature?.signerName ||
          linkedApt?.employeeSignature?.signerName ||
          linkedInsp?.assignedEmployeeNames?.join(', ') ||
          linkedApt?.assignedEmployeeNames?.join(', ') ||
          linkedNote?.employeeName ||
          'Não identificado';

        const clientSig = m.clientSignature || linkedInsp?.signature || linkedApt?.clientSignature;
        const clientSigStr = clientSig
          ? `Assinado por ${clientSig.signerName} em ${formatDateTimePtBr(clientSig.signedAt)}`
          : 'Sem assinatura digital registrada';

        let beforeCount = 0;
        let afterCount = 0;
        const uploadDates: string[] = [];
        for (const rm of linkedInsp?.rooms || []) {
          for (const bp of rm.beforePhotos || []) {
            beforeCount += 1;
            const ts = resolveUploadTs(bp, rm.photoUploadTimestamps?.[bp], tsMap);
            if (ts) uploadDates.push(`Antes: ${formatDateTimePtBr(ts)}`);
          }
          for (const ap of rm.afterPhotos || []) {
            afterCount += 1;
            const ts = resolveUploadTs(ap, rm.photoUploadTimestamps?.[ap], tsMap);
            if (ts) uploadDates.push(`Depois: ${formatDateTimePtBr(ts)}`);
          }
        }
        const hasBeforeAfter = beforeCount > 0 || afterCount > 0;
        const photoEvidenceStr = hasBeforeAfter
          ? `Fotos Antes/Depois anexadas: Sim (${beforeCount} Antes / ${afterCount} Depois)${uploadDates.length > 0 ? `\nUpload: ${uploadDates.slice(0, 3).join('; ')}` : ''}`
          : 'Fotos Antes/Depois anexadas: Não';

        return [
          `${m.receiptNumber || m.id}\n${formatDateTimePtBr(m.createdAt)}`,
          `Prot.: ${protocolStr}\nCômodo: ${roomNames}\nTécnico: ${techName}`,
          `Nota de Serviço: ${clientSigStr}\n${photoEvidenceStr}`,
          `${m.materialsUsed && m.materialsUsed.length > 0 ? m.materialsUsed.map((it) => `${it.quantity} ${it.unit} ${it.name}`).join(', ') : m.description}\nStatus: ${m.status || '—'}${m.adminDecisionSummary ? `\n${m.adminDecisionSummary}` : ''}`,
          `Total: ${formatCurrencyBRL(m.totalAmount)}\n1º Cofre: -${formatCurrencyBRL(m.clientVaultDeducted ?? m.cashbackDeducted)}\n2º Bônus: -${formatCurrencyBRL(m.bonusVaultDeducted ?? 0)}\nRestante: ${formatCurrencyBRL(m.remainingAmount)} (${m.installments}x)`,
        ];
      }),
      'Nenhuma despesa de material vinculada.',
      6.8,
    );
  } else {
    pdf.drawCompactEmptyNotice('Nenhuma nota fiscal ou parcelamento de material registrado.');
  }

  if (backup.employeeMaterialNotes.length > 0) {
    pdf.drawTable(
      ['Nota Almox.', 'Finalidade / Técnico / Cômodo', 'Status', 'Itens', 'Total / Data'],
      backup.employeeMaterialNotes.map((n) => [
        n.noteNumber,
        `${n.purpose}\nTécnico: ${n.employeeName}${n.roomName ? `\nCômodo: ${n.roomName}` : ''}`,
        n.status,
        n.items.map((it) => `${it.quantity} ${it.unit} × ${it.name}`).join('\n'),
        `${formatCurrencyBRL(n.totalAmount)}\n${formatDateTimePtBr(n.createdAt)}`,
      ]),
      'Nenhuma nota de material vinculada.',
      7.1,
    );
  }

  const vaultTxs = c.vaultTransactions || [];
  pdf.drawTable(
    ['Data', 'Cofre', 'Tipo', 'Descrição', 'Valor'],
    vaultTxs.map((tx) => [
      formatDateTimePtBr(tx.date),
      tx.vault === 'client' ? '1º Cofre Cliente' : '2º Cofre Bônus 50%',
      tx.type,
      tx.description,
      `${tx.amount >= 0 ? '+' : ''}${formatCurrencyBRL(tx.amount)}`,
    ]),
    'Nenhuma movimentação registrada nos cofres.',
    7.1,
  );

  // 9. Avaliações
  pdf.drawSectionHeader(
    `9. Avaliações e Retornos do Cliente (${backup.reviews.length})`,
    'Notas, comentários, respostas da empresa e réplicas registradas',
  );
  pdf.drawTable(
    ['Data', 'Tipo / Nota', 'Serviço / Cômodo', 'Técnico(s)', 'Comentário & Respostas'],
    backup.reviews.map((rev) => [
      formatDateTimePtBr(rev.createdAt),
      `${rev.type}\n${rev.rating}/5 ★`,
      `${rev.serviceName}\n(${rev.roomName || 'Geral'})`,
      (rev.assignedEmployeeNames || []).join(', ') || '—',
      [
        rev.comment,
        rev.companyReply ? `Empresa (${rev.companyReply.authorName}): ${rev.companyReply.message}` : '',
        rev.clientReply ? `Réplica Cliente: ${rev.clientReply.message}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    ]),
    'Nenhuma avaliação registrada.',
    7.2,
  );

  // 10. Auditoria de Comunicação, Evidências e Termo Final
  const commEvidences = c.communicationEvidences || [];
  pdf.drawSectionHeader(
    '10. Auditoria de Comunicação, Evidências e Termo Final',
    `Status do Encerramento: ${closureStatusLabel} · Evidências: ${commEvidences.length} · Notificações: ${backup.notifications.length}`,
  );

  pdf.drawKeyValueTable([
    ['Status do Encerramento', closureStatusLabel],
    [
      'Evidências de Atendimento Registradas',
      `${commEvidences.length} registro(s) com canal, resumo e comprovante da galeria/pasta`,
    ],
  ]);

  pdf.drawTable(
    ['Data / Hora', 'Canal', 'Arquivo / Print Anexo (Galeria + Upload)', 'Resumo da Manifestação'],
    commEvidences.map((ev) => {
      const up = resolveUploadTs(ev.attachmentRef, ev.attachmentUploadedAt, tsMap);
      const fileLabel = ev.attachmentName || (ev.attachmentRef ? 'Print/Arquivo anexado' : 'Sem anexo');
      return [
        formatDateTimePtBr(ev.occurredAt),
        ev.channel,
        ev.attachmentRef
          ? `${fileLabel}${up ? `\nUpload: ${formatDateTimePtBr(up)}` : ''}`
          : 'Sem anexo',
        `${ev.summary}${ev.recordedBy ? `\n(Reg. por ${ev.recordedBy})` : ''}`,
      ];
    }),
    'Nenhuma evidência de comunicação/atendimento registrada.',
    7.2,
  );

  const evidenceImages: Array<{ caption: string; image: PreparedPdfImage }> = [];
  for (const [idx, ev] of commEvidences.entries()) {
    if (ev.attachmentRef && resolvedImages.has(ev.attachmentRef)) {
      const up = resolveUploadTs(ev.attachmentRef, ev.attachmentUploadedAt, tsMap);
      evidenceImages.push({
        caption: `Evid. ${idx + 1} (${ev.channel})${up ? ` · Upload: ${formatDateTimePtBr(up)}` : ''}`,
        image: resolvedImages.get(ev.attachmentRef)!,
      });
    }
  }
  if (evidenceImages.length > 0) {
    pdf.drawImagesRow(evidenceImages.slice(0, 12), 45, 32);
  }

  pdf.drawTable(
    ['Data', 'Nível', 'Título', 'Mensagem'],
    backup.notifications.slice(0, 40).map((n) => [
      formatDateTimePtBr(n.createdAt),
      n.level,
      n.title,
      n.message,
    ]),
    'Nenhuma notificação registrada.',
    7.1,
  );

  // Quadro Resumo de Balanço de Encerramento antes do termo e assinaturas
  if (!isInteressadoSemDocs || openMaterialsTotalA > 0 || clientVaultVal > 0 || bonusVaultVal > 0) {
    pdf.drawClosingBalanceBox({
      openMaterialsTotal: openMaterialsTotalA,
      clientVaultBalance: clientVaultVal,
      bonusVaultBalance: bonusVaultVal,
      netBalance: netClosureBalance,
    });
  }

  pdf.drawNoteBox(
    'Termo Final de Encerramento, Conferência de Materiais e Preservação de Dados',
    `Declaramos para fins administrativos, financeiros e jurídicos que este dossiê consolida integralmente todos os registros armazenados no sistema Fabik Premium para o cliente ${c.name} (ID ${c.id}), com ingresso em ${formatDateTimePtBr(backup.entryDate)} e exportação/encerramento em ${formatDateTimePtBr(backup.exitDate)} sob o status "${closureStatusLabel}", emitido por ${backup.exportedBy}. Fica expressamente consignado que: (i) a assinatura mensal opera no modelo pré-pago, cessando os créditos e cobranças futuras após o cancelamento; (ii) eventuais parcelas de materiais descritas na Seção 8 referem-se a insumos aplicados no imóvel do cliente, os quais já foram devidamente conferidos e assinados digitalmente pelo cliente na conclusão do respectivo serviço, permanecendo exigíveis até a quitação integral; e (iii) aplica-se o encontro de contas pelo qual o saldo do 1º Cofre (Cliente) abate eventuais materiais em aberto, sendo o 2º Cofre (Bônus +50%) estornado/cancelado no encerramento ou inadimplência.`,
    true,
  );

  // Bloco Formal de Assinatura no Final da Última Página
  const docDisplay =
    c.cnpj || c.cpf || c.documentNumber
      ? `${c.documentType || (c.cnpj ? 'CNPJ' : 'CPF')}: ${c.cnpj || c.cpf || c.documentNumber}`
      : '';
  pdf.drawClosingDualSignatureBlock({
    clientName: c.name,
    clientDoc: docDisplay,
    closureStatusLabel,
    exportedAt: backup.exportedAt,
    isInteressadoOnly: isInteressadoSemDocs,
    adminSignature: c.dossierAdminSignature ?? null,
    clientSignature: c.dossierClientSignature ?? null,
    resolvedMap: resolvedImages,
  });

  const datePart = backup.exportedAt.slice(0, 10);
  const slug = sanitizeFileSlug(c.name);
  pdf.finalizeAndSave(
    `dossie-completo-cliente-${slug}-${datePart}.pdf`,
    backup.exportedBy,
    backup.exportedAt,
  );
}

export function generateStaffFullPdf(
  backup: StaffFullBackup,
  resolvedImages: Map<string, PreparedPdfImage> = new Map(),
): void {
  const u = backup.user;
  const roleLabel = backup.targetRole === 'admin' ? 'Administrador' : 'Funcionário';
  const roleSlug = backup.targetRole === 'admin' ? 'administrador' : 'colaborador';

  const pdf = new FabikPdfBuilder(
    `Dossiê Completo do ${roleLabel} — ${u.name}`,
    `Cadastro ID ${u.id} · ${u.specialty || (backup.targetRole === 'admin' ? 'Gestão Administrativa' : 'Equipe Técnica')}`,
    `DOSSIÊ ${roleLabel.toUpperCase()}`,
    u.name,
  );

  pdf.drawInfoBanner([
    { label: `${roleLabel.toUpperCase()}`, value: `${u.name} (${u.email})` },
    { label: 'DATA DE ENTRADA (CADASTRO)', value: formatDateTimePtBr(backup.entryDate) },
    { label: 'DATA DE SAÍDA / EXPORTAÇÃO', value: formatDateTimePtBr(backup.exitDate) },
    { label: 'EXPORTADO POR (ADMIN)', value: backup.exportedBy },
  ]);

  pdf.drawKpiGrid([
    {
      label: 'Vistorias Vinculadas',
      value: String(backup.summary.inspectionsCount),
    },
    {
      label: 'Agendamentos Totais',
      value: String(backup.summary.appointmentsCount),
      hint: `${backup.summary.scheduledAppointmentsCount} ativo(s) · ${backup.summary.cancelledAppointmentsCount} cancelado(s)`,
    },
    {
      label: 'Notas de Ferramentas',
      value: String(backup.summary.toolNotesCount),
      hint: formatCurrencyBRL(backup.summary.toolNotesTotalValue),
    },
    {
      label: 'Notas de Materiais',
      value: String(backup.summary.employeeMaterialNotesCount),
      hint: formatCurrencyBRL(backup.summary.employeeMaterialNotesTotalValue),
    },
  ]);

  pdf.drawSectionHeader(
    `1. Dados Cadastrais do ${roleLabel}`,
    'Identificação de acesso e vínculo na plataforma Fabik Premium',
  );
  pdf.drawKeyValueTable([
    ['ID do Cadastro', safeText(u.id)],
    ['Perfil / Função', roleLabel],
    ['Nome Completo', safeText(u.name)],
    [
      'Tipo de Pessoa',
      backup.targetRole === 'employee'
        ? safeText(u.personType || (u.documentType === 'CNPJ' ? 'PJ' : 'PF'))
        : '—',
    ],
    ['CPF', safeText(u.cpf || (u.documentType === 'CPF' ? u.documentNumber : null))],
    ['CNPJ', safeText(u.cnpj || (u.documentType === 'CNPJ' ? u.documentNumber : null))],
    ['Nome Fantasia (CNPJ)', safeText(u.companyFantasyName)],
    ['Razão Social / Empresa', safeText(u.companyName)],
    ['E-mail de Acesso', safeText(u.email)],
    ['WhatsApp', safeText(u.whatsapp)],
    [
      backup.targetRole === 'employee' ? 'Especialidade Técnica' : 'Unidade / Endereço',
      safeText(backup.targetRole === 'employee' ? u.specialty || u.address : u.address),
    ],
    [
      'Conferência de Identidade (Diretor 1)',
      u.identityVerifiedByDirector1Name
        ? `Conferida por ${u.identityVerifiedByDirector1Name}${u.identityVerifiedByDirector1At ? ` em ${formatDateTimePtBr(u.identityVerifiedByDirector1At)}` : ''}`
        : 'Não registrada',
    ],
    ['Data de Entrada (Cadastro)', formatDateTimePtBr(backup.entryDate)],
    ['Data de Saída (Exportação)', formatDateTimePtBr(backup.exitDate)],
  ]);

  const staffIdImages: Array<{ caption: string; image: PreparedPdfImage }> = [];
  if (u.idDocumentFront && resolvedImages.has(u.idDocumentFront)) {
    staffIdImages.push({
      caption: `Identidade (Frente)${u.idDocumentFrontUploadedAt ? ` · Upload: ${formatDateTimePtBr(u.idDocumentFrontUploadedAt)}` : ''}`,
      image: resolvedImages.get(u.idDocumentFront)!,
    });
  }
  if (u.idDocumentBack && resolvedImages.has(u.idDocumentBack)) {
    staffIdImages.push({
      caption: `Identidade (Verso)${u.idDocumentBackUploadedAt ? ` · Upload: ${formatDateTimePtBr(u.idDocumentBackUploadedAt)}` : ''}`,
      image: resolvedImages.get(u.idDocumentBack)!,
    });
  }
  if (staffIdImages.length > 0) {
    pdf.drawImagesRow(staffIdImages, 60, 38);
  }
  if (u.identityDirectorSignature) {
    pdf.drawSignaturesBlock(
      [
        {
          label: 'Conferência e Assinatura do Diretor Máximo 1',
          sig: u.identityDirectorSignature,
        },
      ],
      resolvedImages,
    );
  }

  pdf.drawSectionHeader(
    `2. Almoxarifado — Notas de Ferramentas (${backup.toolNotes.length})`,
    'Ferramentas retiradas, devolvidas, pendentes ou com cobrança definida',
  );
  pdf.drawTable(
    ['Nota / Data', 'Status', 'Itens / Patrimônio', 'Decisão Financeira', 'Valor'],
    backup.toolNotes.map((n) => [
      `${n.noteNumber}\n${formatDateTimePtBr(n.checkoutRequestedAt)}`,
      n.status,
      n.items.map((it) => `${it.quantity} ${it.unit} × ${it.name}${it.patrimonyCode ? ` [${it.patrimonyCode}]` : ''}`).join('\n'),
      `${n.financialDecision || 'pending_admin'}${n.financialDecisionNote ? `\n${n.financialDecisionNote}` : ''}`,
      formatCurrencyBRL(
        n.chargedAmount ??
          n.totalAmount ??
          n.items.reduce((acc, it) => acc + Number(it.quantity || 0) * Number(it.unitPrice || 0), 0),
      ),
    ]),
    'Nenhuma nota de ferramenta vinculada.',
    7.2,
  );

  pdf.drawSectionHeader(
    `3. Almoxarifado — Notas de Materiais (${backup.employeeMaterialNotes.length})`,
    'Retiradas, devoluções e compras de materiais registradas',
  );
  pdf.drawTable(
    ['Nota / Data', 'Finalidade / Cliente', 'Status', 'Itens', 'Decisão / Total'],
    backup.employeeMaterialNotes.map((n) => [
      `${n.noteNumber}\n${formatDateTimePtBr(n.createdAt)}`,
      `${n.purpose}${n.clientName ? `\nCliente: ${n.clientName}` : ''}`,
      n.status,
      n.items.map((it) => `${it.quantity} ${it.unit} × ${it.name}`).join('\n'),
      `${n.financialDecision || '—'}\n${formatCurrencyBRL(n.chargedAmount ?? n.totalAmount ?? 0)}`,
    ]),
    'Nenhuma nota de material vinculada.',
    7.2,
  );

  pdf.drawSectionHeader(
    `4. Vistorias Técnicas Vinculadas (${backup.inspections.length})`,
    'Vistorias atribuídas ou assinadas por este usuário',
  );
  pdf.drawTable(
    ['Protocolo', 'Categoria', 'Cliente', 'Endereço', 'Data', 'Status'],
    backup.inspections.map((i) => [
      i.protocol,
      i.category,
      i.clientName,
      i.clientAddress,
      `${formatDatePtBr(i.date)} ${i.scheduledTime || ''}`,
      i.status,
    ]),
    'Nenhuma vistoria vinculada.',
    7.2,
  );

  const activeOrDoneApts = backup.appointments.filter((a) => a.status !== 'Cancelado');
  const cancelledApts = backup.appointments.filter((a) => a.status === 'Cancelado');

  pdf.drawSectionHeader(
    `5. Agendamentos e Serviços (${activeOrDoneApts.length})`,
    'Atendimentos agendados, em andamento e concluídos',
  );
  pdf.drawTable(
    ['Protocolo / Tipo', 'Título', 'Cliente', 'Data / Hora', 'Status', 'Início / Conclusão'],
    activeOrDoneApts.map((a) => [
      `${a.protocol}\n${a.type}`,
      a.title,
      a.clientName,
      `${formatDatePtBr(a.date)} ${a.time}`,
      a.status,
      `Início: ${formatDateTimePtBr(a.startedAt)}\nFim: ${formatDateTimePtBr(a.completedAt)}`,
    ]),
    'Nenhum agendamento ativo ou concluído.',
    7.2,
  );

  pdf.drawSectionHeader(
    `6. Agendamentos e Serviços Cancelados (${cancelledApts.length})`,
    'Cancelamentos vinculados ao usuário com motivo e ocorrências',
  );
  pdf.drawTable(
    ['Protocolo / Tipo', 'Título / Cliente', 'Data Original', 'Data Cancelamento', 'Motivo / Ocorrências'],
    cancelledApts.map((a) => [
      `${a.protocol}\n${a.type}`,
      `${a.title}\n${a.clientName}`,
      `${formatDatePtBr(a.date)} ${a.time}`,
      formatDateTimePtBr(a.cancelledAt),
      [
        a.cancellationReason || 'Sem motivo informado',
        a.cancellationClientAbsent ? '[Cliente Ausente]' : '',
        a.cancellationEmployeeNoShow ? '[Técnico Não Compareceu]' : '',
      ]
        .filter(Boolean)
        .join(' '),
    ]),
    'Nenhum agendamento cancelado vinculado.',
    7.2,
  );

  if (backup.targetRole === 'admin') {
    pdf.drawSectionHeader(
      `7. Relatórios Administrativos Emitidos (${backup.adminReports.length})`,
      'Relatórios gerados por este administrador',
    );
    pdf.drawTable(
      ['Código', 'Título', 'Categoria', 'Emitido em', 'Registros'],
      backup.adminReports.map((r) => [
        r.code,
        r.title,
        r.category,
        formatDateTimePtBr(r.createdAt),
        String(r.rows.length),
      ]),
      'Nenhum relatório emitido.',
      7.2,
    );
  }

  pdf.drawSectionHeader(
    `Avaliações (${backup.reviews.length}) e Notificações (${backup.notifications.length})`,
    'Registros finais e termo de encerramento',
  );
  if (backup.reviews.length > 0) {
    pdf.drawTable(
      ['Data', 'Cliente', 'Serviço', 'Nota / Tipo', 'Comentário'],
      backup.reviews.map((rev) => [
        formatDateTimePtBr(rev.createdAt),
        rev.clientName,
        rev.serviceName,
        `${rev.rating}/5 ★ (${rev.type})`,
        rev.comment,
      ]),
      'Nenhuma avaliação vinculada.',
      7.2,
    );
  }

  pdf.drawTable(
    ['Data', 'Nível', 'Título', 'Mensagem'],
    backup.notifications.slice(0, 30).map((n) => [
      formatDateTimePtBr(n.createdAt),
      n.level,
      n.title,
      n.message,
    ]),
    'Nenhuma notificação registrada.',
    7.2,
  );

  pdf.drawNoteBox(
    'Termo de Encerramento e Preservação de Histórico',
    `Dossiê oficial exportado em PDF antes do cancelamento do cadastro de ${u.name} (${roleLabel}, ID ${u.id}). Ingresso em ${formatDateTimePtBr(backup.entryDate)}, saída/exportação em ${formatDateTimePtBr(backup.exitDate)}, emitido por ${backup.exportedBy}.`,
    true,
  );

  const datePart = backup.exportedAt.slice(0, 10);
  const slug = sanitizeFileSlug(u.name);
  pdf.finalizeAndSave(
    `dossie-completo-${roleSlug}-${slug}-${datePart}.pdf`,
    backup.exportedBy,
    backup.exportedAt,
  );
}

export async function downloadClientFullBackup(
  clientId: string,
): Promise<ClientFullBackup> {
  const backup = await apiFetch<ClientFullBackup>(
    `/api/admin/clients/${clientId}/export-backup`,
    { method: 'POST' },
  );
  const resolvedImages = await resolveBackupImageRefs(backup);
  generateClientFullPdf(backup, resolvedImages);
  return backup;
}

export async function downloadUserFullPdfBackup(
  user: UserPublic,
): Promise<AnyUserFullBackup> {
  const backup = await apiFetch<AnyUserFullBackup>(
    `/api/admin/users/${user.id}/export-backup`,
    { method: 'POST' },
  );
  if (user.role === 'client') {
    const clientBackup = backup as ClientFullBackup;
    const resolvedImages = await resolveBackupImageRefs(clientBackup);
    generateClientFullPdf(clientBackup, resolvedImages);
    return clientBackup;
  }
  const staffBackup = backup as StaffFullBackup;
  const resolvedImages = await resolveStaffBackupImageRefs(staffBackup);
  generateStaffFullPdf(staffBackup, resolvedImages);
  return staffBackup;
}

export async function downloadOwnClientFullPdfBackup(): Promise<ClientFullBackup> {
  const clientBackup = await apiFetch<ClientFullBackup>('/api/client/export-dossier', {
    method: 'POST',
  });
  const resolvedImages = await resolveBackupImageRefs(clientBackup);
  generateClientFullPdf(clientBackup, resolvedImages);
  return clientBackup;
}

export function downloadClientBackupJson(backup: AnyUserFullBackup): void {
  const datePart = backup.exportedAt.slice(0, 10);
  const name = 'client' in backup ? backup.client.name : backup.user.name;
  const slug = sanitizeFileSlug(name);
  triggerFileDownload(
    `backup-dados-${slug}-${datePart}.json`,
    JSON.stringify(backup, null, 2),
    'application/json;charset=utf-8',
  );
}

export async function downloadCancellationTermPdf(params: {
  user: UserPublic;
  closureStatus?: ClosureStatus;
  reason: string;
  acceptedConditions: string[];
  adminSignature: InspectionSignature;
  clientSignature?: InspectionSignature | null;
  adminName: string;
  cancelledAtIso?: string;
}): Promise<void> {
  const { user, closureStatus, reason, acceptedConditions, adminSignature, clientSignature, adminName } = params;
  const cancelledAtIso = params.cancelledAtIso || adminSignature.signedAt || new Date().toISOString();
  const isStaff = user.role === 'employee' || user.role === 'admin';
  const isDirectorTarget =
    user.role === 'admin' &&
    (user.adminLevel === 'master' || user.directorSlot === 1 || user.directorSlot === 2);
  const roleLabel =
    user.role === 'admin'
      ? isDirectorTarget
        ? user.directorSlot === 1
          ? 'Diretor Principal'
          : '2º Diretor'
        : user.areaName?.trim()
          ? `Gestor de Área (${user.areaName.trim()})`
          : 'Gestor de Área'
      : user.role === 'employee'
        ? 'Funcionário / Colaborador'
        : 'Cliente';
  const termTitle = isDirectorTarget
    ? `Termo de Cancelamento de Diretor — ${user.name}`
    : isStaff
      ? `Termo de Ciência de Demissão / Desligamento — ${user.name}`
      : `Termo de Ciência de Cancelamento de Cadastro — ${user.name}`;
  const resolvedClosureStatus =
    closureStatus || user.closureStatus || 'Encerrado com Assinatura';

  const pdf = new FabikPdfBuilder(
    termTitle,
    `ID ${user.id} · ${roleLabel} · ${resolvedClosureStatus}`,
    isDirectorTarget
      ? 'TERMO DE CANCELAMENTO DE DIRETOR'
      : isStaff
        ? 'TERMO DE DEMISSÃO'
        : 'TERMO DE CANCELAMENTO',
    user.name,
  );

  pdf.drawInfoBanner([
    { label: 'CADASTRO ENCERRADO', value: `${user.name} (${roleLabel})` },
    { label: 'STATUS DO ENCERRAMENTO', value: resolvedClosureStatus },
    { label: 'DATA DE ENTRADA (CADASTRO)', value: formatDateTimePtBr(user.createdAt) },
    { label: 'DATA DO ENCERRAMENTO', value: `${formatDateTimePtBr(cancelledAtIso)} · Admin: ${adminSignature.signerName || adminName}` },
  ]);

  pdf.drawSectionHeader(
    '1. Identificação do Cadastro Encerrado',
    'Dados cadastrais vinculados à conta encerrada',
  );
  pdf.drawKeyValueTable([
    ['ID do Cadastro', safeText(user.id)],
    ['Perfil', roleLabel],
    ['Status do Encerramento', resolvedClosureStatus],
    ['Nome Completo', safeText(user.name)],
    ['E-mail de Acesso', safeText(user.email)],
    ['WhatsApp', safeText(user.whatsapp)],
    ['Endereço', sanitizeAddressDisplay(user.address) || '—'],
    ['CPF / CNPJ', safeText(user.documentNumber || user.cpf || user.cnpj)],
    ['Nome Fantasia (CNPJ)', safeText(user.companyFantasyName)],
    ['Data de Entrada', formatDateTimePtBr(user.createdAt)],
    ['Data de Saída / Cancelamento', formatDateTimePtBr(cancelledAtIso)],
  ]);

  pdf.drawSectionHeader(
    isDirectorTarget
      ? '2. Motivo do Cancelamento do Diretor'
      : isStaff
        ? '2. Motivo da Demissão / Desligamento'
        : '2. Motivo do Cancelamento',
    'Justificativa e observações registradas pelo Administrador',
  );
  pdf.drawNoteBox(
    isDirectorTarget
      ? 'Motivo Registrado do Cancelamento do Diretor'
      : isStaff
        ? 'Motivo Registrado do Desligamento'
        : 'Motivo Registrado do Cancelamento',
    reason.trim() || '—',
    true,
  );

  pdf.drawSectionHeader(
    '3. Condições Obrigatórias Confirmadas Antes da Assinatura',
    'Itens verificados e declarados pelo Administrador responsável',
  );
  pdf.drawTable(
    ['Item', 'Condição Declarada e Confirmada'],
    acceptedConditions.map((cond, idx) => [`#${idx + 1}`, cond]),
    'Nenhuma condição informada.',
    8.2,
  );

  pdf.drawSectionHeader(
    '4. Declaração de Ciência e Assinatura Digital do Administrador',
    'Comprovação eletrônica de ciência para fins de auditoria e segurança',
  );
  pdf.drawNoteBox(
    'Declaração Formal',
    isDirectorTarget
      ? `Declaro, na qualidade de Diretor Principal (${adminSignature.signerName || adminName}), que assino formalmente o cancelamento dos dados e acessos de ${user.name} na vaga do 2º Diretor, preservando a aba fixa da diretoria para futuro preenchimento.`
      : isStaff
        ? `Declaro, na qualidade de Administrador responsável (${adminSignature.signerName || adminName}), que conferi os documentos em PDF, ferramentas/materiais e pendências, e que tenho plena ciência da demissão/desligamento de ${user.name}, com revogação definitiva do acesso ao sistema.`
        : `Declaro, na qualidade de Administrador responsável (${adminSignature.signerName || adminName}), que baixei o dossiê completo em PDF, conferi os registros financeiros, contratuais e operacionais, e que tenho plena ciência do cancelamento definitivo do cadastro e da conta de ${user.name}.`,
  );

  const resolvedMap = new Map<string, PreparedPdfImage>();
  for (const sigItem of [adminSignature, clientSignature]) {
    if (sigItem?.mode === 'draw' && sigItem.data) {
      const raw = await resolveMediaRefToDataUrl(sigItem.data);
      if (raw) {
        const prepared = await normalizeImageForPdf(raw);
        if (prepared) resolvedMap.set(sigItem.data, prepared);
      }
    }
  }

  const sigEntries: Array<{ label: string; sig?: InspectionSignature | null }> = [
    { label: 'Assinatura Digital do Administrador', sig: adminSignature },
  ];
  if (!isStaff) {
    sigEntries.push({
      label:
        resolvedClosureStatus === 'Encerrado por Decurso de Prazo - Sem Contestação após 5 dias' &&
        !clientSignature
          ? 'Cliente (Encerrado por Decurso de Prazo — Sem Assinatura/Contestação)'
          : 'Assinatura Digital do Cliente',
      sig: clientSignature ?? null,
    });
  }

  pdf.drawSignaturesBlock(sigEntries, resolvedMap);

  const datePart = cancelledAtIso.slice(0, 10);
  const slug = sanitizeFileSlug(user.name);
  pdf.finalizeAndSave(
    `termo-${isStaff ? 'demissao' : 'cancelamento'}-${slug}-${datePart}.pdf`,
    adminSignature.signerName || adminName,
    cancelledAtIso,
  );
}

