# NoteDeck browser tests

1. Install dependencies with `npm ci` and Chromium with `npx playwright install chromium`.
2. Create an empty, disposable UTF-8 PostgreSQL database named `notedeck_e2e` on your own machine. The database user needs permission to create schemas, tables and the `pg_trgm` extension.
3. Copy `.env.test.example` to `.env.test` and supply that local database's URL. You may alternatively set `E2E_DATABASE_URL` in the shell.
4. Run `npm run test:e2e`. Use `npm run test:e2e:ui` to inspect individual scenarios or `npm run test:e2e:seed` to initialize and reset the fixture data with the test server stopped.

The test server applies the existing SQL migrations at startup. Each test replaces the data in the dedicated database with the same fixtures, including Alice (administrator) and Bob (regular user), and creates fresh browser contexts. The suite uses one worker because it shares this database. Use only a dedicated E2E database; its contents are reset. The URL and connected database identity are checked before any reset, and remote hosts are refused.

The external avatar object store is simulated in memory in the test server. The real Express upload, validation, database persistence and download routes are exercised. Mock questions are pre-seeded, so neither an AI API key nor a cloud storage account is needed.

Failure reports, screenshots and traces are generated under `playwright-report/` and `test-results/`.
