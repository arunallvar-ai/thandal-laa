import { useState } from "react";
import { router } from "expo-router";
import { useAgency } from "@/lib/session";
import { useI18n, type Key } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { errorCode } from "@/lib/format";
import { Button, Card, Chips, Field, Msg, Screen, T } from "@/components/ui";
import { PhotoField } from "@/components/PhotoField";
import { GpsField, type Gps } from "@/features/borrowers/GpsField";
import { AgentPicker } from "@/features/team/AgentPicker";
import { AddPhotos, PhotoGrid, docLabel, type NewPhoto } from "@/features/borrowers/MorePhotos";

export const PROOF_TYPES = ["aadhaar", "driving_licence", "voter_id", "pan", "ration_card", "other"] as const;
export type ProofType = (typeof PROOF_TYPES)[number];

export function ProofTypePicker({ value, onChange }: { value: ProofType; onChange: (v: ProofType) => void }) {
  const { t } = useI18n();
  return <Chips label={t("borrowers.id_proof_type")} value={value} onChange={onChange} options={PROOF_TYPES.map((p) => [p, t(`proof.${p}` as Key)] as [ProofType, string])} />;
}

export default function NewBorrower() {
  const { org, isAdmin } = useAgency();
  const { t, tErr } = useI18n();
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [house, setHouse] = useState("");
  const [street, setStreet] = useState("");
  const [village, setVillage] = useState("");
  const [referred, setReferred] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [proof, setProof] = useState<string | null>(null);
  const [proofType, setProofType] = useState<ProofType>("aadhaar");
  const [gps, setGps] = useState<Gps | null>(null);
  const [agent, setAgent] = useState("");
  const [extra, setExtra] = useState<NewPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    setErr(null);
    if (name.trim().length < 2) return setErr(t("err.name_required"));
    if (!/^[6-9]\d{9}$/.test(mobile.replace(/\D/g, "").slice(-10))) return setErr(t("err.invalid_mobile"));
    setBusy(true);
    const { data, error } = await supabase.rpc("register_borrower", {
      p_org: org,
      p_full_name: name.trim(),
      p_mobile: mobile.trim(),
      p_house: house.trim() || null,
      p_street: street.trim() || null,
      p_village: village.trim() || null,
      p_latitude: gps?.latitude ?? null,
      p_longitude: gps?.longitude ?? null,
      p_gps_captured_at: gps?.capturedAt ?? null,
      p_photo_path: photo,
      p_referred_by_text: referred.trim() || null,
      p_referred_by_borrower_id: null,
      p_assigned_agent_id: isAdmin && agent ? agent : null,
      p_id_proof_path: proof,
      p_id_proof_type: proof ? proofType : null,
    });
    if (error) {
      setBusy(false);
      return setErr(/fetch|network/i.test(error.message) ? t("m.no_internet") : tErr(errorCode(error)));
    }
    // Extra photos are saved after the borrower exists; any that fail can be added again on the borrower page.
    for (const it of extra) {
      const r = await supabase.rpc("add_borrower_document", { p_org: org, p_borrower: String(data), p_path: it.path, p_doc_type: it.type, p_note: it.note || null });
      if (r.error) break;
    }
    setBusy(false);
    router.replace({ pathname: "/agency/borrower/[id]", params: { id: String(data) } });
  }

  return (
    <Screen keyboard>
      <Card style={{ gap: 14 }}>
        <Field label={t("borrowers.full_name")} value={name} onChangeText={setName} autoCapitalize="words" />
        <Field label={t("borrowers.mobile")} value={mobile} onChangeText={setMobile} keyboardType="phone-pad" placeholder="98765 43210" maxLength={14} />
      </Card>
      <Card style={{ gap: 16 }}>
        <T variant="h2">{t("borrowers.documents")}</T>
        <PhotoField label={t("borrowers.person_photo")} bucket="borrower-photos" folder={org} onPath={setPhoto} />
        <ProofTypePicker value={proofType} onChange={setProofType} />
        <PhotoField label={t("borrowers.id_proof")} bucket="borrower-photos" folder={org} onPath={setProof} crop={false} hint={t("borrowers.id_proof_hint")} />
      </Card>
      <Card style={{ gap: 14 }}>
        <T variant="h2">{t("docs.title")}</T>
        <PhotoGrid items={extra.map((x) => ({ key: x.path, uri: x.uri, label: docLabel(t, x.type, x.note) }))} onRemove={(k) => setExtra((xs) => xs.filter((x) => x.path !== k))} />
        {extra.length ? (
          <T variant="small" tone="muted">
            {t("docs.pending", { n: extra.length })}
          </T>
        ) : null}
        <AddPhotos org={org} onAdded={(items) => setExtra((xs) => [...xs, ...items])} />
      </Card>
      <Card style={{ gap: 14 }}>
        <Field label={t("borrowers.house")} value={house} onChangeText={setHouse} />
        <Field label={t("borrowers.street")} value={street} onChangeText={setStreet} />
        <Field label={t("borrowers.village")} value={village} onChangeText={setVillage} />
        <GpsField value={gps} onChange={setGps} />
      </Card>
      <Card style={{ gap: 14 }}>
        <Field label={t("borrowers.referred_by")} value={referred} onChangeText={setReferred} maxLength={120} />
        {isAdmin ? <AgentPicker org={org} value={agent} onChange={setAgent} /> : null}
      </Card>
      {err ? <Msg text={err} /> : null}
      <Button title={t("borrowers.register")} onPress={save} busy={busy} big />
    </Screen>
  );
}
