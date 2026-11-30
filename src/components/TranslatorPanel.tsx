import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, Copy, Languages, Loader2, Square } from "lucide-react";
import OcrButton from "@/components/OcrButton";
import { LANGUAGES, MODELS, getModel, langCodeFor } from "@/lib/models";
import type { InstalledMap } from "@/lib/modelCache";
import type { useTranslator } from "@/hooks/useTranslator";

interface Props {
  tr: ReturnType<typeof useTranslator>;
  installed: InstalledMap;
  onOpenManager: () => void;
}

export default function TranslatorPanel({ tr, installed, onOpenManager }: Props) {
  const { activeModel, loading, loadModel, translate } = tr;
  const installedIds = MODELS.filter((m) => installed[m.id]).map((m) => m.id);

  const [modelId, setModelId] = useState<string>("");
  const [src, setSrc] = useState("vi");
  const [tgt, setTgt] = useState("en");
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);

  // Tự chọn model đã tải đầu tiên; nếu model đang chọn bị xóa thì chọn lại.
  useEffect(() => {
    if (!installedIds.includes(modelId)) setModelId(installedIds[0] ?? "");
  }, [installedIds.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  // Nạp model đã chọn vào worker (đọc từ cache, không cần mạng).
  useEffect(() => {
    const model = getModel(modelId);
    if (!model || activeModel === modelId || loading) return;
    loadModel(model).catch((e: Error) => setError(e.message));
  }, [modelId, activeModel]); // eslint-disable-line react-hooks/exhaustive-deps

  const ready = !!modelId && activeModel === modelId;
  const noModel = installedIds.length === 0;

  const run = async () => {
    const model = getModel(modelId);
    if (!model || !input.trim() || !ready) return;
    setError(null);
    setBusy(true);
    setOutput("");
    try {
      const job = translate(input, langCodeFor(model, src), langCodeFor(model, tgt), setOutput);
      cancelRef.current = job.cancel;
      setOutput(await job.promise);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không dịch được.");
    } finally {
      cancelRef.current = null;
      setBusy(false);
    }
  };

  const swap = () => {
    setSrc(tgt);
    setTgt(src);
    setInput(output);
    setOutput(input);
  };

  const select = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm";

  return (
    <div className="space-y-4">
      {noModel ? (
        <div className="rounded-xl border border-dashed border-line bg-panel p-8 text-center">
          <Languages className="mx-auto text-muted" size={28} />
          <h2 className="mt-3 text-lg font-semibold">Chưa có gói ngôn ngữ nào</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            Tải một gói khi đang có mạng. Sau đó bạn có thể dịch mà không cần Internet. Trong lúc chờ, bạn vẫn có thể
            lấy chữ từ ảnh (OCR) ở bên dưới.
          </p>
          <button
            onClick={onOpenManager}
            className="mt-4 rounded-md bg-signal px-4 py-2 text-sm font-medium text-bg"
          >
            Mở quản lý gói ngôn ngữ
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-muted">
              Model
              <select value={modelId} onChange={(e) => setModelId(e.target.value)} className={select}>
                {installedIds.map((id) => (
                  <option key={id} value={id}>
                    {getModel(id)?.label}
                  </option>
                ))}
              </select>
            </label>
            <span className="text-sm text-muted" aria-live="polite">
              {loading ? `Đang nạp model… ${loading.percent}%` : ready ? "Sẵn sàng" : "Đang chuẩn bị"}
            </span>
          </div>

          <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <select aria-label="Ngôn ngữ nguồn" value={src} onChange={(e) => setSrc(e.target.value)} className={select}>
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
            <button
              onClick={swap}
              aria-label="Đổi chiều dịch"
              className="mx-auto rounded-full border border-line bg-panel p-2 hover:border-signal"
            >
              <ArrowLeftRight size={16} />
            </button>
            <select aria-label="Ngôn ngữ đích" value={tgt} onChange={(e) => setTgt(e.target.value)} className={select}>
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
        </>
      )}

      {/* OCR: chữ nhận diện được tự điền vào ô nhập bên dưới, sau đó bấm Dịch */}
      <OcrButton
        onText={(text) => {
          setInput(text);
          setOutput("");
          setError(null);
        }}
      />

      <div className={noModel ? "" : "grid gap-4 md:grid-cols-2"}>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) run();
          }}
          placeholder={
            noModel ? "Dán văn bản hoặc lấy chữ từ ảnh bằng OCR" : "Nhập văn bản cần dịch (Ctrl + Enter để dịch)"
          }
          rows={9}
          className="w-full resize-y rounded-xl border border-line bg-panel p-4 text-base leading-relaxed"
        />
        {!noModel && (
          <div className="relative">
            <textarea
              readOnly
              value={output}
              placeholder="Bản dịch sẽ hiện ở đây"
              rows={9}
              className="w-full resize-y rounded-xl border border-line bg-panel p-4 text-base leading-relaxed"
            />
            {output && (
              <button
                onClick={() => navigator.clipboard.writeText(output)}
                aria-label="Sao chép bản dịch"
                className="absolute right-3 top-3 rounded-md border border-line bg-bg p-1.5 text-muted hover:text-ink"
              >
                <Copy size={14} />
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {!noModel && (
        <div className="flex items-center gap-3">
          {busy ? (
            <button
              onClick={() => cancelRef.current?.()}
              className="inline-flex items-center gap-2 rounded-md border border-line px-4 py-2 text-sm"
            >
              <Square size={14} /> Dừng
            </button>
          ) : (
            <button
              onClick={run}
              disabled={!ready || !input.trim()}
              className="inline-flex items-center gap-2 rounded-md bg-accent px-5 py-2 text-sm font-semibold text-accent-ink disabled:opacity-50"
            >
              Dịch
            </button>
          )}
          {busy && <Loader2 size={16} className="animate-spin text-muted" />}
        </div>
      )}
    </div>
  );
}
