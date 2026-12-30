# Patel Consultancy: MIS tool

**URL: http://patelconsultancydashboard.com:8080/#/settings/data** (opens only on the computer where the tool runs; not live on the internet yet)

Accounting, financial statements and MIS for any company, straight from its Tally books.

**Name rule:** "Patel Consultancy" is the tool's name on screen only (menu, browser tab, sign-in, authenticator app). No report, MIS, export, print or file property may carry it; they show the client company. No person's name either: `X.noNames` in `export.js` takes them out of every Excel, PowerPoint and PDF file; screens and backup files keep them. `tests/e2e/brand.test.js` checks this. The browser database keeps its old internal name so that existing data stays.

A working copy of the handover's `reference-implementation`. The handover folder itself is unchanged.

## Live Tally: run on the computer where Tally runs
Double-click `start.cmd`. It opens the tool in the browser (use Chrome or Edge).
Companies, files and the folder connection are stored in that browser for the address they were added at. To move companies to another address or computer, use **Companies › Backup & restore**.

## Several companies
1. **Companies › Add company.** The business type only picks a starting MIS layout.
2. **Settings › Data & sync.** Connect it to the company open in TallyPrime (see Live Tally), or import its Tally reports. They go into the open company if it has no books yet.
3. **Companies › Data folder.** Connect a folder on the computer. A Google Drive, OneDrive or Dropbox folder works once it is synced to the computer. It is only read, and it is checked every minute while the app is open.
4. **Companies › Reference MIS.** Upload the company's own MIS, describe how it is prepared, and choose Build.
5. **Companies › Number sources.** Check each line against your file and correct its source.

### Files the data folder understands (Excel or CSV)
| Layout | Example |
|---|---|
| Months as column headings | `Head, Apr-25, May-25` |
| A dated list, added up by month | `Date, Item, Amount` (dates are day first) |
| One month per file or sheet | `Payroll Apr-25.xlsx`, `Payroll May-25.xlsx` are one source |

Month names without a year need the financial year in the file or sheet name, for example `FY 2025-26`. If two files hold the same row and month, the newest file is used and the difference is reported.

### How a line's source is proposed
In order: the Excel formula in the reference file; a ledger, group or file named in the line's note; totals that add up in the file; figures equal to Tally or to the data folder in every shared month; the line's name. If several figures fit and the name does not decide, the line stays open. The general "How this MIS is prepared" text is kept as documentation; only the per-line notes set a source.

## Live Tally
Tally's own XML connection on port 9000 of this computer; nothing to buy or install. In Tally, once: F1 (Help) › Settings › Connectivity › Client/Server configuration: TallyPrime acts as **Both**, port **9000**. Then Settings › Data & sync › **Connect** in the tool.

- Read only: `tally-connector/src/live.js` can send a fixed set of Export requests and nothing else. Only the tool's own page on this computer can use it.
- Every 20 seconds it reads the company's change counter. After a pause in entries it reads the changed months and compares every ledger balance with Tally. New figures that do not agree never replace figures that did.
- Once a day, and whenever balances differ, every month is compared, so back-dated and deleted entries are found. A narration changed in an old month shows after the daily check.
- Tally answers one request at a time, so its screen may pause for a few seconds during an update.
- **Works licensed and in Educational mode.** Educational mode takes only the 1st, 2nd and 31st as dates and silently swaps any other for another period. The reader therefore asks only for periods on those dates and works out the 28th, 29th and 30th from them (for example 30 June = opening on 1 July). An answer for a different period is refused. In that mode Tally itself accepts new vouchers only on those three dates.
- **Disconnect** removes the figures read from Tally from every page. Mapping, MIS formats and adjustments stay, and connecting again brings the figures back. **When Tally is closed**, or another company is open in it, a connected company's figures are hidden, also in a new tab. They stay saved in this browser and return by themselves when Tally is open again.
- Ageing uses Tally's bills only when they cover most of the balance.
- Not read: stock item lines, cost centres. Not available in the team version.
- `main.js` and `build.js` in `tally-connector` are the handover's originals and are not used.

