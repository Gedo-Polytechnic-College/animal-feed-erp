/**
 * Reads real emails from Mailpit, the local Supabase stack's built-in
 * mail catcher (supabase/config.jsonc's local_smtp -- the CLI kept the
 * config key and the INBUCKET_URL env var name from its Inbucket days
 * even after switching the actual tool to Mailpit; `supabase status -o
 * env` still exports it as INBUCKET_URL, see .github/workflows/db-and-
 * e2e-checks.yml). Exists so e2e tests can drive the REAL self-service
 * auth flows (Profile page's email change, /forgot-password) end to
 * end, instead of admin.generateLink(), which bypasses both the actual
 * email template and the client SDK code path a real user's browser
 * runs.
 *
 * Lists recent messages and filters client-side by recipient, rather
 * than Mailpit's /api/v1/search?query=to:..., since this app's own
 * test volume per run is small and the exact `to:` search syntax isn't
 * confirmed against this CLI's bundled Mailpit version -- filtering a
 * `GET /api/v1/messages` page client-side has no such dependency.
 */

function inbucketBaseUrl(): string {
  if (process.env.INBUCKET_URL) return process.env.INBUCKET_URL;
  const apiUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!apiUrl) {
    throw new Error("Set INBUCKET_URL, or NEXT_PUBLIC_SUPABASE_URL to derive it from.");
  }
  return `http://${new URL(apiUrl).hostname}:54324`;
}

interface MessageSummary {
  ID: string;
  To: { Address: string }[];
  Created: string;
}

interface MessagesSummary {
  messages: MessageSummary[];
}

interface Message {
  HTML: string;
  Text: string;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Mailpit request failed (${res.status}): ${url}`);
  }
  return (await res.json()) as T;
}

/**
 * Polls for the newest message sent to `address` received at/after
 * `since`, and extracts both the /auth/confirm link and the
 * {{ .Token }} code (length is per-project config, not fixed -- see
 * lib/auth/validators.ts's confirmCodeSchema comment) from its body.
 * The code is matched inside the templates' own <strong>...</strong>
 * wrapper, not a bare \d+, so it can't accidentally match some other
 * number in the email body. Supabase's own email send happens
 * asynchronously relative to the server action returning, so this
 * retries for a few seconds rather than reading once.
 */
export async function readLatestAuthEmail(
  address: string,
  since: Date,
): Promise<{ confirmLink: string; code: string }> {
  const base = inbucketBaseUrl();
  const deadline = Date.now() + 20_000;
  let lastError: unknown;

  while (Date.now() < deadline) {
    try {
      const list = await fetchJson<MessagesSummary>(`${base}/api/v1/messages?limit=50`);
      const newest = list.messages
        .filter(
          (m) =>
            m.To.some((to) => to.Address.toLowerCase() === address.toLowerCase()) &&
            new Date(m.Created).getTime() >= since.getTime(),
        )
        .sort((a, b) => new Date(b.Created).getTime() - new Date(a.Created).getTime())[0];

      if (newest) {
        const full = await fetchJson<Message>(`${base}/api/v1/message/${newest.ID}`);
        const body = full.HTML || full.Text;
        const linkMatch = body.match(/https?:\/\/[^\s"'<]*\/auth\/confirm\?[^\s"'<]*/);
        const codeMatch = body.match(/<strong>(\d+)<\/strong>/);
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
    `Timed out waiting for an email to "${address}" with a confirm link and a code.${
      lastError ? ` Last error: ${String(lastError)}` : ""
    }`,
  );
}
