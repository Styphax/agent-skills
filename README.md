# agent-skills

Skills for Claude Code and OpenAI Codex.

| Skill | Runs in | Folder |
| --- | --- | --- |
| `codex-duel` | Claude Code | `claude-code/codex-duel` |
| `claude-duel` | Codex | `codex/claude-duel` |
| `bmw-lease-rates` | Claude Code and Codex | `shared/bmw-lease-rates` |
| `vw-lease-rates` | Codex | `codex/vw-lease-rates` |
| `openrouter-agent` | Codex on Windows | `codex/openrouter-agent` |
| `clear-writing` | Claude Code | `claude-code/clear-writing` |
| `council` | Claude Code, Codex, Antigravity and T3 Code | `shared/council` |

## Duel skills

`codex-duel` and `claude-duel` are two mirror-image skills for a bounded
adversarial review between Claude and OpenAI Codex.

`codex-duel` runs in Claude Code: Claude answers first, Codex attacks the
answer, Claude integrates what survives, at most two Codex turns.

`claude-duel` runs in Codex: Codex answers first, Claude Code attacks the
answer, Codex integrates what survives, at most two Claude turns.

Both skills return one integrated answer by default. Add `--blind` to
withhold the lead's answer in round 1, then compare and challenge the
independent answers in round 2. Blind mode always uses two reviewer turns.

For authorized code changes, check the final revised files after the last
edit. If round 2 remains available, send the revised artifact and check
results to the reviewer. Agreement alone does not verify the implementation.

Runtime and wide-mode details live in each skill's `references/` directory.
Release histories are preserved in separate `CHANGELOG.md` files.

Both also offer `--wide` for open or broad questions: round 1 is blind, both
models list the defensible answers independently, the lead merges them with
origin tags, and the final response is a map of candidates with the points
where the models weigh differently, not a single conclusion. `--steer` adds
one pause after the merge in which the user steers round 2 (deepen, drop,
add).

## codex-duel 1.5.1 (runs in Claude Code)

### Requirements

- Claude Code.
- Node.js.
- An installed, authenticated Codex CLI. The included helper calls
  `codex exec` directly.

### Install

Copy `claude-code/codex-duel` to `~/.claude/skills/codex-duel`.

The companion plugin and its old `max` effort patch are no longer required.
The patch remains in the repository for older releases.

### Usage

Use only on an explicit user request to run Codex Duel. Ask Claude in
natural language (for example, "Use Codex Duel to review this change") or
invoke it directly:

```
/codex-duel [flags] <question>
```

| Flag | Values | Default |
| --- | --- | --- |
| `--model` | `astra`, `sol`, `terra`, `luna` or the full ids `gpt-6.2-astra`, `gpt-6.2-sol`, `gpt-6-astra`, `gpt-6.1-sol`, `gpt-6-sol`, `gpt-6-luna`, `gpt-5.6-sol`, `gpt-5.6-terra`, `gpt-5.6-luna` | `astra` |
| `--effort` | `low`, `medium`, `high`, `xhigh`, `max` | `xhigh` |
| `--fast` | no value | off |
| `--blind` | no value | off |
| `--wide` | no value; includes a blind first pass | off |
| `--steer` | no value, requires `--wide` | off |

The aliases select `gpt-6.2-astra`, `gpt-6.2-sol`, `gpt-5.6-terra` and
`gpt-6-luna`, respectively. Terra is a legacy option. Explicit full model
IDs are preserved.

### Notable behavior

- The local helper runs in the background and resumes the exact saved session
  ID, even when another task ran between rounds.
- Read-only by default. File edits require authorization in the underlying task.
- `--fast` requests fast processing for each invocation. Without it, the helper
  requests the default tier. Saved configuration stays untouched on success,
  failure and pauses.
- The helper enforces two reviewer turns and one active worker per state file.
- Model and effort are explicitly requested. The exec event stream does not
  independently attest the serving model or effort.
