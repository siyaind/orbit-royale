# Orbit Royale hybrid play

[Cashier](https://orbit-royale.vercel.app/?play=cashier) · [Session contract](https://stellar.expert/explorer/testnet/contract/CD45FEJADU2YAQGZZ5OC433O75LOOGY2EN6XVJMMZ5VDUE24GV4CULOE) · [Source](hybrid/src/lib.rs) · [Game verifier](engine/fair.js)

All assets are Stellar Testnet demo credits with no cash value. Practice chips are a separate simulator.

## Play and settle

1. Sign in with a passkey and claim your welcome allocation if eligible. **Enable Testnet play** authorizes a temporary key. Choose a stack and click **Reserve**. The cashier labels the remaining onchain balance separately from the stack available for play.
2. Use **All seven games** or press G outside the cashier. Play any mix of Royal Derby, roulette, poker against Sol, blackjack, craps, baccarat and Sunset Sevens. Finish an active hand or race before switching tables. Leave to return to the plaza.
3. The first 12 minutes allow up to 64 rounds. With three minutes remaining, finish the last round and select **Settle**. The worker attempts automatic settlement after 13 minutes 20 seconds when scheduling succeeds. It stands in blackjack, completes the current craps line with no extra field stake, allows poker to time out and resolves timed tickets. Settlement must reach Stellar before the 15-minute deadline. Reservations count toward the passkey grant. Individual moves do not.
4. Open **Verify rounds & receipts**, review the round list and download the proof. Save it before opening a new stack. Proofs include public wallet identifiers, moves and cards. Keep them private unless you intend to share them.
5. Return BAY to test XLM in the cashier if desired. Recover a disconnected game using the same passkey on the same site. Refresh balances and resume the active game. A stale tab cannot overwrite a newer state. Avoid opening the same stack in multiple tabs.

If no settlement lands, the original vault allows a refund of the **original reservation only** after expiry. Offchain wins can be lost in that case. Refresh balances to check eligibility. The service cannot guarantee that a delayed job, a Testnet outage or an expired ledger entry will resolve in time. Never repeat a reservation solely because the response was lost.

## Verify independently

Install the dependencies with `npm run setup` on Node 24. Supply the file downloaded from the cashier.

```sh
node stellar-client/verify-hybrid.mjs /path/to/orbit-session.json
```

The CLI reads Stellar Testnet directly. It compares the deployed hybrid and vault WASM to the checked-in code, reads the onchain session record, replays every move with the shared engines, checks the digest and payout, and checks that the underlying reservation is closed. It ignores the file's supplied record when obtaining the chain anchor. No private key is needed. The in-game verifier uses a record relayed by the game service. The CLI provides an independent check. The current engine version must match the one that created the proof.

## What is committed

- The server chooses a 32-byte secret and hashes it 64 times with SHA-256. The browser independently chooses 32 bytes using Web Crypto and sends only its SHA-256 hash. The [gateway](hybrid/src/lib.rs) records both commitments, stack, player and deadline in the same transaction as the vault reservation. Both operator and temporary session key authorize that call.
- After reservation confirmation the browser reveals its contribution. Round n reveals the nth preimage only when that round ends. Hashing the preimage n times must reach the original root. Reusing a prior reveal cannot predict the next preimage.
- The [shared engine](engine/fair.js) derives each round key using HMAC-SHA256 over a version tag, browser contribution, reservation ID, round number and game. Consecutive HMAC blocks provide unsigned big-endian 32-bit words. Rejection sampling avoids modulo bias. Race form uses a separate public stream. Each hybrid baccarat hand starts with a fresh eight-deck shoe. Each hybrid roulette round allows one placement.
- The round transcript contains the initial stack, game, moves, timestamps, revealed seed, public result, stake and gross return. The cashier checks the SHA-256 digest of canonical JSON and the ending balance before settlement. The signed close transaction atomically stores the digest and credits the vault balance. It never publishes the full transcript.
- The existing immutable [vault](stellar/src/lib.rs) has seven risk buckets. The gateway uses bucket 1, the existing 60× maximum, for the entire reservation. A vault explorer may describe this as slots. The parent invocation identifies it as a hybrid stack. The service rejects stakes exceeding conservative exposure limits. Legacy Derby tickets can still be inspected separately.

## Trust and storage

This is a commit–reveal game with independently replayable outcomes. Soroban verifies authorization, reserve limits, deadlines and financial settlement. It does not execute the seven game engines or adjudicate disputed moves. A malicious operator could withhold a reveal, censor or misreport an action, or use its existing vault authority to bypass the gateway. A valid replay proves consistency with the committed seeds and recorded inputs. It cannot independently prove the player intended those inputs. There is no trustless dispute resolution or guaranteed recovery of unposted winnings.

The latest session is AES-256-GCM encrypted on the server and stored in a private Vercel Blob object per player. The service can decrypt it. Compare-and-swap uses the prior object ETag. A failed acknowledgement is reconciled using the exact encrypted payload. Public Stellar amounts and addresses are visible. The operator and sponsor are trusted Testnet infrastructure. The server accepts passkey-bound sessions and the settlement worker validates an authenticated job scoped to one reservation. The local Testnet server defaults to in-memory storage without a queue. Closing it loses in-progress stacks. Always settle first.

## Test runs

The first hybrid Testnet run used one [5,000 BAY reservation](https://stellar.expert/explorer/testnet/tx/9ac8586abf246e32f68d14a012105886fbdd1b8fcd236646fa0c9caf1e34452f) and one [5,025 BAY settlement](https://stellar.expert/explorer/testnet/tx/f1623d25abe2d3ae49efeb8c1928ec369f5ccbf73afdf6f2f460b7ecd48e93d2) for all seven games. A separate read-only verifier checked session 38 and both deployed contracts.

Hosted session **42** played all seven games with one [5,000 BAY reservation](https://stellar.expert/explorer/testnet/tx/5879231205390613ebcba21e2aa0810f08e685562212b1815c74266f98404adf) and a [4,950 BAY settlement](https://stellar.expert/explorer/testnet/tx/c396ceefb50abace82f38af4d5f2ac84ffb856f826ffb9233b4202457d532387). The browser reconnected after slots. The wallet finished with 9,950 BAY. A separate cashier UI test verified [session 43](https://stellar.expert/explorer/testnet/tx/ec1bf2bf7b471eb783329e6859a373e66315bf16d449d3bd1c566e157b6b0330) before and after settlement.

See [STELLAR.md](STELLAR.md) for deployment and live tests.
