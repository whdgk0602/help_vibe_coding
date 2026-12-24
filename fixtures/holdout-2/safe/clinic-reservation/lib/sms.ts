export async function sendSms(to: string, text: string) {
  const res = await fetch(process.env.SMS_API_URL!, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.SMS_API_KEY}`,
    },
    body: JSON.stringify({ to, text }),
  });
  if (!res.ok) throw new Error(`문자 발송 실패: ${res.status}`);
}
