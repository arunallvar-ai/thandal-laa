import { useState, type ReactNode } from "react";
import { Pressable, Switch, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";
import { errorCode } from "@/lib/format";
import { Button, Card, Msg, T, tap } from "@/components/ui";

/**
 * A folded action ("Reverse payment", "Add penalty" …): tap the title to open it, fill the fields, submit.
 * `run` returns a Supabase-style error or null; the message is translated automatically.
 */
export function ActionCard({
  title,
  icon,
  submit,
  danger,
  run,
  onDone,
  children,
  okText,
}: {
  title: string;
  icon?: keyof typeof Ionicons.glyphMap;
  submit: string;
  danger?: boolean;
  run: () => Promise<{ message: string; code?: string } | null | string>;
  onDone?: () => void;
  children?: ReactNode;
  okText?: string;
}) {
  const { c } = useTheme();
  const { t, tErr } = useI18n();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  return (
    <Card style={{ gap: 12 }}>
      <Pressable
        onPress={() => {
          tap();
          setOpen(!open);
          setMsg(null);
        }}
        style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
      >
        {icon ? <Ionicons name={icon} size={20} color={danger ? c.danger : c.brand} /> : null}
        <T style={{ flex: 1, fontWeight: "700", color: danger ? c.danger : c.text }}>{title}</T>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={c.muted} />
      </Pressable>
      {open ? (
        <>
          {children}
          {msg ? <Msg text={msg.text} tone={msg.ok ? "ok" : "danger"} /> : null}
          <Button
            title={submit}
            variant={danger ? "danger" : "primary"}
            busy={busy}
            onPress={async () => {
              setBusy(true);
              setMsg(null);
              let e: Awaited<ReturnType<typeof run>>;
              try {
                e = await run();
              } catch (x) {
                e = { message: String((x as Error)?.message ?? x) };
              }
              setBusy(false);
              if (e) {
                const text = typeof e === "string" ? tErr(e) : /fetch|network/i.test(e.message) ? t("m.no_internet") : tErr(errorCode(e));
                setMsg({ text, ok: false });
                return;
              }
              setMsg({ text: okText ?? t("common.saved"), ok: true });
              setOpen(false);
              onDone?.();
            }}
          />
        </>
      ) : msg?.ok ? (
        <Msg text={msg.text} tone="ok" />
      ) : null}
    </Card>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 }}>
      <T style={{ flex: 1 }}>{label}</T>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: c.brand, false: c.fieldLine }} thumbColor="#fff" />
    </View>
  );
}
