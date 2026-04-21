import type { FilterDef, FilterType, ParamValue } from "./types";
import { rand, randInt, randFloat, chance } from "./rng";

// ---------- shared helpers ----------

function makeImageData(w: number, h: number, src?: ImageData): ImageData {
  const data = src ? new Uint8ClampedArray(src.data) : new Uint8ClampedArray(w * h * 4);
  return new ImageData(data, w, h);
}

function cloneImageData(src: ImageData): ImageData {
  return new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
}

function rotateImageData(src: ImageData, degrees: number): ImageData {
  if (degrees === 0) return src;
  const rad = (degrees * Math.PI) / 180;
  const w = src.width;
  const h = src.height;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const nw = Math.ceil(w * cos + h * sin);
  const nh = Math.ceil(w * sin + h * cos);
  const inCanvas = new OffscreenCanvas(w, h);
  const inCtx = inCanvas.getContext("2d")!;
  inCtx.putImageData(src, 0, 0);
  const outCanvas = new OffscreenCanvas(nw, nh);
  const outCtx = outCanvas.getContext("2d")!;
  outCtx.translate(nw / 2, nh / 2);
  outCtx.rotate(rad);
  outCtx.drawImage(inCanvas, -w / 2, -h / 2);
  return outCtx.getImageData(0, 0, nw, nh);
}

function cropCenter(src: ImageData, targetW: number, targetH: number): ImageData {
  if (src.width === targetW && src.height === targetH) return src;
  const sx = Math.max(0, Math.floor((src.width - targetW) / 2));
  const sy = Math.max(0, Math.floor((src.height - targetH) / 2));
  const canvas = new OffscreenCanvas(targetW, targetH);
  const ctx = canvas.getContext("2d")!;
  const tmp = new OffscreenCanvas(src.width, src.height);
  tmp.getContext("2d")!.putImageData(src, 0, 0);
  ctx.drawImage(tmp, sx, sy, targetW, targetH, 0, 0, targetW, targetH);
  return ctx.getImageData(0, 0, targetW, targetH);
}

const luma = (r: number, g: number, b: number): number =>
  0.299 * r + 0.587 * g + 0.114 * b;

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0));
    else if (max === g) h = ((b - r) / d + 2);
    else h = ((r - g) / d + 4);
    h *= 60;
  }
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60)       { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else              { r = c; b = x; }
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

// ---------- filter implementations ----------

function invert(src: ImageData): ImageData {
  const out = cloneImageData(src);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 255 - d[i];
    d[i + 1] = 255 - d[i + 1];
    d[i + 2] = 255 - d[i + 2];
  }
  return out;
}

function hueShift(src: ImageData, p: Record<string, ParamValue>): ImageData {
  const shift = p.shift as number;
  const out = cloneImageData(src);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    const [h, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
    const [r, g, b] = hslToRgb(h + shift, s, l);
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
  return out;
}

function saturation(src: ImageData, p: Record<string, ParamValue>): ImageData {
  const f = p.factor as number;
  const out = cloneImageData(src);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    const [h, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
    const [r, g, b] = hslToRgb(h, Math.max(0, Math.min(1, s * f)), l);
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
  return out;
}

function contrast(src: ImageData, p: Record<string, ParamValue>): ImageData {
  const f = p.factor as number;
  const out = cloneImageData(src);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = (d[i] - 128) * f + 128;
    d[i + 1] = (d[i + 1] - 128) * f + 128;
    d[i + 2] = (d[i + 2] - 128) * f + 128;
  }
  return out;
}

function brightness(src: ImageData, p: Record<string, ParamValue>): ImageData {
  const f = p.factor as number;
  const out = cloneImageData(src);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = d[i] * f;
    d[i + 1] = d[i + 1] * f;
    d[i + 2] = d[i + 2] * f;
  }
  return out;
}

