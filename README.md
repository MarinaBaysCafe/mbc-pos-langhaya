# Marina Bay's Cafe apps: how to use

Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. See the LICENSE file.

Private tools for running the cafe, used in a web browser or added to a phone's home screen. Everything is saved on the phone first, so it works without internet. Sign in on the Sync page to share data between phones. Do not share the repository or web address outside the cafe.

This app is the cafe's own record. It is not a BIR-registered POS.

## First-time setup (manager)

1. **Menu:** add categories, sections, items, sizes, prices and add-ons.
2. **Settings:** add your payment methods (Cash is already there). Add discounts named **PWD** and **Senior** at 20%. The name matters: it is how the app knows to ask for the ID. Turn on VAT only if the cafe is VAT-registered.
3. **Printers:** pair the printer and drawer. Fill in the shop name, address, TIN and registration details, copied exactly from the shop's papers.
4. **Security:** set the PIN and the Manager PIN.
5. **Sync:** sign in on each phone. Roles (**manager** or **cashier**) come from the staff list in Firebase.
6. **Inventory:** enter the opening count.

Practice with **Test mode** (Backup and reset) so test orders stay out of real totals. Turn it off before real sales.

## A normal day

1. **Start a shift** (Shift, or when the POS asks). Count the starting cash by bills and coins.
2. **Take orders** in the POS and charge them.
3. **Record expenses** in Expenses as they happen. Pick cash or online: only cash expenses lower the drawer.
4. **End the shift:** count the closing cash (the amount that stays in the drawer) and the cash sales separately, type your name, and press End. The closing cash should match the starting cash.
5. Save the backup file when asked.

### Centavos

The cash counters go down to ₱1 only. When an amount has centavos (for example ₱79.20), the cashier counts the extra as ₱1. The shift may then show a small "over".

## Selling (POS)

- Tap an item, pick size, choices and add-ons, then Add. Choose dine in or take out.
- **Hold** parks an order. **Out of stock** turns items off.
- Press **Charge**, choose the payment method (or **Split payment**), and type the cash received.
- Confirm **Read the order back**, then **Confirm payment**, then pick the beeper and table number or Skip.
- The sale is saved, the receipt prints, and food goes to the kitchen screen. **Print Bar Copy** and **Print Kitchen Copy** are extra copies.
- Receipt numbers run like `P1-000123` (one series per POS, never restarts). The queue number restarts each shift.

## Discounts

Discounts are given **per item only**. There is no whole-order discount and discounts never stack.

1. Open the order and press the item, then **Discount**.
2. Pick **PWD** or **Senior**. It applies to **one piece** of that item, the one the customer consumes. With 3 lattes on one line, only 1 is discounted.
3. Press **Charge** and type the name and ID number from the card.

- Each line can carry one discount. Choosing another replaces it.
- A person who is both senior and PWD uses one of the two.
- If the same person also consumes another item (a drink and a pastry), discount that item's line too.
- A custom % or peso amount can also be set on one item. Above the limit in Settings it needs the PIN.

## Fixing mistakes (Orders)

| Button | Use it when | What happens |
|---|---|---|
| **Correct order** | Wrong items or payment method | The order reopens. The old one is marked Corrected once you charge the new one. No money is returned. |
| **Void** | The invoice should not count | Needs a reason. Kept on file and in the sales journal, left out of totals. No money is returned. |
| **Refund** | Money really goes back to the customer | Needs the Manager PIN and an open shift. |

## Cash, reports and checks

- **Drawer** opens the cash drawer without a sale (logged).
- **X-read** (Shift) shows the shift so far without closing it. Closed shifts cannot be reopened. See them under History.
- **Calendar** shows each day. **Analytics** shows sales, expenses and profit over a range.
- **Check data** lists records that look wrong, such as an open shift or a big cash difference.
- **Money counter** is a daily cash tally.

## BIR reports

Home, BIR reports (managers). Run the **Z-reading** once after the last shift of the day. Export the **sales journal** and **activity log** as CSV. The invoice ledger and grand total are kept on each phone, separate from the sales data: a reset or restore does not clear them, and a backup file carries a copy. Clearing the browser's site data does erase them, so keep backups.

Slips print **NOT A VALID INVOICE** until Printers has the registered name, address, TIN, MIN, serial number, PTU number and date, and supplier accreditation number, copied from the BIR papers.

## Inventory

- Pick Bar, Kitchen or Stockroom and the date. Fill **IN** and **OUT**. OI comes from the last closing count, TOTAL = OI + IN, CI = TOTAL - OUT.
- A blank OUT means nothing was used. `0` or `OS` means out of stock.
- When a shift closes, cups and lids used by its drinks are added to the Bar **OUT**.
- **Output** copies the day as text or saves it as PDF or .txt.

## Who can see what

Cashiers get the POS, Receipts, Expenses, Money counter, Inventory, Printers and Sync, and can start and end a shift without seeing totals. Everything else is for managers. A manager can unlock a cashier phone for 10 minutes with the Manager PIN. A phone that never signed in is not limited.

## Backups and cloud sync

