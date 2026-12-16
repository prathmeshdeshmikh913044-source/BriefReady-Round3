# Verification guide

Run `npm test` and `npm run evaluate` from the extracted folder with Node 24. Tests use temporary data. See BriefReady-Bug-Fix-Report.md for coverage.

## Browser checks before deployment

1. Start the server with `npm start`. Use two separate browser profiles. Create a freelancer and a client. Save a freelancer professional title and skills under Complete profile to appear in search.
2. Search as the client, start a chat and send a request. Counter from the freelancer account. Accept on the client side. Check that both project pages show the accepted price and open the same scope.
3. Publish questions and attach a sample file. Submit the answers. Send a version and approve it in the client view. Revise and send again. Check v2 and the approved v1 download separately.
4. Confirm milestones, record payment status only on test data, mark complete on both sides, submit a review and reply. Check dashboard and earnings with the same date range.
5. Check 320, 375, 390, 430, 768, 1024, 1366 and 1920 pixel widths. Check navigation, long messages, keyboard focus, theme, dialogs, print preview, TXT, Markdown, JSON and clipboard permissions.
6. To check external integrations, configure the optional variables described in README.md in a separate test deployment.
