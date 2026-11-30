import { Component, type ReactNode } from "react";

interface Props {
  name: string;
  children: ReactNode;
}
interface State {
  error: Error | null;
}

/**
 * Nếu một tab bị lỗi lúc chạy (ví dụ thư viện ngoài nạp hỏng), chỉ tab đó hiện thông báo,
 * các tab còn lại và cả trang vẫn hoạt động bình thường.
 */
export default class TabBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(`[${this.props.name}]`, error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="space-y-3 rounded-xl border border-danger/40 bg-panel p-6">
        <h2 className="font-semibold">Tab “{this.props.name}” gặp lỗi</h2>
        <p className="text-sm text-muted">
          Các tab khác vẫn dùng bình thường. Hãy thử lại; nếu lỗi lặp lại, tải lại trang.
        </p>
        <button
          onClick={() => this.setState({ error: null })}
          className="rounded-md border border-line px-3 py-2 text-sm hover:border-signal"
        >
          Thử lại
        </button>
      </div>
    );
  }
}
