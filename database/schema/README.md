The live schema is the ordered SQL in `database/migrations/`.

Apply with `npm run db:migrate` from the repository root (or `npm run migrate --prefix server`).

Production must never auto-sync or reset this schema. `npm run db:reset` is refused when `NODE_ENV=production`. PostgreSQL should not be reachable from the public internet.
