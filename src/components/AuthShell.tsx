import type { ReactNode } from "react";
import { getT } from "@/lib/i18n/server";
import { LangSwitch } from "@/components/Header";

export async function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  const { t, lang } = await getT();
  return (
    <div className="authwrap">
      <div className="langbar">
        <LangSwitch lang={lang} />
      </div>
      <h1>{t("app.name")}</h1>
      <p className="muted" style={{ textAlign: "center", marginTop: -6 }}>
        {t("app.tagline")}
      </p>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>{title}</h2>
        {children}
      </div>
    </div>
  );
}
