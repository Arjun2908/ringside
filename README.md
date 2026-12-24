# Ringside

A personal analytics companion for Oura Ring data. It pulls your full history through the Oura API v2 and answers questions the daily scores leave out:

- Where does today sit against **your own** normal, metric by metric?
- What actually moves your HRV, sleep or readiness, tested with proper statistics?
- Did a change you made work? Before-and-after with effect sizes and plausible ranges.
- What does each tag you log (alcohol, late caffeine, anything custom) do to the night after?
- How much sleep do you owe, how regular is your timing, what is your best bedtime?
- How do two people's days line up, with each person choosing exactly what the other sees?

It installs to an iPhone Home Screen as a web app. Dark by default, with a light theme and an auto setting under You.

| Today | Works for any date through a week strip. Readiness as a large ring with sleep and activity beside it, each against your normal; observations; a grid of vitals; a timeline of sleep, workouts, moments and tags; Oura's bedtime window for tonight; every metric against your trailing normal |
| --- | --- | --- |
| ![Today](docs/screens/today-phone.png) | ![Body](docs/screens/body-phone.png) | ![Sleep](docs/screens/sleep-phone.png) |

![Today on desktop](docs/screens/today-desktop.png)

The screenshots show the built-in sample data for two invented people.

> Not affiliated with, endorsed by or supported by Oura. Patterns in wearable data are not medical advice.

## Try it in two minutes

```bash
npm install
npm run dev
```

Open http://localhost:3000 and choose **Explore with sample data**. With no environment variables set, the app uses an embedded Postgres stored in `./.data` and a generated two-person dataset that goes through the same ingest pipeline as real data.

## Use it with your own ring

