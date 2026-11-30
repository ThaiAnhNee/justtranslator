/**
 * utils/steganography.ts
 * Giấu / đọc văn bản trong ảnh bằng kỹ thuật LSB (Least Significant Bit), thuần Canvas.
 *
 * Cách làm: mỗi kênh R, G, B của một điểm ảnh chứa 1 bit ở vị trí thấp nhất
 * (đổi tối đa 1/255 độ sáng nên mắt thường không nhận ra). Kênh alpha bị bỏ qua.
 *
 * Bố cục dữ liệu (bit đọc/ghi lần lượt theo R,G,B của từng điểm ảnh):
 *   [ "STG1" 4 byte ][ độ dài payload 4 byte ][ CRC32 4 byte ][ payload UTF-8 ]
 * Magic + CRC giúp phân biệt "ảnh không có tin" với "ảnh có tin nhưng bị hỏng".
 *
 * Điều kiện sống còn: ảnh phải được lưu LOSSLESS (PNG). JPG/WebP nén lại sẽ phá bit.
 */

const MAGIC = [0x53, 0x54, 0x47, 0x31]; // "STG1"
const HEADER_BYTES = 12;
const MAX_PIXELS = 24_000_000; // ~24 megapixel, tránh tràn bộ nhớ trên điện thoại

export class StegoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StegoError";
  }
}

const NOT_FOUND = "Không tìm thấy tin ẩn trong ảnh này. Hãy dùng đúng file PNG đã được tạo bởi chế độ Giấu tin.";

/* ------------------------------ CRC32 ------------------------------ */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/* --------------------------- Dung lượng ---------------------------- */

/** Số byte văn bản (UTF-8) tối đa có thể giấu trong ảnh w x h. */
export function capacityBytes(width: number, height: number): number {
  return Math.max(0, Math.floor((width * height * 3) / 8) - HEADER_BYTES);
}

export const utf8Length = (text: string) => new TextEncoder().encode(text).length;

/* ------------------------- Ghi / đọc bit LSB ----------------------- */

/** Bit thứ i nằm ở byte i + floor(i/3) của mảng RGBA (cứ 3 bit thì bỏ qua 1 byte alpha). */
const channelIndex = (bit: number) => bit + Math.floor(bit / 3);

function writeBytes(px: Uint8ClampedArray, bytes: Uint8Array): void {
  const totalBits = bytes.length * 8;
  for (let i = 0; i < totalBits; i++) {
    const bit = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
    const idx = channelIndex(i);
    px[idx] = (px[idx] & 0xfe) | bit;
  }
}

function readBytes(px: Uint8ClampedArray, byteOffset: number, count: number): Uint8Array {
  const out = new Uint8Array(count);
  let bit = byteOffset * 8;
  for (let i = 0; i < count; i++) {
    let v = 0;
    for (let b = 0; b < 8; b++, bit++) v = (v << 1) | (px[channelIndex(bit)] & 1);
    out[i] = v;
  }
  return out;
}

/* ------------------------------ API -------------------------------- */

export function cloneImageData(src: ImageData): ImageData {
  return new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
}

/** Ghi văn bản vào `img` (thay đổi trực tiếp). Ném StegoError nếu không đủ chỗ. */
export function embedText(img: ImageData, text: string): void {
  const payload = new TextEncoder().encode(text);
  if (payload.length === 0) throw new StegoError("Hãy nhập nội dung cần giấu.");
  const cap = capacityBytes(img.width, img.height);
  if (payload.length > cap) {
    throw new StegoError(`Văn bản quá dài: ${payload.length} byte, ảnh này chỉ chứa tối đa ${cap} byte.`);
  }
  const packed = new Uint8Array(HEADER_BYTES + payload.length);
  const view = new DataView(packed.buffer);
  packed.set(MAGIC, 0);
  view.setUint32(4, payload.length);
  view.setUint32(8, crc32(payload));
  packed.set(payload, HEADER_BYTES);
  writeBytes(img.data, packed);
}

/** Đọc lại văn bản đã giấu. Ném StegoError nếu không có tin hoặc dữ liệu hỏng. */
export function extractText(img: ImageData): string {
  if (img.width * img.height * 3 < HEADER_BYTES * 8) throw new StegoError(NOT_FOUND);
  const head = readBytes(img.data, 0, HEADER_BYTES);
  if (!MAGIC.every((m, i) => head[i] === m)) throw new StegoError(NOT_FOUND);

  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const length = view.getUint32(4);
  const crc = view.getUint32(8);
  if (length === 0 || length > capacityBytes(img.width, img.height)) throw new StegoError(NOT_FOUND);

  const payload = readBytes(img.data, HEADER_BYTES, length);
  if (crc32(payload) !== crc) {
    throw new StegoError("Tin ẩn bị hỏng. Ảnh có thể đã bị nén lại, cắt hoặc chỉnh sửa sau khi giấu.");
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(payload);
  } catch {
    throw new StegoError("Dữ liệu trích ra không phải văn bản UTF-8 hợp lệ.");
  }
}

/* ------------------------------ Canvas ----------------------------- */

function makeCanvas(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new StegoError("Trình duyệt không hỗ trợ Canvas 2D.");
  return { canvas, ctx };
}

/**
 * Đọc điểm ảnh gốc, KHÔNG thu nhỏ (thu nhỏ sẽ làm mất bit).
 * Nền trắng được đổ trước để mọi điểm ảnh có alpha = 255: canvas lưu RGB dạng
 * "premultiplied alpha", điểm ảnh trong suốt sẽ bị làm tròn và phá bit LSB.
 */
export async function loadImagePixels(file: File): Promise<ImageData> {
  if (!file.type.startsWith("image/")) throw new StegoError("Tệp này không phải ảnh.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new StegoError("Không đọc được ảnh. Hãy thử PNG, JPG hoặc WebP.");
  }
  try {
    if (bitmap.width * bitmap.height > MAX_PIXELS) {
      throw new StegoError(`Ảnh quá lớn (tối đa khoảng ${MAX_PIXELS / 1_000_000} megapixel).`);
    }
    const { ctx } = makeCanvas(bitmap.width, bitmap.height);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, bitmap.width, bitmap.height);
    ctx.drawImage(bitmap, 0, 0);
    return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

export function imageDataToPng(img: ImageData): Promise<Blob> {
  const { canvas, ctx } = makeCanvas(img.width, img.height);
  ctx.putImageData(img, 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new StegoError("Không tạo được file PNG."))),
      "image/png",
    );
  });
}
