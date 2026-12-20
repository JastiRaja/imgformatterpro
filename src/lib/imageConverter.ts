import type {
  BackgroundMode,
  ImageEditConfig,
  WatermarkMode,
  WatermarkPosition,
} from '@/types';

export type OutputFormat = 'png' | 'jpeg' | 'webp' | 'bmp' | 'ico' | 'svg' | 'avif';

export interface FormatOption {
  value: OutputFormat;
  label: string;
  ext: string;
  mime: string;
}

export const FORMAT_OPTIONS: FormatOption[] = [
  { value: 'png', label: 'PNG', ext: 'png', mime: 'image/png' },
  { value: 'jpeg', label: 'JPEG', ext: 'jpg', mime: 'image/jpeg' },
  { value: 'webp', label: 'WebP', ext: 'webp', mime: 'image/webp' },
  { value: 'bmp', label: 'BMP', ext: 'bmp', mime: 'image/bmp' },
  { value: 'ico', label: 'ICO', ext: 'ico', mime: 'image/x-icon' },
  { value: 'svg', label: 'SVG', ext: 'svg', mime: 'image/svg+xml' },
  { value: 'avif', label: 'AVIF', ext: 'avif', mime: 'image/avif' },
];

export const ACCEPTED_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/bmp',
  'image/x-icon',
  'image/vnd.microsoft.icon',
  'image/svg+xml',
  'image/avif',
];

export interface ConvertResult {
  blob: Blob;
  width: number;
  height: number;
  outputSize: number;
  outputName: string;
  outputMime: string;
}

export interface ConvertOptions {
  format: OutputFormat;
  quality: number;
  scale: number;
  resizeMode?: 'scale' | 'dimensions';
  customWidth?: number;
  customHeight?: number;
  mode?: 'manual' | 'target_size';
  targetSizeKb?: number;
  minSizeKb?: number;
  matteColor?: string;
  watermarkMode?: WatermarkMode;
  watermarkText?: string;
  watermarkOpacity?: number;
  watermarkColor?: string;
  watermarkPosition?: WatermarkPosition;
  watermarkSize?: number;
  watermarkImageUrl?: string;
  cornerRadius?: number;
  backgroundMode?: BackgroundMode;
  backgroundColor?: string;
  backgroundColorEnd?: string;
  editConfig?: ImageEditConfig;
}

export const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export const getMimeType = (file: File): string => {
  if (file.type) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const extMap: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    bmp: 'image/bmp',
    ico: 'image/x-icon',
    svg: 'image/svg+xml',
    avif: 'image/avif',
  };
  return extMap[ext] ?? 'image/png';
};

