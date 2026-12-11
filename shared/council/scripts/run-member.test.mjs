import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  parseArgs,
  stepDownEffort,
  resolveModelAndProvider,
  buildClaudeEnv,
  buildGeminiEnv,
  requireClaudeAccount,
  resolveGeminiEffort,
  buildCodexArgs,
  buildClaudeArgs,
  buildGeminiSettings,
  buildGeminiArgs,
  parseCodexOutput,
  parseClaudeOutput,
  parseGeminiOutput,
  findCodex,
  findClaude,
  findAgy,
  runProcess,
  main,
} from './run-member.mjs';

test('resolves aliases, normalizes case and rejects unsupported providers cleanly', () => {
  assert.deepEqual(resolveModelAndProvider('astra'), { provider: 'codex', model: 'gpt-6.3-astra' });
  assert.deepEqual(resolveModelAndProvider('gpt-6.2-astra'), { provider: 'codex', model: 'gpt-6.2-astra' });
  assert.deepEqual(resolveModelAndProvider('opus'), { provider: 'claude', model: 'claude-opus-5-5' });
  assert.deepEqual(resolveModelAndProvider('neon'), { provider: 'gemini', model: 'gemini-4-neon' });
  assert.deepEqual(resolveModelAndProvider('GPT-6.1-Terra'), { provider: 'codex', model: 'gpt-6.1-terra' });
  assert.deepEqual(resolveModelAndProvider('Claude-Opus-6-0'), { provider: 'claude', model: 'claude-opus-6-0' });
  assert.deepEqual(resolveModelAndProvider('Gemini-4-Neon'), { provider: 'gemini', model: 'gemini-4-neon' });
  assert.deepEqual(resolveModelAndProvider('custom-model', 'codex'), { provider: 'codex', model: 'custom-model' });
  assert.throws(() => resolveModelAndProvider('unknown-model'), /Cannot infer provider/);
  assert.throws(() => resolveModelAndProvider('opus', 'anthropic'), /Unsupported provider "anthropic"/);
});

test('effort automatically steps down to highest available level', () => {
  assert.equal(stepDownEffort('max', ['low', 'medium', 'high', 'xhigh']), 'xhigh');
  assert.equal(stepDownEffort('xhigh', ['low', 'medium', 'high']), 'high');
  assert.equal(stepDownEffort('ultra', ['low', 'medium', 'high', 'xhigh', 'max']), 'max');
  assert.equal(stepDownEffort('high', ['low', 'medium', 'high', 'xhigh']), 'high');
  assert.equal(stepDownEffort('low', ['high', 'max']), 'high');
});

test('parseArgs validates flags, defaults effort to high and resolves paths', () => {
  const def = parseArgs(['--model', 'astra', '--prompt-file', 'p.md']);
  assert.equal(def.effort, 'high');
  const opts = parseArgs(['--model', 'opus', '--effort', 'high', '--prompt-file', 'p.md', '--output', 'out.md', '--no-web']);
  assert.equal(opts.provider, 'claude');
  assert.equal(opts.model, 'claude-opus-5-5');
  assert.equal(opts.effort, 'high');
  assert.equal(opts.noWeb, true);
  assert.ok(path.isAbsolute(opts.promptFile));
  assert.ok(path.isAbsolute(opts.outputFile));
  assert.throws(() => parseArgs(['--model', 'opus', '--prompt-file', 'p.md', '--model', 'neon']), /Duplicate flag/);
  assert.throws(() => parseArgs(['--model', 'opus']), /--prompt-file is required/);
});

