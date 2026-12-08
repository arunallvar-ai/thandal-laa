import { useState } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useI18n, type Key } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { pickAndUploadMany } from "@/lib/upload";
import { Button, Chips, Field, Msg, T, tap } from "@/components/ui";
import { Thumb } from "@/components/ImageViewer";

/** Kinds of extra borrower photos. No limit on how many of each. */
export const DOC_TYPES = ["aadhaar", "driving_licence", "voter_id", "pan", "ration_card", "house", "agreement", "guarantor", "other"] as const;
export type DocType = (typeof DOC_TYPES)[number];
export type NewPhoto = { path: string; uri: string; type: DocType; note: string };

export function docLabel(t: (k: Key) => string, type: string, note?: string | null) {
  const name = t(`proof.${type}` as Key);
  return note ? `${name} · ${note}` : name;
}

/**
 * Add any number of photos: choose what they are, then take one with the camera or pick several
 * from the gallery at once. Each photo is uploaded straight away; onAdded gets the uploaded ones.
 */
export function AddPhotos({ org, onAdded }: { org: string; onAdded: (items: NewPhoto[]) => Promise<void> | void }) {
  const { t } = useI18n();
  const [type, setType] = useState<DocType>("aadhaar");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"camera" | "gallery" | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  async function run(camera: boolean) {
    setMsg(null);
    setBusy(camera ? "camera" : "gallery");
    const r = await pickAndUploadMany({ folder: org, camera });
    if ("error" in r) {
      setBusy(null);
      if (r.error === "denied") setMsg({ text: t("m.permission_denied"), ok: false });
      return;
    }
    try {
      if (r.done.length) await onAdded(r.done.map((d) => ({ ...d, type, note: note.trim() })));
    } finally {
      setBusy(null);
    }
    if (r.failed) setMsg({ text: t("docs.failed", { n: r.failed }), ok: false });
    else if (r.done.length) {
      setMsg({ text: t("docs.added", { n: r.done.length }), ok: true });
      setNote("");
    }
  }

  return (
    <View style={{ gap: 12 }}>
      <Chips label={t("docs.type")} value={type} onChange={setType} options={DOC_TYPES.map((d) => [d, t(`proof.${d}` as Key)] as [DocType, string])} />
      <Field label={t("docs.note")} value={note} onChangeText={setNote} maxLength={120} placeholder={t("docs.note_hint")} />
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button title={t("m.take_photo")} icon="camera-outline" variant="secondary" style={{ flex: 1 }} busy={busy === "camera"} disabled={busy !== null} onPress={() => run(true)} />
        <Button title={t("docs.add_gallery")} icon="images-outline" variant="secondary" style={{ flex: 1 }} busy={busy === "gallery"} disabled={busy !== null} onPress={() => run(false)} />
      </View>
      {msg ? <Msg text={msg.text} tone={msg.ok ? "ok" : "danger"} /> : null}
    </View>
  );
}

/** Wrapping grid of photos; tap one to see it full size. With onRemove, each gets a small remove button. */
export function PhotoGrid({ items, onRemove }: { items: { key: string; uri: string | null; label: string }[]; onRemove?: (key: string) => void }) {
  const { c } = useTheme();
  const { t } = useI18n();
  if (items.length === 0) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
      {items.map((it) => (
        <View key={it.key} style={{ width: 96 }}>
          <Thumb uri={it.uri} label={it.label} size={96} />
          {onRemove ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t("docs.remove")} · ${it.label}`}
              hitSlop={8}
              onPress={() => {
                tap();
                onRemove(it.key);
              }}
              style={{ position: "absolute", top: -6, right: -6, width: 26, height: 26, borderRadius: 13, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="close" size={15} color={c.danger} />
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );
}
