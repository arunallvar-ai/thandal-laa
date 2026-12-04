import { useState } from "react";
import { View } from "react-native";
import * as Location from "expo-location";
import { useI18n } from "@/lib/i18n";
import { Button, Msg, T } from "@/components/ui";

export interface Gps {
  latitude: number;
  longitude: number;
  capturedAt: string;
}

/** One tap to save where the borrower lives (optional). */
export function GpsField({ value, onChange }: { value: Gps | null; onChange: (g: Gps | null) => void }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function capture() {
    setErr(null);
    setBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setErr(t("gps.denied"));
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      onChange({ latitude: Number(pos.coords.latitude.toFixed(6)), longitude: Number(pos.coords.longitude.toFixed(6)), capturedAt: new Date(pos.timestamp).toISOString() });
    } catch {
      setErr(t("gps.unavailable"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 8 }}>
      {value ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <T tone="ok" style={{ flex: 1 }}>
            ✓ {t("gps.captured")} ({value.latitude}, {value.longitude})
          </T>
          <Button title={t("gps.clear")} variant="ghost" onPress={() => onChange(null)} />
        </View>
      ) : (
        <Button title={t("gps.capture")} icon="location-outline" variant="secondary" busy={busy} onPress={capture} />
      )}
      <T variant="small" tone="muted">
        {t("gps.hint")}
      </T>
      {err ? <Msg text={err} tone="warn" /> : null}
    </View>
  );
}