test('Claude child env strips API and cloud overrides while keeping OAuth and parent intact', () => {
  const source = Object.freeze({
    PATH: 'sys', ANTHROPIC_API_KEY: 'key', anthropic_auth_token: 'tok',
    ANTHROPIC_BASE_URL: 'https://example.invalid', ANTHROPIC_CUSTOM_HEADERS: 'h',
    CLAUDE_CODE_USE_BEDROCK: '1', CLAUDE_CODE_USE_VERTEX: '1', CLAUDE_CODE_USE_FOUNDRY: '1',
    CLAUDE_CODE_OAUTH_TOKEN: 'oauth', APPDATA: 'app',
  });
  assert.deepEqual(buildClaudeEnv(source), { PATH: 'sys', CLAUDE_CODE_OAUTH_TOKEN: 'oauth', APPDATA: 'app' });
  assert.equal(source.ANTHROPIC_API_KEY, 'key');
});

test('Claude account check requires claude.ai firstParty login and hides subprocess errors', () => {
  const env = buildClaudeEnv({ ANTHROPIC_API_KEY: 'key', PATH: 'p' });
  const auth = requireClaudeAccount('claude', env, (exe, args, opts) => {
    assert.equal(exe, 'claude');
    assert.deepEqual(args, ['--safe-mode', 'auth', 'status', '--json']);
    assert.equal(opts.env, env);
    return JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty' });
  });
  assert.deepEqual(auth, { authMethod: 'claude.ai', apiProvider: 'firstParty' });

  for (const bad of [
    { loggedIn: false, authMethod: 'claude.ai', apiProvider: 'firstParty' },
    { loggedIn: true, authMethod: 'api_key', apiProvider: 'firstParty' },
    { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'bedrock' },
    {},
  ]) {
    assert.throws(() => requireClaudeAccount('claude', {}, () => JSON.stringify(bad)), /requires Claude account login/);
  }
  assert.throws(() => requireClaudeAccount('claude', {}, () => { throw new Error('secret-token'); }),
    err => /Cannot verify/.test(err.message) && !err.message.includes('secret-token'));
});

test('Gemini child env strips API keys, GEMINI_HOME and ANTIGRAVITY overrides', () => {
  const source = Object.freeze({
    PATH: 'p', GEMINI_HOME: 'h', gemini_api_key: 'k', GOOGLE_API_KEY: 'k',
    ANTIGRAVITY_EXTENSION_PORT: '1', GOOGLE_APPLICATION_CREDENTIALS: 'c', USERPROFILE: 'u',
  });
  assert.deepEqual(buildGeminiEnv(source), { PATH: 'p', USERPROFILE: 'u' });
  assert.equal(source.GEMINI_HOME, 'h');
});

test('Gemini model check dynamically steps down effort and rejects unavailable or suffixed models', () => {
  const listing = [
    'Fetching available models...',
    'gemini-4-neon-low\tGemini 4 Neon (Low)',
    'gemini-4-neon-medium\tGemini 4 Neon (Medium)',
    'gemini-4-neon-high\tGemini 4 Neon (High)',
    'gemini-4-neon-xhigh\tGemini 4 Neon (XHigh)',
    'gemini-4-argon-high\tGemini 4 Argon (High)',
  ].join('\n');
  assert.equal(resolveGeminiEffort('agy', {}, 'gemini-4-neon', 'xhigh', () => listing), 'xhigh');
  assert.equal(resolveGeminiEffort('agy', {}, 'gemini-4-neon', 'max', () => listing), 'xhigh');
  assert.equal(resolveGeminiEffort('agy', {}, 'gemini-4-argon', 'xhigh', () => listing), 'high');
  assert.throws(() => resolveGeminiEffort('agy', {}, 'gemini-4-carbon', 'high', () => listing), /not available/);
  assert.throws(() => resolveGeminiEffort('agy', {}, 'gemini-4-neon-xhigh', 'xhigh', () => listing), /not available/);
  assert.throws(() => resolveGeminiEffort('agy', {}, 'gemini-4-neon', 'xhigh', () => { throw new Error('err'); }), /Cannot list/);
});

