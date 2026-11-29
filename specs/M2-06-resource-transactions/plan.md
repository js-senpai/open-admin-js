# Plan
Add explicit PostgreSQL integration regression first. Move core write and lifecycle hooks into transaction; retain scoped reads and validations. Add CI step after migrated database. Verify existing mock and installed flows. Document transaction semantics and external-side-effect limits.
