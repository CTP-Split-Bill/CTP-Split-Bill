"use client";
// The group link on the Assign step: a QR code and share actions, so the
// whole table can claim names from one link (ADR-0017). The URL is read back
// from the server, never rotated just to show it again (ADR-0022).
// Spec: docs/specs/bills/split-screen.md, "Share card".
import { EllipsisIcon } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../../../components/ui/alert-dialog";
import { Button } from "../../../components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../../../components/ui/dropdown-menu";
import { Input } from "../../../components/ui/input";
import { pickLinkMessage } from "../../../lib/pick-link-share";

const NETWORK_ERROR = "Couldn't reach the server. Check your connection and try again.";

// What the card has to show: still asking the server, no link yet, a link it
// can show, or a link that exists but can't be shown again.
export type GroupLink = { state: "loading" } | { state: "none" } | { state: "shown"; url: string } | { state: "hidden" };

export function groupLinkFrom(hasGroupLink: boolean, url: string | null): GroupLink {
  if (url !== null) return { state: "shown", url };
  return hasGroupLink ? { state: "hidden" } : { state: "none" };
}

// Reads the stored link once; null while there is nothing to read.
export function useGroupLink(receiptId: string, hasGroupLink: boolean, enabled: boolean) {
  const [link, setLink] = useState<GroupLink>(hasGroupLink && enabled ? { state: "loading" } : { state: "none" });
  useEffect(() => {
    if (!enabled || !hasGroupLink) return;
    let stale = false;
    void (async () => {
      try {
        const res = await fetch(`/api/receipts/${encodeURIComponent(receiptId)}/group-link`, { cache: "no-store" });
        const body = res.ok ? ((await res.json()) as { url: string | null }) : { url: null };
        if (!stale) setLink(groupLinkFrom(true, body.url));
      } catch {
        if (!stale) setLink({ state: "hidden" });
      }
    })();
    return () => {
      stale = true;
    };
    // Only on load: after that the card's own requests set it.
  }, [receiptId, enabled]);
  return [link, setLink] as const;
}

export function QrCode({ url }: { url: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let stale = false;
    void QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } }).then(
      (out) => !stale && setSvg(out),
    );
    return () => {
      stale = true;
    };
  }, [url]);
  // On white in both themes, so phone cameras can read it.
  return (
    <div
      role="img"
      aria-label="QR code for the group link"
      className="size-40 shrink-0 rounded-md bg-white p-1 [&>svg]:size-full"
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    />
  );
}

export function ShareCard({
  receiptId,
  merchantName,
  editing,
  link,
  onLink,
}: {
  receiptId: string;
  merchantName: string | null;
  editing: boolean;
  link: GroupLink;
  onLink: (link: GroupLink) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmNew, setConfirmNew] = useState(false);
  // Shown only when the clipboard refused, so the URL can be copied by hand.
  const [showField, setShowField] = useState(false);

  async function make() {
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/receipts/${encodeURIComponent(receiptId)}/group-link`, { method: "POST", cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        setError(body?.error?.message ?? "Something went wrong. Try again in a moment.");
        return;
      }
      onLink({ state: "shown", url: ((await res.json()) as { url: string }).url });
    } catch {
      setError(NETWORK_ERROR);
    } finally {
      setPending(false);
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      setShowField(true);
      requestAnimationFrame(() => {
        const field = document.getElementById("group-link-url") as HTMLInputElement | null;
        field?.focus();
        field?.select();
      });
      toast.error("Couldn't copy. The link is selected so you can copy it yourself.");
    }
  }

  async function share(url: string) {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "Split Bill", text: pickLinkMessage(url, merchantName) });
      } catch {
        // Closing the share sheet is not an error.
      }
      return;
    }
    await copy(url);
  }

  return (
    <section aria-labelledby="share-card-title" className="space-y-3 rounded-card border border-line bg-surface p-4">
      {link.state === "shown" ? (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <QrCode url={link.url} />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <h2 id="share-card-title" className="font-semibold">
                No account needed
              </h2>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label="Group link options">
                    <EllipsisIcon aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem className="min-h-11" onSelect={() => setConfirmNew(true)}>
                    New link
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <p className="text-ink-muted">Anyone with this link can claim their name and pick.</p>
            {showField && (
              <Input id="group-link-url" readOnly value={link.url} className="min-h-11 text-base" aria-label="Group link" onFocus={(e) => e.target.select()} />
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="min-h-11" onClick={() => void share(link.url)}>
                Share link
              </Button>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => void copy(link.url)}>
                Copy
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <h2 id="share-card-title" className="font-semibold">
            {link.state === "hidden" ? "This link can't be shown again" : "Let everyone pick their own items"}
          </h2>
          <p className="text-ink-muted">
            {link.state === "hidden"
              ? "It still works for anyone who has it. Make a new one to show a QR code here."
              : "One link or QR code for the whole table. No account needed."}
          </p>
          <Button type="button" className="min-h-11" disabled={pending || link.state === "loading"} onClick={() => void make()}>
            {pending ? "Making link…" : link.state === "hidden" ? "Make a new link" : "Make a link"}
          </Button>
        </div>
      )}
      {editing && (
        <p className="text-sm text-ink-muted">Picking is paused. People can claim their name now and pick once you open picking.</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <AlertDialog open={confirmNew} onOpenChange={setConfirmNew}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Make a new group link?</AlertDialogTitle>
            <AlertDialogDescription>People who haven&apos;t picked their name yet will need the new link.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction className="min-h-11" onClick={() => void make()}>
              New link
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
