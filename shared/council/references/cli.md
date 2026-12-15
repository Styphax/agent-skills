# CLI runtime (outside T3 Code)

Use this reference when running `council` outside T3 Code (Claude Code, Codex CLI, standalone Antigravity). Inside T3 Code, use `orchestrator_capabilities` and `delegate_task` for OpenAI, Anthropic and Google members instead of these scripts.

Requires Node.js and authenticated CLIs for whichever providers you call (`codex`, `claude`, `agy`).

## Native Claude subagents in Claude Code

When the parent session is Claude Code signed in with a `claude.ai` account, Claude members (`opus`, `sonnet`, and `fable` on Claude Code 2.1.321+ because older versions map `fable` to Fable 5.1) can run directly as background `Agent` subagents (`subagent_type: general-purpose`, requested `model` and `effort`). Read-only, no-delegation and `--no-web` are prompt rules there, and model switches are not checked by a script. If account login or the `fable` version cannot be confirmed, or for cross-provider members, use `scripts/run-member.mjs`.

## Running CLI members in parallel

Write the handoff to a UTF-8 file under a unique workspace `work/` directory, then start every CLI member in parallel before waiting:

```text
node "<skill>/scripts/run-member.mjs" --model astra --effort high --prompt-file "<work>/handoff.md" --output "<work>/astra.r1.md"
node "<skill>/scripts/run-member.mjs" --model opus --effort high --prompt-file "<work>/handoff.md" --output "<work>/opus.r1.md"
node "<skill>/scripts/run-member.mjs" --model neon --effort high --prompt-file "<work>/handoff.md" --output "<work>/neon.r1.md"
```

- Pass `--no-web` only when the user explicitly asked for it, and state the no-web rule in the handoff.
- `--model` accepts aliases (`astra`, `sol`, `opus`, `fable`, `sonnet`, `haiku`, `neon`, `hydrogen`, `carbon`, `argon`) or any full model ID. Add `--provider codex|claude|gemini` only if the provider cannot be inferred from the model name.
- Each call is stateless and blocks until the turn finishes. With `--output`, the script writes the UTF-8 answer to that file and prints a JSON summary (`status`, `provider`, `model`, `requestedEffort`, `effectiveEffort`, `noWeb`, `outputFile`, plus `permissionDenials` or `deniedActions` when present) on stdout. Without `--output`, the JSON includes `result`. Report notable `permissionDenials` or `deniedActions` as an evidence gap for that member.
- For further rounds, write a fresh update handoff (for example `round2.md`) and run `run-member.mjs` again with a new `--output` file.

What `run-member.mjs` handles automatically:

- Codex runs `codex exec --ephemeral` in `read-only` sandbox mode with `approval_policy="never"` and `features.multi_agent=false` (plus `web_search="disabled"` on `--no-web`).
- Claude strips inherited API and cloud-provider env vars (`ANTHROPIC_API_KEY`, Bedrock/Vertex/Foundry flags, custom base URLs) in the child process, verifies `claude --safe-mode auth status --json` (`loggedIn: true`, `authMethod: claude.ai`, `apiProvider: firstParty`) with no API fallback, and runs `--print --safe-mode --no-session-persistence --disable-slash-commands` with read-only tools.
- Gemini finds `agy` on `PATH` or via T3 Code's `~/.t3/tools/antigravity-acp/<platform>-<arch>/active.json`, strips `GEMINI_HOME`, `ANTIGRAVITY_*` and Google API/Vertex env vars, checks `agy models` (skipping network checks on `--dry-run`), steps effort down to the model's maximum if needed, keeps `modelProvider: ""` (account login) and enforces read-only via inline `--settings` (`agentMode: ""`, allowing `read_file(*)` and denying `write_file(*)`, `command(*)`, `execute_url(*)`, `download_url(*)` and `mcp(*)`, plus `read_url(*)` on `--no-web`). Because `command(*)` is denied for Gemini CLI, name key file paths in the handoff when calling Gemini via `run-member.mjs`; no-delegation and `--no-web` search suppression rely on the handoff rules.

In Codex CLI (`require_escalated`) and standalone Antigravity (`BypassSandbox: true`), run `run-member.mjs` outside the terminal sandbox with a short justification naming the council request, because the sandbox blocks network access and access to `~/.claude`, `~/.codex`, `~/.gemini` and `~/.t3`. If escalation is denied, report the member as failed instead of retrying inside the sandbox.
