// Home page access (docs/specs/bills/list-screen.md): `/` is public, so a
// signed-out visitor gets the landing, never the error page. Auth and the
// summary read are mocked; no database.
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  currentUserId: vi.fn<() => Promise<string>>(),
  listReceiptSummaries: vi.fn(),
}));
vi.mock("@project/auth", () => ({ currentUserId: mocks.currentUserId }));
vi.mock("@project/domain", () => ({ listReceiptSummaries: mocks.listReceiptSummaries }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
// Next imports an image as { src, … }; Vite as a bare URL. Shape them as Next does.
vi.mock("../app/hero/dinner.jpg", () => ({ default: { src: "/_next/static/media/dinner.abc.jpg" } }));

const { default: Home } = await import("../app/page");

const STEP_COUNT = 4;

beforeEach(() => {
  mocks.currentUserId.mockReset();
  mocks.listReceiptSummaries.mockReset();
});

describe("home page", () => {
  // The shell's header carries "Sign in" (docs/specs/components.md, "The shell");
  // the landing's own way in is the Get Started button.
  it("shows a signed-out visitor the landing with a Get Started link, without reading receipts", async () => {
    mocks.currentUserId.mockResolvedValue("");
    const html = renderToStaticMarkup((await Home()) as ReactElement);
    expect(html).toMatch(/<a[^>]*href="\/login"[^>]*>Get Started<\/a>/);
    expect(html).not.toContain("Your bills");
    expect(mocks.listReceiptSummaries).not.toHaveBeenCalled();
  });

  // bills/list-screen.md, "Landing hero": the photo behind the logo, heading,
  // Get Started and the line, with Scan/Share/Settle following the hero.
  it("opens the landing on the dinner photo, with the line under Get Started and the tagline after", async () => {
    mocks.currentUserId.mockResolvedValue("");
    const html = renderToStaticMarkup((await Home()) as ReactElement);
    const [hero, after] = html.split("</section>");
    expect(hero).toMatch(/<img[^>]*src="[^"]*dinner[^"]*\.jpg"[^>]*alt=""/);
    expect(hero).toMatch(/fetchPriority="high"|fetchpriority="high"/);
    expect(hero).toContain("landing-hero");
    // The line comes in a word at a time, so each word is its own span, in order.
    const line = hero.slice(hero.indexOf("Get Started"));
    const words = [...line.matchAll(/class="landing-line-word[^"]*"[^>]*>([^<]+)<\/span>/g)].map((m) => m[1]);
    expect(words).toEqual(["Making", "your", "night", "out", "simpler"]);
    expect(line).toMatch(/class="landing-line[ "]/);
    for (const word of ["Scan", "Share", "Settle"]) {
      expect(hero).not.toContain(`>${word}</span>`);
      expect(after).toContain(`>${word}</span>`);
    }
  });

  it("teaches a signed-out visitor the four steps in order, starting the sliding card on step 1", async () => {
    mocks.currentUserId.mockResolvedValue("");
    const html = renderToStaticMarkup((await Home()) as ReactElement);
    const [sliding, stacked] = html.split("md:hidden");
    const titles = ["Scan Your Receipt", "Invite Your Friends", "Choose Your Items", "Get Your Bill"];
    const positions = titles.map((title) => stacked.indexOf(`${title}</span>`));
    expect(positions.every((at, i) => at > (positions[i - 1] ?? -1))).toBe(true);
    expect([...stacked.matchAll(/Step <\/span>(\d)/g)].map((m) => m[1])).toEqual(["1", "2", "3", "4"]);
    const fills = ["bg-person-1", "bg-person-2", "bg-person-3", "bg-person-4"];
    expect(stacked.match(/bg-person-\d/g)).toEqual(fills);
    // The card's own number, then one dot per step.
    expect(sliding.match(/bg-person-\d/g)).toEqual(["bg-person-1", ...fills]);
    // The phone stack runs once and stops: three cards offer the next one, the
    // last offers nothing, and no card sends the visitor back to step 1.
    expect(stacked.match(/Next step/g)).toHaveLength(3);
    expect(html).not.toContain("Start over");
    // All four cards sit in one stacked cell, the first one current.
    expect(stacked.match(/row-start-1/g)).toHaveLength(STEP_COUNT);
    expect(stacked.match(/aria-current="step"/g)).toHaveLength(1);
    expect(stacked.indexOf('aria-current="step"')).toBeLessThan(positions[0]);
    expect(sliding).toContain("translateX(0%)");
    expect(sliding).toContain("Step 1 of 4: Scan Your Receipt");
    expect(sliding).not.toContain("Invite Your Friends</span>");
  });

  it("shows a signed-in organizer their bills list for their own id", async () => {
    mocks.currentUserId.mockResolvedValue("u1");
    const page = (await Home()) as ReactElement<{ children: ReactElement[] }>;
    const suspense = page.props.children[1] as ReactElement<{ children: ReactElement<{ userId: string }> }>;
    expect(suspense.props.children.props.userId).toBe("u1");
    const header = renderToStaticMarkup(page.props.children[0]);
    expect(header).toContain("Your bills");
    expect(header).toMatch(/<a[^>]*href="\/receipts\/new"[^>]*>New receipt<\/a>/);
  });

  it("offers each bill's receipt in its options", async () => {
    mocks.currentUserId.mockResolvedValue("u1");
    mocks.listReceiptSummaries.mockResolvedValue([
      { id: "r 1", status: "DRAFT", merchantName: "Noodle Bar", title: null, total: "12.50",
        createdAt: "2026-11-02T00:00:00.000Z", payerName: null, participantCount: 2, settled: null, unpaidCount: null },
    ]);
    const page = (await Home()) as ReactElement<{ children: ReactElement[] }>;
    const list = (page.props.children[1] as ReactElement<{ children: ReactElement<{ userId: string }> }>).props.children;
    const html = renderToStaticMarkup(
      (await (list.type as (props: { userId: string }) => Promise<ReactElement>)(list.props)),
    );
    expect(html).toMatch(/<a[^>]*aria-label="Continue Noodle Bar"[^>]*href="\/receipts\/r%201"/);
  });
});
