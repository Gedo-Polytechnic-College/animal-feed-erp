import { createClient } from "@/lib/supabase/server";
import { getAppSettings } from "@/lib/settings";
import { ResetPasswordForm } from "./reset-password-form";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ forced?: string }>;
}) {
  const { forced } = await searchParams;
  const supabase = await createClient();
  const settings = await getAppSettings(supabase);

  return <ResetPasswordForm passwordPolicy={settings.passwordPolicy} forced={forced === "1"} />;
}
