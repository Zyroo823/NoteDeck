# Preserve history and account controls

Status: ready-for-agent

Keep legacy history readable, close the old score-write route, project safe responses and verify ownership, account export, and account/set deletion with old and new records.

## Comments

- 2026-11-25: Old rows load without a migration. New records add optional assessment evidence to the existing JSON store. The account and study-set deletion paths remove that evidence with the parent records.
