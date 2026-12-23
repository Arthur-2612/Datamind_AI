import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { SettingsView } from "@/features/settings/settings-view";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Settings");
}

export default function SettingsPage() {
  return <SettingsView />;
}
