import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);

export const EFFORT_ORDER = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'ultrathink'];
const PROVIDERS = ['codex', 'claude', 'gemini'];
const CODEX_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'];
const CLAUDE_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const GEMINI_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

export const ALIASES = {
  astra: { provider: 'codex', model: 'gpt-6.2-astra' },
  sol: { provider: 'codex', model: 'gpt-6.2-sol' },
  opus: { provider: 'claude', model: 'claude-opus-5-5' },
  fable: { provider: 'claude', model: 'claude-fable-5-2' },
  sonnet: { provider: 'claude', model: 'claude-sonnet-5-5' },
  haiku: { provider: 'claude', model: 'claude-haiku-5-5' },
  neon: { provider: 'gemini', model: 'gemini-4-neon' },
  hydrogen: { provider: 'gemini', model: 'gemini-4-hydrogen' },
  carbon: { provider: 'gemini', model: 'gemini-4-carbon' },
  argon: { provider: 'gemini', model: 'gemini-4-argon' },
};

export function stepDownEffort(requested, available) {
  const reqIndex = EFFORT_ORDER.indexOf(requested);
  if (reqIndex === -1) throw new Error(`Unsupported effort: ${requested}`);
  const valid = available
    .filter(level => EFFORT_ORDER.includes(level))
    .sort((a, b) => EFFORT_ORDER.indexOf(a) - EFFORT_ORDER.indexOf(b));
  if (!valid.length) throw new Error('No supported effort levels available.');
  const atOrBelow = valid.filter(level => EFFORT_ORDER.indexOf(level) <= reqIndex);
  return atOrBelow.length ? atOrBelow.at(-1) : valid[0];
}

export function resolveModelAndProvider(rawModel, rawProvider = null) {
  if (!rawModel) throw new Error('--model is required.');
  if (rawProvider !== null) {
    const normalizedProvider = rawProvider.toLowerCase();
    if (!PROVIDERS.includes(normalizedProvider)) {
      throw new Error(`Unsupported provider "${rawProvider}". Use: ${PROVIDERS.join(', ')}.`);
    }
    rawProvider = normalizedProvider;
  }
  const lower = rawModel.trim().toLowerCase();
  const alias = ALIASES[lower];
  let provider = rawProvider ?? alias?.provider ?? null;
  if (!provider) {
    if (lower.startsWith('claude-')) provider = 'claude';
    else if (lower.startsWith('gemini-')) provider = 'gemini';
    else if (/^(gpt-|codex-|o[134](-|$))/.test(lower)) provider = 'codex';
  }
  if (!provider) {
    throw new Error(`Cannot infer provider for "${rawModel}". Pass --provider codex|claude|gemini.`);
  }
  const model = alias
    ? alias.model
    : (/^(claude-|gemini-|gpt-|codex-|o[134](-|$))/.test(lower) ? lower : rawModel.trim());
  return { provider, model };
}

export function parseArgs(argv) {
  const options = { model: null, provider: null, effort: 'high', promptFile: null, outputFile: null, noWeb: false, dryRun: false };
  const values = { '--model': 'model', '--provider': 'provider', '--effort': 'effort', '--prompt-file': 'promptFile', '--output': 'outputFile' };
  const flags = { '--no-web': 'noWeb', '--dry-run': 'dryRun' };
  const seen = new Set();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (seen.has(arg)) throw new Error(`Duplicate flag: ${arg}`);
    seen.add(arg);
    if (flags[arg]) options[flags[arg]] = true;
    else if (values[arg] && argv[i + 1] && !argv[i + 1].startsWith('--')) options[values[arg]] = argv[++i];
    else throw new Error(`Unknown flag or missing value: ${arg}`);
  }
  if (!EFFORT_ORDER.includes(options.effort)) {
    throw new Error(`Unsupported effort "${options.effort}". Use: ${EFFORT_ORDER.join(', ')}.`);
  }
  if (!options.promptFile) throw new Error('--prompt-file is required.');
  const resolved = resolveModelAndProvider(options.model, options.provider);
  return {
    ...options,
    ...resolved,
    promptFile: path.resolve(options.promptFile),
    outputFile: options.outputFile ? path.resolve(options.outputFile) : null,
  };
}

