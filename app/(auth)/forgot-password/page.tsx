import { createClient } from "@/lib/supabase/server";
import { getAppSettings } from "@/lib/settings";
import { ForgotPasswordForm } from "./forgot-password-form";

export default async function ForgotPasswordPage() {
  const supabase = await createClient();
  const settings = await getAppSettings(supabase);
  return <ForgotPasswordForm resetLinkMinutes={settings.passwordResetLinkValidMinutes} />;
}
