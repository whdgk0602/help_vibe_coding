"use server";

import { redirect } from "next/navigation";
import { stripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type CartLine = { productId: number; quantity: number };

export async function checkout(lines: CartLine[]) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) redirect("/login?next=/cart");

  const { data: products } = await supabase
    .from("products")
    .select("id, price_cents, stripe_price_id")
    .in("id", lines.map((l) => l.productId));
  if (!products || products.length !== lines.length) throw new Error("Some products are unavailable");

  const priced = lines.map((line) => ({
    ...line,
    product: products.find((p) => p.id === line.productId)!,
  }));

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer_email: user.email,
    shipping_address_collection: { allowed_countries: ["US"] },
    line_items: priced.map((l) => ({ price: l.product.stripe_price_id, quantity: l.quantity })),
    success_url: `${process.env.NEXT_PUBLIC_SITE_URL}/orders`,
    cancel_url: `${process.env.NEXT_PUBLIC_SITE_URL}/cart`,
  });

  // Customers have no insert policy, so the order is written with the service role
  const admin = createAdminClient();
  const { data: order, error } = await admin
    .from("orders")
    .insert({ user_id: user.id, email: user.email, stripe_session_id: session.id })
    .select("id")
    .single();
  if (error) throw error;

  await admin.from("order_items").insert(
    priced.map((l) => ({
      order_id: order.id,
      product_id: l.productId,
      quantity: l.quantity,
      unit_price_cents: l.product.price_cents,
    })),
  );

  redirect(session.url!);
}
