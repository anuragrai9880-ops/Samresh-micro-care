# Samreshmicro: a CRM for a money lending business

Keep borrowers, ID proof, loans, repayments and dues in one ledger, with analytics for each customer.

## Run it

Download or clone this repository and open `index.html` in Chrome, Edge or Firefox. There is nothing to install and no server.

### On a phone

1. On GitHub: repository **Settings > Pages**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`, and save.
2. After a few minutes, open the address shown there on the phone.
3. Android (Chrome): menu > **Install app** or **Add to Home screen**. iPhone (Safari): Share > **Add to Home Screen**.

The published page holds only the app. Records stay on the phone.

## What it does

- **Customers:** name, address, contacts, ID type and number, ID proof photos or PDFs, guarantor, notes
- **Loans:** amount, date, interest per month or year, term, security
- **Repayments:** amount, date, cash / UPI / bank / cheque, or a waiver
- **Overview:** money still to come in, overdue list, dues in the next month
- **Customer analytics:** lent, received, interest earned, on-time rate, balance and repayment charts
- **Collections:** who to collect from today, for daily, weekly and monthly instalments, with Sundays optionally skipped
- **Receipts and statements:** pictures you can send to WhatsApp, SMS, email and other apps
- **Hindi or English**, chosen in Settings
- **App lock** with a 4 to 6 digit PIN
- **WhatsApp reminder** link for overdue customers, CSV export, backup and restore

## How interest is calculated

| Method | How it works |
|---|---|
| Interest on balance | Monthly interest on unpaid principal. Part months are charged by day. A payment clears interest first, then principal. Unpaid interest is not compounded. |
| Flat rate instalments | Interest on the full amount for the whole term, split into equal monthly instalments. |
| Fixed total to collect | You enter the total (give 10,000, collect 12,000). It is split into equal daily, weekly or monthly instalments in whole rupees. |
| Reducing balance EMI | Standard EMI. Early payments settle later instalments and do not recalculate the interest. |

A yearly rate is divided by 12. For daily and weekly flat rate loans, 30 days count as a month. Check these against the terms you agree with borrowers.

## Your data

- Records live only in this browser (IndexedDB), on this device. They do not sync between devices.
- **Back up often** (Backup page). Clearing browser data erases the ledger.
- **Google Drive:** the backup button opens the phone's share menu; choose Drive. Backups are not automatic. To restore, download the file from Drive and choose it in the app.
- Give each backup a password. It encrypts the file, and cannot be recovered if forgotten.
- The app PIN stops casual access only. Records on the device are not encrypted, so keep the phone's own screen lock on.
- Opening the app from a different folder or web address may show an empty ledger. Move records with backup and restore.

## Legal

Money lending in India is regulated by state law (licensing, interest ceilings, receipts and record keeping), and storing Aadhaar details has its own restrictions. This app does not check compliance.

## Tests

    node --test tests/*.test.js

Fonts: Anek Latin and Rozha One, under the SIL Open Font License (see `fonts/`).
