import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Check, Contrast, Copy, Download, Upload } from "lucide-react";
import {
  AsciiError,
  DEFAULT_COLS,
  MAX_COLS,
  MIN_COLS,
  convertImage,
  decodeImage,
  type AsciiMode,
} from "@/utils/imageToAscii";

// Font mono của app không có chữ nổi => chỉ định font có Braille để các ô rộng bằng nhau.
const BRAILLE_FONT = '"DejaVu Sans Mono", Menlo, Consolas, "Noto Sans Symbols 2", "Segoe UI Symbol", monospace';
const ASCII_FONT = "var(--font-mono), ui-monospace, monospace";

export default function AsciiPanel() {
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [cols, setCols] = useState(DEFAULT_COLS);
  const [mode, setMode] = useState<AsciiMode>("ascii");
  const [invert, setInvert] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const bitmapRef = useRef<ImageBitmap | null>(null);
  const urlRef = useRef<string | null>(null);

  // Kéo thanh trượt mượt: UI cập nhật ngay, phần chuyển đổi nặng chạy sau.
  const deferredCols = useDeferredValue(cols);

  const result = useMemo(
    () => (bitmap ? convertImage(bitmap, deferredCols, mode, invert) : null),
    [bitmap, deferredCols, mode, invert],
  );

  useEffect(
    () => () => {
      bitmapRef.current?.close();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  const handleFile = async (file: File | undefined | null) => {
    if (!file) return;
    setError(null);
    try {
      const next = await decodeImage(file);
      bitmapRef.current?.close();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      bitmapRef.current = next;
      urlRef.current = URL.createObjectURL(file);
      setBitmap(next);
      setPreviewUrl(urlRef.current);
      setFileName(file.name);
    } catch (e) {
      setError(e instanceof AsciiError ? e.message : "Không mở được ảnh.");
    }
  };

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Trình duyệt không cho phép sao chép. Hãy chọn văn bản và sao chép thủ công.");
    }
  };

  const download = () => {
    if (!result) return;
    const base = fileName.replace(/\.[^.]+$/, "") || "image";
    const blob = new Blob([result.text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${base}-${mode === "braille" ? "braille" : "ascii"}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const outlined =
    "inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm hover:border-signal disabled:opacity-50";

  return (
    <div className="space-y-4">
      <div
        role="button"
        tabIndex={0}
        aria-label="Chọn ảnh hoặc thả ảnh vào đây"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFile(e.dataTransfer.files[0]);
        }}
        className={`flex cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed p-6 text-center transition-colors sm:flex-row sm:text-left ${
          dragging ? "border-signal bg-signal/10" : "border-line bg-panel hover:border-signal"
        }`}
      >
        {previewUrl ? (
          <img src={previewUrl} alt="Ảnh gốc" className="size-20 shrink-0 rounded-md object-cover" />
        ) : (
          <Upload className="shrink-0 text-muted" size={28} />
        )}
        <div className="min-w-0">
          <p className="font-medium">{fileName || "Thả ảnh vào đây hoặc bấm để chọn tệp"}</p>
          <p className="text-sm text-muted">
            {fileName ? "Bấm hoặc thả ảnh khác để thay thế." : "PNG, JPG, WebP, GIF. Ảnh được xử lý ngay trên máy bạn."}
          </p>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            handleFile(e.target.files?.[0]);
            e.target.value = ""; // cho phép chọn lại cùng một tệp
          }}
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <div className="grid gap-4 rounded-xl border border-line bg-panel p-4 md:grid-cols-[auto_1fr_auto] md:items-center">
        <div role="group" aria-label="Kiểu ký tự" className="inline-flex rounded-lg border border-line bg-bg p-1">
          {(
            [
              ["ascii", "ASCII chuẩn"],
              ["braille", "Braille"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              onClick={() => setMode(value)}
              aria-pressed={mode === value}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                mode === value ? "bg-signal text-bg" : "text-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="text-sm">
          Độ rộng: <strong>{cols}</strong> ký tự
          <input
            type="range"
            min={MIN_COLS}
            max={MAX_COLS}
            value={cols}
            onChange={(e) => setCols(Number(e.target.value))}
            className="mt-2 block w-full accent-[var(--signal)]"
          />
        </label>

        <button
          onClick={() => setInvert((v) => !v)}
          aria-pressed={invert}
          title="Bật khi xem trên nền tối (chữ sáng trên nền tối)"
          className={`inline-flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm ${
            invert ? "border-signal bg-signal/15" : "border-line hover:border-signal"
          }`}
        >
          <Contrast size={16} /> Đảo màu
        </button>
      </div>

      {result ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-muted">
              {result.cols} × {result.rows} ký tự
            </span>
            <div className="flex gap-2">
              <button onClick={copy} className={outlined}>
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? "Đã sao chép" : "Sao chép kết quả"}
              </button>
              <button onClick={download} className={outlined}>
                <Download size={16} /> Tải về .txt
              </button>
            </div>
          </div>

          {/* container query: chữ tự co theo bề rộng khung nên luôn vừa màn hình điện thoại */}
          <div className="overflow-x-auto rounded-xl border border-line bg-panel p-4 [container-type:inline-size]">
            <pre
              aria-label="Kết quả ASCII"
              className="m-0 whitespace-pre text-ink"
              style={{
                fontFamily: mode === "braille" ? BRAILLE_FONT : ASCII_FONT,
                fontSize: `min(14px, calc(100cqw / ${result.cols * (mode === "braille" ? 0.65 : 0.62)}))`,
                lineHeight: 1.2,
              }}
            >
              {result.text}
            </pre>
          </div>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">
          Chọn một ảnh để xem kết quả. Dùng thanh trượt để đổi độ chi tiết.
        </p>
      )}
    </div>
  );
}
