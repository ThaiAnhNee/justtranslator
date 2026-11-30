import { useRegisterSW } from "virtual:pwa-register/react";

/**
 * Đăng ký Service Worker và báo trạng thái:
 *  - offlineReady: giao diện + script đã được cache, có thể dùng offline.
 *  - needRefresh: có bản mới; chỉ cập nhật khi người dùng bấm (không tự tải lại giữa chừng).
 * Lưu ý: gói ngôn ngữ (model) được tải riêng ở "Gói ngôn ngữ", không nằm trong precache này.
 */
export default function PwaStatus() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      console.error("Đăng ký Service Worker thất bại:", error);
    },
  });

  if (!offlineReady && !needRefresh) return null;

  const close = () => {
    setOfflineReady(false);
    setNeedRefresh(false);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-xl border border-line bg-panel p-4 shadow-xl"
      style={{ marginBottom: "env(safe-area-inset-bottom)" }}
    >
      <p className="text-sm">
        {needRefresh
          ? "Đã có phiên bản mới của ứng dụng."
          : "Giao diện đã được lưu, bạn có thể dùng offline. Hãy tải gói ngôn ngữ trong mục “Gói ngôn ngữ” nếu cần dịch."}
      </p>
      <div className="mt-3 flex gap-2">
        {needRefresh && (
          <button
            onClick={() => updateServiceWorker(true)}
            className="rounded-md bg-signal px-3 py-1.5 text-sm font-medium text-bg"
          >
            Cập nhật ngay
          </button>
        )}
        <button onClick={close} className="rounded-md border border-line px-3 py-1.5 text-sm hover:border-signal">
          Đóng
        </button>
      </div>
    </div>
  );
}
