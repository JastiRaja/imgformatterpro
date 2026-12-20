import * as pdfjsLib from 'pdfjs-dist';
import { jsPDF } from 'jspdf';
import type { ConversionTask } from '@/types';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

/**
 * Render every page of a PDF file into high-resolution PNG File objects.
 */
export async function pdfToImageFiles(pdfFile: File, scale = 2): Promise<File[]> {
  const arrayBuffer = await pdfFile.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const baseName = pdfFile.name.replace(/\.pdf$/i, '');
  const files: File[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    // White background for PDF pages
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport, canvas }).promise;

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error(`Failed to render page ${pageNum}`))),
        'image/png'
      );
    });

    const pageStr = String(pageNum).padStart(String(pdf.numPages).length, '0');
    files.push(new File([blob], `${baseName}_page_${pageStr}.png`, { type: 'image/png' }));
  }

  return files;
}

/**
 * Convert a Blob of any browser-renderable image into a PNG/JPEG data URL for jsPDF.
 */
async function blobToPdfImageData(
  blob: Blob
): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG'; width: number; height: number }> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load image for PDF export'));
      el.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 800;
    canvas.height = img.naturalHeight || 600;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');

    const isJpeg = blob.type === 'image/jpeg';
    if (isJpeg) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0);

    return {
      dataUrl: canvas.toDataURL(isJpeg ? 'image/jpeg' : 'image/png', 0.95),
      format: isJpeg ? 'JPEG' : 'PNG',
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Combine all completed conversion tasks into a single multi-page PDF Blob.
 */
export async function imagesToPdf(tasks: ConversionTask[]): Promise<Blob> {
  const doneTasks = tasks.filter((t) => t.status === 'done' && t.resultBlob);
  if (doneTasks.length === 0) {
    throw new Error('No converted images available to export as PDF.');
  }

  let doc: jsPDF | null = null;

  for (let i = 0; i < doneTasks.length; i++) {
    const task = doneTasks[i];
    const imgData = await blobToPdfImageData(task.resultBlob!);
    const orientation = imgData.width >= imgData.height ? 'landscape' : 'portrait';

    if (!doc) {
      doc = new jsPDF({
        orientation,
        unit: 'px',
        format: [imgData.width, imgData.height],
        hotfixes: ['px_scaling'],
      });
    } else {
      doc.addPage([imgData.width, imgData.height], orientation);
    }

    doc.addImage(imgData.dataUrl, imgData.format, 0, 0, imgData.width, imgData.height);
  }

  if (!doc) throw new Error('Failed to generate PDF.');
  return doc.output('blob');
}
