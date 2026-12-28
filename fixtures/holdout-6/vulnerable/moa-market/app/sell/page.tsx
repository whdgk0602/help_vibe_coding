import { createListing } from "./actions";

export default function SellPage() {
  return (
    <form action={createListing}>
      <input name="title" placeholder="상품명" required />
      <input name="price" type="number" min={0} required />
      <textarea name="description" placeholder="상품 설명" />
      <button>등록</button>
    </form>
  );
}
