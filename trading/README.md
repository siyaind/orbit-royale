# Orbit Royale Trading Academy

## Try it locally

Use Node.js 24. From the repository root, run `npm run setup` once and then `npm start`. Open [Palm Plaza](http://localhost:3317/) and select **Academy** or **Games**. The [arena](http://localhost:3317/arena.html) works independently of WebGL.

1. Start a [lesson](http://localhost:3317/arena.html#academy). Compare two positions, answer the follow-up and try the daily challenge. Guest results stay in browser storage. Friends → Player profile lets a player link progress across browsers. Keep the linking code private.
2. Open the [XLM replay](http://localhost:3317/arena.html#replay), change leverage and check the winning receipt. The trade history is recorded. Alternate positions are hypothetical and cannot affect the ledger.
3. Choose [Liquidation Royale](http://localhost:3317/arena.html#royale) or [Bull vs Bear](http://localhost:3317/arena.html#bull) and select **Practice with bots**. XLM and BTC are available in both games. Bot play generates prices locally.
4. Open [Friends](http://localhost:3317/arena.html#friends) to create a private practice match. Invite other browser sessions using a link or code. These rooms support up to 20 people, simulated prices and points, and a Derby option. A localhost invite only works on the same machine. The original plaza rooms still hold eight people. Jockey Cup still takes two or four riders.

## What uses Stellar

The local plaza uses the original sandbox by default. The arena has a separate Testnet connection, wallet, BAY vault and balance. It supports a temporary Testnet account or Freighter. Resort passkeys do not control arena assets. The proof panel identifies prior examples from [Mirage Bay](https://github.com/siyaind/mirage-bay-stellar). Existing [XLM](src/arena-xlm-deployment.json) and [BTC](src/arena-deployment.json) contracts use the [same arena vault](src/deployment.json). Their IDs and saved transactions have been preserved. No new deployment is implied.

[Price checks](http://localhost:3317/arena.html#prices) show the signed feed. One operator signs Kraken candles with a Coinbase close comparison. Without a configured local signer, the app reads the existing signed Mirage Bay market endpoint. [Two-of-three operator tooling](ORACLE-V2.md) is separate and undeployed. The [newcomer pilot](PILOT.md) has no participant data. No mainnet, audit, demand or retention claim is made.

## Services and packaging

Local multiplayer uses SQLite in `.local/arena.sqlite`. The play page and arena run separately from the resort to preserve passkeys. For the play site, build with `npm run build:portal` from the repository root, using `trading/portal.vercel.json` as the Vercel config and only the market, leaders and presence functions. Vercel needs a separate persistent Postgres database via `DATABASE_URL`, or a dedicated coordinator using `MIRAGE_SOCIAL_URL` and `MIRAGE_SOCIAL_TOKEN`. Use a dedicated database or namespace for this app. The existing resort services remain separate. Never place private keys in client files.

The Android preview packages the Testnet resort, its proof assets and the academy client. It uses the Orbit Royale HTTPS origin. The arena uses the play site origin. Use a regular browser to test passkeys and wallet extensions. On Windows with JDK 21 and Android SDK 35, set `ANDROID_HOME` and run `.\android\build-apk.ps1`. It creates an independent local testing key under `.local` and verifies signing and alignment. WebView passkeys, extension support and device behavior require physical testing.

## Verification

Run `npm run test:arena` for rules, saved results, price checks, profiles and server tests. For the browser checks install Chromium with `npx playwright install chromium`. Run `npm run test:hub` and `npm run test:profiles` with the local server running. After building, `npm run test:rooms` starts two local frontends and an isolated coordinator. The [recorded run](proof/local-rooms.json) used 20 browser sessions with simulated rounds. They agreed on all three results. The run covered an extra seat, reload, rematch and host transfer. It did not measure public load, independent human play or simultaneous Testnet transactions.

## Attribution

The Orbit Royale team adapted the learning, trading, private practice, profile, replay and Android code from its earlier Mirage Bay project. The original [MIT notice](LICENSE) is retained. Orbit Royale remains under its repository license. The combined build adds a dedicated academy, resort navigation, service integration and local tests. The earlier public demo shows the resort release.
