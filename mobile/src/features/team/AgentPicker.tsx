import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { Chips } from "@/components/ui";

/** Admin picks the agent responsible (or none). */
export function AgentPicker({ org, value, onChange, label }: { org: string; value: string; onChange: (v: string) => void; label?: string }) {
  const { t } = useI18n();
  const [agents, setAgents] = useState<{ user_id: string; full_name: string | null; email: string | null }[]>([]);
  useEffect(() => {
    supabase
      .from("member_directory")
      .select("user_id, full_name, email")
      .eq("organization_id", org)
      .eq("role", "agent")
      .eq("status", "active")
      .then(({ data }) => setAgents((data ?? []) as typeof agents));
  }, [org]);
  return (
    <Chips
      label={label ?? t("borrowers.assigned_agent")}
      value={value}
      onChange={onChange}
      options={[["", "—"], ...agents.map((a) => [a.user_id, a.full_name || a.email || "?"] as [string, string])]}
    />
  );
}
