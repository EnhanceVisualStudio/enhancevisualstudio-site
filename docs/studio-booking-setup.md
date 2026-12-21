# EVS studio rentals

Studio space uses /studio-rental and /api/studio/*. Photography inquiries continue through /api/inquiry. The EVS Pages service binding forwards both routes to the private inquiry Worker. Rental records and slots live in separate D1 databases for preview and production.

## Owner workflow

1. Sign in to the EVS Cloudflare account with Wrangler. In the repository run `node tools/manage-rentals.mjs production`. For tests use `preview`. The list includes holds even if the notification failed.
2. Match the reference, date and amount to the studio email and the settled payment in MAJORITY for Raheim Romario D. Select the row. Type RECEIVED followed by the exact dollar amount only after verifying the full transfer. A screenshot, redirect or click proves nothing.
3. To release an unpaid hold, verify no transfer was received or is in progress, coordinate with the renter and choose CANCEL UNPAID. The database releases those slots in the same operation. The tool cannot cancel a confirmed booking or issue a refund.
4. Email the renter directly from the studio mailbox about confirmation and access or any change. The existing email binding sends only to the studio. Pending holds remain until reviewed.

Alternatively use Cloudflare → D1 → evs-studio-rentals → Console. Check the exact reference and amount first. Replace placeholders. Execute only the intended action.

```sql
SELECT id,day,start_minute,duration,amount_cents,status FROM studio_reservations WHERE status='pending' ORDER BY day,start_minute;
-- After verifying MAJORITY receipt, enter the actual number of cents.
UPDATE studio_reservations SET status='confirmed' WHERE id='EXACT_REFERENCE' AND status='pending' AND amount_cents=VERIFIED_CENTS RETURNING id,status;
-- Only for an unpaid hold
UPDATE studio_reservations SET status='cancelled' WHERE id='EXACT_REFERENCE' AND status='pending' RETURNING id,status;
```

## Blocking time

Use the bookenhancevisualstudio@gmail.com calendar. Create an event and set visibility of availability to Busy. One-time, recurring and all-day blocks are included by Google FreeBusy. Marking an event Free stops it blocking rentals. Do not add cleanup to these events. The site adds 30 minutes on either side. D1 separately blocks rentals and holds. Google changes do not cancel existing holds or confirmed reservations. Check the reservation list before adding a closure. This integration does not write Google events.

## Configuration

- Only use the EVS Google Cloud project with Calendar API enabled and a dedicated service account with no project roles. Share only the target calendar with that account using See only free/busy. Keep public access disabled. Use the calendar.events.freebusy scope only.
- Store service-account JSON in GOOGLE_CALENDAR_SERVICE_ACCOUNT as a private Worker secret per environment. Never put keys under the repository, in build output, browser code or logs. Maintain BOOKING_FROM and existing email and limiter bindings. Rotate credentials by replacing the secret, verifying both environments and retiring the prior key.
- Verify repository, branch, origin allowlist, D1 IDs, Pages INQUIRY_WORKER and secret names before release. Initialize each empty database using worker/studio-schema.sql. Preview uses STUDIO_PREVIEW=true, suppressing real payment links and rental notifications. Missing Google access disables bookings. Production stays disabled until the authorized release.
- Rate, hours, 90-day window and half-hour increments are defined in assets/studio-schedule.mjs. The database constrains prices and slot uniqueness. Adjust schema and tests together if pricing changes.
- Run python3 -B tools/build_site.py, node tests/studio-rental.mjs and node tests/inquiry.mjs. Run node tools/preview_studio.mjs for an isolated localhost demo on port 8000, then node tests/studio-rental-browser.cjs, node tests/studio.cjs and node tests/forms.cjs. The portable preview from tools/build_studio_preview.py also uses simulated availability.
