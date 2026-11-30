import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { EyeOff, ImageIcon, KeyRound, Languages, Library, QrCode, WifiOff } from "lucide-react";
import AsciiPanel from "@/components/AsciiPanel";
import CipherPanel from "@/components/CipherPanel";
import ModelManager from "@/components/ModelManager";
import QrPanel from "@/components/QrPanel";
import StegoPanel from "@/components/StegoPanel";
import TabBoundary from "@/components/TabBoundary";
import TranslatorPanel from "@/components/TranslatorPanel";
import { useTranslator } from "@/hooks/useTranslator";
import { MODELS, type ModelInfo } from "@/lib/models";
import { deleteModelFiles, listInstalledModels, type InstalledMap } from "@/lib/modelCache";

function useOnline() {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener("online", cb);
      window.addEventListener("offline", cb);
      return () => {
        window.removeEventListener("online", cb);
        window.removeEventListener("offline", cb);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

type Tab = "translate" | "cipher" | "ascii" | "stego" | "qr";

export default function App() {
  const [tab, setTab] = useState<Tab>("translate");
  const [managerOpen, setManagerOpen] = useState(false);
  const [installed, setInstalled] = useState<InstalledMap>({});
  const [managerError, setManagerError] = useState<string | null>(null);
  const online = useOnline();
  const tr = useTranslator();

  const refresh = useCallback(async () => {
    setInstalled(await listInstalledModels(MODELS.map((m) => m.id)));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleDownload = async (model: ModelInfo) => {
    setManagerError(null);
    try {
      await tr.loadModel(model);
    } catch (e) {
      setManagerError(e instanceof Error ? e.message : "Không tải được gói ngôn ngữ.");
    } finally {
      refresh();
    }
  };

  const handleDelete = async (model: ModelInfo) => {
    if (!window.confirm(`Xóa gói "${model.label}"? Bạn sẽ cần mạng để tải lại.`)) return;
    if (tr.activeModel === model.id) await tr.unloadModel();
    await deleteModelFiles(model.id);
    refresh();
  };

  const tabClass = (t: Tab) =>
    `inline-flex shrink-0 items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
      tab === t ? "bg-signal text-bg" : "text-muted hover:text-ink"
    }`;

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dịch & Mật mã</h1>
          <p className="text-sm text-muted">Mọi thứ chạy trên thiết bị của bạn, không gửi dữ liệu đi đâu.</p>
        </div>
        <div className="flex items-center gap-3">
          {!online && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-3 py-1 text-xs text-muted">
              <WifiOff size={14} /> Offline
            </span>
          )}
          <button
            onClick={() => setManagerOpen(true)}
            className="inline-flex items-center gap-2 rounded-md border border-line bg-panel px-3 py-2 text-sm hover:border-signal"
          >
            <Library size={16} /> Gói ngôn ngữ
          </button>
        </div>
      </header>

      <div
        role="tablist"
        aria-label="Chức năng"
        className="inline-flex w-fit max-w-full overflow-x-auto rounded-lg border border-line bg-panel p-1"
      >
        <button role="tab" aria-selected={tab === "translate"} onClick={() => setTab("translate")} className={tabClass("translate")}>
          <Languages size={16} /> Dịch
        </button>
        <button role="tab" aria-selected={tab === "cipher"} onClick={() => setTab("cipher")} className={tabClass("cipher")}>
          <KeyRound size={16} /> Mật mã
        </button>
        <button role="tab" aria-selected={tab === "ascii"} onClick={() => setTab("ascii")} className={tabClass("ascii")}>
          <ImageIcon size={16} /> Image to ASCII
        </button>
        <button role="tab" aria-selected={tab === "stego"} onClick={() => setTab("stego")} className={tabClass("stego")}>
          <EyeOff size={16} /> Steganography
        </button>
        <button role="tab" aria-selected={tab === "qr"} onClick={() => setTab("qr")} className={tabClass("qr")}>
          <QrCode size={16} /> QR Studio
        </button>
      </div>

      <section role="tabpanel" className="flex-1">
        {/* Giữ mọi panel trong DOM để không mất nội dung đang nhập / ảnh đã chọn khi đổi tab.
            Mỗi panel có error boundary riêng: một tab lỗi không làm trắng cả trang. */}
        <div hidden={tab !== "translate"}>
          <TabBoundary name="Dịch">
            <TranslatorPanel tr={tr} installed={installed} onOpenManager={() => setManagerOpen(true)} />
          </TabBoundary>
        </div>
        <div hidden={tab !== "cipher"}>
          <TabBoundary name="Mật mã">
            <CipherPanel />
          </TabBoundary>
        </div>
        <div hidden={tab !== "ascii"}>
          <TabBoundary name="Image to ASCII">
            <AsciiPanel />
          </TabBoundary>
        </div>
        <div hidden={tab !== "stego"}>
          <TabBoundary name="Steganography">
            <StegoPanel />
          </TabBoundary>
        </div>
        <div hidden={tab !== "qr"}>
          <TabBoundary name="QR Studio">
            <QrPanel />
          </TabBoundary>
        </div>
      </section>

      <ModelManager
        open={managerOpen}
        onClose={() => setManagerOpen(false)}
        installed={installed}
        loading={tr.loading}
        online={online}
        error={managerError}
        onDownload={handleDownload}
        onDelete={handleDelete}
      />
    </main>
  );
}
