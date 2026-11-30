/**
 * workers/translate.worker.ts
 * Chạy Transformers.js trong Web Worker để UI không bị đơ khi tải/khởi tạo/dịch.
 * Giao thức: mọi message đều có `id` để main thread ghép request <-> response.
 */
import { env, pipeline } from "@huggingface/transformers";

export type WorkerIn =
  | { type: "load"; id: number; modelId: string; dtype: string; offline: boolean }
  | { type: "translate"; id: number; text: string; src: string; tgt: string }
  | { type: "cancel"; id: number }
  | { type: "dispose"; id: number };

export type WorkerOut =
  | { type: "progress"; percent: number; file?: string }
  | { type: "ready"; id: number }
  | { type: "partial"; id: number; text: string }
  | { type: "done"; id: number; text: string }
  | { type: "error"; id: number; message: string };

/* ----------------------------- Cấu hình ---------------------------- */

env.allowLocalModels = false; // model lấy từ Hugging Face Hub rồi lưu vào Cache Storage
env.useBrowserCache = true; // Cache Storage "transformers-cache": nguồn dữ liệu khi offline

const wasm = env.backends.onnx.wasm;
if (wasm) {
  // Tự host file .wasm (đã chép vào public/ort bởi scripts/copy-ort.mjs) -> chạy được offline.
  wasm.wasmPaths = `${self.location.origin}/ort/`;
  // Đa luồng cần SharedArrayBuffer, tức là trang phải có COOP + COEP (xem next.config.mjs).
  wasm.numThreads = self.crossOriginIsolated
    ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))
    : 1;
}

type Translator = {
  (text: string, options: Record<string, unknown>): Promise<{ translation_text: string }[]>;
  dispose?: () => Promise<void>;
};

let translator: Translator | null = null;
let currentModel: string | null = null;
const cancelled = new Set<number>();

const post = (msg: WorkerOut) => self.postMessage(msg);
const tick = () => new Promise<void>((r) => setTimeout(r, 0)); // nhường event loop để nhận "cancel"

/* ------------------------------ Tải model -------------------------- */

async function loadModel(msg: Extract<WorkerIn, { type: "load" }>) {
  if (translator && currentModel === msg.modelId) return;
  await disposeModel();

  // Đang offline thì không thử gọi mạng (tránh lỗi fetch treo): chỉ dùng cache.
  env.allowRemoteModels = !msg.offline;

  const files = new Map<string, { loaded: number; total: number }>();
  const progress_callback = (p: { status: string; file?: string; loaded?: number; total?: number }) => {
    if (!p.file) return;
    if (p.status === "progress" && p.total) {
      files.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
    } else if (p.status === "done") {
      const f = files.get(p.file);
      if (f) f.loaded = f.total;
    } else {
      return;
    }
    let loaded = 0;
    let total = 0;
    files.forEach((v) => {
      loaded += v.loaded;
      total += v.total;
    });
    post({ type: "progress", percent: total ? Math.round((loaded / total) * 100) : 0, file: p.file });
  };

  // `as any`: kiểu trả về của pipeline() quá phức tạp, TS dễ báo "union type too complex".
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  translator = (await (pipeline as any)("translation", msg.modelId, {
    dtype: msg.dtype, // "q8" -> file *_quantized.onnx (nhỏ hơn ~4 lần)
    device: "wasm", // ổn định nhất; có thể thử "webgpu" cho model hỗ trợ
    progress_callback,
  })) as Translator;
  currentModel = msg.modelId;
}

async function disposeModel() {
  try {
    await translator?.dispose?.();
  } catch {
    /* bỏ qua */
  }
  translator = null;
  currentModel = null;
}

/* -------------------------------- Dịch ----------------------------- */

const splitSentences = (line: string) =>
  line
    .split(/(?<=[.!?。！？…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

async function translate(msg: Extract<WorkerIn, { type: "translate" }>) {
  if (!translator) throw new Error("Chưa nạp model dịch.");
  const lines = msg.text.split("\n");
  const out: string[] = [];

  for (const line of lines) {
    if (!line.trim()) {
      out.push("");
      continue;
    }
    const parts: string[] = [];
    // Dịch từng câu: model seq2seq bị giới hạn độ dài, đoạn dài dễ bị cắt cụt.
    for (const sentence of splitSentences(line)) {
      await tick();
      if (cancelled.has(msg.id)) {
        cancelled.delete(msg.id);
        post({ type: "done", id: msg.id, text: [...out, parts.join(" ")].join("\n") });
        return;
      }
      const res = await translator(sentence, {
        src_lang: msg.src,
        tgt_lang: msg.tgt,
        max_new_tokens: 256,
      });
      parts.push(res[0]?.translation_text ?? "");
    }
    out.push(parts.join(" "));
    post({ type: "partial", id: msg.id, text: out.join("\n") });
  }
  post({ type: "done", id: msg.id, text: out.join("\n") });
}

/* ------------------------------ Dispatcher ------------------------- */

self.onmessage = async (e: MessageEvent<WorkerIn>) => {
  const msg = e.data;
  try {
    switch (msg.type) {
      case "load":
        await loadModel(msg);
        post({ type: "ready", id: msg.id });
        break;
      case "translate":
        await translate(msg);
        break;
      case "cancel":
        cancelled.add(msg.id);
        break;
      case "dispose":
        await disposeModel();
        post({ type: "ready", id: msg.id });
        break;
    }
  } catch (err) {
    post({
      type: "error",
      id: msg.id,
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
