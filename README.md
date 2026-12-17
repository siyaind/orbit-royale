# Orbit Royale

[Play Orbit Royale](https://orbit-royale.vercel.app) · [Stellar Testnet transactions](STELLAR.md) · [Vault source](stellar/src/lib.rs) · [Passkey account](account/src/lib.rs) · [Frontend](src/)

Explore Palm Plaza, meet friends, and play seven games with one BAY balance. The Testnet cashier supports account creation, a one-time 10,000 BAY welcome allocation, sponsored gameplay and two-way exchange at 1,000 BAY per test XLM. All assets have zero cash value. The ledger is public.

## Jockey Cup on Stellar Testnet

[Race a friend](https://orbit-royale.vercel.app/?play=jockey) · [Replay the four-rider tie](https://orbit-royale.vercel.app/?play=jockey&race=112617770473582) · [Public reserves](https://orbit-royale.vercel.app/?play=reserves) · [Protocol and live receipts](CHAMPIONSHIP.md)

Two or four players split 100 stamina across three sectors, choose one boost and commit a plan from the browser. A [Groth16 circuit](proofs/ride.circom) proves the allocations are legal. The [Soroban contract](cup/src/lib.rs) checks the proofs, scores each sector and awards a sponsored 0.1 test XLM from escrow. Entry is free. A passkey wallet can join without a BAY claim. Unlisted invites are discoverable on the public ledger. Keep your original tab open for the automatic reveal.

**How to run** — Open either of the links above. To independently check two completed Cups, use Node 24 and run `npm run setup && node stellar-client/verify-cup.mjs`. No wallet or secrets are needed for verification. The downloadable code also includes a [local privacy experiment](https://orbit-royale.vercel.app/?play=lab) using sample note amounts. It cannot move live chips.

**Project history** — Orbit Royale builds on our existing resort art, map and game engines. The Stellar passkey accounts, Testnet vault, hybrid settlement and proof-backed Cup are described separately so reviewers can identify the Stellar work.

## Try the hosted game

1. Open the [cashier](https://orbit-royale.vercel.app/?play=cashier) in a full browser tab with a device lock and passkey support. Select **Create passkey wallet** once. Returning players use **Use existing passkey** on the same site.
2. Claim the welcome allocation. To check the exchange first, redeem 1,000 BAY for 1 test XLM and buy the BAY back. Each transfer requires a passkey approval.
3. Choose **Enable Testnet play**, select a BAY stack, then **Reserve**. The browser and operator commit seeds before play. The onchain grant allows 20 reservations and 10,000 BAY over 30 minutes. A single reservation supports all seven games without signing or waiting for Stellar between moves.
4. Choose **All seven games**. Play up to 64 rounds in 12 minutes. Return to **Cashier → Settle** to credit the remaining stack. Open **Verify rounds & receipts** and download the proof before starting a new stack. After 15 minutes an unsettled stack can only recover its original stake.
5. Use Jockey Cup for multiplayer on Stellar. For other multiplayer modes, disconnect the cashier and use practice chips. Hosted practice rooms are in memory and can split across server instances. Testnet tables are individual and poker uses Sol.

[Hybrid protocol, live receipts and verification](HYBRID.md) · [Soroban session contract](hybrid/src/lib.rs)

For the original seven tables, players can replay every completed round against the committed seeds. The operator still handles moves, timing and submission of payouts. The contracts enforce financial limits but cannot resolve disputed moves. This is an unaudited Stellar Testnet demo.

## Run the local simulator

The default local build runs entirely offline after installation. This section and the friends instructions below describe the simulator. For a real Testnet setup see [STELLAR.md](STELLAR.md).

Use Node 22+ with npm. From the project root run `npm run local`. This installs dependencies and opens the server at http://localhost:3317. Use `npm start` on subsequent launches. Use the same browser profile and hostname each time. A passkey requires WebAuthn user verification. A guest can visit every game with a separate practice balance. For a separate sandbox set both PORT and BAY_STATE.

1. Open **Cashier** or walk to the gold kiosk at Palm Plaza and press E. The map shows the route.
2. Select **Create passkey wallet** and approve the device prompt. Returning players select **Use existing passkey**.
3. Claim 10,000 BAY once. Enable gameplay for 20 actions or 30 minutes. Each cashier operation still needs a fresh passkey. Gameplay permissions never authorize withdrawals.
4. Press G and pick a venue. Try a spin, a Derby ticket, or heads-up poker. Guest chips cannot enter the BAY ledger. Guest and passkey poker queues are separate.
5. Click the balance in a game to open the cashier. Redeem 1,000 BAY for 1 simulated XLM, then buy the chips back. A one-time sandbox faucet supplies 10,000 simulated XLM. No Friendbot call is made.
6. Review **History** and **Treasury**. Download a reserve snapshot and check the arithmetic locally. A snapshot is unsigned and does not authenticate its source or prove a game was fair.

## Play with friends

1. Press **L** or select **Friends** at the top of the plaza. Choose **Create room** and **Copy invite link**. A room holds eight people including the host.
2. For a quick test, open the link in a fresh tab on the **same computer**. Guests use separate practice balances. The same passkey account can play in one tab at a time. A friend can also paste the link or all 24 characters into **Have an invite?** on the same server.
3. Look for the green dot on the smile button. In the plaza, choose everyone within 8 metres or a specific player, then pick one of eight emoji. Tap a received reaction to reply directly. The lobby has a mute option. A free-roaming friend in a private room has a **React** button nearby or a **Walk to** button farther away. The route uses their last location.
4. Press **G** to take a seat. Friends can select **Follow** beside your name to open that game. In poker, one person selects **Find a player** and the other selects **Join**. Both should use practice chips or both should use BAY. Active poker hands have separate reaction audiences. Other venues share reactions with players at that game in the same room.
5. Use **Leave** at the table, then open **Private** and choose **Return to public**. Resolve active Derby or roulette tickets first. Changing rooms clears the current tournament entry. XP, profile, balance and individual hands stay with your account.

Poker supports live heads-up hands. Roulette and Derby have shared timed rounds. Slots, blackjack, baccarat and craps accept individual wagers. Following someone opens the venue and does not spend chips or automatically match a specific poker opponent.

An invite is a bearer link. Anyone who has it can join while there is space. The host can replace the invite to invalidate the old link. Existing members stay. If the host departs, another connected player inherits the role. Empty rooms expire after 30 minutes. A disconnected player's active seat or unsettled ticket can temporarily hold a place. The roster shows online players. The server operator can read the local state file. Keep it private.

## Optional play on a trusted local network

The default server listens on 127.0.0.1 only. A localhost link opened on a phone points to that phone. To use separate devices on one trusted network, the host can explicitly enable HTTPS LAN mode. No public deployment, Redis or account is required.

1. Use a private IPv4 address assigned to your computer. Configure local DNS so a name such as `orbit.test` resolves to it for all players.
2. Supply a current TLS certificate with that exact DNS name in its subject alternative names. Its issuer must be trusted by each player device. Keep the matching private key outside the project on the host. Never send it to players.
3. After setup, start the server with these four settings, substituting your own values.

```sh
ORBIT_LAN_HOST=orbit.test ORBIT_LAN_IP=192.168.1.25 \
ORBIT_TLS_CERT=/path/to/leaf-chain.pem ORBIT_TLS_KEY=/path/to/key.pem \
npm start
```

4. Each player opens the HTTPS address printed in the terminal, for example `https://orbit.test:3317`. Create a room on that server and share its invite. Keep access inside the trusted network. Avoid public tunnels and port forwarding.

LAN mode uses a separate `.bay-lan-state.json` and passkey registry by default. Localhost credentials cannot authorize a different relying-party hostname. Guests can play without passkeys. For a private test, two browser tabs on localhost are the simplest setup.

## Verification

- `npm test` exercises game rules, routes, guest multiplayer, the shared wallet and reserve limits. It requires OpenSSL for disposable TLS tests.
- `npm run verify` also builds the app and runs virtual passkey and Stellar SDK tests. Chromium at /usr/bin/chromium, Python 3 and the Playwright Python library are required for browser tests.
- `npm run test:soroban` from the project root builds the contract and runs Soroban tests. See [Rust setup](stellar/README.md). This warms Cargo's local cache for History → Replay balance in Soroban.
- With an otherwise empty local server running, use `npm run test:friends` to exercise guest identity, two browser tabs, emoji replies, private poker, mobile layout, link replacement and invalid invite recovery.
- With a disposable local server running, use `npm run test:browser` for an end-to-end browser check. Set CHECK_RUST=1 after compiling Rust to include a local replay. The test registers a fresh virtual passkey and uses a promotional allocation.

## Local simulator boundaries

The [game server](server.mjs) uses a file-backed [local ledger](engine/bank.js) and server-side randomness. Every wallet uses 1,000 BAY per simulated XLM. Initial backing is 9,500 XLM, including 2,000 XLM for bonuses. Issuance is capped at 100 million BAY, constrained by reserve coverage. Actual circulation depends on funds and allocated balances. BAY is a nontransferable vault balance. The welcome cap is 200 accounts, with ten claims per UTC hour and no proof of unique people. The faucet is simulated and separate from the casino reserve.

[Local WebAuthn](wallet/README.md) verifies device signatures and derives the predicted Testnet contract address. No smart account is deployed. Browser sessions expire after 12 hours or a server restart. Keep .bay-state.json and its .passkeys file together and private. Losing the passkey can prevent recovery. No production credentials are needed.

The optional balance replay invokes the actual Rust vault in a fresh Soroban test host with mocked authorization and an isolated reserve. It groups recorded payouts by game and compares final chip and XLM values. Requires a complete history of 1–79 entries and no pending game liabilities. It cannot validate the randomness, original signatures, order of settlements or the aggregate reserve.

For the hosted path see the [vault](stellar/README.md), [transaction builder](stellar-client/README.md), [browser wallet](wallet/wire.js), [settlement engine](stellar-client/hybrid-table.js) and [WebSocket service](api/stellar.js).

## Provenance

This edition adapts our previously developed resort environment, game engines, table art, navigation and multiplayer code. This edition adds private rooms, proximity reactions, the physical kiosk, passkey accounts, shared BAY economy, treasury controls, Rust vault, Stellar transaction adapters and verification tooling. Fresh checkout timestamps do not indicate original authorship dates. No earlier Zama or Sepolia transaction is evidence of Stellar execution.
