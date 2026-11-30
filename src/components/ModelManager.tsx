import { useEffect, useRef, useState } from "react";
import { Download, HardDrive, Loader2, Trash2, X } from "lucide-react";
import { MODELS, type ModelInfo } from "@/lib/models";
import {
  formatBytes,
  getStorageEstimate,
  requestPersistentStorage,
  type InstalledMap,
} from "@/lib/modelCache";
import type { LoadingState } from "@/hooks/useTranslator";

interface Props {
  open: boolean;
  onClose: () => void;
  installed: InstalledMap;
  loading: LoadingState | null;
  online: boolean;
  error: string | null;
  onDownload: (model: ModelInfo) => void;
  onDelete: (model: ModelInfo) => void;
}

export default function ModelManager({
  open,
  onClose,
  installed,
  loading,
  online,
  error,
  onDownload,
  onDelete,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.showModal();
      getStorageEstimate().then(setStorage);
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open, installed]);

  const handleDownload = async (model: ModelInfo) => {
    setPersisted(await requestPersistentStorage());
    onDownload(model);
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className="m-auto w-[min(640px,92vw)] rounded-xl border border-line bg-panel p-0 text-ink shadow-xl"
    >
      <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
        <div>
          <h2 className="text-lg font-semibold">Quản lý gói ngôn ngữ</h2>
          <p className="mt-1 text-sm text-muted">
            Tải một lần khi có mạng, sau đó dịch hoàn toàn offline. Xóa gói để lấy lại dung lượng.
          </p>
        </div>
        <button onClick={onClose} aria-label="Đóng" className="rounded-md p-1.5 text-muted hover:bg-bg">
          <X size={18} />
        </button>
      </div>

      <div className="space-y-3 px-5 py-4">
        {storage && (
          <div className="flex items-center gap-2 text-sm text-muted">
            <HardDrive size={16} />
            <span>
              Đang dùng {formatBytes(storage.usage)} / {formatBytes(storage.quota)} dung lượng cho phép
              {persisted === false && " · trình duyệt chưa cấp quyền lưu trữ bền vững"}
            </span>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-md border border-danger/40 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}

        <ul className="space-y-3">
          {MODELS.map((model) => {
            const isInstalled = !!installed[model.id];
            const isLoading = loading?.modelId === model.id;
            const busy = !!loading;
            return (
              <li key={model.id} className="rounded-lg border border-line bg-bg/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">{model.label}</p>
                    <p className="text-sm text-muted">
                      {isInstalled
                        ? `Đã tải · ${formatBytes(installed[model.id].bytes)}`
                        : `Chưa tải · ${model.sizeHint}`}
                    </p>
                  </div>
                  {isInstalled ? (
                    <button
                      onClick={() => onDelete(model)}
                      disabled={busy}
                      className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm hover:border-danger hover:text-danger disabled:opacity-50"
                    >
                      <Trash2 size={16} /> Xóa
                    </button>
                  ) : (
                    <button
                      onClick={() => handleDownload(model)}
                      disabled={busy || !online}
                      title={online ? undefined : "Cần kết nối Internet để tải"}
                      className="inline-flex items-center gap-2 rounded-md bg-signal px-3 py-2 text-sm font-medium text-bg disabled:opacity-50"
                    >
                      {isLoading ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                      {isLoading ? "Đang tải" : "Tải về"}
                    </button>
                  )}
                </div>
                <p className="mt-2 text-sm text-muted">{model.description}</p>

                {isLoading && (
                  <div className="mt-3">
                    <div
                      role="progressbar"
                      aria-valuenow={loading.percent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-2 overflow-hidden rounded-full bg-line"
                    >
                      <div
                        className="h-full bg-accent transition-[width]"
                        style={{ width: `${loading.percent}%` }}
                      />
                    </div>
                    <p className="mt-1 truncate text-xs text-muted">
                      {loading.percent}% · {loading.file?.split("/").pop() ?? "đang chuẩn bị"}
                    </p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {!online && (
          <p className="text-sm text-muted">Bạn đang offline: chỉ có thể xóa hoặc dùng các gói đã tải.</p>
        )}
      </div>
    </dialog>
  );
}
