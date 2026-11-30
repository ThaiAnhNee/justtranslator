/**
 * utils/qrTools.ts
 * Tạo QR bằng `qrcode`, đọc QR bằng `jsqr`. Cả hai nạp theo yêu cầu (dynamic import),
 * được đóng gói cùng app và Service Worker precache nên vẫn dùng được offline.
 */
import { lazyModule } from "@/lib/lazy";

export const loadQrcode = lazyModule("QR (qrcode)", async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mod: any = await import("qrcode");
  return (mod.default ?? mod) as typeof import("qrcode");
});

export const loadJsQR = lazyModule("đọc QR (jsqr)", async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mod: any = await import("jsqr");
  return (mod.default ?? mod) as typeof import("jsqr").default;
});

export class QrToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QrToolError";
  }
}

/* ---------------------------- Độ tương phản ------------------------- */

function relativeLuminance(hex: string): number {
  const n = parseInt(hex.replace("#", ""), 16);
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Trả về lời cảnh báo nếu cặp màu có nguy cơ khiến máy quét không đọc được. */
export function colorWarning(dark: string, light: string): string | null {
  if (relativeLuminance(dark) > relativeLuminance(light)) {
    return "Màu chấm đang sáng hơn màu nền. Nhiều ứng dụng quét không đọc được mã kiểu này.";
  }
  if (contrastRatio(dark, light) < 3) {
    return "Độ tương phản giữa chấm và nền thấp, máy quét có thể không đọc được.";
  }
  return null;
}

/* ------------------------------- Quét QR ---------------------------- */

/**
 * Tìm và giải mã QR trong ảnh. Thử vài mức thu nhỏ vì jsQR đôi khi đọc được ở
 * độ phân giải thấp tốt hơn ở độ phân giải cao (ảnh chụp màn hình, ảnh nhiễu).
 * Trả về null nếu không thấy mã.
 */
export async function scanQrFromFile(file: File): Promise<string | null> {
  if (!file.type.startsWith("image/")) throw new QrToolError("Tệp này không phải ảnh.");

  const jsQR = await loadJsQR();
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new QrToolError("Không đọc được ảnh. Hãy thử PNG, JPG hoặc WebP.");
  }

  try {
    for (const maxSide of [1600, 1000, 600]) {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new QrToolError("Trình duyệt không hỗ trợ Canvas 2D.");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bitmap, 0, 0, w, h);

      const { data } = ctx.getImageData(0, 0, w, h);
      const code = jsQR(data, w, h, { inversionAttempts: "attemptBoth" });
      if (code) {
        if (code.binaryData.length > 0) {
          try {
            // Giải mã UTF-8 nghiêm ngặt để tiếng Việt có dấu không bị hỏng.
            return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(code.binaryData));
          } catch {
            /* rơi xuống code.data */
          }
        }
        return code.data;
      }
    }
    return null;
  } finally {
    bitmap.close();
  }
}
