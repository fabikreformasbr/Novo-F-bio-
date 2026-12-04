import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FolderOpen,
  ImagePlus,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Square,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { compressImage } from '../utils/imageCompressor';

interface CapturedMediaItem {
  id: string;
  file: File;
  previewUrl: string;
  kind: 'photo' | 'video' | 'document';
  uploadedAt: string;
}

interface LiveCameraModalProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  allowVideo?: boolean;
  allowDocuments?: boolean;
  allowGallery?: boolean;
  maxCount?: number;
  onClose: () => void;
  onConfirm: (files: File[]) => void | Promise<void>;
}

function formatTimer(seconds: number): string {
  const m = String(Math.floor(seconds / 60)).padStart(2, '0');
  const s = String(seconds % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function formatUploadShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const LiveCameraModal: React.FC<LiveCameraModalProps> = ({
  open,
  title = 'Câmera ou Galeria — Enviar Foto',
  subtitle,
  allowVideo = false,
  allowDocuments = false,
  allowGallery = true,
  maxCount = 10,
  onClose,
  onConfirm,
}) => {
  const resolvedSubtitle =
    subtitle ??
    (allowGallery
      ? 'Tire uma foto na hora pela câmera ou selecione arquivos diretamente da galeria/álbum ou pastas do dispositivo. Data e hora do upload são registradas automaticamente.'
      : 'Tire uma foto na hora exclusivamente pela câmera ao vivo. Para comprovação presencial, não é permitido selecionar fotos do álbum/galeria.');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const capturedRef = useRef<CapturedMediaItem[]>([]);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [captureMode, setCaptureMode] = useState<'photo' | 'video'>('photo');
  const [loadingCamera, setLoadingCamera] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [captured, setCaptured] = useState<CapturedMediaItem[]>([]);
  const [processingGallery, setProcessingGallery] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    capturedRef.current = captured;
  }, [captured]);

  const stopStream = useCallback(() => {
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignora erro ao encerrar gravador
      }
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
    setRecordSeconds(0);

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setVideoReady(false);
  }, []);

  const clearCapturedPreviews = useCallback(() => {
    for (const item of capturedRef.current) {
      URL.revokeObjectURL(item.previewUrl);
    }
    capturedRef.current = [];
    setCaptured([]);
  }, []);

  const startCamera = useCallback(
    async (targetFacing: 'environment' | 'user', needAudio: boolean) => {
      stopStream();
      setCameraError(null);
      setLoadingCamera(true);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setLoadingCamera(false);
        setCameraError(
          'Câmera ao vivo indisponível neste navegador. Você pode escolher fotos diretamente da galeria ou pastas do dispositivo abaixo.',
        );
        return;
      }

      const tryConstraints = async (constraints: MediaStreamConstraints) => {
        return navigator.mediaDevices.getUserMedia(constraints);
      };

      try {
        let stream: MediaStream;
        try {
          stream = await tryConstraints({
            video: {
              facingMode: { ideal: targetFacing },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: needAudio,
          });
        } catch {
          try {
            stream = await tryConstraints({
              video: { facingMode: targetFacing },
              audio: false,
            });
          } catch {
            stream = await tryConstraints({ video: true, audio: false });
          }
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try {
            await videoRef.current.play();
          } catch {
            // AutoPlay já trata via atributo
          }
        }
      } catch {
        setCameraError(
          'Câmera não iniciada ou sem permissão. Você pode tentar novamente ou selecionar arquivos diretamente da galeria/álbum.',
        );
      } finally {
        setLoadingCamera(false);
      }
    },
    [stopStream],
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      clearCapturedPreviews();
      setCaptureMode('photo');
      setCameraError(null);
      return;
    }
    void startCamera(facingMode, allowVideo && captureMode === 'video');
    return () => {
      stopStream();
    };
  }, [open, facingMode, captureMode, allowVideo, startCamera, stopStream, clearCapturedPreviews]);

  if (!open) return null;

  const remainingSlots = Math.max(0, maxCount - captured.length);

  const acceptAttr = [
    'image/*',
    allowVideo ? 'video/*' : null,
    allowDocuments ? '.pdf,application/pdf' : null,
  ]
    .filter(Boolean)
    .join(',');

  const handleGallerySelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).slice(0, remainingSlots);
    e.target.value = '';
    if (files.length === 0) return;

    setProcessingGallery(true);
    try {
      const added: CapturedMediaItem[] = [];
      for (const rawFile of files) {
        const lower = (rawFile.name || '').toLowerCase();
        const isVideo =
          rawFile.type.startsWith('video/') ||
          /\.(mp4|mov|webm|mkv|avi|m4v|3gp)$/i.test(lower);
        const isPdf =
          rawFile.type === 'application/pdf' || /\.pdf$/i.test(lower);
        const isImage =
          rawFile.type.startsWith('image/') ||
          /\.(jpg|jpeg|png|webp|gif|heic|heif|bmp|avif)$/i.test(lower);

        const uploadedAt = new Date().toISOString();

        if (isVideo && allowVideo) {
          const previewUrl = URL.createObjectURL(rawFile);
          added.push({
            id: `gal-vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            file: rawFile,
            previewUrl,
            kind: 'video',
            uploadedAt,
          });
        } else if (isPdf && allowDocuments) {
          const previewUrl = URL.createObjectURL(rawFile);
          added.push({
            id: `gal-doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            file: rawFile,
            previewUrl,
            kind: 'document',
            uploadedAt,
          });
        } else if (isImage) {
          const compressed = await compressImage(rawFile);
          const mime = compressed.type || rawFile.type || 'image/jpeg';
          const safeFile = new File([compressed], rawFile.name || `galeria-${Date.now()}.webp`, {
            type: mime,
            lastModified: rawFile.lastModified || Date.now(),
          });
          const previewUrl = URL.createObjectURL(safeFile);
          added.push({
            id: `gal-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            file: safeFile,
            previewUrl,
            kind: 'photo',
            uploadedAt,
          });
        }
      }
      if (added.length > 0) {
        setCaptured((prev) => [...prev, ...added].slice(0, maxCount));
      }
    } finally {
      setProcessingGallery(false);
    }
  };

  const handleSnapPhoto = () => {
    if (!videoRef.current || !videoReady || remainingSlots <= 0) return;
    const video = videoRef.current;
    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 720;
    if (vw <= 0 || vh <= 0) return;

    const maxDim = 1280;
    const scale = Math.max(vw, vh) > maxDim ? maxDim / Math.max(vw, vh) : 1;
    const targetW = Math.max(1, Math.round(vw * scale));
    const targetH = Math.max(1, Math.round(vh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, targetW, targetH);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        void (async () => {
          const compressed = await compressImage(blob);
          const mime = compressed.type || 'image/webp';
          const ext = mime === 'image/webp' ? 'webp' : 'jpg';
          const fileName = `foto-camera-${Date.now()}.${ext}`;
          const file = new File([compressed], fileName, { type: mime });
          const previewUrl = URL.createObjectURL(file);
          setCaptured((prev) => [
            ...prev,
            {
              id: `cam-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              file,
              previewUrl,
              kind: 'photo',
              uploadedAt: new Date().toISOString(),
            },
          ]);
        })();
      },
      'image/jpeg',
      0.85,
    );
  };

  const handleStartVideo = () => {
    if (!streamRef.current || !videoReady || remainingSlots <= 0 || isRecording) return;
    if (typeof MediaRecorder === 'undefined') {
      setCameraError('Seu navegador não suporta gravação de vídeo ao vivo.');
      return;
    }

    setCameraError(null);
    recordedChunksRef.current = [];

    const preferredMimes = [
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4',
    ];
    const supportedMime = preferredMimes.find((m) => MediaRecorder.isTypeSupported(m));

    try {
      const recorder = supportedMime
        ? new MediaRecorder(streamRef.current, { mimeType: supportedMime })
        : new MediaRecorder(streamRef.current);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        if (timerIntervalRef.current !== null) {
          window.clearInterval(timerIntervalRef.current);
          timerIntervalRef.current = null;
        }
        setIsRecording(false);
        setRecordSeconds(0);

        const mime = recorder.mimeType || supportedMime || 'video/webm';
        const ext = mime.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        if (blob.size > 0) {
          const file = new File([blob], `video-camera-${Date.now()}.${ext}`, {
            type: mime,
          });
          const previewUrl = URL.createObjectURL(file);
          setCaptured((prev) => [
            ...prev,
            {
              id: `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              file,
              previewUrl,
              kind: 'video',
              uploadedAt: new Date().toISOString(),
            },
          ]);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setRecordSeconds(0);
      timerIntervalRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setCameraError('Não foi possível iniciar a gravação de vídeo ao vivo.');
    }
  };

  const handleStopVideo = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleRemoveCaptured = (id: string) => {
    setCaptured((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleConfirmAll = async () => {
    if (captured.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const files = captured.map((c) => c.file);
      await onConfirm(files);
      stopStream();
      clearCapturedPreviews();
      onClose();
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Erro ao salvar foto(s).');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = () => {
    stopStream();
    clearCapturedPreviews();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-3 sm:p-4">
      <div className="w-full max-w-xl rounded-2xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {allowGallery && (
          <input
            ref={galleryInputRef}
            type="file"
            multiple={maxCount > 1}
            accept={acceptAttr}
            onChange={(e) => void handleGallerySelect(e)}
            className="hidden"
          />
        )}

        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E7E4] dark:border-[#262B29] bg-[#161918] dark:bg-[#262B29] px-4 py-3 text-white">
          <div className="space-y-0.5">
            <h3 className="font-display text-base font-bold flex items-center gap-2">
              <Camera className="h-4 w-4 text-[#10B981]" />
              {title}
            </h3>
            <p className="text-[11px] text-emerald-100 flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981] shrink-0" />
              <span>{resolvedSubtitle}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="rounded-lg p-1 text-emerald-100 hover:bg-white/10 hover:text-white cursor-pointer"
            aria-label="Fechar modal de foto"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Seletor Foto vs Vídeo quando allowVideo=true */}
        {allowVideo && (
          <div className="flex items-center justify-center gap-2 border-b border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-4 py-2">
            <button
              type="button"
              disabled={isRecording}
              onClick={() => setCaptureMode('photo')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold cursor-pointer ${
                captureMode === 'photo'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                  : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
              }`}
            >
              <Camera className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
              Foto
            </button>
            <button
              type="button"
              disabled={isRecording}
              onClick={() => setCaptureMode('video')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold cursor-pointer ${
                captureMode === 'video'
                  ? 'bg-[#161918] dark:bg-[#262B29] text-white'
                  : 'border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331]'
              }`}
            >
              <Video className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
              Vídeo
            </button>
          </div>
        )}

        {/* Visor da Câmera ao Vivo + Botão Galeria/Álbum */}
        <div className="p-4 space-y-3 overflow-y-auto">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-slate-950 flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={() => setVideoReady(true)}
              onCanPlay={() => setVideoReady(true)}
              className="h-full w-full object-cover"
            />

            {loadingCamera && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/85 text-white text-xs">
                <Loader2 className="h-6 w-6 animate-spin text-[#047857] dark:text-[#10B981]" />
                <span>Abrindo câmera ao vivo...</span>
              </div>
            )}

            {cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/95 p-5 text-center text-white">
                <AlertTriangle className="h-8 w-8 text-[#047857] dark:text-[#10B981]" />
                <p className="text-xs leading-relaxed text-slate-200 max-w-sm">
                  {cameraError}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {allowGallery && (
                    <button
                      type="button"
                      disabled={remainingSlots <= 0 || processingGallery}
                      onClick={() => galleryInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] border border-[#10B981] px-4 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-50 cursor-pointer"
                    >
                      <ImagePlus className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                      Escolher da Galeria / Pastas
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void startCamera(facingMode, allowVideo && captureMode === 'video')
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2 text-xs font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] hover:bg-[#059669] cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Tentar Câmera Novamente
                  </button>
                </div>
              </div>
            )}

            {isRecording && (
              <div className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-mono-num font-bold text-white shadow">
                <span className="h-2 w-2 rounded-full bg-[#FFFFFF] dark:bg-[#1D2220] animate-pulse" />
                REC {formatTimer(recordSeconds)}
              </div>
            )}

            {!isRecording && !cameraError && (
              <button
                type="button"
                onClick={() =>
                  setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                }
                className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-lg bg-black/65 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-black/85 cursor-pointer"
                title="Alternar entre câmera traseira e frontal"
              >
                <RefreshCw className="h-3.5 w-3.5 text-[#047857] dark:text-[#10B981]" />
                {facingMode === 'environment' ? 'Câmera Traseira' : 'Câmera Frontal'}
              </button>
            )}
          </div>

          {/* Botões de Captura ao Vivo e Seleção pela Galeria / Álbum */}
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {captureMode === 'photo' ? (
              <button
                type="button"
                disabled={!videoReady || Boolean(cameraError) || remainingSlots <= 0}
                onClick={handleSnapPhoto}
                className="inline-flex items-center gap-2 rounded-xl bg-[#10B981] px-4 py-2.5 text-xs sm:text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] shadow-sm hover:bg-[#059669] disabled:opacity-50 cursor-pointer"
              >
                <Camera className="h-4 w-4" />
                {remainingSlots <= 0
                  ? `Limite de ${maxCount} atingido`
                  : captured.length > 0
                    ? 'Tirar Mais Uma Foto'
                    : 'Tirar Foto Agora'}
              </button>
            ) : isRecording ? (
              <button
                type="button"
                onClick={handleStopVideo}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-red-700 cursor-pointer"
              >
                <Square className="h-4 w-4 fill-current" />
                Parar Gravação ({formatTimer(recordSeconds)})
              </button>
            ) : (
              <button
                type="button"
                disabled={!videoReady || Boolean(cameraError) || remainingSlots <= 0}
                onClick={handleStartVideo}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                <Video className="h-4 w-4" />
                {remainingSlots <= 0
                  ? `Limite de ${maxCount} atingido`
                  : 'Gravar Vídeo Agora'}
              </button>
            )}

            {allowGallery && (
              <button
                type="button"
                disabled={remainingSlots <= 0 || processingGallery || isRecording}
                onClick={() => galleryInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border-2 border-[#161918] dark:border-[#10B981]/70 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-2 text-xs sm:text-sm font-bold text-[#161918] dark:text-[#F8FAF9] shadow-sm hover:bg-emerald-100 dark:hover:bg-emerald-900/40 disabled:opacity-50 cursor-pointer"
              >
                {processingGallery ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FolderOpen className="h-4 w-4 text-[#161918] dark:text-[#F8FAF9]" />
                )}
                {processingGallery ? 'Processando...' : 'Escolher da Galeria / Álbum'}
              </button>
            )}
          </div>

          {/* Miniaturas Capturadas ou Selecionadas da Galeria */}
          {captured.length > 0 && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 p-3 space-y-2">
              <p className="text-xs font-bold text-[#161918] dark:text-[#F8FAF9]">
                Arquivos prontos ({captured.length}
                {maxCount < 99 ? `/${maxCount}` : ''}) — Data/Hora do Upload registrada:
              </p>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {captured.map((item) => (
                  <div
                    key={item.id}
                    className="relative aspect-square overflow-hidden rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-black"
                  >
                    {item.kind === 'video' ? (
                      <video
                        src={item.previewUrl}
                        className="h-full w-full object-cover"
                        muted
                        playsInline
                      />
                    ) : item.kind === 'document' ? (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-[#EEF2F0] dark:bg-[#262B29] p-2 text-center text-[10px] font-semibold text-[#262B29] dark:text-[#D5DDD9]">
                        <FolderOpen className="h-5 w-5 text-[#161918] dark:text-[#F8FAF9] mb-1" />
                        <span className="line-clamp-2">{item.file.name}</span>
                      </div>
                    ) : (
                      <img
                        src={item.previewUrl}
                        alt={item.file.name || 'Arquivo anexado'}
                        className="h-full w-full object-cover"
                      />
                    )}
                    <span className="absolute bottom-0 inset-x-0 bg-black/70 px-1 py-0.5 text-[9px] text-white text-center font-mono-num">
                      {formatUploadShort(item.uploadedAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCaptured(item.id)}
                      className="absolute right-1 top-1 rounded-full bg-black/75 p-1 text-white hover:bg-red-600 cursor-pointer"
                      aria-label="Descartar arquivo"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="flex items-center justify-between gap-3 border-t border-[#E2E7E4] dark:border-[#262B29] bg-[#F8FAF9] dark:bg-[#262B29] px-4 py-3">
          <button
            type="button"
            disabled={submitting || isRecording}
            onClick={handleCancel}
            className="rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] bg-[#FFFFFF] dark:bg-[#1D2220] px-4 py-2 text-xs font-semibold text-[#262B29] dark:text-[#D5DDD9] hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] disabled:opacity-50 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={captured.length === 0 || submitting || isRecording || processingGallery}
            onClick={() => void handleConfirmAll()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#161918] dark:bg-[#262B29] px-4 py-2 text-xs font-bold text-white hover:bg-[#262B29] dark:hover:bg-[#353D3A] disabled:opacity-50 cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
            {submitting
              ? 'Salvando...'
              : captured.length === 0
                ? allowGallery
                  ? 'Tire foto ou escolha da galeria'
                  : 'Tire uma foto pela câmera'
                : `Usar ${captured.length} ${captured.length === 1 ? 'Arquivo' : 'Arquivos'}`}
          </button>
        </div>
      </div>
    </div>
  );
};
