import { useEffect, useRef, useState } from "react";
import { ArrowDownUp, Copy, Play, Square } from "lucide-react";
import OcrButton from "@/components/OcrButton";
import {
  CIPHERS,
  CipherError,
  playMorse,
  runCipher,
  type Alphabet,
  type CipherId,
  type CipherMode,
  type MorsePlayback,
  type MorseVietnamese,
} from "@/utils/ciphers";

const field =
  "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm";

export default function CipherPanel() {
  const [cipherId, setCipherId] = useState<CipherId>("caesar");
  const [mode, setMode] = useState<CipherMode>("encode");
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const [shift, setShift] = useState(3);
  const [key, setKey] = useState("KHOA");
  const [password, setPassword] = useState("");
  const [alphabet, setAlphabet] = useState<Alphabet>("latin");
  const [morseVi, setMorseVi] = useState<MorseVietnamese>("telex");
  const [urlSafe, setUrlSafe] = useState(false);

  const [wpm, setWpm] = useState(16);
  const [playing, setPlaying] = useState(false);
  const playback = useRef<MorsePlayback | null>(null);
  const runId = useRef(0);

  const meta = CIPHERS.find((c) => c.id === cipherId)!;

  const execute = async () => {
    const id = ++runId.current;
    setWorking(true);
    try {
      const result = await runCipher(cipherId, mode, input, {
        shift,
        key,
        password,
        alphabet,
        morseVietnamese: morseVi,
        urlSafeBase64: urlSafe,
      });
      if (id !== runId.current) return; // bỏ qua kết quả cũ
      setOutput(result);
      setError(null);
    } catch (e) {
      if (id !== runId.current) return;
      setOutput("");
      setError(e instanceof CipherError ? e.message : "Đã xảy ra lỗi không xác định.");
    } finally {
      if (id === runId.current) setWorking(false);
    }
  };

  // Các mã nhẹ chạy ngay khi gõ; AES (PBKDF2 600.000 vòng) chỉ chạy khi bấm nút.
  useEffect(() => {
    if (meta.manual) return;
    if (!input) {
      setOutput("");
      setError(null);
      return;
    }
    execute();
  }, [cipherId, mode, input, shift, key, alphabet, morseVi, urlSafe]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => playback.current?.stop(), []);

  const morseText = cipherId === "morse" ? (mode === "encode" ? output : input) : "";

  const togglePlay = async () => {
    if (playing) {
      playback.current?.stop();
      return;
    }
    if (!morseText.trim()) return;
    const p = playMorse(morseText, { wpm });
    playback.current = p;
    setPlaying(true);
    await p.finished;
    setPlaying(false);
  };

  const swap = () => {
    setInput(output);
    setOutput("");
    setMode(mode === "encode" ? "decode" : "encode");
  };

  const encode = mode === "encode";

  return (
    <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
      <nav aria-label="Loại mã hóa" className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
        {CIPHERS.map((c) => (
          <button
            key={c.id}
            onClick={() => {
              setCipherId(c.id);
              setOutput("");
              setError(null);
            }}
            aria-pressed={c.id === cipherId}
            className={`shrink-0 rounded-lg border px-3 py-2 text-left transition-colors ${
              c.id === cipherId ? "border-signal bg-panel" : "border-transparent hover:border-line"
            }`}
          >
            <span className="block text-sm font-semibold">{c.label}</span>
            <span className="hidden text-xs text-muted lg:block">{c.summary}</span>
          </button>
        ))}
      </nav>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Chiều chuyển đổi" className="inline-flex rounded-lg border border-line bg-panel p-1">
            {(["encode", "decode"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                aria-pressed={mode === m}
                className={`rounded-md px-4 py-1.5 text-sm font-medium ${
                  mode === m ? "bg-signal text-bg" : "text-muted"
                }`}
              >
                {m === "encode" ? "Mã hóa" : "Giải mã"}
              </button>
            ))}
          </div>
          <p className="text-sm text-muted">{meta.summary}</p>
        </div>

        {meta.fields.length > 0 && (
          <div className="grid gap-3 rounded-xl border border-line bg-panel p-4 sm:grid-cols-2">
            {meta.fields.includes("shift") && (
              <label className="text-sm">
                Độ dịch: <strong>{shift}</strong>
                <input
                  type="range"
                  min={-25}
                  max={25}
                  value={shift}
                  onChange={(e) => setShift(Number(e.target.value))}
                  className="mt-2 w-full accent-[var(--signal)]"
                />
              </label>
            )}
            {meta.fields.includes("key") && (
              <label className="text-sm">
                Từ khóa
                <input value={key} onChange={(e) => setKey(e.target.value)} className={`${field} mt-1`} />
              </label>
            )}
            {meta.fields.includes("password") && (
              <label className="text-sm sm:col-span-2">
                Mật khẩu
                <input
                  type="password"
                  autoComplete="off"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${field} mt-1`}
                />
                <span className="mt-1 block text-xs text-muted">
                  AES-256-GCM, khóa dẫn xuất bằng PBKDF2. Quên mật khẩu thì không thể khôi phục.
                </span>
              </label>
            )}
            {meta.fields.includes("alphabet") && (
              <label className="text-sm">
                Bảng chữ cái
                <select value={alphabet} onChange={(e) => setAlphabet(e.target.value as Alphabet)} className={`${field} mt-1`}>
                  <option value="latin">26 chữ Latin, giữ nguyên dấu</option>
                  <option value="vi">29 chữ tiếng Việt (ă, â, đ, ê, ô, ơ, ư)</option>
                </select>
              </label>
            )}
            {meta.fields.includes("morseVietnamese") && (
              <label className="text-sm">
                Chữ có dấu
                <select value={morseVi} onChange={(e) => setMorseVi(e.target.value as MorseVietnamese)} className={`${field} mt-1`}>
                  <option value="telex">Viết kiểu Telex (giữ được dấu)</option>
                  <option value="strip">Bỏ dấu (mất thông tin)</option>
                </select>
              </label>
            )}
            {meta.fields.includes("urlSafeBase64") && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={urlSafe} onChange={(e) => setUrlSafe(e.target.checked)} />
                Dùng bảng URL-safe (- và _)
              </label>
            )}
          </div>
        )}

        {/* OCR: chữ nhận diện được tự điền vào ô nhập; các mã nhẹ sẽ chuyển đổi ngay lập tức */}
        <OcrButton
          onText={(text) => {
            setInput(text);
            setOutput("");
            setError(null);
          }}
        />

        <label className="block text-sm font-medium">
          {encode ? "Văn bản gốc" : "Văn bản đã mã hóa"}
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={6}
            spellCheck={false}
            placeholder={encode ? "Việt Nam" : ""}
            className="mt-1 w-full resize-y rounded-xl border border-line bg-panel p-4 font-mono text-sm leading-relaxed"
          />
        </label>

        <div className="flex flex-wrap items-center gap-3">
          {meta.manual && (
            <button
              onClick={execute}
              disabled={!input || working}
              className="rounded-md bg-accent px-5 py-2 text-sm font-semibold text-accent-ink disabled:opacity-50"
            >
              {working ? "Đang xử lý…" : encode ? "Mã hóa" : "Giải mã"}
            </button>
          )}
          <button
            onClick={swap}
            disabled={!output}
            className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm disabled:opacity-50"
          >
            <ArrowDownUp size={14} /> Đưa kết quả lên làm đầu vào
          </button>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-sm font-medium">{encode ? "Kết quả mã hóa" : "Kết quả giải mã"}</span>
            {output && (
              <button
                onClick={() => navigator.clipboard.writeText(output)}
                className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
              >
                <Copy size={14} /> Sao chép
              </button>
            )}
          </div>
          <pre
            aria-live="polite"
            className="min-h-24 whitespace-pre-wrap break-all rounded-xl border border-line bg-panel p-4 font-mono text-sm leading-relaxed"
          >
            {error ? <span className="text-danger">{error}</span> : output || <span className="text-muted">Kết quả sẽ hiện ở đây</span>}
          </pre>
        </div>

        {cipherId === "morse" && (
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-panel p-4">
            <span
              aria-hidden
              className={`size-4 rounded-full ${playing ? "lamp-on bg-accent" : "bg-line"}`}
            />
            <button
              onClick={togglePlay}
              disabled={!morseText.trim() || (!playing && !!error)}
              className="inline-flex items-center gap-2 rounded-md bg-signal px-4 py-2 text-sm font-medium text-bg disabled:opacity-50"
            >
              {playing ? <Square size={14} /> : <Play size={14} />}
              {playing ? "Dừng" : "Nghe Morse"}
            </button>
            <label className="flex items-center gap-2 text-sm">
              Tốc độ {wpm} wpm
              <input
                type="range"
                min={5}
                max={30}
                value={wpm}
                onChange={(e) => setWpm(Number(e.target.value))}
                className="accent-[var(--signal)]"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
