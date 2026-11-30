import { useEffect, useRef, useState } from "react";
import { RefreshCw, ScanText, X } from "lucide-react";
import { LibLoadError } from "@/lib/lazy";
import { OCR_LANGS, OcrError, recognizeImage, type OcrLang, type OcrProgress } from "@/utils/ocr";

interface Props {
  /** Nhận văn bản nhận diện được, để điền vào ô nhập của tab chứa nút này. */
  onText: (text: string) => void;
}

export default function OcrButton({ onText }: Props) {
  const [lang, setLang] = useState<OcrLang>("vie+eng");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const lastFile = useRef<File | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Rời tab / đóng trang giữa chừng thì hủy lần nhận diện đang chạy.
  useEffect(() => () => abortRef.current?.abort(), []);

  const run = async (file: File) => {
    lastFile.current = file;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    setInfo(null);
    setProgress({ percent: 0, label: "Đang chuẩn bị" });
    try {
      const result = await recognizeImage(file, lang, setProgress, controller.signal);
      if (!result.text) {
        setError({
          message: "Không nhận ra chữ nào trong ảnh. Hãy thử ảnh rõ nét hơn hoặc đổi ngôn ngữ nhận diện.",
          retry: false,
        });
        return;
      }
      onText(result.text);
      setInfo(
        `Đã điền ${result.text.length.toLocaleString()} ký tự vào ô nhập` +
          (result.confidence < 60
            ? ` · độ tin cậy thấp (${result.confidence}%), hãy kiểm tra lại chữ trước khi dùng.`
            : ` · độ tin cậy ${result.confidence}%.`),
      );
    } catch (e) {
      if (controller.signal.aborted) {
        setInfo("Đã hủy nhận diện.");
      } else if (e instanceof LibLoadError) {
        setError({ message: e.message, retry: true });
      } else if (e instanceof OcrError) {
        setError({ message: e.message, retry: e.retry });
      } else {
        setError({ message: "Không nhận diện được ảnh này. Hãy thử lại.", retry: true });
      }
    } finally {
      setBusy(false);
      setProgress(null);
      abortRef.current = null;
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-line bg-panel p-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm hover:border-signal disabled:opacity-50"
        >
          <ScanText size={16} /> Tải ảnh để lấy chữ (OCR)
        </button>
        <label className="flex items-center gap-2 text-sm text-muted">
          Ngôn ngữ trong ảnh
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value as OcrLang)}
            disabled={busy}
            className="rounded-md border border-line bg-bg px-2 py-1.5 text-sm text-ink"
          >
            {OCR_LANGS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) run(f);
            e.target.value = ""; // cho phép chọn lại cùng một tệp
          }}
        />
      </div>

      {busy && progress && (
        <div aria-live="polite">
          <div className="mb-1 flex items-center justify-between gap-3 text-sm text-muted">
            <span>
              {progress.label} · {progress.percent}%
            </span>
            <button
              onClick={() => abortRef.current?.abort()}
              className="inline-flex items-center gap-1 text-ink hover:text-danger"
            >
              <X size={14} /> Hủy
            </button>
          </div>
          <div
            role="progressbar"
            aria-valuenow={progress.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 overflow-hidden rounded-full bg-line"
          >
            <div className="h-full bg-accent transition-[width]" style={{ width: `${progress.percent}%` }} />
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="space-y-2 text-sm text-danger">
          <p>{error.message}</p>
          {error.retry && lastFile.current && (
            <button
              onClick={() => lastFile.current && run(lastFile.current)}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-ink hover:border-signal"
            >
              <RefreshCw size={14} /> Thử lại
            </button>
          )}
        </div>
      )}

      {info && <p className="text-sm text-muted">{info}</p>}
    </div>
  );
}
