# Rate Limiting

Dependency-free, in-memory rate limiting for public and resource-intensive
endpoints. Counters are local to a running application instance and are reset
when it restarts; they are not shared across replicas. Use a shared rate-limit
store if limits must be globally consistent across multiple instances.

Each request is checked against all four windows. Configure the maximum request
counts in `.env` with `RATE_LIMIT_PER_SECOND`, `RATE_LIMIT_PER_MINUTE`,
`RATE_LIMIT_PER_HOUR`, and `RATE_LIMIT_PER_DAY`. Defaults are 5, 30, 100, and
500 requests respectively. Each value must be a positive integer; invalid
values fail explicitly. Expired entries are removed incrementally during
requests. Configure the reverse proxy to provide a trusted `X-Forwarded-For`
or `X-Real-IP` header so requests are bucketed by client IP.
