// The group link: a guest says who they are and lands on their own pick page.
// Spec: docs/specs/receipts/group-page.md.
import type { Metadata } from "next";
import { Suspense } from "react";
import { GroupContent } from "./GroupContent";
import GroupLoading from "./loading";

export const dynamic = "force-dynamic";
// Generic on purpose: previews in a group chat name no merchant, person or amount.
export const metadata: Metadata = {
  title: "Split Bill",
  description: "Split Bill",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  openGraph: { title: "Split Bill", description: "Split Bill" },
  twitter: { card: "summary", title: "Split Bill", description: "Split Bill" },
};

export default async function GroupPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <Suspense fallback={<GroupLoading />}><GroupContent token={token} /></Suspense>;
}
