import Link from "next/link";
import { logoutAction, setLanguageAction, setThemeAction, switchOrgAction } from "@/app/actions/auth";
import type { Session } from "@/lib/session";
import { signedUrl } from "@/lib/session";
import type { Lang } from "@/lib/i18n/translate";
import type { TFn } from "@/lib/i18n/server";
import { getTheme, type Theme } from "@/lib/theme";
import { Icon } from "./Icon";
import { MenuPopover } from "./MenuPopover";

export function LangSwitch({ lang }: { lang: Lang }) {
  return (
    <form action={setLanguageAction} className="seg" aria-label="Language">
      <button name="lang" value="en" className={lang === "en" ? "on" : undefined} aria-pressed={lang === "en"} lang="en">
        English
      </button>
      <button name="lang" value="ta" className={lang === "ta" ? "on" : undefined} aria-pressed={lang === "ta"} lang="ta">
        தமிழ்
      </button>
    </form>
  );
}

export function ThemeSwitch({ theme, t }: { theme: Theme; t: TFn }) {
  const opts: [Theme, string][] = [
    ["light", t("theme.light")],
    ["dark", t("theme.dark")],
    ["system", t("theme.system")],
  ];
  return (
    <form action={setThemeAction} className="seg" aria-label={t("theme.title")}>
      {opts.map(([v, label]) => (
        <button key={v} name="theme" value={v} className={theme === v ? "on" : undefined} aria-pressed={theme === v}>
          {label}
        </button>
      ))}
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
  const theme = await getTheme();
  return (
    <header className={`topbar ${area}`}>
      <Link href={area === "app" ? "/app" : "/me"} className="brand">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="logo" src={logo} alt="" />
        ) : (
          <span className="logo mark" aria-hidden="true">
            {title.trim().charAt(0).toUpperCase()}
          </span>
        )}
        <span className="name">{title}</span>
      </Link>
      <span className="spacer" />
      <div className="desk-only">
        <LangSwitch lang={lang} />
      </div>
      <MenuPopover label={t("nav.menu")} summary={<Icon name="menu" />}>
        {area === "app" && session.memberships.length > 1 ? (
          <form action={switchOrgAction} className="menurow">
            <label className="menulabel" htmlFor="org-switch">
              {t("nav.switch_agency")}
            </label>
            <div className="row nowrap">
              <select id="org-switch" name="org" defaultValue={active?.organization_id}>
                {session.memberships.map((m) => (
                  <option key={m.organization_id} value={m.organization_id}>
                    {m.org.name}
                  </option>
                ))}
              </select>
              <button className="btn secondary small">{t("common.go")}</button>
            </div>
          </form>
        ) : null}
        {area === "app" && session.hasBorrowerIdentity ? (
          <Link href="/me" className="menulink">
            {t("nav.my_loans")}
            <Icon name="chevron" size={18} />
          </Link>
        ) : null}
        {area === "me" && session.memberships.length > 0 ? (
          <Link href="/app" className="menulink">
            {t("nav.agency_area")}
            <Icon name="chevron" size={18} />
          </Link>
        ) : null}
        <div className="menurow">
          <span className="menulabel">{t("nav.language")}</span>
          <LangSwitch lang={lang} />
        </div>
        <div className="menurow">
          <span className="menulabel">{t("theme.title")}</span>
          <ThemeSwitch theme={theme} t={t} />
        </div>
        <form action={logoutAction} className="menurow">
          <button className="btn secondary block">{t("auth.logout")}</button>
        </form>
      </MenuPopover>
    </header>
  );
}
