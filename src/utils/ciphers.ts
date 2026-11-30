/**
 * utils/ciphers.ts
 * TypeScript thuần, không phụ thuộc thư viện. Mọi hàm đều hai chiều (encode/decode)
 * và xử lý UTF-8 / tiếng Việt có dấu.
 *
 * Chiến lược xử lý tiếng Việt:
 *  - Base64 / Hex / Binary / URL: làm việc trên byte UTF-8 => lossless.
 *  - Caesar / Vigenère / ROT13: tách chữ cái gốc khỏi dấu bằng Unicode NFD,
 *    chỉ dịch chữ cái, giữ nguyên dấu thanh => "Việt" vẫn đọc được là có dấu.
 *    Có thể chọn bảng chữ cái 29 ký tự tiếng Việt (ă â đ ê ô ơ ư là chữ riêng).
 *  - Morse: không có ký hiệu cho dấu => dùng kiểu gõ Telex (ê = ee, ư = uw, sắc = s...)
 *    hoặc bỏ dấu (mất thông tin).
 *  - AES-256-GCM: khóa dẫn xuất bằng PBKDF2-SHA256, mật khẩu chuẩn hóa NFKC.
 */

export type CipherMode = "encode" | "decode";
export type CipherId =
  | "morse"
  | "caesar"
  | "vigenere"
  | "aes"
  | "base64"
  | "binary"
  | "hex"
  | "url"
  | "rot13";
export type Alphabet = "latin" | "vi";
export type MorseVietnamese = "telex" | "strip";

export class CipherError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CipherError";
  }
}

/* ------------------------------------------------------------------ */
/* Byte helpers                                                        */
/* ------------------------------------------------------------------ */

const encoder = new TextEncoder();
const utf8Bytes = (text: string): Uint8Array => encoder.encode(text);
/** Ép kiểu cho Web Crypto (TS 5.7+ phân biệt ArrayBuffer / SharedArrayBuffer). */
const buf = (u: Uint8Array) => u as unknown as BufferSource;

function utf8Text(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new CipherError("Dữ liệu giải mã không phải UTF-8 hợp lệ.");
  }
}

export function bytesToBase64(bytes: Uint8Array, urlSafe = false): string {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  let out = btoa(bin);
  if (urlSafe) out = out.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return out;
}

export function base64ToBytes(input: string): Uint8Array {
  let s = input.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) {
    throw new CipherError("Chuỗi Base64 chứa ký tự không hợp lệ.");
  }
  s = s.replace(/=+$/, "");
  if (s.length % 4 === 1) throw new CipherError("Chuỗi Base64 có độ dài không hợp lệ.");
  s += "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/* ------------------------------------------------------------------ */
/* Base64 / Hex / Binary / URL / ROT13                                 */
/* ------------------------------------------------------------------ */

export const base64Encode = (text: string, urlSafe = false) =>
  bytesToBase64(utf8Bytes(text), urlSafe);
export const base64Decode = (text: string) => utf8Text(base64ToBytes(text));

export const hexEncode = (text: string, separator = " ") =>
  Array.from(utf8Bytes(text), (b) => b.toString(16).padStart(2, "0")).join(separator);

export function hexDecode(text: string): string {
  const clean = text.replace(/0x/gi, "").replace(/[\s,:\-]/g, "");
  if (!/^[0-9a-fA-F]*$/.test(clean)) throw new CipherError("Chuỗi Hex chứa ký tự không hợp lệ.");
  if (clean.length % 2 !== 0) throw new CipherError("Chuỗi Hex phải có số ký tự chẵn.");
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.substr(i * 2, 2), 16);
  return utf8Text(bytes);
}

export const binaryEncode = (text: string) =>
  Array.from(utf8Bytes(text), (b) => b.toString(2).padStart(8, "0")).join(" ");

export function binaryDecode(text: string): string {
  const clean = text.replace(/\s+/g, "");
  if (!/^[01]*$/.test(clean)) throw new CipherError("Chuỗi nhị phân chỉ được chứa 0 và 1.");
  if (clean.length % 8 !== 0) throw new CipherError("Độ dài chuỗi nhị phân phải chia hết cho 8.");
  const bytes = new Uint8Array(clean.length / 8);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.substr(i * 8, 8), 2);
  return utf8Text(bytes);
}

export const urlEncode = (text: string) => encodeURIComponent(text);
export function urlDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    throw new CipherError("Chuỗi URL-encoded không hợp lệ (có mã % bị lỗi).");
  }
}

