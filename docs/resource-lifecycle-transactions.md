# Resource lifecycle transaction contract (CLI RC2)

Generic resource create/update/delete invoke core and trusted plugin lifecycle hooks sequentially inside the same Prisma interactive transaction as the resource mutation and its audit entry. Before hooks receive mutable data; the framework validates it again before the mutation. After hooks run after the DB mutation and audit, but **before commit**, not after commit. A rejected hook rejects the operation and rolls back database changes made via ctx.prisma.

Use ctx.prisma as Prisma.TransactionClient, not the root PrismaClient. Await every DB operation. Do not open nested transactions, call connection management methods, use a captured root client, perform network I/O, send mail, publish to Redis, delete files, or start detached work inside lifecycle hooks. External effects cannot roll back. The plugin is trusted in-process code, not a sandbox. For external effects, a durable transactional outbox and idempotent consumer are future work; do not emulate after-commit by ignoring errors.

Update/delete use Serializable isolation and scope-aware record lookup inside the transaction. Concurrent conflicts fail rather than automatically replaying hooks. Existing protected JSON cannot be replaced through generic editing when the read projection hides values. Audit snapshots describe the primary mutation, not every subsequent trusted hook mutation; after hooks should not mutate the primary record. No change to custom action handlers, reorder or media/API hook transaction semantics in this slice.

File removal is best-effort after a successful database delete. No DB rollback can restore bytes; cleanup failures require operator review. Upload compensation covers database failure, but media afterStore remains outside the transaction.

Migration: plugins previously using a root client or treating after hooks as after-commit must adapt before adopting CLI RC2. Tests cover a disposable PostgreSQL only for hook rollback; installed scaffold HTTP flows separately run on three providers. No production DB or npm publication.
