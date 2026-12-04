// Unsaved-changes guard for the organizer's editors and the guest picker. A full page unload gets
// the browser's own prompt via beforeunload. Sign out is a server-action form
// that navigates without unloading, so form submits are confirmed too; the
// editor itself has no forms, so every submit while dirty leaves the draft.
// Spec: docs/specs/bills/split-screen.md, "Editing".
export const LEAVE_MESSAGE = "You have unsaved changes on this receipt. Leave anyway?";

export function installLeaveGuard(
  target: EventTarget,
  confirmLeave: (message: string) => boolean,
  message: string = LEAVE_MESSAGE,
): () => void {
  const onBeforeUnload = (e: Event) => e.preventDefault();
  // Capture phase on the window runs before React's root listener, so a
  // cancelled submit never reaches the form action.
  const onSubmit = (e: Event) => {
    if (confirmLeave(message)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  target.addEventListener("beforeunload", onBeforeUnload);
  target.addEventListener("submit", onSubmit, { capture: true });
  return () => {
    target.removeEventListener("beforeunload", onBeforeUnload);
    target.removeEventListener("submit", onSubmit, { capture: true });
  };
}
