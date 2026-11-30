# Dịch & Mật mã Offline (Vite + React + Tailwind + PWA)

Bản Vite của ứng dụng: 5 tab (Dịch, Mật mã, Image to ASCII, Steganography, QR Studio), OCR,
cài được lên iOS/Android/máy tính và dùng offline.

## Lệnh

```bash
npm install                  # .npmrc đặt ignore-scripts=true nên không chạy script của gói phụ thuộc
npm run dev                  # tự chép wasm/OCR vào public rồi chạy Vite (chưa có Service Worker)
npm run build                # chép asset + kiểm tra kiểu + build ra dist/
npm run preview              # chạy dist/ tại http://localhost:4173 (chỗ kiểm tra PWA/offline)
```

## Cấu trúc

```
├─ index.html                 # meta PWA/iOS, #root có chữ "Đang tải…" (không trắng trang)
├─ vite.config.ts             # Tailwind, vite-plugin-pwa (Workbox), header COOP/COEP, worker ES
├─ vercel.json / netlify.toml # header COOP/COEP + Cache-Control cho sw.js khi deploy
├─ .npmrc                     # ignore-scripts=true
├─ scripts/                   # copy-ort.mjs, copy-tesseract.mjs (chép vào public/ort, public/tesseract)
├─ public/icons/              # icon-192, icon-512, icon-maskable-512, apple-touch-icon (icon tạm)
└─ src/
   ├─ main.tsx, App.tsx, index.css
   ├─ components/             # 5 panel, ModelManager, OcrButton, PwaStatus, TabBoundary, ImageDropzone
   ├─ hooks/useTranslator.ts
   ├─ lib/                    # models, modelCache, lazy
   ├─ utils/                  # ciphers, imageToAscii, steganography, qrTools, ocr
   └─ workers/translate.worker.ts
```

## Cái gì được cache offline

| Thành phần | Cơ chế | Khi nào có |
|---|---|---|
| Giao diện, JS, CSS, font, wasm ONNX | Precache (Workbox) | Ngay lần mở đầu tiên có mạng |
| Gói ngôn ngữ dịch (model) | Cache Storage của Transformers.js | Khi bấm "Tải về" trong "Gói ngôn ngữ" |
| Dữ liệu OCR (~25 MB) | Runtime cache `ocr-assets` | Lần đầu bấm OCR khi có mạng |
