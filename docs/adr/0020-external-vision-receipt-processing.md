# ADR-0020: Receipt photos may be sent to the configured vision API for parsing

## Status

Accepted

## Context

Receipt photos are needed by the vision model to identify item names and prices.
The local OCR fallback has limited accuracy on real restaurant photos, while the
configured OpenAI-compatible vision API can return structured receipt data.
Sending an image to that API means the image leaves the application's hosting
environment and is processed by the configured API provider.

## Decision

- The organizer's stored receipt image may be sent from the server to the
  vision API configured by `CLASSROOM_AI_URL` when parsing is requested.
- The image is sent only for that parsing request. The application does not
  send it to a separate OCR provider; OCR remains local as the fallback.
- API credentials remain server-side. The application does not include the
  image bytes or credentials in client responses or logs.
- The vision result is an unverified draft. The organizer must review and
  confirm extracted fields before the receipt can be finalized.
- Deployments configure the vision endpoint and are responsible for ensuring
  its provider and handling terms are appropriate for receipt images.

## Consequences

- Vision parsing can identify items from photos that local OCR cannot read.
- Receipt images are processed outside the application's hosting environment
  by the configured provider; users and operators should account for that
  data flow when choosing a provider and configuring the endpoint.
- Local OCR remains available when the vision API is unavailable or returns
  unusable data, without sending the image to another external service.
- Changing the external processing boundary or adding another provider requires
  revisiting this decision.

## See also

- `docs/specs/receipts/parse.md` — parsing flow and operational behavior.
- `packages/services/src/vision.ts` — server-side vision API adapter.
