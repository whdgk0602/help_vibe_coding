import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getServerSupabase } from "@/lib/supabase-server";

export async function POST(req: Request) {
  const supabase = await getServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in" }, { status: 401 });

  const { kitId, qty, shipping } = await req.json();
  const { data: kit } = await supabase.from("meal_kits").select("id, name, price_cents").eq("id", kitId).single();
  if (!kit) return NextResponse.json({ error: "Unknown kit" }, { status: 404 });

  const { data: order, error } = await supabase
    .from("orders")
    .insert({
      user_id: user.id,
      total_cents: kit.price_cents * qty,
      recipient_name: shipping.name,
      phone: shipping.phone,
      address_line: shipping.line1,
      city: shipping.city,
      postal_code: shipping.zip,
    })
    .select("id")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await supabase.from("order_items").insert({ order_id: order.id, kit_id: kit.id, qty, unit_price_cents: kit.price_cents });

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    metadata: { order_id: order.id, user_id: user.id },
    line_items: [{ quantity: qty, price_data: { currency: "usd", unit_amount: kit.price_cents, product_data: { name: kit.name } } }],
    success_url: `${process.env.NEXT_PUBLIC_SITE_URL}/account`,
  });
  return NextResponse.json({ url: session.url });
}
