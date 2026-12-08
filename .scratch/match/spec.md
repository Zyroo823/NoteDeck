# Match

Games opens a set picker. At `/sets/:id/match`, the server deals three to six distinct pairs into one shuffled grid. A correct selection clears both tiles in place. A mismatch leaves both available and resets the combo. The timer starts on the first selection and stops on the final match.

## Study Points

| Consecutive correct pair | 1 | 2 | 3 | 4 | 5 and above |
| --- | ---: | ---: | ---: | ---: | ---: |
| Round points | 10 | 15 | 20 | 25 | 30 |

A perfect six-pair round scores 130. During play, the board shows the provisional score. The finish receipt shows the amount credited to the existing Study Profile wallet. Three-card sets are practice only. Each set can pay for three rounds per UTC day by default (`MATCH_ROUNDS_PER_SET_PER_DAY`). The award is limited by both the remaining Match allowance (`DAILY_MATCH_POINTS_CAP`, default 300) and the remaining shared Study Points allowance (200 per UTC day). A purchase reduces available points and preserves the amount already earned that day.

## Verification and retries

The authenticated start endpoint issues randomized tile identifiers for an owned set. The finish endpoint replays up to 60 submitted moves using the issued pairs. Every pair must clear once. The server checks elapsed time against one second per pair and expires rounds after 30 minutes. Starting a fourth open round closes the oldest. Start and finish each allow 20 requests per user per minute.

A positive award creates one existing `match_reward` transaction in the same save as the receipt. Retrying the identical finish returns the original receipt, including after a purchase. The client shows Retry when confirmation is lost. Ownership checks, rate limits and caps bound the rewards a scripted client can earn. A client with the issued pair identifiers can still automate selections.
