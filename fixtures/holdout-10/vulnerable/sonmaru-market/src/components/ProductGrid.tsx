"use client";

import Link from "next/link";
import { useProducts } from "@/hooks/useProducts";

export default function ProductGrid() {
  const products = useProducts();
  return (
    <ul className="grid">
      {products.map((p) => (
        <li key={p.id}>
          <Link href={`/products/${p.slug}`}>{p.name}</Link>
          <span>{p.price.toLocaleString("ko-KR")}원</span>
        </li>
      ))}
    </ul>
  );
}
