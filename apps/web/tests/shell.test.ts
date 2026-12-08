// The shell's account slot for a signed-out visitor (docs/specs/components.md,
// "The shell"): the header's way in, and the path the middleware stamps so the
// slot knows which page it is on. Auth and the profile read are mocked.
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  currentUserId: vi.fn<() => Promise<string>>(),
  getCurrentUser: vi.fn(),
  headers: vi.fn(),
}));
vi.mock("@project/auth", () => ({
  currentUserId: mocks.currentUserId,
  signOut: vi.fn(),
  auth: (handler: unknown) => handler,
}));
vi.mock("@project/domain", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("next/headers", () => ({ headers: mocks.headers }));

const { default: RootLayout } = await import("../app/layout");
const { default: middleware } = await import("../middleware");
const { GUEST_PAGE_HEADER, LOGIN_PATH, offersSignIn, PAGE_PATH_HEADER } = await import("../app/lib/page-access");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.currentUserId.mockResolvedValue("");
});

function findComponent(node: ReactNode, name: string): ReactElement | undefined {
  if (Array.isArray(node)) return node.map((child) => findComponent(child, name)).find(Boolean);
  if (!isValidElement<{ children?: ReactNode }>(node)) return undefined;
  if (typeof node.type === "function" && node.type.name === name) return node;
  return findComponent(node.props.children, name);
}

async function slotMarkup(path: string) {
  mocks.headers.mockResolvedValue(new Headers({ [GUEST_PAGE_HEADER]: "0", [PAGE_PATH_HEADER]: path }));
  const slot = findComponent(RootLayout({ children: null }), "AccountSlot")!;
  const rendered = await (slot.type as () => Promise<ReactElement | null>)();
  return rendered === null ? null : renderToStaticMarkup(rendered);
}

describe("account slot, signed out", () => {
  it("offers sign-in opposite the home link, without reading a profile", async () => {
    const html = await slotMarkup("/");
    expect(html).toMatch(/<a[^>]*href="\/login"[^>]*>Sign in<\/a>/);
    expect(html).toContain("min-h-11"); // The header's 44px floor.
    expect(mocks.getCurrentUser).not.toHaveBeenCalled();
  });

  it("stays empty on the sign-in page, which offers sign-in itself", async () => {
    expect(await slotMarkup(LOGIN_PATH)).toBeNull();
  });

  it("stays empty on a guest page, whatever path was stamped", async () => {
    mocks.headers.mockResolvedValue(new Headers({ [GUEST_PAGE_HEADER]: "1", [PAGE_PATH_HEADER]: "/p/token" }));
    const slot = findComponent(RootLayout({ children: null }), "AccountSlot")!;
    expect(await (slot.type as () => Promise<unknown>)()).toBeNull();
    expect(mocks.currentUserId).not.toHaveBeenCalled();
  });

  it("renders the account menu once there is a session", async () => {
    mocks.currentUserId.mockResolvedValue("u1");
    mocks.getCurrentUser.mockResolvedValue({ name: "Ada" });
    const html = await slotMarkup("/");
    expect(html).toContain("Ada");
    expect(html).not.toContain("Sign in");
  });
});

describe("page path header", () => {
  it("is the request's own path, overwriting whatever the browser supplied", async () => {
    const run = middleware as unknown as (request: NextRequest & { auth: unknown }) => Promise<Response>;
    const request = Object.assign(
      new NextRequest("http://test/receipts/new", { headers: { [PAGE_PATH_HEADER]: "/login" } }),
      { auth: {} },
    );
    const response = await run(request);
    expect(response.headers.get(`x-middleware-request-${PAGE_PATH_HEADER}`)).toBe("/receipts/new");
  });
});

describe("offersSignIn", () => {
  it("covers every page a signed-out visitor reaches but the sign-in card", () => {
    expect(offersSignIn("/")).toBe(true);
    expect(offersSignIn(LOGIN_PATH)).toBe(false);
    expect(offersSignIn("/p/token")).toBe(false);
    expect(offersSignIn("/g/token")).toBe(false);
  });
});