export function buildClaudeEnv(source = process.env) {
  const excluded = new Set([
    'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL',
    'ANTHROPIC_CUSTOM_HEADERS', 'CLAUDE_CODE_USE_BEDROCK',
    'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY',
  ]);
  return Object.fromEntries(Object.entries(source).filter(([key]) => !excluded.has(key.toUpperCase())));
}

export function buildGeminiEnv(source = process.env) {
  const excluded = new Set([
    'GEMINI_HOME', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GENAI_USE_VERTEXAI',
    'GOOGLE_CLOUD_PROJECT', 'GOOGLE_APPLICATION_CREDENTIALS',
  ]);
  return Object.fromEntries(Object.entries(source).filter(([key]) => {
    const upper = key.toUpperCase();
    return !excluded.has(upper) && !upper.startsWith('ANTIGRAVITY_');
  }));
}

function pathEntries(env) {
  return (env.PATH || env.Path || '').split(path.delimiter).filter(Boolean);
}

export function findCodex(env = process.env) {
  if (process.platform !== 'win32') return 'codex';
  const triple = process.arch === 'arm64' ? 'aarch64-pc-windows-msvc' : 'x86_64-pc-windows-msvc';
  const dirs = [...pathEntries(env), ...(env.APPDATA ? [path.join(env.APPDATA, 'npm')] : [])];
  for (const dir of dirs) {
    for (const rel of ['codex.exe', `node_modules/@openai/codex/node_modules/@openai/codex-win32-${process.arch}/vendor/${triple}/bin/codex.exe`]) {
      const candidate = path.resolve(dir, rel);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  throw new Error('Native codex.exe not found. Install Codex CLI or put it on PATH.');
}

export function findClaude(env = process.env, home = os.homedir()) {
  if (process.platform !== 'win32') return 'claude';
  const dirs = [
    ...pathEntries(env),
    path.join(home, '.local', 'bin'),
    ...(env.APPDATA ? [path.join(env.APPDATA, 'npm')] : []),
  ];
  for (const dir of dirs) {
    for (const rel of ['claude.exe', 'node_modules/@anthropic-ai/claude-code/bin/claude.exe']) {
      const candidate = path.join(dir, rel);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  throw new Error('Native claude.exe not found. Install Claude Code or put it on PATH.');
}

export function findAgy(env = process.env, home = os.homedir()) {
  const name = process.platform === 'win32' ? 'agy.exe' : 'agy';
  for (const dir of pathEntries(env)) {
    const candidate = path.join(dir, name);
    if (fs.existsSync(candidate)) return candidate;
  }
  const base = path.join(home, '.t3', 'tools', 'antigravity-acp', `${process.platform}-${process.arch}`);
  try {
    const { releaseId } = JSON.parse(fs.readFileSync(path.join(base, 'active.json'), 'utf8'));
    const candidate = path.join(base, 'versions', releaseId, name);
    if (fs.existsSync(candidate)) return candidate;
  } catch {}
  throw new Error('agy not found. Install the Antigravity CLI or put agy on PATH.');
}

export function requireClaudeAccount(executable, env, run = execFileSync) {
  let auth;
  try {
    auth = JSON.parse(run(executable, ['--safe-mode', 'auth', 'status', '--json'], {
      env, encoding: 'utf8', shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    }));
  } catch {
    throw new Error('Cannot verify Claude account login. Run claude auth login; no request was sent.');
  }
  if (auth?.loggedIn !== true || auth.authMethod !== 'claude.ai' || auth.apiProvider !== 'firstParty') {
    throw new Error('Council requires Claude account login, not an API key or cloud provider. Run claude auth login; no request was sent.');
  }
  return { authMethod: auth.authMethod, apiProvider: auth.apiProvider };
}

export function resolveGeminiEffort(executable, env, model, requestedEffort, run = execFileSync) {
  let listing;
  try {
    listing = run(executable, ['models'], {
      env, encoding: 'utf8', shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    throw new Error('Cannot list Antigravity models (not signed in under ~/.gemini, no network, or sandboxed); no request was sent.');
  }
  const slugs = listing.split(/\r?\n/).map(line => line.trim().split(/\s+/)[0]).filter(Boolean);
  const available = GEMINI_EFFORTS.filter(level => slugs.includes(`${model}-${level}`));
  if (available.length) return stepDownEffort(requestedEffort, available);
  const hasEffortSuffix = /-(low|medium|high|xhigh|max)$/.test(model);
  if (!hasEffortSuffix && slugs.includes(model)) return stepDownEffort(requestedEffort, GEMINI_EFFORTS);
  throw new Error(`${model} is not available on this Antigravity account; no request was sent.`);
}

export function buildCodexArgs(options, effectiveEffort) {
  const args = [
    'exec', '--ephemeral', '--json', '--skip-git-repo-check',
    '--model', options.model,
    '-c', `model_reasoning_effort="${effectiveEffort}"`,
    '-c', 'sandbox_mode="read-only"',
    '-c', 'approval_policy="never"',
    '-c', 'features.multi_agent=false',
  ];
  if (options.noWeb) args.push('-c', 'web_search="disabled"');
  args.push('-');
  return args;
}

export function buildClaudeArgs(options, effectiveEffort) {
  const readTools = options.noWeb ? 'Read,Glob,Grep' : 'Read,Glob,Grep,WebSearch,WebFetch';
  return [
    '--print', '--safe-mode', '--no-session-persistence', '--disable-slash-commands',
    '--model', options.model, '--effort', effectiveEffort,
    '--settings', JSON.stringify({ switchModelsOnFlag: false }),
    '--output-format', 'stream-json', '--verbose',
    '--permission-mode', 'dontAsk',
    '--tools', readTools, '--allowedTools', readTools,
  ];
}

export function buildGeminiSettings(options) {
  const deny = ['write_file(*)', 'command(*)', 'execute_url(*)', 'download_url(*)', 'mcp(*)'];
  if (options.noWeb) deny.push('read_url(*)');
  return {
    agentMode: '',
    modelProvider: '',
    allowNonWorkspaceAccess: true,
    permissions: { allow: ['read_file(*)'], deny },
  };
}

export function buildGeminiArgs(options, effectiveEffort) {
  return [
    '--input-format', 'stream-json', '--output-format', 'stream-json',
    '--disable-slash-commands',
    '--model', options.model, '--effort', effectiveEffort,
    '--settings', JSON.stringify(buildGeminiSettings(options)),
  ];
}

function tailLines(text, maxLines = 5) {
  return text.trim().split(/\r?\n/).filter(Boolean).slice(-maxLines).join(' | ');
}

export function parseJsonLines(raw) {
  const events = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) continue;
    try { events.push(JSON.parse(trimmed)); } catch {}
  }
  if (!events.length) {
    const detail = tailLines(raw);
    throw new Error(`No JSON events found in output.${detail ? ` ${detail}` : ''}`);
  }
  return events;
}

export function parseCodexOutput(raw) {
  const events = parseJsonLines(raw);
  const failed = events.find(e => e.type === 'turn.failed');
  if (failed || events.filter(e => e.type === 'turn.completed').length !== 1) {
    const errEvent = events.find(e => e.type === 'error');
    const detail = failed?.error?.message || failed?.message || errEvent?.message || '';
    throw new Error(`Codex turn did not complete successfully.${detail ? ` ${detail}` : ''}`);
  }
  const messages = events.filter(e => e.type === 'item.completed' && e.item?.type === 'agent_message');
  const answer = messages.at(-1)?.item?.text;
  if (typeof answer !== 'string' || !answer.trim()) throw new Error('Codex returned no answer.');
  return { answer };
}

export function parseClaudeOutput(raw, requestedModel) {
  const events = parseJsonLines(raw);
  const results = events.filter(e => e.type === 'result');
  if (results.length !== 1) throw new Error('Expected exactly one final Claude result.');
  const result = results[0];
  if (result.is_error || result.subtype !== 'success') {
    const detail = (Array.isArray(result.errors) && result.errors.length ? result.errors.join('; ') : '')
      || (typeof result.result === 'string' ? result.result.trim().slice(0, 300) : '');
    throw new Error(`Claude did not complete successfully: ${result.subtype || 'unknown result'}${detail ? ` (${detail})` : ''}`);
  }
  const models = events.filter(e => e.type === 'assistant').map(e => e.message?.model).filter(Boolean);
  const matchesModel = id => id === requestedModel || id.startsWith(`${requestedModel}-`);
  const usageKeys = Object.keys(result.modelUsage || {});
  if (!models.length || models.some(m => !matchesModel(m)) || (usageKeys.length && !usageKeys.some(matchesModel))) {
    throw new Error(`Requested ${requestedModel}; Claude used ${models.join(', ') || 'unknown'}.`);
  }
  if (typeof result.result !== 'string' || !result.result.trim()) throw new Error('Claude returned no answer.');
  const out = { answer: result.result };
  if (result.permission_denials?.length) out.permissionDenials = result.permission_denials.length;
  return out;
}

export function parseGeminiOutput(raw, requestedModel) {
  const events = parseJsonLines(raw);
  const inits = events.filter(e => e.event === 'init');
  const results = events.filter(e => e.event === 'result');
  if (inits.length !== 1 || results.length !== 1) throw new Error('Expected exactly one init and one result event.');
  const initModel = inits[0].init?.model;
  if (initModel !== requestedModel) {
    throw new Error(`Requested ${requestedModel}; agy started ${initModel || 'unknown'}.`);
  }
  const result = results[0].result;
  if (result?.status !== 'SUCCESS') {
    throw new Error(`Gemini did not complete successfully: ${result?.status || 'missing result'} ${result?.error || ''}`.trim());
  }
  const deniedActions = (result.denied_actions || []).map(a => a.action || a);
  if (typeof result.response !== 'string' || !result.response.trim()) {
    throw new Error(`Gemini returned no answer.${deniedActions.length ? ` Denied actions: ${deniedActions.join(', ')}.` : ''}`);
  }
  const out = { answer: result.response };
  if (deniedActions.length) out.deniedActions = deniedActions;
  return out;
}

export function runProcess(executable, args, input, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      env,
      shell: false,
      windowsHide: true,
      detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const outChunks = [];
    const errChunks = [];
    let failure = null;
    const stop = () => {
      failure = new Error('Member turn interrupted.');
      if (child.pid) {
        try {
          if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
          else process.kill(-child.pid, 'SIGTERM');
        } catch {
          try { child.kill(); } catch {}
        }
      }
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    child.stdout.on('data', chunk => outChunks.push(chunk));
    child.stderr.on('data', chunk => errChunks.push(chunk));
    child.once('error', error => { failure ||= error; });
    child.stdin.on('error', error => {
      if (error.code === 'EPIPE' || error.code === 'EOF') return;
      failure ||= error;
    });
    child.once('close', (code, signal) => {
      process.removeListener('SIGINT', stop);
      process.removeListener('SIGTERM', stop);
      const stdout = Buffer.concat(outChunks).toString('utf8');
      const stderr = Buffer.concat(errChunks).toString('utf8');
      if (failure) reject(failure);
      else resolve({ code, signal, stdout, stderr });
    });
    child.stdin.end(input, 'utf8');
  });
}

export async function main(argv, deps = {}) {
  const options = parseArgs(argv);
  const prompt = fs.readFileSync(options.promptFile, 'utf8');
  if (!prompt.trim()) throw new Error('Empty prompt file.');

  let executable;
  let env;
  let effectiveEffort;
  let args;
  let input = prompt;

  if (options.provider === 'codex') {
    executable = (deps.findCodex ?? findCodex)();
    env = process.env;
    effectiveEffort = stepDownEffort(options.effort, CODEX_EFFORTS);
    args = buildCodexArgs(options, effectiveEffort);
  } else if (options.provider === 'claude') {
    executable = (deps.findClaude ?? findClaude)();
    env = buildClaudeEnv();
    effectiveEffort = stepDownEffort(options.effort, CLAUDE_EFFORTS);
    args = buildClaudeArgs(options, effectiveEffort);
  } else {
    executable = (deps.findAgy ?? findAgy)();
    env = buildGeminiEnv();
    effectiveEffort = options.dryRun
      ? stepDownEffort(options.effort, GEMINI_EFFORTS)
      : (deps.resolveGeminiEffort ?? resolveGeminiEffort)(executable, env, options.model, options.effort);
    args = buildGeminiArgs(options, effectiveEffort);
    input = `${JSON.stringify({ event: 'user', message: { content: prompt } })}\n`;
  }

  if (options.dryRun) {
    const out = {
      status: 'dry-run',
      provider: options.provider,
      model: options.model,
      requestedEffort: options.effort,
      effectiveEffort,
      noWeb: options.noWeb,
      executable,
      args,
      cwd: process.cwd(),
    };
    if (options.provider === 'gemini') out.effortChecked = false;
    return out;
  }

  if (options.provider === 'claude') (deps.requireClaudeAccount ?? requireClaudeAccount)(executable, env);

  const { code, signal, stdout, stderr } = await (deps.runProcess ?? runProcess)(executable, args, input, env);
  const exitLabel = signal ? `signal ${signal}` : `code ${code}`;
  if (!stdout.trim()) {
    const detail = tailLines(stderr);
    throw new Error(`${options.provider} exited (${exitLabel}) without output.${detail ? ` ${detail}` : ''}`);
  }

  let parsed;
  try {
    if (options.provider === 'codex') parsed = parseCodexOutput(stdout);
    else if (options.provider === 'claude') parsed = parseClaudeOutput(stdout, options.model);
    else parsed = parseGeminiOutput(stdout, options.model);
  } catch (error) {
    const detail = tailLines(stderr);
    if (code !== 0) {
      throw new Error(`${options.provider} exited (${exitLabel}): ${error.message}${detail ? ` (${detail})` : ''}`);
    }
    throw new Error(`${error.message}${detail ? ` (stderr: ${detail})` : ''}`);
  }

  if (code !== 0) {
    const detail = tailLines(stderr);
    throw new Error(`${options.provider} exited (${exitLabel}).${detail ? ` ${detail}` : ''}`);
  }

  const summary = {
    status: 'completed',
    provider: options.provider,
    model: options.model,
    requestedEffort: options.effort,
    effectiveEffort,
    noWeb: options.noWeb,
  };
  if (parsed.permissionDenials) summary.permissionDenials = parsed.permissionDenials;
  if (parsed.deniedActions) summary.deniedActions = parsed.deniedActions;

  if (options.outputFile) {
    fs.mkdirSync(path.dirname(options.outputFile), { recursive: true });
    fs.writeFileSync(options.outputFile, `${parsed.answer.trimEnd()}\n`, 'utf8');
    summary.outputFile = options.outputFile;
  } else {
    summary.result = parsed.answer;
  }
  return summary;
}

function isDirectRun() {
  if (!process.argv[1]) return false;
  try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(SELF); }
  catch { return path.resolve(process.argv[1]) === SELF; }
}

if (isDirectRun()) {
  main(process.argv.slice(2)).then(result => {
    console.log(JSON.stringify(result, null, 2));
  }).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
