import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

/**
 * COOP + COEP => trang "cross-origin isolated" => có SharedArrayBuffer
 * => ONNX Runtime WASM chạy đa luồng. Đặt cả cho dev, preview và (xem vercel.json,
 * netlify.toml) khi deploy. Thiếu thì app vẫn chạy nhưng chỉ 1 luồng.
 */
const isolationHeaders = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

const srcDir = fileURLToPath(new URL("./src", import.meta.url));
const stub = fileURLToPath(new URL("./src/stubs/empty.ts", import.meta.url));

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // "prompt": không tự tải lại trang giữa chừng (tránh mất nội dung đang nhập);
      // người dùng bấm "Cập nhật" trong PwaStatus khi có bản mới.
      registerType: "prompt",
      injectRegister: false, // đăng ký thủ công bằng useRegisterSW (src/components/PwaStatus.tsx)
      includeAssets: ["icons/apple-touch-icon.png"],
      manifest: {
        name: "Dịch & Mật mã Offline",
        short_name: "Offline Cipher",
        description: "Dịch thuật AI, mật mã, ASCII, giấu tin, QR và OCR chạy hoàn toàn offline.",
        lang: "vi",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#E3EBE8",
        theme_color: "#0E7C70",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // Precache toàn bộ giao diện, JS/CSS, font và file WASM của ONNX Runtime (public/ort).
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2,wasm,mjs,webmanifest}"],
        // File OCR (~25 MB) không precache: được cache ở lần đầu bấm OCR (rule bên dưới).
        globIgnores: ["tesseract/**"],
        // jsep.wasm của ONNX nặng ~21 MB; mặc định Workbox chỉ cache file < 2 MB.
        maximumFileSizeToCacheInBytes: 60 * 1024 * 1024,
        navigateFallback: "index.html",
        navigateFallbackDenylist: [/^\/tesseract\//, /^\/ort\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/tesseract/"),
            handler: "CacheFirst",
            options: {
              cacheName: "ocr-assets",
              cacheableResponse: { statuses: [200] },
            },
          },
          // KHÔNG có rule cho huggingface.co: file model do Transformers.js tự lưu vào
          // Cache Storage "transformers-cache" (tránh lưu 2 lần, tránh hết hạn cache).
        ],
      },
      devOptions: { enabled: false }, // PWA chỉ kiểm tra trên bản build: npm run build && npm run preview
    }),
  ],
  resolve: {
    alias: [
      { find: /^@\//, replacement: `${srcDir}/` },
      // Transformers.js có nhánh Node (sharp, onnxruntime-node) không dùng trên trình duyệt.
      { find: /^sharp$/, replacement: stub },
      { find: /^onnxruntime-node$/, replacement: stub },
    ],
  },
  // Web Worker dạng ES module (worker có dynamic import của ONNX Runtime).
  worker: { format: "es" },
  server: { headers: isolationHeaders },
  preview: { headers: isolationHeaders },
  build: { target: "es2022" },
});
