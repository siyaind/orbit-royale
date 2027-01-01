# Orbit Royale

**A multiplayer resort and trading academy on Stellar Testnet.** Walk through Palm Plaza, race a friend in Jockey Cup or explore how leverage changes the outcome of an XLM trade. The seven original resort games share one chip balance. Academy practice is free and the arena has its own Testnet wallet. All chips and prizes have no cash value.

**[Play Orbit Royale](https://orbit-royale-play.vercel.app/)** · [Trading Academy](https://orbit-royale-play.vercel.app/arena.html) · [20-seat practice rooms](https://orbit-royale-play.vercel.app/arena.html#friends) · [XLM replay](https://orbit-royale-play.vercel.app/arena.html#replay)

For a quick review, [replay a two-player race](https://orbit-royale.vercel.app/?play=jockey&race=236047649507347) and check its [Testnet payout](https://stellar.expert/explorer/testnet/tx/95d81e2e8a3a872cc2484c030955812f42b14be06564233786e300d33d7d8f9d). Then change the leverage on the XLM replay and select **Check winning receipt**. The what-if result is simulated. The [recorded 2,000 BAY collection](https://stellar.expert/explorer/testnet/tx/7c819f80835655f223bef93b5f9c3c7bc34d53c9a5862dd83d78bfc18363bd38) uses the arena’s existing Testnet contracts.

The resort stays on its original domain for passkey continuity. Return to the play page for the Academy. Arena wallets, balances and private rooms are separate from the resort. The [arena guide](trading/README.md) explains the earlier Mirage Bay code, single price signer, testing limits, Android build and simulated features. The [20-session report](trading/proof/local-rooms.json) is a local browser test, not a human pilot.

[Watch the three-minute walkthrough](https://orbit-royale-play.vercel.app/demo.html) · [Android preview, captions and test reports](https://github.com/siyaind/orbit-royale/releases/tag/v1.1.0)

[Watch the original race demo on YouTube](https://youtu.be/9_tXKzRTkM0) · [Play Orbit Royale](https://orbit-royale.vercel.app) · [Race a friend](https://orbit-royale.vercel.app/?play=jockey) · [Replay the race in-game](https://orbit-royale.vercel.app/?play=jockey&race=236047649507347) · [Testnet transactions](STELLAR.md)

## Why play again?

In the [demo duel](https://orbit-royale.vercel.app/?play=jockey&race=236047649507347), Ruby Rush won the start 63–20. That huge lead earned just two points. Blue Comet saved the boost for the sprint, took the bend and the finish, and won **4–2**. If you were Ruby, where would you spend those extra points in a rematch?

- **Friends with a few minutes** can share a race link and play a two- or four-rider Cup. Each rider gets 100 stamina and one boost. Players commit before seeing each other's choices, then compare strategies in the replay.
- **Game night hosts** can start a practice room, invite up to seven friends and move between venues together. Guests can explore and play with practice chips before creating a wallet.
- **Competitive players** can enter public Cups and follow the weekly leaderboard. Unlisted races stay off the board. A community host could run a weekly challenge by sharing a replay and inviting the group to try a different strategy.

## How to run

Open [the hosted game](https://orbit-royale.vercel.app) in a browser to explore as a guest. For a local practice session, use Node 24 and run `npm run local` from the repository root. See [local setup](#run-the-local-simulator) for details.

### Jockey Cup on Stellar Testnet

Open [Jockey Cup](https://orbit-royale.vercel.app/?play=jockey) with a passkey wallet. Entry is free and requires no BAY claim. Pick public matchmaking or send an unlisted invite to friends. Anyone with the race ID can join while seats remain, and IDs are visible on Stellar. Keep your tab open for the automatic reveal.

Each browser generates a [Groth16 proof](proofs/ride.circom) that its rider followed the stamina and boost rules. The [Soroban contract](cup/src/lib.rs) verifies the proofs, scores each sector and distributes the sponsored 0.1 test XLM prize from escrow. [Inspect the demo payout](https://stellar.expert/explorer/testnet/tx/95d81e2e8a3a872cc2484c030955812f42b14be06564233786e300d33d7d8f9d) or [watch a four-rider tie](https://orbit-royale.vercel.app/?play=jockey&race=112617770473582).

To check both races directly against Stellar, use Node 24 from the repository root. No wallet or secrets are needed.

```sh
npm run setup
node stellar-client/verify-cup.mjs 236047649507347 112617770473582
```

[Race rules and proof details](CHAMPIONSHIP.md) · [Public reserves](https://orbit-royale.vercel.app/?play=reserves) · [Passkey account](account/src/lib.rs) · [Frontend](src/)

### Seven games, one play stack

Try Sunset Sevens, Blackjack, Baccarat, Craps, Poker, Roulette and Royal Derby. Reserve a stack once and switch games without signing each move. The browser can replay completed rounds against committed seeds. The operator handles moves and submits the final balance. Soroban enforces financial limits and settles the stack. The ledger is public.

In the demo, [one 2,500 BAY reservation](https://stellar.expert/explorer/testnet/tx/4df7586047cf62cb0cfdd2cf7253de6f9f37c49e698bcb9852792a9f415123c4) covered ten rounds across all seven games. [One settlement returned 2,445 BAY](https://stellar.expert/explorer/testnet/tx/5ac814f1fe969d4e5ea61ca2f4f644d6fc17bfd9f36da863267e20f8886bf9e5) to the wallet.

#### Cashier walkthrough

1. Open the [cashier](https://orbit-royale.vercel.app/?play=cashier) in a full browser tab with a device lock and passkey support. Select **Create passkey wallet** once. Returning players use **Use existing passkey** on the same site.
2. Claim the welcome allocation. To check the exchange first, redeem 1,000 BAY for 1 test XLM and buy the BAY back. Each transfer requires a passkey approval.
3. Choose **Enable Testnet play**, select a BAY stack, then **Reserve**. The browser and operator commit seeds before play. The onchain grant allows 20 reservations and 10,000 BAY over 30 minutes. A single reservation supports all seven games without signing or waiting for Stellar between moves.
4. Choose **All seven games**. Play up to 64 rounds in 12 minutes. Return to **Cashier → Settle** to credit the remaining stack. Open **Verify rounds & receipts** and download the proof before starting a new stack. After 15 minutes an unsettled stack can only recover its original stake.
5. Use Jockey Cup for multiplayer on Stellar. For other multiplayer modes, disconnect the cashier and use practice chips. Hosted practice rooms are in memory and can split across server instances. Testnet tables are individual and poker uses Sol.

[Hybrid protocol, live receipts and verification](HYBRID.md) · [Soroban session contract](hybrid/src/lib.rs)

This is an unaudited Stellar Testnet demo. The contracts cannot resolve disputed off-chain moves. The separate [privacy experiment](https://orbit-royale.vercel.app/?play=lab) runs locally with sample amounts and cannot move live chips.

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

## License

Orbit Royale is free software under the [GNU General Public License, version 3 only](LICENSE) (`GPL-3.0-only`). It comes without warranty.

Third-party software, fonts and icons retain their own licenses. The browser build includes the notices for Three.js, Lucide and Outfit. The Testnet build also serves the [snarkjs license](https://orbit-royale.vercel.app/proofs/COPYING). The proof circuits use [circomlib](https://github.com/iden3/circomlib).
