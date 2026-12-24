"use client";

import { Languages, MonitorSmartphone, UserRound, KeyRound, type LucideIcon } from "lucide-react";

import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { PageHeader } from "@/components/layout/page-header";
import { SectionHeading } from "@/components/layout/section-heading";
import { useCurrentUser } from "@/features/auth/api";
import { ChangePasswordForm } from "@/features/settings/change-password-form";
import { ProfileForm } from "@/features/settings/profile-form";
import { SessionsList } from "@/features/settings/sessions-list";
import { useI18n } from "@/i18n";

/**
 * Um bloco das configurações: o título e a explicação à esquerda, o formulário
 * à direita. Em telas estreitas, um embaixo do outro.
 */
function Section({
  id,
  icon,
  title,
  description,
  children,
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="spotlight grid gap-6 rounded-xl border border-border bg-surface p-6 lg:grid-cols-[minmax(14rem,20rem)_1fr] lg:gap-10"
    >
      <div className="grid content-start gap-1.5">
        <SectionHeading id={id} icon={icon} className="text-md">
          {title}
        </SectionHeading>
        <p className="text-fg-muted">{description}</p>
      </div>
      <div className="max-w-xl min-w-0">{children}</div>
    </section>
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
        icon={UserRound}
        title={t("Profile")}
        description={t("How your name appears in DataMind.")}
      >
        <ProfileForm user={user} />
      </Section>
      <Section
        id="language-heading"
        icon={Languages}
        title={t("Language")}
        description={t("The language of every screen, date and number in DataMind.")}
      >
        <LanguageSwitcher className="justify-self-start" />
      </Section>
      <Section
        id="password-heading"
        icon={KeyRound}
        title={t("Password")}
        description={t("Use a password you do not use anywhere else.")}
      >
        <ChangePasswordForm />
      </Section>
      <Section
        id="sessions-heading"
        icon={MonitorSmartphone}
        title={t("Active sessions")}
        description={t("Devices signed in to your account. Sign out any you do not recognize.")}
      >
        <SessionsList />
      </Section>
    </div>
  );
}
