import { resolveConfirmRedirect } from "@/lib/auth/safe-redirect";
import { ConfirmForm } from "./confirm-form";

/**
 * Shared landing page for every Supabase Auth email link: password
 * recovery (SH-02) and both email-change paths (self-service and
 * main_admin-initiated -- lib/profile/actions.ts, lib/admin/actions.ts).
 * Supabase's own recovery/email-change email templates must be set to
 * link here with token_hash/type/next (docs/DEPLOYMENT.md), not the
 * default confirmation-URL form.
 *
 * This GET page never calls verifyOtp -- it only renders a "Confirm"
 * button (ConfirmForm). verifyOtp runs in confirmEmailLink
 * (lib/auth/actions.ts), which only runs when that button is clicked.
 * Found and fixed 2026-12-21: Supabase's own documented cause of a
 * password-recovery or email-change link reporting "expired" on a
 * user's first real click is an email client's or security scanner's
 * automatic GET prefetch silently consuming the one-time token before
 * the user ever clicks it. A GET that only renders, with no side
 * effect, can be prefetched any number of times with nothing to
 * consume.
 */
export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; type?: string; next?: string }>;
}) {
  const { token_hash: tokenHash, type, next } = await searchParams;
  const safeNext = resolveConfirmRedirect(next ?? null);

  return <ConfirmForm tokenHash={tokenHash ?? null} type={type ?? null} next={safeNext} />;
}
