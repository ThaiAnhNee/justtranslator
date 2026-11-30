import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, Loader2, RefreshCw } from "lucide-react";
import ImageDropzone from "@/components/ImageDropzone";
import { LibLoadError } from "@/lib/lazy";
import { QrToolError, colorWarning, loadQrcode, scanQrFromFile } from "@/utils/qrTools";

type Ecl = "L" | "M" | "Q" | "H";
const ECL_LABELS: Record<Ecl, string> = {
  L: "L: sửa lỗi ~7%, mã gọn nhất",
  M: "M: sửa lỗi ~15%",
  Q: "Q: sửa lỗi ~25%",
  H: "H: sửa lỗi ~30%, mã dày nhất",
};

function friendlyError(e: unknown): string {
  if (e instanceof LibLoadError || e instanceof QrToolError) return e.message;
  const msg = e instanceof Error ? e.message : "";
  if (/too big|amount of data/i.test(msg)) {
    return "Văn bản quá dài để đưa vào mã QR (tối đa khoảng 2.900 ký tự, ít hơn khi mức sửa lỗi cao). Hãy rút gọn hoặc giảm mức sửa lỗi.";
  }
  return "Không xử lý được. Hãy thử lại.";
}

const field = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm";

/* ------------------------------ Tạo mã QR --------------------------- */

