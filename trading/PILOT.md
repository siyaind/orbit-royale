# Orbit Royale newcomer pilot

**Status** No participant results collected. This kit is ready for a moderated pilot with 10–20 consenting newcomers. A local demo, test accounts and automated checks are excluded from the pilot.

## Set up

1. Run `npm run setup` once, then `npm start`. On the same computer, open [the Academy](http://localhost:3317/arena.html#academy) in a dedicated browser profile for each person. For remote testing, each participant needs a local copy running on their own device. Localhost URLs cannot be shared across devices.
2. Use a persistent profile on the same browser, host and port for both visits. Private windows can lose progress. Keep one anonymous label per participant, such as P01. No wallet, name, contact details or real funds are required.
3. Run this browser-based pilot as a guest. Guest progress stays in the browser. Friends offers separate optional server profiles with cross-device progress. The pilot report accepts guest summaries only. The arena sends a session ID and presence updates to the multiplayer server. The app can read public market and Testnet data. Sharing a progress summary is optional. To clear it, use **My progress → Reset progress** and confirm.

## Invitation draft

> Could you spare five minutes to try a free trading game for beginners? You’ll predict what happens to a simulated position and play a short round. No account, wallet or money needed. I’m studying which parts make sense and which are confusing. You can stop at any time or decline to share your scores.

## Facilitation

- Start with the Academy before showing the video, README, replay or correct answers. Ask “Which position do you think will be liquidated, and why?” Let the participant answer independently. Record whether help was required.
- Let them change leverage, answer the final question, open XLM Liquidation Royale and play one practice match. Ask “Why did that position survive or get eliminated?” Let them explore the replay and check the payout if interested.
- Ask “If you could use this in one real situation, what would it be?” and “What would make you come back?” Record the participant’s own words only with consent. Separately count who starts another round without prompting.
- Offer an optional copy of **Trading Academy → My progress → Copy summary**. Save only the summary as a UTF-8 text file such as `.local/pilot/P01.txt`. Keep free text outside the report folder. Never collect key material or wallet details.
- To measure next-day play, avoid reminders during the next UTC day. After it ends, invite an updated summary from the same profile. Replace the earlier file for that person. Opening My progress alone does not count as activity. If prompted during that window, mark it in the facilitator notes. No reply remains unknown.

## Report

Run `npm run pilot:report` in the repository. Use one file per participant. Reports are voluntary, self-reported and local. Review the cohort manually for duplicates, coached attempts and cases where progress was reset. Keep the participant files private.

| Measure | Result to fill after the pilot |
| --- | --- |
| Consented / finished / shared a summary | — / — / — |
| First prediction correct / paired answers | — / — |
| Final prediction correct / same paired group | — / — |
| Finished practice / summaries | — / — |
| Chose a second round without prompting / observed | — / — |
| Active next UTC day / known outcomes | — / — |
| Next-day status pending | — |
| Most frequent confusion and a product change | — |

The two questions use different examples. A change in accuracy suggests where to investigate. It cannot establish that the lesson caused improvement. Next-day activity includes predictions and completed practices. Report how many returns were prompted, keep missing responses separate and avoid extrapolating to the entire Stellar community.
