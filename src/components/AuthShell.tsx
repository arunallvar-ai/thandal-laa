import type { ReactNode } from "react";
import { getT } from "@/lib/i18n/server";
import { getTheme } from "@/lib/theme";
import { LangSwitch, ThemeSwitch } from "@/components/Header";

export async function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  const { t, lang } = await getT();
  const theme = await getTheme();
  return (
    <div className="authwrap">
      <div className="langbar">
        <LangSwitch lang={lang} />
        <ThemeSwitch theme={theme} t={t} />
      </div>
      <h1>{t("app.name")}</h1>
      <p className="muted tagline">{t("app.tagline")}</p>
      <div className="card">
        <h2 className="cardtitle">{title}</h2>
        {children}
      </div>
    </div>
  );
}
