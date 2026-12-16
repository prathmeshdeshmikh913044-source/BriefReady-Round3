# BriefReady · Round 3

## Run locally

Install Node.js 24. From this directory, run:

    npm start

Open http://localhost:3000. Use **Explore as guest** for the sample workspace and the **Demo workspace** menu to switch roles or reset the sample. To send a real client link, create a freelancer account, run or edit a brief, publish its version, and use **Copy Client Link**. Open it in a private window to answer questions, request changes, compare versions, approve the published version, and download the approved scope.

## Services and persistence

Run the Node server on a host with a persistent disk and configure BRIEFREADY_DB to an absolute path on it, such as /data/briefready.sqlite. Run one service instance. The Public URL and client links require HTTPS on a deployed host. Localhost uses a separate database.

Copy .env.example to .env for optional integrations. GEMINI_API_KEY and GEMINI_MODEL enable assisted clarification questions with a bounded request. Exact quotes, classifications, and contradiction flags come from the deterministic audit, including when the provider is slow or unavailable. If enabled, submitted client messages are sent to the configured analysis provider. The reset-email service requires RESEND_API_KEY, RESET_FROM and PUBLIC_URL. Email/password signup, per-account profiles and capability links work locally. Google sign-in is optional. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, and register PUBLIC_URL followed by /api/auth/google/callback as the callback URL. Email/password accounts validate the address format. Signed-in accounts use the SQLite marketplace. Save a professional title under Complete profile to appear in client search. The demo workspace stays local. Mark Paid only records payment status. Enable long-lived event streams without proxy buffering for live notifications.

The client link grants access to the brief and lets recipients answer or approve it. Share it only with intended reviewers. Reference-file links are random download links. Auth credentials stay server-side and reset links expire after 30 minutes.

## Round 3 workflows

- **Evidence and contradiction audit** finds relevant passages, highlights them with Show source, and flags possible conflicts in budgets, dates and online payment requirements. Staff should check context where a draft includes multiple deadlines or amounts.
- **Versioned client sign-off** publishes a snapshot, preserves earlier versions, shows changes between releases, and exports the approved snapshot. Shared writes use revision checks. A stale reviewer can reopen the link for the latest revision.
- **Measured analysis quality** runs with npm run evaluate. The suite measures exact source support, expected classification, conflict detection and local processing time across labelled examples. It is a regression suite with synthetic fixtures. Its timing represents local processing, before a browser round trip.

Run npm test for backend integration and npm run evaluate for labelled cases.

## Roadmap

Add email ownership verification, named reviewer invitations and revocable links. Expand the benchmark with separately labelled bilingual cases and add multi-milestone, range and negation handling. Consider pagination and normalized tables for higher traffic.

## Static files and deployment

`server.js` serves only the whitelisted files in `public/`: `index.html`, `animations.js`, `enhance.js`, `utilities.css`, `gsap.min.js`, `ScrollTrigger.min.js`, `audit.js`. If you add another file to `public/`, add it to the whitelist in `server.js` too. Responses are gzip-compressed and use ETags, so repeat visits load fast. Requires Node 24 (`node:sqlite`) and a host with a persistent disk for the database.
