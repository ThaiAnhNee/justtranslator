import { useCallback, useEffect, useRef, useState } from "react";
import type { WorkerIn, WorkerOut } from "@/workers/translate.worker";
import type { ModelInfo } from "@/lib/models";

interface Pending {
  resolve: (text: string) => void;
  reject: (err: Error) => void;
  onPartial?: (text: string) => void;
}

export interface LoadingState {
  modelId: string;
  percent: number;
  file?: string;
}

/** Distributive Omit để giữ nguyên union của WorkerIn. */
type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;

export function useTranslator() {
  const workerRef = useRef<Worker | null>(null);
  const pending = useRef(new Map<number, Pending>());
  const seq = useRef(0);

  const [activeModel, setActiveModel] = useState<string | null>(null);
  const [loading, setLoading] = useState<LoadingState | null>(null);

  const getWorker = useCallback(() => {
    if (!workerRef.current) {
      const worker = new Worker(new URL("../workers/translate.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = (e: MessageEvent<WorkerOut>) => {
        const msg = e.data;
        if (msg.type === "progress") {
          setLoading((prev) => (prev ? { ...prev, percent: msg.percent, file: msg.file } : prev));
          return;
        }
        const job = pending.current.get(msg.id);
        if (!job) return;
        if (msg.type === "partial") job.onPartial?.(msg.text);
        else if (msg.type === "done") {
          pending.current.delete(msg.id);
          job.resolve(msg.text);
        } else if (msg.type === "ready") {
          pending.current.delete(msg.id);
          job.resolve("");
        } else if (msg.type === "error") {
          pending.current.delete(msg.id);
          job.reject(new Error(msg.message));
        }
      };
      worker.onerror = (e) => {
        pending.current.forEach((job) => job.reject(new Error(e.message || "Worker bị lỗi.")));
        pending.current.clear();
      };
      workerRef.current = worker;
    }
    return workerRef.current;
  }, []);

  const call = useCallback(
    (msg: WithoutId<WorkerIn>, onPartial?: (text: string) => void) => {
      const id = ++seq.current;
      const promise = new Promise<string>((resolve, reject) => {
        pending.current.set(id, { resolve, reject, onPartial });
      });
      getWorker().postMessage({ ...msg, id } as WorkerIn);
      return { id, promise };
    },
    [getWorker],
  );

  /** Tải (nếu chưa có) và nạp model. Lần đầu cần mạng, các lần sau đọc từ cache. */
  const loadModel = useCallback(
    async (model: ModelInfo) => {
      setLoading({ modelId: model.id, percent: 0 });
      try {
        await call({ type: "load", modelId: model.id, dtype: model.dtype, offline: !navigator.onLine }).promise;
        setActiveModel(model.id);
      } finally {
        setLoading(null);
      }
    },
    [call],
  );

  const unloadModel = useCallback(async () => {
    await call({ type: "dispose" }).promise;
    setActiveModel(null);
  }, [call]);

  const translate = useCallback(
    (text: string, src: string, tgt: string, onPartial?: (t: string) => void) => {
      const { id, promise } = call({ type: "translate", text, src, tgt }, onPartial);
      return { promise, cancel: () => getWorker().postMessage({ type: "cancel", id } satisfies WorkerIn) };
    },
    [call, getWorker],
  );

  useEffect(
    () => () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    },
    [],
  );

  return { activeModel, loading, loadModel, unloadModel, translate };
}
