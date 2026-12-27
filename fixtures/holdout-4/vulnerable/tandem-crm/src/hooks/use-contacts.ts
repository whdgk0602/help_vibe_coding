import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export type Contact = {
  id: string;
  full_name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
};

export function useContacts(workspaceId: string) {
  const [contacts, setContacts] = useState<Contact[]>([]);

  const reload = useCallback(async () => {
    const { data } = await supabase
      .from("contacts")
      .select("id, full_name, company, email, phone")
      .eq("workspace_id", workspaceId)
      .order("full_name");
    setContacts(data ?? []);
  }, [workspaceId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { contacts, reload };
}
