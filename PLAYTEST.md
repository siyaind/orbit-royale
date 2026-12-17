# Orbit Royale local playtest and engineering review

This report predates public Testnet deployment. See [current Testnet evidence](STELLAR.md).

## Try this with two people

Two fresh guest tabs are enough. In the first tab press **L**, create a room and copy its link. Open the link in the second tab. Look for two players in **Private** and only one other name under the smile button. Send a wave directly and reply with a clover. On the first tab select **Games → Poker → Find a player**. On the other tab choose **Private → Follow → Join**. Only your own cards should be visible until showdown.

For a group round, have everyone follow a friend to Royal Derby, back different horses and watch the same finish. A separate public guest should see none of the group's names, invitations or reactions. Returning to public play should preserve chip balances.

## What changed and how to check it

| Finding | Effect on players | Fix and regression coverage |
| --- | --- | --- |
| An invite previously pointed at the public game | Friends could meet unrelated players | Server partitions the roster, clocks, poker queues, tournament rankings and game state by room. See [room tests](test/lobbies.mjs) and [server tests](test/server.mjs). |
| A shared guest key made two tabs race for one profile | Opening a second player could disconnect the host | Each tab has its own guest session. A Web Lock detects inherited storage when supported. [Tab checks](test/tabs.py) cover a child tab, reload and a link pasted into the current tab. |
| Expired links and full rooms had ambiguous fallback behavior | A player could end up in the wrong game or be unable to reconnect | Explicit invalid links wait for a decision. A returning player whose idle seat was taken can reconnect in public. Open seats with unsettled obligations remain protected. |
| A public emote field exposed reactions outside the intended audience | Other players could see private exchanges | Reactions are short-lived socket messages. The server checks room, distance, target and table before delivery. Two simultaneous heads-up matches have separate audiences. [Room tests](test/lobbies.mjs) include the 8 m boundary, cooldown and outsider attempts. |
| A slow device could miss the reply control | The control expired during a long frame | The reply window measures visible time and pauses when a dialog is open. The [browser test](test/friends.py) exercises a directed reply, following a friend and poker reactions. |
| A withdrawal could consume the rest of a poker stack | A later call could fail mid-hand | The cashier holds the agreed stack while the hand is live. The [accounting tests](test/treasury-lobbies.mjs) check redemption, outstanding bets in multiple rooms and individual hands counted once. |
| Private tickets could outlive their room | A delayed settlement could be lost or duplicated | The server accounts for all rooms together and defers deletion while liabilities remain. A test advances the clock by 31 minutes and checks settlement once. |
| An old wallet session could leave stale financial details visible | Another person using the same tab might see old data | Clearing a passkey session clears the cashier view and ignores stale responses. [Virtual authenticator tests](wallet/virtual.py) cover logout, expiration and reauthentication. |
| Transaction authorization can be altered by a faulty signing callback | An unexpected debit might be signed or submitted | The [adapter tests](stellar-client/bridge.test.js) check source, nonce, authorization tree, network and role separation. [Soroban tests](stellar/README.md) separately exercise wallet and delegated authority. |

## Design and evidence

- [OWASP WebSocket security](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html) informs origin checks, bounded messages and action limits. Room membership and recipient checks happen on the server. A client cannot pick another room by attaching a room identifier to a game action.
- [Node cryptographic randomness](https://nodejs.org/api/crypto.html#cryptorandombytessize-callback) provides 12 random bytes for each invitation. A separate internal room ID lets the host replace a link without restarting the table. The [URI fragment](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment) stays out of HTTP page requests. The client removes it from the address bar and sends the code over the game socket. A copied link grants access. Keep it private.
- [Tab storage](https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage) can be copied from an opener. The [Web Locks API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API) lets a new guest detect a copied identity. Browsers without Web Locks should use independently opened tabs or separate profiles.
- [Secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts) and [WebAuthn verification](https://simplewebauthn.dev/docs/packages/server) explain why a passkey on localhost does not work on another hostname. LAN mode requires a trusted certificate, matching DNS name and assigned private interface. Tests check configuration with a disposable certificate and simulated interface. No physical-device LAN test was performed.
- [Animation frame scheduling](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame) explains pauses in background tabs. The server owns round deadlines and settlement. A player's browser can pause rendering without deciding the outcome.
- [Stellar authorization](https://developers.stellar.org/docs/build/smart-contracts/example-contracts/auth) covers contract authority checks. The local game uses real browser passkeys with a file-backed ledger. Tests run an optimized vault in an isolated Soroban host with synthetic funds and mocked authorization. The app has no deployed smart wallet or live Stellar settlement.

## Recommended next work

1. **Give friends a specific poker challenge.** In a room with four or more people, Follow opens the poker venue. The open-seat queue decides the opponent. Add a named invitation with a 30-second expiry and acceptance by both players. Verify that an unrelated player cannot take a reserved seat.
2. **Build a party night around the existing games.** Let players vote for three venues. Score one free practice round per person per venue with a combined podium. Start with Derby, roulette and slots so even an odd-sized group can finish together. Test with four people and measure how often everyone finishes and requests a rematch.
3. **Add stronger host controls before broader access.** A replacement invite prevents new use of the old link. It leaves existing members connected. Host removal, a locked roster and per-player mute would help larger groups. The current mute hides incoming reactions locally.
4. **Test two real phones on the same network.** Check certificate trust, passkey registration, portrait controls, a backgrounded tab, reconnection during Derby and a slow connection during a poker turn. Current browser tests use Chromium with a virtual authenticator and a narrow viewport.
5. **Keep gameplay and settlement claims separate.** The server has access to game state and uses server-side randomness. Room isolation does not provide encrypted onchain play. Before any future Testnet release, connect deployed contracts to the game, implement authenticated settlement and recovery, and reconcile a full round against an independent ledger read. Keep all assets valueless.

## Scope of the review

This is a local engineering review. It does not cover independent security auditing or physical-device testing. Position updates come from clients and are bounded by the server. A modified client can misstate its position within the map, so proximity is a social feature. Game and cashier permissions never depend on proximity. For a reproducible check, see [verification commands](README.md#verification).
