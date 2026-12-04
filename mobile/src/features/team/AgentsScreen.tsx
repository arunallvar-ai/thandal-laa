import { useState } from "react";
import { View } from "react-native";
import { useAgency } from "@/lib/session";
import { useI18n, type Key } from "@/lib/i18n";
import { useData, must } from "@/lib/useData";
import { supabase } from "@/lib/supabase";
import { Badge, Button, Card, Chips, Empty, Field, List, Row, Screen, Skeleton, T } from "@/components/ui";
import { ActionCard } from "@/components/Action";

interface M {
  user_id: string;
  role: string;
  status: string;
  full_name: string | null;
  email: string | null;
  mobile: string | null;
}

export default function Agents() {
  const { org, userId, readOnly } = useAgency();
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"agent" | "admin">("agent");
  const [removeId, setRemoveId] = useState("");
  const [removeReason, setRemoveReason] = useState("");
  const { data, loading, refreshing, refresh, reload } = useData(
    async () => must(await supabase.from("member_directory").select("user_id, role, status, full_name, email, mobile").eq("organization_id", org).order("role").order("full_name")) as M[],
    [org],
  );
  if (loading) return <Skeleton rows={4} />;
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      {!readOnly ? (
        <ActionCard
          title={t("agents.add")}
          icon="person-add-outline"
          submit={t("agents.add")}
          okText={t("agents.added")}
          run={async () => {
            const e = email.trim().toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return "invalid_email";
            return (await supabase.rpc("add_member_by_email", { p_org: org, p_email: e, p_role: role })).error;
          }}
          onDone={() => {
            setEmail("");
            reload();
          }}
        >
          <T variant="small" tone="muted">
            {t("agents.add_hint")}
          </T>
          <Field label={t("auth.email")} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
          <Chips
            label={t("agents.role")}
            value={role}
            onChange={setRole}
            options={[
              ["agent", t("role.agent")],
              ["admin", t("role.admin")],
            ]}
          />
        </ActionCard>
      ) : null}
      {(data ?? []).length === 0 ? (
        <Card>
          <Empty text={t("common.none")} />
        </Card>
      ) : (
        <List>
          {(data ?? []).map((m, i) => (
            <Row
              key={m.user_id}
              first={i === 0}
              title={m.full_name || m.email || "—"}
              subtitle={`${t(`role.${m.role}` as Key)}${m.email ? ` · ${m.email}` : ""}`}
              right={
                <View style={{ alignItems: "flex-end", gap: 6 }}>
                  {m.status !== "active" ? <Badge text={t("common.inactive")} tone="warn" /> : null}
                  {!readOnly && m.user_id !== userId ? (
                    <Button
                      title={m.status === "active" ? t("agents.deactivate") : t("agents.activate")}
                      variant={m.status === "active" ? "secondary" : "primary"}
                      onPress={async () => {
                        await supabase.rpc("set_member_status", { p_org: org, p_user: m.user_id, p_status: m.status === "active" ? "inactive" : "active" });
                        reload();
                      }}
                      style={{ minHeight: 38, paddingHorizontal: 12 }}
                    />
                  ) : null}
                </View>
              }
            />
          ))}
        </List>
      )}
      {!readOnly && (data ?? []).some((m) => m.user_id !== userId) ? (
        <ActionCard
          title={t("del.member")}
          icon="person-remove-outline"
          danger
          submit={t("del.member")}
          okText={t("del.done")}
          run={async () => {
            if (!removeId) return "user_not_found";
            return (await supabase.rpc("remove_member", { p_org: org, p_user: removeId, p_reason: removeReason.trim() })).error;
          }}
          onDone={() => {
            setRemoveId("");
            setRemoveReason("");
            reload();
          }}
        >
          <T variant="small" tone="muted">
            {t("del.member_hint")}
          </T>
          <Chips
            value={removeId}
            onChange={setRemoveId}
            options={(data ?? []).filter((m) => m.user_id !== userId).map((m) => [m.user_id, m.full_name || m.email || "—"] as [string, string])}
          />
          <Field label={t("common.reason")} value={removeReason} onChangeText={setRemoveReason} maxLength={200} />
        </ActionCard>
      ) : null}
    </Screen>
  );
}
