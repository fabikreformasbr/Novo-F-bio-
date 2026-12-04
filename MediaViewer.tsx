import React, { useEffect, useState } from 'react';
import { ImageOff, Loader2, Video, X } from 'lucide-react';
import {
  formatBytesCompact,
  getCachedMediaBlobUrl,
  getMediaBlobUrl,
  isIdbMediaRef,
  isMediaKnownMissing,
} from '../mediaStore';
import type { ServiceRequestMedia } from '../types';

export interface ResolvedMediaState {
  url: string;
  loading: boolean;
  error: boolean;
}

export function useResolvedMediaState(dataUrl?: string): ResolvedMediaState {
  const isIdb = Boolean(dataUrl && isIdbMediaRef(dataUrl));
  const syncCached = isIdb && dataUrl ? getCachedMediaBlobUrl(dataUrl) : null;
  const syncMissing = isIdb && dataUrl ? isMediaKnownMissing(dataUrl) : false;

  const [resolved, setResolved] = useState<{
    ref: string;
    url: string;
    error: boolean;
  } | null>(() => {
    if (!dataUrl || !isIdb) return null;
    if (syncCached) return { ref: dataUrl, url: syncCached, error: false };
    if (syncMissing) return { ref: dataUrl, url: '', error: true };
    return null;
  });

  useEffect(() => {
    if (!dataUrl || !isIdb) {
      return;
    }
    const immediate = getCachedMediaBlobUrl(dataUrl);
    if (immediate) {
      setResolved({ ref: dataUrl, url: immediate, error: false });
      return;
    }
    if (isMediaKnownMissing(dataUrl)) {
      setResolved({ ref: dataUrl, url: '', error: true });
      return;
    }
    let cancelled = false;
    void getMediaBlobUrl(dataUrl)
      .then((blobUrl) => {
        if (!cancelled) {
          setResolved({
            ref: dataUrl,
            url: blobUrl || '',
            error: !blobUrl,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResolved({ ref: dataUrl, url: '', error: true });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [dataUrl, isIdb]);

  if (!dataUrl) return { url: '', loading: false, error: false };
  if (!isIdb) return { url: dataUrl, loading: false, error: false };
  if (syncCached) return { url: syncCached, loading: false, error: false };
  if (syncMissing) return { url: '', loading: false, error: true };
  if (resolved?.ref === dataUrl) {
    return { url: resolved.url, loading: false, error: resolved.error };
  }
  return { url: '', loading: true, error: false };
}

export function useResolvedMediaUrl(dataUrl?: string): string {
  return useResolvedMediaState(dataUrl).url;
}

interface RequestMediaThumbProps {
  media: ServiceRequestMedia;
  onClick: () => void;
  sizeClass?: string;
  showSize?: boolean;
  borderClass?: string;
}

export const RequestMediaThumb: React.FC<RequestMediaThumbProps> = ({
  media,
  onClick,
  sizeClass = 'h-14 w-14',
  showSize = false,
  borderClass = 'border-[#E2E7E4] dark:border-[#262B29]',
}) => {
  const { url: resolvedUrl, loading, error } = useResolvedMediaState(media.dataUrl);
  const [imgFailed, setImgFailed] = useState(false);
  const sizeLabel = showSize ? formatBytesCompact(media.sizeBytes) : '';

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedUrl, media.dataUrl]);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative ${sizeClass} overflow-hidden rounded-lg border ${borderClass} bg-slate-900 cursor-pointer hover:ring-2 hover:ring-[#10B981]`}
      title={media.type === 'video' ? 'Reproduzir vídeo' : 'Ampliar foto'}
    >
      {loading ? (
        <span className="flex h-full w-full items-center justify-center text-white/80">
          <Loader2 className="h-4 w-4 animate-spin text-[#047857] dark:text-[#10B981]" />
        </span>
      ) : error || imgFailed || !resolvedUrl ? (
        <span className="flex h-full w-full flex-col items-center justify-center bg-slate-800 px-1 text-[9px] text-white/75">
          <ImageOff className="h-3.5 w-3.5 text-[#747E7A] dark:text-[#747E7A]" />
        </span>
      ) : media.type === 'video' ? (
        <>
          <video
            src={resolvedUrl}
            className="h-full w-full object-cover opacity-85"
            muted
            playsInline
            preload="metadata"
          />
          <span className="absolute inset-0 flex flex-col items-center justify-center bg-black/30 text-white px-1">
            <Video className="h-4 w-4 text-[#047857] dark:text-[#10B981]" />
            {sizeLabel && (
              <span className="mt-0.5 rounded bg-black/70 px-1 py-0.5 font-mono-num text-[9px] font-bold text-white leading-none">
                {sizeLabel}
              </span>
            )}
          </span>
        </>
      ) : (
        <img
          src={resolvedUrl}
          alt={media.name || 'Mídia anexada'}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      )}
    </button>
  );
};

interface RequestMediaLightboxProps {
  media: ServiceRequestMedia | null;
  onClose: () => void;
}

export const RequestMediaLightbox: React.FC<RequestMediaLightboxProps> = ({
  media,
  onClose,
}) => {
  const { url: resolvedUrl, loading, error } = useResolvedMediaState(media?.dataUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedUrl, media?.dataUrl]);

  if (!media) return null;

  const sizeLabel = formatBytesCompact(media.sizeBytes);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4"
      onClick={onClose}
    >
      <div
        className="relative flex flex-col items-center max-h-[90vh] max-w-[92vw]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute -right-2 -top-2 z-10 rounded-full bg-[#FFFFFF] dark:bg-[#1D2220] p-1.5 text-[#161918] dark:text-[#F8FAF9] shadow hover:bg-[#E2E7E4] dark:hover:bg-[#2D3331] cursor-pointer"
          aria-label="Fechar mídia"
        >
          <X className="h-4 w-4" />
        </button>

        {loading ? (
          <div className="flex h-48 w-64 flex-col items-center justify-center gap-2 rounded-xl bg-slate-900 text-xs text-white">
            <Loader2 className="h-6 w-6 animate-spin text-[#047857] dark:text-[#10B981]" />
            <span>Carregando mídia...</span>
          </div>
        ) : error || imgFailed || !resolvedUrl ? (
          <div className="flex h-48 w-64 flex-col items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-center text-xs text-white/85">
            <ImageOff className="h-6 w-6 text-[#747E7A] dark:text-[#747E7A]" />
            <span>Mídia indisponível neste dispositivo.</span>
          </div>
        ) : media.type === 'video' ? (
          <video
            src={resolvedUrl}
            controls
            autoPlay
            playsInline
            className="max-h-[82vh] max-w-[90vw] rounded-xl bg-black"
          />
        ) : (
          <img
            src={resolvedUrl}
            alt={media.name || 'Foto ampliada'}
            decoding="async"
            onError={() => setImgFailed(true)}
            className="max-h-[82vh] max-w-[90vw] rounded-xl object-contain"
          />
        )}

        {(media.name || sizeLabel) && (
          <p className="mt-2 rounded-md bg-black/70 px-3 py-1 text-xs text-white/90">
            {media.name || (media.type === 'video' ? 'Vídeo' : 'Foto')}
            {sizeLabel ? ` · ${sizeLabel}` : ''}
          </p>
        )}
      </div>
    </div>
  );
};
