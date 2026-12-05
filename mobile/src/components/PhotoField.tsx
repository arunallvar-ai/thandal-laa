import { useState } from "react";
import { View } from "react-native";
import { useI18n } from "@/lib/i18n";
import { pickAndUpload } from "@/lib/upload";
import { Button, Msg, T } from "@/components/ui";
import { Thumb } from "@/components/ImageViewer";

/**
 * Camera-first photo capture with a gallery fallback. Calls onPath with the uploaded storage path.
 * `current` shows the image already saved (edit); tapping any preview opens it full size.
 */
export function PhotoField({
  label,
  bucket,
  folder,
  onPath,
  crop,
  current,
  hint,
}: {
  label: string;
  bucket: "borrower-photos" | "settlement-evidence" | "agency-logos";
  folder: string;
  onPath: (p: string | null) => void;
  crop?: boolean;
  current?: string | null;
  hint?: string;
}) {
  const { t } = useI18n();
  const [uri, setUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function run(camera: boolean) {
    setErr(null);
    setBusy(true);
    const r = await pickAndUpload({ bucket, folder, camera, crop });
    setBusy(false);
    if ("error" in r) {
      if (r.error === "denied") setErr(t("m.permission_denied"));
      else if (r.error === "upload") setErr(t("upload.error"));
      return;
    }
    setUri(r.uri);
    onPath(r.path);
  }

  const shown = uri ?? current ?? null;
  return (
    <View style={{ gap: 8 }}>
      <T variant="label">{label}</T>
      {shown ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Thumb uri={shown} label={label} size={84} caption={false} />
          {uri ? <T tone="ok">✓ {t("upload.done")}</T> : <T variant="small" tone="muted">{t("img.tap_to_view")}</T>}
        </View>
      ) : null}
      {hint ? (
        <T variant="small" tone="muted">
          {hint}
        </T>
      ) : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button title={shown ? t("img.retake") : t("m.take_photo")} icon="camera-outline" variant="secondary" style={{ flex: 1 }} busy={busy} onPress={() => run(true)} />
        <Button title={t("m.gallery")} icon="images-outline" variant="secondary" style={{ flex: 1 }} disabled={busy} onPress={() => run(false)} />
      </View>
      {err ? <Msg text={err} /> : null}
    </View>
  );
}