/* ------------------------------------------------------------------ */
/* Dịch chữ cái có nhận biết dấu (dùng chung Caesar / Vigenère / ROT13) */
/* ------------------------------------------------------------------ */

const LATIN = "abcdefghijklmnopqrstuvwxyz";
/** 29 chữ cái tiếng Việt, mỗi ký tự là một NFC code point. */
const VI_ALPHABET = "aăâbcdđeêghiklmnoôơpqrstuưvxy";
/** Dấu thuộc về "danh tính" chữ cái: breve (ă), circumflex (â ê ô), horn (ơ ư). */
const MODIFIER_MARKS = ["\u0306", "\u0302", "\u031b"];
const isMark = (c: string) => /\p{M}/u.test(c);
const mod = (n: number, m: number) => ((n % m) + m) % m;

function mapLetters(
  text: string,
  alphabet: Alphabet,
  fn: (index: number, size: number) => number,
): string {
  const table = alphabet === "vi" ? VI_ALPHABET : LATIN;
  const size = table.length;
  const chars = Array.from(text.normalize("NFD"));
  let out = "";

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    let marks = "";
    let j = i + 1;
    while (j < chars.length && isMark(chars[j])) marks += chars[j++];

    const lower = ch.toLowerCase();
    const isUpper = ch !== lower;
    let handled = false;

    if (alphabet === "vi") {
      const modifier = [...marks].find((m) => MODIFIER_MARKS.includes(m)) ?? "";
      const idx = table.indexOf((lower + modifier).normalize("NFC"));
      if (lower.length === 1 && idx >= 0) {
        const next = table[fn(idx, size)];
        const tones = [...marks].filter((m) => m !== modifier).join("");
        out += (isUpper ? next.toUpperCase() : next) + tones;
        handled = true;
      }
    } else {
      const idx = lower.length === 1 ? table.indexOf(lower) : -1;
      if (idx >= 0) {
        const next = table[fn(idx, size)];
        out += (isUpper ? next.toUpperCase() : next) + marks;
        handled = true;
      }
    }

    if (!handled) out += ch + marks;
    i = j - 1;
  }
  return out.normalize("NFC");
}

/* ------------------------------ Caesar ----------------------------- */

export function caesar(text: string, shift: number, mode: CipherMode, alphabet: Alphabet = "latin") {
  const s = Number.isFinite(shift) ? Math.trunc(shift) : 0;
  const dir = mode === "encode" ? 1 : -1;
  return mapLetters(text, alphabet, (i, n) => mod(i + dir * s, n));
}

/* ----------------------------- Vigenère ---------------------------- */

export function vigenere(text: string, key: string, mode: CipherMode, alphabet: Alphabet = "latin") {
  const keyIdx: number[] = [];
  mapLetters(key, alphabet, (i) => {
    keyIdx.push(i);
    return i;
  });
  if (keyIdx.length === 0) {
    throw new CipherError("Khóa Vigenère phải chứa ít nhất một chữ cái.");
  }
  const dir = mode === "encode" ? 1 : -1;
  let pos = 0;
  return mapLetters(text, alphabet, (i, n) => mod(i + dir * keyIdx[pos++ % keyIdx.length], n));
}

/* ------------------------------- ROT13 ----------------------------- */

export const rot13 = (text: string) => mapLetters(text, "latin", (i) => (i + 13) % 26);

/* ------------------------------------------------------------------ */
/* Morse                                                               */
/* ------------------------------------------------------------------ */

const MORSE: Record<string, string> = {
  A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....",
  I: "..", J: ".---", K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.",
  Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-",
  Y: "-.--", Z: "--..",
  "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-",
  "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.",
  ".": ".-.-.-", ",": "--..--", "?": "..--..", "'": ".----.", "!": "-.-.--",
  "/": "-..-.", "(": "-.--.", ")": "-.--.-", "&": ".-...", ":": "---...",
  ";": "-.-.-.", "=": "-...-", "+": ".-.-.", "-": "-....-", _: "..--.-",
  '"': ".-..-.", $: "...-..-", "@": ".--.-.",
};
const MORSE_REVERSE: Record<string, string> = Object.fromEntries(
  Object.entries(MORSE).map(([ch, code]) => [code, ch]),
);

/* --- Telex: ghi dấu tiếng Việt bằng chữ ASCII (ê=ee, ă=aw, ư=uw, đ=dd, sắc=s...) --- */

