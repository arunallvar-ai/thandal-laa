import { View } from "react-native";
import { router } from "expo-router";
import type { CollectTarget } from "@/features/collect/queries";
import { targetParams } from "@/features/collect/queries";
import { formatDate, shortRupees } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { Badge, Row, T } from "@/components/ui";
import { BorrowerAvatar } from "@/components/BorrowerAvatar";

/** One borrower/loan to collect from. Tap opens the collect screen with everything pre-filled. */
export function TargetRow({ item, first }: { item: CollectTarget; first?: boolean }) {
  const { t } = useI18n();
  return (
    <Row
      first={first}
      highlight={item.isOverdue ? "danger" : undefined}
      left={<BorrowerAvatar id={item.borrowerId} name={item.borrowerName} />}
      title={item.borrowerName}
      subtitle={`${item.loanNumber} · ${item.borrowerMobile.replace(/^\+91/, "")}${item.nextDueDate ? ` · ${formatDate(item.nextDueDate)}` : ""}`}
      right={
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          <T style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{shortRupees(item.duePaise)}</T>
          {item.isOverdue ? <Badge text={t("loans.overdue")} tone="danger" /> : null}
        </View>
      }
      onPress={() => router.push({ pathname: "/agency/collect/[id]", params: targetParams(item) })}
    />
  );
}
