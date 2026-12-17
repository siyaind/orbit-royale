# Orbit Royale passkey wallet

The hosted game uses [wire.js](wire.js), [passkey.js](passkey.js) and a [Soroban account](../account/src/lib.rs) deployed during registration. See [Testnet instructions](../STELLAR.md) for approvals, limitations and recovery.

## Offline simulator

The local demo uses a real WebAuthn credential and a local account registry. Use **http://localhost** with the configured port or the exact trusted HTTPS hostname in [LAN mode](../README.md#optional-play-on-a-trusted-local-network). Chromium rejects IP addresses as passkey relying party identifiers. A device lock, passkey-capable browser and user verification are required. Keep the same host when returning. Losing the credential or public-key registry prevents local recovery.

* `client.js` starts browser registration or login. The passkey stays in the authenticator. Only a 12-hour bearer session token, predicted account address and expiry information are stored in tab sessionStorage. Logout revokes the token. Restarting the server ends sessions.
* `server.js` checks the origin, RP ID, signature, user verification, challenge and counter. Registration stores public credential metadata in `.bay-state.json.passkeys` by default, beside the local balance file. Keep it private. Use a dedicated local profile with trusted code on localhost.
* A gameplay approval lasts 30 minutes and allows at most 20 gameplay submissions. Each cashier approval uses its own nonce and challenge bound to one exact action, and expires after 60 seconds. The browser's passkey dialog does not display transfer details. Review the app's confirmation first. No general transfer or withdrawal is allowed with gameplay permission.
* The predicted C address uses Smart Account Kit 0.11.1's default deployer, credential ID and the Stellar Testnet passphrase. Prediction does not create or fund a contract. The local ledger is separate from any public network and cannot prove ownership of a deployed account. Do not send assets to a predicted address.

## Isolated Testnet adapter

`stellar.js` exports `testnetWallet({webauthnVerifierAddress,relayerUrl})` for explicit Testnet integrations. The adapter pins Testnet and the v0.8.0 smart account WASM hash. It requires a provisioned Testnet verifier and compatible HTTPS sponsor, and supports registration, login and direct WebAuthn authorization of contract entries. Registration in this adapter creates a **different credential** from the local demo. Its transaction path requires the user's signature for each entry. The local 20-action approval is not an onchain delegation. The adapter is excluded from local runtime and has not been tested against live services.

## Tests

From the project root install dependencies in the root and wallet folders with npm ci. Run `npm test --prefix wallet` using Node 24, Python Playwright and /usr/bin/chromium. Tests compare an offline predicted address against the Kit implementation and run registration, approval tampering, one-use approval, session cap, logout, login, server-side revocation, client expiry and clearing stale cashier receipts with a virtual authenticator. No external account is created.