test('provider CLI args enforce strict read-only, account mode and optional --no-web', () => {
  const codexWeb = buildCodexArgs({ model: 'gpt-6.2-astra', noWeb: false }, 'xhigh');
  assert.ok(codexWeb.includes('--ephemeral'));
  assert.ok(codexWeb.includes('sandbox_mode="read-only"'));
  assert.ok(!codexWeb.includes('web_search="disabled"'));
  const codexOffline = buildCodexArgs({ model: 'gpt-6.2-astra', noWeb: true }, 'xhigh');
  assert.ok(codexOffline.includes('web_search="disabled"'));

  const claudeWeb = buildClaudeArgs({ model: 'claude-opus-5-5', noWeb: false }, 'high');
  assert.ok(claudeWeb.includes('--safe-mode') && claudeWeb.includes('--no-session-persistence'));
  assert.equal(claudeWeb[claudeWeb.indexOf('--tools') + 1], 'Read,Glob,Grep,WebSearch,WebFetch');
  const claudeOffline = buildClaudeArgs({ model: 'claude-opus-5-5', noWeb: true }, 'high');
  assert.equal(claudeOffline[claudeOffline.indexOf('--tools') + 1], 'Read,Glob,Grep');

  const gemWeb = buildGeminiSettings({ noWeb: false });
  assert.equal(gemWeb.agentMode, '');
  assert.equal(gemWeb.modelProvider, '');
  assert.deepEqual(gemWeb.permissions.allow, ['read_file(*)']);
  assert.ok(gemWeb.permissions.deny.includes('write_file(*)') && gemWeb.permissions.deny.includes('command(*)'));
  assert.ok(!gemWeb.permissions.deny.includes('read_url(*)'));
  const gemOffline = buildGeminiSettings({ noWeb: true });
  assert.ok(gemOffline.permissions.deny.includes('read_url(*)'));
  const gemArgs = buildGeminiArgs({ model: 'gemini-4-neon', noWeb: false }, 'xhigh');
  assert.ok(gemArgs.includes('--settings') && !gemArgs.includes('--agent'));
});

test('parsers tolerate non-JSON warning lines, surface provider errors and preserve answers with minor denials', () => {
  const codexRaw = [
    'WARNING: update available',
    JSON.stringify({ type: 'thread.started', thread_id: '11111111-1111-1111-1111-111111111111' }),
    JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'Codex answer.' } }),
    JSON.stringify({ type: 'turn.completed' }),
  ].join('\n');
  assert.deepEqual(parseCodexOutput(codexRaw), { answer: 'Codex answer.' });
  assert.throws(
    () => parseCodexOutput(JSON.stringify({ type: 'turn.failed', error: { message: 'rate limit' } })),
    /did not complete.*rate limit/,
  );

  const claudeRaw = [
    'notice: cli banner',
    JSON.stringify({ type: 'assistant', message: { model: 'claude-opus-5-5' } }),
    JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'Claude answer.', modelUsage: { 'claude-opus-5-5': {} }, permission_denials: [{ tool: 'Bash' }] }),
  ].join('\n');
  assert.deepEqual(parseClaudeOutput(claudeRaw, 'claude-opus-5-5'), { answer: 'Claude answer.', permissionDenials: 1 });
  assert.throws(() => parseClaudeOutput(claudeRaw, 'claude-fable-5-2'), /Claude used claude-opus-5-5/);
  assert.throws(
    () => parseClaudeOutput(JSON.stringify({ type: 'result', subtype: 'error_max_turns', is_error: true, errors: ['quota exceeded'] }), 'claude-opus-5-5'),
    /error_max_turns.*quota exceeded/,
  );

  const geminiRaw = [
    'Fetching...',
    JSON.stringify({ event: 'init', init: { model: 'gemini-4-neon' } }),
    JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: 'Gemini answer.', denied_actions: [{ action: 'command' }] } }),
  ].join('\n');
  assert.deepEqual(parseGeminiOutput(geminiRaw, 'gemini-4-neon'), { answer: 'Gemini answer.', deniedActions: ['command'] });
  assert.throws(
    () => parseGeminiOutput([
      JSON.stringify({ event: 'init', init: {} }),
      JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: 'x' } }),
    ].join('\n'), 'gemini-4-neon'),
    /agy started unknown/,
  );
  assert.throws(
    () => parseGeminiOutput([
      JSON.stringify({ event: 'init', init: { model: 'gemini-4-neon' } }),
      JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: '', denied_actions: [{ action: 'command' }] } }),
    ].join('\n'), 'gemini-4-neon'),
    /no answer.*command/,
  );
});

