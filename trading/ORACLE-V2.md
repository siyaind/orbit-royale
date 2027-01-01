# Testnet arena v2 · two of three price operators

The Orbit Royale trading client, its two Testnet arenas and the saved replay still use the original single signer. V2 is an opt-in, separately built contract with a command-line Testnet client. Running the tests uses local fixtures and submits no transactions. This repository includes no v2 deployment or claim of independent operators.

## What changes

- Each market has its own new arena. The constructor binds the vault, native token, market and ordered list of three distinct public keys. The public `committee()` readback lets each participant check this configuration.
- Each operator retrieves Kraken one-minute OHLC data and Coinbase closes independently. They sign complete Kraken candles only after five seconds have elapsed from close and the same-minute Coinbase close is within 1%. Each worker keeps a rolling journal on persistent storage and withholds contradictory revisions to a minute it has already signed.
- A relay verifies individual signatures over the XDR tuple `(arena address, (timestamp, open, high, low, close))`. It groups matching observations by minute and checks all four prices. It returns two signatures in ascending committee order. A disagreement on the high alone can change a liquidation, so it prevents those two votes from being combined.
- The [client](scripts/arena-v2.mjs) checks the relay response. The [contract](arena-v2/src/quorum.rs) enforces both signatures on entry and for every settlement candle. The first settlement fixes payouts. Once an unsettled match is 15 minutes past close, each player can collect a refund even with every price service offline. A solo seat can be refunded after the start.

**Trust limits.** Separate keys show which operators signed. Operational independence requires three different custodians and separate infrastructure. A common Kraken outage can stall the feed. Coinbase cross-checks the close alone. Two colluding operators can still sign false observations. A relay can withhold data. Another relay can use the same public operator endpoints.

## Local verification

Use Node.js 24, Rust and the `wasm32v1-none` target from the trading directory.

```sh
npm ci --prefix ..
node --test tests/oracle-v2.test.mjs
cargo test --locked --manifest-path arena-v2/Cargo.toml -j 1
cargo build --locked --manifest-path arena-v2/Cargo.toml --target-dir contract/target --release --target wasm32v1-none
```

The [JavaScript tests](tests/oracle-v2.test.mjs) exercise the relay, key ordering, attestation journal, XDR serialization and client validation. The [Soroban host tests](arena-v2/src/test.rs) run the v2 arena, BAY vault and a local Stellar asset contract with simulated user authorization. Both suites use the same serialized entry, so the host verifies the exact bytes produced by the JavaScript relay. They also cover invalid and duplicate votes, a two-player XLM payout and refunds at the deadline.

## Opt-in Testnet pilot

The commands marked `--deploy` or `--send` write to Stellar Testnet. Keep the existing v1 arena JSON and proof files in place. Use disposable Testnet accounts only.

1. Three operators each supply one new public Stellar key. Each operator keeps the corresponding unfunded signing seed in their own server's secret manager. Exchange only public keys. The deployer runs the command below with the three public keys substituted in order.

```sh
node scripts/deploy-arena-v2.mjs XLM PUBLIC_KEY_1 PUBLIC_KEY_2 PUBLIC_KEY_3 --deploy
```

This uses a separate Testnet deployer, uploads `mirage_arena_v2.wasm`, creates a new arena bound to the existing BAY vault and writes `.local/arena-v2-XLM.json` without replacing an existing deployment. Share only that public JSON record with the operators, relay and pilot clients. Each places it at the same relative path. The scripts check the on-chain committee at startup.

2. Each independent operator injects their own `ARENA_V2_SIGNER_SEED` on the server and runs one long-lived process per market and key. Preserve its `.local/votes-*.json` journal across restarts. Use `PORT` to change the default loopback port 5201. Publish just the read-only `/attest` route through HTTPS.

```sh
node scripts/operator-v2.mjs XLM
```

3. Start a relay with the three operator endpoint URLs. It needs no signing credentials. Its feed is available at `http://127.0.0.1:5200/market`. Remote clients can set `ARENA_V2_RELAY` to the relay's HTTPS feed URL.

```sh
node scripts/relay-v2.mjs XLM https://a.example/attest https://b.example/attest https://c.example/attest
```

4. Prepare two disposable wallets and inspect the upcoming round. The claim commands initialize local Testnet wallets in the ignored `.local` directory. Back them up privately until all seats have been collected.

```sh
node scripts/arena-v2.mjs XLM claim a --send
node scripts/arena-v2.mjs XLM claim b --send
node scripts/arena-v2.mjs XLM lobby a 7
node scripts/arena-v2.mjs XLM lobby b 7
```

Game 7 uses three minutes and 1,000 BAY per seat. Enter both accounts early in the same start window. Side 0 means long and 1 means short. Game 8 uses one minute and 100 BAY, sides 0 and 1 for bull and bear, and leverage 1.

```sh
node scripts/arena-v2.mjs XLM join a 7 0 1000 --send
node scripts/arena-v2.mjs XLM join b 7 1 2000 --send
```

After the last minute closes, collect with both wallets, including any losing seat. If prices are unavailable, retry after the refund deadline. Reuse the same wallet and deployment record to recover an unfinished seat.

```sh
node scripts/arena-v2.mjs XLM collect a 7 --send
node scripts/arena-v2.mjs XLM collect b 7 --send
```

Repeat with `BTC` in a separate deployment and separate worker and relay ports for BTC/USD. Before retiring any arena, keep its contract ID, committee, receipt hashes and access to withdrawals available. Keep the v1 web client accessible for its open seats. Each v2 deployment has its own room records and cannot collect a v1 seat.
