"use client";
// The home list (docs/specs/bills/list-screen.md): receipts grouped by what
// each needs next, each a card whose options slide out from under it, the
// delete confirmation and the Undo toast. A row leaves as soon as the user confirms; the toast is the
// only way back. A client leaf beside the page, not a layer-2 component,
// because it fetches and owns state (components.md).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type ReactNode } from "react";
import { ChevronDownIcon, ChevronRightIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import {
  formatMoney,
  LIST_HEADING_ID,
  listSummary,
  rowLabel,
  SECTION_TITLES,
  sumMoney,
  type SectionKey,
} from "@/app/lib/format";
import { BillRow, type BillRowProps } from "@/app/components/BillRow";
import { Button, buttonVariants } from "@/app/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/app/components/ui/alert-dialog";

export type BillListItem = {
  id: string;
  name: string;
  section: SectionKey;
  row: BillRowProps;
  // The confirmation: who the receipt covers, and a warning when people still owe.
  dialog: { people: string; warning: string | null };
  // Raw settlement figures for the summary line and section totals.
  outstanding: string | null;
  unpaidCount: number | null;
};

const SECTION_ORDER: SectionKey[] = ["progress", "owed", "settled"];

const TOAST_POSITION = "top-center" as const;
// Long enough to reach Undo by thumb or keyboard; the toast holds on hover.
export const UNDO_MS = 10000;

export function receiptHref(id: string) {
  // /receipts/[id] lands on the receipt's next step (receipts/flow.md).
  return `/receipts/${encodeURIComponent(id)}`;
}

function receiptApi(id: string, suffix = "") {
  return `/api/receipts/${encodeURIComponent(id)}${suffix}`;
}

export function BillList({ items, empty }: { items: BillListItem[]; empty: ReactNode }) {
  const settledId = useId();
  const router = useRouter();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState<BillListItem | null>(null);
  // The dialog is shared by every row, so it has no Trigger of its own; focus
  // is returned by hand: to the card's Delete on cancel, to the heading on delete.
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const deleted = useRef(false);
  // The one card whose options are out.
  const [openId, setOpenId] = useState<string | null>(null);

  const setShown = (id: string, shown: boolean) =>
    setHidden((current) => {
      const next = new Set(current);
      if (shown) next.delete(id);
      else next.add(id);
      return next;
    });

  async function restore(item: BillListItem) {
    let status = 0;
    try {
      status = (await fetch(receiptApi(item.id, "/restore"), { method: "POST" })).status;
    } catch {}
    // 409: someone already restored it; either way it's live again.
    if (status === 200 || status === 409) {
      setShown(item.id, true);
      router.refresh();
    } else {
      toast.error(`Couldn't restore ${item.name}.`, { position: TOAST_POSITION });
    }
  }

  async function remove(item: BillListItem) {
    setShown(item.id, false);
    let status = 0;
    try {
      status = (await fetch(receiptApi(item.id), { method: "DELETE" })).status;
    } catch {}
    if (status === 204) {
      toast(`Deleted ${item.name}`, {
        position: TOAST_POSITION,
        duration: UNDO_MS,
        action: { label: "Undo", onClick: () => void restore(item) },
      });
      router.refresh();
    } else if (status === 404) {
      // Already gone (deleted in another tab): nothing to undo or report.
      router.refresh();
    } else {
      setShown(item.id, true);
      toast.error(`Couldn't delete ${item.name}. Try again.`, { position: TOAST_POSITION });
    }
  }

  const visible = items.filter((item) => !hidden.has(item.id));
  const sections = SECTION_ORDER.map((key) => ({
    key,
    items: visible.filter((item) => item.section === key),
  })).filter((section) => section.items.length > 0);
  // Settled grows without bound, so it starts collapsed unless it's all there is.
  const [settledOpen, setSettledOpen] = useState(
    () => !items.some((item) => item.section !== "settled"),
  );
  if (!sections.length) return <>{empty}</>;
  const summary = listSummary(visible);

  return (
    <>
      <p className="-mt-3 mb-8 text-ink-muted">
        {summary.amount && (
          <>
            You&rsquo;re owed{" "}
            <span className="text-lg font-semibold text-ink tabular-nums">{summary.amount}</span>{" "}
          </>
        )}
        {summary.text}
      </p>
      <Sections
        sections={sections}
        openId={openId}
        onToggleCard={(id) => setOpenId((current) => (current === id ? null : id))}
        settledOpen={settledOpen}
        onToggleSettled={() => setSettledOpen((v) => !v)}
        settledId={settledId}
        registerTrigger={(id, el) => {
          if (el) triggers.current.set(id, el);
          else triggers.current.delete(id);
        }}
        onDelete={(item) => {
          deleted.current = false;
          setConfirming(item);
        }}
      />
      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        {confirming && (
          <DeleteDialog
            item={confirming}
            onConfirm={() => {
              deleted.current = true;
              setConfirming(null);
              // So Undo brings the card back closed.
              setOpenId(null);
              void remove(confirming);
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              // After a delete the card is gone, so focus goes to the heading.
              const target = deleted.current
                ? document.getElementById(LIST_HEADING_ID)
                : triggers.current.get(confirming.id);
              target?.focus();
            }}
          />
        )}
      </AlertDialog>
    </>
  );
}

// The sections and their cards. Split out so a static render can show an open
// card; BillList owns the state.
export function Sections({
  sections,
  openId,
  onToggleCard,
  settledOpen,
  onToggleSettled,
  settledId,
  registerTrigger,
  onDelete,
}: {
  sections: { key: SectionKey; items: BillListItem[] }[];
  openId: string | null;
  onToggleCard: (id: string) => void;
  settledOpen: boolean;
  onToggleSettled: () => void;
  settledId: string;
  registerTrigger: (id: string, el: HTMLButtonElement | null) => void;
  onDelete: (item: BillListItem) => void;
}) {
  return (
      <div className="space-y-8">
        {sections.map(({ key, items: rows }) => {
          const collapsible = key === "settled" && sections.length > 1;
          const open = !collapsible || settledOpen;
            // The space keeps the accessible name "Settled 2", not "Settled2".
            const count = <> <span className="ml-1 font-normal text-ink-muted tabular-nums">{rows.length}</span></>;
          return (
            <section key={key} className="space-y-3">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-lg font-semibold text-ink">
                  {collapsible ? (
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-controls={settledId}
                      onClick={onToggleSettled}
                      className="-mx-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 hover:bg-surface focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    >
                      <ChevronRightIcon
                        aria-hidden
                        className={`size-4 text-ink-muted transition-transform duration-200 ${open ? "rotate-90" : ""}`}
                      />
                      {SECTION_TITLES[key]}
                      {count}
                    </button>
                  ) : (
                    <>
                      {SECTION_TITLES[key]}
                      {count}
                    </>
                  )}
                </h2>
                {key === "owed" && (
                  <p className="shrink-0 text-sm font-medium text-warning tabular-nums">
                    {formatMoney(sumMoney(rows.map((r) => r.outstanding)))} left
                  </p>
                )}
              </div>
              {open && (
                <ul id={collapsible ? settledId : undefined} className="space-y-3">
                  {rows.map((item) => (
                    <BillCard
                      key={item.id}
                      item={item}
                      open={item.id === openId}
                      onToggle={() => onToggleCard(item.id)}
                      registerDelete={(el) => registerTrigger(item.id, el)}
                      onDelete={() => onDelete(item)}
                    />
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
  );
}

// A bill, and the options card that slides out from under it. The options stay
// mounted so they can animate; inert keeps them out of reach while closed.
function BillCard({
  item,
  open,
  onToggle,
  registerDelete,
  onDelete,
}: {
  item: BillListItem;
  open: boolean;
  onToggle: () => void;
  registerDelete: (el: HTMLButtonElement | null) => void;
  onDelete: () => void;
}) {
  const optionsId = useId();
  const viewLabel = item.section === "progress" ? "Continue" : "View Details";
  return (
    <li>
      <button
        type="button"
        aria-label={rowLabel(item.row)}
        aria-expanded={open}
        aria-controls={optionsId}
        onClick={onToggle}
        className="relative flex w-full cursor-pointer items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 text-left transition-colors outline-none hover:border-brand focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span className="min-w-0 flex-1">
          <BillRow {...item.row} />
        </span>
        <ChevronDownIcon
          aria-hidden
          className={`size-4 shrink-0 text-ink-muted transition-transform duration-300 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        />
      </button>
      {/* As the row grows, the card rests on its bottom edge, so it slides out
          from under the bill. Reduced motion keeps a 1ms transition: its end
          is what scrolls the options into view. */}
      <div
        id={optionsId}
        inert={!open}
        className={`grid scroll-mb-4 transition-[grid-template-rows] duration-300 ease-out motion-reduce:duration-1 ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
        onTransitionEnd={(event) => {
          if (!open || event.target !== event.currentTarget) return;
          const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          event.currentTarget.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "nearest" });
        }}
      >
        <div className="flex min-h-0 flex-col justify-end overflow-hidden">
          <div className="mx-3 flex shrink-0 gap-3 rounded-b-card border border-t-0 border-line bg-canvas p-3">
            <Button asChild className="min-h-11 flex-1">
              <Link href={receiptHref(item.id)} aria-label={`${viewLabel} ${item.name}`}>{viewLabel}</Link>
            </Button>
            <Button
              ref={registerDelete}
              variant="outline"
              // Its split is danger-tint (components.md, "The split"), kept
              // undarkened on press so the red label stays readable; on
              // touch the left of the border is plain danger, so the two
              // colors of the border stay apart.
              className="min-h-11 flex-1 text-danger [--split-edge:var(--color-danger-tint)] [--split:var(--color-danger-tint)] [--split-press:var(--color-danger-tint)] hover:bg-danger/10 hover:text-danger [@media(hover:none)]:[--split:var(--color-danger)]"
              aria-label={`Delete ${item.name}`}
              onClick={onDelete}
            >
              Delete
            </Button>
          </div>
        </div>
      </div>
    </li>
  );
}

export function DeleteDialog({
  item,
  onConfirm,
  onCloseAutoFocus,
}: {
  item: BillListItem;
  onConfirm: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const { row, dialog } = item;
  return (
    <AlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>
      <AlertDialogHeader>
        <AlertDialogTitle>Delete this receipt?</AlertDialogTitle>
        <AlertDialogDescription className="sr-only">
          {row.name}, {row.total}. {dialog.warning ?? ""} You can undo this right after.
        </AlertDialogDescription>
      </AlertDialogHeader>
      {/* The receipt itself, so the organizer confirms the right one. */}
      <div aria-hidden className="rounded-md border border-line bg-canvas px-4 py-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className={row.untitled ? "truncate font-medium text-ink-muted" : "truncate font-semibold text-ink"}>
            {row.name}
          </span>
          <span className="shrink-0 font-semibold tabular-nums">{row.total}</span>
        </div>
        <p className="text-sm text-ink-muted">
          {row.date} · {dialog.people}
        </p>
      </div>
      {dialog.warning && (
        <p aria-hidden className="flex gap-2 rounded-md bg-warning/10 px-3 py-2 text-sm font-medium text-warning">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
          {dialog.warning}
        </p>
      )}
      <p aria-hidden className="text-sm text-ink-muted">You can undo this right after.</p>
      <AlertDialogFooter>
        <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
        <AlertDialogAction
          className={buttonVariants({ variant: "destructive", className: "min-h-11" })}
          onClick={onConfirm}
        >
          <Trash2Icon aria-hidden />
          Delete
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  );
}
