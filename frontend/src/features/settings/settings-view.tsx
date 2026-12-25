"use client";

import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { PageHeader } from "@/components/layout/page-header";
import { SectionHeading } from "@/components/layout/section-heading";
import { useCurrentUser } from "@/features/auth/api";
import { ChangePasswordForm } from "@/features/settings/change-password-form";
import { ProfileForm } from "@/features/settings/profile-form";
import { SessionsList } from "@/features/settings/sessions-list";
import { Segmented } from "@/components/ui/segmented";
import { useMotionPreference } from "@/hooks/use-motion";
import { useI18n } from "@/i18n";
import { useMediaQuery } from "@/lib/use-media-query";

/**
 * Um bloco das configurações: o título e a explicação à esquerda, o formulário
 * à direita. Em telas estreitas, um embaixo do outro.
 */
function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="grid gap-6 rounded-xl bg-surface p-6 lg:grid-cols-[minmax(14rem,20rem)_1fr] lg:gap-10"
    >
      <div className="grid content-start gap-1.5">
        <SectionHeading id={id} className="text-md">
          {title}
        </SectionHeading>
        <p className="text-fg-muted">{description}</p>
      </div>
      <div className="max-w-xl min-w-0">{children}</div>
    </section>
  );
}

/** Liga e desliga o movimento dos quadradinhos do fundo, só neste navegador. */
function MotionSwitch() {
  const { t } = useI18n();
  const [enabled, setEnabled] = useMotionPreference();
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  return (
    <div className="grid gap-3">
      <Segmented
        label={t("Background motion")}
        value={enabled ? "on" : "off"}
        onChange={(value) => setEnabled(value === "on")}
        options={[
          { value: "on", label: t("On") },
          { value: "off", label: t("Off") },
        ]}
        className="justify-self-start bg-bg"
      />
      {reduced ? (
        <p className="text-sm text-fg-muted">
          {t("Your system asks for less motion, so the background stays still either way.")}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Antes havia duas abas (Perfil e Segurança) com dois blocos cada. Com tão
 * pouco conteúdo, as abas só escondiam coisas: agora fica tudo numa página.
 */
export function SettingsView() {
  const { t } = useI18n();
  // The session gate only renders this page once the user is loaded.
  const { data: user } = useCurrentUser();
  if (!user) return null;

  return (
    <div className="grid gap-6">
      <PageHeader title={t("Settings")} />
      <Section
        id="profile-heading"
        title={t("Profile")}
        description={t("How your name appears in DataMind.")}
      >
        <ProfileForm user={user} />
      </Section>
      <Section
        id="language-heading"
        title={t("Language")}
        description={t("The language of every screen, date and number in DataMind.")}
      >
        <LanguageSwitcher className="justify-self-start bg-bg" />
      </Section>
      <Section
        id="motion-heading"
        title={t("Background motion")}
        description={t("The squares behind the pages. The choice stays in this browser.")}
      >
        <MotionSwitch />
      </Section>
      <Section
        id="password-heading"
        title={t("Password")}
        description={t("Use a password you do not use anywhere else.")}
      >
        <ChangePasswordForm />
      </Section>
      <Section
        id="sessions-heading"
        title={t("Active sessions")}
        description={t("Devices signed in to your account. Sign out any you do not recognize.")}
      >
        <SessionsList />
      </Section>
    </div>
  );
}