function QrMaker() {
  const [text, setText] = useState("");
  const [dark, setDark] = useState("#11302e");
  const [light, setLight] = useState("#ffffff");
  const [size, setSize] = useState(320);
  const [margin, setMargin] = useState(2);
  const [ecl, setEcl] = useState<Ecl>("M");
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const runId = useRef(0);

  useEffect(() => {
    if (!text) {
      setDataUrl(null);
      setError(null);
      return;
    }
    const id = ++runId.current;
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const QR = await loadQrcode(); // chỉ nạp thư viện khi thực sự cần
        const url = await QR.toDataURL(text, {
          width: size,
          margin,
          errorCorrectionLevel: ecl,
          color: { dark, light },
        });
        if (id !== runId.current) return;
        setDataUrl(url);
        setError(null);
      } catch (e) {
        if (id !== runId.current) return;
        setDataUrl(null);
        setError({ message: friendlyError(e), retry: e instanceof LibLoadError });
      } finally {
        if (id === runId.current) setBusy(false);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [text, dark, light, size, margin, ecl, attempt]);

  const warning = colorWarning(dark, light);

  const download = () => {
    if (!dataUrl) return;
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `qr-${size}px.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <label className="block text-sm font-medium">
          Nội dung mã QR
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            placeholder="Dán đường dẫn, văn bản, thông tin Wi-Fi… (hỗ trợ tiếng Việt có dấu)"
            className="mt-1 w-full resize-y rounded-xl border border-line bg-panel p-4 text-base leading-relaxed"
          />
        </label>

        <div className="grid gap-4 rounded-xl border border-line bg-panel p-4 sm:grid-cols-2">
          <label className="text-sm">
            Màu chấm
            <input
              type="color"
              value={dark}
              onChange={(e) => setDark(e.target.value)}
              className="mt-1 block h-10 w-full cursor-pointer rounded-md border border-line bg-bg"
            />
          </label>
          <label className="text-sm">
            Màu nền
            <input
              type="color"
              value={light}
              onChange={(e) => setLight(e.target.value)}
              className="mt-1 block h-10 w-full cursor-pointer rounded-md border border-line bg-bg"
            />
          </label>
          <label className="text-sm">
            Kích thước: <strong>{size}</strong> px
            <input
              type="range"
              min={128}
              max={1024}
              step={32}
              value={size}
              onChange={(e) => setSize(Number(e.target.value))}
              className="mt-2 block w-full accent-[var(--signal)]"
            />
          </label>
          <label className="text-sm">
            Viền trắng: <strong>{margin}</strong> ô
            <input
              type="range"
              min={0}
              max={8}
              value={margin}
              onChange={(e) => setMargin(Number(e.target.value))}
              className="mt-2 block w-full accent-[var(--signal)]"
            />
          </label>
          <label className="text-sm sm:col-span-2">
            Mức sửa lỗi
            <select value={ecl} onChange={(e) => setEcl(e.target.value as Ecl)} className={`${field} mt-1`}>
              {(Object.keys(ECL_LABELS) as Ecl[]).map((k) => (
                <option key={k} value={k}>
                  {ECL_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {warning && <p className="text-sm text-danger">{warning}</p>}
      </div>

      <div className="space-y-3">
        <div className="flex min-h-64 items-center justify-center rounded-xl border border-line bg-panel p-4">
          {error ? (
            <div role="alert" className="space-y-3 text-center text-sm text-danger">
              <p>{error.message}</p>
              {error.retry && (
                <button
                  onClick={() => setAttempt((n) => n + 1)}
                  className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-ink hover:border-signal"
                >
                  <RefreshCw size={14} /> Thử lại
                </button>
              )}
            </div>
          ) : dataUrl ? (
            <img
              src={dataUrl}
              alt="Mã QR đã tạo"
              className="max-w-full"
              style={{ imageRendering: "pixelated", width: Math.min(size, 288) }}
            />
          ) : busy ? (
            <Loader2 className="animate-spin text-muted" />
          ) : (
            <p className="text-center text-sm text-muted">Mã QR sẽ hiện ở đây khi bạn nhập nội dung.</p>
          )}
        </div>
        <button
          onClick={download}
          disabled={!dataUrl}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-accent-ink disabled:opacity-50"
        >
          <Download size={16} /> Tải ảnh QR (PNG, {size}px)
        </button>
      </div>
    </div>
  );
}

/* ------------------------------ Quét mã QR -------------------------- */

function QrScanner() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const runId = useRef(0);

  const scan = async (f: File) => {
    const id = ++runId.current;
    setFile(f);
    setResult(null);
    setError(null);
    setBusy(true);
    try {
      const text = await scanQrFromFile(f);
      if (id !== runId.current) return;
      if (text === null) {
        setError({
          message: "Không tìm thấy mã QR trong ảnh. Hãy thử ảnh rõ nét hơn, đủ sáng và không bị cắt mất mép mã.",
          retry: false,
        });
      } else {
        setResult(text);
      }
    } catch (e) {
      if (id === runId.current) setError({ message: friendlyError(e), retry: e instanceof LibLoadError });
    } finally {
      if (id === runId.current) setBusy(false);
    }
  };

  const copy = async () => {
    if (result === null) return;
    try {
      await navigator.clipboard.writeText(result);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setError({ message: "Trình duyệt không cho phép sao chép. Hãy chọn văn bản và sao chép thủ công.", retry: false });
    }
  };

  return (
    <div className="space-y-4">
      <ImageDropzone file={file} onFile={scan} hint="Chọn ảnh chứa mã QR (ảnh chụp màn hình cũng được)." />

      {busy && (
        <p className="inline-flex items-center gap-2 text-sm text-muted">
          <Loader2 size={16} className="animate-spin" /> Đang tìm mã QR…
        </p>
      )}

      {error && (
        <div role="alert" className="space-y-2 text-sm text-danger">
          <p>{error.message}</p>
          {error.retry && file && (
            <button
              onClick={() => scan(file)}
              className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-ink hover:border-signal"
            >
              <RefreshCw size={14} /> Thử lại
            </button>
          )}
        </div>
      )}

      {result !== null && (
        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-sm font-medium">Nội dung mã QR</span>
            <button onClick={copy} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "Đã sao chép" : "Sao chép"}
            </button>
          </div>
          <textarea
            readOnly
            value={result}
            rows={5}
            className="w-full resize-y rounded-xl border border-line bg-panel p-4 text-base leading-relaxed"
          />
          {/^https?:\/\//i.test(result) && (
            <p className="mt-1 text-sm text-muted">
              Đây là một liên kết. Ứng dụng không tự mở, hãy kiểm tra kỹ địa chỉ trước khi truy cập.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------- Tab ----------------------------- */

type Sub = "make" | "scan";

export default function QrPanel() {
  const [sub, setSub] = useState<Sub>("make");

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Chức năng QR" className="inline-flex rounded-lg border border-line bg-panel p-1">
        {(
          [
            ["make", "Tạo mã QR"],
            ["scan", "Đọc mã từ ảnh"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            onClick={() => setSub(value)}
            aria-pressed={sub === value}
            className={`rounded-md px-4 py-1.5 text-sm font-medium ${sub === value ? "bg-signal text-bg" : "text-muted"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div hidden={sub !== "make"}>
        <QrMaker />
      </div>
      <div hidden={sub !== "scan"}>
        <QrScanner />
      </div>
    </div>
  );
}
