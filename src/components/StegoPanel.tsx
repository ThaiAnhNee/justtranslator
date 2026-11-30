import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, Loader2 } from "lucide-react";
import ImageDropzone from "@/components/ImageDropzone";
import {
  StegoError,
  capacityBytes,
  cloneImageData,
  embedText,
  extractText,
  imageDataToPng,
  loadImagePixels,
  utf8Length,
} from "@/utils/steganography";

const errMsg = (e: unknown) => (e instanceof StegoError ? e.message : "Đã xảy ra lỗi không xác định.");

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const outlined =
  "inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm hover:border-signal disabled:opacity-50";

/* ------------------------------ Giấu tin ---------------------------- */

function EncodeView() {
  const [file, setFile] = useState<File | null>(null);
  const [pixels, setPixels] = useState<ImageData | null>(null);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; blob: Blob } | null>(null);

  const loadId = useRef(0);
  const resultUrl = useRef<string | null>(null);

  const clearResult = () => {
    if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
    resultUrl.current = null;
    setResult(null);
  };

  useEffect(
    () => () => {
      if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
    },
    [],
  );

  const handleFile = async (f: File) => {
    const id = ++loadId.current;
    setFile(f);
    setPixels(null);
    setError(null);
    setWarning(null);
    clearResult();
    try {
      const px = await loadImagePixels(f);
      if (id === loadId.current) setPixels(px);
    } catch (e) {
      if (id !== loadId.current) return;
      setFile(null);
      setError(errMsg(e));
    }
  };

  const secretBytes = useMemo(() => utf8Length(secret), [secret]);
  const capacity = pixels ? capacityBytes(pixels.width, pixels.height) : 0;
  const tooLong = !!pixels && secretBytes > capacity;
  const ratio = capacity > 0 ? Math.min(1, secretBytes / capacity) : 0;

  const hide = async () => {
    if (!pixels || !secret) return;
    setBusy(true);
    setError(null);
    setWarning(null);
    clearResult();
    try {
      const work = cloneImageData(pixels);
      embedText(work, secret);
      const blob = await imageDataToPng(work);

      // Kiểm tra vòng đầy đủ: PNG -> điểm ảnh -> văn bản. Phát hiện trình duyệt chống
      // theo dõi canvas (Brave, Firefox resistFingerprinting) làm nhiễu bit LSB.
      let intact = false;
      try {
        const check = await loadImagePixels(new File([blob], "check.png", { type: "image/png" }));
        intact = extractText(check) === secret;
      } catch {
        intact = false;
      }
      if (!intact) {
        setWarning(
          "Kiểm tra lại cho thấy ảnh không giữ nguyên được tin ẩn. Trình duyệt có thể đang chống theo dõi canvas (Brave, Firefox bật resistFingerprinting). Hãy tắt tính năng đó cho trang này rồi thử lại.",
        );
      }
      const url = URL.createObjectURL(blob);
      resultUrl.current = url;
      setResult({ url, blob });
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const base = file?.name.replace(/\.[^.]+$/, "") || "image";

  return (
    <div className="space-y-4">
      <ImageDropzone file={file} onFile={handleFile} hint="PNG, JPG hoặc WebP. Ảnh càng lớn thì giấu được càng nhiều chữ." />

      <label className="block text-sm font-medium">
        Nội dung bí mật
        <textarea
          value={secret}
          onChange={(e) => {
            setSecret(e.target.value);
            clearResult();
          }}
          rows={5}
          placeholder="Ví dụ: Hẹn gặp lúc 7 giờ ở quán cà phê"
          className="mt-1 w-full resize-y rounded-xl border border-line bg-panel p-4 text-base leading-relaxed"
        />
      </label>

      {pixels && (
        <div>
          <div className="mb-1 flex justify-between text-sm text-muted">
            <span>
              Ảnh {pixels.width} × {pixels.height} px
            </span>
            <span className={tooLong ? "text-danger" : undefined}>
              {secretBytes.toLocaleString()} / {capacity.toLocaleString()} byte
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={Math.round(ratio * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 overflow-hidden rounded-full bg-line"
          >
            <div className={`h-full ${tooLong ? "bg-danger" : "bg-signal"}`} style={{ width: `${ratio * 100}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted">Tiếng Việt có dấu chiếm 2–3 byte cho mỗi chữ có dấu.</p>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <button
        onClick={hide}
        disabled={!pixels || !secret || tooLong || busy}
        className="inline-flex items-center gap-2 rounded-md bg-accent px-5 py-2 text-sm font-semibold text-accent-ink disabled:opacity-50"
      >
        {busy && <Loader2 size={16} className="animate-spin" />}
        Giấu tin và tạo ảnh PNG
      </button>

      {result && (
        <div className="space-y-3 rounded-xl border border-line bg-panel p-4">
          {warning && (
            <p role="alert" className="text-sm text-danger">
              {warning}
            </p>
          )}
          <img src={result.url} alt="Ảnh đã giấu tin" className="max-h-64 max-w-full rounded-md object-contain" />
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => downloadBlob(result.blob, `${base}-stego.png`)} className={outlined}>
              <Download size={16} /> Tải ảnh PNG
            </button>
            <p className="text-sm text-muted">
              Đừng gửi qua Zalo, Messenger hay mạng xã hội nếu chúng nén ảnh: tin ẩn sẽ mất. Hãy gửi dưới dạng tệp.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------- Đọc tin ---------------------------- */

function DecodeView() {
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const runId = useRef(0);

  const handleFile = async (f: File) => {
    const id = ++runId.current;
    setFile(f);
    setText(null);
    setError(null);
    setNote(
      f.type === "image/png"
        ? null
        : "Ảnh này không phải PNG. Định dạng nén (JPG, WebP) thường làm mất tin ẩn, nhưng vẫn thử đọc.",
    );
    setBusy(true);
    try {
      const px = await loadImagePixels(f);
      const out = extractText(px);
      if (id === runId.current) setText(out);
    } catch (e) {
      if (id === runId.current) setError(errMsg(e));
    } finally {
      if (id === runId.current) setBusy(false);
    }
  };

  const copy = async () => {
    if (text === null) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Trình duyệt không cho phép sao chép. Hãy chọn văn bản và sao chép thủ công.");
    }
  };

  return (
    <div className="space-y-4">
      <ImageDropzone file={file} onFile={handleFile} hint="Chọn file PNG đã được giấu tin để đọc nội dung." />

      {busy && (
        <p className="inline-flex items-center gap-2 text-sm text-muted">
          <Loader2 size={16} className="animate-spin" /> Đang đọc ảnh…
        </p>
      )}
      {note && <p className="text-sm text-muted">{note}</p>}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {text !== null && (
        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-sm font-medium">Tin ẩn tìm thấy</span>
            <button onClick={copy} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "Đã sao chép" : "Sao chép"}
            </button>
          </div>
          <textarea
            readOnly
            value={text}
            rows={6}
            className="w-full resize-y rounded-xl border border-line bg-panel p-4 text-base leading-relaxed"
          />
        </div>
      )}
    </div>
  );
}

/* --------------------------------- Tab ------------------------------ */

type Mode = "encode" | "decode";

export default function StegoPanel() {
  const [mode, setMode] = useState<Mode>("encode");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Chế độ" className="inline-flex rounded-lg border border-line bg-panel p-1">
          {(
            [
              ["encode", "Giấu tin"],
              ["decode", "Đọc tin"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              onClick={() => setMode(value)}
              aria-pressed={mode === value}
              className={`rounded-md px-4 py-1.5 text-sm font-medium ${
                mode === value ? "bg-signal text-bg" : "text-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted">Giấu chữ vào bit cuối của điểm ảnh (LSB), mắt thường không phân biệt được.</p>
      </div>

      {/* Giữ cả hai view trong DOM để không mất ảnh/nội dung đã nhập khi đổi chế độ */}
      <div hidden={mode !== "encode"}>
        <EncodeView />
      </div>
      <div hidden={mode !== "decode"}>
        <DecodeView />
      </div>
    </div>
  );
}
