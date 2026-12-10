# Rate Limiting

PostgreSQL-backed rate limiting for public and resource-intensive endpoints.
The atomic upsert shares limits across application instances; rate-limit keys
are hashed before storage. Configure the reverse proxy to provide a trusted
`X-Forwarded-For` or `X-Real-IP` header so requests are bucketed by client IP.
