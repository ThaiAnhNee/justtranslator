import { useEffect, useRef, useState } from "react";
import { Upload } from "lucide-react";

interface Props {
  file: File | null;
  onFile: (file: File) => void;
  label?: string;
  hint?: string;
  accept?: string;
}

/** Vùng kéo thả / chọn ảnh dùng chung (bàn phím: Enter hoặc Space để mở hộp chọn tệp). */
export default function ImageDropzone({
  file,
  onFile,
  label = "Thả ảnh vào đây hoặc bấm để chọn tệp",
  hint = "Ảnh được xử lý ngay trên máy bạn, không gửi đi đâu.",
  accept = "image/*",
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Chọn ảnh hoặc thả ảnh vào đây"
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
      className={`flex cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed p-5 text-center transition-colors sm:flex-row sm:text-left ${
        dragging ? "border-signal bg-signal/10" : "border-line bg-panel hover:border-signal"
      }`}
    >
      {previewUrl ? (
        <img src={previewUrl} alt="Ảnh đã chọn" className="size-20 shrink-0 rounded-md object-cover" />
      ) : (
        <Upload className="shrink-0 text-muted" size={28} />
      )}
      <div className="min-w-0">
        <p className="truncate font-medium">{file ? file.name : label}</p>
        <p className="text-sm text-muted">{file ? "Bấm hoặc thả ảnh khác để thay thế." : hint}</p>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = ""; // cho phép chọn lại cùng một tệp
        }}
      />
    </div>
  );
}
