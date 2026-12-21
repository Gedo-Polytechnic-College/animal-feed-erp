/**
 * Reads real emails from Inbucket, the local Supabase stack's built-in
 * mail catcher (supabase/config.jsonc's local_smtp, exposed by `supabase
 * status -o env` as INBUCKET_URL -- see .github/workflows/db-and-e2e-
 * checks.yml). Exists so e2e tests can drive the REAL self-service auth
 * flows (Profile page's email change, /forgot-password) end to end,
 * instead of admin.generateLink(), which bypasses both the actual email
 * template and the client SDK code path a real user's browser runs.
 */

function inbucketBaseUrl(): string {
  if (process.env.INBUCKET_URL) return process.env.INBUCKET_URL;
  const apiUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!apiUrl) {
    throw new Error("Set INBUCKET_URL, or NEXT_PUBLIC_SUPABASE_URL to derive it from.");
  }
  return `http://${new URL(apiUrl).hostname}:54324`;
}

interface InboxEntry {
  id: string;
  date: string;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Inbucket request failed (${res.status}): ${url}`);
  }
  return (await res.json()) as T;
}

/**
 * Polls the mailbox for `localPart` (the address's part before @) for
 * the newest message received at/after `since`, and extracts both the
 * /auth/confirm link and the {{ .Token }} 6-digit code from its body.
 * Supabase's own email send happens asynchronously relative to the
 * server action returning, so this retries for a few seconds rather
 * than reading once.
 */
export async function readLatestAuthEmail(
  localPart: string,
  since: Date,
): Promise<{ confirmLink: string; code: string }> {
  const base = inbucketBaseUrl();
  const deadline = Date.now() + 20_000;
  let lastError: unknown;

  while (Date.now() < deadline) {
    try {
      const entries = await fetchJson<InboxEntry[]>(`${base}/api/v1/mailbox/${localPart}`);
      const newest = entries
        .filter((entry) => new Date(entry.date).getTime() >= since.getTime())
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];

      if (newest) {
        const full = await fetchJson<{ body: { text: string; html: string } }>(
          `${base}/api/v1/mailbox/${localPart}/${newest.id}`,
        );
        const body = full.body.html || full.body.text;
        const linkMatch = body.match(/https?:\/\/[^\s"'<]*\/auth\/confirm\?[^\s"'<]*/);
        const codeMatch = body.match(/\b(\d{6})\b/);
        if (linkMatch && codeMatch) {
          return { confirmLink: linkMatch[0].replace(/&amp;/g, "&"), code: codeMatch[1] };
        }
      }
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error(
    `Timed out waiting for an email to "${localPart}" with a confirm link and a 6-digit code.${
      lastError ? ` Last error: ${String(lastError)}` : ""
    }`,
  );
}
