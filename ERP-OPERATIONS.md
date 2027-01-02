# ERP workflow guide · local review

## What's available

The existing farm workspace, login, report history, audit, drafts, workbooks and transaction API remain in use. No new route, role, table or database migration is required. The initial spreadsheet improvements were released in 826cb05. The following workflow changes are local.

1. As Administrator, open Administration → Settings → Master data. Manage named choices, deactivate obsolete names and set optional product rates. Save changes before navigating away. Retiring a name prevents new use and keeps existing history. A replacement name does not relabel posted transactions. Customer, supplier, room and batch links go to their existing registers. Purchase lines can use an active percentage from the tax list. No statutory liability is calculated.
2. In Daily Sales select the batch with room, then confirm the harvest flush, product, party and actual kg. Apply a previous or default rate only after checking it. Enter the primary box count and describe additional components using a plus sign and count. A trailing P is plastic. PB is counted separately with no inferred kg conversion. A question mark means the packing count needs review. Sales, Excel and PDF totals share this logic.
3. In Daily Expenses choose the report date and enter the category and amount. New rows default to Operating. Use Show details before saving to select another treatment, edit quantity × rate, or enter supplier references, payment status, attachments and due dates. A one-off firm can be saved without creating a supplier. Existing registered links stay protected. Draft saves do not affect the ledger.
4. In Daily Sales a missing batch, an unregistered buyer or insufficient stock leaves a private draft. Download Draft PDF or Draft Excel for review. Select the correct batch, verify the stock and customer, then save again to post. The draft is excluded from monthly figures.
4. Monthly Excel exports the selected calendar month from saved expenses with a frozen heading, serial formulas, drop-down lists and daily and category totals. This is a newly generated report. Keep the source workbook for its original drawings and formatting. For full details and payment fields use the regular Excel export.

## Sales and expense controls

- **Manage choices** opens the administrator’s register editor and master lists inside the daily sheet. Save a register entry separately from named choices. Deactivate linked names instead of deleting history. Use Find next to jump between matches, or apply a filter and a sort column. The visible subset does not change the daily total or which edits are saved. Clear the view before pasting multiple rows.
- **Discount** is an invoice-level INR amount on one sales row. Net is rounded gross less the discount. Each posted sales row has a stable ID used for its invoice PDF. Confirm the payment state before returning goods. The invoice lists receipts and the remaining amount. It is an operational invoice without a configured tax regime.
- **Record sale return** is for stock fit to resell. Select the original sale and enter return date, kg and reason. The server calculates cumulative pro-rata credits to the nearest paise and caps returns at the original kg. The credit reduces the open invoice first. When a refund is required, record the actual method and reference. No external payment is initiated. The dated credit increases stock and reduces net sales. Original and credit rows are locked. Do not attempt to edit an older linked receipt. Use the credit note PDF for reconciliation.
- **Request approval** is optional for new expenses and preserves the existing direct posting workflow. A pending expense must be unpaid. Pending and rejected rows are excluded from financial totals and payments. Administrators review saved entries using Approve expense or Reject expense. Approval locks the expense. A corrected rejection returns to pending on save. Finalization requires resolving pending items first.
- **Repeat monthly** makes a posted row a schedule. Open the corresponding day next month, or the last day for shorter months, and choose Prepare monthly expenses. Check and save the pending copies before approval. Old bill numbers, payment amounts and attachments are not carried forward. This does not post unattended charges.

## Import controls

- Work on a private copy. In Excel Import select a macro-free XLSX up to 2.5 MB. The original file is attached to a confirmed upload, including hidden sheets. Remove any unrelated sensitive material first. Drawing references are removed only in the in-memory preview.
- The monthly template uses row 6 for headers and rows 7–506 for entries. Review all nine columns. Formula-only serial rows are ignored. An administrator can separately merge dropdown names into settings. This operation persists even if no entries are posted.
- The branded daily expense sheet uses the same nine headers in row 2. The importer skips its totals and signature lines. Dates come from each row. Review the classification before posting. The visible sheet cannot reconstruct original settlement links, attachments or classification details. Use an encrypted backup for full restoration. Do not reimport a file already posted. Monthly summaries and draft sales exports are blocked in import preview.
- Confirm that Name / Firm Name refers to a matching supplier. Separate mixed classifications before importing and select the appropriate classification. The monthly template has only an amount, recorded as quantity one times the amount. Payment mode alone does not establish payment. Verify and reconcile separately. Do not reimport a summary or a monthly export as another copy of detailed transactions.
- Match sales batch + room, flush and party to existing registers. Check date headings, amounts, stock and settlement details. Correct errors in a copy and reopen it. Confirm once. The server rejects duplicate transactions, an existing import ID and locked dates. All writes and the source attachment share one transaction. There is no one-click undo for a committed import.
- Reconcile the posted count and totals with the source before further posting. Use the audit history and source attachment to investigate discrepancies.

