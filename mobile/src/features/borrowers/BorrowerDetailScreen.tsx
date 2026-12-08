import { useEffect, useState } from "react";
import { Linking, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAgency } from "@/lib/session";
import { useI18n, type Key } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { useData, must } from "@/lib/useData";
import { supabase } from "@/lib/supabase";
import { signedUrl, signedUrls } from "@/lib/upload";
import { errorCode, formatDate, formatDateTime, shortRupees } from "@/lib/format";
import { Badge, Button, Card, Chips, Empty, Field, KV, List, Msg, Row, Screen, Skeleton, T } from "@/components/ui";
import { ActionCard } from "@/components/Action";
import { AgentPicker } from "@/features/team/AgentPicker";
import { Thumb } from "@/components/ImageViewer";
import { PhotoField } from "@/components/PhotoField";
import { forgetBorrowerPhoto } from "@/lib/borrowerPhotos";
import { ProofTypePicker, type ProofType } from "@/features/borrowers/NewBorrowerScreen";
import { AddPhotos, PhotoGrid, docLabel, type NewPhoto } from "@/features/borrowers/MorePhotos";

export default function BorrowerDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { org, isAdmin, readOnly } = useAgency();
  const { t, tErr: tErrCode } = useI18n();
  const { c } = useTheme();
  const [photo, setPhoto] = useState<string | null>(null);
  const [proofUrl, setProofUrl] = useState<string | null>(null);

  const { data, loading, refreshing, refresh, reload } = useData(async () => {
    const b = must(await supabase.from("agency_borrowers").select("*").eq("id", id).eq("organization_id", org).maybeSingle()) as Record<string, unknown> | null;
    if (!b) return null;
    const [loans, attempts, link, docs] = await Promise.all([
      supabase.from("loan_overview").select("id, loan_number, status, principal_paise, installments_paid_paise, outstanding_paise, next_due_date, is_overdue").eq("agency_borrower_id", id).order("disbursed_on", { ascending: false }),
      supabase.from("collection_attempts").select("id, outcome, promised_date, note, attempted_at").eq("agency_borrower_id", id).order("attempted_at", { ascending: false }).limit(20),
      supabase.from("borrower_agency_links").select("status").eq("agency_borrower_id", id).order("requested_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("borrower_documents").select("id, path, doc_type, note, created_at").eq("organization_id", org).eq("agency_borrower_id", id).order("created_at", { ascending: true }),
    ]);
    return {
      b,
      loans: (loans.data ?? []) as { id: string; loan_number: string; status: string; principal_paise: number; installments_paid_paise: number; outstanding_paise: number; next_due_date: string | null; is_overdue: boolean }[],
      attempts: (attempts.data ?? []) as { id: string; outcome: string; promised_date: string | null; note: string | null; attempted_at: string }[],
      link: link.data as { status: string } | null,
      docs: (docs.data ?? []) as { id: string; path: string; doc_type: string; note: string | null; created_at: string }[],
    };
  }, [id, org]);

  useEffect(() => {
    if (data?.b.photo_path) signedUrl("borrower-photos", String(data.b.photo_path)).then(setPhoto);
  }, [data?.b.photo_path]);
  useEffect(() => {
    if (data?.b.id_proof_path) signedUrl("borrower-photos", String(data.b.id_proof_path)).then(setProofUrl);
  }, [data?.b.id_proof_path]);
  const [docUrls, setDocUrls] = useState<Record<string, string>>({});
  const docKey = (data?.docs ?? []).map((d) => d.path).join("|");
  useEffect(() => {
    const paths = docKey ? docKey.split("|") : [];
    if (paths.length) signedUrls("borrower-photos", paths).then(setDocUrls);
  }, [docKey]);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [docMsg, setDocMsg] = useState<string | null>(null);

  async function addDocs(items: NewPhoto[]) {
    setDocMsg(null);
    for (const it of items) {
      const { error } = await supabase.rpc("add_borrower_document", { p_org: org, p_borrower: id, p_path: it.path, p_doc_type: it.type, p_note: it.note || null });
      if (error) {
        setDocMsg(tErr(error));
        break;
      }
    }
    reload();
  }
  async function removeDoc() {
    if (!removeId) return;
    setRemoveBusy(true);
    setDocMsg(null);
    const { error } = await supabase.rpc("remove_borrower_document", { p_org: org, p_document: removeId });
    setRemoveBusy(false);
    if (error) setDocMsg(tErr(error));
    else {
      setRemoveId(null);
      reload();
    }
  }
  function tErr(e: { message?: string; code?: string }) {
    return /fetch|network/i.test(e.message ?? "") ? t("m.no_internet") : tErrCode(errorCode(e));
  }

  const [agent, setAgent] = useState<string>("");
  const [delReason, setDelReason] = useState("");
  const [status, setStatus] = useState<"active" | "inactive">("active");
  const [eName, setEName] = useState("");
  const [eHouse, setEHouse] = useState("");
  const [eStreet, setEStreet] = useState("");
  const [eVillage, setEVillage] = useState("");
  const [newPhoto, setNewPhoto] = useState<string | null>(null);
  const [newProof, setNewProof] = useState<string | null>(null);
  const [proofType, setProofType] = useState<ProofType>("aadhaar");
  useEffect(() => {
    if (data) {
      setEName(String(data.b.full_name ?? ""));
      setEHouse(String(data.b.house ?? ""));
      setEStreet(String(data.b.street ?? ""));
      setEVillage(String(data.b.village ?? ""));
      setProofType((data.b.id_proof_type as ProofType) || "aadhaar");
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
          {photo ? <Thumb uri={photo} size={72} label={undefined} /> : null}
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

      <Card style={{ gap: 12 }}>
        <T variant="h2">{t("borrowers.documents")}</T>
        <View style={{ flexDirection: "row", gap: 16 }}>
          <Thumb uri={photo} label={t("borrowers.person_photo")} size={120} />
          <Thumb uri={proofUrl} label={b.id_proof_type ? t(`proof.${String(b.id_proof_type)}` as Key) : t("borrowers.id_proof")} size={120} />
        </View>
        {photo || proofUrl ? (
          <T variant="small" tone="muted">
            {t("img.tap_to_view")}
          </T>
        ) : null}
      </Card>

      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <T variant="h2">{t("docs.title")}</T>
          {data.docs.length ? <Badge text={t("docs.count", { n: data.docs.length })} /> : null}
        </View>
        {data.docs.length ? (
          <PhotoGrid
            items={data.docs.map((d) => ({ key: d.id, uri: docUrls[d.path] ?? null, label: docLabel(t, d.doc_type, d.note) }))}
            onRemove={isAdmin && !readOnly ? (k) => setRemoveId(k) : undefined}
          />
        ) : (
          <T variant="small" tone="muted">
            {t("docs.none")}
          </T>
        )}
        {removeId ? (
          <View style={{ gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.danger }}>
            <T variant="small">{t("docs.remove_confirm")}</T>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button title={t("common.close")} variant="ghost" style={{ flex: 1 }} onPress={() => setRemoveId(null)} />
              <Button title={t("docs.remove")} variant="danger" style={{ flex: 1 }} busy={removeBusy} onPress={removeDoc} />
            </View>
          </View>
        ) : null}
        {docMsg ? <Msg text={docMsg} /> : null}
        {!readOnly ? <AddPhotos org={org} onAdded={addDocs} /> : null}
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
        <>
          <Card style={{ gap: 0, paddingVertical: 8 }}>
            <KV first label={t("bsum.loans")} value={String(loans.length)} />
            <KV label={t("bsum.given")} value={shortRupees(loans.reduce((a, l) => a + Number(l.principal_paise), 0))} />
            <KV label={t("bsum.paid")} value={<T style={{ fontWeight: "700", color: c.ok }}>{shortRupees(loans.reduce((a, l) => a + Number(l.installments_paid_paise), 0))}</T>} />
            <KV label={t("bsum.outstanding")} value={<T variant="money">{shortRupees(loans.filter((l) => l.status === "active").reduce((a, l) => a + Number(l.outstanding_paise), 0))}</T>} />
          </Card>
          <List>
            {loans.map((l, i) => (
              <Row
                key={l.id}
                first={i === 0}
                highlight={l.is_overdue ? "danger" : undefined}
                title={
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <T style={{ fontWeight: "600" }}>{l.loan_number}</T>
                    <Badge text={l.is_overdue ? t("loans.overdue") : t(`status.${l.status}` as Key)} tone={l.is_overdue ? "danger" : l.status === "active" ? "ok" : undefined} />
                  </View>
                }
                subtitle={`${t("bsum.given")} ${shortRupees(l.principal_paise)} · ${t("bsum.paid")} ${shortRupees(l.installments_paid_paise)}`}
                right={
                  <View style={{ alignItems: "flex-end" }}>
                    <T variant="small" tone="muted">
                      {t("bsum.outstanding")}
                    </T>
                    <T style={{ fontWeight: "700" }}>{shortRupees(l.outstanding_paise)}</T>
                  </View>
                }
                onPress={() => router.push({ pathname: "/agency/loan/[id]", params: { id: l.id } })}
              />
            ))}
          </List>
        </>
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
                p_full_name: eName.trim() || null,
                p_house: eHouse.trim(),
                p_street: eStreet.trim(),
                p_village: eVillage.trim(),
                p_photo_path: newPhoto,
                p_referred_by_text: null,
                p_assigned_agent_id: agent || null,
                p_status: status,
                p_id_proof_path: newProof,
                p_id_proof_type: newProof || b.id_proof_path ? proofType : null,
              })
            ).error
          }
          onDone={() => {
            if (newPhoto) forgetBorrowerPhoto(id);
            setNewPhoto(null);
            setNewProof(null);
            reload();
          }}
        >
          <Field label={t("borrowers.full_name")} value={eName} onChangeText={setEName} autoCapitalize="words" />
          <Field label={t("borrowers.house")} value={eHouse} onChangeText={setEHouse} />
          <Field label={t("borrowers.street")} value={eStreet} onChangeText={setEStreet} />
          <Field label={t("borrowers.village")} value={eVillage} onChangeText={setEVillage} />
          <PhotoField label={t("borrowers.person_photo")} bucket="borrower-photos" folder={org} onPath={setNewPhoto} current={photo} />
          <ProofTypePicker value={proofType} onChange={setProofType} />
          <PhotoField label={t("borrowers.id_proof")} bucket="borrower-photos" folder={org} onPath={setNewProof} crop={false} current={proofUrl} hint={t("borrowers.id_proof_hint")} />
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
      {isAdmin && !readOnly ? (
        <ActionCard
          title={t("del.borrower")}
          icon="trash-outline"
          danger
          submit={t("del.borrower")}
          okText={t("del.done")}
          run={async () => (await supabase.rpc("delete_borrower", { p_borrower: id, p_reason: delReason.trim() })).error}
          onDone={() => router.back()}
        >
          <T variant="small" tone="muted">
            {t("del.borrower_hint")}
          </T>
          <Field label={t("common.reason")} value={delReason} onChangeText={setDelReason} maxLength={200} />
        </ActionCard>
      ) : null}
    </Screen>
  );
}