const loadImageElement = (file: File): Promise<HTMLImageElement> => {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not load image: ${file.name}`));
    };
    img.src = url;
  });
};

/**
 * Encode raw ImageData into an authentic 24-bit uncompressed BMP Blob.
 */
const encodeBmpBlob = (canvas: HTMLCanvasElement): Blob => {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not get canvas context for BMP encoding');
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { width, height, data } = imgData;

  const rowSize = Math.floor((24 * width + 31) / 32) * 4;
  const pixelArraySize = rowSize * height;
  const fileSize = 54 + pixelArraySize;

  const buffer = new ArrayBuffer(fileSize);
  const view = new DataView(buffer);

  // Bitmap File Header (14 bytes)
  view.setUint16(0, 0x424d, false); // "BM" magic number
  view.setUint32(2, fileSize, true); // Total file size
  view.setUint32(6, 0, true); // Reserved
  view.setUint32(10, 54, true); // Offset to pixel data

  // DIB Header (BITMAPINFOHEADER - 40 bytes)
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true); // positive = bottom-to-top
  view.setUint16(26, 1, true); // 1 color plane
  view.setUint16(28, 24, true); // 24 bits per pixel (BGR)
  view.setUint32(30, 0, true); // BI_RGB (uncompressed)
  view.setUint32(34, pixelArraySize, true);
  view.setInt32(38, 2835, true); // Horizontal resolution (72 DPI)
  view.setInt32(42, 2835, true); // Vertical resolution (72 DPI)
  view.setUint32(46, 0, true); // Number of colors
  view.setUint32(50, 0, true); // Important colors

  // Pixel data: BMP stores pixels bottom-to-top, BGR format
  let offset = 54;
  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      view.setUint8(offset++, b);
      view.setUint8(offset++, g);
      view.setUint8(offset++, r);
    }
    const padding = rowSize - width * 3;
    for (let p = 0; p < padding; p++) {
      view.setUint8(offset++, 0);
    }
  }

  return new Blob([buffer], { type: 'image/bmp' });
};

/**
 * Encode canvas into an authentic Windows Icon (.ico) file using 32-bit DIB format (BGRA).
 * This format is 100% compatible with Windows Photo Viewer, Microsoft Paint,
 * Windows Explorer thumbnails, macOS Preview, and all web browsers.
 */
const encodeIcoBlob = (canvas: HTMLCanvasElement): Blob => {
  // Windows ICO format specification strictly limits dimensions to a maximum of 256x256 pixels.
  let icoCanvas = canvas;
  if (canvas.width > 256 || canvas.height > 256) {
    const scale = Math.min(256 / canvas.width, 256 / canvas.height);
    const targetW = Math.max(16, Math.round(canvas.width * scale));
    const targetH = Math.max(16, Math.round(canvas.height * scale));

    icoCanvas = document.createElement('canvas');
    icoCanvas.width = targetW;
    icoCanvas.height = targetH;
    const ctx = icoCanvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(canvas, 0, 0, targetW, targetH);
    }
  }

  const width = icoCanvas.width;
  const height = icoCanvas.height;
  const ctx = icoCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Failed to get 2D context for ICO encoding');

  const imgData = ctx.getImageData(0, 0, width, height);
  const { data } = imgData;

  const headerSize = 6;
  const dirEntrySize = 16;
  const dibHeaderSize = 40;
  const bpp = 32;
  const rowSize = width * 4;
  const pixelArraySize = rowSize * height;
  const maskRowSize = Math.floor((width + 31) / 32) * 4;
  const maskArraySize = maskRowSize * height;
  const imageResourceSize = dibHeaderSize + pixelArraySize + maskArraySize;
  const totalFileSize = headerSize + dirEntrySize + imageResourceSize;

  const buffer = new ArrayBuffer(totalFileSize);
  const view = new DataView(buffer);

  // ICONDIR header
  view.setUint16(0, 0, true); // Reserved (must be 0)
  view.setUint16(2, 1, true); // Resource Type (1 = ICO)
  view.setUint16(4, 1, true); // Image count (1 image entry)

  // ICONDIRENTRY (16 bytes)
  // In ICO spec: 0 specifies 256 pixels
  view.setUint8(6, width >= 256 ? 0 : width);
  view.setUint8(7, height >= 256 ? 0 : height);
  view.setUint8(8, 0); // Palette color count (0 = no palette)
  view.setUint8(9, 0); // Reserved
  view.setUint16(10, 1, true); // Color planes (1)
  view.setUint16(12, bpp, true); // Bits per pixel (32-bit RGBA)
  view.setUint32(14, imageResourceSize, true); // Resource size in bytes
  view.setUint32(18, headerSize + dirEntrySize, true); // Offset of resource data (22)

  // BITMAPINFOHEADER (DIB Header - 40 bytes)
  const offset = 22;
  view.setUint32(offset, 40, true); // biSize
  view.setInt32(offset + 4, width, true); // biWidth
  view.setInt32(offset + 8, height * 2, true); // biHeight MUST be height * 2 in ICO DIBs
  view.setUint16(offset + 12, 1, true); // biPlanes
  view.setUint16(offset + 14, bpp, true); // biBitCount (32)
  view.setUint32(offset + 16, 0, true); // biCompression (0 = BI_RGB)
  view.setUint32(offset + 20, pixelArraySize + maskArraySize, true); // biSizeImage
  view.setInt32(offset + 24, 0, true); // biXPelsPerMeter
  view.setInt32(offset + 28, 0, true); // biYPelsPerMeter
  view.setUint32(offset + 32, 0, true); // biClrUsed
  view.setUint32(offset + 36, 0, true); // biClrImportant

  // Pixel data: DIB stores pixels bottom-to-top, BGRA format
  let writeOffset = 22 + dibHeaderSize;
  const uint8 = new Uint8Array(buffer);

  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      const srcIdx = (y * width + x) * 4;
      const r = data[srcIdx];
      const g = data[srcIdx + 1];
      const b = data[srcIdx + 2];
      const a = data[srcIdx + 3];

      uint8[writeOffset++] = b;
      uint8[writeOffset++] = g;
      uint8[writeOffset++] = r;
      uint8[writeOffset++] = a;
    }
  }

  // 1-bit AND mask (all 0s because 32-bit alpha channel defines transparency)
  for (let i = 0; i < maskArraySize; i++) {
    uint8[writeOffset++] = 0;
  }

  return new Blob([buffer], { type: 'image/x-icon' });
};

/**
 * Encode canvas into an SVG container with high-res embedded raster image.
 */
const encodeSvgBlob = (canvas: HTMLCanvasElement): Blob => {
  const dataUrl = canvas.toDataURL('image/png');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}">
  <image width="${canvas.width}" height="${canvas.height}" href="${dataUrl}" />
</svg>`;
  return new Blob([svg], { type: 'image/svg+xml' });
};

