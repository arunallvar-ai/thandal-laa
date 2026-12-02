import { useI18n, type Key } from "@/lib/i18n";
import { useData } from "@/lib/useData";
import { supabase } from "@/lib/supabase";
import { formatDateTime, formatPaise } from "@/lib/format";
import { Button, Card, Empty, List, Row, Screen, Skeleton, T } from "@/components/ui";

const KNOWN = ["link_requested", "payment_recorded", "payment_reversed", "loan_closed", "penalty_added", "penalty_waived", "penalty_reversed"];
interface N {
  id: string;
  event_type: string;
  params: Record<string, unknown> | null;
  read_at: string | null;
  created_at: string;
}

export default function Notifications() {
  const { t } = useI18n();
  const { data, loading, refreshing, refresh, reload } = useData(async () => {
    const { data: rows } = await supabase.from("notifications").select("id, event_type, params, read_at, created_at").order("created_at", { ascending: false }).limit(50);
    return (rows ?? []) as N[];
  });
  if (loading) return <Skeleton rows={5} />;
  const text = (r: N) => {
    if (!KNOWN.includes(r.event_type)) return t("notif.generic");
    const p = r.params ?? {};
    return t(`notif.${r.event_type}` as Key, { loan: String(p.loan_number ?? ""), amount: typeof p.amount_paise === "number" ? formatPaise(p.amount_paise) : "" });
  };
  const unread = (data ?? []).some((r) => !r.read_at);
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      {unread ? (
        <Button
          title={t("me.mark_read")}
          variant="secondary"
          icon="checkmark-done"
          onPress={async () => {
            await supabase.rpc("mark_notifications_read", { p_ids: null });
            reload();
          }}
        />
      ) : null}
      {(data ?? []).length === 0 ? (
        <Card>
          <Empty text={t("common.none")} icon="notifications-outline" />
        </Card>
      ) : (
        <List>
          {(data ?? []).map((r, i) => (
            <Row key={r.id} first={i === 0} icon={r.read_at ? undefined : "ellipse"} title={<T style={{ fontWeight: r.read_at ? "400" : "700" }}>{text(r)}</T>} subtitle={formatDateTime(r.created_at)} />
          ))}
        </List>
      )}
    </Screen>
  );
}
