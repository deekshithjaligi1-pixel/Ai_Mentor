# Database changes

Both Express services share one PostgreSQL database. Run migrations once from the repository root before starting either API. Use a database snapshot to rehearse upgrades, and back up the target before migration.

1. Check `npm run db:status`. The migration history and ownership tables are managed by the learner backend.
2. Run `npm run db:migrate`. Bootstrap creates missing application tables in dependency order. Existing tables are preserved. Later migrations cover payment constraints, AI metadata, pgvector and shared fields. Existing duplicate successful payments or gateway IDs require manual reconciliation before retrying a failed unique index migration.
3. Check status again. Verify both APIs, admin login and report status changes. Existing role spellings are read through model getters. The unique video key includes the voice variant. Existing videos use the empty default variant.
4. Use `npm run db:migrate:baseline --prefix backend` only after reviewing a pre-existing schema against the historical migrations. It does not bootstrap an empty database.
5. `npm run db:migrate:undo --prefix backend` operates on the latest version. Bootstrap refuses destructive rollback. Additive compatibility fields and enum values remain. A rollback to one video per lesson and celebrity fails if multiple variants exist. Keep a backup for full restoration.

The API startup path does not run `sequelize.sync()` in either development or production — neither for schema alteration nor for automatic table creation. All schema creation and changes must be applied through migration scripts (`npm run db:migrate`). Historical standalone schema scripts are superseded by these commands.

Run `npm run db:migrate:check --prefix backend` (also executed in CI) to validate that migration files use `.cjs`, follow the timestamp prefix convention, load cleanly, and export both `up` and `down` functions.

## CalendarTask soft-delete migration

The migration `20261211000000-add-deleted-at-to-calendar-tasks.cjs` adds the nullable `deletedAt` column and owner/deletion index. Before rolling it back, restore or permanently remove soft-deleted tasks. Removing `deletedAt` can make those rows appear active again.
