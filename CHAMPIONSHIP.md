# Jockey Cup

[Play](https://orbit-royale.vercel.app/?play=jockey) · [Watch a tied Cup](https://orbit-royale.vercel.app/?play=jockey&race=112617770473582) · [Reserves](https://orbit-royale.vercel.app/?play=reserves) · [Soroban code](cup/src/lib.rs) · [Proof circuit](proofs/ride.circom)

## A match with friends

Two or four people use separate passkey accounts. Choose public matchmaking or create an unlisted Cup and give friends the invite link. Unlisted IDs are public on Stellar and anyone with the ID can join while seats remain. The host has no discretion over the result. One wallet gets one seat per active race. A person with multiple wallets can still occupy multiple seats.

Entry is free. The sponsor initially funded 10 test XLM in a separate [Cup contract](https://stellar.expert/explorer/testnet/contract/CBWYIALD5FR7JDUD63FCX6RT3KBYO5F4HVRMXFMMA4UHZGOJ3BSD76FN). Each Cup locks 0.1 test XLM from that balance. The BAY vault, its deposits and players' stacks do not fund this competition. Test assets have zero monetary value. Funding is finite.

1. Sign in or create a passkey. Approve a temporary rider key if prompted. This reuses the vault's existing permission with a 1 BAY budget below the 10 BAY stack minimum. Existing valid game keys can also enter. Joining does not debit BAY.
2. Divide 100 stamina among break, bend and sprint, and place one +8 boost. Against each opponent, a higher power in a sector earns two points, an equal power earns one, and a lower power earns zero.
3. Lock your plan. All seats must fill in five minutes. Each browser stores the proof locally. Stay on the race page so the browser can submit the reveal once all entries are committed. To reconnect use the same browser storage, origin and passkey. The reveal window lasts 150 seconds. Clearing storage before reveal risks forfeiting the race.
4. Soroban verifies each proof. The final reveal atomically scores and pays the winner. Ties split the prize in whole stroops. Any remainder stays in escrow. Unrevealed entries receive nothing. A timeout pays eligible revealers, including a sole valid revealer. An incomplete field or zero reveals releases the unused prize. The hosted queue attempts cleanup and any account can invoke `timeout` after the deadline.
5. Watch the 3D replay and see sector powers, scores and payouts. The race is a live simultaneous planning contest. The finish animation visualizes the verified result. Players cannot steer during playback. Public races contribute to the weekly leaderboard within the available RPC history. Unlisted races are omitted.

## Verification

The [browser worker](proofs/worker.js) uses Circom and snarkjs Groth16 over BN254. The private witness is three nonnegative integer allocations summing to 100, a one-hot boost and a 240-bit random salt. The circuit yields a Poseidon commitment and a packed vector of effective powers. A public context binds the proof to the wallet address and 64-bit race ID. The contract derives the context independently and verifies the pairing equation with a compiled-in key. The contract reads the active vault signer and requires its authorization for entry. Anyone may relay a valid reveal. The server cannot provide a substitute score or change an accepted payout.

The race ID, addresses, commitments, powers after reveal, scores and payouts are public. Powers can imply details of the underlying allocation. Results are deterministic. No random draw or price oracle is involved. The application trusts the browser code and RPC for presentation and prompt timing. A dishonest or unavailable relay could delay a reveal. This proof system applies to Jockey Cup. The seven original games retain [hybrid settlement](HYBRID.md).

This Testnet ceremony was generated locally with fresh entropy for phases 1 and 2. It has no independent participants and no audit. Do not use it for real assets. The verification and proving keys, circuits and WASM are checked in. A new setup produces different keys and requires a new deployment. The browser serves the snarkjs license at `/proofs/COPYING`. See [the upstream source](https://github.com/iden3/snarkjs).

### Live records

- [Contract deployment](https://stellar.expert/explorer/testnet/tx/906db18b1ed9b493db91eeba4551f6db3a0608f9c60c8112929df76876381843) and [10 test XLM funding](https://stellar.expert/explorer/testnet/tx/0a2492ffc298d03394bc6a90ff7c9bbc47bc2b879e79d66163c25258414d066a)
- [Duel 106355240020897](https://orbit-royale.vercel.app/?play=jockey&race=106355240020897) scored 2–4 and [paid 0.1 test XLM](https://stellar.expert/explorer/testnet/tx/324e86b41fe9c5e80dde49486e4ec3525fa0a62ba8b21f5bf7502806c489cb75).
- [Cup 112617770473582](https://orbit-royale.vercel.app/?play=jockey&race=112617770473582) scored 8–8–10–10 and [paid 0.05 test XLM to each winner](https://stellar.expert/explorer/testnet/tx/6e670575c7b11a02d11e60acb7de46c615b8e0117eeb272798ea2173d9761e7a).

The [live two-browser test](https://orbit-royale.vercel.app/?play=jockey&race=251489235070556) registered separate virtual passkeys, joined via the visible controls and checked the winning wallet at the cashier. The second rider won the bend and sprint and [received the full prize](https://stellar.expert/explorer/testnet/tx/acd1badb74d84315ec7269a0f043ed66075522c60d58cfa66483ccfff8de0869).

After `npm run setup`, run `node stellar-client/verify-cup.mjs`. The independent reader compares the deployed WASM to the repository and recomputes scores and payouts from both Testnet records. Supply other numeric Cup IDs as arguments. It relies on the deployed verifier's acceptance of the proofs. Network resets and archival can make old records unavailable.

## Other features

- **Reserves** reads vault and competition escrow contracts. Vault coverage uses the current native balance at 1,000 BAY per test XLM divided by circulating BAY, maximum pending returns and unused promotional allocations. This is a snapshot of two separate contract reads.
- **Play limits** sets the next signed vault budget, capped at 10,000 BAY over 30 minutes and 20 reservations. Revoke and re-enable to change a live grant. The hybrid service enforces table access, daily reservation total, per-round stake, shorter reservation windows and voluntary breaks. These settings are server policies. A break cannot be shortened there. No withdrawal authority is granted.
- **Privacy lab** demonstrates a zero-knowledge split of sample notes. Only the three blinded commitments and proof are downloadable. There is no live private token issuance, ownership check, nullifier or double-spend protection. Never send assets to it. Existing BAY stays public.

## Development

For the simulator use the [README](README.md). To host the real Testnet flow follow [the setup guide](STELLAR.md). Keep the server secrets outside the checkout. The checked-in release uses the published Testnet IDs. For a separate instance rebuild and deploy the Cup against your own vault. The deployment script funds it with 10 test XLM from your dedicated sponsor. Use a fresh checkpoint directory per instance. Replace the demo replay ID with one from your deployment.

```sh
(cd cup && stellar contract build)
cp cup/target/wasm32v1-none/release/orbit_cup.wasm stellar/artifacts/
node stellar-client/deploy-cup.mjs
npm run testnet
```

- `npm run verify` runs the offline suites. `(cd cup && cargo test --locked --lib)` uses the Soroban host with fixture proofs and a mock vault signer. The fixture addresses correspond to the published instance.
- `ORBIT_LIVE_TEST=1 RIDERS=4 python3 test/cup.py` exercises the browser transport with disposable virtual passkeys and real Stellar fees, including a deliberately invalid pace. Omit `RIDERS` for a duel. `ORBIT_LIVE_TEST=1 python3 test/cup_ui.py` drives two players using the visible controls. Use `SITE` for an alternate Testnet server.
- `SITE=https://orbit-royale.vercel.app python3 test/cup_spectator.py` checks the public lobby, reserves, local proof, completed race, replay, leaderboard and mobile layout with no wallet. Browser checks require Python Playwright and Chromium.
- `sh proofs/setup.sh` regenerates keys on an isolated development checkout. Recreate the test proof fixture with `node proofs/fixture.mjs` before rebuilding. Keep the old release keys paired with their original deployment.