### Tally on a cloud server (Webtel or any remote desktop)
Settings › Data & sync › Live Tally › **On a cloud server** shows the steps. This computer cannot call Tally on such a server, and opening its port to the internet would be unsafe, so a small helper runs inside the cloud desktop instead (`tally-connector/cloud`: a script, nothing to install). The tool and the helper exchange files in `Tally-Cloud-Link` in the user's folder, which the cloud desktop sees as `\\tsclient\C\Users\…\Tally-Cloud-Link`. Each file is deleted once read.

- Needs: drive redirection allowed in the remote session, and permission to run a script there. The cloud desktop and the helper window stay open while updating.
- Read only on both ends: the helper refuses anything but Export requests. It uses only the Tally of its own session, because a cloud server can be shared with other firms.
- One cloud desktop at a time. Starting the helper again somewhere else stops the earlier one. Several companies open in that Tally each connect to their own company here.
- Same reader and same checks as Tally on this computer. Code: `tally-connector/src/cloud.js`.
- Tested with a stand-in for Tally only. Not tested yet on a real cloud server.

## Customers with several ledgers
**Agents** (`agents.js` logic, `agents-ui.js` screen) are fixed rules that run on this computer: no AI service, no fee, nothing sent out, and Tally is only read. They run by themselves when the books or the files of the data folder change. Files are recognised by content, in any sub-folder.
- *GSTR-2B* (portal JSON or Excel) against the purchase register and debit notes: same GSTIN and number, number written differently, amount differs, other GSTIN of the same PAN, GSTIN missing, entered twice, only in one of the two. Amendments replace the original.
- *GSTR-1* (JSON or the offline tool's Excel) against sales, credit and debit notes; sales without GSTIN are compared in total.
- *TDS*: every vendor (by PAN) against the limit of its kind of payment, with the entry that crossed it, the rate, the tax booked and the shortfall; alerts for the selected company, on the dashboard and in the menu. The TRACES conso file (26Q, 27Q) is matched by party and quarter, and its challans with the payments. Limits and rates are one table, `AG.N`: update it when the law changes. What a ledger is comes from its name (`NAT`, `SKIP`) and can be changed per company under Agents › TDS › Settings.
- GSTIN, PAN and supplier invoice numbers come from live Tally (`parties`, `gst` in the reader) into `co.tax`, month by month and only when a month changed. Books imported from files use Tally's Purchase or Sales Register in Excel, saved in the data folder.

**Tally Reports** (`reports.js`): trial balance, group summary, ledger statement, cash and bank book, day book, all registers, parties, bills, GST, TDS, expenses, ledger list, stock items, and a builder (rows, columns, measure, filters). Any dates, Excel, and saved reports per company.

**Customer-wise Sales** shows a customer once, even with one Tally ledger per GST registration; clicking the row lists its ledgers. The grouping is Tally's own: a group under *Sundry Debtors* that holds one customer's ledgers, including groups inside it. Groups of unrelated customers are recognised by their ledger names and stay separate. **Settings › Customer & vendor groups** comes first where set, and *By ledger* on the page shows every ledger. Debtors whose GSTINs share a PAN are also one customer. Totals do not change; the Excel file has a ledger sheet. **Every page** (dashboard, receivables, ageing, MIS library, unit economics, assistant) consolidates in the same way, through `PG.grpOf` in `parties.js`.

## Branch transfers
MIS pages (Standard MIS, Company MIS, Channel P&L, Unit Economics) leave out goods sent between the company's own branches: all income and cost lines of invoices, credit and debit notes whose other side is a ledger under Tally's group *Branch / Divisions*, when no outside customer, supplier or bank is on them. Costs one branch bills to another go out on both sides. A line on the page says how much was left out. **Configure MIS › Branch transfers** changes this per ledger. The **Dashboard** has a switch, *Branch transfers: Without / With*, and remembers the choice. The Profit & Loss, Balance Sheet and all checks against Tally always include them. Code: `E.misModel` in `engine.js`.

## If this computer is damaged
**Prepare now:** open **Companies › Backup & restore** and choose a folder that is copied off this computer (Google Drive or OneDrive synced here). The app writes one checked backup file a day and keeps the last 30. Also keep a copy of the whole project folder, including `.tools`, which holds the program.

**On the new computer:**
1. Copy the project folder there and double-click `mis-app/start.cmd`.
2. Open **Backup & restore**, choose the newest `.misbackup` file, and restore.
3. Connect each company's data folder again, and the backup folder.

Backup files are not password-protected. The files in the data folders and Tally's own data need their own backup.

## Team version (office computer)
One computer in the office holds the data; everyone signs in to it. The single-computer version above keeps working and is separate.

1. Double-click `start-team.cmd` on the office computer and keep its window open. It opens in the browser.
2. Make the owner's account, link the owner's phone (Google or Microsoft Authenticator) and keep the recovery codes.
3. **Companies › Backup & restore.** Enter a second backup folder that is copied off the computer. To carry over existing companies, choose a `.misbackup` file from the single-computer version there.
4. **Settings › Users & roles.** Add each person and choose their companies and roles. A person without access to a company receives nothing of it.

| Situation | What to do |
|---|---|
| Someone lost their phone | Owner: Users & roles › Lost phone |
| The owner lost the phone and the codes | `reset-owner.cmd` on the office computer |
| The office computer is damaged | Copy the project folder to another computer, start the team version, choose "Bring back a team backup" on the first page |
| Two people change the same thing | The second save is refused, that person sees the latest version and is told who changed it |

**Not in use for now** (decided 24 Dec 2026): the tool is used by one person with `start.cmd`. **Working from home is not switched on yet.** The server listens only on the office computer itself (127.0.0.1). The next step is a private network that passes home computers through over HTTPS. Do not open a port on the internet router for it.

Data: `MIS team data` beside this folder (`mis.db` and daily backups, last 30). It is not encrypted by the app, so switch on Windows disk encryption and use a Windows password. Signing in ends after 2 idle hours or 12 hours; five wrong tries lock an account for 15 minutes.

Limits enforced by the server: company access, viewers cannot save, accountants cannot delete adjustments, reviewer and admin actions in compliance, history cannot be edited. Smaller screen rules (for example voiding a unit-economics adjustment) are checked only on the page, and every save is in the activity list.

## Code added
| File | Role |
|---|---|
| `books-app/mref.js` | reads reference files and external files, drafts the template, compares (no screen code) |
| `books-app/theme.css` | the look (colours, type, menu, figures, tables). Loaded last; changes appearance only. Rules: figures sit on ruled lines, not in boxes; only the dashboard's opening field (`.dhero`, made in `P.dashboard` from the first four key figures and the revenue trend) and buttons are solid green; no capitals-only labels; no text under 12px |
| `books-app/fonts/` | the typeface, Figtree (open licence, in the folder), so the tool looks the same without internet |
| `books-app/company.js` | the Companies screens and the folder connection |
| `books-app/live.js` | live Tally: update logic, checks against Tally, its screen |
| `tally-connector/src/live.js` | the read-only requests to Tally, used by `serve.js` |
| `books-app/backup.js` | backup, restore and the automatic daily backup |
| `team/server.js`, `team/db.js`, `team/auth.js` | team version: requests, shared database and its rules, passwords and codes (Node only, no packages) |
| `books-app/team.js` | team version in the browser: sign-in, saving, changes by others, people, backup. Loaded only by the team server |
| `books-app/brandmis.js` | neutral built-in templates by business type; line type `ext` (external file) |

External figures are stored in `co.ext`, apart from the Tally books (`co.ds`), and only feed company MIS lines. The statutory statements never use them.

## Test
`npm test` builds the synthetic books and runs every suite in headless Edge. All test data is fictitious.

## Status
Fixed: KI-02, 03, 06, 07, 09, 11, 12, 21, 22, 25, 27, 28, 29. Found and fixed: KI-30 (debit-only rows and blank cells in imports), KI-31 (sign of Bills Payable amounts).

Waiting for a decision: KI-04 (Q9), KI-15 (Q10), KI-26 (Q13), Excel lakh grouping (Q14), hosting (Q8). KI-22 follows the handover's recommendation (needs the mapping right); Q12 is formally open.

Built and tested on one computer with fictitious data: team version (sign-in, shared database). Not started: access from home, Month-End Close, AI server.

Live Tally was checked on 24 Dec 2026 through this tool against TallyPrime in Educational mode with a real company (nothing kept): 41,929 vouchers over 18 months and a change of financial year, 25,567 ledger balances with no difference, profit equal to Tally in the 17 months that can be compared, balance sheet balanced in all 18. First reading 185 seconds, an update without changes 9 seconds. Not tested yet on the real Tally: following a new entry, and a licensed Tally.

Not tested (blocked): a licensed TallyPrime; real client files; the operating system's own folder picker (tests use a real folder handle in its place).

### Optional Google sign-in (team server only)

Create a Google OAuth web client with the exact authorized redirect URI
`http://localhost:8090/api/google/callback` for local use, or the equivalent
HTTPS URL on your trusted team host. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
and GOOGLE_REDIRECT_URI in the server process environment before launching
`node team/server.js`. Keep secrets outside Git. Use the same hostname and port
in your browser. Sign in once with the team password and complete authenticator
setup first. Google sign-in accepts matching verified Gmail or Google Workspace
addresses for active members and still requires the authenticator code.

Sign-in header photograph: https://images.unsplash.com/photo-1518531933037-91b2f5f229cc

### Preview the dashboard and sign-in flow

Run `node team/server.js --preview` and open http://localhost:8090/dashboard.html#/.
Select **Sign in** next to **Explore**. A fresh preview starts with owner
registration. After setup, signing out opens the login form. The dashboard
uses the synthetic Fixture Foods company. Each preview launch creates a new
temporary team data directory. Use test accounts only.

The regular team server and the static GitHub Pages build exclude this sample dashboard.

### Live dashboard

The [public dashboard demo](https://prashant44patel.github.io/Patel-consultancy/?demo#/)
generates illustrative numbers in the browser. Select **Open my workspace**
for the normal browser-local app. The sample does not load your saved companies.
On GitHub Pages, select **Sign in** or open the [account page](https://prashant44patel.github.io/Patel-consultancy/?signin).
Email registration, login, password recovery and sessions use Supabase Auth.
Follow confirmation and reset links in the browser where you requested them
so that the PKCE verification succeeds. Google appears as available only if
enabled in that project's authentication providers.

Each verified Supabase user gets a separate browser-local IndexedDB database.
The existing signed-out browser workspace and the sample dashboard are separate.
Existing records are not automatically assigned to a new account. Signing out
does not erase the account's browser data. This is application-level separation,
not protection against someone with access to the browser profile. Use distinct
browser profiles on shared computers. No financial records are sent to Supabase
or synced across devices. The office team server keeps its own accounts.

In Supabase Auth URL Configuration, set the Site URL and allow the redirect
`https://prashant44patel.github.io/Patel-consultancy/`. Configure custom SMTP
for delivery to users outside your Supabase project team. Only the public
project URL and publishable key belong in the browser. Never embed service
keys or SMTP credentials. Run `npm ci` and `npm run build:auth` to regenerate
the bundled Supabase Auth client after updating its pinned version.
