import { NextResponse } from "next/server";
import packageJson from "@/package.json";

/**
 * Deploy health check -- reachable with no session (lib/auth/route-guard.ts's
 * ALWAYS_PUBLIC_PATHS) for uptime monitors and scripts/smoke-deploy.ts.
 * Status and version only, nothing else: no env names, keys, or DB details,
 * ever, even by accident -- this response is public.
 */
export function GET() {
  return NextResponse.json({ status: "ok", version: packageJson.version });
}
