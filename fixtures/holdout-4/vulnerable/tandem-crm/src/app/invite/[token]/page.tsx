import { acceptInvite } from "./actions";

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <form
      action={async () => {
        "use server";
        await acceptInvite(token);
      }}
    >
      <h1>You have been invited to a workspace</h1>
      <button type="submit">Join</button>
    </form>
  );
}
