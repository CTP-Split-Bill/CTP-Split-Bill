"use client";
// The add sheet and a person's sheet on the Assign step: name and contact
// fields, pick-link actions and Remove.
// Spec: docs/specs/bills/split-screen.md, "Adding people" and "A person's sheet".
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "../../../components/ui/button";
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { mailtoHref, pickLinkMessage, smsHref } from "../../../lib/pick-link-share";
import type { RosterEntry } from "./picks-form";
import { type FieldErrors, contactSummary, fieldErrors, hasErrors } from "./roster";

const NETWORK_ERROR = "Couldn't reach the server. Check your connection and try again.";

async function errorMessage(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return body?.error?.message ?? "Something went wrong. Try again in a moment.";
}

type Fields = { name: string; phone: string; email: string };

// Name, Phone and Email with visible labels; phone and email are checked on
// blur with the API's own rules.
export function PersonFields({
  idPrefix,
  value,
  placeholder,
  errors,
  onChange,
  onBlur,
  disabled = false,
}: {
  idPrefix: string;
  value: Fields;
  placeholder: string;
  errors: FieldErrors;
  onChange: (patch: Partial<Fields>) => void;
  onBlur: (field: "phone" | "email") => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-name`}>Name</Label>
        <Input
          id={`${idPrefix}-name`}
          className="min-h-11 text-base"
          autoComplete="off"
          placeholder={placeholder}
          maxLength={50}
          value={value.name}
          disabled={disabled}
          onChange={(e) => onChange({ name: e.target.value })}
        />
      </div>
      {(["phone", "email"] as const).map((field) => (
        <div key={field} className="space-y-1">
          <Label htmlFor={`${idPrefix}-${field}`}>{field === "phone" ? "Phone" : "Email"}</Label>
          <Input
            id={`${idPrefix}-${field}`}
            className="min-h-11 text-base"
            type={field === "phone" ? "tel" : "email"}
            autoComplete="off"
            inputMode={field === "phone" ? "tel" : "email"}
            value={value[field]}
            disabled={disabled}
            aria-invalid={errors[field] !== undefined}
            aria-describedby={errors[field] ? `${idPrefix}-${field}-error` : undefined}
            onChange={(e) => onChange({ [field]: e.target.value })}
            onBlur={() => onBlur(field)}
          />
          {errors[field] && (
            <p id={`${idPrefix}-${field}-error`} className="text-sm text-destructive">
              {errors[field]}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

function useFields(initial: Fields) {
  const [value, setValue] = useState(initial);
  const [shown, setShown] = useState<FieldErrors>({});
  const check = (field: "phone" | "email") => setShown((s) => ({ ...s, [field]: fieldErrors(value)[field] }));
  const checkAll = () => {
    const errors = fieldErrors(value);
    setShown(errors);
    return !hasErrors(errors);
  };
  return { value, setValue, shown, check, checkAll };
}

// ---- Add ----

export function AddPersonDialog({
  open,
  onOpenChange,
  placeholder,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  placeholder: string;
  // Resolves to an error message, or null once the person is saved.
  onAdd: (fields: Fields) => Promise<string | null>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Keyed on open, so each add starts blank. */}
        {open && <AddPersonForm placeholder={placeholder} onAdd={onAdd} />}
      </DialogContent>
    </Dialog>
  );
}

export function AddPersonForm({
  placeholder,
  onAdd,
}: {
  placeholder: string;
  onAdd: (fields: Fields) => Promise<string | null>;
}) {
  const fields = useFields({ name: "", phone: "", email: "" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending || !fields.checkAll()) return;
    setPending(true);
    setError(null);
    try {
      setError(await onAdd(fields.value));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Add person</DialogTitle>
        <DialogDescription>A phone or email is only needed to send them their own link.</DialogDescription>
      </DialogHeader>
      <PersonFields
        idPrefix="add-person"
        value={fields.value}
        placeholder={placeholder}
        errors={fields.shown}
        disabled={pending}
        onChange={(patch) => fields.setValue((v) => ({ ...v, ...patch }))}
        onBlur={fields.check}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="submit" className="min-h-11" disabled={pending}>
          {pending ? "Adding…" : "Add"}
        </Button>
      </DialogFooter>
    </form>
  );
}

// ---- A person ----

export type SheetPerson = {
  id: string;
  label: string; // "You" for the organizer
  entry: RosterEntry;
  isOrganizer: boolean;
  hasPickLink: boolean;
  placeholder: string;
};

export function PersonDialog({
  person,
  onOpenChange,
  ...rest
}: {
  person: SheetPerson | null;
  onOpenChange: (open: boolean) => void;
} & Omit<Parameters<typeof PersonDetails>[0], "person">) {
  return (
    <Dialog open={person !== null} onOpenChange={onOpenChange}>
      <DialogContent>{person && <PersonDetails key={person.id} person={person} {...rest} />}</DialogContent>
    </Dialog>
  );
}

export function PersonDetails({
  person,
  receiptId,
  merchantName,
  editing,
  lockedNote,
  onEdit,
  onRemove,
  onLinkChange,
}: {
  person: SheetPerson;
  receiptId: string;
  merchantName: string | null;
  // Paused and not finalized: edits and removal go into the draft.
  editing: boolean;
  // Why edits are off ("Pause picking to edit or remove Sam."), or null.
  lockedNote: string | null;
  onEdit: (entry: RosterEntry) => void;
  onRemove: () => void;
  onLinkChange: (hasPickLink: boolean) => void;
}) {
  const [editingFields, setEditingFields] = useState(false);
  const fields = useFields({ name: person.entry.name, phone: person.entry.phone, email: person.entry.email });
  const [confirmRemove, setConfirmRemove] = useState(false);

  function done() {
    if (!fields.checkAll()) return;
    onEdit({ id: person.id, ...fields.value });
    setEditingFields(false);
  }

  return (
    <div className="space-y-4">
      <DialogHeader>
        <DialogTitle className="break-words">{person.label}</DialogTitle>
        <DialogDescription>
          {contactSummary(person.entry)}
          {!person.isOrganizer && <> · {person.hasPickLink ? "Claimed" : "No link"}</>}
        </DialogDescription>
      </DialogHeader>

      {editingFields ? (
        <div className="space-y-3">
          <PersonFields
            idPrefix={`person-${person.id}`}
            value={fields.value}
            placeholder={person.placeholder}
            errors={fields.shown}
            onChange={(patch) => fields.setValue((v) => ({ ...v, ...patch }))}
            onBlur={fields.check}
          />
          <Button type="button" className="min-h-11" onClick={done}>
            Done
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="min-h-11" disabled={!editing} onClick={() => setEditingFields(true)}>
            Edit
          </Button>
          {!person.isOrganizer && (
            <Button type="button" variant="outline" className="min-h-11 text-destructive" disabled={!editing} onClick={() => setConfirmRemove(true)}>
              Remove
            </Button>
          )}
        </div>
      )}
      {lockedNote && <p className="text-sm text-ink-muted">{lockedNote}</p>}

      {!person.isOrganizer && (
        <LinkActions
          person={person}
          receiptId={receiptId}
          merchantName={merchantName}
          onLinkChange={onLinkChange}
        />
      )}

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {person.label}?</AlertDialogTitle>
            <AlertDialogDescription>
              They come off every item they had.
              {person.hasPickLink && " Their link will stop working once you save."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction className="min-h-11" onClick={onRemove}>
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

type LinkConfirm = "rotate" | "release" | null;

// Create, rotate or release a personal link. None of these change the
// revision, so they work in both modes and never stale a draft.
export function LinkActions({
  person,
  receiptId,
  merchantName,
  onLinkChange,
}: {
  person: Pick<SheetPerson, "id" | "label" | "entry" | "hasPickLink">;
  receiptId: string;
  merchantName: string | null;
  onLinkChange: (hasPickLink: boolean) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<LinkConfirm>(null);
  const path = `/api/receipts/${encodeURIComponent(receiptId)}/participants/${encodeURIComponent(person.id)}/pick-link`;
  const fieldId = `link-${person.id}`;

  async function request(method: "POST" | "DELETE") {
    setPending(true);
    setError(null);
    try {
      const res = await fetch(path, { method, cache: "no-store" });
      if (!res.ok) {
        setError(await errorMessage(res));
        return;
      }
      if (method === "POST") {
        setUrl(((await res.json()) as { url: string }).url);
        onLinkChange(true);
      } else {
        setUrl(null);
        onLinkChange(false);
        toast.success(`${person.label}'s name can be claimed again`);
      }
    } catch {
      setError(NETWORK_ERROR);
    } finally {
      setPending(false);
    }
  }

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copied");
    } catch {
      const field = document.getElementById(fieldId) as HTMLInputElement | null;
      field?.focus();
      field?.select();
      toast.error("Couldn't copy. The link is selected so you can copy it yourself.");
    }
  }

  const phone = person.entry.phone.trim();
  const email = person.entry.email.trim();
  return (
    <div className="space-y-2 border-t border-line pt-4">
      <p className="text-sm font-medium">Their own link</p>
      {url ? (
        <div className="space-y-2 rounded-md bg-muted p-3">
          <Label htmlFor={fieldId}>Pick link</Label>
          <Input id={fieldId} className="min-h-11 bg-background text-base" readOnly value={url} onFocus={(e) => e.target.select()} />
          <p className="text-sm text-ink-muted">Shown once; sending again makes a new link.</p>
          <div className="flex flex-wrap gap-2">
            {phone && (
              <Button asChild variant="outline" className="min-h-11">
                <a href={smsHref(phone, pickLinkMessage(url, merchantName))}>Text</a>
              </Button>
            )}
            {email && (
              <Button asChild variant="outline" className="min-h-11">
                <a href={mailtoHref(email, pickLinkMessage(url, merchantName))}>Email</a>
              </Button>
            )}
            <Button type="button" variant="outline" className="min-h-11" onClick={() => copy(url)}>
              Copy link
            </Button>
          </div>
        </div>
      ) : person.hasPickLink ? (
        <>
          <p className="text-sm text-ink-muted">If they can&apos;t get back in, send them a new link.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => setConfirm("rotate")}>
              Send new link
            </Button>
            <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => setConfirm("release")}>
              Release name
            </Button>
          </div>
        </>
      ) : (
        <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => void request("POST")}>
          {pending ? "Making link…" : "Create link"}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "release" ? `Release ${person.label}'s name?` : "Send a new link?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "release"
                ? "Their link stops working and the name can be claimed again from the group link. Their picks stay."
                : "The link they have now will stop working."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction className="min-h-11" onClick={() => void request(confirm === "release" ? "DELETE" : "POST")}>
              {confirm === "release" ? "Release name" : "Send new link"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
