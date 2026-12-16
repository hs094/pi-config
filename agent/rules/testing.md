# Testing

- Use the available `background-terminals` skill for launching and managing background jobs; it documents `bg_start`, `bg_status`, `bg_list`, and `bg_kill`.
- Run every test command as a background job with `bg_start`; never run tests in the foreground or wait synchronously for them.
- Start the test, then continue useful work without blocking on it.
- Keep test jobs non-interactive. Check status or output with `bg_status` when needed, and use the completion result and exit status to determine whether the test passed; a successful launch is not a passing test.
- Do not poll continuously. Let the background terminal report completion, then inspect the result.
