import { useState, useEffect, useRef } from 'react';
import type { ConversionSettings, ConversionTask } from '@/types';
import { convertImage, formatBytes, type OutputFormat } from '@/lib/imageConverter';
import SettingsBar from '@/components/SettingsBar';
import { X, SlidersHorizontal, RotateCcw, Check, Loader2, Eye } from 'lucide-react';

interface TaskSettingsModalProps {
  task: ConversionTask | null;
  globalSettings: ConversionSettings;
  supportedFormats: OutputFormat[];
  onClose: () => void;
  onSave: (taskId: string, customSettings: Partial<ConversionSettings> | undefined) => void;
}

export default function TaskSettingsModal({
  task,
  globalSettings,
  supportedFormats,
  onClose,
  onSave,
}: TaskSettingsModalProps) {
  const [draft, setDraft] = useState<ConversionSettings>(globalSettings);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewStats, setPreviewStats] = useState<{
    size: number;
    width: number;
    height: number;
  } | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const previewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!task) return;
    setDraft({ ...globalSettings, ...task.customSettings });
  }, [task, globalSettings]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Cleanup preview object URL on unmount
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  // Debounced live preview whenever draft changes
  useEffect(() => {
    if (!task) return;
    let cancelled = false;
    setIsPreviewing(true);

    const timer = setTimeout(async () => {
      try {
        const sourceFile = task.bgRemovedFile ?? task.file;
        const res = await convertImage(sourceFile, {
          ...draft,
          editConfig: task.editConfig,
        });
        if (cancelled) return;
        const nextUrl = URL.createObjectURL(res.blob);
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = nextUrl;
        setPreviewUrl(nextUrl);
        setPreviewStats({
          size: res.outputSize,
          width: res.width,
          height: res.height,
        });
      } catch {
        // Keep previous preview on transient error
      } finally {
        if (!cancelled) setIsPreviewing(false);
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [task, draft]);

  if (!task) return null;

  const handleApply = () => {
    const overrides: Partial<ConversionSettings> = {};
    (Object.keys(draft) as (keyof ConversionSettings)[]).forEach((key) => {
      if (draft[key] !== globalSettings[key]) {
        (overrides as Record<string, unknown>)[key] = draft[key];
      }
    });
    const hasOverrides = Object.keys(overrides).length > 0;
    onSave(task.id, hasOverrides ? overrides : undefined);
    onClose();
  };

  const handleReset = () => {
    onSave(task.id, undefined);
    onClose();
  };

  const fallbackPreview = task.bgRemovedPreviewUrl || task.previewUrl;
  const isSmaller = previewStats && previewStats.size < task.fileSize;
  const diffPct =
    previewStats && task.fileSize > 0
      ? Math.abs(Math.round(((task.fileSize - previewStats.size) / task.fileSize) * 100))
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xl p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="relative flex flex-col w-full max-w-6xl max-h-[92vh] rounded-3xl border border-zinc-800/90 bg-zinc-950/95 shadow-2xl overflow-hidden ring-1 ring-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-3.5 bg-zinc-900/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-500/15 text-purple-400 border border-purple-500/30 shrink-0">
              <SlidersHorizontal className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                Custom Settings for This Image
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                {task.fileName} · Overrides global batch settings with live preview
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

        {/* Body: Live Preview + SettingsBar */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4 items-start">
          {/* Live Preview Card */}
          <div className="flex flex-col gap-3 rounded-2xl border border-zinc-800/80 bg-zinc-900/60 p-3.5 lg:sticky lg:top-0">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                <Eye className="h-3.5 w-3.5 text-purple-400" />
                Live Preview
              </span>
              {isPreviewing && (
                <span className="flex items-center gap-1 text-[11px] text-blue-400 font-medium">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Updating...
                </span>
              )}
            </div>

            {/* Checkerboard Preview Box */}
            <div className="relative flex items-center justify-center min-h-[200px] max-h-[300px] rounded-xl border border-zinc-800 bg-[radial-gradient(#27272a_1px,transparent_1px)] [background-size:14px_14px] bg-zinc-950 p-3 overflow-hidden">
              <img
                src={previewUrl || fallbackPreview}
                alt="Live preview"
                className="max-h-[260px] max-w-full object-contain transition-opacity duration-150"
                style={{ opacity: isPreviewing ? 0.65 : 1 }}
              />
            </div>

            {/* Output Metrics */}
            {previewStats && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-950/70 border border-zinc-800/70 px-3 py-2 text-[11px]">
                <div className="text-zinc-400">
                  <span className="font-bold text-zinc-200 uppercase">{draft.format}</span>
                  <span className="mx-1.5 text-zinc-600">·</span>
                  <span className="font-mono">{previewStats.width}×{previewStats.height}px</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-blue-400">{formatBytes(previewStats.size)}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      isSmaller
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-amber-500/15 text-amber-400'
                    }`}
                  >
                    {isSmaller ? `-${diffPct}%` : `+${diffPct}%`}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Settings Controls */}
          <SettingsBar
            settings={draft}
            onChange={setDraft}
            supportedFormats={supportedFormats}
          />
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-zinc-800/80 bg-zinc-900/60 px-5 py-3.5">
          <button
            onClick={handleReset}
            className="flex items-center gap-1.5 rounded-xl bg-zinc-800 px-3.5 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-700 hover:text-white transition-all"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to Global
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
              className="flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-500 shadow-lg shadow-purple-600/25 transition-all"
            >
              <Check className="h-3.5 w-3.5" />
              Apply to Image
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
