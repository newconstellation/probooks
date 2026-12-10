# ProBooks mobile

The iPhone app for ProBooks: snap receipts, track hours (hourly, day rate,
overtime) and put them on invoices, and see your invoices, all of it working
offline. Everything is saved on the phone first and sent to the ProBooks
server when you are signed in and online.

Built with Expo (React Native, TypeScript). It lives outside the pnpm
workspace on purpose: it has its own `package-lock.json` and is installed with
`npm`, so it never touches the server or web app builds.

## What it does

- **Hours**: a clock-in timer per job, or add hours by hand. Hourly or day
  rate; overtime hours bill at the job's overtime rate (1.5x hourly unless the
  job sets one). Stopping the timer splits hours past 8 a day (changeable in
  Settings) into overtime on jobs that bill it.
- **Put hours on an invoice**: each entry can go on a new draft invoice or on
  an open invoice of the client. "Bill this job" bills everything unbilled on a
  job (hours and reimbursable receipts) the same way.
- **Receipts**: photo, total, date, the same quick tags as the web Snap
  receipt page (50% meals, Uber/Lyft/Taxi, parking, baggage...), category,
  paid-with, and bill-back to a client, job and invoice.
- **Invoices**: the business's invoices with their lines, kept for offline.
- **Several businesses**: switch from the page title.
- **Without signing in**: everything saves under "On this phone"; after you
  sign in, Settings moves it into a business.

## How sync works

- Records are made in SQLite on the phone (`src/lib/db.ts`) with a sync status.
- `src/lib/sync.ts` sends clients, jobs, hours, receipts (photo upload first),
  then invoice requests, then pulls accounts, clients, jobs, hours and
  invoices back. It runs on launch, when the app comes to the front, when the
  connection returns, every 5 minutes, and after each save.
- Every hours entry and receipt carries the phone's id as `clientRef`. The
  server returns the record it already made for a `clientRef` it has seen, so
  a retried send never duplicates anything.
- Sign-in uses the normal ProBooks login and keeps a 30-day token in the iPhone
  keychain (never the password).

Server endpoints used (all existing, plus the changes in this PR):
`/api/auth/signin`, `/api/workspaces`, `/api/accounts`, `/api/customers`,
`/api/jobs` (+ `/labor`, `/invoice`), `/api/expenses`, `/api/attachments`,
`/api/sale-invoices`.

## Develop

Needs Node 20 or newer (the server's Node 18 is too old for Expo SDK 58).

```bash
cd mobile
npm install
npm run typecheck
npm test            # pure logic: rates, overtime, billing groups, tags
npx expo start      # then open in a development build on the phone
```

## Put it on your iPhone (TestFlight)

One-time setup, done by the account owner:

1. Apple Developer Program membership ($99/year):
   https://developer.apple.com/programs/enroll/
2. A free Expo account: https://expo.dev/signup

### From GitHub (no computer setup)

The workflow `.github/workflows/probooks-mobile-testflight.yml` builds on
Expo's servers and sends the build to TestFlight. It needs these repository
secrets (GitHub > Settings > Secrets and variables > Actions):

| Secret | Where it comes from |
| --- | --- |
| `EXPO_TOKEN` | expo.dev > Account settings > Access tokens |
| `ASC_KEY_P8` | App Store Connect > Users and Access > Integrations > App Store Connect API: generate a key with Admin access and paste the whole downloaded `.p8` file |
| `ASC_KEY_ID` | The Key ID beside that key |
| `ASC_ISSUER_ID` | The Issuer ID above the keys list |
| `APPLE_TEAM_ID` | developer.apple.com > Account > Membership details > Team ID |

Then Actions > "ProBooks mobile to TestFlight" > Run workflow.

### From a computer

```bash
npx eas-cli@latest login
npx eas-cli@latest init           # links the project to your Expo account
npx eas-cli@latest build -p ios --profile production
npx eas-cli@latest submit -p ios --latest
```

`build` signs in to your Apple account once and creates the certificates for
you. `submit` uploads the build to App Store Connect.

Either way, after Apple processes the build (about 10 to 30 minutes), open App
Store Connect > TestFlight, add yourself as an internal tester, and install
with the TestFlight app on the iPhone.

The bundle id is `com.newconstellation.probooksmobile` (in `app.json`).