const TONE_KEY_BY_MARK: Record<string, string> = {
  "\u0301": "s", // sắc
  "\u0300": "f", // huyền
  "\u0309": "r", // hỏi
  "\u0303": "x", // ngã
  "\u0323": "j", // nặng
};
const TONE_MARK_BY_KEY: Record<string, string> = Object.fromEntries(
  Object.entries(TONE_KEY_BY_MARK).map(([mark, key]) => [key, mark]),
);
const VI_VOWELS = "aăâeêioôơuưy";
const VI_MODIFIED = "ăâêôơư";

function wordToTelex(word: string): string {
  const chars = Array.from(word.normalize("NFD"));
  let out = "";
  let tone = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    let marks = "";
    let j = i + 1;
    while (j < chars.length && isMark(chars[j])) marks += chars[j++];
    i = j - 1;

    const lower = ch.toLowerCase();
    const isUpper = ch !== lower;
    let piece = lower;
    if (lower === "đ") piece = "dd";
    else if (marks.includes("\u0302") && "aeo".includes(lower)) piece = lower + lower;
    else if (marks.includes("\u0306") && lower === "a") piece = "aw";
    else if (marks.includes("\u031b") && "ou".includes(lower)) piece = lower + "w";

    if (!tone) {
      for (const m of marks) {
        if (TONE_KEY_BY_MARK[m]) {
          tone = TONE_KEY_BY_MARK[m];
          break;
        }
      }
    }
    out += isUpper ? piece.toUpperCase() : piece;
  }
  return out + tone;
}

export const toTelex = (text: string) =>
  text.replace(/\p{L}[\p{L}\p{M}]*/gu, (w) => wordToTelex(w));

/** Đặt dấu thanh lên nguyên âm đúng quy tắc chính tả (kiểu mới: hòa, thủy). */
function placeTone(word: string, mark: string): string {
  const cs = Array.from(word);
  const isV = (i: number) => i >= 0 && i < cs.length && VI_VOWELS.includes(cs[i]);

  let start = cs.findIndex((c) => VI_VOWELS.includes(c));
  if (start < 0) return word;
  // "qu" và "gi" là phụ âm đầu: bỏ qua u / i đó nếu phía sau còn nguyên âm.
  if (
    isV(start + 1) &&
    ((cs[start] === "u" && cs[start - 1] === "q") || (cs[start] === "i" && cs[start - 1] === "g"))
  ) {
    start++;
  }
  let end = start;
  while (isV(end + 1)) end++;

  let idx = -1;
  for (let i = end; i >= start; i--) {
    if (VI_MODIFIED.includes(cs[i])) {
      idx = i;
      break;
    }
  }
  if (idx < 0) {
    const len = end - start + 1;
    const cluster = cs.slice(start, end + 1).join("");
    if (len === 1) idx = start;
    else if (end < cs.length - 1) idx = end; // có phụ âm cuối: dấu ở nguyên âm cuối cụm
    else if (len === 3) idx = start + 1;
    else idx = ["oa", "oe", "uy"].includes(cluster) ? end : start;
  }
  cs[idx] = (cs[idx] + mark).normalize("NFC");
  return cs.join("");
}

function fromTelexWord(token: string): string {
  const m = /^(\p{L}+)(.*)$/su.exec(token);
  if (!m) return token;
  let letters = m[1];
  const rest = m[2];

  let tone = "";
  const last = letters.slice(-1);
  if (letters.length > 1 && "sfrxj".includes(last) && /[aeiouy]/.test(letters.slice(0, -1))) {
    tone = last;
    letters = letters.slice(0, -1);
  }
  letters = letters
    .replace(/dd/g, "đ")
    .replace(/aa/g, "â")
    .replace(/aw/g, "ă")
    .replace(/ee/g, "ê")
    .replace(/oo/g, "ô")
    .replace(/ow/g, "ơ")
    .replace(/uw/g, "ư");
  if (tone) letters = placeTone(letters, TONE_MARK_BY_KEY[tone]);
  return (letters + rest).normalize("NFC");
}

const stripDiacritics = (text: string) =>
  text
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/\p{M}/gu, "");

/**
 * Chuỗi Morse: ký tự cách nhau bằng 1 khoảng trắng, từ cách nhau bằng " / ".
 * Ký tự không có mã Morse (emoji, chữ Hán...) sẽ bị bỏ qua.
 */
export function morseEncode(text: string, vietnamese: MorseVietnamese = "telex"): string {
  const prepared = vietnamese === "telex" ? toTelex(text) : stripDiacritics(text);
  return prepared
    .toUpperCase()
    .split(/\s+/)
    .map((word) =>
      Array.from(word)
        .map((c) => MORSE[c])
        .filter(Boolean)
        .join(" "),
    )
    .filter(Boolean)
    .join(" / ");
}

