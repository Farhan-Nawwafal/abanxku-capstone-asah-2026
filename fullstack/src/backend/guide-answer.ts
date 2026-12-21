import { z } from "zod";

const text = z.string().trim().min(1).max(6000);
const parts = z.object({
  answer: text,
  limitation: z.string().trim().max(6000).nullish(),
});
export const guidePayload = z.union([text, parts]);

export const restockTopic = "Rekomendasi pengadaan";
export const restockExample =
  "Contoh saat stok mencapai titik pesan ulang\nTarget stok oli 20 botol, termasuk cadangan. Jika tersisa 5 botol, pesan 20 − 5 = 15 botol.";

const restricted =
  /https?:\/\/|@|(?:Rp|IDR)\s*\d|harga beli|gaji|password|token|api[_ -]?key/i;

// Some AE versions serialize the model's answer a second time inside the
// API envelope. Only read the two public fields, never stringify a response.
function unpack(
  payload: z.infer<typeof guidePayload>,
): z.infer<typeof parts> | undefined {
  let value: unknown = payload;
  for (let depth = 0; depth < 2 && typeof value === "string"; depth++) {
    const raw = value
      .trim()
      .replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1");
    if (restricted.test(raw)) return;
    if (!/^(?:\{|\[|")/.test(raw)) return { answer: raw };
    try {
      value = JSON.parse(raw);
    } catch {
      return;
    }
  }
  return parts.safeParse(value).data;
}

function prose(value: string) {
  return value
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/^\s*Jawaban:\s*/i, "")
    .replace(/\brestock\b/gi, "restok")
    .replace(
      /^(?:Berdasarkan kebijakan bengkel, )?jumlah restok ditentukan dengan mempertimbangkan /i,
      "Untuk menentukan jumlah restok, perhatikan ",
    )
    .replace(/\b(?:periode )?cakupan minggu\b/gi, "periode persediaan")
    .replace(/\blead time\b/gi, "waktu tunggu")
    .replace(/\bmodul Gudang\b/gi, "Stok & Lokasi")
    .replace(/\bknowledge base\b/gi, "panduan bengkel")
    .replace(/\baplikasi(?:\s*\/\s*| atau )Firestore\b/gi, "aplikasi bengkel")
    .replace(/\bFirestore\b/gi, "aplikasi bengkel")
    .replace(/\s*\u2014\s*/g, " - ")
    .trim();
}

// Used for both new answers and previously saved guide messages. Re-reading
// an already formatted answer must not add the example or note a second time.
export function guideAnswer(
  payload: z.infer<typeof guidePayload>,
  topic: string,
) {
  const decoded = unpack(payload);
  if (!decoded) return;
  const { answer, limitation } = decoded;
  const content = [answer, limitation].join("\n");
  if (
    restricted.test(content) ||
    /[{}]|```|"(?:answer|limitation)"\s*:/.test(content)
  )
    return;
  const main = prose(answer)
    .replace(
      /(?:Informasi ini|Jawaban ini|Sumber)\s+[^.!?\n]*?\b(?:api\/)?model_service\.py\.?/gi,
      "",
    )
    .replace(
      /Jumlah pembelian diarahkan untuk mencapai target stok[^.!?\n]*\./gi,
      "Saat stok sudah di titik pesan ulang atau lebih rendah, kurangi target stok dengan stok yang tersisa. Bulatkan hasilnya ke atas.",
    )
    .trim();
  if (!main) return;
  const restock = topic === restockTopic;
  const paragraphs = [main];
  if (
    restock &&
    /target stok|titik pesan ulang|jumlah restok/i.test(main) &&
    !/contoh|misal/i.test(main)
  )
    paragraphs.push(restockExample);
  if (limitation) {
    const note =
      restock && /Firestore/i.test(limitation)
        ? "Untuk jumlah sebenarnya, cocokkan stok fisik dengan catatan di Stok & Lokasi sebelum memesan."
        : prose(limitation);
    if (note && note !== main) paragraphs.push(note);
  }
  const result = paragraphs.join("\n\n");
  if (restricted.test(result) || /\.py\b|\bapi\//i.test(result)) return;
  return text.safeParse(result).data;
}