function boxBlurOnce(src: ImageData, radius: number): ImageData {
  const w = src.width, h = src.height;
  const tmp = new Uint8ClampedArray(src.data.length);
  const out = new Uint8ClampedArray(src.data.length);
  const s = src.data;
  const r = Math.max(1, Math.floor(radius));
  const size = r * 2 + 1;
  // horizontal
  for (let y = 0; y < h; y++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) {
        const xx = Math.min(w - 1, Math.max(0, k));
        sum += s[(y * w + xx) * 4 + c];
      }
      for (let x = 0; x < w; x++) {
        tmp[(y * w + x) * 4 + c] = sum / size;
        const xOut = Math.min(w - 1, Math.max(0, x - r));
        const xIn = Math.min(w - 1, Math.max(0, x + r + 1));
        sum += s[(y * w + xIn) * 4 + c] - s[(y * w + xOut) * 4 + c];
      }
    }
    for (let x = 0; x < w; x++) tmp[(y * w + x) * 4 + 3] = s[(y * w + x) * 4 + 3];
  }
  // vertical
  for (let x = 0; x < w; x++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) {
        const yy = Math.min(h - 1, Math.max(0, k));
        sum += tmp[(yy * w + x) * 4 + c];
      }
      for (let y = 0; y < h; y++) {
        out[(y * w + x) * 4 + c] = sum / size;
        const yOut = Math.min(h - 1, Math.max(0, y - r));
        const yIn = Math.min(h - 1, Math.max(0, y + r + 1));
        sum += tmp[(yIn * w + x) * 4 + c] - tmp[(yOut * w + x) * 4 + c];
      }
    }
    for (let y = 0; y < h; y++) out[(y * w + x) * 4 + 3] = tmp[(y * w + x) * 4 + 3];
  }
  return new ImageData(out, w, h);
}

function gaussianBlur(src: ImageData, p: Record<string, ParamValue>): ImageData {
  const radius = p.radius as number;
  if (radius <= 0) return src;
  // triple box-blur approximates Gaussian
  let img = src;
  const r = Math.max(1, Math.round(radius));
  for (let i = 0; i < 3; i++) img = boxBlurOnce(img, r);
  return img;
}

function sharpen(src: ImageData, p: Record<string, ParamValue>): ImageData {
  const amount = p.factor as number;
  const w = src.width, h = src.height;
  const out = makeImageData(w, h, src);
  const d = out.data;
  const s = src.data;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const center = s[i + c];
        const sum =
          s[i + c - 4] + s[i + c + 4] + s[i + c - w * 4] + s[i + c + w * 4];
        const sharp = center + amount * (4 * center - sum) / 4;
        d[i + c] = sharp;
      }
    }
  }
  return out;
}

function posterize(src: ImageData, p: Record<string, ParamValue>): ImageData {
  const bits = Math.max(1, Math.min(8, Math.round(p.bits as number)));
  const shift = 8 - bits;
  const out = cloneImageData(src);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = (d[i] >> shift) << shift;
    d[i + 1] = (d[i + 1] >> shift) << shift;
    d[i + 2] = (d[i + 2] >> shift) << shift;
  }
  return out;
}

function solarize(src: ImageData, p: Record<string, ParamValue>): ImageData {
  const t = p.threshold as number;
  const out = cloneImageData(src);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i] > t) d[i] = 255 - d[i];
    if (d[i + 1] > t) d[i + 1] = 255 - d[i + 1];
    if (d[i + 2] > t) d[i + 2] = 255 - d[i + 2];
  }
  return out;
}

