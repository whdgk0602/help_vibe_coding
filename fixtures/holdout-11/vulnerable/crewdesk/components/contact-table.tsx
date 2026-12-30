"use client";

import { useEffect, useState } from "react";
import { countContacts, listContacts, type Contact } from "@/lib/contacts";

export function ContactTable({ workspaceId }: { workspaceId: string }) {
  const [rows, setRows] = useState<Contact[]>([]);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    listContacts(workspaceId).then(setRows);
    countContacts(workspaceId).then(setTotal);
  }, [workspaceId]);

  return (
    <section>
      <h2>Contacts ({total})</h2>
      <table>
        <tbody>
          {rows.map((c) => (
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
