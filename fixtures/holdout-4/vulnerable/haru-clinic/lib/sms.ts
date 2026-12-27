export async function sendSms(to: string, text: string) {
  const res = await fetch(process.env.SMS_API_URL!, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ to, text }),
  });
  return res.ok;
}
