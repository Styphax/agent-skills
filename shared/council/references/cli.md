# CLI runtime (outside T3 Code and ChatGPT Pro)

Use this reference when running `council` outside T3 Code (Claude Code, Codex CLI, standalone Antigravity) or when ChatGPT Pro is requested. Inside T3 Code, use `orchestrator_capabilities` and `delegate_task` for OpenAI, Anthropic and Google members instead of these scripts.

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

In Codex CLI (`require_escalated`) and standalone Antigravity (`BypassSandbox: true`), run `run-member.mjs` and Oracle outside the terminal sandbox with a short justification naming the council request, because the sandbox blocks network access and access to `~/.claude`, `~/.codex`, `~/.gemini`, `~/.t3` and `~/.oracle`. If escalation is denied, report the member as failed instead of retrying inside the sandbox.

## Optional: ChatGPT Pro via Oracle CLI

ChatGPT Pro runs on the user's signed-in ChatGPT account through the Oracle CLI (`Node.js 24+` and Chrome, local session only, typically 10 to 60 minutes per round). Pro sees only explicitly attached files, bundled as one zip archive; attach the handoff and relevant material only, never other members' outputs from `work/`:

```text
npx -y @steipete/oracle@latest --engine browser --browser-manual-login --model gpt-6-pro --browser-bundle-files --browser-bundle-format zip --slug "<council>-pro-r1" --wait --write-output "<work>/pro.r1.md" -p "Answer the attached council handoff. Begin by listing every attached file you can read." --file "<work>/handoff.md" --file "<material>"
npx -y @steipete/oracle@latest --followup "<council>-pro-r<N-1>" --browser-bundle-files --browser-bundle-format zip --slug "<council>-pro-r<N>" --wait --write-output "<work>/pro.r<N>.md" -p "Answer the attached council follow-up. Begin by listing every attached file you can read." --file "<work>/round<N>.md" --file "<revised files>"
```

- Compare Pro's reported file list against the attached files and report any missing file as an evidence gap. `--no-web` is a handoff rule here.
- Never blindly re-run a failed Oracle command. Check `browser.runtime.promptSubmitted` in `~/.oracle/sessions/<slug>/meta.json`; if true, collect the answer with the same `npx` prefix and `session <slug> --live --write-output "<work>/pro.r<N>.md"`.
- If the user marks Pro as non-blocking, return the council result without waiting for Pro and treat a late response as feedback.
- Note for Antigravity inside T3 Code: shell background tasks do not wake a finished turn automatically. When Pro is requested there, either launch Oracle through a Claude or Codex delegate, treat it as non-blocking or finish waiting before ending the turn.