## Phase 2 · outstanding payments

Choose Finance → Outstanding Payments. Switch between customer receivables and supplier payables. Set the cutoff date and choose a party or ageing bucket. The report includes older unsettled invoices. A payment with a later date does not reduce an earlier snapshot. An undated opening balance is shown separately from invoices and is not assigned an overdue age. Opening values are assumed to precede the selected cutoff because the original register has no opening date.

- Known balances exclude unconfirmed amounts. Due today is separate from overdue. Age is measured in calendar days after the due date. Missing due dates are labelled separately.
- Select a known open invoice for an on-screen reminder. No reminder is sent outside the app. The invoice PDF shows current settlement details, even from a historical view.
- With today's cutoff, enter the actual receipt or payment amount, method and unique reference. The existing payment register posts the settlement against that invoice. This records an event only. It cannot transfer funds. Use the existing payment register to check history.
- Export the filtered balances to Excel or preview PDF. Totals reflect the selected filters. The top summary covers the selected party across all ageing buckets.

### Purchases and returns

1. Choose Finance → Purchases. Use Add item for up to 50 stock items per document. Enter quantities, units, rates and line discounts. Enter an INR tax amount or choose an active rate. The percentage applies to rounded line value after discount and rounds to paise. No tax rate is assumed. Use the supplier’s actual invoice number. A repeated number for the same supplier is rejected. Each item has a separate balance and stock movement linked by the shared invoice ID. Apply returns to individual lines.
2. Use Paid now only for a payment that has occurred. Supply its payment method and unique reference. Attach the bill if available. Review the calculated total before posting. Paid now applies in line order. The app never initiates a payment. Tax is included in inventory cost until the accountant defines separate recoverable tax treatment.
3. Posting creates an inventory-classified supplier bill, its linked stock receipt and an audit event in a single transaction. Do not repeat the purchase in Daily Expenses or Inventory Movements. It is excluded from operating expenses. Historic entries have not been converted.
4. For a return, select the original purchase. Enter a distinct return number, date, quantity and reason. The server prorates the original discount and tax with cumulative rounding. Credit is applied to the invoice first. Only confirm a refund after it has been received, with its method and reference. Returns cannot exceed remaining units or verified stock. The related stock issue and bill cannot be edited independently.
5. Use the date filter, Excel export and PDF preview to check purchase history. Operational postings feed the supplier ledger and inventory. The linked journals appear in Accounting.

### Receipts, payments and advances

1. In Finance → Receipts choose a customer. In Finance → Payments choose a supplier. Record the date, total, method, account, reference and any notes. Apply amounts to one or several open invoices for that party, up to 200 per submission. Leave allocations blank for an advance or partially allocate to retain the difference.
2. To allocate later, choose the same party and the original advance under Funds. Select a date at or after receipt and enter amounts against invoices. No second cash event is created. The advance is shown as a credit in Outstanding Payments until applied.
3. The cash book and party ledger use the original settlement once. Payment Tracking lists its individual allocations. A later allocation changes the open invoices without creating income or expense. Linked postings are protected from direct edits. The application rejects duplicate references, excess settlement amounts, invalid invoice dates and allocations across parties.
4. Select an existing row under Customers or Suppliers to view its identifier, active status, totals, ledger history and aged balances. Customer email, type and supplier category are optional. Confirm opening balances independently before relying on historical figures.

## Storage and release

