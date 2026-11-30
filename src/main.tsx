import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

// Font tự host qua npm (không gọi Google Fonts) => được precache và hiển thị đúng khi offline.
import "@fontsource/be-vietnam-pro/latin-400.css";
import "@fontsource/be-vietnam-pro/latin-500.css";
import "@fontsource/be-vietnam-pro/latin-600.css";
import "@fontsource/be-vietnam-pro/latin-700.css";
import "@fontsource/be-vietnam-pro/vietnamese-400.css";
import "@fontsource/be-vietnam-pro/vietnamese-500.css";
import "@fontsource/be-vietnam-pro/vietnamese-600.css";
import "@fontsource/be-vietnam-pro/vietnamese-700.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/vietnamese-400.css";

import "./index.css";
import App from "./App";
import PwaStatus from "@/components/PwaStatus";
import TabBoundary from "@/components/TabBoundary";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* Lưới an toàn cuối cùng: lỗi bất ngờ chỉ hiện thông báo, không trắng trang */}
    <TabBoundary name="Ứng dụng">
      <App />
      <PwaStatus />
    </TabBoundary>
  </StrictMode>,
);
