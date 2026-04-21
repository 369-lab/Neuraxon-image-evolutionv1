import { FILTERS } from "./filters";
import type { Pipeline } from "./types";

export const MAX_EDGE = 1024;

export async function loadImageFile(file: File): Promise<ImageBitmap> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  if (scale >= 1) return bitmap;
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  return createImageBitmap(bitmap, { resizeWidth: w, resizeHeight: h });
}

export function imageBitmapToData(bitmap: ImageBitmap): ImageData {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0);
  return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
}

export async function applyPipeline(
  source: ImageData,
  pipeline: Pipeline,
): Promise<Blob> {
  let imgData = source;
  for (const gene of pipeline.genes) {
    const def = FILTERS[gene.type];
    if (!def) continue;
    imgData = def.apply(imgData, gene.params);
  }
  const canvas = new OffscreenCanvas(imgData.width, imgData.height);
  const ctx = canvas.getContext("2d")!;
  ctx.putImageData(imgData, 0, 0);
  return canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });
}
