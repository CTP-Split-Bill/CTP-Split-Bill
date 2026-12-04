// The header draws the logo's yellow marks itself so they can animate; they
// must stay the marks logo.svg draws, which its "#plain" view hides.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

const { HomeLink } = await import("../app/components/HomeLink");

it("draws the same marks as logo.svg over its plain view, in a link home", () => {
  const html = renderToStaticMarkup(createElement(HomeLink));
  const file = readFileSync(new URL("../app/logo.svg", import.meta.url), "utf8");
  const drawn = [...html.matchAll(/ d="([^"]+)"/g)].map((match) => match[1]).join("");
  expect(file.match(/class="marks" d="([^"]+)"/)?.[1]).toBe(drawn);
  expect(file).toContain("#plain:target .marks{display:none}");
  expect(file).toContain('id="plain"');
  expect(html).toContain("#plain");
  expect(html).toContain('<a href="/"');
});
