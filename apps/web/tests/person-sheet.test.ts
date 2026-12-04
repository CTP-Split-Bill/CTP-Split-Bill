// Assign step people (docs/specs/bills/split-screen.md, "Adding people" and
// "A person's sheet"): the share builders, contact checks, the leave guard,
// and static renders of the add form, a person's sheet and link actions.
// No DOM, no database.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { mailtoHref, pickLinkMessage, smsHref } from "../app/lib/pick-link-share";
import { installLeaveGuard } from "../app/lib/leave-guard";
import { AddPersonForm, LinkActions, PersonDetails, type SheetPerson } from "../app/receipts/[id]/assign/PersonSheet";
import { contactSummary, fieldErrors, formatPhone } from "../app/receipts/[id]/assign/roster";
import { Dialog } from "../app/components/ui/dialog";

describe("pick-link message and hrefs", () => {
  it("names the merchant when there is one, and falls back when blank", () => {
    expect(pickLinkMessage("http://x/p/t", "Joe's Pizza")).toBe("Pick what you had at Joe's Pizza: http://x/p/t");
    expect(pickLinkMessage("http://x/p/t", null)).toBe("Tap the items you had: http://x/p/t");
    expect(pickLinkMessage("http://x/p/t", "   ")).toBe("Tap the items you had: http://x/p/t");
  });

  it("builds an sms: href with the E.164 phone kept and the body encoded", () => {
    expect(smsHref("+15552013344", "Pick what you had at Joe's: http://x/p/a?b&c")).toBe(
      "sms:+15552013344?body=Pick%20what%20you%20had%20at%20Joe's%3A%20http%3A%2F%2Fx%2Fp%2Fa%3Fb%26c",
    );
  });

  it("builds a mailto: href with subject and body, and cannot be split by the address", () => {
    expect(mailtoHref("maya@example.com", "hi & bye")).toBe(
      "mailto:maya@example.com?subject=Split%20Bill&body=hi%20%26%20bye",
    );
    expect(mailtoHref("a?cc=x@example.com", "m")).toBe("mailto:a%3Fcc%3Dx@example.com?subject=Split%20Bill&body=m");
  });
});

describe("contact checks", () => {
  it("checks phone and email with the API's rules and messages", () => {
    expect(fieldErrors({ phone: "12", email: "maya@" })).toEqual({
      phone: "Enter a valid phone number",
      email: "Enter a valid email address",
    });
    expect(fieldErrors({ phone: "(555) 201-3344", email: " Maya@Example.com " })).toEqual({});
    expect(fieldErrors({ phone: "", email: "  " })).toEqual({});
  });

  it("formats US phones for the contact line and lists whichever contacts exist", () => {
    expect(formatPhone("+12125550101")).toBe("(212) 555-0101");
    expect(formatPhone("212 555 0101")).toBe("(212) 555-0101");
    expect(formatPhone("+447700900123")).toBe("+447700900123");
    expect(contactSummary({ phone: "+12125550101", email: "a@example.com" })).toBe("(212) 555-0101 · a@example.com");
    expect(contactSummary({ phone: "", email: "a@example.com" })).toBe("a@example.com");
    expect(contactSummary({ phone: " ", email: "" })).toBe("No phone or email");
  });
});

describe("unsaved-changes guard", () => {
  const fire = (target: EventTarget, type: string) => {
    const e = new Event(type, { cancelable: true });
    target.dispatchEvent(e);
    return e;
  };

  it("asks the browser to confirm a page unload", () => {
    const win = new EventTarget();
    installLeaveGuard(win, () => true);
    expect(fire(win, "beforeunload").defaultPrevented).toBe(true);
  });

  it("cancels a form submit, such as Sign out, unless the organizer confirms", () => {
    const win = new EventTarget();
    let answer = false;
    const asked: string[] = [];
    installLeaveGuard(win, (message) => (asked.push(message), answer));
    expect(fire(win, "submit").defaultPrevented).toBe(true);
    answer = true;
    expect(fire(win, "submit").defaultPrevented).toBe(false);
    expect(asked).toHaveLength(2);
  });

  it("stops guarding once removed", () => {
    const win = new EventTarget();
    const remove = installLeaveGuard(win, () => false);
    remove();
    expect(fire(win, "beforeunload").defaultPrevented).toBe(false);
    expect(fire(win, "submit").defaultPrevented).toBe(false);
  });
});

// Titles and descriptions need a Dialog around them; content portals don't
// render on the server, so the parts render inside the root directly.
const inDialog = (child: React.ReactElement) => renderToStaticMarkup(h(Dialog, { open: true }, child));

const sam: SheetPerson = {
  id: "sam",
  label: "Sam",
  entry: { id: "sam", name: "Sam", phone: "+12125550101", email: "" },
  isOrganizer: false,
  hasPickLink: false,
  placeholder: "Guest 1",
};
const noop = () => {};
const details = (person: SheetPerson, editing: boolean, lockedNote: string | null = null) =>
  inDialog(
    h(PersonDetails, {
      person, receiptId: "r1", merchantName: "Joe's", editing, lockedNote, onEdit: noop, onRemove: noop, onLinkChange: noop,
    }),
  );

describe("person sheet renders", () => {
  it("shows the contact line and link status, with Edit and Remove while editing", () => {
    const html = details(sam, true);
    expect(html).toContain("(212) 555-0101 · No link");
    expect(html).toMatch(/<button[^>]*>Edit<\/button>/);
    expect(html).toMatch(/<button[^>]*>Remove<\/button>/);
    expect(html).not.toMatch(/disabled=""[^>]*>Edit</);
  });

  it("disables Edit and Remove while picking is open and says why; link actions stay", () => {
    const html = details(sam, false, "Pause picking to edit or remove Sam.");
    expect(html).toMatch(/disabled=""[^>]*>Edit</);
    expect(html).toMatch(/disabled=""[^>]*>Remove</);
    expect(html).toContain("Pause picking to edit or remove Sam.");
    expect(html).toContain("Create link");
  });

  it("gives the organizer Edit but no Remove and no link", () => {
    const html = details({ ...sam, id: "me", label: "You", isOrganizer: true }, true);
    expect(html).toContain(">Edit<");
    expect(html).not.toContain(">Remove<");
    expect(html).not.toContain("Their own link");
    expect(html).not.toContain("No link");
  });

  it("reads Claimed for someone with a link, offering Send new link and Release name", () => {
    const html = details({ ...sam, hasPickLink: true }, true);
    expect(html).toContain("· Claimed");
    expect(html).toContain("Send new link");
    expect(html).toContain("Release name");
    expect(html).not.toContain("Create link");
  });

  it("offers Create link to someone without one", () => {
    const html = renderToStaticMarkup(
      h(LinkActions, { person: sam, receiptId: "r1", merchantName: null, onLinkChange: noop }),
    );
    expect(html).toContain("Create link");
    expect(html).not.toContain("Release name");
  });
});

describe("add person form", () => {
  it("has labeled Name, Phone and Email with the next guest's name as the placeholder", () => {
    const html = inDialog(h(AddPersonForm, { placeholder: "Guest 3", onAdd: async () => null }));
    for (const label of ["Name", "Phone", "Email"]) expect(html).toContain(`>${label}</label>`);
    expect(html).toContain('placeholder="Guest 3"');
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Add<\/button>/);
  });
});
