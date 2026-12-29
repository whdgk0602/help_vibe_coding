import { NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { createClient } from "@/lib/supabase/server";
import { service } from "@/lib/supabase/service";

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in" }, { status: 401 });

  const { courseId } = await req.json();
  const { data: course } = await supabase
    .from("courses").select("id, title, price_cents").eq("id", courseId).eq("is_published", true).maybeSingle();
  if (!course) return NextResponse.json({ error: "Course not found" }, { status: 404 });

  const { data: profile } = await supabase
    .from("profiles").select("stripe_customer_id").eq("id", user.id).single();
  let customer = profile?.stripe_customer_id as string | null | undefined;
  if (!customer) {
    customer = (await stripe.customers.create({ email: user.email })).id;
    await service.from("profiles").update({ stripe_customer_id: customer }).eq("id", user.id);
  }

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer,
    metadata: { user_id: user.id, course_id: course.id },
    line_items: [{
      quantity: 1,
      price_data: { currency: "usd", unit_amount: course.price_cents, product_data: { name: course.title } },
    }],
    success_url: `${process.env.NEXT_PUBLIC_SITE_URL}/courses/${course.id}?paid=1`,
    cancel_url: `${process.env.NEXT_PUBLIC_SITE_URL}/courses/${course.id}`,
  });
  return NextResponse.json({ url: session.url });
}