The existing farm settings record holds master choices and inactive lists. Supplemental transaction and party fields use separate private settings keys per record UUID, written in the same transaction. Encrypted application backup and restore include these keys. Protect both the archive and its independent key. A Git bundle only recovers code.

Run node tests/integration.mjs, node tests/hosting.mjs and node tests/migration.mjs. Run TypeScript and a clean production build in an isolated copy without environment files. On Windows with existing PostgreSQL binaries and Chrome use node tests/local-postgres-check.cjs --login --browser in that copy. It uses a disposable database and needs port 3000 free.

Before publishing, take and restore-test a separate private production backup, reconcile synthetic acceptance tests, review the change list and obtain release approval. A push to the connected production branch can trigger Netlify automatically. Keep secrets out of Git. Verify anonymous denial, authorized access, exports and logout on the reviewed release. For rollback pause writes, preserve a fresh backup and restore the previous Netlify release. Older versions ignore supplemental fields and omit them from backup. Keep the newer backup tooling available. Never restore a database over intervening transactions without reconciliation.

## Phase 3 · accounting

1. Open Accounting → Chart of Accounts. The eight groups include protected system accounts. Administrators can create a numbered account, choose an active parent in its group and later deactivate it. Existing journals retain the account. To open balances, post a dated balanced journal before the reporting period. Avoid duplicating party or cash openings.
2. Check the review banner for unposted sources before relying on totals. It covers every date, regardless of report filters. The Administrator can review the proposed entries and choose an opening date for previously undated party balances before posting. Reconcile against previous manual entries first. Newly entered party openings use the current India date. Corrections retain the original opening date.
3. Journal Entries → New journal accepts a unique reference, posting date, narration and two or more lines with equal total debits and credits. Administrators and Accountants can post. Only Administrators can reverse a manual journal with a reason and date. Correct automatic postings at their source under the original access rules. A correction reverses the previous journal at its original date and posts the replacement. Deleting a permitted source reverses it. Closed-period enforcement is a later phase.
4. General Ledger shows opening, debits, credits, running and closing balances. Positive net balances are debits. Trial Balance separates debit and credit closing balances. The posted Cash Book and Bank Book include manual postings. Existing Finance views remain operational reports. Reconcile them separately.

| Source | Posting rule |
|---|---|
| Sales, refunds and returns | Debit receivables and credit sales. Returns debit sales returns. Immediate payments and refunds settle receivables against funds. |
| Expenses and purchases | Debit the selected expense, inventory, cost of goods sold or asset account. Credit payables. Non-cash depreciation credits accumulated depreciation. Pending and rejected entries are excluded. |
| Receipts and payments | Post funds against advances. Allocation clears the advance against the invoice without moving funds a second time. Direct invoice payments bypass advances. |
| Cash and bank | Cash uses 1000. UPI, bank transfers and cheques share 1010. Other modes use clearing 1020. Transfers within the same control account have no net journal. Adjustments use 3100 pending review. |
| Unconfirmed balances | Unknown sales and expense balances use 1150 and 2050. Confirm payment status and review these accounts before close. |

Each posted journal has an immutable numbered record in the existing Settings table under `ledger:JV-…`. Custom accounts use `ledger:chart`. The server saves journal records, source changes and audit events in the same database transaction. A stale revision requires reload. Export and restore with this version so ledger keys are included. A pre-upgrade archive needs historical review. Keep older clients from writing during upgrades. Review trial balance and account mapping with the accountant before release.

## Phase 4 · Farm Operations

