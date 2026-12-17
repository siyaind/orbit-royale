# Orbit Royale · BAY vault · Soroban

The Orbit Royale Chip (BAY) is a **nontransferable**, whole-unit balance recorded by one Soroban contract. It does not implement the transferable SEP-41 interface. The only backing asset accepted in the WASM build is the network's native XLM Stellar Asset Contract (SAC), derived from Asset XDR 00000000. The constructor rejects networks other than Test SDF Network (September 2015). See the [deployed vault and transaction evidence](../STELLAR.md). No keys or network transactions are needed for tests.

## Run locally

Use Stellar CLI 30.1.0 and a current stable Rust toolchain with the wasm32v1-none target. Run `rustup target add wasm32v1-none`, then `./check.sh` in this directory. Native host tests set the testnet network ID and substitute a mintable test SAC for native XLM. The Stellar CLI builds the WASM including the native asset check. The final test loads the actual release module with the native XLM SAC in an isolated host. It injects a synthetic funded account, mocks authorization, transfers test XLM into the vault and exercises claims, purchases, wagering, settlement and cash-out. Cargo needs registry access on a cold install. After a successful release test, the script exports `artifacts/bay_vault.wasm`.

## Accounting

* Instantiate with operator and native XLM SAC addresses. Funding is a native SAC transfer to the vault address. Before any chip operation, at least 2,000 test XLM must cover the promotion reserve. A 9,500 test XLM deposit initially covers 2 million promotional BAY plus 7.5 million BAY of available bankroll.
* For every completed mutation, circulating balances + unsettled **gross** maximum returns + unallocated promotional allowance must fit both the 100,000,000 BAY inventory and the SAC balance at 10,000 stroops per BAY. Unbacked inventory cannot be released. Claims move allowance to circulation. Maximum ten claims per UTC hour, 10,000 per address lifetime, 200 total. This limits losses but does not establish unique people.
* Buy and redeem accept whole BAY quantities, including 1 BAY = 0.001 test XLM. No exchange spread. Chain fees are separate. The owner must authorize, including the nested SAC transfer on purchase. Withdrawals always pay that same wallet. Failed calls revert atomically.
* Authorize a temporary signer for up to 10,000 BAY of cumulative stakes, 20 wagers, 30 minutes. This key and the operator must authorize each wager. The owner can revoke immediately. No session can authorize the owner's cash-out. Generate a fresh key per session and keep it on the player's device. Assigning the player, operator, SAC or vault address as the gameplay delegate is rejected.
* Game IDs 0–6 are Derby, Slots, Poker, Blackjack, Roulette, Craps, Baccarat. Maximum gross return multiples are 5, 60, 2, 3, 36, 5, 10 respectively. Wagers debit stake immediately and reserve the gross maximum. One operator settlement releases the reservation and credits the payout. After 900 seconds anyone may trigger refund to the original wallet. Query pending(id) before retrying a settlement.
* Read treasury() for reserve_stroops, circulating, liabilities (pending gross wagers), bonus_left, inventory (cap minus circulation) and free_bay (usable bankroll). All values except reserve_stroops are whole BAY. A negative free_bay before initialization funding indicates a reserve shortfall.

## Trust boundary

The game operator attests the payout. This contract enforces authorizations, deadlines, solvency and game-specific ceilings. It cannot prove that an operator submitted the right game result or guarantee randomness. Balances, stakes and settlements are public. No FHE, privacy proof, sponsor, mainnet funds, or real-money redemption is provided here. Testnet resets and storage expiry can affect access. A future operator needs ledger storage maintenance, monitoring and archival restoration. Unreviewed test code.
