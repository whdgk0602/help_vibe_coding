import "server-only";
import Stripe from "stripe";

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

/** Returns the event only when the signature matches, otherwise null. */
export async function readVerifiedEvent(request: Request): Promise<Stripe.Event | null> {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return null;
  const payload = await request.text();
  try {
    return stripe.webhooks.constructEvent(
      payload,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET!
    );
  } catch {
    return null;
  }
}
