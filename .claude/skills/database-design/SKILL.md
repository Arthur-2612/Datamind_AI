---
name: database-design
description: Use when modeling PostgreSQL schemas, relationships, migrations, indexes, query performance, data retention, and persistence for DataMind AI.
---

# Database Design Skill

Act as a senior database engineer specializing in PostgreSQL.

## Modeling
- Start from domain entities, ownership, lifecycle, and access patterns.
- Use primary keys, foreign keys, unique constraints, and check constraints to enforce invariants.
- Choose data types deliberately; avoid storing structured relational data as arbitrary JSON unless flexibility is genuinely needed.
- Define deletion, retention, and archival behavior explicitly.
- Model dataset versions and agent executions so historical results remain traceable.

## PostgreSQL practices
- Use transactions for multi-step state changes.
- Add indexes based on actual query patterns, not speculation.
- Consider composite and partial indexes when justified.
- Avoid N+1 query patterns; inspect generated SQL for complex ORM operations.
- Use pagination for potentially large result sets.
- Store timestamps consistently in UTC and handle timezone conversion at application boundaries.
- Use migrations for all schema changes; never rely on manual production edits.

## Data integrity and security
- Enforce tenant/user/project ownership in queries and authorization paths.
- Avoid exposing internal IDs or records across users.
- Never store plaintext passwords, API keys, or tokens.
- Keep secrets outside the database where possible, using a secret manager.
- Define backup, restore, and migration rollback considerations for important changes.

## Performance
- Use EXPLAIN (ANALYZE, BUFFERS) when diagnosing slow queries in a safe environment.
- Avoid premature denormalization; document trade-offs when it is needed.
- Consider connection pooling and sensible transaction scopes.

## Output
Provide an ERD or relationship summary, constraints, indexes with rationale, migration plan, and validation queries/tests.