- Runtime checks use simulated CLI responses. No live model calls were made
  for this release.

## claude-duel 1.2.0 (runs in Codex)

### Requirements

- Node.js.
- An installed, authenticated Claude Code CLI, version 2.1.257 or newer for
  Fable 5.1.

### Install

Copy `codex/claude-duel` to `~/.codex/skills/claude-duel`.

### Usage

Use only on an explicit user request to run Claude Duel. Ask Codex in
natural language (for example, "Use Claude Duel to review this change") or
invoke it directly:

```
$claude-duel [flags] <question>
```

| Flag | Values | Default |
| --- | --- | --- |
| `--model` | `fable`, `fable-5.1`, `claude-fable-5-1`, or an explicitly requested full `claude-...` model ID | `claude-fable-5-1` |
| `--effort` | `low`, `medium`, `high`, `xhigh`, `max` | `xhigh` |
| `--blind` | no value | off |
| `--wide` | no value; includes a blind first pass | off |
| `--steer` | no value, requires `--wide` | off |

### Notable behavior

- The reviewer (Claude Code) gets only `Read`, `Glob`, `Grep`, `WebSearch`,
  `WebFetch`. Pass `--no-web` to drop the two web tools.
- The helper disables content-based automatic model switching for each
  invocation with `switchModelsOnFlag: false`.
- The helper checks the reviewer model on every assistant message in
  Claude's structured event stream, not just on aggregate usage.
- Maximum two Claude turns per duel.

## council 2.0.0 (runs in Claude Code, Codex, Antigravity and T3 Code)

