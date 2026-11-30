/**
 * Transformers.js lưu file model vào Cache Storage tên "transformers-cache",
 * mỗi file là một Request có URL dạng:
 *   https://huggingface.co/<repo>/resolve/main/onnx/encoder_model_quantized.onnx
 * Từ đó ta liệt kê / xóa theo từng repo mà không cần chạm vào worker.
 */
export const MODEL_CACHE_NAME = "transformers-cache";

export type InstalledMap = Record<string, { bytes: number }>;

const hasCaches = () => typeof caches !== "undefined";

export async function listInstalledModels(modelIds: string[]): Promise<InstalledMap> {
  if (!hasCaches()) return {};
  const cache = await caches.open(MODEL_CACHE_NAME);
  const requests = await cache.keys();
  const result: InstalledMap = {};

  for (const id of modelIds) {
    const mine = requests.filter((r) => r.url.includes(`/${id}/resolve/`));
    // Cần ít nhất encoder + decoder .onnx: file chỉ được ghi vào cache khi tải xong.
    if (mine.filter((r) => r.url.endsWith(".onnx")).length < 2) continue;

    let bytes = 0;
    for (const req of mine) {
      const res = await cache.match(req);
      if (!res) continue;
      const len = Number(res.headers.get("content-length"));
      bytes += Number.isFinite(len) && len > 0 ? len : (await res.clone().blob()).size;
    }
    result[id] = { bytes };
  }
  return result;
}

export async function deleteModelFiles(modelId: string): Promise<number> {
  if (!hasCaches()) return 0;
  const cache = await caches.open(MODEL_CACHE_NAME);
  const requests = await cache.keys();
  let removed = 0;
  for (const req of requests) {
    if (req.url.includes(`/${modelId}/resolve/`) && (await cache.delete(req))) removed++;
  }
  return removed;
}

export async function getStorageEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (!navigator.storage?.estimate) return null;
  const { usage = 0, quota = 0 } = await navigator.storage.estimate();
  return { usage, quota };
}

/** Xin trình duyệt không tự xóa model khi thiếu dung lượng (quan trọng trên iOS/Safari). */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}
