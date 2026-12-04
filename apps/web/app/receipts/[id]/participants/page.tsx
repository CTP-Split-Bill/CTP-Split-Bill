// People joined Picks as the Assign step; links made before that land there.
// Spec: docs/specs/receipts/flow.md, "Routes".
import { permanentRedirect } from "next/navigation";
import { stepPath } from "../step-guard";

export default async function ParticipantsRedirect({ params }: { params: Promise<{ id: string }> }) {
  permanentRedirect(stepPath((await params).id, "assign"));
}
