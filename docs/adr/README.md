# Architecture Decision Records

Every ADR captures one decision: context, chosen option, and known tradeoffs.
ADRs are immutable once accepted — to change a decision, write a new ADR
that supersedes the old one.

## Index

| # | Title | Status |
|---|---|---|
| 0001 | [Monorepo with pnpm workspaces + Turborepo](0001-monorepo-turbo.md) | Accepted |
| 0002 | [Subagent permission model — granular bash allowlist](0002-subagent-permission-model.md) | Accepted |
| 0003 | [Dev identity stub with env-flagged production guard](0003-dev-identity-stub.md) | Accepted |
| 0004 | [Prisma as ORM](0004-prisma-orm.md) | Accepted |
| 0005 | [PGlite for tests, three-door client](0005-pglite-tests.md) | Accepted |
| 0006 | [Bytes in blob storage, name in DB](0006-blob-storage.md) | Accepted |
| 0007 | [Postgres LISTEN/NOTIFY for live SSE](0007-pg-notify-sse.md) | Accepted |
| 0008 | [Azurite seam for local Azure dev](0008-azurite-seam.md) | Accepted |
| 0009 | [Validation + queries live in a web-only domain package](0009-domain-web-only.md) | Accepted |
| 0010 | [Reviewer-agent lifecycle and authority](0010-reviewer-agent-lifecycle.md) | Accepted |
| 0011 | [Ideation pipeline + @research subagent](0011-ideation-pipeline.md) | Accepted |
| 0012 | [Public share link as the one unscoped read](0012-public-share-link.md) | Superseded by 0015 |
| 0013 | [Presentational components](0013-presentational-components.md) | Superseded by 0016 |
| 0014 | [Receipt-owned domain](0014-receipt-owned-domain.md) | Accepted |
| 0015 | [Per-participant guest links: pick, then read the split](0015-guest-pick-links.md) | Accepted |
| 0016 | [shadcn/ui as the interactive primitive layer](0016-shadcn-ui-primitives.md) | Accepted |
| 0017 | [Group link with claimed names, and an owner switch between picking and editing](0017-group-pick-link.md) | Accepted |
| 0018 | [The organizer on the roster, polling for picks, and one URL per receipt step](0018-organizer-row-polling-and-receipt-steps.md) | Accepted |
| 0019 | [Owners can restore their soft-deleted receipts](0019-owner-receipt-restoration.md) | Accepted |
| 0020 | [Receipt photos may be sent to the configured vision API for parsing](0020-external-vision-receipt-processing.md) | Proposed |
| 0020 | [The organizer can add people while picking is open, and People joins Picks](0020-add-people-while-picking.md) | Proposed |
| 0021 | [The group link is stored encrypted so the organizer can show it again](0021-redisplayable-group-link.md) | Proposed |