/** Kết quả decode luôn là chữ thường (Morse không phân biệt hoa/thường). */
export function morseDecode(morse: string, vietnamese: MorseVietnamese = "telex"): string {
  const norm = morse.replace(/[·•]/g, ".").replace(/[−–—]/g, "-");
  if (/[^.\-\s/|]/.test(norm)) {
    throw new CipherError('Morse chỉ được chứa dấu chấm (.), gạch (-), khoảng trắng và "/".');
  }
  const words = norm
    .trim()
    .split(/\s*[/|]\s*|\n+|\s{3,}/)
    .map((w) => w.trim())
    .filter(Boolean);

  return words
    .map((w) => {
      const plain = w
        .split(/\s+/)
        .map((code) => {
          const ch = MORSE_REVERSE[code];
          if (!ch) throw new CipherError(`Mã Morse không hợp lệ: "${code}"`);
          return ch.toLowerCase();
        })
        .join("");
      return vietnamese === "telex" ? fromTelexWord(plain) : plain;
    })
    .join(" ");
}

/* --------------------------- Morse audio --------------------------- */

export interface MorsePlayback {
  stop: () => void;
  /** Resolve khi phát xong hoặc bị dừng. */
  finished: Promise<void>;
}

/**
 * Phát Morse bằng Web Audio API. Phải gọi từ một sự kiện người dùng (click)
 * vì iOS/Safari chặn AudioContext tự khởi động.
 * Chuẩn PARIS: 1 đơn vị = 1.2 / wpm giây; chấm = 1, gạch = 3,
 * khoảng giữa ký hiệu = 1, giữa chữ = 3, giữa từ = 7.
 */
export function playMorse(
  morse: string,
  { wpm = 18, frequency = 600, volume = 0.4 }: { wpm?: number; frequency?: number; volume?: number } = {},
): MorsePlayback {
  const Ctx: typeof AudioContext =
    window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  const unit = 1.2 / Math.max(5, wpm);
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(ctx.destination);
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.value = frequency;
  osc.connect(gain);

  let t = ctx.currentTime + 0.08;
  const ramp = 0.006; // làm mượt đầu/cuối tín hiệu để không bị "tách" tiếng
  const beep = (duration: number) => {
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + ramp);
    gain.gain.setValueAtTime(volume, t + duration - ramp);
    gain.gain.linearRampToValueAtTime(0, t + duration);
    t += duration;
  };

  const words = morse.trim().split(/\s*\/\s*/).filter(Boolean);
  words.forEach((word, wi) => {
    const letters = word.split(/\s+/).filter(Boolean);
    letters.forEach((letter, li) => {
      const symbols = Array.from(letter).filter((c) => c === "." || c === "-");
      symbols.forEach((sym, si) => {
        beep(sym === "." ? unit : unit * 3);
        if (si < symbols.length - 1) t += unit;
      });
      if (li < letters.length - 1) t += unit * 3;
    });
    if (wi < words.length - 1) t += unit * 7;
  });

  let closed = false;
  const finished = new Promise<void>((resolve) => {
    osc.onended = () => {
      if (!closed) {
        closed = true;
        ctx.close().catch(() => undefined);
      }
      resolve();
    };
  });
  osc.start();
  osc.stop(t + 0.1);

  return {
    finished,
    stop: () => {
      try {
        osc.stop();
      } catch {
        /* đã dừng */
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* AES-256-GCM (Web Crypto)                                            */
/* ------------------------------------------------------------------ */

const AES_VERSION = 1;
const PBKDF2_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const GCM_TAG_BYTES = 16;

async function deriveAesKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  if (!globalThis.crypto?.subtle) {
    throw new CipherError("Trình duyệt không hỗ trợ Web Crypto (cần HTTPS hoặc localhost).");
  }
  const material = await crypto.subtle.importKey(
    "raw",
    buf(utf8Bytes(password.normalize("NFKC"))), // "ệ" gõ kiểu nào cũng ra cùng một khóa
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: buf(salt), iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Định dạng đầu ra (Base64): [version:1][salt:16][iv:12][ciphertext+tag].
 * Salt và IV ngẫu nhiên mỗi lần => cùng văn bản + mật khẩu cho kết quả khác nhau.
 */
export async function aesEncrypt(plain: string, password: string): Promise<string> {
  if (!password) throw new CipherError("Vui lòng nhập mật khẩu.");
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveAesKey(password, salt);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: buf(iv) }, key, buf(utf8Bytes(plain))),
  );
  const packed = new Uint8Array(1 + SALT_BYTES + IV_BYTES + cipher.length);
  packed[0] = AES_VERSION;
  packed.set(salt, 1);
  packed.set(iv, 1 + SALT_BYTES);
  packed.set(cipher, 1 + SALT_BYTES + IV_BYTES);
  return bytesToBase64(packed);
}

export async function aesDecrypt(payload: string, password: string): Promise<string> {
  if (!password) throw new CipherError("Vui lòng nhập mật khẩu.");
  const packed = base64ToBytes(payload);
  if (packed.length < 1 + SALT_BYTES + IV_BYTES + GCM_TAG_BYTES || packed[0] !== AES_VERSION) {
    throw new CipherError("Dữ liệu không đúng định dạng AES của ứng dụng này.");
  }
  const salt = packed.slice(1, 1 + SALT_BYTES);
  const iv = packed.slice(1 + SALT_BYTES, 1 + SALT_BYTES + IV_BYTES);
  const data = packed.slice(1 + SALT_BYTES + IV_BYTES);
  const key = await deriveAesKey(password, salt);
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf(iv) }, key, buf(data));
    return utf8Text(new Uint8Array(plain));
  } catch (e) {
    if (e instanceof CipherError) throw e;
    // GCM xác thực thất bại: sai mật khẩu HOẶC dữ liệu bị sửa.
    throw new CipherError("Sai mật khẩu hoặc dữ liệu đã bị thay đổi.");
  }
}

