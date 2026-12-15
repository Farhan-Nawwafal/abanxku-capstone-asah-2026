import type { PriceReview } from "@/lib/catalog-price-review";

export function CatalogPriceWarning({ review }: { review?: PriceReview }) {
  if (!review) return null;
  return (
    <div className="info-box warning">
      <div>
        <strong>Periksa kembali nominal harga</strong>
        <ul>
          {review.messages.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
        <p>Hitung kembali jumlah nol atau cocokkan dengan nota harga.</p>
        <label className="flex items-center gap-2">
          <input
            key={review.key}
            type="checkbox"
            name="priceConfirmation"
            value={review.key}
            required
          />
          Saya sudah memeriksa harga dan memastikan nominalnya benar.
        </label>
      </div>
    </div>
  );
}
