import { getLocale } from "next-intl/server";
import { SignInForm } from "./sign-in-form";
import type { AppLanguage } from "@/lib/supabase/types";

export default async function SignInPage() {
  const language = (await getLocale()) as AppLanguage;
  return <SignInForm language={language} />;
}
