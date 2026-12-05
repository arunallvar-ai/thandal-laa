import Link from "next/link";
import { getSession } from "@/lib/session";
import { getT, type Key } from "@/lib/i18n/server";
import { Icon } from "@/components/Icon";

export const metadata = { title: "More" };

export default async function MorePage() {
  const session = await getSession();
  const active = session?.active;
  if (!session || !active) return null;
  const { t } = await getT();
  const isAdmin = active.role === "admin";

  const links: [string, Key][] = [
    ...(isAdmin ? [["/app/loans?due=1", "nav.collect"] as [string, Key]] : [["/app/loans", "nav.loans"] as [string, Key]]),
    ["/app/collections", "nav.collections"],
    ["/app/settlements", "nav.settlements"],
    ["/app/penalties", "nav.penalties"],
  ];
  const adminLinks: [string, Key][] = isAdmin
    ? [
        ["/app/agents", "nav.agents"],
        ["/app/settings", "nav.settings"],
      ]
    : [];

  const group = (rows: [string, Key][]) => (
    <ul className="linklist">
      {rows.map(([href, key]) => (
        <li key={href}>
          <Link href={href}>
            <span>{t(key)}</span>
            <Icon name="chevron" size={18} />
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <h1>{t("nav.more")}</h1>
      {group(links)}
      {adminLinks.length ? group(adminLinks) : null}
    </>
  );
}
