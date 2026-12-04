import React, { useRef, useState } from 'react';
import { Check, Eraser, PenTool, Type } from 'lucide-react';
import { compressImageToDataUrl } from '../utils/imageCompressor';
import type { InspectionSignature } from '../types';

interface DigitalSignaturePadProps {
  defaultSignerName: string;
  declarationText: string;
  submitLabel: string;
  submitVariant?: 'danger' | 'primary';
  agreementErrorText?: string;
  submitting?: boolean;
  onCancel?: () => void;
  onConfirm: (signature: InspectionSignature) => void | Promise<void>;
}

export const DigitalSignaturePad: React.FC<DigitalSignaturePadProps> = ({
  defaultSignerName,
  declarationText,
  submitLabel,
  submitVariant = 'danger',
  agreementErrorText = 'Confirme o termo de declaração antes de assinar.',
  submitting = false,
  onCancel,
  onConfirm,
}) => {
  const [mode, setMode] = useState<'draw' | 'type'>('draw');
  const [typedName, setTypedName] = useState(defaultSignerName);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  const getCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startDraw = (clientX: number, clientY: number) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    isDrawingRef.current = true;
    const { x, y } = getCoords(clientX, clientY);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#161918';
  };

  const moveDraw = (clientX: number, clientY: number) => {
    if (!isDrawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(clientX, clientY);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasDrawn(true);
  };

  const endDraw = () => {
    isDrawingRef.current = false;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!agreed) {
      setLocalError(agreementErrorText);
      return;
    }

    let sigData = '';
    if (mode === 'draw') {
      if (!hasDrawn || !canvasRef.current) {
        setLocalError('Desenhe sua assinatura no quadro acima antes de confirmar.');
        return;
      }
      sigData = await compressImageToDataUrl(
        canvasRef.current.toDataURL('image/png'),
        { maxDimension: 600, quality: 0.75 },
      );
    } else {
      if (!typedName.trim() || typedName.trim().length < 3) {
        setLocalError('Digite seu nome completo para assinatura digital.');
        return;
      }
      sigData = typedName.trim();
    }

    await onConfirm({
      mode,
      data: sigData,
      signerName: mode === 'type' ? typedName.trim() : defaultSignerName,
      signedAt: new Date().toISOString(),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setMode('draw');
            setLocalError(null);
          }}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
            mode === 'draw'
              ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
              : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-white dark:bg-[#1D2220] text-[#232826] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
          }`}
        >
          <PenTool className={`h-3.5 w-3.5 ${mode === 'draw' ? 'text-[#161918]' : 'text-[#059669] dark:text-[#10B981]'}`} />
          Desenhar Assinatura
        </button>

        <button
          type="button"
          onClick={() => {
            setMode('type');
            setLocalError(null);
          }}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
            mode === 'type'
              ? 'bg-[#10B981] text-[#161918] border border-[#059669]'
              : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-white dark:bg-[#1D2220] text-[#232826] dark:text-[#D5DDD9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29]'
          }`}
        >
          <Type className={`h-3.5 w-3.5 ${mode === 'type' ? 'text-[#161918]' : 'text-[#059669] dark:text-[#10B981]'}`} />
          Digitar Nome Completo
        </button>
      </div>

      {mode === 'draw' ? (
        <div className="space-y-1.5">
          <div className="relative rounded-lg border-2 border-dashed border-[#D4DDD8] dark:border-[#10B981]/50 bg-[#F8FAF9] overflow-hidden">
            <canvas
              ref={canvasRef}
              width={460}
              height={140}
              className="w-full h-32 touch-none cursor-crosshair block"
              onMouseDown={(e) => startDraw(e.clientX, e.clientY)}
              onMouseMove={(e) => moveDraw(e.clientX, e.clientY)}
              onMouseUp={endDraw}
              onMouseLeave={endDraw}
              onTouchStart={(e) => {
                if (e.touches[0]) startDraw(e.touches[0].clientX, e.touches[0].clientY);
              }}
              onTouchMove={(e) => {
                if (e.touches[0]) moveDraw(e.touches[0].clientX, e.touches[0].clientY);
              }}
              onTouchEnd={endDraw}
            />
            {!hasDrawn && (
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-[#747E7A]">
                Assine aqui com o dedo ou mouse
              </span>
            )}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={clearCanvas}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#5C6561] dark:text-[#9CA6A1] hover:text-[#161918] dark:hover:text-[#F8FAF9] cursor-pointer"
            >
              <Eraser className="h-3.5 w-3.5" />
              Limpar assinatura
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <input
            type="text"
            value={typedName}
            onChange={(e) => setTypedName(e.target.value)}
            placeholder="Digite seu nome completo"
            className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-white dark:bg-[#1D2220] px-3 py-2 text-sm text-[#161918] dark:text-[#F8FAF9] focus:border-[#10B981] focus:outline-none"
          />
          <div className="rounded-lg border border-[#E2E7E4] dark:border-[#282E2B] bg-[#F8FAF9] dark:bg-[#262B29] px-4 py-3 text-center">
            <p className="font-serif italic text-xl text-[#161918] dark:text-[#F8FAF9]">
              {typedName.trim() || 'Prévia da assinatura'}
            </p>
          </div>
        </div>
      )}

      <label className="flex items-start gap-2 rounded-lg border border-[#E2E7E4] dark:border-[#282E2B] bg-[#F8FAF9] dark:bg-[#262B29] p-3 text-xs text-[#232826] dark:text-[#D5DDD9] cursor-pointer">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[#10B981]"
        />
        <span>{declarationText}</span>
      </label>

      {localError && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-300">
          {localError}
        </div>
      )}

      <div className="flex items-center justify-end gap-3 pt-1">
        {onCancel && (
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-4 py-2 text-sm font-medium text-[#232826] dark:text-[#D5DDD9] cursor-pointer"
          >
            Voltar
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-bold disabled:opacity-60 cursor-pointer ${
            submitVariant === 'danger'
              ? 'bg-red-600 hover:bg-red-700 text-white'
              : 'bg-[#10B981] hover:bg-[#059669] text-[#161918] hover:text-[#F8FAF9]'
          }`}
        >
          <Check className="h-4 w-4" />
          {submitting ? 'Processando...' : submitLabel}
        </button>
      </div>
    </form>
  );
};
