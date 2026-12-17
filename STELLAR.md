# Orbit Royale on Stellar Testnet

[Open the cashier](https://orbit-royale.vercel.app/?play=cashier) · [Public deployment manifest](stellar-client/testnet.json) · [Test receipts](stellar-client/receipts.json)

## Deployment

See [Jockey Cup](CHAMPIONSHIP.md) for multiplayer rules, zero-knowledge verification and Testnet receipts. Rebuild the Cup after deploying the vault and hybrid gateway for a separate instance.

- Vault [CBL3KFXSJLYPBDBJ4OWI75BNTPROOMXKYACPN44KTM73JNWMJXCKKZSY](https://stellar.expert/explorer/testnet/contract/CBL3KFXSJLYPBDBJ4OWI75BNTPROOMXKYACPN44KTM73JNWMJXCKKZSY)
- [Upload vault code](https://stellar.expert/explorer/testnet/tx/4eb37446231e2d753cdc4ca12318f68d54a557058911d72fef0a386ce359ffae) · [Create vault](https://stellar.expert/explorer/testnet/tx/efdf74f7e7ee27e8f44d40bb43b6bec9bf5210dea9dd0a6fd4e39a9ee29c703a) · [Fund with 9,500 test XLM](https://stellar.expert/explorer/testnet/tx/0ac2e6f3832205bda1e75833fdcea73794abba708acb35e5294d31b374cdcb4b) · [Upload passkey account code](https://stellar.expert/explorer/testnet/tx/c7de19675dca3c8529ec4a5a1cd41084e51eead601546f8fd836ab8e2d373fe8)
- Test account [CCKWCQJ2I732E4I66P4S3PNKSQQQ4ASAYWG2EZXDQFTCRT5INWT54LIN](https://stellar.expert/explorer/testnet/contract/CCKWCQJ2I732E4I66P4S3PNKSQQQ4ASAYWG2EZXDQFTCRT5INWT54LIN)

## Hybrid gameplay

[Session gateway](https://stellar.expert/explorer/testnet/contract/CD45FEJADU2YAQGZZ5OC433O75LOOGY2EN6XVJMMZ5VDUE24GV4CULOE) · [Deployment manifest](stellar-client/hybrid.json) · [Hybrid design and verification](HYBRID.md)

All seven games share one reservation and one combined settlement. In the demo, session 49 [reserved 2,500 BAY](https://stellar.expert/explorer/testnet/tx/4df7586047cf62cb0cfdd2cf7253de6f9f37c49e698bcb9852792a9f415123c4) at ledger 6,299,539 and [returned 2,445 BAY](https://stellar.expert/explorer/testnet/tx/5ac814f1fe969d4e5ea61ca2f4f644d6fc17bfd9f36da863267e20f8886bf9e5) at ledger 6,299,593. The session covered ten rounds. The separate vault tests below exercise individual wagers.

## Vault tests for individual wagers

The test used a Chromium virtual passkey, the browser wallet transport, the game service and real Testnet transactions. The numbers below link to individual ledger transactions. The passkey account redeemed 1,000 BAY for one test XLM and bought the BAY back before playing. Each row shows one charge and the gross return. Poker had two charges in one hand.

[Account](https://stellar.expert/explorer/testnet/tx/94561dd75b704202498c76cb31db292caae46b7f8361686cce238b309c344d91) · [Claim](https://stellar.expert/explorer/testnet/tx/15ecb182561de2d61a805f072a00e735d63ca32fa5f1989cef756fd39b6baea5) · [Redeem](https://stellar.expert/explorer/testnet/tx/af0ae4e2eb59215609398528590f81856b82f7da2d65a7c7b7f070f6e6f2d653) · [Buy](https://stellar.expert/explorer/testnet/tx/adac0684eedbd1b696170855c3c41bb5913d976912639d16564cb19e4441aa1e) · [Authorize play](https://stellar.expert/explorer/testnet/tx/efaabb9b32d4eb7d59ff73e3c6a19dba48ba5de33202e68781817e4f9e800060) · [Session key](https://stellar.expert/explorer/testnet/tx/692da0624bb45c943288d64564bb1049d7163cf67b47c300f39860815564b295) · [Revoke](https://stellar.expert/explorer/testnet/tx/19ddeaf625da5d20c43da9c442639f5de84650ae85f23d5fc47481e77d9a5df4)

| Game | Stake in BAY | Payout in BAY | Wager ledger | Settlement ledger |
|---|---:|---:|---:|---:|
| Slots | 10 | 10 | [6292548](https://stellar.expert/explorer/testnet/tx/a319ee2a559b77c9cf531df3c8d1b5574c7ce0f05f2cc103dd1f0d6dbd5263f6) | [6292549](https://stellar.expert/explorer/testnet/tx/62fc9385dc18923be2aa1067f3e7241217eaf084a897d661ab1340bd676f85b2) |
| Baccarat | 10 | 20 | [6292552](https://stellar.expert/explorer/testnet/tx/4bc92178f4da5f288eaab7de17968a8f0c6b1da57b2876b533e779b40106b24d) | [6292553](https://stellar.expert/explorer/testnet/tx/7cc640b320f8296d7401519dfaf93318448ece7a7c5a596b057a5c133cc36a30) |
| Blackjack | 10 | 20 | [6292555](https://stellar.expert/explorer/testnet/tx/ffa893179080c813e96e550ace604c037c92feac7ffa3ebb60e5aa5f29fc7417) | [6292556](https://stellar.expert/explorer/testnet/tx/0fabc6a5b4659b85231aa95ae15b5f5003d86ade00ac95abcd5d635f3148470d) |
| Craps | 10 | 0 | [6292558](https://stellar.expert/explorer/testnet/tx/09dd82e5e66f65e1986fbf58ddcd9e4f1a49858d48721430d1def17ad11cbd50) | [6292559](https://stellar.expert/explorer/testnet/tx/9b7e45a8f9508e44f6f6c3568d12e8341dec44eb021ac30359618f136f9bcca5) |
| Poker | 10 | 20 | [6292562](https://stellar.expert/explorer/testnet/tx/ade93f96681e9b42d6f1b075c7afd784f79a3c134e5702611dde8d2d614dd06d) | [6292567](https://stellar.expert/explorer/testnet/tx/df44ce9fdbe049c81b4cbc99ca6afb3a80fa12820bf9a5d675f1f0ce7fae1788) |
| Poker | 10 | 20 | [6292565](https://stellar.expert/explorer/testnet/tx/c95bee28a9a01e3cacfbc3b137135f8cb7d5ef4456f3167e0deb11258298710a) | [6292568](https://stellar.expert/explorer/testnet/tx/b9fa88ee3d84702da17d8dc1f835a4cfbd057a981d3f15f48239894884f708a7) |
| Roulette | 10 | 0 | [6292570](https://stellar.expert/explorer/testnet/tx/2ccc1635fb1d6e4160a1e3b141978c19f0e9e2754c4ae723acc97c7070dbeba6) | [6292575](https://stellar.expert/explorer/testnet/tx/0a0f5b20e8ac0c96dd12e48b13a09e0594e53481734ebadad8ef97f6a8624f91) |
| Derby | 10 | 37 | [6292577](https://stellar.expert/explorer/testnet/tx/b6f280de854b5cfc580272b2ecc4cf13b9e496914645f9ae9e4ae4d09f542c9c) | [6292590](https://stellar.expert/explorer/testnet/tx/d1bafe075a684e16450e9a70655affd049c727005de546d7d1c5c3951060f4fc) |

The wallet went from 10,000 to **10,047 BAY** with no pending wagers. The test revoked gameplay authorization. Run `node stellar-client/verify-receipts.mjs` after setup to compare the deployed vault and wallet byte-for-byte with both checked-in WASM files, query the public RPC, check success and ledger numbers, decode vault calls, match each wager to a settlement and recompute the ending balance. RPC history is time-limited. A Testnet reset or history cutoff can make old records unavailable.

## Architecture and trust

- [Passkey account](account/src/lib.rs) verifies a WebAuthn ES256 signature on the Soroban authorization payload. The signed data must match the origin, relying party, challenge, user presence and verification flags. The account limits contract interactions to this vault and the native asset contract. Each credential is tied to its origin, including the development port. There is no password fallback or recovery service.
- [Browser transport](wallet/wire.js) creates a non-exportable Ed25519 key per play session. The operator funds the temporary Stellar account with 1.1 test XLM after the grant. The session can stake at most 10,000 BAY in 20 stack reservations over 30 minutes. It cannot authorize a withdrawal. Claims, exchanges, grants and revocation require a passkey. The app and backend must be trusted to present the correct signing request. Passkey prompts do not decode transactions.
- **Cashier → Play Blackjack** opens a Testnet seat using the passkey session independently of the practice-room connection. Derby playback spreads 22 seconds of racing over 24.4 seconds to absorb network jitter. Ticket sales close on the original clock. The result panel waits for the server to confirm the return.
- **Cashier → Verify rounds & receipts** shows the current stack’s Derby picks, winners and returns. **Cashier → Legacy Derby tickets** reads up to 12 of the signed-in wallet’s Derby tickets from the last 5,000 Testnet ledgers. It pairs vault wager and close events by account and ticket ID. A zero return is distinct from an unavailable return. Credits go to the BAY balance. Test XLM requires a separate exchange. The vault does not record the horse, odds or winning order. Saved labels for these older tickets are device-local. They cannot independently prove a legacy race outcome.
- [Vault](stellar/src/lib.rs) holds native test XLM and tracks nontransferable BAY. It limits welcome claims to one per address, ten per UTC hour and 200 in total. Multiple accounts per person remain possible. The 100 million BAY cap is inventory capacity. All circulation, promotional allocations and worst-case open payouts must fit the actual reserve. The cashier exchanges whole BAY at 1,000 per test XLM. No mainnet or real-value redemption is available.
- [Game service](stellar-client/hybrid-table.js) runs individual Testnet tables. A private encrypted Vercel Blob saves each accepted action. A player can reconnect with their passkey, inspect the stack and finish the same round. The browser session expires after one hour. Practice remains separate.
- The server schedules a signed, session-specific Vercel Queue message at activation. Scheduling and delivery are best effort. Settle explicitly before the deadline. The cashier checks saved reservation IDs against the vault and removes closed IDs. Only outstanding stakes qualify for refunds after 900 seconds.
- [Verifier](stellar-client/verify-hybrid.mjs) compares a downloaded proof against the ledger. See [the protocol guide](HYBRID.md) for operator trust, timing, exposure controls and limitations. No audit or mainnet support.

## Run a separate Testnet instance

Use Node 24 and npm. Run `npm run setup`. The compiled vault and wallet are in [stellar/artifacts](stellar/artifacts). To rebuild with Stellar CLI and Rust, follow [the vault guide](stellar/README.md), run `npm run test:soroban` and then `sh account/build.sh`.

1. Create two dedicated, disposable Stellar Testnet keypairs. Fund their public addresses using [Friendbot](https://developers.stellar.org/docs/networks). The sponsor needs over 9,510 test XLM plus fees. Never use a mainnet key.
2. Create a private directory outside the checkout. Store each secret seed in a file named `sponsor` or `operator`, readable only by you. Set `ORBIT_KEYS` to that directory. Keep the generated deployment checkpoint with the same keys.
3. Run the commands below from your own checkout. Deployment creates a new vault, transfers 9,500 test XLM and writes your own public IDs to `stellar-client/testnet.json`. Keep this project's original receipt fixture paired with its original manifest for verification.

```sh
export ORBIT_KEYS="$HOME/.orbit-testnet"
node stellar-client/deploy.mjs
(cd hybrid && stellar contract build)
cp hybrid/target/wasm32v1-none/release/orbit_hybrid.wasm stellar/artifacts/
node stellar-client/deploy-hybrid.mjs
(cd cup && stellar contract build)
cp cup/target/wasm32v1-none/release/orbit_cup.wasm stellar/artifacts/
node stellar-client/deploy-cup.mjs
npm run testnet
```

Open http://localhost:3325. For Vercel, connect a private Vercel Blob store with `BLOB_READ_WRITE_TOKEN` and enable the queue trigger defined in `vercel.json`. Import the project root and set the two production-only sensitive values `ORBIT_SPONSOR` and `ORBIT_OPERATOR` to the respective Testnet seeds. [vercel.json](vercel.json) selects the Testnet build. The default approved origin is the project's production URL. For a custom host set `ORBIT_ORIGIN` to its exact HTTPS origin without a trailing slash. Preview domains and other hosts cannot use production passkeys.

## Testing

- `npm run verify` runs the offline build, engine, routing, wallet and adapter checks. Wallet tests require Python Playwright and Chromium.
- `npm run test:soroban` exercises the contract and compiled vault in the Soroban test host.
- To run a **live** seven-game check against your own running deployment, use `ORBIT_LIVE_TEST=1 python3 test/hybrid.py`. It uses a disposable virtual credential, consumes a welcome allocation and pays sponsored Testnet fees. Set `SITE` to your HTTPS origin to override localhost and `CHROMIUM` to override /usr/bin/chromium. The test invokes the game protocol directly through a browser. It does not automate every 3D control.
- To check the 3D client, run `ORBIT_LIVE_TEST=1 python3 test/testnet_ui.py` separately. This consumes a fresh allocation, checks both exchange directions, plays a 10 BAY spin and opens the cashier from the balance button to confirm the settlement link. Use `SITE` and `CHROMIUM` as above.
- To check claim recovery, run `ORBIT_LIVE_TEST=1 python3 test/claim_recovery.py`. This registers one disposable wallet, reconnects with the same passkey, closes the game socket before approval, discards the completed HTTP reply, verifies that only one claim was submitted and opens a table. To test a forced disconnect in the 3D UI check, also set `ORBIT_DROP_SOCKET=1` when running `test/testnet_ui.py`. Both tests use real Testnet allocations.

- To check timed round recovery with real Testnet transactions, run `ORBIT_LIVE_TEST=1 python3 test/round_recovery.py`. It uses a fresh promotional allocation and a 1,000 BAY stack. It places one 500 BAY Derby bet, disconnects twice, then verifies one combined settlement.
- Set `PROOF_PATH` to a private path outside this repository while running `test/hybrid.py` to save the proof. Then run `node stellar-client/verify-hybrid.mjs /path/to/proof.json`.
