export interface Language {
  code: string; // mã ISO dùng cho M2M100
  name: string;
  nllb: string; // mã FLORES-200 dùng cho NLLB
}

export const LANGUAGES: Language[] = [
  { code: "vi", name: "Tiếng Việt", nllb: "vie_Latn" },
  { code: "en", name: "Tiếng Anh", nllb: "eng_Latn" },
  { code: "fr", name: "Tiếng Pháp", nllb: "fra_Latn" },
  { code: "de", name: "Tiếng Đức", nllb: "deu_Latn" },
  { code: "es", name: "Tiếng Tây Ban Nha", nllb: "spa_Latn" },
  { code: "zh", name: "Tiếng Trung (giản thể)", nllb: "zho_Hans" },
  { code: "ja", name: "Tiếng Nhật", nllb: "jpn_Jpan" },
  { code: "ko", name: "Tiếng Hàn", nllb: "kor_Hang" },
  { code: "ru", name: "Tiếng Nga", nllb: "rus_Cyrl" },
  { code: "th", name: "Tiếng Thái", nllb: "tha_Thai" },
];

export type ModelFamily = "nllb" | "m2m100";

export interface ModelInfo {
  id: string; // repo trên Hugging Face
  label: string;
  family: ModelFamily;
  dtype: "q8" | "q4" | "fp16" | "fp32";
  sizeHint: string;
  description: string;
}

/**
 * Hãy kiểm tra repo còn tồn tại trên huggingface.co trước khi dùng.
 * Muốn thêm model nhỏ hơn (vd. cặp ngôn ngữ riêng của Helsinki-NLP/opus-mt),
 * thêm một dòng ở đây; nếu chưa có bản ONNX thì chuyển bằng Optimum.
 */
export const MODELS: ModelInfo[] = [
  {
    id: "Xenova/nllb-200-distilled-600M",
    label: "NLLB-200 600M",
    family: "nllb",
    dtype: "q8",
    sizeHint: "khoảng 600–900 MB",
    description: "Chất lượng tốt nhất trong danh sách, dịch qua lại giữa mọi ngôn ngữ đã liệt kê.",
  },
  {
    id: "Xenova/m2m100_418M",
    label: "M2M100 418M",
    family: "m2m100",
    dtype: "q8",
    sizeHint: "khoảng 400–600 MB",
    description: "Nhẹ hơn một chút, chất lượng thấp hơn NLLB, phù hợp máy yếu.",
  },
];

export const getModel = (id: string) => MODELS.find((m) => m.id === id);

/** Đổi mã ngôn ngữ của UI sang mã mà họ model yêu cầu. */
export function langCodeFor(model: ModelInfo, code: string): string {
  const lang = LANGUAGES.find((l) => l.code === code);
  if (!lang) throw new Error(`Ngôn ngữ không được hỗ trợ: ${code}`);
  return model.family === "nllb" ? lang.nllb : lang.code;
}