1. In Batch Management set the room, crop, bag count, target kg, planned and actual dates and current stage. Existing Active batches remain valid. Daily Harvest records classification, quality, loss reason and department. Gross weight less rejection goes into finished stock. Nil is explicit zero. Leave unverified measurements unknown.
2. For purchased stock, assign the category and expiry to each line. The linked receipt uses the net invoice line amount, including entered tax. Never add the same receipt again under Inventory Movements. Use Opening for existing balances and Received for non-purchase receipts. Enter the verified incoming cost per unit in INR. Blank means unknown.
3. For raw materials or packaging, select Used. Batch identifies the source stock. Leave it blank for general stores. Consumed by batch identifies the production destination. For direct costs in Daily Expenses, show details, select Operating, the batch and Production allocation. Choose Labour, Electricity or Other production. Do not enter material issues again as expenses.
4. Enter verified cost per accepted kg on Daily Harvest. Batch Costs & Yield shows recorded input costs through the cutoff, accepted kg versus target, sales and estimated margin based on cost of sales. Unit cost is entered separately because the split across flushes requires review. Reconcile work in progress before using financial totals.
5. Inventory Management gives opening, movements and closing through the selected dates. Stock Ledger shows each event and running values. The costing pool is the exact item, batch and case-insensitive unit. No unit conversions are assumed. Openings and receipts precede issues on the same day. IDs provide stable ordering, with same-day sales preceding their returns. Issues use moving weighted average rounded to paise. A final issue clears the residual value. Customer returns use the original cost cumulatively. Earlier corrections recalculate dependent posted costs using reversals.
6. Rejected harvest never enters inventory. For spoilage after acceptance, post Wastage with reason and department in Inventory Movements. Daily detail, monthly and batch reports keep the two types separate. Rejected weight times known unit cost is an estimate only. No expense is posted twice.
7. Physical counts are Administrator-only. Under Inventory Management choose Reconcile physical stock, select a balance, enter the actual quantity and reason and approve the displayed difference. The server recalculates the difference against the revision. Corrections require a new authorized adjustment. Negative stock is blocked. Expiry alerts cover the next three days and overdue stock. Earliest-expiry-first is an estimate for freshness, separate from costing. Confirm physical lots before dispatch.

Known values post through inventory (1200), production in progress (1210), stock receipts clearing (1220), cost of goods sold (5000), losses (6200) and purchase return variance (8010). Count differences use 3100. Reconcile manual receipts against clearing. Purchases already debit inventory. Blank costs suspend valuation of a mixed pool until depletion or correction. Review unknown movements and the historical posting preview before relying on totals. No historical cost is inferred from sales prices. Run an isolated restore using the current version before releasing.

## Business Analytics and System Monitoring

Open Business Analytics below Dashboard. Choose a period and switch between daily and monthly grouping. Growth compares net sales with the preceding equal-length period when a positive baseline exists. Cash flow excludes opening balances, transfers and adjustments. An advance enters cash once, even when applied to several invoices. Select a ranked customer, supplier, product or batch to see its transactions. Outstanding balances include earlier open invoices through the cutoff.

Margins are operational estimates. Gross profit uses recorded sales after returns less weighted-average cost of sales. The net estimate includes other income and recognized expenses. Missing costs suppress affected margins. Manual journals and closing adjustments are excluded. The comparison budget stays in the current view and clears when dates change.

Administrators can open Administration → System Monitoring. Check again runs a read-only database query and refreshes server counters. Refresh the workspace to update farm checks. The server retains up to 500 timing and status samples for 15 minutes in memory. The 95th percentile shows the response time within which 95% of sampled requests completed. Slow requests took at least two seconds. A restart clears the sample and separate instances have independent counts. This view cannot establish site-wide uptime.

## Verification record

- Phase 4 passed 65 automated tests and an isolated production build. Local Chrome verified inventory, stock ledger, batch costs and monthly wastage. Synthetic PostgreSQL checks verified saved batch and harvest details, original-cost returns, wastage, negative stock denial, physical counts, linked cost journals, restore and signed-out denial. The disposable cluster was removed. No live data was used.

- The Phase 1 workflow suite passed 42 tests. All 50 tests passed after multi-item purchases. The Phase 3 suite passed 58 tests, including duplicate prevention, journal paging, exact paise, source corrections and role restrictions. Coverage includes account restrictions, stale writes, import overwrite refusal, packing, date range, amount handling, report output, and encrypted backup with supplemental metadata.
- Chrome verified a synthetic two-item purchase, supplier payment, supplier history and the Receipts screen. Local PostgreSQL checks covered split payments, advances, linked returns and refunds, stock protection and overpayment rejection. Both read and write requests returned HTTP 401 after logout.
- In Chrome, the Administrator created a test account in the chart and posted a journal. Cash and bank books, the inventory ledger and trial balance loaded. PostgreSQL verified balanced source journals, manual reversal, duplicate denial and repeat reconciliation without additional postings. Both concurrent-write test journals survived independent cold restore and encrypted archive replacement. The disposable cluster was removed.
- Production webpack build, TypeScript, offline hosting checks and initial migration comparison passed. There are 18 application tables plus Prisma migration history.
- On disposable loopback PostgreSQL the migration, concurrent writes, independent cold restore, synthetic administrator session, settings and expense metadata reload, monthly Excel download, duplicate batch refusal and signed-out GET/POST denial passed.
- A fresh local Chrome session verified 11 visible Sales fields, nine Expense fields, a decimal expense saved and reloaded, and horizontal grid scrolling at 390px. This is a smoke test. It does not establish full mobile usability.
- The supplied workbook was inspected locally for layout and header compatibility. Its entries were never posted. Production data, live recovery and production deployment have not been tested in this increment.

