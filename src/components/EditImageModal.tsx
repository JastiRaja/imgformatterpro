import { useState, useRef, useEffect, useCallback } from 'react';
import type { ConversionTask, CropRect, ImageEditConfig } from '@/types';
import {
  X,
  RotateCcw,
  RotateCw,
  FlipHorizontal,
  FlipVertical,
  Crop,
  Check,
  RefreshCw,
} from 'lucide-react';

interface EditImageModalProps {
  task: ConversionTask | null;
  onClose: () => void;
  onSave: (taskId: string, editConfig: ImageEditConfig) => void;
}

type AspectPreset = { label: string; ratio: number | null };

const ASPECT_PRESETS: AspectPreset[] = [
  { label: 'Free', ratio: null },
  { label: '1:1', ratio: 1 },
  { label: '4:3', ratio: 4 / 3 },
  { label: '16:9', ratio: 16 / 9 },
  { label: '3:2', ratio: 3 / 2 },
  { label: 'Passport (35:45)', ratio: 35 / 45 },
];

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | null;

const DEFAULT_CROP: CropRect = { x: 0, y: 0, width: 1, height: 1 };

export default function EditImageModal({ task, onClose, onSave }: EditImageModalProps) {
  const [rotate, setRotate] = useState<0 | 90 | 180 | 270>(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [crop, setCrop] = useState<CropRect>(DEFAULT_CROP);
  const [aspectRatio, setAspectRatio] = useState<number | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [imgDims, setImgDims] = useState<{ w: number; h: number }>({ w: 1, h: 1 });

  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    startCrop: CropRect;
  } | null>(null);

  // Sync initial state when task opens
  useEffect(() => {
    if (!task) return;
    const cfg = task.editConfig;
    setRotate(cfg?.rotate ?? 0);
    setFlipH(cfg?.flipH ?? false);
    setFlipV(cfg?.flipV ?? false);
    setCrop(cfg?.crop ?? DEFAULT_CROP);
    setAspectRatio(null);
  }, [task]);

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Render rotated & flipped preview image so crop coordinates map 1:1
  useEffect(() => {
    if (!task) return;
    let cancelled = false;
    const sourceUrl = task.bgRemovedPreviewUrl || task.previewUrl;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const isRot90 = rotate === 90 || rotate === 270;
      const w = isRot90 ? img.naturalHeight : img.naturalWidth;
      const h = isRot90 ? img.naturalWidth : img.naturalHeight;
      setImgDims({ w, h });

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.translate(w / 2, h / 2);
      if (rotate !== 0) ctx.rotate((rotate * Math.PI) / 180);
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      ctx.restore();

      setPreviewUrl(canvas.toDataURL('image/png'));
    };
    img.src = sourceUrl;
    return () => {
      cancelled = true;
    };
  }, [task, rotate, flipH, flipV]);

  const applyAspectPreset = (ratio: number | null) => {
    setAspectRatio(ratio);
    if (!ratio) return;
    const imgAspect = imgDims.w / Math.max(1, imgDims.h);
    // Target normalized width/height such that (width * imgDims.w) / (height * imgDims.h) === ratio
    let w = 0.85;
    let h = (w * imgAspect) / ratio;
    if (h > 0.85) {
      h = 0.85;
      w = (h * ratio) / imgAspect;
    }
    w = Math.min(1, Math.max(0.08, w));
    h = Math.min(1, Math.max(0.08, h));
    setCrop({
      x: (1 - w) / 2,
      y: (1 - h) / 2,
      width: w,
      height: h,
    });
  };

  const startDrag = (e: React.MouseEvent | React.TouchEvent, mode: DragMode) => {
    e.stopPropagation();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    dragRef.current = {
      mode,
      startX: clientX,
      startY: clientY,
      startCrop: { ...crop },
    };
  };

  const handlePointerMove = useCallback(
    (clientX: number, clientY: number) => {
      const drag = dragRef.current;
      const el = containerRef.current;
      if (!drag || !el || !drag.mode) return;

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const dx = (clientX - drag.startX) / rect.width;
      const dy = (clientY - drag.startY) / rect.height;
      const s = drag.startCrop;
      const minSize = 0.06;

      if (drag.mode === 'move') {
        const nx = Math.max(0, Math.min(1 - s.width, s.x + dx));
        const ny = Math.max(0, Math.min(1 - s.height, s.y + dy));
        setCrop({ ...s, x: nx, y: ny });
        return;
      }

      let nx = s.x;
      let ny = s.y;
      let nw = s.width;
      let nh = s.height;

      if (drag.mode === 'se') {
        nw = Math.max(minSize, Math.min(1 - s.x, s.width + dx));
        nh = Math.max(minSize, Math.min(1 - s.y, s.height + dy));
      } else if (drag.mode === 'sw') {
        const right = s.x + s.width;
        nx = Math.max(0, Math.min(right - minSize, s.x + dx));
        nw = right - nx;
        nh = Math.max(minSize, Math.min(1 - s.y, s.height + dy));
      } else if (drag.mode === 'ne') {
        const bottom = s.y + s.height;
        nw = Math.max(minSize, Math.min(1 - s.x, s.width + dx));
        ny = Math.max(0, Math.min(bottom - minSize, s.y + dy));
        nh = bottom - ny;
      } else if (drag.mode === 'nw') {
        const right = s.x + s.width;
        const bottom = s.y + s.height;
        nx = Math.max(0, Math.min(right - minSize, s.x + dx));
        ny = Math.max(0, Math.min(bottom - minSize, s.y + dy));
        nw = right - nx;
        nh = bottom - ny;
      }

      if (aspectRatio) {
        const imgAspect = imgDims.w / Math.max(1, imgDims.h);
        nh = (nw * imgAspect) / aspectRatio;
        if (ny + nh > 1) {
          nh = 1 - ny;
          nw = (nh * aspectRatio) / imgAspect;
        }
      }

      setCrop({ x: nx, y: ny, width: nw, height: nh });
    },
    [aspectRatio, imgDims]
  );

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => handlePointerMove(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0) handlePointerMove(e.touches[0].clientX, e.touches[0].clientY);
    };
    const onEnd = () => {
      dragRef.current = null;
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('touchmove', onTouchMove);
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchend', onEnd);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchend', onEnd);
    };
  }, [handlePointerMove]);

  if (!task) return null;

  const cropPxW = Math.round(crop.width * imgDims.w);
  const cropPxH = Math.round(crop.height * imgDims.h);

  const handleApply = () => {
    onSave(task.id, {
      rotate,
      flipH,
      flipV,
      crop: { ...crop },
    });
    onClose();
  };

  const handleReset = () => {
    setRotate(0);
    setFlipH(false);
    setFlipV(false);
    setCrop(DEFAULT_CROP);
    setAspectRatio(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xl p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="relative flex flex-col w-full max-w-4xl max-h-[92vh] rounded-3xl border border-zinc-800/90 bg-zinc-950/95 shadow-2xl overflow-hidden ring-1 ring-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-3.5 bg-zinc-900/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/10 text-blue-400 border border-blue-500/20">
              <Crop className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                Crop, Rotate & Flip
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                {task.fileName} · Selection: {cropPxW} × {cropPxH} px
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-800/80 text-zinc-400 hover:bg-zinc-700 hover:text-white transition-all"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/70 bg-zinc-900/40 px-5 py-2.5">
          {/* Rotate & Flip */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setRotate((r) => (((r - 90 + 360) % 360) as 0 | 90 | 180 | 270))}
              className="flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 transition-colors"
              title="Rotate Left 90°"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">-90°</span>
            </button>
            <button
              onClick={() => setRotate((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270))}
              className="flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 transition-colors"
              title="Rotate Right 90°"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">+90°</span>
            </button>
            <button
              onClick={() => setFlipH((f) => !f)}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                flipH ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
              }`}
              title="Flip Horizontal"
            >
              <FlipHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Flip H</span>
            </button>
            <button
              onClick={() => setFlipV((f) => !f)}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                flipV ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
              }`}
              title="Flip Vertical"
            >
              <FlipVertical className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Flip V</span>
            </button>
          </div>

          {/* Aspect Presets */}
          <div className="flex flex-wrap items-center gap-1">
            {ASPECT_PRESETS.map((p) => (
              <button
                key={p.label}
                onClick={() => applyAspectPreset(p.ratio)}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-all ${
                  aspectRatio === p.ratio
                    ? 'bg-blue-600 text-white'
                    : 'bg-zinc-800/80 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Crop Canvas */}
        <div className="flex-1 flex items-center justify-center p-5 bg-[radial-gradient(#27272a_1px,transparent_1px)] [background-size:18px_18px] bg-zinc-950 overflow-hidden select-none">
          {previewUrl && (
            <div ref={containerRef} className="relative inline-block max-h-[58vh] max-w-full">
              <img
                src={previewUrl}
                alt="Edit preview"
                draggable={false}
                className="block max-h-[58vh] max-w-full object-contain rounded-lg"
              />

              {/* Darkened outside overlay */}
              <div
                className="absolute inset-0 pointer-events-none bg-black/60"
                style={{
                  clipPath: `polygon(
                    0% 0%, 100% 0%, 100% 100%, 0% 100%,
                    0% ${crop.y * 100}%,
                    ${crop.x * 100}% ${crop.y * 100}%,
                    ${crop.x * 100}% ${(crop.y + crop.height) * 100}%,
                    ${(crop.x + crop.width) * 100}% ${(crop.y + crop.height) * 100}%,
                    ${(crop.x + crop.width) * 100}% ${crop.y * 100}%,
                    0% ${crop.y * 100}%
                  )`,
                }}
              />

              {/* Draggable Crop Box */}
              <div
                onMouseDown={(e) => startDrag(e, 'move')}
                onTouchStart={(e) => startDrag(e, 'move')}
                className="absolute border-2 border-blue-400 cursor-move shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
                style={{
                  left: `${crop.x * 100}%`,
                  top: `${crop.y * 100}%`,
                  width: `${crop.width * 100}%`,
                  height: `${crop.height * 100}%`,
                }}
              >
                {/* Rule of thirds grid */}
                <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none">
                  <div className="border-r border-b border-white/25" />
                  <div className="border-r border-b border-white/25" />
                  <div className="border-b border-white/25" />
                  <div className="border-r border-b border-white/25" />
                  <div className="border-r border-b border-white/25" />
                  <div className="border-b border-white/25" />
                  <div className="border-r border-white/25" />
                  <div className="border-r border-white/25" />
                  <div />
                </div>

                {/* 4 Corner Handles */}
                <div
                  onMouseDown={(e) => startDrag(e, 'nw')}
                  onTouchStart={(e) => startDrag(e, 'nw')}
                  className="absolute -left-2 -top-2 h-4 w-4 rounded-full bg-white border-2 border-blue-500 cursor-nwse-resize shadow"
                />
                <div
                  onMouseDown={(e) => startDrag(e, 'ne')}
                  onTouchStart={(e) => startDrag(e, 'ne')}
                  className="absolute -right-2 -top-2 h-4 w-4 rounded-full bg-white border-2 border-blue-500 cursor-nesw-resize shadow"
                />
                <div
                  onMouseDown={(e) => startDrag(e, 'sw')}
                  onTouchStart={(e) => startDrag(e, 'sw')}
                  className="absolute -left-2 -bottom-2 h-4 w-4 rounded-full bg-white border-2 border-blue-500 cursor-nesw-resize shadow"
                />
                <div
                  onMouseDown={(e) => startDrag(e, 'se')}
                  onTouchStart={(e) => startDrag(e, 'se')}
                  className="absolute -right-2 -bottom-2 h-4 w-4 rounded-full bg-white border-2 border-blue-500 cursor-nwse-resize shadow"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-zinc-800/80 bg-zinc-900/60 px-5 py-3.5">
          <button
            onClick={handleReset}
            className="flex items-center gap-1.5 rounded-xl bg-zinc-800 px-3.5 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-700 hover:text-white transition-all"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reset
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="rounded-xl border border-zinc-700 bg-zinc-800/60 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-700 transition-all"
            >
              Cancel
            </button>
            <button
              onClick={handleApply}
              className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 shadow-lg shadow-blue-600/25 transition-all"
            >
              <Check className="h-3.5 w-3.5" />
              Apply Changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
