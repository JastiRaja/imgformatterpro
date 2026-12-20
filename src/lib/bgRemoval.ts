import { removeBackground } from '@imgly/background-removal';

/**
 * Remove the background from an image file locally in the browser using ONNX/WASM.
 * Returns a transparent PNG File.
 */
export async function removeImageBackground(
  file: File,
  onProgress?: (progress: number) => void
): Promise<File> {
  const blob = await removeBackground(file, {
    progress: (_key: string, current: number, total: number) => {
      if (onProgress && total > 0) {
        onProgress(Math.min(100, Math.round((current / total) * 100)));
      }
    },
  });

  const baseName = file.name.replace(/\.[^.]+$/, '');
  return new File([blob], `${baseName}_nobg.png`, { type: 'image/png' });
}
