# Plan

One agent performs planner, security, QA, implementation and fresh review roles. Specify credential snapshot serialization, refresh transaction boundary and a separate idempotent refresh-credential revocation endpoint. Keep the existing JWT logout endpoint and API response shape. Introduce shared cookie option helper with unchanged names and TTLs. Add disposable DB concurrency tests to the existing checks job, not a new runner. Record all unexecuted tests and compatibility limits.
