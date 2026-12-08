# Issue and grade an owned Attempt

Status: ready-for-agent

Implement the start, load and submit contract in the [milestone spec](../spec.md). Freeze the key, validate every selected choice, and persist one auditable completion per attempt ID.

## Comments

- 2026-11-25: Implemented and verified through isolated HTTP tests. Start and submit share a bounded retry on storage conflicts. Each retry reloads storage and checks the session again.
