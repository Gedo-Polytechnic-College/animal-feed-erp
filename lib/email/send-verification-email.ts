import "server-only";
import nodemailer from "nodemailer";

/**
 * Sends the staff-email-change verification link directly, bypassing
 * Supabase Auth's own SMTP trigger (which only fires for the *signed-in*
 * user's own self-service change). main_admin requesting a change for a
 * staff member has no session for that staff member to trigger it from,
 * so admin.generateLink() gets the link and this sends it -- using the
 * same free SMTP credentials configured for Supabase Auth (SMTP_HOST,
 * SMTP_PORT, SMTP_USER, SMTP_PASSWORD env vars; never printed or logged).
 */
export async function sendEmailChangeVerification(input: {
  to: string;
  actionLink: string;
  fullName: string;
}): Promise<{ error: string } | { ok: true }> {
  const host = process.env.SMTP_HOST;
  const port = process.env.SMTP_PORT;
  const user = process.env.SMTP_USER;
  const password = process.env.SMTP_PASSWORD;

  if (!host || !port || !user || !password) {
    return { error: "SMTP is not configured (SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASSWORD)." };
  }

  const transport = nodemailer.createTransport({
    host,
    port: Number(port),
    secure: Number(port) === 465,
    auth: { user, pass: password },
  });

  try {
    await transport.sendMail({
      from: user,
      to: input.to,
      subject: "Confirm your email address",
      text:
        `Hello ${input.fullName},\n\n` +
        `Main Management requested that this email address be linked to your account.\n\n` +
        `Confirm it by opening this link:\n${input.actionLink}\n\n` +
        `If you did not expect this, you can ignore this email.`,
    });
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to send verification email." };
  }

  return { ok: true };
}