const canvasToBlob = (
  canvas: HTMLCanvasElement,
  format: OutputFormat,
  quality: number
): Promise<Blob> => {
  if (format === 'bmp') {
    return Promise.resolve(encodeBmpBlob(canvas));
  }
  if (format === 'ico') {
    return Promise.resolve(encodeIcoBlob(canvas));
  }
  if (format === 'svg') {
    return Promise.resolve(encodeSvgBlob(canvas));
  }

  const mime =
    format === 'png'
      ? 'image/png'
      : format === 'jpeg'
      ? 'image/jpeg'
      : format === 'webp'
      ? 'image/webp'
      : 'image/avif';

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Conversion failed for ${format.toUpperCase()}.`));
      },
      mime,
      format === 'png' ? undefined : quality / 100
    );
  });
};

/**
 * Load an optional image URL (e.g., custom watermark logo).
 */
const loadOptionalImage = (url?: string): Promise<HTMLImageElement | null> => {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
};

/**
 * Apply rotate, flip, and crop edits onto an intermediate canvas.
 */
const applyEditsToSource = (
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  editConfig?: ImageEditConfig
): { source: CanvasImageSource; width: number; height: number } => {
  if (!editConfig) return { source, width: srcW, height: srcH };
  const { rotate, flipH, flipV, crop } = editConfig;
  const hasTransform = rotate !== 0 || flipH || flipV;
  const hasCrop =
    crop &&
    (crop.x > 0.001 ||
      crop.y > 0.001 ||
      crop.width < 0.999 ||
      crop.height < 0.999);

  if (!hasTransform && !hasCrop) {
    return { source, width: srcW, height: srcH };
  }

  // Step 1: Apply rotation & flips
  const isRotated90 = rotate === 90 || rotate === 270;
  const rotW = isRotated90 ? srcH : srcW;
  const rotH = isRotated90 ? srcW : srcH;

  const rotCanvas = document.createElement('canvas');
  rotCanvas.width = rotW;
  rotCanvas.height = rotH;
  const rotCtx = rotCanvas.getContext('2d', { colorSpace: 'srgb' });
  if (!rotCtx) return { source, width: srcW, height: srcH };

  rotCtx.save();
  rotCtx.translate(rotW / 2, rotH / 2);
  if (rotate !== 0) rotCtx.rotate((rotate * Math.PI) / 180);
  rotCtx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  rotCtx.drawImage(source, -srcW / 2, -srcH / 2, srcW, srcH);
  rotCtx.restore();

  if (!hasCrop || !crop) {
    return { source: rotCanvas, width: rotW, height: rotH };
  }

  // Step 2: Apply normalized crop
  const cx = Math.max(0, Math.round(crop.x * rotW));
  const cy = Math.max(0, Math.round(crop.y * rotH));
  const cw = Math.max(1, Math.min(rotW - cx, Math.round(crop.width * rotW)));
  const ch = Math.max(1, Math.min(rotH - cy, Math.round(crop.height * rotH)));

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = cw;
  cropCanvas.height = ch;
  const cropCtx = cropCanvas.getContext('2d', { colorSpace: 'srgb' });
  if (!cropCtx) return { source: rotCanvas, width: rotW, height: rotH };

  cropCtx.drawImage(rotCanvas, cx, cy, cw, ch, 0, 0, cw, ch);
  return { source: cropCanvas, width: cw, height: ch };
};

/**
 * Draw custom text or image watermark on the canvas before encoding.
 */
const applyWatermark = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options?: ConvertOptions,
  watermarkImg?: HTMLImageElement | null
) => {
  if (!options) return;
  const mode = options.watermarkMode ?? (options.watermarkText ? 'text' : 'none');
  if (mode === 'none') return;

  const opacity = options.watermarkOpacity ?? 0.5;
  const position = options.watermarkPosition ?? 'bottom-right';
  const sizePct = options.watermarkSize ?? 20;

  if (mode === 'image' && watermarkImg) {
    ctx.save();
    ctx.globalAlpha = opacity;
    const targetW = Math.max(16, Math.round(width * (sizePct / 100)));
    const aspect = watermarkImg.naturalHeight / Math.max(1, watermarkImg.naturalWidth);
    const targetH = Math.max(16, Math.round(targetW * aspect));
    const pad = Math.max(10, Math.round(Math.min(width, height) * 0.03));

    if (position === 'tile') {
      const gapX = targetW + pad * 2;
      const gapY = targetH + pad * 2;
      for (let y = pad; y < height; y += gapY) {
        for (let x = pad; x < width; x += gapX) {
          ctx.drawImage(watermarkImg, x, y, targetW, targetH);
        }
      }
    } else {
      let x = width - targetW - pad;
      let y = height - targetH - pad;
      if (position === 'bottom-left') {
        x = pad;
        y = height - targetH - pad;
      } else if (position === 'top-right') {
        x = width - targetW - pad;
        y = pad;
      } else if (position === 'top-left') {
        x = pad;
        y = pad;
      } else if (position === 'center') {
        x = Math.round((width - targetW) / 2);
        y = Math.round((height - targetH) / 2);
      }
      ctx.drawImage(watermarkImg, x, y, targetW, targetH);
    }
    ctx.restore();
    return;
  }

  const text = options.watermarkText;
  if (mode === 'text' && text && text.trim()) {
    ctx.save();
    ctx.globalAlpha = opacity;
    const fontSize = Math.max(14, Math.round(width * (sizePct / 400)));
    ctx.font = `600 ${fontSize}px sans-serif`;
    ctx.fillStyle = options.watermarkColor || '#ffffff';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.lineWidth = Math.max(1.5, Math.round(fontSize * 0.08));
    const pad = Math.max(12, Math.round(fontSize * 0.8));
    const metrics = ctx.measureText(text);
    const textW = metrics.width;

    if (position === 'tile') {
      const stepX = Math.max(textW + pad * 2.5, fontSize * 5);
      const stepY = Math.max(fontSize * 3.5, pad * 3);
      ctx.translate(width / 2, height / 2);
      ctx.rotate(-Math.PI / 6);
      for (let y = -height; y < height; y += stepY) {
        for (let x = -width; x < width; x += stepX) {
          ctx.strokeText(text, x, y);
          ctx.fillText(text, x, y);
        }
      }
    } else {
      let x = width - textW - pad;
      let y = height - pad;
      if (position === 'bottom-left') {
        x = pad;
        y = height - pad;
      } else if (position === 'top-right') {
        x = width - textW - pad;
        y = pad + fontSize;
      } else if (position === 'top-left') {
        x = pad;
        y = pad + fontSize;
      } else if (position === 'center') {
        x = Math.round((width - textW) / 2);
        y = Math.round((height + fontSize * 0.7) / 2);
      }
      ctx.strokeText(text, x, y);
      ctx.fillText(text, x, y);
    }
    ctx.restore();
  }
};

/**
 * Draw a rounded rectangle path for corner clipping.
 */
const clipRoundedRect = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  radiusPct: number
) => {
  const maxR = Math.min(w, h) / 2;
  const r = Math.min(maxR, Math.max(0, maxR * (radiusPct / 50)));
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(w - r, 0);
  ctx.quadraticCurveTo(w, 0, w, r);
  ctx.lineTo(w, h - r);
  ctx.quadraticCurveTo(w, h, w - r, h);
  ctx.lineTo(r, h);
  ctx.quadraticCurveTo(0, h, 0, h - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.closePath();
  ctx.clip();
};

/**
 * Render an image/canvas onto a target size using progressive step-down scaling
 * and bicubic high-quality interpolation to avoid aliasing and blurriness.
 */
const renderHighQualityCanvas = (
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  dstWidth: number,
  dstHeight: number,
  format: OutputFormat,
  options?: ConvertOptions,
  watermarkImg?: HTMLImageElement | null
): HTMLCanvasElement => {
  let curWidth = srcWidth;
  let curHeight = srcHeight;
  let curSource: CanvasImageSource = source;

  // Progressive step-down scaling: halving incrementally avoids moiré & aliasing artifacts
  while (curWidth * 0.5 > dstWidth && curHeight * 0.5 > dstHeight) {
    const nextWidth = Math.max(dstWidth, Math.round(curWidth * 0.5));
    const nextHeight = Math.max(dstHeight, Math.round(curHeight * 0.5));

    const stepCanvas = document.createElement('canvas');
    stepCanvas.width = nextWidth;
    stepCanvas.height = nextHeight;
    const stepCtx = stepCanvas.getContext('2d', { colorSpace: 'srgb' });
    if (stepCtx) {
      stepCtx.imageSmoothingEnabled = true;
      stepCtx.imageSmoothingQuality = 'high';
      stepCtx.drawImage(curSource, 0, 0, nextWidth, nextHeight);
      curSource = stepCanvas;
    }

    curWidth = nextWidth;
    curHeight = nextHeight;
  }

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = dstWidth;
  finalCanvas.height = dstHeight;
  const finalCtx = finalCanvas.getContext('2d', { colorSpace: 'srgb' });
  if (!finalCtx) throw new Error('Canvas context unavailable.');

  finalCtx.imageSmoothingEnabled = true;
  finalCtx.imageSmoothingQuality = 'high';

  const bgMode = options?.backgroundMode ?? 'transparent';
  const radiusPct = options?.cornerRadius ?? 0;

  // For JPEG/BMP without alpha support, fill matte color underneath everything
  if (format === 'jpeg' || format === 'bmp') {
    finalCtx.fillStyle = options?.matteColor || '#ffffff';
    finalCtx.fillRect(0, 0, dstWidth, dstHeight);
  }

  finalCtx.save();
  if (radiusPct > 0) {
    clipRoundedRect(finalCtx, dstWidth, dstHeight, radiusPct);
  }

  // Optional custom background fill (solid or gradient)
  if (bgMode === 'solid') {
    finalCtx.fillStyle = options?.backgroundColor || '#ffffff';
    finalCtx.fillRect(0, 0, dstWidth, dstHeight);
  } else if (bgMode === 'gradient') {
    const grad = finalCtx.createLinearGradient(0, 0, dstWidth, dstHeight);
    grad.addColorStop(0, options?.backgroundColor || '#3b82f6');
    grad.addColorStop(1, options?.backgroundColorEnd || '#8b5cf6');
    finalCtx.fillStyle = grad;
    finalCtx.fillRect(0, 0, dstWidth, dstHeight);
  }

  finalCtx.drawImage(curSource, 0, 0, dstWidth, dstHeight);

  // Apply optional watermark inside clipped region
  applyWatermark(finalCtx, dstWidth, dstHeight, options, watermarkImg);
  finalCtx.restore();

  return finalCanvas;
};

const convertSvg = async (
  file: File,
  baseName: string,
  options: ConvertOptions
): Promise<ConvertResult> => {
  const text = await file.text();
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'image/svg+xml');
  const svg = doc.querySelector('svg');
  if (!svg) throw new Error(`Invalid SVG: ${file.name}`);

  const w = svg.getAttribute('width');
  const h = svg.getAttribute('height');
  const vb = svg.getAttribute('viewBox');
  let naturalW = 0;
  let naturalH = 0;

  if (w && h) {
    naturalW = parseFloat(w);
    naturalH = parseFloat(h);
  } else if (vb) {
    const parts = vb.split(/[\s,]+/);
    naturalW = parseFloat(parts[2]);
    naturalH = parseFloat(parts[3]);
  }
  if (!naturalW || !naturalH) {
    naturalW = 1024;
    naturalH = 1024;
  }

  const svgBlob = new Blob([text], { type: 'image/svg+xml' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Could not render SVG: ${file.name}`));
      el.src = svgUrl;
    });

    const watermarkImg = await loadOptionalImage(
      options.watermarkMode === 'image' ? options.watermarkImageUrl : undefined
    );
    const edited = applyEditsToSource(img, naturalW, naturalH, options.editConfig);
    const srcW = edited.width;
    const srcH = edited.height;

    let currentScale = options.scale;
    let width = Math.max(1, Math.round(srcW * currentScale));
    let height = Math.max(1, Math.round(srcH * currentScale));

    if (options.resizeMode === 'dimensions' && options.customWidth && options.customHeight) {
      width = Math.max(1, Math.round(options.customWidth));
      height = Math.max(1, Math.round(options.customHeight));
    }

    let canvas = renderHighQualityCanvas(
      edited.source,
      srcW,
      srcH,
      width,
      height,
      options.format,
      options,
      watermarkImg
    );

    let blob = await canvasToBlob(canvas, options.format, options.quality);

    // Target size compression optimization
    if (options.mode === 'target_size' && options.targetSizeKb && options.targetSizeKb > 0) {
      const targetBytes = options.targetSizeKb * 1024;
      const isLossy = options.format === 'jpeg' || options.format === 'webp' || options.format === 'avif';

      if (isLossy) {
        let low = 5;
        let high = 100;
        let bestBlob = blob;

        for (let iter = 0; iter < 7; iter++) {
          const mid = Math.round((low + high) / 2);
          const testBlob = await canvasToBlob(canvas, options.format, mid);
          if (testBlob.size <= targetBytes) {
            bestBlob = testBlob;
            low = mid + 1;
          } else {
            high = mid - 1;
          }
        }

        // If even lowest quality exceeds target, scale down
        if (bestBlob.size > targetBytes && currentScale > 0.2) {
          while (bestBlob.size > targetBytes && currentScale > 0.2) {
            currentScale *= 0.8;
            width = Math.max(1, Math.round(srcW * currentScale));
            height = Math.max(1, Math.round(srcH * currentScale));
            canvas = renderHighQualityCanvas(edited.source, srcW, srcH, width, height, options.format, options, watermarkImg);
            bestBlob = await canvasToBlob(canvas, options.format, 40);
          }
        }
        blob = bestBlob;
      }
    }

    const fmtOption = FORMAT_OPTIONS.find((f) => f.value === options.format);
    const ext = fmtOption?.ext ?? (options.format === 'jpeg' ? 'jpg' : options.format);
    const outputMime = fmtOption?.mime ?? (options.format === 'jpeg' ? 'image/jpeg' : `image/${options.format}`);

    return {
      blob,
      width,
      height,
      outputSize: blob.size,
      outputName: `${baseName}.${ext}`,
      outputMime,
    };
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
};

