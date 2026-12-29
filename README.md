# LendLoop

Borrow what you need. Lend what you don't. A fictional neighborhood tool-lending board with secure workflow automation. This is an **AI-assisted assessment starter** for review and adaptation, not a claim of independent authorship or a completed live deployment. No company code, customer data, or credentials were used.

## What is implemented
- Public availability list (only tool name and category); Clerk sign-in.
- Authenticated Convex board, category filter, tool listings and CRUD, lending requests for a date range, approvals, declines and return status.
- My listings, My requests, Incoming requests, and admin views. Admin can review all loans, remove any listing from the public board, and set Trusted Lender. Normal users cannot change someone else's records. The server decides identity, role, ownership and transitions; UI visibility is not authorization.
- Convex transactional outbox with versioned event IDs and bounded retry. Two n8n workflows: signed request/status webhook and scheduled overdue sweep, plus an error workflow. The notification is intentionally a **logged mock** in Convex activity. No real sender or email address is needed. The recipient is determined by the associated loan and lender/borrower role.
- HMAC-SHA256 signed envelopes (payload string + hex signature). Timestamp bounds limit replay window; event IDs make repeat writebacks harmless. Signatures are checked before payload is acted upon. Separate operation names prevent reuse for another endpoint.
- Automation activity displayed on each loan.

## Requirements
Node 22+ (verified environment: Node 24), npm, Docker Compose for self-hosted n8n (or n8n Cloud with equivalent secure secret handling). Clerk and Convex project accounts are needed for live authentication and backend.

## Run
1. `npm ci` (or `npm install` if no lock file).
2. Create a Clerk development app and Convex development project. Set Clerk JWT template/integration for Convex: application ID/audience `convex`, and use the Clerk issuer domain for the backend configuration. Follow [Convex/Clerk setup](https://docs.convex.dev/auth/clerk). Enable email/password or your desired Clerk provider.
3. Copy `.env.example` to `.env.local`, fill out the Clerk publishable/secret keys and Convex public URL. `npx convex dev` starts the dev backend and code generation; choose your own isolated development deployment. Set `CLERK_JWT_ISSUER_DOMAIN` on the Convex deployment using dashboard or `npx convex env set CLERK_JWT_ISSUER_DOMAIN https://your-clerk-issuer`. Set `AUTOMATION_SECRET` to a generated random 32+ character secret and `N8N_REQUEST_WEBHOOK_URL` to the active n8n webhook endpoint (steps below). Never commit these values.
4. `npm run dev` and visit http://localhost:3000. With no credentials the project intentionally displays configuration guidance instead of exposing an unauthenticated mock data system.
5. For an admin, set the backend `ADMIN_TOKEN_IDENTIFIER` to the designated Clerk identity's exact Convex tokenIdentifier (issuer + subject, see Convex identity docs) **before the first login/initialize**. Derive the token identifier from an authenticated test account's identity in development, or a reviewed administrative migration. Never grant admin via a browser-supplied role.

### n8n setup
- Copy `.env.n8n.example` to `.env.n8n`. Set a strong random encryption key, the same automation secret as Convex, and the deployment HTTP URL ending in `.convex.site` (NOT the .convex.cloud API URL).
- `docker compose --env-file .env.n8n up -d`. Open localhost:5678 and create the local owner account. The local Docker environment is single-admin only; do not share access to workflows or env values. For Cloud n8n, use encrypted credentials/secret manager rather than broadly allowing environment access.
- Import the three JSONs from `n8n/`. Configure the notification and reminder workflows to use the imported error workflow in Settings > Error Workflow. Select the production webhook URL on Signed request; activate both operational workflows. HTTP request nodes retry bounded transient failures; failures remain visible in executions and error workflow. The error workflow logs only execution/workflow IDs.
- Convex Cloud must be able to reach the webhook via HTTPS. Use an authorized n8n deployment with HTTPS or a temporary TLS test tunnel exposing the webhook (not the editor); do not publish the demo editor. For local Convex, use a reachable host address, e.g. host.docker.internal where appropriate. Set `N8N_REQUEST_WEBHOOK_URL` on Convex to the URL ending `/webhook/lendloop-request`. n8n's outgoing calls go to `/automation/overdue` and `/automation/ack` on the Convex HTTP base.
- n8n Code nodes need Node's built-in crypto and environment access; the compose config permits that in the isolated dev instance. No secret values are embedded in the workflow JSON. Check runtime node permissions if using Cloud.

## Architecture and privacy
`Browser → Clerk → Convex authenticated functions → Convex database/outbox → signed n8n workflow → signed idempotent acknowledgement`.
Public queries return only name and category. Signed-in users can see listings; only involved actors see requests, except admins with specific server-side privilege. Listing deletion is a soft delete to protect references; normal owners must resolve open requests/loans before removal; admins may hide a listing without deleting its loan history. Loan availability is based on active approved loans, dates are UTC calendar days and overlapping accepted bookings are rejected inside the approval transaction. Ownership and authorization come from Clerk identity rather than trusting a client-supplied user ID.
Outbound notification events include opaque loan and event IDs, status, and recipient role, never email, name, tool description or Clerk token. The mock notification is written to the associated loan's activity log by an atomic idempotent callback. The daily workflow returns only overdue candidates' IDs and role; repeat jobs reuse the per-loan/day reminder key. No real messages are sent. The n8n workflow can only request due reminders or acknowledge an existing event after signature validation.
The same secret is used for both directions in this demo with operation labels; production should use separate rotateable keys and audience checks. Clerk authentication gates browser queries/mutations independently of automation endpoints.

## Automated verification
`npm test`: signature, tamper/stale rejection, stable event identifiers, range overlaps, transition rules.
`npm run test:integration`: mock Convex API authorization, status changes, authenticated webhooks and idempotent reminder write-back.
`npm run typecheck` and `npm run build`: compiler and production build.
Run live smoke tests after configuring actual Clerk/Convex/n8n credentials:
1. Sign in as test users A and B; A lists a tool; a private browser only sees name/category; B requests a range; A approves it.
2. Verify B cannot edit A's listing, approve B's own request, or see an unrelated loan; admin sees all loans and toggles lender trust. Verify an overlapping request cannot be approved after first accepted.
3. Confirm notification activity for request and approval is delivered once. Run n8n webhook with bad signature (reject). Replay a valid callback with same event ID (duplicate acknowledgement, same activity entry). Simulate webhook failure, verify bounded retry/failure visibility.
4. Create a synthetic past-ended approved loan in the dev database for overdue testing; run the daily workflow twice, verify one delivery per loan/day and no further reminder after return. Delete these test records after confirming they are isolated.
5. Confirm error workflow execution on forced HTTP failure, then restore correct settings. Never expose credentials or PII in screenshots or logs.

## What I would change in production
See [PRODUCTION.md](PRODUCTION.md). This starter uses logged notification mocks rather than contacting real users, and has not been deployed to external accounts.