You need an Oura account with an **active Oura Membership** (Oura's API returns nothing for Gen3 and newer rings without one), a Vercel account and about fifteen minutes.

1. **Create the Vercel project.** Import this repository in Vercel. Do not deploy yet, or let the first deploy fail; it needs the variables below.
2. **Add a database.** In the Vercel project, add Postgres from the Marketplace (Neon works well). It sets `DATABASE_URL` for you. Tables are created automatically on first request.
3. **Register an Oura API application** at https://developer.ouraring.com (the older page at cloud.ouraring.com no longer accepts new applications).
   - Website: `https://YOUR-DOMAIN`. Privacy policy: `https://YOUR-DOMAIN/privacy`. Terms: `https://YOUR-DOMAIN/terms`. Both pages ship with the app.
   - Redirect URI: `https://YOUR-DOMAIN/api/auth/callback` (must match exactly).
   - Scopes: leave all of them ticked. The app requests whatever the application is registered for.
   - Copy the client ID and client secret.
4. **Set environment variables** in Vercel (see `.env.example`):

   | Variable | Value |
   | --- | --- |
   | `APP_SECRET` | `openssl rand -base64 48` |
   | `APP_URL` | `https://YOUR-DOMAIN` (no trailing slash) |
   | `OURA_CLIENT_ID`, `OURA_CLIENT_SECRET` | from step 3 |
   | `ALLOWED_EMAILS` | the Oura account emails allowed in, comma-separated |
   | `CRON_SECRET` | any long random string |
   | `DEMO_MODE` | `0` to hide the sample-data button |

5. **Deploy, then sign in with Oura.** The latest days appear within a minute. The full history imports in the background, 30 days at a time, newest first; you can use the app while it runs and it resumes if interrupted.
6. **Install it.** On iPhone: open the site in Safari, Share, **Add to Home Screen**.
7. **Add your partner.** Together, **Create an invite link**, send it. They sign in with their own Oura account (and their own membership) and choose what to share. Add their email to `ALLOWED_EMAILS` first.

Without `ALLOWED_EMAILS`, the first two Oura accounts to sign in can use the deployment and everyone after is refused.

## What is in it

Five tabs: **Today**, **Body**, **Insights**, **Together**, **You**.

| Page | What it does |
| --- | --- |
| Today | Works for any date through a week strip. A 24-hour dial of the night's stages, the day's movement and heart rate; Oura's three scores against your normal; observations; a grid of vitals; a timeline of sleep, workouts, moments and tags; Oura's bedtime window for tonight; every metric against your trailing normal |
| Body → Sleep | Stages over time, a sleep-debt ledger, bed and wake timing, a regularity index, weekend shift, readiness by bedtime, breathing disturbance and blood oxygen, any night's hypnogram with movement, heart rate and HRV |
| Body → Recovery | HRV and lowest heart rate with normal-range bands and detected level shifts, temperature, timing of the heart-rate low, strain nights with what you tagged the day before, readiness and resilience contributors |
| Body → Stress | Restored against stressed time, day labels, the cost of a short night, a balance calendar, moments and whether they help, resilience |
| Body → Activity | Steps against goal, effort through the day in METs, intensity minutes, acute-to-chronic load, activity contributors, workouts |
| Body → Heart | Hour-by-day heart-rate grid, typical day, heart rate by state, pulse wave velocity, VO2 max, cardiovascular age |
| Insights → Trends | Any of 45 metrics over any period: averages against the prior period and a year earlier, shifts, calendar, weekday and seasonal profiles, year over year, distribution |
| Insights → Lab | What moves with a chosen outcome, same day or the day after, ranked and evidence-graded; a scatter for any pair; a correlation matrix |
| Insights → Experiments | Before-and-after for changes you log, and the measured effect of every tag on the following night |
| Insights → Journal | Ninety days of tags (with notes), workouts, moments and rest days in one timeline |
| Insights → Records | Lifetime totals, streaks, personal records, year to date against last year, a twelve-month table |
| Together | Two people, opt-in per category: a shared read of the day, this morning side by side, a lights-out time that works for both, how one person's days go with the other's, shared streaks and records, head-to-head tallies, good days together, workouts done at the same time, nights side by side |
| You → Ring | A 3D ring in your finish with the battery level as a halo, drain per day, charging habits, time on the charger, ring hardware and firmware |
| You → Settings | Units, sleep need, step goal, sync status, CSV and JSON export, delete everything |

Every chart has a hover or tap readout and a table view. Explanations sit behind the small "i" beside each card's title. Line, bar, timing and hypnogram charts can also be stepped through with the arrow keys. Motion respects the reduced-motion setting.

### What each Oura API endpoint feeds

| Endpoint | Used for |
| --- | --- |
| `daily_sleep`, `daily_readiness`, `daily_activity` | The three scores and their contributor breakdowns; steps, calories, intensity minutes, targets, inactivity, non-wear |
| `sleep` | Stages, timing, efficiency, latency, overnight heart rate and HRV curves, movement, naps, breathing rate |
| `daily_stress`, `daily_resilience` | Stressed and restored time, day labels, resilience level and its three contributors |
| `daily_spo2` | Blood oxygen and breathing disturbance index |
| `daily_cardiovascular_age`, `vO2_max` | Cardiovascular age, pulse wave velocity, VO2 max |
| `heartrate` | The Today dial, hour-by-day grid, daytime heart rate, heart rate by state, workout heart rate |
| `workout`, `session`, `enhanced_tag`, `rest_mode_period` | The day timeline, Journal, moments analysis, tag effects, strain-night context |
| `sleep_time` | Tonight's bedtime window |
| `ring_battery_level`, `ring_configuration` | The Ring page and the battery chip on Today |
| `personal_info` | Sign-in identity and the profile line under You |
| Webhook subscriptions | Near-real-time updates for every collection above |

The deprecated `tag` endpoint is not used; `enhanced_tag` replaces it.

## iPhone app

`ios/` holds a native iPhone app: the site in a full-screen shell, plus Home Screen and Lock Screen widgets written in SwiftUI. Widgets read one small summary from `/api/widget/summary` with a read-only key the app obtains after sign-in. See [ios/README.md](ios/README.md) for building it on a Mac or sending it to TestFlight from GitHub.

## How the numbers are made

- **Normal range**: the mean and standard deviation of the 30 days before the day being judged. A day never counts toward its own baseline.
- **Drivers (Lab)**: Spearman rank correlation, so one wild day cannot fake a pattern. Each series is first reduced to its deviation from its own trailing 28-day mean, so two metrics that merely drift together over months do not count. P-values are multiplied by the number of pairs tested (Bonferroni). Pairs related by definition, such as a score and its ingredients, are excluded.
- **Before and after (Experiments, tags)**: difference in means with Cohen's d, a two-sided permutation p-value and a 90% bootstrap interval. Seeded, so results do not flicker between page loads. A change is called real at p < 0.1 and |d| ≥ 0.2; otherwise it is reported as no clear change.
- **Level shifts**: recursive CUSUM splitting; a split is kept only if both sides have at least two weeks of data and differ by at least 4.5 pooled standard errors.
- **Sleep need**: the 60th percentile of your sleep on nights before your better-recovered days, bounded to 7 h to 9 h 15 m; you can override it.
- **Sleep debt**: nightly shortfall against need, a long night repaying at most 90 minutes, the balance fading 15% a day.
- **Regularity**: the Sleep Regularity Index computed from bed and wake times; clock-time averages use circular statistics so they work across midnight.

Oura's own scores are shown as the API returns them. Nothing here tries to reproduce how Oura computes them.

## How syncing works

- **Sign-in** is OAuth2 authorization code flow. Access and refresh tokens are encrypted at rest (AES-256-GCM, key derived from `APP_SECRET`). Oura's refresh tokens are single-use, so refreshes happen under a database row lock.
- **Backfill** walks backwards in 30-day windows with a saved cursor. Each call to `/api/sync` does as many windows as fit in its time budget and always at least one. It stops after six empty months, or two empty months past the oldest ring setup date.
- **While the app is open** it refreshes the last few days (at most every ten minutes) and keeps the backfill moving.
- **Webhooks** (`/api/webhooks/oura`) apply single-document changes about half a minute after the Oura app syncs. Deliveries are verified by HMAC signature and timestamp.
- **A daily cron** (`/api/cron/sync`, see `vercel.json`) refreshes everyone, continues any unfinished backfill, and creates or renews the webhook subscriptions. Webhooks therefore switch on after the first cron run on a deployed HTTPS URL.
- A document type the API refuses (a scope that was not granted) is skipped for a week instead of failing the sync. If every type is refused, the app says the membership or grant has lapsed.

Raw API documents are stored as returned (`documents`), and one flattened row per person per day (`daily`) is rebuilt from them, so derived metrics can change without re-fetching.

## Oura's API terms, and what they mean here

Read the [Oura API and MCP Agreement](https://cloud.ouraring.com/legal/api-agreement) yourself; this is a summary, not legal advice.

- **No AI on API data.** The agreement bars feeding API data to any AI model. Ringside uses statistics only, no language model, and you should not paste API exports into one.
- **No replicating or competing with Oura.** This is built as a companion: it shows Oura's scores as given and adds analyses Oura does not offer. It does not copy Oura's interface or reverse-engineer its scoring.
- **Consent for sharing.** One person's data is shown to another only with that person's express consent. Here, each person signs in themselves and ticks what to share; unshared metrics are stripped on the server before any page sees them.
- **Retention and deletion.** Settings has "Delete everything", which removes all stored documents, metrics and tokens.
- **No Oura name in the app's name or logo.** Hence "Ringside".
- An unapproved API application is limited to 10 users.

## What has and has not been verified

Built from Oura's published OpenAPI specification (v1.35) and documentation, and tested against a stand-in for the API that serves generated documents in the documented shapes. **It has not yet been run against the live Oura API**, because that needs a registered application and a member account. Expect to check these on first real use:

- The exact OAuth scopes needed for newer endpoints (stress, resilience, cardiovascular age, VO2 max, ring configuration, ring battery, sleep time). Unavailable types show up under Settings, Oura connection.
- Webhook signature details (header casing, timestamp format). The code accepts epoch seconds, epoch milliseconds or an ISO date.
- Whether heart-rate and collection requests accept the ranges used (30-day windows; heart rate in 14-day slices).
- The identity of `user_id` in webhook payloads is assumed to be the `id` from `personal_info`.

## Development

```bash
npm run dev         # local server, embedded database, sample data
npm test            # 70 unit and integration tests (Vitest, in-memory Postgres)
npm run typecheck
npm run lint
npm run build
npm run demo:check  # seed the sample data and print what the analytics find
```

```
src/lib/oura/        API client, OAuth, token storage, webhook subscriptions, types
src/lib/sync.ts      backfill, recent sync, webhook events
src/lib/derive.ts    raw documents → daily metrics; heart-rate bucketing
src/lib/store.ts     document storage and daily rebuilds
src/lib/analytics/   statistics and every analysis the pages show
src/lib/demo/        the sample-data generator
src/lib/db/          schema (Drizzle) and idempotent migrations
src/components/charts/  SVG charts: line, bar, range, heat calendar and grid, scatter, hypnogram, day ring
src/app/(app)/       the pages
src/app/api/         sign-in, sync, webhooks, cron, export
```

Schema changes go at the end of `MIGRATIONS` in `src/lib/db/ddl.ts` and must be idempotent.

The design is dark-first with a light theme; each area has its own color atmosphere. Chart colors are a categorical palette validated for color-vision-deficiency separation against the app's own light and dark surfaces; identity is never carried by color alone (legends, table views, icons with status).

## Not built yet

- Push notifications for custom alerts (needs a service worker and VAPID keys; the alert rules already exist in `insightFeed`).
- A native iOS client. The server routes are plain JSON and OAuth, so one can sit on top.
- An in-app way to add tags; for now tags come from the Oura app.