export const convertImage = async (
  file: File,
  options: ConvertOptions
): Promise<ConvertResult> => {
  const baseName = file.name.replace(/\.[^.]+$/, '');
  const mime = getMimeType(file);

  if (mime === 'image/svg+xml') {
    return convertSvg(file, baseName, options);
  }

  const img = await loadImageElement(file);
  const watermarkImg = await loadOptionalImage(
    options.watermarkMode === 'image' ? options.watermarkImageUrl : undefined
  );
  const edited = applyEditsToSource(img, img.naturalWidth, img.naturalHeight, options.editConfig);
  const srcW = edited.width;
  const srcH = edited.height;

  let currentScale = options.scale;
  let width = Math.max(1, Math.round(srcW * currentScale));
  let height = Math.max(1, Math.round(srcH * currentScale));

  if (options.resizeMode === 'dimensions' && options.customWidth && options.customHeight) {
    width = Math.max(1, Math.round(options.customWidth));
    height = Math.max(1, Math.round(options.customHeight));
  }

  let canvas = renderHighQualityCanvas(
    edited.source,
    srcW,
    srcH,
    width,
    height,
    options.format,
    options,
    watermarkImg
  );

  let blob = await canvasToBlob(canvas, options.format, options.quality);

  // Target size compression optimization
  if (options.mode === 'target_size' && options.targetSizeKb && options.targetSizeKb > 0) {
    const targetBytes = options.targetSizeKb * 1024;
    const isLossy = options.format === 'jpeg' || options.format === 'webp' || options.format === 'avif';

    if (isLossy) {
      // Pre-scale large smartphone photos if target budget is tight (e.g. <= 50 KB) and not in fixed dimension mode
      if (options.resizeMode !== 'dimensions' && targetBytes <= 50 * 1024 && (width > 1200 || height > 1200)) {
        const maxDim = targetBytes <= 25 * 1024 ? 600 : 900;
        const autoScale = Math.min(1, maxDim / Math.max(srcW, srcH));
        currentScale = Math.min(currentScale, autoScale);
        width = Math.max(1, Math.round(srcW * currentScale));
        height = Math.max(1, Math.round(srcH * currentScale));
        canvas = renderHighQualityCanvas(edited.source, srcW, srcH, width, height, options.format, options, watermarkImg);
      }

      let low = 10;
      let high = 95;
      let bestBlob = await canvasToBlob(canvas, options.format, 70);

      // Binary search quality
      for (let iter = 0; iter < 8; iter++) {
        const mid = Math.round((low + high) / 2);
        const testBlob = await canvasToBlob(canvas, options.format, mid);
        if (testBlob.size <= targetBytes) {
          bestBlob = testBlob;
          low = mid + 1; // Try higher quality
        } else {
          high = mid - 1; // Reduce quality
        }
      }

      // If still exceeding target budget and not strictly locked to dimensions, downscale dimensions
      if (options.resizeMode !== 'dimensions') {
        while (bestBlob.size > targetBytes && currentScale > 0.08) {
          currentScale *= 0.85;
          width = Math.max(1, Math.round(srcW * currentScale));
          height = Math.max(1, Math.round(srcH * currentScale));
          canvas = renderHighQualityCanvas(edited.source, srcW, srcH, width, height, options.format, options, watermarkImg);
          bestBlob = await canvasToBlob(canvas, options.format, 65);
        }
      }

      blob = bestBlob;
    } else {
      // For lossless (PNG, BMP, etc.), scale down dimensions if oversized and not in fixed dimension mode
      if (options.resizeMode !== 'dimensions') {
        while (blob.size > targetBytes && currentScale > 0.08) {
          currentScale *= 0.82;
          width = Math.max(1, Math.round(srcW * currentScale));
          height = Math.max(1, Math.round(srcH * currentScale));
          canvas = renderHighQualityCanvas(edited.source, srcW, srcH, width, height, options.format, options, watermarkImg);
          blob = await canvasToBlob(canvas, options.format, options.quality);
        }
      }
    }
  }

  const fmtOption = FORMAT_OPTIONS.find((f) => f.value === options.format);
  const ext = fmtOption?.ext ?? (options.format === 'jpeg' ? 'jpg' : options.format);
  const outputMime = fmtOption?.mime ?? (options.format === 'jpeg' ? 'image/jpeg' : `image/${options.format}`);

  return {
    blob,
    width,
    height,
    outputSize: blob.size,
    outputName: `${baseName}.${ext}`,
    outputMime,
  };
};

export const supportsFormat = (format: OutputFormat): boolean => {
  if (format === 'bmp' || format === 'ico' || format === 'svg') return true;
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const mime =
    format === 'png'
      ? 'image/png'
      : format === 'jpeg'
      ? 'image/jpeg'
      : format === 'webp'
      ? 'image/webp'
      : 'image/avif';
  try {
    return canvas.toDataURL(mime).startsWith(`data:${mime}`);
  } catch {
    return false;
  }
};
