// Guest links use the configured public origin, not the proxied request's
// (receipts/guest-picks.md). Exercised through the real route modules.
import { afterEach, describe, expect, it, vi } from "vitest";
import { publicUrl } from "../app/lib/public-url";

const proxied = new Request("http://0.0.0.0:3000/api/receipts/r1/group-link");

describe("publicUrl", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses AUTH_URL's origin when it is set", () => {
    vi.stubEnv("AUTH_URL", "https://split.example.com/");
    expect(publicUrl("/g/abc", proxied)).toBe("https://split.example.com/g/abc");
    vi.stubEnv("AUTH_URL", "https://split.example.com/api/auth");
    expect(publicUrl("/p/abc", proxied)).toBe("https://split.example.com/p/abc");
  });

  it("falls back to the request origin when AUTH_URL is unset, blank or malformed", () => {
    for (const value of ["", "  ", "not a url"]) {
      vi.stubEnv("AUTH_URL", value);
      expect(publicUrl("/g/abc", proxied)).toBe("http://0.0.0.0:3000/g/abc");
    }
  });
});
