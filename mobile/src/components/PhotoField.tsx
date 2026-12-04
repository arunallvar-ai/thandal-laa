import { useState } from "react";
import { Image, View } from "react-native";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { pickAndUpload } from "@/lib/upload";
import { Button, Msg, T } from "@/components/ui";

/** Camera-first photo capture with a gallery fallback. Calls onPath with the uploaded storage path. */
export function PhotoField({ label, bucket, folder, onPath }: { label: string; bucket: "borrower-photos" | "settlement-evidence" | "agency-logos"; folder: string; onPath: (p: string | null) => void }) {
  const { t } = useI18n();
  const { c } = useTheme();
  const [uri, setUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function run(camera: boolean) {
    setErr(null);
    setBusy(true);
    const r = await pickAndUpload({ bucket, folder, camera });
    setBusy(false);
    if ("error" in r) {
      if (r.error === "denied") setErr(t("m.permission_denied"));
      else if (r.error === "upload") setErr(t("upload.error"));
      return;
    }
    setUri(r.uri);
    onPath(r.path);
  }

  return (
    <View style={{ gap: 8 }}>
      <T variant="label">{label}</T>
      {uri ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Image source={{ uri }} style={{ width: 84, height: 84, borderRadius: 12, backgroundColor: c.soft }} />
          <T tone="ok">✓ {t("upload.done")}</T>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button title={t("m.take_photo")} icon="camera-outline" variant="secondary" style={{ flex: 1 }} busy={busy} onPress={() => run(true)} />
        <Button title={t("m.gallery")} icon="images-outline" variant="secondary" style={{ flex: 1 }} disabled={busy} onPress={() => run(false)} />
      </View>
      {err ? <Msg text={err} /> : null}
    </View>
  );
}