function pixelate(src: ImageData, p: Record<string, ParamValue>): ImageData {
  const block = Math.max(2, Math.round(p.block as number));
  const w = src.width, h = src.height;
  const out = cloneImageData(src);
  const s = src.data;
  const d = out.data;
  for (let by = 0; by < h; by += block) {
    for (let bx = 0; bx < w; bx += block) {
      let r = 0, g = 0, b = 0, n = 0;
      const yEnd = Math.min(h, by + block);
      const xEnd = Math.min(w, bx + block);
      for (let y = by; y < yEnd; y++) {
        for (let x = bx; x < xEnd; x++) {
          const i = (y * w + x) * 4;
          r += s[i]; g += s[i + 1]; b += s[i + 2]; n++;
        }
      }
      r /= n; g /= n; b /= n;
      for (let y = by; y < yEnd; y++) {
        for (let x = bx; x < xEnd; x++) {
          const i = (y * w + x) * 4;
          d[i] = r; d[i + 1] = g; d[i + 2] = b;
        }
      }
    }
  }
  return out;
}

function mirror(src: ImageData, p: Record<string, ParamValue>): ImageData {
  const axis = p.axis as string;
  const w = src.width, h = src.height;
  const out = cloneImageData(src);
  const s = src.data;
  const d = out.data;
  if (axis === "h" || axis === "both") {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const si = (y * w + x) * 4;
        const di = (y * w + (w - 1 - x)) * 4;
        d[di] = s[si]; d[di + 1] = s[si + 1]; d[di + 2] = s[si + 2]; d[di + 3] = s[si + 3];
      }
    }
  }
  if (axis === "v" || axis === "both") {
    const tmp = new Uint8ClampedArray(d);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const si = (y * w + x) * 4;
        const di = ((h - 1 - y) * w + x) * 4;
        d[di] = tmp[si]; d[di + 1] = tmp[si + 1]; d[di + 2] = tmp[si + 2]; d[di + 3] = tmp[si + 3];
      }
    }
  }
  return out;
}

function rotate(src: ImageData, p: Record<string, ParamValue>): ImageData {
  const angle = p.angle as number;
  if (angle === 0) return src;
  const rotated = rotateImageData(src, angle);
  return cropCenter(rotated, src.width, src.height);
}

function grain(src: ImageData, p: Record<string, ParamValue>): ImageData {
  const amount = (p.amount as number) * 255;
  const out = cloneImageData(src);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * amount;
    d[i] = d[i] + n;
    d[i + 1] = d[i + 1] + n;
    d[i + 2] = d[i + 2] + n;
  }
  return out;
}

function neonPixel(src: ImageData, p: Record<string, ParamValue>): ImageData {
  const density = p.density as number;
  const size = Math.max(1, Math.round(p.size as number));
  const sat = p.saturation as number;
  const w = src.width, h = src.height;
  const out = cloneImageData(src);
  const d = out.data;
  for (let y = 0; y < h; y += size) {
    for (let x = 0; x < w; x += size) {
      if (!chance(density)) continue;
      const hue = randInt(0, 359);
      const light = randFloat(0.5, 0.7);
      const [rr, gg, bb] = hslToRgb(hue, sat, light);
      const yEnd = Math.min(h, y + size);
      const xEnd = Math.min(w, x + size);
      for (let yy = y; yy < yEnd; yy++) {
        for (let xx = x; xx < xEnd; xx++) {
          const i = (yy * w + xx) * 4;
          d[i] = rr; d[i + 1] = gg; d[i + 2] = bb;
        }
      }
    }
  }
  return out;
}

function sortRun(data: Uint8ClampedArray, indices: number[], invert: boolean): void {
  const pixels = indices.map((i) => ({
    r: data[i],
    g: data[i + 1],
    b: data[i + 2],
    a: data[i + 3],
    l: luma(data[i], data[i + 1], data[i + 2]),
  }));
  pixels.sort((a, b) => (invert ? b.l - a.l : a.l - b.l));
  for (let k = 0; k < indices.length; k++) {
    const idx = indices[k];
    const px = pixels[k];
    data[idx] = px.r;
    data[idx + 1] = px.g;
    data[idx + 2] = px.b;
    data[idx + 3] = px.a;
  }
}

