/**
 * Nạp thư viện nặng theo yêu cầu (dynamic import) để:
 *  - trang chính không phải chờ khi mở app;
 *  - thư viện tải chậm / lỗi chỉ ảnh hưởng đúng chức năng cần nó, không làm trắng trang.
 * Kết quả thành công được giữ lại; thất bại thì xóa cache để lần sau thử lại được.
 */
export class LibLoadError extends Error {
  constructor(public readonly lib: string) {
    super(`Không tải được thư viện ${lib}. Kiểm tra kết nối hoặc bản cache rồi thử lại.`);
    this.name = "LibLoadError";
  }
}

export function lazyModule<T>(lib: string, loader: () => Promise<T>, timeoutMs = 20_000) {
  let cached: Promise<T> | null = null;
  return (): Promise<T> => {
    if (!cached) {
      let timer: ReturnType<typeof setTimeout>;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new LibLoadError(lib)), timeoutMs);
      });
      cached = Promise.race([loader(), timeout])
        .catch(() => {
          cached = null;
          throw new LibLoadError(lib);
        })
        .finally(() => clearTimeout(timer));
    }
    return cached;
  };
}
