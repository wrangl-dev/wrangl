// A tiny ACP agent for tests: newline-delimited JSON-RPC on stdin/stdout.
// - session/prompt streams "hello", asks permission to "Run ls", reports the choice, ends the turn.
// - With FAKE_AUTH=1, session/new fails with auth_required until `authenticate` is called.
// - With FAKE_AUTH=prompt, the session opens but prompts fail with auth_required until signed in.
// - With FAKE_AUTH=terminal, prompts fail with auth_required until the file FAKE_AUTH_FILE exists
//   (what its terminal sign-in writes). Like Claude's agent, it rejects `authenticate` for that
//   terminal method.
// - A prompt of "wait" never ends until cancelled.
// - Cancelling while it asks permission: like a real agent it waits for the (cancelled) answer
//   to its question, then ends the turn as cancelled.
// - With FAKE_CONFIG=1, sessions offer a model choice (config option) and two modes; changing
//   either is answered like a real agent: the full option set, or an empty result for a mode.
// - With FAKE_LOAD=1, the agent supports session/load: it replays one message and continues the
//   session, except a session called "gone", which it no longer knows.
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';

const send = (msg) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...msg })}\n`);
const update = (sessionId, text) =>
  send({
    method: 'session/update',
    params: {
      sessionId,
      update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } },
    },
  });

let authed = process.env.FAKE_AUTH !== '1';
let promptAuthed = process.env.FAKE_AUTH !== 'prompt';
const terminalAuth = process.env.FAKE_AUTH === 'terminal';
const signedIn = () => (terminalAuth ? existsSync(process.env.FAKE_AUTH_FILE ?? '') : promptAuthed);
let nextId = 1000;
const waiting = new Map();
let pendingPrompt = null;
let cancelled = false;
const withConfig = process.env.FAKE_CONFIG === '1';
let model = 'fast';
const configOptions = () => [
  {
    id: 'model',
    name: 'Model',
    category: 'model',
    type: 'select',
    currentValue: model,
    options: [
      { value: 'fast', name: 'Fast' },
      { value: 'smart', name: 'Smart' },
    ],
  },
];
const modes = {
  currentModeId: 'ask',
  availableModes: [
    { id: 'ask', name: 'Ask first' },
    { id: 'bypass', name: 'Bypass approvals' },
  ],
};

createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);

  if (msg.method === undefined && waiting.has(msg.id)) {
    waiting.get(msg.id)(msg.result);
    waiting.delete(msg.id);
    return;
  }

  switch (msg.method) {
    case 'initialize':
      send({
        id: msg.id,
        result: {
          protocolVersion: 1,
          agentCapabilities: { loadSession: process.env.FAKE_LOAD === '1' },
          authMethods: terminalAuth
            ? [{ type: 'terminal', id: 'fake-terminal', name: 'Fake terminal', args: ['--login'] }]
            : [{ id: 'fake-login', name: 'Fake login', description: 'For tests' }],
        },
      });
      break;
    case 'authenticate':
      if (terminalAuth) {
        send({
          id: msg.id,
          error: {
            code: -32602,
            message: `Invalid params: Unsupported authentication method: ${msg.params.methodId}`,
          },
        });
        break;
      }
      authed = true;
      promptAuthed = true;
      send({ id: msg.id, result: {} });
      break;
    case 'session/new':
      if (!authed)
        send({ id: msg.id, error: { code: -32000, message: 'Authentication required' } });
      else
        send({
          id: msg.id,
          result: withConfig
            ? { sessionId: 's1', configOptions: configOptions(), modes }
            : { sessionId: 's1' },
        });
      break;
    case 'session/set_config_option':
      if (msg.params.configId !== 'model') {
        send({ id: msg.id, error: { code: -32602, message: 'unknown option' } });
        break;
      }
      model = msg.params.value;
      send({ id: msg.id, result: { configOptions: configOptions() } });
      break;
    case 'session/set_mode':
      send({ id: msg.id, result: {} });
      break;
    case 'session/load': {
      const { sessionId } = msg.params;
      if (sessionId === 'gone') {
        send({ id: msg.id, error: { code: -32002, message: 'Resource not found' } });
        break;
      }
      update(sessionId, 'replayed');
      send({ id: msg.id, result: {} });
      break;
    }
    case 'session/cancel':
      cancelled = true;
      if (pendingPrompt) {
        send({ id: pendingPrompt, result: { stopReason: 'cancelled' } });
        pendingPrompt = null;
      }
      break;
    case 'session/prompt': {
      const { sessionId, prompt } = msg.params;
      if (!signedIn()) {
        send({ id: msg.id, error: { code: -32000, message: 'Authentication required' } });
        break;
      }
      const text = prompt.map((b) => b.text ?? '').join('');
      const links = prompt.filter((b) => b.type === 'resource_link');
      if (links.length) {
        update(sessionId, `links: ${links.map((b) => `${b.name} ${b.uri}`).join(', ')}`);
        send({ id: msg.id, result: { stopReason: 'end_turn' } });
        break;
      }
      if (text === 'wait') {
        pendingPrompt = msg.id;
        update(sessionId, 'waiting');
        break;
      }
      update(sessionId, 'hello');
      cancelled = false;
      const askId = nextId++;
      waiting.set(askId, (result) => {
        const outcome =
          result.outcome.outcome === 'selected' ? result.outcome.optionId : 'cancelled';
        update(sessionId, `chose ${outcome}`);
        send({ id: msg.id, result: { stopReason: cancelled ? 'cancelled' : 'end_turn' } });
      });
      send({
        id: askId,
        method: 'session/request_permission',
        params: {
          sessionId,
          toolCall: { toolCallId: 't1', title: 'Run ls' },
          options: [
            { optionId: 'allow', name: 'Allow', kind: 'allow_once' },
            { optionId: 'deny', name: 'Deny', kind: 'reject_once' },
          ],
        },
      });
      break;
    }
    default:
      if (msg.id !== undefined) send({ id: msg.id, error: { code: -32601, message: 'not found' } });
  }
});
