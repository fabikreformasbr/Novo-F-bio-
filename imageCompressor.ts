export interface CompressImageOptions {
  maxDimension?: number;
  quality?: number;
}

const DEFAULT_MAX_DIMENSION = 1280;
const DEFAULT_QUALITY = 0.75;

const compressedMetaMap = new WeakMap<Blob, { maxDimension: number; quality: number }>();
let webpSupportedCache: boolean | null = null;

function isWebPSupported(): boolean {
  if (webpSupportedCache !== null) return webpSupportedCache;
  if (typeof document === 'undefined') {
    webpSupportedCache = false;
    return false;
  }
  try {
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    webpSupportedCache = probe.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    webpSupportedCache = false;
  }
  return webpSupportedCache;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header?.match(/data:([^;]+)/);
  const mime = mimeMatch?.[1] || 'image/png';
  const binary = atob(base64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Falha ao converter imagem comprimida.'));
    reader.readAsDataURL(blob);
  });
}

function canvasToCompressedBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => resolve(blob),
      mimeType,
      quality,
    );
  });
}

async function loadHtmlImage(src: string, timeoutMs = 8000): Promise<HTMLImageElement | null> {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    let settled = false;
    const finish = (res: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      resolve(res);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    image.src = src;
  });
}

export async function compressImage(
  input: File | Blob | string,
  options?: CompressImageOptions,
): Promise<Blob> {
  const maxDimension = options?.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const quality = options?.quality ?? DEFAULT_QUALITY;

  if (input instanceof Blob) {
    const meta = compressedMetaMap.get(input);
    if (meta && meta.maxDimension <= maxDimension && meta.quality <= quality) {
      return input;
    }
    if (input.type === 'image/svg+xml') {
      return input;
    }
  }

  const fallbackBlob = (): Blob =>
    input instanceof Blob ? input : dataUrlToBlob(input);

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return fallbackBlob();
  }

  let objectUrl: string | null = null;
  let bitmap: ImageBitmap | null = null;
  try {
    let sourceDrawable: CanvasImageSource | null = null;
    let targetW = 0;
    let targetH = 0;

    // Fast path: off-thread hardware decode/downscale via createImageBitmap for Blobs/Files
    if (input instanceof Blob && typeof createImageBitmap === 'function') {
      try {
        const probeBitmap = await createImageBitmap(input);
        const origW = probeBitmap.width;
        const origH = probeBitmap.height;
        if (origW > 0 && origH > 0) {
          const maxSide = Math.max(origW, origH);
          const scale = maxSide > maxDimension ? maxDimension / maxSide : 1;
          targetW = Math.max(1, Math.round(origW * scale));
          targetH = Math.max(1, Math.round(origH * scale));
          if (scale < 1) {
            try {
              const resized = await createImageBitmap(input, {
                resizeWidth: targetW,
                resizeHeight: targetH,
                resizeQuality: 'medium',
              });
              probeBitmap.close();
              bitmap = resized;
            } catch {
              bitmap = probeBitmap;
            }
          } else {
            bitmap = probeBitmap;
          }
          sourceDrawable = bitmap;
        } else {
          probeBitmap.close();
        }
      } catch {
        bitmap = null;
        sourceDrawable = null;
      }
    }

    if (!sourceDrawable) {
      const src =
        typeof input === 'string'
          ? input
          : (objectUrl = URL.createObjectURL(input));
      const img = await loadHtmlImage(src);
      if (!img) {
        return fallbackBlob();
      }
      const origW = img.naturalWidth || img.width;
      const origH = img.naturalHeight || img.height;
      if (origW <= 0 || origH <= 0) {
        return fallbackBlob();
      }
      const maxSide = Math.max(origW, origH);
      const scale = maxSide > maxDimension ? maxDimension / maxSide : 1;
      targetW = Math.max(1, Math.round(origW * scale));
      targetH = Math.max(1, Math.round(origH * scale));
      sourceDrawable = img;
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return fallbackBlob();
    }

    const preferWebP = isWebPSupported();
    const targetMime = preferWebP ? 'image/webp' : 'image/jpeg';

    if (targetMime === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(sourceDrawable, 0, 0, targetW, targetH);

    let outBlob = await canvasToCompressedBlob(canvas, targetMime, quality);

    if (targetMime === 'image/webp' && (!outBlob || outBlob.type !== 'image/webp')) {
      const jpegCanvas = document.createElement('canvas');
      jpegCanvas.width = targetW;
      jpegCanvas.height = targetH;
      const jpegCtx = jpegCanvas.getContext('2d');
      if (jpegCtx) {
        jpegCtx.fillStyle = '#FFFFFF';
        jpegCtx.fillRect(0, 0, targetW, targetH);
        jpegCtx.drawImage(sourceDrawable, 0, 0, targetW, targetH);
        outBlob = await canvasToCompressedBlob(jpegCanvas, 'image/jpeg', quality);
      }
    }

    const finalBlob = outBlob || fallbackBlob();
    compressedMetaMap.set(finalBlob, { maxDimension, quality });
    return finalBlob;
  } catch {
    return fallbackBlob();
  } finally {
    if (bitmap) {
      try {
        bitmap.close();
      } catch {
        // Ignore
      }
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export async function compressImageToDataUrl(
  input: File | Blob | string,
  options?: CompressImageOptions,
): Promise<string> {
  const compressed = await compressImage(input, options);
  const dataUrl = await blobToDataUrl(compressed);
  if (!dataUrl && typeof input === 'string') {
    return input;
  }
  return dataUrl;
}

export async function compressImageToFile(
  file: File,
  options?: CompressImageOptions,
): Promise<File> {
  const compressed = await compressImage(file, options);
  const mime = compressed.type || 'image/webp';
  const ext = mime === 'image/webp' ? 'webp' : mime === 'image/jpeg' ? 'jpg' : 'png';
  const baseName = file.name ? file.name.replace(/\.[^.]+$/, '') : `image-${Date.now()}`;
  const outFile = new File([compressed], `${baseName}.${ext}`, { type: mime });
  const meta = compressedMetaMap.get(compressed);
  if (meta) {
    compressedMetaMap.set(outFile, meta);
  }
  return outFile;
}
