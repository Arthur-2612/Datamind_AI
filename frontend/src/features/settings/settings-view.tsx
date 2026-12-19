"use client";

import { PageHeader } from "@/components/layout/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCurrentUser } from "@/features/auth/api";
import { ChangePasswordForm } from "@/features/settings/change-password-form";
import { ProfileForm } from "@/features/settings/profile-form";
import { SessionsList } from "@/features/settings/sessions-list";

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-5">
      <div className="grid gap-1">
        <h2 className="text-md font-semibold text-fg">{title}</h2>
        <p className="text-base text-fg-muted">{description}</p>
      </div>
      {children}
    </section>
  );
}

export function SettingsView() {
  // The session gate only renders this page once the user is loaded.
  const { data: user } = useCurrentUser();
  if (!user) return null;

  return (
    <div className="grid gap-6">
      <PageHeader title="Settings" />
      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
        </TabsList>
        <TabsContent value="profile" className="pt-6">
          <Section title="Profile" description="How your name appears in DataMind.">
            <ProfileForm user={user} />
          </Section>
        </TabsContent>
        <TabsContent value="security" className="grid gap-12 pt-6">
          <Section title="Password" description="Use a password you do not use anywhere else.">
            <ChangePasswordForm />
          </Section>
          <Section
            title="Active sessions"
            description="Devices signed in to your account. Sign out any you do not recognize."
          >
            <SessionsList />
          </Section>
        </TabsContent>
      </Tabs>
    </div>
  );
}
