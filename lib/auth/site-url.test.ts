import { describe, expect, it, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { resolveBaseUrl } from "./site-url";

describe("resolveBaseUrl", () => {
  const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;

  afterEach(() => {
    if (originalSiteUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SITE_URL;
    } else {
      process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
    }
  });

  it("prefers NEXT_PUBLIC_SITE_URL, even with no Origin header and a proxied host", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://feed-erp.onrender.com";
    const request = new NextRequest("http://127.0.0.1:10000/auth/confirm", {
      headers: {
        "x-forwarded-host": "feed-erp.onrender.com",
        "x-forwarded-proto": "https",
      },
    });

    expect(resolveBaseUrl(request)).toBe("https://feed-erp.onrender.com");
  });

  it("prefers NEXT_PUBLIC_SITE_URL even with no forwarding headers at all (the reported Render failure)", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://feed-erp.onrender.com";
    const request = new NextRequest("http://127.0.0.1:10000/auth/confirm");

    expect(resolveBaseUrl(request)).toBe("https://feed-erp.onrender.com");
  });

  it("falls back to x-forwarded-host/proto when NEXT_PUBLIC_SITE_URL is unset", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    const request = new NextRequest("http://127.0.0.1:10000/auth/confirm", {
      headers: {
        "x-forwarded-host": "feed-erp.onrender.com",
        "x-forwarded-proto": "https",
      },
    });

    expect(resolveBaseUrl(request)).toBe("https://feed-erp.onrender.com");
  });

  it("defaults x-forwarded-proto to https when only x-forwarded-host is present", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    const request = new NextRequest("http://127.0.0.1:10000/auth/confirm", {
      headers: { "x-forwarded-host": "feed-erp.onrender.com" },
    });

    expect(resolveBaseUrl(request)).toBe("https://feed-erp.onrender.com");
  });

  it("falls back to request.nextUrl.origin when neither NEXT_PUBLIC_SITE_URL nor forwarding headers are present (local dev)", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    const request = new NextRequest("http://localhost:3000/auth/confirm");

    expect(resolveBaseUrl(request)).toBe("http://localhost:3000");
  });
});
