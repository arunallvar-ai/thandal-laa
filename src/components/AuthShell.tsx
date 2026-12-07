import type { ReactNode } from "react";
import { getT } from "@/lib/i18n/server";
import { LangSwitch } from "@/components/Header";

/** Login / sign-up / password screens: green brand panel on desktop, plain form on phones (design screen 2). */
export async function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  const { t, lang } = await getT();
  return (
    <div className="auth">
      <div className="auth-art">
        <span className="wordmark">thandal laa</span>
        <div className="claim">{t("dash.auth_claim")}</div>
        <p>{t("dash.auth_sub")}</p>
      </div>
      <div className="authwrap">
        <div className="langbar">
          <span className="wordmark">thandal laa</span>
          <LangSwitch lang={lang} />
        </div>
        <div className="inner">
          <h1>{title}</h1>
          <p className="muted" style={{ margin: 0 }}>
            {t("app.tagline")}
          </p>
          <div className="card">{children}</div>
        </div>
      </div>
    </div>
  );
}
