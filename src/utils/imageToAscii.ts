/**
 * utils/imageToAscii.ts
 * Chuyển ảnh thành ASCII chuẩn hoặc Unicode Braille bằng HTML5 Canvas.
 * Ảnh luôn được thu nhỏ về đúng độ phân giải cần thiết TRƯỚC khi đọc điểm ảnh,
 * nên ảnh vài chục megapixel vẫn xử lý trong vài mili-giây.
 */

export type AsciiMode = "ascii" | "braille";

export const MIN_COLS = 50;
export const MAX_COLS = 180;
export const DEFAULT_COLS = 100;

/** Từ đậm nhất đến nhạt nhất, đúng thứ tự người dùng yêu cầu. */
export const ASCII_RAMP = "@#%*+=-:. ";

/** Ô ký tự cao gấp đôi rộng (font mono, line-height 1.2 => 0.6 / 1.2 = 0.5). */
const CHAR_ASPECT = 0.5;
const BRAILLE_BLANK = "\u2800";
/** Bit của từng chấm trong ô Braille 2x4: BITS[dòng][cột]. */
const BRAILLE_BITS = [
  [0x01, 0x08],
  [0x02, 0x10],
  [0x04, 0x20],
  [0x40, 0x80],
];

export class AsciiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AsciiError";
  }
}

export interface AsciiResult {
  text: string;
  cols: number;
  rows: number;
}

export async function decodeImage(file: File): Promise<ImageBitmap> {
  if (!file.type.startsWith("image/")) {
    throw new AsciiError("Tệp này không phải ảnh.");
  }
  try {
    // createImageBitmap tự xoay ảnh theo EXIF.
    return await createImageBitmap(file);
  } catch {
    throw new AsciiError("Không đọc được ảnh. Hãy thử PNG, JPG, WebP hoặc GIF.");
  }
}

function makeCanvas(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new AsciiError("Trình duyệt không hỗ trợ Canvas 2D.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}

/**
 * Thu nhỏ về w x h. Nếu ảnh gốc lớn hơn nhiều lần, chia đôi dần để tránh răng cưa
 * (một lần drawImage từ 4000px xuống 100px sẽ bỏ sót điểm ảnh).
 */
function readScaledGray(src: ImageBitmap, w: number, h: number): Float32Array {
  let source: CanvasImageSource = src;
  let curW = src.width;
  let curH = src.height;
  while (curW / 2 >= w && curH / 2 >= h) {
    const nw = Math.floor(curW / 2);
    const nh = Math.floor(curH / 2);
    const step = makeCanvas(nw, nh);
    step.ctx.drawImage(source, 0, 0, nw, nh);
    source = step.canvas;
    curW = nw;
    curH = nh;
  }

  const { ctx } = makeCanvas(w, h);
  ctx.fillStyle = "#fff"; // vùng trong suốt coi như nền trắng
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const gray = new Float32Array(w * h);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }
  return gray;
}

/** Kéo giãn độ sáng (bỏ 2% hai đầu) để ảnh nhạt/tối vẫn có đủ sắc độ. */
function autoLevels(gray: Float32Array): void {
  const hist = new Uint32Array(256);
  for (const v of gray) hist[Math.min(255, Math.max(0, Math.round(v)))]++;
  const cut = gray.length * 0.02;
  let lo = 0;
  let acc = 0;
  while (lo < 255 && (acc += hist[lo]) < cut) lo++;
  let hi = 255;
  acc = 0;
  while (hi > 0 && (acc += hist[hi]) < cut) hi--;
  if (hi - lo < 16) return; // ảnh gần như một màu: giữ nguyên
  const scale = 255 / (hi - lo);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = Math.min(255, Math.max(0, (gray[i] - lo) * scale));
  }
}

/** Lượng "mực" 0..255: mặc định pixel tối = nhiều mực; invert thì pixel sáng = nhiều mực. */
function toInk(gray: Float32Array, invert: boolean): void {
  for (let i = 0; i < gray.length; i++) gray[i] = invert ? gray[i] : 255 - gray[i];
}

function toAscii(src: ImageBitmap, cols: number, invert: boolean): AsciiResult {
  const rows = Math.max(1, Math.round(cols * (src.height / src.width) * CHAR_ASPECT));
  const ink = readScaledGray(src, cols, rows);
  autoLevels(ink);
  toInk(ink, invert);

  const ramp = Array.from(ASCII_RAMP).reverse(); // 0 = không mực (khoảng trắng)
  const last = ramp.length - 1;
  const lines: string[] = [];
  for (let y = 0; y < rows; y++) {
    let line = "";
    for (let x = 0; x < cols; x++) {
      line += ramp[Math.round((ink[y * cols + x] / 255) * last)];
    }
    lines.push(line);
  }
  return { text: lines.join("\n"), cols, rows };
}

function toBraille(src: ImageBitmap, cols: number, invert: boolean): AsciiResult {
  const gw = cols * 2;
  // Mỗi ô Braille cao 4 chấm; chấm gần như vuông nhờ ô ký tự có tỉ lệ 1:2.
  const rows = Math.max(1, Math.round((gw * (src.height / src.width)) / 4));
  const gh = rows * 4;
  const ink = readScaledGray(src, gw, gh);
  autoLevels(ink);
  toInk(ink, invert);

  // Floyd–Steinberg: biến ảnh xám thành chấm bật/tắt mà vẫn giữ được sắc độ.
  const dots = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      const old = ink[i];
      const on = old >= 128;
      dots[i] = on ? 1 : 0;
      const err = old - (on ? 255 : 0);
      if (x + 1 < gw) ink[i + 1] += (err * 7) / 16;
      if (y + 1 < gh) {
        if (x > 0) ink[i + gw - 1] += (err * 3) / 16;
        ink[i + gw] += (err * 5) / 16;
        if (x + 1 < gw) ink[i + gw + 1] += (err * 1) / 16;
      }
    }
  }

  const lines: string[] = [];
  for (let cy = 0; cy < rows; cy++) {
    let line = "";
    for (let cx = 0; cx < cols; cx++) {
      let bits = 0;
      for (let dy = 0; dy < 4; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          if (dots[(cy * 4 + dy) * gw + cx * 2 + dx]) bits |= BRAILLE_BITS[dy][dx];
        }
      }
      line += bits ? String.fromCharCode(0x2800 + bits) : BRAILLE_BLANK;
    }
    lines.push(line);
  }
  return { text: lines.join("\n"), cols, rows };
}

export function convertImage(
  src: ImageBitmap,
  cols: number,
  mode: AsciiMode,
  invert: boolean,
): AsciiResult {
  const c = Math.min(MAX_COLS, Math.max(MIN_COLS, Math.round(cols)));
  return mode === "braille" ? toBraille(src, c, invert) : toAscii(src, c, invert);
}
