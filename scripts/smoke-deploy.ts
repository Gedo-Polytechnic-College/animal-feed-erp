/**
 * Automated smoke test for a deployed URL (a Render preview deploy or
 * production) -- no sign-in, no cookies, no Supabase access of its own.
 * Checks that the things CI's disposable stack can't check (that the
 * real deployed build of proxy.ts actually runs -- see
 * docs/DEPLOYMENT.md's "Rejected hosts and why" section for why this
 * isn't a given on every host) actually work once deployed:
 *
 *   1. An unauthenticated visit to a protected page redirects to /sign-in
 *      -- proof the proxy/route-guard is actually running on this deploy,
 *      not silently skipped by a packaging failure.
 *   2. /health returns 200 with exactly {status, version} -- nothing else.
 *
 * Run: npm run smoke:deploy -- <base-url>
 *   or: SMOKE_BASE_URL=<base-url> npm run smoke:deploy
 */
import { containsLikelySecret, isHealthyResponse, redirectsToSignIn } from "./smoke-checks";

const PROTECTED_PATH = "/dashboard";
const HEALTH_PATH = "/health";

const baseUrl = process.argv[2] ?? process.env.SMOKE_BASE_URL;
if (!baseUrl) {
  console.error("Usage: npm run smoke:deploy -- <base-url>  (or set SMOKE_BASE_URL)");
  process.exit(1);
}

async function main() {
  let healthy = true;

  const protectedResponse = await fetch(new URL(PROTECTED_PATH, baseUrl), { redirect: "manual" });
  if (redirectsToSignIn(protectedResponse.status, protectedResponse.headers.get("location"))) {
    console.log(`ok   unauthenticated ${PROTECTED_PATH} redirects to /sign-in (status ${protectedResponse.status})`);
  } else {
    healthy = false;
    console.error(
      `FAIL unauthenticated ${PROTECTED_PATH} did not redirect to /sign-in ` +
        `(status ${protectedResponse.status}, location ${protectedResponse.headers.get("location")}) -- ` +
        "the proxy/route-guard may not be running on this deploy (see docs/DEPLOYMENT.md's \"Rejected hosts and why\" section)",
    );
  }

  const healthResponse = await fetch(new URL(HEALTH_PATH, baseUrl));
  const healthText = await healthResponse.text();
  let healthBody: unknown;
  try {
    healthBody = JSON.parse(healthText);
  } catch {
    healthBody = undefined;
  }

  if (isHealthyResponse(healthResponse.status, healthBody)) {
    console.log(`ok   ${HEALTH_PATH} returns exactly {status, version} (status ${healthResponse.status})`);
  } else {
    healthy = false;
    console.error(`FAIL ${HEALTH_PATH} did not return exactly {status, version}: ${healthText}`);
  }

  if (containsLikelySecret(healthText)) {
    healthy = false;
    console.error(`FAIL ${HEALTH_PATH}'s response looks like it contains a secret or DB detail: ${healthText}`);
  } else {
    console.log(`ok   ${HEALTH_PATH}'s response contains no secret-like content`);
  }

  if (!healthy) {
    console.error("\n=== smoke-deploy FAILED -- see above. Do not promote this deploy to production. ===");
    process.exit(1);
  }
  console.log("\n=== smoke-deploy: all checks passed ===");
}

main();
