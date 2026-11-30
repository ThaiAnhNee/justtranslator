// Mặc định Tesseract.js tải worker, core WASM và dữ liệu ngôn ngữ từ CDN (jsDelivr,
// tessdata.projectnaptha.com) => không dùng được offline và còn vướng COEP.
// Script này chép tất cả về public/tesseract để app tự host.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const nm = join(root, "node_modules");
const out = join(root, "public", "tesseract");
const coreOut = join(out, "core");
const langOut = join(out, "lang");
mkdirSync(coreOut, { recursive: true });
mkdirSync(langOut, { recursive: true });

const warnings = [];

/* 1. Worker script */
const workerSrc = join(nm, "tesseract.js", "dist", "worker.min.js");
if (existsSync(workerSrc)) {
  copyFileSync(workerSrc, join(out, "worker.min.js"));
  console.log("[copy-tesseract] worker.min.js");
} else {
  warnings.push("Không thấy node_modules/tesseract.js/dist/worker.min.js (đã cài tesseract.js chưa?).");
}

/* 2. Core WASM: chỉ cần các biến thể LSTM (engine mặc định, OEM = 1) */
const coreDir = [join(nm, "tesseract.js-core"), join(nm, "tesseract.js", "node_modules", "tesseract.js-core")].find(existsSync);
let coreCount = 0;
if (coreDir) {
  for (const f of readdirSync(coreDir)) {
    if (/^tesseract-core.*lstm.*\.(js|wasm)$/.test(f)) {
      copyFileSync(join(coreDir, f), join(coreOut, f));
      coreCount++;
    }
  }
}
if (coreCount === 0) warnings.push("Không chép được file core (tesseract-core*lstm*). Kiểm tra gói tesseract.js-core.");
else console.log(`[copy-tesseract] ${coreCount} file core`);

/* 3. Dữ liệu ngôn ngữ (.traineddata.gz), ưu tiên bản "best_int" */
function findFiles(dir, name, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) findFiles(full, name, acc);
    else if (entry.name === name) acc.push(full);
  }
  return acc;
}
const rank = (p) => (p.includes("best_int") ? 0 : p.includes("4.0.0_fast") ? 2 : p.includes("4.0.0") ? 1 : 3);

for (const lang of ["eng", "vie"]) {
  const target = join(langOut, `${lang}.traineddata.gz`);
  const candidates = findFiles(join(nm, "@tesseract.js-data", lang), `${lang}.traineddata.gz`).sort((a, b) => rank(a) - rank(b));
  if (candidates.length > 0) {
    copyFileSync(candidates[0], target);
    console.log(`[copy-tesseract] ${lang}.traineddata.gz <- ${candidates[0].replace(nm, "node_modules")}`);
  } else if (existsSync(target)) {
    console.log(`[copy-tesseract] ${lang}.traineddata.gz đã có sẵn trong public/tesseract/lang`);
  } else {
    warnings.push(
      `Thiếu ${lang}.traineddata.gz. Cài @tesseract.js-data/${lang}, hoặc tự tải ${lang}.traineddata từ ` +
        `github.com/tesseract-ocr/tessdata_best, nén gzip thành ${lang}.traineddata.gz rồi đặt vào public/tesseract/lang.`,
    );
  }
}

for (const w of warnings) console.warn(`[copy-tesseract] CẢNH BÁO: ${w}`);
