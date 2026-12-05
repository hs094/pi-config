# Codemode

- Start every script with `// @options: {"max_output_tokens": 1000}`.
- Use 500 tokens for discovery, 3000–5000 when necessary. Set `timeout_ms` only when needed.
- Batch independent calls with `Promise.allSettled`; chain dependent calls. Never run codemode in parallel with other tools.
- Read with explicit offset and limit ≤100 lines. Paginate as needed.
- Use `ls` before reading relative paths.
- Use narrowest relevant tools. Filter before returning; avoid raw dumps. Recover truncated output on demand.
