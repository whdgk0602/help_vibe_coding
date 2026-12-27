import { NextResponse } from "next/server";
import Stripe from "stripe";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in" }, { status: 401 });

  const { productId, quantity, shippingName, shippingAddress } = await req.json();
  const qty = Math.max(1, Math.min(10, Number(quantity) || 1));
  const db = supabaseAdmin();
  const { data: product } = await db
    .from("products").select("id, name, price_cents").eq("id", productId).eq("active", true).single();
  if (!product) return NextResponse.json({ error: "Unknown product" }, { status: 404 });

  const { data: order, error } = await db
    .from("orders")
    .insert({
      customer_id: auth.user.id,
      shipping_name: shippingName,
      shipping_address: shippingAddress,
      total_cents: product.price_cents * qty,
    })
    .select("id")
    .single();
  if (error) return NextResponse.json({ error: "Could not create order" }, { status: 500 });
  await db.from("order_items").insert({
    order_id: order.id, product_id: product.id, quantity: qty, unit_price_cents: product.price_cents,
  });

  const stripe = new Stripe(process.env.STRIPE_API_KEY!);
  const origin = new URL(req.url).origin;
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    metadata: { orderId: order.id },
    line_items: [{
      quantity: qty,
      price_data: { currency: "usd", unit_amount: product.price_cents, product_data: { name: product.name } },
    }],
    success_url: `${origin}/orders/${order.id}`,
    cancel_url: origin,
  });
  return NextResponse.json({ url: session.url });
}
