import { useState } from "react";
import { router } from "expo-router";
import { useAgency } from "@/lib/session";
import { useI18n } from "@/lib/i18n";
import { useData, must } from "@/lib/useData";
import { supabase } from "@/lib/supabase";
import { cleanSearch } from "@/lib/format";
import { Badge, Button, Card, Empty, List, Row, Screen, Skeleton } from "@/components/ui";
import { SearchBox, useDebounced } from "@/components/SearchBox";
import { BorrowerAvatar } from "@/components/BorrowerAvatar";

interface B {
  id: string;
  full_name: string;
  mobile: string;
  village: string | null;
  status: string;
  photo_path: string | null;
}

export default function Borrowers() {
  const { org, isAdmin, readOnly } = useAgency();
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const dq = useDebounced(cleanSearch(q));
  const [limit, setLimit] = useState(50);

  const { data, loading, refreshing, refresh } = useData(async () => {
    let query = supabase.from("agency_borrowers").select("id, full_name, mobile, village, status, photo_path").eq("organization_id", org);
    if (dq) query = query.or(`full_name.ilike.%${dq}%,mobile.ilike.%${dq}%`);
    const rows = must(await query.order("full_name").limit(limit)) as B[];
    let canRegister = isAdmin;
    if (!isAdmin) {
      const { data: s } = await supabase.from("organization_settings").select("agent_can_register_borrowers").eq("organization_id", org).maybeSingle();
      canRegister = Boolean(s?.agent_can_register_borrowers);
    }
    return { rows, canRegister };
  }, [org, dq, limit]);

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <SearchBox value={q} onChange={setQ} placeholder={t("common.search_name_mobile")} />
      {data?.canRegister && !readOnly ? <Button title={`+ ${t("borrowers.register")}`} onPress={() => router.push("/agency/borrower/new")} /> : null}
      {loading ? (
        <Skeleton rows={6} />
      ) : (data?.rows ?? []).length === 0 ? (
        <Card>
          <Empty text={t("common.none")} icon="people-outline" />
        </Card>
      ) : (
        <List>
          {(data?.rows ?? []).map((b, i) => (
            <Row
              key={b.id}
              first={i === 0}
              left={<BorrowerAvatar id={b.id} name={b.full_name} path={b.photo_path ?? null} />}
              title={b.full_name}
              subtitle={`${b.mobile.replace(/^\+91/, "")}${b.village ? ` · ${b.village}` : ""}`}
              right={b.status !== "active" ? <Badge text={t("common.inactive")} tone="warn" /> : undefined}
              onPress={() => router.push({ pathname: "/agency/borrower/[id]", params: { id: b.id } })}
            />
          ))}
        </List>
      )}
      {(data?.rows ?? []).length >= limit ? <Button title={t("common.next")} variant="secondary" onPress={() => setLimit(limit + 50)} /> : null}
    </Screen>
  );
}