- Download a backup from **Data** before deleting or resetting anything real. A backup includes sales, shifts, menu, the daily inventory sheets, settings, recipes, counts and expenses.
- When signed in on the Sync page, changes are copied to Firebase and shared between phones. This includes the menu, the daily inventory sheets, settings, recipes, counts, expenses, sales and shifts. Printer settings, the PIN and the open order stay on each phone.
- Resetting in Data also clears the same data on every other signed-in phone.
- If two phones change the same record, the one saved last wins.
- Firestore rules: the lists use the collections `sync_config`, `sync_invlog` and `sync_dailyinv` (the daily inventory sheets: one record per day and sheet, merged item by item, so a POS phone closing a shift and a phone counting the Bar do not overwrite each other). If your rules only allow certain collections by name, add these.

## Public menu and QR code
- In the Menu app, open the Items tab and tap **Publish menu**. This sends a safe copy of the menu (names, sizes, prices, add-ons, out of stock) to a public page. Costs, recipes, stock and sales are never sent. Items marked "price needs checking" are left out. You must be signed in on the Sync page.
- **Print QR code** makes table cards (A6) or a poster (A4), one card per table if you type table numbers like 1-10. Use the print window's Save as PDF if you prefer a file.
- Customers scan the code and see `apps/public-menu/`. No login. It also works again from the phone's saved copy when the signal is weak.
- Publish again after you change a price or mark something out of stock. The Menu app tells you when the published page is behind.
- Before the first publish, put the rules from `firestore.rules` in the Firebase console (Firestore, Rules) and put your own emails in the `staff()` list. This also locks the other cafe data to those accounts. Check in the Rules Playground first.
- The QR code opens the address of the site where you printed it. If the site address changes, print new codes.

## Kitchen screen setup

The kitchen screen is a second tablet in the kitchen, with its screen shown on a monitor through HDMI. It shows the food of each order as a ticket. The POS sends the tickets through the cloud, so the kitchen tablet needs internet and a staff account.

1. **Add the staff email.** In the Firebase console, open Firestore, and in the `staff` list add a line for the kitchen account: the document ID is the Google email in lowercase, and the field `role` is `cashier` (or `manager`). If the rules are not yet published, publish the new `firestore.rules` first (Firestore, Rules).
2. **Sign in on the tablet.** Open the Sync page on the kitchen tablet and sign in with that account. Then open the Kitchen page (Home, Kitchen).
3. **Add to Home screen.** In the browser menu choose Add to Home screen (or Install app). It then opens full screen like the other apps.
4. **Keep the screen awake.** The page asks the browser to keep the screen on. The line at the top says **Screen stays on**. If it says **Screen may sleep**, turn off the sleep setting of the tablet (Display, Screen timeout: never) and keep it plugged in.
5. **The monitor.** Connect the HDMI cable and choose Mirror displays (not Extend), with the tablet in landscape. The three tickets sit side by side on a wide screen. Tickets stay in the order they came in.
6. **If the screen shows a message instead of tickets:** *Not signed in* means open Sync and sign in. *Not on the staff list* means the email is missing from `staff` (step 1). *Checking the staff list* means connect to the internet once and open the page again.

What the kitchen sees:
- **Three tickets at a time.** Any others show as **+N in queue** under them.
- **DINE IN / TAKE OUT**, the beeper, table or queue number, the receipt number, the time and the age in minutes. A ticket turns **red after 60 minutes**.
- **Done** takes the ticket off the board. **Recall** lists the last 5 done tickets; **Put back** brings one back.
- **UPDATED** (yellow): the order was corrected. Changed or new items are highlighted, and items taken out are struck through as **CANCELLED**.
- **VOID** (red): the order was voided or deleted in the POS. Do not make it.

Test it once before the first service:
1. On the POS, sell a Mocha (food) and a Latte (drink). Charge it. The done screen should say Sent to kitchen.
2. On the kitchen screen, the ticket shows only the Mocha, within a few seconds. Press Done. It leaves the board and the count goes down.
3. Press Recall and Put back. The ticket is back on the board.
4. On the POS, open Orders, the sale, Correct order, change the Mocha to two, and charge. The kitchen ticket shows UPDATED with the Mocha highlighted.
5. Mark another food order corrected. Its ticket shows the red VOID banner.

Limits: a ticket changed on two phones at the same moment keeps the version saved last. Only the last 30 done tickets are kept, so Recall works for the most recent ones. Tickets go to the kitchen screen, not to a printer; the Print Kitchen Copy button on the POS is the paper backup.

## Dates and time

All dates and times use Philippine time (Asia/Manila), whatever the device's own time zone is. The calendar starts on today's Philippine date and moves to the next day at midnight.

## For the person maintaining the code

- `apps/` has one folder per screen, `shared/js` the common code, `docs/` the papers, `tests/` the tests.
- After changing files, raise `CACHE` in `sw.js` and `cache` in `shared/js/version.js`, and list new files in `sw.js`.
- Run `npm ci` then `npm test`.
- Orders can also be copied to Google Sheets: see `docs/google-sheets/README.md`.
