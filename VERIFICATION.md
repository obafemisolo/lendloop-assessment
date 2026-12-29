# Verification (December 29, 2026)
Environment: Node v24.24.0 / npm 11.21.3.
- `npm test`: PASS, six tests. Includes signed payload validation/tampering/staleness, domain date and status transitions, deterministic event keys, and executing exported n8n Code-node scripts to verify interoperable signatures in both flows.
- `npm run test:integration`: PASS, one Convex mock-runtime integration scenario exercising actual mutations/queries/HTTP action: access controls, loan lifecycle, invalid signature, valid callback, replay without duplicate, overdue repeat and return.
- `npm run typecheck`: PASS.
- `NEXT_TELEMETRY_DISABLED=1 npm run build`: PASS, Next.js 16.5.3 production build with credential-free setup page.
- Workflow JSON parsed and embedded Code-node scripts tested. Docker/n8n engine not installed on the assessment machine; actual n8n import, schedule, HTTP Request nodes, live Clerk login, Convex deployment, and connected browser E2E require the applicant's development accounts and are not verified. Live smoke-test instructions are in the README.
- No real credentials or user/customer data were used. Use fresh development credentials and disclose AI assistance as required by the listing; review all code and be ready to explain and demonstrate it.
