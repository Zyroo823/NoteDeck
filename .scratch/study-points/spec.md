# Milestone 4 — Study Points wallet and profile

- Award Study Points for newly verified generated Tests and Mock Tests. Test rewards are 10 points for completion, up to 30 for accuracy and 5 for a perfect result. Mock Test rewards are 20, up to 50 and 10 respectively. Round the accuracy portion down to a whole point.
- A retake can improve that set and assessment mode's reward on the same UTC day. Pay only the difference and cap total assessment earnings at 200 points per account per UTC day. Retries and historical results earn no new points.
- Record earning and purchase transactions in the same storage write as the verified result or purchase. Keep transactions when study material is deleted. Account export includes wallet history and customization. Account deletion removes both.
- Build a private profile with available and lifetime points, level, transaction history and equipped cosmetics. Start at level 1 and advance every 100 lifetime points.
- Include three free avatars, three purchasable avatars, one purchasable cover and one purchasable frame as proof of the earn, buy and equip flow. Buying never reduces lifetime points. The server owns catalog prices and verifies ownership before equipping. Default cover and frame styling need no purchase.
- Exercise the signed-in assessment and profile HTTP interfaces plus the full profile flow in a browser. Match and the expanded Rewards Shop follow in later milestones.

## Verification

- The full suite has 41 passing tests. The wallet HTTP checks cover repeat submissions, improvement-only rewards, the UTC rollover and daily cap, competing purchases, owner-only access, equipping and restoring a cover, and account export and deletion.
- The isolated browser check earned 45 points from a Test and 80 from a Mock Test, purchased and equipped a 100-point avatar, then confirmed its persistence and the 25 available and 125 lifetime balances. The profile fit at desktop and phone widths.
