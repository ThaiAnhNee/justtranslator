// Mặc định Transformers.js tải file .wasm của ONNX Runtime từ CDN (jsDelivr)
// => app sẽ KHÔNG chạy offline. Script này chép chúng vào public/ort để tự host.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const candidates = [
  join(root, "node_modules/onnxruntime-web/dist"),
  join(root, "node_modules/@huggingface/transformers/node_modules/onnxruntime-web/dist"),
];
const dist = candidates.find(existsSync);

if (!dist) {
  console.warn("[copy-ort] Không tìm thấy onnxruntime-web/dist. Hãy chép thủ công ort-wasm-simd-threaded*.{wasm,mjs} vào public/ort.");
  process.exit(0);
}

const out = join(root, "public/ort");
mkdirSync(out, { recursive: true });

// Bản web của Transformers.js dùng build JSEP (hỗ trợ cả WebGPU) nên cần cả hai biến thể.
const wanted = /^ort-wasm-simd-threaded(\.jsep)?\.(wasm|mjs)$/;
let count = 0;
for (const file of readdirSync(dist)) {
  if (wanted.test(file)) {
    copyFileSync(join(dist, file), join(out, file));
    count++;
  }
}
console.log(`[copy-ort] Đã chép ${count} file vào public/ort`);
