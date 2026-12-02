import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { ActionForm } from "@/components/ActionForm";
import { Badge } from "@/components/ui";
import { addAgentAction, setMemberStatusAction } from "@/app/actions/business";

export const metadata = { title: "Agents" };

interface Member {
  user_id: string;
  role: string;
  status: string;
  full_name: string | null;
  email: string | null;
  mobile: string | null;
}

export default async function AgentsPage() {
  const session = await getSession();
  const active = session?.active;
  if (!session || !active) return null;
  if (active.role !== "admin") redirect("/app");
  const { t } = await getT();
  const supabase = await createClient();
  const { data } = await supabase.from("member_directory").select("user_id, role, status, full_name, email, mobile").eq("organization_id", active.organization_id).order("created_at");

  return (
    <>
      <h1>{t("nav.agents")}</h1>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>{t("agents.add")}</h2>
        <p className="muted">{t("agents.add_hint")}</p>
        <ActionForm action={addAgentAction} submit={t("agents.add")} resetOnSuccess>
          <label>
            {t("auth.email")}
            <input name="email" type="email" required autoComplete="off" />
          </label>
          <label>
            {t("agents.role")}
            <select name="role" defaultValue="agent">
              <option value="agent">{t("role.agent")}</option>
              <option value="admin">{t("role.admin")}</option>
            </select>
          </label>
        </ActionForm>
      </div>
      <div className="card">
        <ul className="list">
          {((data ?? []) as Member[]).map((m) => (
            <li key={m.user_id} className="row between">
              <span>
                <strong>{m.full_name || m.email}</strong> <Badge>{t(`role.${m.role}` as never)}</Badge> {m.status !== "active" ? <Badge tone="warn">{t("common.inactive")}</Badge> : null}
                <div className="muted">
                  {m.email}
                  {m.mobile ? ` · ${m.mobile}` : ""}
                </div>
              </span>
              {m.user_id !== session.userId ? (
                <form action={setMemberStatusAction}>
                  <input type="hidden" name="user" value={m.user_id} />
                  <input type="hidden" name="status" value={m.status === "active" ? "inactive" : "active"} />
                  <button className="btn secondary">{m.status === "active" ? t("agents.deactivate") : t("agents.activate")}</button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
