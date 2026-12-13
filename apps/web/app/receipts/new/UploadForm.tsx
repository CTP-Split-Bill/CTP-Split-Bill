"use client";
// Start a receipt: Scan a receipt (camera, with Take photo / Upload photo on
// touch devices) or Enter by hand. A chosen photo shows a preview to confirm,
// then is shrunk and uploaded. Specs: docs/specs/receipts/upload-screen.md and
// docs/specs/receipts/manual-entry.md.
import { Camera, PencilLine } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { loginPath } from "../../lib/page-access";
import { shrinkPhoto } from "./shrink-photo";
import { ACCEPT_ATTR, MESSAGES, initialUploadState, uploadOutcome, uploadReducer } from "./upload";

const SOURCES_ID = "photo-sources";

export function UploadForm() {
  const router = useRouter();
  const [state, dispatch] = useReducer(uploadReducer, initialUploadState);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const libraryInput = useRef<HTMLInputElement>(null);
  const takePhotoButton = useRef<HTMLButtonElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  const file = state.phase === "choose" ? null : state.file;
  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  const error = state.error ?? manualError;
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  useEffect(() => { if (sourcesOpen) takePhotoButton.current?.focus(); }, [sourcesOpen]);

  function onChosen(event: React.ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (chosen) {
      setManualError(null);
      setSourcesOpen(false);
      dispatch({ type: "chose", file: chosen });
    }
  }

  // Touch devices choose between the camera and the library; elsewhere there
  // is no camera to offer, so the file picker opens directly.
  function onScanPressed() {
    if (window.matchMedia("(pointer: coarse)").matches) setSourcesOpen((open) => !open);
    else libraryInput.current?.click();
  }

  async function enterByHand() {
    setCreating(true);
    setManualError(null);
    let res: Response;
    try {
      res = await fetch("/api/receipts", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
      });
    } catch {
      setCreating(false);
      setManualError(MESSAGES.network);
      return;
    }
    const outcome = uploadOutcome(res.status, await res.json().catch(() => null), "manual");
    if (outcome.kind === "created") {
      router.push(`/receipts/${encodeURIComponent(outcome.receiptId)}/items`);
      return;
    }
    setCreating(false);
    if (outcome.kind === "login") window.location.assign(loginPath("/receipts/new"));
    else setManualError(outcome.message);
  }

  async function scan() {
    if (!file) return;
    dispatch({ type: "preparing" });
    const photo = await shrinkPhoto(file);
    if (!photo) {
      dispatch({ type: "failed", error: MESSAGES.tooLarge });
      return;
    }
    dispatch({ type: "uploading" });
    const body = new FormData();
    body.append("file", photo);
    let res: Response;
    try {
      res = await fetch("/api/receipts", { method: "POST", body });
    } catch {
      dispatch({ type: "failed", error: MESSAGES.network });
      return;
    }
    const outcome = uploadOutcome(res.status, await res.json().catch(() => null));
    if (outcome.kind === "created") router.push(`/receipts/${encodeURIComponent(outcome.receiptId)}/scan`);
    else if (outcome.kind === "login") window.location.assign(loginPath("/receipts/new"));
    else dispatch({ type: "failed", error: outcome.message });
  }

  const busy = state.phase === "preparing" || state.phase === "uploading";

  return (
    <div className="space-y-4">
      {error && (
        <p ref={errorRef} tabIndex={-1} role="alert" className="rounded-md border border-destructive p-3 text-destructive">
          {error}
        </p>
      )}

      {state.phase === "choose" ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Button
              type="button"
              className="h-auto min-h-24 flex-col gap-2 py-4 text-base [&_svg:not([class*='size-'])]:size-8"
              aria-expanded={sourcesOpen}
              aria-controls={SOURCES_ID}
              onClick={onScanPressed}
              disabled={creating}
            >
              <Camera aria-hidden="true" />
              Scan a receipt
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-24 flex-col gap-2 py-4 text-base [&_svg:not([class*='size-'])]:size-8"
              onClick={enterByHand}
              disabled={creating}
            >
              <PencilLine aria-hidden="true" />
              {creating ? "Creating…" : "Enter by hand"}
            </Button>
          </div>
          {sourcesOpen && (
            <div id={SOURCES_ID} role="group" aria-label="Photo source" className="flex flex-wrap gap-3">
              <Button ref={takePhotoButton} type="button" className="min-h-11 flex-1" onClick={() => cameraInput.current?.click()} disabled={creating}>
                Take photo
              </Button>
              <Button type="button" variant="outline" className="min-h-11 flex-1" onClick={() => libraryInput.current?.click()} disabled={creating}>
                Upload photo
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {previewUrl && (
            // Object URLs aren't optimizable by next/image; a plain img is the preview.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt="Receipt photo preview"
              className="mx-auto max-h-[60vh] w-full rounded-card border border-line bg-surface object-contain"
            />
          )}
          <div className="flex flex-wrap gap-3">
            <Button type="button" className="min-h-11" onClick={scan} disabled={busy}>
              {state.phase === "preparing" ? "Preparing photo…" : state.phase === "uploading" ? "Uploading…" : "Scan this receipt"}
            </Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => dispatch({ type: "chooseAgain" })} disabled={busy}>
              Choose a different photo
            </Button>
          </div>
        </div>
      )}

      <input ref={cameraInput} type="file" accept={ACCEPT_ATTR} capture="environment" className="hidden" tabIndex={-1} aria-hidden="true" onChange={onChosen} data-input="camera" />
      <input ref={libraryInput} type="file" accept={ACCEPT_ATTR} className="hidden" tabIndex={-1} aria-hidden="true" onChange={onChosen} data-input="library" />
    </div>
  );
}