## Phase 5 financial statements

Open Accounting and choose Profit & Loss, Balance Sheet or Cash Flow. Select the date range before downloading the PDF or Excel file. The download uses the same posted journal revision as the screen. If another user changes the books, review the refreshed statement before exporting. The Finance menu's Operating Summary still uses source records.

- Profit & Loss shows signed contributions. Returns and costs normally appear negative. The balance sheet includes opening balances, retained earnings from earlier periods and the selected period’s result. Check the difference line against zero.
- For a new top-level asset or liability choose Current or Non-current. Subaccounts inherit their parent’s classification. Existing custom balances without a classification are listed separately for review.
- Cash Flow includes cash and bank with UPI. Transfers between these accounts cancel. Opening entries are shown separately. Review mixed allocations and any unclassified amounts. Missing costs or pending source changes can make results provisional even when totals reconcile.

### Bank reconciliation

1. Open Bank Reconciliation and choose the statement dates. The worksheet uses the combined bank and UPI account 1010. For the first match, start from a verified opening balance or include all outstanding entries in the range.
2. Enter the statement closing balance in INR and tick each cleared line. Verify the reference, movement and date against the statement. An unchecked payment reduces book cash but has not yet reduced the statement balance.
3. Save when the difference is zero. An administrator or accountant can save a match. Save before changing dates. The next period includes uncleared lines from the most recent earlier match. Review backdated changes and correct earlier periods in chronological order.
4. Open Reconciliation history to inspect earlier matches. A new match adds a history entry and leaves earlier versions intact. Matching produces no journal postings.

### Closing and reopening

An administrator can set the first month in Accounting → Financial Periods. April is the default. Select This Financial Year again after changing the month. This changes the filter and leaves existing dates intact.

Check unposted sources, stock costs, reconciliation and trial balance before closing. Enter the inclusive lock date and a reason. Review the confirmation before saving. The server checks the previous and proposed dates and any resulting journal postings. Reopening a daily report cannot override this lock. To reopen a period, move the cutoff back or clear it, give the reason and confirm. Separate daily report locks remain in effect.

Period configuration and bank history use existing Settings records. Backups created before this release lack these records. Take a fresh encrypted backup after configuration and verify recovery on an isolated instance.

## Phase 6 employee and attendance workflow

Administrators can open Human Resources. Employee profiles are separate from the older expense dropdown. Register a stable employee ID, name, joining date, department, designation, employment type and salary basis. Mark departing staff inactive to retain their history. Inactive staff cannot receive new attendance marks.

Choose a date in Attendance. Enter regular hours separately from overtime. Absent and Leave record zero hours. Edit an existing mark to correct a day. The monthly table counts only marked days. A date on or before the financial lock is read-only.

Payroll saves a draft per employee and month. Daily wages use one unit per present day and half a unit per half day. Hourly wages use regular hours. Monthly staff require the applicable basic salary for that month. Enter any proration yourself. Review paid leave, overtime, bonuses, advances, deductions and amounts already paid before saving. The worksheet uses the current profile rate for daily and hourly staff. Reopen earlier drafts to compare the last saved totals with a fresh calculation after attendance or rate changes.

Saving a payroll draft does not issue a payment, approve payroll or create a journal. Keep employee details and encrypted backups private.

### Approve and settle payroll