/* ------------------------------------------------------------------ */
/* API thống nhất cho giao diện                                        */
/* ------------------------------------------------------------------ */

export interface CipherOptions {
  shift?: number;
  key?: string;
  password?: string;
  alphabet?: Alphabet;
  morseVietnamese?: MorseVietnamese;
  urlSafeBase64?: boolean;
}

export type CipherOptionField = "shift" | "key" | "password" | "alphabet" | "morseVietnamese" | "urlSafeBase64";

export interface CipherMeta {
  id: CipherId;
  label: string;
  summary: string;
  fields: CipherOptionField[];
  /** true = chạy khi bấm nút (tốn CPU), false = chạy ngay khi gõ. */
  manual?: boolean;
}

export const CIPHERS: CipherMeta[] = [
  { id: "morse", label: "Morse", summary: "Chấm và gạch, có thể nghe thành âm thanh", fields: ["morseVietnamese"] },
  { id: "caesar", label: "Caesar", summary: "Dịch mỗi chữ cái đi một số vị trí cố định", fields: ["shift", "alphabet"] },
  { id: "vigenere", label: "Vigenère", summary: "Caesar với độ dịch thay đổi theo từ khóa", fields: ["key", "alphabet"] },
  { id: "aes", label: "AES-256", summary: "Mã hóa thật sự bằng mật khẩu", fields: ["password"], manual: true },
  { id: "base64", label: "Base64", summary: "Biểu diễn byte bằng 64 ký tự in được", fields: ["urlSafeBase64"] },
  { id: "binary", label: "Nhị phân", summary: "Mỗi byte UTF-8 thành 8 bit", fields: [] },
  { id: "hex", label: "Hex", summary: "Mỗi byte UTF-8 thành 2 ký tự thập lục phân", fields: [] },
  { id: "url", label: "URL", summary: "Percent-encoding dùng trong đường dẫn", fields: [] },
  { id: "rot13", label: "ROT13", summary: "Caesar dịch 13, mã hóa và giải mã giống nhau", fields: [] },
];

export async function runCipher(
  id: CipherId,
  mode: CipherMode,
  text: string,
  o: CipherOptions = {},
): Promise<string> {
  const enc = mode === "encode";
  switch (id) {
    case "morse":
      return enc ? morseEncode(text, o.morseVietnamese) : morseDecode(text, o.morseVietnamese);
    case "caesar":
      return caesar(text, o.shift ?? 3, mode, o.alphabet);
    case "vigenere":
      return vigenere(text, o.key ?? "", mode, o.alphabet);
    case "aes":
      return enc ? aesEncrypt(text, o.password ?? "") : aesDecrypt(text, o.password ?? "");
    case "base64":
      return enc ? base64Encode(text, o.urlSafeBase64) : base64Decode(text);
    case "binary":
      return enc ? binaryEncode(text) : binaryDecode(text);
    case "hex":
      return enc ? hexEncode(text) : hexDecode(text);
    case "url":
      return enc ? urlEncode(text) : urlDecode(text);
    case "rot13":
      return rot13(text);
  }
}
