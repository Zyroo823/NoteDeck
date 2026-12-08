# Reward shop

Show cosmetic previews in the learner’s profile colors before spending Study Points. Give a learner an attainable first purchase, keep previous prices and ownership, and continue to confirm purchases against the server wallet. The shop lives on the study profile.

## Catalog

Moonrise costs 30 points, Sea Glass costs 45 and Ridgeline costs 90. Existing avatars, covers and frames retain their identifiers. The profile and catalog share the same artwork. Show the balance, exact shortfall and a route to eligible assessments.

## Purchases and visibility

The client sends the item ID. The server looks up its fixed price, checks ownership and available points, and records one debit in the existing wallet. Concurrent purchases must recheck the balance after a write conflict. Buying an owned item again costs zero. The server also checks ownership before saving an equipped cosmetic.

Study Points have no cash value. Money cannot buy points. Learners choose a specific cosmetic at its displayed price. Random rewards and loot boxes are outside the shop design. Keep customization on the private profile unless a later feature explicitly introduces profile sharing.

Use NoteDeck-created artwork or assets licensed for distribution. See the [asset provenance ticket](../launch-audit/issues/08-asset-provenance.md). Before launching the shop, resolve the [audience decision](issues/02-rewards-audience.md).
