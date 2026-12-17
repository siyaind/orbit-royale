# Stellar Testnet transaction adapter

In this directory, run `npm ci && npm test` with Node 22+. The adapter tests run completely offline using real Stellar XDR and disposable, in-memory Ed25519 keys. Simulation responses, passkey signatures and transaction statuses in these tests are fixtures. No funds, transaction or testnet deployment are required.

The hosted game connects [the browser](../wallet/wire.js) to [the WebSocket service](../api/stellar.js) and [Testnet bridge](chain.js). The hybrid stack uses one reserve and close across games. See [Testnet instructions](../STELLAR.md) and the [verification guide](../HYBRID.md). The offline simulator uses its own ledger. The following section describes the lower-level adapter API and recommendations for other clients.

## Server integration

```js
import {createBridge} from './stellar-client/index.js'
const bridge = createBridge({vault, operator, sponsor})
const reserves = await bridge.read({type:'treasury'})
const chips = await bridge.read({type:'balance', player})
const unsignedApproval = {type:'buy', player, amount:1000}
const signed = await bridge.sign(unsignedApproval, {signAuth})
// Only after approval, separately submit and check the ledger.
const queued = await bridge.submit(signed)
const status = await bridge.receipt(queued.hash)
```

* Use a trusted Testnet vault ID, a configured operator public G address and a distinct, prefunded Testnet source Keypair as sponsor. Keep these keys separate. Fee cap defaults to 1,000,000 stroops. Only the Testnet passphrase is supported. The backend must serialize transactions sharing a sponsor sequence number, including pending submissions, or lease unique sources.
* Use the smart account contract ID as `player`. The simulation's C-shaped local identifier is not a deployed account. For `claim`, `buy`, `redeem`, `authorize_play` and `revoke`, route `signAuth(entry,deadline)` to the player's connected [Testnet wallet](../wallet/stellar.js) and return its signed authorization entry. Serialize entries as base64 XDR in transit. On the client, validate the canonical operation and its nested transfers against the displayed request using `validateEntries`, configured vault and locally retained intent before invoking the wallet. Never pass sponsor or operator keys to the browser. Bind approvals to the authenticated player, one request and expiration. Keep the signing transport authenticated.
* Use `{type:'authorize_play',player,session,limit}` with a fresh player-side ephemeral public G key and at most 10,000 BAY. Each wager takes `{type:'wager',player,session,game,stake}` with one of the seven names exported as `games`. Supply a client-side `signSession(entry,deadline)` callback using SDK `authorizeEntry(entry, sessionKey, deadline, network)` and a separate server-side `operatorKey`. The operator must validate each wager and derive outcomes itself. Never expose operator signing directly to game clients.
* Wait for SUCCESS and use the confirmed wager ID in `status.value` for `{type:'settle',id,payout}` with `operatorKey`, or permissionless `{type:'refund',id}` after expiry. A PENDING submission is not settlement. Recheck receipts with bounded backoff and reconcile unresolved hashes before issuing new wagers. Deduplicate gameplay by request ID before requesting signatures.
* Read `treasury`, `pending` by id and `session`, `claimed`, `balance`, `xlm` by player. Preserve integer precision when serializing BigInt fields. XLM uses stroops. Whole BAY costs 10,000 stroops per chip. Restorable or expired state needs operational intervention. Contract balances, wagers and transfers are public. The operator is trusted for results.
