# Codemode

- Start each codemode script with an options line setting `max_output_tokens` to a suitable limit. Set `timeout_ms` when the work needs a deadline; omit it otherwise.
- Batch independent tool calls with `Promise.allSettled`; chain dependent calls in order. Do not call codemode in parallel with other tools.
- Read files with explicit offsets and limits of at most 100 lines. Continue with later offsets when needed.
- Use `ls` before reading relative paths.
- Use the narrowest relevant tools and avoid unnecessary output.