test('runProcess preserves exit code and stderr when child exits early during large stdin write', async () => {
  const res = await runProcess(
    process.execPath,
    ['-e', 'process.stderr.write("real-cli-error\\n"); process.exit(2);'],
    'x'.repeat(256 * 1024),
    process.env,
  );
  assert.equal(res.code, 2);
  assert.match(res.stderr, /real-cli-error/);
});

test('findCodex and findClaude ignore missing APPDATA instead of searching ./npm', () => {
  if (process.platform !== 'win32') return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bin-'));
  const origCwd = process.cwd();
  try {
    fs.mkdirSync(path.join(dir, 'npm'));
    fs.writeFileSync(path.join(dir, 'npm', 'codex.exe'), '');
    fs.writeFileSync(path.join(dir, 'npm', 'claude.exe'), '');
    process.chdir(dir);
    assert.throws(() => findCodex({ PATH: '' }), /codex\.exe not found/);
    assert.throws(() => findClaude({ PATH: '' }, dir), /claude\.exe not found/);
  } finally {
    process.chdir(origCwd);
    fs.rmSync(dir, { recursive: true });
  }
});

test('findAgy falls back to T3 Code active.json when agy is not on PATH', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-'));
  try {
    const base = path.join(home, '.t3', 'tools', 'antigravity-acp', `${process.platform}-${process.arch}`);
    const exe = path.join(base, 'versions', 'r1', process.platform === 'win32' ? 'agy.exe' : 'agy');
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    fs.writeFileSync(exe, '');
    fs.writeFileSync(path.join(base, 'active.json'), JSON.stringify({ releaseId: 'r1' }));
    assert.equal(findAgy({ PATH: '' }, home), exe);
  } finally {
    fs.rmSync(home, { recursive: true });
  }
  assert.throws(() => findAgy({ PATH: '' }, os.tmpdir()), /agy not found/);
});

test('main handles dry-run, output file writing and empty prompt rejection', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'council-main-'));
  try {
    const emptyFile = path.join(dir, 'empty.md');
    const promptFile = path.join(dir, 'handoff.md');
    const outFile = path.join(dir, 'nested', 'astra.md');
    fs.writeFileSync(emptyFile, '   \n');
    fs.writeFileSync(promptFile, 'Review this.');

    await assert.rejects(() => main(['--model', 'astra', '--prompt-file', emptyFile]), /Empty prompt file/);

    const dry = await main(['--model', 'neon', '--effort', 'max', '--prompt-file', promptFile, '--dry-run'], {
      findAgy: () => 'agy',
    });
    assert.equal(dry.status, 'dry-run');
    assert.equal(dry.effortChecked, false);

    const run = await main(['--model', 'astra', '--effort', 'xhigh', '--prompt-file', promptFile, '--output', outFile], {
      findCodex: () => 'codex',
      runProcess: async () => ({
        code: 0,
        signal: null,
        stdout: [
          JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'Final answer.' } }),
          JSON.stringify({ type: 'turn.completed' }),
        ].join('\n'),
        stderr: '',
      }),
    });
    assert.equal(run.status, 'completed');
    assert.equal(run.outputFile, outFile);
    assert.equal(fs.readFileSync(outFile, 'utf8'), 'Final answer.\n');
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});
