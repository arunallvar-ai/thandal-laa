import { useEffect, useState } from "react";
import { Image, Linking, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAgency } from "@/lib/session";
import { useI18n, type Key } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { useData, must } from "@/lib/useData";
import { supabase } from "@/lib/supabase";
import { signedUrl } from "@/lib/upload";
import { formatDate, formatDateTime, shortRupees } from "@/lib/format";
import { Badge, Button, Card, Chips, Empty, KV, List, Msg, Row, Screen, Skeleton, T } from "@/components/ui";
import { ActionCard } from "@/components/Action";
import { AgentPicker } from "@/components/AgentPicker";

export default function BorrowerDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { org, isAdmin, readOnly } = useAgency();
  const { t } = useI18n();
  const { c } = useTheme();
  const [photo, setPhoto] = useState<string | null>(null);

  const { data, loading, refreshing, refresh, reload } = useData(async () => {
    const b = must(await supabase.from("agency_borrowers").select("*").eq("id", id).eq("organization_id", org).maybeSingle()) as Record<string, unknown> | null;
    if (!b) return null;
    const [loans, attempts, link] = await Promise.all([
      supabase.from("loan_overview").select("id, loan_number, status, outstanding_paise, next_due_date, is_overdue").eq("agency_borrower_id", id).order("disbursed_on", { ascending: false }),
      supabase.from("collection_attempts").select("id, outcome, promised_date, note, attempted_at").eq("agency_borrower_id", id).order("attempted_at", { ascending: false }).limit(20),
      supabase.from("borrower_agency_links").select("status").eq("agency_borrower_id", id).order("requested_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    return {
      b,
      loans: (loans.data ?? []) as { id: string; loan_number: string; status: string; outstanding_paise: number; next_due_date: string | null; is_overdue: boolean }[],
      attempts: (attempts.data ?? []) as { id: string; outcome: string; promised_date: string | null; note: string | null; attempted_at: string }[],
      link: link.data as { status: string } | null,
    };
  }, [id, org]);

  useEffect(() => {
    if (data?.b.photo_path) signedUrl("borrower-photos", String(data.b.photo_path)).then(setPhoto);
  }, [data?.b.photo_path]);

  const [agent, setAgent] = useState<string>("");
  const [status, setStatus] = useState<"active" | "inactive">("active");
  useEffect(() => {
    if (data) {
      setAgent(String(data.b.assigned_agent_id ?? ""));
      setStatus(data.b.status === "inactive" ? "inactive" : "active");
    }
  }, [data]);

  if (loading) return <Skeleton rows={5} />;
  if (!data) {
    return (
      <Screen>
        <Msg text={t("err.borrower_not_found")} />
      </Screen>
    );
  }
  const { b, loans, attempts, link } = data;
  const mobile = String(b.mobile);
  const lat = b.latitude == null ? null : Number(b.latitude);
  const lng = b.longitude == null ? null : Number(b.longitude);
  const address = [b.house, b.street, b.village].filter(Boolean).join(", ");

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
          {photo ? <Image source={{ uri: photo }} style={{ width: 72, height: 72, borderRadius: 16, backgroundColor: c.soft }} /> : null}
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="big">{String(b.full_name)}</T>
            <T tone="muted">{mobile.replace(/^\+91/, "")}</T>
            {b.status !== "active" ? <Badge text={t("common.inactive")} tone="warn" /> : null}
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button title={t("m.call")} icon="call" variant="secondary" style={{ flex: 1 }} onPress={() => Linking.openURL(`tel:${mobile}`)} />
          <Button title="WhatsApp" icon="logo-whatsapp" variant="secondary" style={{ flex: 1 }} onPress={() => Linking.openURL(`https://wa.me/${mobile.replace(/\D/g, "")}`)} />
        </View>
        {lat !== null && lng !== null ? (
          <Button title={t("m.directions")} icon="navigate" variant="secondary" onPress={() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`)} />
        ) : (
          <T variant="small" tone="muted">
            {t("borrowers.no_gps")}
          </T>
        )}
        <View>
          {address ? <KV first label={t("settings.address")} value={address} /> : null}
          {b.referred_by_text ? <KV first={!address} label={t("borrowers.referred_by")} value={String(b.referred_by_text)} /> : null}
          <KV first={!address && !b.referred_by_text} label={t("borrowers.portal_link")} value={link ? <Badge text={t(`link.${link.status}` as Key)} tone={link.status === "approved" ? "ok" : "warn"} /> : t("borrowers.not_linked")} />
        </View>
      </Card>

      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <T variant="h2">{t("nav.loans")}</T>
        {isAdmin && !readOnly ? <Button title={`+ ${t("loans.new")}`} variant="ghost" onPress={() => router.push({ pathname: "/agency/loan/new", params: { borrower: id } })} /> : null}
      </View>
      {loans.length === 0 ? (
        <Card>
          <Empty text={t("common.none")} />
        </Card>
      ) : (
        <List>
          {loans.map((l, i) => (
            <Row
              key={l.id}
              first={i === 0}
              title={l.loan_number}
              subtitle={l.next_due_date ? `${t("loans.next_due")}: ${formatDate(l.next_due_date)}` : t(`status.${l.status}` as Key)}
              right={
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <T style={{ fontWeight: "700" }}>{shortRupees(l.outstanding_paise)}</T>
                  {l.is_overdue ? <Badge text={t("loans.overdue")} tone="danger" /> : null}
                </View>
              }
              onPress={() => router.push({ pathname: "/agency/loan/[id]", params: { id: l.id } })}
            />
          ))}
        </List>
      )}

      <T variant="h2">{t("attempts.title")}</T>
      {attempts.length === 0 ? (
        <Card>
          <Empty text={t("common.none")} icon="walk-outline" />
        </Card>
      ) : (
        <List>
          {attempts.map((a, i) => (
            <Row
              key={a.id}
              first={i === 0}
              title={t(`attempts.${a.outcome}` as Key)}
              subtitle={`${formatDateTime(a.attempted_at)}${a.promised_date ? ` · ${t("attempts.promised_date")}: ${formatDate(a.promised_date)}` : ""}${a.note ? ` · ${a.note}` : ""}`}
            />
          ))}
        </List>
      )}

      {isAdmin && !readOnly ? (
        <ActionCard
          title={t("common.edit")}
          icon="create-outline"
          submit={t("common.save")}
          run={async () =>
            (
              await supabase.rpc("update_borrower", {
                p_org: org,
                p_borrower: id,
                p_full_name: null,
                p_house: null,
                p_street: null,
                p_village: null,
                p_photo_path: null,
                p_referred_by_text: null,
                p_assigned_agent_id: agent || null,
                p_status: status,
              })
            ).error
          }
          onDone={reload}
        >
          <AgentPicker org={org} value={agent} onChange={setAgent} />
          <Chips
            label={t("common.status")}
            value={status}
            onChange={setStatus}
            options={[
              ["active", t("common.active")],
              ["inactive", t("common.inactive")],
            ]}
          />
        </ActionCard>
      ) : null}
    </Screen>
  );
}
