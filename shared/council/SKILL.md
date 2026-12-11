---
name: council
description: Put a question, decision, plan or review to a parallel council of models from different providers (default GPT-6.3 Astra, Claude Opus 5.5 and Gemini 4 Neon at high; optional ChatGPT Pro and other models), only when the user explicitly asks for the council. Inspecting or editing the skill does not convene it.
allowed-tools: Bash(node:*), Bash(npx -y @steipete/oracle@latest:*)
metadata:
  version: 2.0.1
  source: https://github.com/t3dotgg/tstack/blob/main/skills/council/SKILL.md
---

# Council

Put the user's request to every member independently and in parallel, then decide from evidence. The lead is not a member. Do not average positions, manufacture disagreement or force consensus. Keep scope fixed: report findings beyond the request instead of implementing them, and never add tests or extract helpers solely to satisfy optional nits or chase a higher score once real bugs are fixed.

## Members and options

Start right away without a picker. Default council (all at `high` effort):

- OpenAI: GPT-6.3 Astra (`gpt-6.3-astra`)
- Anthropic: Claude Opus 5.5 (`claude-opus-5-5`)
- Google: Gemini 4 Neon (`gemini-4-neon`)

If the user names specific members, models, effort levels or flags (such as `--members`, `--effort`, `--no-web`), use those. When a model's maximum effort is known to be lower than requested (from `orchestrator_capabilities` in T3 Code, `agy models` for Gemini CLI, or CLI limits), step down to the highest available effort and report the effective effort. ChatGPT Pro runs only when explicitly requested; if the user marks a member as non-blocking, do not wait for it and treat a late response as feedback without recording its score.

Web access stays on by default. Disable it (`--no-web`) only when the user explicitly asks for it. Without a new request, use the latest substantive request in the conversation and preserve its language and constraints. Never silently substitute an unavailable or failed member; report the failure and continue with the remaining members.

## Running members

- In T3 Code: call `orchestrator_capabilities` to resolve providers, models and effort options, then launch every member in parallel with `delegate_task` (`mode: "async"`). Pick each model's native account-backed provider (`codex` for OpenAI, `claudeAgent` for Anthropic, `antigravity` for Google) and avoid cross-routing (such as Claude via Antigravity) or API/proxy instances unless explicitly requested. Keep members read-only, non-delegating and (when `--no-web` is set) offline via the task prompt. For ChatGPT Pro, which has no T3 provider, see [references/cli.md](references/cli.md).
- Outside T3 Code (Claude Code, Codex CLI, standalone Antigravity): follow [references/cli.md](references/cli.md) using `scripts/run-member.mjs` (or native background subagents in Claude Code for Claude models when on account login). Claude and Gemini CLI runs always use account logins, never API keys.

## Round 1

1. Before an audit or review on existing work where edits are authorized, finish known fixes and run relevant checks first so members judge the current state. Skip fixes on work being replaced. Announce the members, effort levels (or effective levels once resolved) and active flags.
2. Form the lead's own view before reading any member answer.
3. Give every member the same self-contained handoff: the exact request, relevant facts, constraints, file paths or context and evidence gaps. Include only authorized material, never secrets, and nothing that reveals the lead's view. Instruct members to stay read-only, not delegate, not read other members' outputs in `work/` and, when `--no-web` is set, rely only on supplied or local material without web search or URL fetches. Ask for an independent answer separating verified facts from judgment, key assumptions or alternatives and the strongest counterargument. For a review, also ask for findings by severity and a score out of 10 (half points allowed). For code reviews, tell members not to deduct points for missing permanent tests on narrow fixes, UI polish or exotic edges when verification proof is provided, and to flag low-value or redundant new tests in the diff.
4. Do not wait idle. As each answer arrives, verify its findings against the code or sources right away while other members finish. Do not edit files while another member still reviews the same checkout.

## Further rounds

After reviewing all blocking answers, apply accepted changes if edits are authorized and run relevant checks on the final files. Agreement alone is not verification.

Start a fresh round with all active blocking members when material objections remain, when changes warrant a re-check or when the user asks. Each round starts fresh (new `delegate_task` in T3 Code, new `run-member.mjs` call outside T3 Code; ChatGPT Pro continues its thread via `--followup`, and unfinished non-blocking runs are neither awaited nor followed up). Pass the concise map of prior positions tagged by member, what changed, verification results and open disagreements. Ask each member to check what remains, concede resolved points, state whether it is satisfied and, for a review, give an updated score.

Continue until all active blocking members are satisfied, a round changes nothing material or the user stops.

## Result

Return one integrated answer covering the lead's conclusion and surviving reasoning, material corrections, remaining disagreements tagged with member names (for example `[Astra, Neon]`) and each side's reasons, uncertainty and next steps.

For a review, add a score table per member and round; write `no score` if a member gives none. If the work ends in an open pull request, edit the PR description to insert a `## Council review` section with `Rounds: N` and the table (before any final model and harness line), instead of posting a comment.

End with one line naming members, effective effort levels, flags, completed rounds and any failed member. Claim consensus only when every member agrees on the conclusion and main reasons. Omit raw transcripts unless asked.

## CHANGELOG

### 2.0.1 (2026-12-11)

The default OpenAI member and the `astra` alias now use GPT-6.3 Astra. To request GPT-6.2 Astra, use `gpt-6.2-astra`.

### 2.0.0 (2026-12-07)

Simplified the skill along the lines of `t3dotgg/tstack` while keeping multi-provider support outside T3 Code:

- Default council changed to three models without a pre-run picker: GPT-6.2 Astra, Claude Opus 5.5 and Gemini 4 Neon (all at `high`). ChatGPT Pro is now opt-in and supports non-blocking runs.
- In T3 Code, members run natively via `orchestrator_capabilities` and parallel `delegate_task` on each provider's native instance instead of CLI wrappers and Antigravity polling loops.
- Removed mandatory session resume, `--target-score` loops, hardcoded model whitelists and single-provider failure deadlocks; effort requests step down automatically where limits are known.
- Replaced the three stateful CLI wrappers and two Gemini agent files with one stateless `scripts/run-member.mjs` and a compact `references/cli.md` for use outside T3 Code (retaining Claude and Gemini account-login protection and read-only guardrails).
- Adopted immediate triage of arriving results ("do not wait idle") and explicit anti-score-chasing guidance for code reviews.
