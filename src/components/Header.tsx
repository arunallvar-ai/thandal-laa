import Link from "next/link";
import { logoutAction, setLanguageAction, switchOrgAction } from "@/app/actions/auth";
import type { Session } from "@/lib/session";
import { signedUrl } from "@/lib/session";
import type { Lang } from "@/lib/i18n/translate";
import type { TFn } from "@/lib/i18n/server";

export function LangSwitch({ lang }: { lang: Lang }) {
  return (
    <form action={setLanguageAction} className="row" aria-label="Language">
      <button name="lang" value="en" className={`chip ${lang === "en" ? "active" : ""}`} lang="en">
        English
      </button>
      <button name="lang" value="ta" className={`chip ${lang === "ta" ? "active" : ""}`} lang="ta">
        தமிழ்
      </button>
    </form>
  );
}

interface Props {
  session: Session;
  lang: Lang;
  t: TFn;
  area: "app" | "me";
}

export async function Header({ session, lang, t, area }: Props) {
  const active = area === "app" ? session.active : null;
  const logo = active ? await signedUrl("agency-logos", active.org.logo_path) : null;
  const title = active ? active.org.name : t("app.name");
  return (
    <header className="topbar">
      <Link href={area === "app" ? "/app" : "/me"} className="brand">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="logo" src={logo} alt="" />
        ) : null}
        <span>{title}</span>
      </Link>
      <span className="spacer" />
      {area === "app" && session.memberships.length > 1 ? (
        <form action={switchOrgAction}>
          <select name="org" defaultValue={active?.organization_id} aria-label={t("nav.switch_agency")}>
            {session.memberships.map((m) => (
              <option key={m.organization_id} value={m.organization_id}>
                {m.org.name}
              </option>
            ))}
          </select>{" "}
          <button className="chip">{t("common.go")}</button>
        </form>
      ) : null}
      {area === "app" && session.hasBorrowerIdentity ? (
        <Link href="/me" className="chip" style={{ textDecoration: "none" }}>
          {t("nav.my_loans")}
        </Link>
      ) : null}
      {area === "me" && session.memberships.length > 0 ? (
        <Link href="/app" className="chip" style={{ textDecoration: "none" }}>
          {t("nav.agency_area")}
        </Link>
      ) : null}
      <LangSwitch lang={lang} />
      <form action={logoutAction}>
        <button className="chip">{t("auth.logout")}</button>
      </form>
    </header>
  );
}