Adapted from the `council` skill in Theo Browne's (t3dotgg) MIT-licensed
[tstack](https://github.com/t3dotgg/tstack) repository ([original
SKILL.md](https://github.com/t3dotgg/tstack/blob/main/skills/council/SKILL.md)).
Puts one question, decision, plan or review to GPT-6.2 Astra, Claude Opus
5.5 and Gemini 4 Neon in parallel, all at `high` effort, then integrates
their positions into one answer with origin tags. ChatGPT Pro and other
models join on request. Changes from the original: a fixed default council,
a blind first round, a script that runs members of all three providers
outside T3 Code, and account-login checks for Claude and Gemini members.

Version 2.0.0 drops the member picker, session resume, the target score and
the fixed model lists of 1.7.0, and replaces the three stateful helpers with
one stateless script. The changelog is at the end of `SKILL.md`.

### Requirements

- In T3 Code: signed-in `codex`, `claudeAgent` and `antigravity` providers.
  Members run through T3 Code's `delegate_task`.
- Outside T3 Code: Node.js and an installed, authenticated CLI for each
  provider in the council: Codex CLI for OpenAI models, Claude Code signed
  in with a claude.ai account for Anthropic models, and the Antigravity CLI
  (`agy`) signed in under the default `~/.gemini` home for Gemini models.
  The script finds `agy` on PATH or in T3 Code's tool folder.
- For Pro: a local session (not a cloud one), Node.js 24 or newer, Chrome,
  and a ChatGPT plan with Pro. The skill runs the latest
  [Oracle](https://github.com/steipete/oracle) release through `npx`, so
  Oracle needs no separate install. Sign in once in the Chrome window
  Oracle opens on the first run.

### Install

Copy `shared/council` to `~/.claude/skills/council` or
`~/.codex/skills/council`. For Antigravity, list the folder that contains
`council` in `~/.gemini/config/skills.json`.

### Usage

Use only on an explicit user request for the council (for example, "ask
the council whether ...") or invoke it directly:

```
/council <request>
$council <request>
```

The council starts right away without a picker. To change it, name
members, models or effort in the request (for example, "ask the council
with Sol and Fable at xhigh") or use these options:

| Option | Values | Default |
| --- | --- | --- |
| `--members` | `astra`, `sol`, `opus`, `fable`, `sonnet`, `haiku`, `neon`, `hydrogen`, `carbon`, `argon`, `pro` or full model ids | `astra`, `opus`, `neon` |
| `--effort` | `low`, `medium`, `high`, `xhigh`, `max`, and higher levels where a provider offers them; a level above a model's maximum steps down to that maximum | `high` |
| `--no-web` | no value | off; set only when the user asks for it |

### Notable behavior

- In T3 Code, the lead resolves models and effort levels with
  `orchestrator_capabilities` and starts every member in parallel with
  `delegate_task`, each on its provider's own account-backed instance.
  Read-only, no delegation and `--no-web` are rules in the task prompt.
- Outside T3 Code, the lead writes the handoff to a file and runs
  `scripts/run-member.mjs` once per member, all in parallel. Each call is
  stateless and prints a JSON summary with the requested and effective
  effort. Details are in `references/cli.md`.
  - Codex members run `codex exec --ephemeral` in the read-only sandbox.
  - Claude members run `claude --print` with read and web tools only. The
    script removes inherited API keys, custom endpoints and cloud-provider
    flags from the child environment and checks `claude auth status` for a
    claude.ai login before it sends the prompt. There is no API-key
    fallback. In Claude Code, Claude members can also run as native
    subagents.
  - Gemini members run `agy` with inline settings that allow file reads
    and, unless `--no-web`, web access, and deny writes and shell commands.
    The script removes Google API keys from the child environment and
    checks with `agy models` that the account offers the model. These
    members cannot list folders, so the handoff names the key files by
    path.
- In Codex and in standalone Antigravity, the lead runs the script and
  Oracle outside the terminal sandbox (`require_escalated` or
  `BypassSandbox: true`), because the sandbox blocks network access and
  the CLI home folders.
- Round 1 is blind: the lead forms its own view first and keeps it out of
  the handoff. The lead checks each answer against the code or sources as
  it arrives, while the other members still work.
- Each further round starts fresh with the prior positions by member, what
  changed and the open disagreements. Only Pro continues its ChatGPT
  conversation, through Oracle's `--followup`. The council continues until
  every blocking member is satisfied, a round changes nothing material, or
  the user stops.
- A failed member is reported, not replaced, and the council continues
  with the others.
- For a review, every member gives a score per round. There is no target
  score. Members do not deduct points for missing permanent tests on
  narrow fixes, and the lead does not add tests or helpers only to raise a
  score.
- Pro runs through Oracle's browser mode (`--model gpt-6-pro`) with the
  attached files only, sent as one zip. It counts against your ChatGPT Pro
  usage, and each round takes 10 to 60 minutes. A user can mark Pro as
  non-blocking, so the council answers without waiting for it.
- Verified for 2.0.0: 13 offline unit tests (`node --test
  shared/council/scripts/run-member.test.mjs`) and `--dry-run`, which
  found the Codex, Claude and Antigravity binaries on Windows. Not
  verified: live model runs through the script, `delegate_task` in T3
  Code, and the Oracle commands for Pro.

## bmw-lease-rates 1.3.0 (runs in Claude Code and Codex)

Calculates current BMW.de used-car lease rates for every vehicle in a
filtered results URL, for a given term, annual mileage and down payment.
Writes a Markdown table of private-customer gross rates and a JSON file with
every quote.

### Requirements

- Node.js 18 or newer. No browser.

### Install

Copy `shared/bmw-lease-rates` to `~/.claude/skills/bmw-lease-rates` or
`~/.codex/skills/bmw-lease-rates`.

### Usage

Give the agent a BMW.de Gebrauchtwagen results URL and ask for lease rates.
The script also runs on its own:

```
node shared/bmw-lease-rates/scripts/bmw_lease_rates.mjs --url "<BMW_RESULTS_URL>" --term 36 --mileage 10000 --down-payment 0 --out .
```

Offline regression tests with mocked responses: `node --test shared/bmw-lease-rates/tests/lease-rates.test.mjs`.

## vw-lease-rates 1.1.0 (runs in Codex)

Calculates real VWFS private lease rates (PrivatLeasing) through VWFS
WebCalc for every vehicle in a Volkswagen.de used-car search URL. Several
terms per run are possible (`--terms 24-36`). Writes Markdown and JSON. The
skill text is in German.

### Requirements

- Node.js 18 or newer. No browser.

### Install

Copy `codex/vw-lease-rates` to `~/.codex/skills/vw-lease-rates`.

### Usage

Give the agent a Volkswagen.de search URL and ask for lease rates. The script
also runs on its own:

```
node codex/vw-lease-rates/scripts/vw_lease_rates.mjs --url "<VW_SEARCH_URL>" --terms 24-36 --mileage 10000 --down-payment 0 --out .
```

Offline regression tests with mocked responses: `node --test codex/vw-lease-rates/tests/lease-rates.test.mjs`.

## openrouter-agent 1.1.1 (runs in Codex on Windows)

Runs a bounded OpenRouter consultation in a separate Codex process while the
parent Desktop session keeps its OpenAI provider and model catalog.

### Requirements and install

Windows, PowerShell 5.1 or newer, Node.js 20.3 or newer, the npm installation
of Codex CLI and an OpenRouter API key. Copy `codex/openrouter-agent` to
`~/.codex/skills/openrouter-agent`, then follow the included
[setup instructions](codex/openrouter-agent/references/setup.md). The package
includes its runtime, credential hook and isolated-configuration initializer.

The default `@preset/z-ai-glm-5-3-flash` is an account-owned OpenRouter preset,
not a public model ID. To reproduce it, create a preset with that slug,
select `z-ai/glm-5.3-flash` and set reasoning effort to `max`. The original
preset also enables `openrouter:datetime`, `openrouter:web_search` and
`openrouter:web_fetch`. Those server tools can incur additional charges.
Alternatively, pass `-Model z-ai/glm-5.3-flash -Effort max` to use the model
directly without that preset or its tools. No account configuration or API
key is included in this repository.

### Usage

Use only on an explicit user request for an OpenRouter consultation. Ask
Codex in natural language (for example, "Have OpenRouter Agent review this
change") or invoke it directly:

```text
$openrouter-agent <bounded task>
```

The PowerShell helper also exposes `-Model`, `-ExpectedModel`, `-Effort`,
`-MaxRequests`, `-TimeoutSeconds` and `-ValidateOnly`. Readiness reads current
model and preset metadata without starting inference.

The defaults are GLM 5.3 Flash with `max`, 25 minutes and at most eight
forwarded Responses requests. Automatic retries are disabled. A temporary
loopback gateway checks the responding model and enforces the request cap.
The child runs read-only; the parent handles authorized edits. A request cap
does not cap the cost of server-side tools or internal provider work.

Runtime verification for version 1.1.0 covered 24 offline tests, the real Codex CLI
against simulated responses and read-only metadata checks. No paid inference
was used for the update or publication.

## clear-writing 1.0.0 (runs in Claude Code)

A light version of ASD-STE100 Simplified Technical English for agent answers,
in English and German. It keeps 13 of 16 core rules: one word per thing, no
private labels or undefined abbreviations, verbs for actions, one idea per
sentence, no semicolons, vertical lists, main statement first, and a reason
with every instruction. It leaves out the STE dictionary and the bans on
perfect tenses and "-ing" forms, because those fit English manuals only.

### Install

Copy `claude-code/clear-writing` to `~/.claude/skills/clear-writing`.

### Usage

Manual only (`disable-model-invocation: true`):

```text
/clear-writing [text or task to apply it to]
```

Without an argument, the rules apply from the call to the end of the session.

## License

MIT. `council` is adapted from Theo Browne's
[tstack](https://github.com/t3dotgg/tstack), also MIT.
