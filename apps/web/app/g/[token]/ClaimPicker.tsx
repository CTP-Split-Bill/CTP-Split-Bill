"use client";
// A guest picks their name from the group roster, confirms it, and is sent to
// their own pick page. Spec: docs/specs/receipts/group-page.md.
import { useCallback, useEffect, useRef, useState } from "react";
import { PersonAvatar } from "../../components/PersonAvatar";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../../components/ui/alert-dialog";
import { Button } from "../../components/ui/button";
import { INVALID_LINK } from "../../p/[token]/guest-view";
import { type SavedClaim, forgetClaim, readClaim, saveClaim, usableClaim } from "./claim-store";
import { type GroupPerson, type GroupProjection, type GroupRoster, claimOutcome, toGroupRoster } from "./group-view";

const NETWORK_ERROR = "Couldn't reach the server. Check your connection and try again.";

type Problem = { kind: "invalid" } | { kind: "taken"; name: string } | { kind: "network" } | null;

export function ClaimPicker({ token, initial }: { token: string; initial: GroupRoster }) {
  const [roster, setRoster] = useState(initial);
  const [saved, setSaved] = useState<SavedClaim | null>(null);
  const [confirming, setConfirming] = useState<GroupPerson | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  const returnFocus = useRef<string | null>(null);
  const api = `/api/groups/${encodeURIComponent(token)}`;

  // Read what this browser kept, and drop it if that name was released.
  useEffect(() => {
    const claim = usableClaim(readClaim(window.localStorage, token), roster.people);
    if (!claim) forgetClaim(window.localStorage, token);
    setSaved(claim);
  }, [token, roster.people]);

  const refresh = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch(api, { cache: "no-store" });
      if (res.status === 404) {
        setProblem({ kind: "invalid" });
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as GroupProjection;
      // Finalized while open: the server page renders the summary.
      if (data.status === "FINALIZED") {
        window.location.reload();
        return;
      }
      setRoster(toGroupRoster(data));
    } catch {
      // Keep what is shown; Check again retries.
    } finally {
      setChecking(false);
    }
  }, [api]);

  // A name the organizer adds shows up when the guest comes back to the tab.
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  async function claim(person: GroupPerson) {
    setClaiming(true);
    setProblem(null);
    try {
      const res = await fetch(`${api}/claim`, {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participantId: person.id }),
      });
      const outcome = claimOutcome(res.status, await res.json().catch(() => null));
      if (outcome.kind === "claimed") {
        saveClaim(window.localStorage, token, { participantId: person.id, url: outcome.url });
        window.location.replace(outcome.url);
        return;
      }
      setConfirming(null);
      if (outcome.kind === "invalid") {
        setProblem({ kind: "invalid" });
        return;
      }
      // Finalized while open: the server page renders the summary.
      if (outcome.kind === "finalized") {
        window.location.reload();
        return;
      }
      if (outcome.kind === "taken") setProblem({ kind: "taken", name: person.name });
      await refresh();
    } catch {
      setProblem({ kind: "network" });
    } finally {
      setClaiming(false);
    }
  }

  if (problem?.kind === "invalid") return <h1 className="text-2xl font-semibold">{INVALID_LINK}</h1>;

  const continueAs = saved ? roster.people.find((p) => p.id === saved.participantId) : undefined;
  return (
    <section aria-labelledby="group-heading" className="space-y-6">
      <div className="space-y-1">
        <h1 id="group-heading" className="text-2xl font-semibold break-words">{roster.heading}</h1>
        {roster.date && <p className="text-ink-muted">{roster.date}</p>}
      </div>

      {saved && continueAs && <ContinueAs url={saved.url} name={continueAs.name} />}

      {problem?.kind === "taken" && <TakenNotice name={problem.name} />}

      {roster.people.length === 0 ? (
        <p className="text-ink-muted">No names here yet.</p>
      ) : (
        <ul className="space-y-2">
          {roster.people.map((person) => (
            <li key={person.id}>
              <NameRow
                person={person}
                disabled={claiming}
                onPick={() => {
                  returnFocus.current = person.id;
                  setProblem(null);
                  setConfirming(person);
                }}
              />
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-2">
        <p className="text-ink-muted">Not on the list? Ask the organizer to add you.</p>
        <Button type="button" variant="outline" className="min-h-11" disabled={checking} onClick={() => void refresh()}>
          {checking ? "Checking…" : "Check again"}
        </Button>
      </div>

      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && !claiming && setConfirming(null)}>
        <AlertDialogContent
          onCloseAutoFocus={(e) => {
            // Back returns focus to the name that was tapped.
            const id = returnFocus.current;
            if (!id) return;
            e.preventDefault();
            document.getElementById(`name-${id}`)?.focus();
          }}
        >
          <ConfirmClaim
            name={confirming?.name ?? ""}
            claiming={claiming}
            networkError={problem?.kind === "network"}
            onConfirm={() => confirming && void claim(confirming)}
          />
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

export function ContinueAs({ url, name }: { url: string; name: string }) {
  return (
    <Button asChild className="min-h-11 w-full">
      <a href={url}>Continue as {name}</a>
    </Button>
  );
}

export function TakenNotice({ name }: { name: string }) {
  return (
    <p role="alert" className="rounded-md border border-warning bg-surface p-3">
      Someone already picked {name}. If that&apos;s you, ask the organizer for a new link.
    </p>
  );
}

// The "Are you Maya?" dialog's body; it lives inside an AlertDialog.
export function ConfirmClaim({
  name,
  claiming,
  networkError,
  onConfirm,
}: {
  name: string;
  claiming: boolean;
  networkError: boolean;
  onConfirm: () => void;
}) {
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Are you {name}?</AlertDialogTitle>
        <AlertDialogDescription>You&apos;ll pick the items you had next.</AlertDialogDescription>
      </AlertDialogHeader>
      {networkError && <p role="alert" className="text-sm text-destructive">{NETWORK_ERROR}</p>}
      <AlertDialogFooter>
        <AlertDialogCancel className="min-h-11" disabled={claiming}>Back</AlertDialogCancel>
        <AlertDialogAction
          className="min-h-11"
          disabled={claiming}
          onClick={(e) => {
            // Stay open until the claim answers.
            e.preventDefault();
            onConfirm();
          }}
        >
          {claiming ? "Joining…" : networkError ? "Try again" : "Yes, that's me"}
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  );
}

export function NameRow({ person, disabled, onPick }: { person: GroupPerson; disabled: boolean; onPick: () => void }) {
  const body = (
    <>
      <PersonAvatar initial={person.initial} color={person.color} size="lg" />
      <span className="min-w-0 flex-1 text-left font-medium break-words">{person.name}</span>
      {person.claimed && <span className="shrink-0 text-sm text-ink-muted">Taken</span>}
    </>
  );
  const frame = "flex min-h-11 w-full items-center gap-3 rounded-card border border-line bg-surface px-4 py-3";
  if (person.claimed) {
    return (
      <div className={`${frame} opacity-70`}>
        {body}
      </div>
    );
  }
  return (
    <button
      id={`name-${person.id}`}
      type="button"
      disabled={disabled}
      onClick={onPick}
      className={`${frame} cursor-pointer outline-none hover:border-ink-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60`}
    >
      {body}
    </button>
  );
}
