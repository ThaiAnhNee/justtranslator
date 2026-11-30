/**
 * utils/ocr.ts
 * Nhận diện chữ trong ảnh bằng Tesseract.js, chạy hoàn toàn trên thiết bị.
 *
 * - Thư viện nạp theo yêu cầu (lib/lazy.ts): tải chậm/lỗi chỉ ảnh hưởng nút OCR.
 * - Worker, core WASM, dữ liệu ngôn ngữ tự host ở /tesseract (scripts/copy-tesseract.mjs).
 * - Worker được giữ lại 90 giây để các lần OCR liên tiếp nhanh, rồi tự giải phóng bộ nhớ.
 */
import { lazyModule } from "@/lib/lazy";

type TesseractModule = typeof import("tesseract.js");
type TesseractWorker = Awaited<ReturnType<TesseractModule["createWorker"]>>;

export type OcrLang = "vie+eng" | "vie" | "eng";

export const OCR_LANGS: { value: OcrLang; label: string }[] = [
  { value: "vie+eng", label: "Việt + Anh" },
  { value: "vie", label: "Tiếng Việt" },
  { value: "eng", label: "Tiếng Anh" },
];

export class OcrError extends Error {
  constructor(
    message: string,
    /** true = có ý nghĩa khi cho người dùng bấm "Thử lại". */
    public readonly retry = false,
  ) {
    super(message);
    this.name = "OcrError";
  }
}

export interface OcrProgress {
  percent: number;
  label: string;
}

export interface OcrResult {
  text: string;
  confidence: number; // 0..100
}

export const loadTesseract = lazyModule("OCR (Tesseract.js)", async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mod: any = await import("tesseract.js");
  return (mod.default ?? mod) as TesseractModule;
});

/* ----------------------------- Tiến trình --------------------------- */

const PHASES: Record<string, { from: number; to: number; label: string }> = {
  "loading tesseract core": { from: 0, to: 8, label: "Đang nạp bộ nhận diện" },
  "initializing tesseract": { from: 8, to: 10, label: "Đang khởi tạo" },
  "loading language traineddata": { from: 10, to: 22, label: "Đang nạp dữ liệu ngôn ngữ" },
  "initializing api": { from: 22, to: 25, label: "Đang khởi tạo" },
  "recognizing text": { from: 25, to: 100, label: "Đang nhận diện chữ" },
};
const ALIASES: Record<string, string> = {
  "initialized tesseract": "initializing tesseract",
  "loaded language traineddata": "loading language traineddata",
  "initialized api": "initializing api",
};

function mapLog(status: string, progress: number): OcrProgress | null {
  const key = ALIASES[status] ?? status;
  const phase = PHASES[key];
  if (!phase) return null;
  const p = ALIASES[status] ? 1 : Math.min(1, Math.max(0, progress));
  return { percent: Math.round(phase.from + (phase.to - phase.from) * p), label: phase.label };
}

/* ------------------------------- Phiên ------------------------------ */

const IDLE_MS = 90_000;
const INIT_TIMEOUT_MS = 120_000;

let session: { langs: OcrLang; worker: TesseractWorker; idle?: ReturnType<typeof setTimeout> } | null = null;
let listener: ((p: OcrProgress) => void) | null = null;
let busy = false;

async function destroySession() {
  const s = session;
  session = null;
  if (!s) return;
  if (s.idle) clearTimeout(s.idle);
  try {
    await s.worker.terminate();
  } catch {
    /* bỏ qua */
  }
}

async function getWorker(T: TesseractModule, langs: OcrLang): Promise<TesseractWorker> {
  if (session && session.langs === langs) {
    if (session.idle) clearTimeout(session.idle);
    return session.worker;
  }
  await destroySession();

  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new OcrError("Nạp bộ nhận diện chữ quá lâu. Hãy thử lại.", true)),
      INIT_TIMEOUT_MS,
    );
  });

  try {
    const worker = await Promise.race([
      T.createWorker(langs, 1, {
        workerPath: "/tesseract/worker.min.js",
        corePath: "/tesseract/core",
        langPath: "/tesseract/lang",
        workerBlobURL: false, // chạy trực tiếp từ cùng origin để Service Worker/COEP áp dụng đúng
        logger: (m: { status: string; progress: number }) => {
          const p = mapLog(m.status, m.progress);
          if (p) listener?.(p);
        },
      }),
      timeout,
    ]);
    session = { langs, worker };
    return worker;
  } catch (e) {
    if (e instanceof OcrError) throw e;
    throw new OcrError(
      "Không nạp được dữ liệu OCR. Nếu đang offline, hãy kết nối mạng một lần để lưu dữ liệu; " +
        "nếu vẫn lỗi, kiểm tra thư mục public/tesseract (chạy: npm run setup:assets).",
      true,
    );
  } finally {
    clearTimeout(timer!);
  }
}

/* ------------------------------ Tiền xử lý -------------------------- */

/** Đưa ảnh về cỡ hợp lý: quá lớn thì thu nhỏ (nhanh hơn), quá nhỏ thì phóng (chữ rõ hơn). */
async function prepareCanvas(file: File): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new OcrError("Không đọc được ảnh. Hãy thử PNG, JPG hoặc WebP.");
  }
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    const scale = longest > 2600 ? 2600 / longest : longest < 1000 ? Math.min(2, 1000 / longest) : 1;
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new OcrError("Trình duyệt không hỗ trợ Canvas 2D.");
    ctx.fillStyle = "#fff"; // nền trong suốt -> trắng, tránh chữ đen trên nền đen
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, w, h);
    return canvas;
  } finally {
    bitmap.close();
  }
}

function cleanText(raw: string): string {
  return raw
    .normalize("NFC") // gom dấu tiếng Việt về dạng dựng sẵn
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* -------------------------------- API ------------------------------- */

export async function recognizeImage(
  file: File,
  langs: OcrLang,
  onProgress: (p: OcrProgress) => void,
  signal?: AbortSignal,
): Promise<OcrResult> {
  if (!file.type.startsWith("image/")) throw new OcrError("Tệp này không phải ảnh.");
  if (busy) throw new OcrError("Đang có một lần nhận diện khác, hãy đợi xong.");
  busy = true;
  listener = onProgress;

  try {
    onProgress({ percent: 0, label: "Đang nạp thư viện OCR" });
    const T = await loadTesseract();
    if (signal?.aborted) throw new OcrError("Đã hủy.");

    const canvas = await prepareCanvas(file);
    const worker = await getWorker(T, langs);
    if (signal?.aborted) throw new OcrError("Đã hủy.");

    const aborted = new Promise<never>((_, reject) => {
      signal?.addEventListener("abort", () => reject(new OcrError("Đã hủy.")), { once: true });
    });
    const { data } = await Promise.race([worker.recognize(canvas), aborted]);
    return { text: cleanText(data.text), confidence: Math.round(data.confidence) };
  } catch (e) {
    if (signal?.aborted) {
      await destroySession(); // dừng hẳn tiến trình nhận diện đang chạy
      throw new OcrError("Đã hủy.");
    }
    throw e;
  } finally {
    busy = false;
    listener = null;
    if (session) {
      session.idle = setTimeout(() => {
        void destroySession();
      }, IDLE_MS);
    }
  }
}
