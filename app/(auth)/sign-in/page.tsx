import { getLocale } from "next-intl/server";
import { SignInForm } from "./sign-in-form";
import { createClient } from "@/lib/supabase/server";
import { getAppSettings } from "@/lib/settings";
import type { AppLanguage } from "@/lib/supabase/types";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ idle?: string }>;
}) {
  const { idle } = await searchParams;
  const language = (await getLocale()) as AppLanguage;

  if (idle !== "1") {
    return <SignInForm language={language} idle={false} idleTimeoutMinutes={null} />;
  }

  const supabase = await createClient();
  const settings = await getAppSettings(supabase);
  return <SignInForm language={language} idle={true} idleTimeoutMinutes={settings.idleTimeoutMinutes} />;
}