function pixelSort(src: ImageData, p: Record<string, ParamValue>): ImageData {
  const threshold = p.threshold as number;
  const angle = p.angle as number;
  const direction = p.direction as string;
  const inv = p.invert as boolean;
  const rotated = rotateImageData(src, -angle);
  const w = rotated.width, h = rotated.height;
  const data = rotated.data;
  const horizontal = direction === "h";
  const lines = horizontal ? h : w;
  const cols = horizontal ? w : h;
  for (let lineIdx = 0; lineIdx < lines; lineIdx++) {
    let runStart = -1;
    for (let colIdx = 0; colIdx <= cols; colIdx++) {
      let i = -1, isOpaque = false, isBright = false;
      if (colIdx < cols) {
        const y = horizontal ? lineIdx : colIdx;
        const x = horizontal ? colIdx : lineIdx;
        i = (y * w + x) * 4;
        isOpaque = data[i + 3] > 0;
        const L = luma(data[i], data[i + 1], data[i + 2]);
        isBright = inv ? L < threshold : L > threshold;
      }
      const inRun = i >= 0 && isOpaque && isBright;
      if (inRun && runStart === -1) runStart = colIdx;
      if (!inRun && runStart !== -1) {
        const indices: number[] = [];
        for (let k = runStart; k < colIdx; k++) {
          const y = horizontal ? lineIdx : k;
          const x = horizontal ? k : lineIdx;
          indices.push((y * w + x) * 4);
        }
        sortRun(data, indices, inv);
        runStart = -1;
      }
    }
  }
  const back = rotateImageData(rotated, angle);
  return cropCenter(back, src.width, src.height);
}

// ---------- registry ----------

export const FILTERS: Record<FilterType, FilterDef> = {
  pixel_sort: {
    schema: {
      threshold: { kind: "int", min: 0, max: 255, default: 100 },
      angle: { kind: "int", min: 0, max: 359, default: 0 },
      direction: { kind: "enum", choices: ["h", "v"], default: "h" },
      invert: { kind: "bool", default: false },
    },
    apply: pixelSort,
  },
  neon_pixel: {
    schema: {
      density: { kind: "float", min: 0.0, max: 0.5, default: 0.05 },
      size: { kind: "int", min: 1, max: 8, default: 2 },
      saturation: { kind: "float", min: 0.5, max: 1.0, default: 0.9 },
    },
    apply: neonPixel,
  },
  invert: { schema: {}, apply: invert },
  hue_shift: {
    schema: { shift: { kind: "int", min: -180, max: 180, default: 45 } },
    apply: hueShift,
  },
  saturation: {
    schema: { factor: { kind: "float", min: 0, max: 3, default: 1.2 } },
    apply: saturation,
  },
  contrast: {
    schema: { factor: { kind: "float", min: 0, max: 3, default: 1.2 } },
    apply: contrast,
  },
  brightness: {
    schema: { factor: { kind: "float", min: 0, max: 3, default: 1.1 } },
    apply: brightness,
  },
  gaussian_blur: {
    schema: { radius: { kind: "float", min: 0, max: 10, default: 2 } },
    apply: gaussianBlur,
  },
  sharpen: {
    schema: { factor: { kind: "float", min: 0, max: 5, default: 1 } },
    apply: sharpen,
  },
  posterize: {
    schema: { bits: { kind: "int", min: 1, max: 8, default: 3 } },
    apply: posterize,
  },
  solarize: {
    schema: { threshold: { kind: "int", min: 0, max: 255, default: 128 } },
    apply: solarize,
  },
  pixelate: {
    schema: { block: { kind: "int", min: 2, max: 64, default: 8 } },
    apply: pixelate,
  },
  mirror: {
    schema: { axis: { kind: "enum", choices: ["h", "v", "both"], default: "h" } },
    apply: mirror,
  },
  rotate: {
    schema: { angle: { kind: "int", min: -180, max: 180, default: 0 } },
    apply: rotate,
  },
  grain: {
    schema: { amount: { kind: "float", min: 0, max: 0.5, default: 0.1 } },
    apply: grain,
  },
};

export const FILTER_TYPES = Object.keys(FILTERS) as FilterType[];
