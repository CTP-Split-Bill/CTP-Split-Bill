import { ApiError, getGroup } from "@project/domain";
import { SplitSummary } from "../../p/[token]/SplitSummary";
import { INVALID_LINK, type GuestProjection, toGuestView } from "../../p/[token]/guest-view";
import { ClaimPicker } from "./ClaimPicker";
import { type GroupRoster, toGroupRoster } from "./group-view";
import GroupError from "./error";

export async function GroupContent({ token }: { token: string }) {
  let data: Awaited<ReturnType<typeof getGroup>>;
  try {
    data = await getGroup(token);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return <h1 className="text-2xl font-semibold">{INVALID_LINK}</h1>;
    }
    // Never log the error: a query error can contain the token hash.
    return <GroupError />;
  }
  if (data.status === "FINALIZED") {
    // The same summary a finalized personal link shows; there is no holder.
    const view = toGuestView({ ...(data as unknown as GuestProjection), participantId: "", picksSubmittedAt: null });
    return <SplitSummary receipt={view} />;
  }
  const roster: GroupRoster = toGroupRoster(data as Parameters<typeof toGroupRoster>[0]);
  return <ClaimPicker key={token} token={token} initial={roster} />;
}
