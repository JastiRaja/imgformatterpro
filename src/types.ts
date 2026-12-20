import type { OutputFormat } from '@/lib/imageConverter';

export type TaskStatus = 'idle' | 'processing' | 'done' | 'error';

export interface CropRect {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  width: number; // normalized 0..1
  height: number; // normalized 0..1
}

export interface ImageEditConfig {
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  crop?: CropRect;
}

export interface ConversionTask {
  id: string;
  file: File;
  fileName: string;
  fileSize: number;
  mimeType: string;
  previewUrl: string;
  status: TaskStatus;
  error?: string;
  editConfig?: ImageEditConfig;
  customSettings?: Partial<ConversionSettings>;
  bgRemovedFile?: File;
  bgRemovedPreviewUrl?: string;
  isRemovingBg?: boolean;
  resultUrl?: string;
  resultBlob?: Blob;
  resultName?: string;
  resultMime?: string;
  resultSize?: number;
  resultWidth?: number;
  resultHeight?: number;
}

export type QualityMode = 'manual' | 'target_size';
export type ResizeMode = 'scale' | 'dimensions';
export type WatermarkMode = 'none' | 'text' | 'image';
export type WatermarkPosition =
  | 'bottom-right'
  | 'bottom-left'
  | 'top-right'
  | 'top-left'
  | 'center'
  | 'tile';
export type BackgroundMode = 'transparent' | 'solid' | 'gradient';

export interface ConversionSettings {
  format: OutputFormat;
  quality: number;
  scale: number;
  resizeMode: ResizeMode;
  customWidth?: number;
  customHeight?: number;
  mode: QualityMode;
  targetSizeKb: number;
  minSizeKb?: number;
  matteColor: string;
  watermarkMode: WatermarkMode;
  watermarkText: string;
  watermarkOpacity: number;
  watermarkColor: string;
  watermarkPosition: WatermarkPosition;
  watermarkSize: number;
  watermarkImageUrl?: string;
  cornerRadius: number;
  backgroundMode: BackgroundMode;
  backgroundColor: string;
  backgroundColorEnd: string;
  activePreset?: string;
}