1. Check the saved draft against attendance, the salary agreement, recorded advances and any payments already entered in the books. Do not post a duplicate salary expense or payment. An advance recovered through payroll must already have been recorded as a debit to Staff advances.
2. Open Review draft. Choose the posting date in the pay month and the account used for any amount already paid. Review the confirmation carefully. Approval locks that employee’s attendance for the entire month, including unmarked dates. Approve only after all dates are reviewed.
3. Approval debits Payroll expense for gross pay. Credits go to Payroll payable for the pending amount, Staff advances for advances recovered, Payroll deductions payable for deductions and the selected cash or bank account for payments. The journal uses a payroll reference without an employee name. Administrators can trace it from the payroll worksheet.
4. Use View approved pay to record a later payment against the pending amount. Each payment debits Payroll payable and credits the chosen cash or bank account. No money moves outside the application. Reconcile deductions separately. Approved payroll has no one-click undo. Consult the accountant about corrections before posting a separate adjustment.

### Assets, budgets and tax records

Administrators can open Management. These registers use the existing Settings storage and encrypted backup. No database migration is required.

- **Assets** — Enter the original cost, residual value, useful life and prior depreciation. Optionally select an existing capital expense with matching date, supplier and cost. A linked expense is protected against editing. Each depreciation event represents one month. Straight line divides depreciable cost by the useful life in months. Reducing balance uses the annual percentage divided by twelve against the current value. The final scheduled entry consumes the remaining depreciable amount. The register limits entries to one per month and does not fill gaps. Record maintenance and the next service date to receive reminders seven days ahead. Disposal sets the registered book value to zero and retains history. These events are register entries only. Post financial entries separately after review.
- **Budgets** — Approve a monthly plan or an annual plan starting in the configured first financial month. The category and department filters apply together when both are filled. Approving another plan for the same period and filters updates the plan and preserves the audit event. Actual spending includes posted expense rows, purchases, negative returns and approved gross payroll under Salary. Payments are excluded to prevent double counting. Overlapping plans are independent.
- **Tax Management** — Have the company accountant verify the GSTIN, rates and TDS treatment before production use. Enter only reviewed rates. Classify posted sales and purchase or expense lines by month. The split assumes the recorded amount already includes tax. Use Exempt or Non-taxable where applicable. Enter TDS as a positive amount with a reference. Credit notes reverse the sign. Totals cover classified lines only. Unlink a classification with a reason before correcting its source document, then classify it again. This register does not calculate filing obligations, validate government registrations, change invoice totals or file returns.

## Reporting and controls

- Select Dashboard → Finance to compare posted gross and net profit with operational estimates. The figures use the journal period selected in the dashboard. Review missing costs or pending source changes in Profit & Loss. Net purchases include purchase credits. Receipts and payments include money recorded at entry and subsequent cash documents. Applying an advance is not a second cash movement. Inventory is valued at the end of the range and missing costs remain unknown.
- In Reports Center choose the register, period and relevant filters. Payment mode means the method recorded at entry. Payment status is derived at the report end date. A later payment can change status without changing the original method. The table, print preview, PDF, Excel and CSV use the same filters. Use Clear transaction filters before changing the question being investigated.
- Owners and administrators can open Monthly payroll from Reports Center. Select the wage month and close any open employee worksheet. Only approved records are included. Paid includes approved initial amounts and later settlements through the latest recorded payment. A balance discrepancy blocks the report. Use employee IDs to match records. Keep downloads private. These exports are logged and are not added to shared report history.
- In Company preferences, contact, email, invoice prefix, default terms and PDF footer are optional. New blank customer and supplier terms use the saved default. An invoice prefix changes display, while the unique transaction ID stays the same. Changing a prefix affects regenerated invoices. Financial year starts are managed in Financial Periods. The farm uses INR, India time, day-month-year dates and moving weighted average cost.
- To explain a correction, open Show details or Show payment details and fill the optional reason before saving or deleting. The next successful action records the note in the administrator's activity log. Single-record changes include the ID. For bulk saves inspect the before and after details. Keep confidential material out of these notes.

## Release checks

Verify each release against its local test record. Phase 7 covers reporting and security. The trial balance covers posted entries only. No production valuation was posted during local testing. See ERP-AUDIT.md for the sequence and release gates.
