"use client";

import { useContacts } from "@/hooks/use-contacts";

export function ContactTable({ workspaceId }: { workspaceId: string }) {
  const { contacts, reload } = useContacts(workspaceId);
  return (
    <section>
      <button onClick={reload}>Refresh</button>
      <table>
        <tbody>
          {contacts.map((c) => (
            <tr key={c.id}>
              <td>{c.full_name}</td>
              <td>{c.company}</td>
              <td>{c.email}</td>
              <td>{c.phone}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
