import type { AgentEvent } from './chat';
import { type ChatApi, ChatStore, NOT_RESUMED, SAVE_DELAY_MS } from './chat-store';
import type { ChatRecord } from './history';

function fakeApi(saved: ChatRecord[] = []) {
  const pushes = new Map<string, (e: AgentEvent) => void>();
  const disk = new Map(saved.map((r) => [r.id, r]));
  let n = 0;
  const api: ChatApi = {
    startChat: vi.fn(async (agentId, cwd, onEvent) => {
      const id = `s${++n}:${agentId}:${cwd}`;
      pushes.set(id, onEvent);
      return id;
    }),
    sendPrompt: vi.fn(async () => {}),
    cancelTurn: vi.fn(async () => {}),
    answerPermission: vi.fn(async () => {}),
    setConfigOption: vi.fn(async () => {}),
    setMode: vi.fn(async () => {}),
    authenticate: vi.fn(async () => {}),
    stopChat: vi.fn(async () => {}),
    startLogin: vi.fn(async () => 'pty'),
    history: {
      list: vi.fn(async () => [...disk.values()].map(({ items: _, ...meta }) => meta)),
      load: vi.fn(async (id: string) => {
        const record = disk.get(id);
        if (!record) throw new Error(`no chat ${id}`);
        return record;
      }),
      save: vi.fn(async (record: ChatRecord) => {
        disk.set(record.id, record);
      }),
      remove: vi.fn(async (id: string) => {
        disk.delete(id);
      }),
    },
  };
  return { api, pushes, disk };
}

const chunk = (text: string): AgentEvent => ({
  kind: 'update',
  update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } },
});

describe('ChatStore', () => {
  it('keeps chats per project, newest first', () => {
    const store = new ChatStore(fakeApi().api);
    const a1 = store.create('A', 'claude', 'Claude');
    const b1 = store.create('B', 'codex', 'Codex');
    const a2 = store.create('A', 'codex', 'Codex');
    expect(store.list('A').map((c) => c.id)).toEqual([a2, a1]);
    expect(store.list('B').map((c) => c.id)).toEqual([b1]);
  });

  it('starts the agent once, in the project folder, and names the chat after the first message', async () => {
    const { api } = fakeApi();
    const store = new ChatStore(api);
    const id = store.create('A', 'claude', 'Claude');
    await store.send(id, 'Check   the token\nplease', '/work/a');
    await store.send(id, 'and again', '/work/a');
    expect(api.startChat).toHaveBeenCalledTimes(1);
    expect(api.startChat).toHaveBeenCalledWith(
      'claude',
      '/work/a',
      expect.any(Function),
      undefined,
    );
    expect(api.sendPrompt).toHaveBeenNthCalledWith(
      1,
      's1:claude:/work/a',
      'Check   the token\nplease',
      [],
      '/work/a',
    );
    expect(store.get(id)?.meta.title).toBe('Check the token please');
  });

  it('routes each agent’s events to its own chat', async () => {
    const { api, pushes } = fakeApi();
    const store = new ChatStore(api);
    const one = store.create('A', 'claude', 'Claude');
    const two = store.create('B', 'codex', 'Codex');
    await store.send(one, 'hi', '/a');
    await store.send(two, 'yo', '/b');
    pushes.get('s1:claude:/a')?.(chunk('from one'));
    pushes.get('s2:codex:/b')?.(chunk('from two'));
    expect(store.get(one)?.state.items.at(-1)).toEqual({ type: 'agent', text: 'from one' });
    expect(store.get(two)?.state.items.at(-1)).toEqual({ type: 'agent', text: 'from two' });
    expect(store.busy(one)).toBe(true);
  });

  it('answering a permission closes its card before the answer goes out', async () => {
    const { api, pushes } = fakeApi();
    const store = new ChatStore(api);
    const id = store.create('A', 'claude', 'Claude');
    await store.send(id, 'go', '/a');
    pushes.get('s1:claude:/a')?.({
      kind: 'permission',
      requestId: 'r1',
      toolCall: { toolCallId: 't1', title: 'Run ls' },
      options: [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }],
    });
    expect(store.get(id)?.state.permission?.requestId).toBe('r1');

    const answering = store.answer(id, 'r1', 'allow');
    expect(store.get(id)?.state.permission).toBeNull();
    await answering;
    expect(api.answerPermission).toHaveBeenCalledWith('s1:claude:/a', 'r1', 'allow');
    expect(store.get(id)?.state.items.some((i) => i.type === 'note')).toBe(false);
  });

  it('notifies subscribers and stops agents when chats or projects close', async () => {
    const { api } = fakeApi();
    const store = new ChatStore(api);
    const seen = vi.fn();
    store.subscribe(seen);
    const id = store.create('A', 'claude', 'Claude');
    await store.send(id, 'hi', '/a');
    store.create('A', 'codex', 'Codex');
    expect(seen).toHaveBeenCalled();

    store.removeProject('A');
    expect(store.list('A')).toEqual([]);
    await vi.waitFor(() => expect(api.stopChat).toHaveBeenCalledWith('s1:claude:/a'));
  });

  it('a failed start shows in the chat and the next message retries', async () => {
    const { api } = fakeApi();
    vi.mocked(api.startChat).mockRejectedValueOnce(new Error('npx was not found'));
    const store = new ChatStore(api);
    const id = store.create('A', 'claude', 'Claude');
    await store.send(id, 'hi', '/a');
    expect(store.get(id)?.state.items.some((i) => i.type === 'note')).toBe(true);
    await store.send(id, 'again', '/a');
    expect(api.startChat).toHaveBeenCalledTimes(2);
  });
});

const SAVED: ChatRecord = {
  id: 'c1',
  projectId: 'A',
  agentId: 'claude',
  agentName: 'Claude',
  title: 'Check the token',
  createdAt: 10,
  updatedAt: 20,
  agentSessionId: 'agent-7',
  items: [
    { type: 'user', text: 'Check the token' },
    { type: 'agent', text: 'Owner renounced.' },
  ],
};

describe('ChatStore files', () => {
  it('sends mentioned files with the message and keeps them on it', async () => {
    const { api } = fakeApi();
    const store = new ChatStore(api);
    const id = store.create('A', 'claude', 'Claude');
    await store.send(id, 'read @src/App.tsx', '/work/a', ['src/App.tsx']);
    expect(api.sendPrompt).toHaveBeenCalledWith(
      's1:claude:/work/a',
      'read @src/App.tsx',
      ['src/App.tsx'],
      '/work/a',
    );
    expect(store.get(id)?.state.items[0]).toEqual({
      type: 'user',
      text: 'read @src/App.tsx',
      files: ['src/App.tsx'],
    });
  });
});

describe('ChatStore history', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('saves a chat once its answer has settled, with the agent session', async () => {
    const { api, pushes, disk } = fakeApi();
    const store = new ChatStore(api);
    const id = store.create('A', 'claude', 'Claude');
    expect(api.history.save).not.toHaveBeenCalled();

    await store.send(id, 'hi', '/a');
    const push = pushes.get('s1:claude:/a');
    push?.({ kind: 'session', agentSessionId: 'agent-1', resumed: false });
    push?.(chunk('hel'));
    push?.(chunk('lo'));
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS + 10);

    expect(api.history.save).toHaveBeenCalledTimes(1);
    expect(disk.get(id)).toMatchObject({
      title: 'hi',
      agentSessionId: 'agent-1',
      items: [
        { type: 'user', text: 'hi' },
        { type: 'agent', text: 'hello' },
      ],
    });
  });

  it('lists saved chats after a restart and reads their messages when opened', async () => {
    const { api } = fakeApi([SAVED]);
    const store = new ChatStore(api);
    await store.restore();
    expect(store.list('A').map((c) => c.title)).toEqual(['Check the token']);
    expect(api.history.load).not.toHaveBeenCalled();

    expect(store.get('c1')?.state.items).toEqual([]);
    await vi.waitFor(() => expect(store.get('c1')?.state.items).toHaveLength(2));
    expect(api.history.load).toHaveBeenCalledTimes(1);
  });

  it('continues the agent session and skips the replay of what is already shown', async () => {
    const { api, pushes } = fakeApi([SAVED]);
    const store = new ChatStore(api);
    await store.restore();
    await store.send('c1', 'and the pools?', '/a');
    expect(api.startChat).toHaveBeenCalledWith('claude', '/a', expect.any(Function), 'agent-7');

    const push = pushes.get('s1:claude:/a');
    push?.(chunk('Owner renounced.'));
    push?.({ kind: 'session', agentSessionId: 'agent-7', resumed: true });
    push?.(chunk('Two pools.'));
    const items = store.get('c1')?.state.items ?? [];
    expect(items.map((i) => ('text' in i ? i.text : i.type))).toEqual([
      'Check the token',
      'Owner renounced.',
      'and the pools?',
      'Two pools.',
    ]);
  });

  it('says so when the agent could not continue the session', async () => {
    const { api, pushes } = fakeApi([SAVED]);
    const store = new ChatStore(api);
    await store.restore();
    await store.send('c1', 'and the pools?', '/a');
    pushes.get('s1:claude:/a')?.({ kind: 'session', agentSessionId: 'new-1', resumed: false });
    expect(store.get('c1')?.state.items).toContainEqual({
      type: 'note',
      text: NOT_RESUMED,
      tone: 'info',
    });
    expect(store.get('c1')?.meta.agentSessionId).toBe('new-1');
  });

  it('deleting a chat forgets its saved messages', async () => {
    const { api, disk } = fakeApi([SAVED]);
    const store = new ChatStore(api);
    await store.restore();
    store.remove('c1');
    await vi.waitFor(() => expect(disk.has('c1')).toBe(false));
  });

  it('works without a backend: chats just are not kept', async () => {
    const { api } = fakeApi();
    vi.mocked(api.history.list).mockRejectedValueOnce(new Error('no backend'));
    const store = new ChatStore(api);
    await store.restore();
    expect(store.list('A')).toEqual([]);
  });

  it('starts the agent before the first message and reuses that session', async () => {
    const { api } = fakeApi();
    const store = new ChatStore(api);
    const id = store.create('A', 'claude', 'Claude');
    store.start(id, '/work/a');
    await vi.waitFor(() => expect(api.startChat).toHaveBeenCalledTimes(1));
    await store.send(id, 'hi', '/work/a');
    expect(api.startChat).toHaveBeenCalledTimes(1);
    expect(api.sendPrompt).toHaveBeenCalledWith('s1:claude:/work/a', 'hi', [], '/work/a');
  });

  it('switches the agent of an empty chat and ignores the old agent', async () => {
    const { api, pushes } = fakeApi();
    const store = new ChatStore(api);
    const id = store.create('A', 'claude', 'Claude');
    store.start(id, '/work/a');
    await vi.waitFor(() => expect(pushes.has('s1:claude:/work/a')).toBe(true));

    store.changeAgent(id, 'codex', 'Codex');
    store.start(id, '/work/a');
    await vi.waitFor(() => expect(api.stopChat).toHaveBeenCalledWith('s1:claude:/work/a'));
    expect(store.get(id)?.meta.agentId).toBe('codex');

    pushes.get('s1:claude:/work/a')?.({ kind: 'exit', message: 'stopped' });
    expect(store.get(id)?.state.phase).not.toBe('exited');

    await store.send(id, 'hi', '/work/a');
    expect(api.sendPrompt).toHaveBeenCalledWith('s2:codex:/work/a', 'hi', [], '/work/a');
    // Once it has a message, the chat keeps its agent.
    store.changeAgent(id, 'claude', 'Claude');
    expect(store.get(id)?.meta.agentId).toBe('codex');
  });

  it('sends the message again after the sign-in it ran into', async () => {
    const { api, pushes } = fakeApi();
    const store = new ChatStore(api);
    const id = store.create('A', 'claude', 'Claude');
    await store.send(id, 'Check the token', '/work/a', ['a.ts']);
    pushes.get('s1:claude:/work/a')?.({
      kind: 'authRequired',
      methods: [{ id: 'claude-ai-login', name: 'Claude Subscription', type: 'terminal' }],
      message: 'Authentication required',
    });
    expect(store.get(id)?.state.auth).not.toBeNull();

    await store.signIn(id, 'claude-ai-login');
    expect(api.authenticate).toHaveBeenCalledWith('s1:claude:/work/a', 'claude-ai-login');
    expect(api.sendPrompt).toHaveBeenCalledTimes(2);
    expect(api.sendPrompt).toHaveBeenLastCalledWith(
      's1:claude:/work/a',
      'Check the token',
      ['a.ts'],
      '/work/a',
    );
    const state = store.get(id)?.state;
    expect(state?.busy).toBe(true);
    expect(state?.auth).toBeNull();
    expect(state?.items.filter((i) => i.type === 'user')).toHaveLength(1);
  });

  it('a sign-in that no message ran into sends nothing', async () => {
    const { api, pushes } = fakeApi();
    const store = new ChatStore(api);
    const id = store.create('A', 'claude', 'Claude');
    store.start(id, '/work/a');
    await vi.waitFor(() => expect(pushes.has('s1:claude:/work/a')).toBe(true));
    pushes.get('s1:claude:/work/a')?.({
      kind: 'authRequired',
      methods: [{ id: 'login', name: 'Log in' }],
      message: 'Authentication required',
    });
    await store.signIn(id, 'login');
    expect(api.authenticate).toHaveBeenCalledTimes(1);
    expect(api.sendPrompt).not.toHaveBeenCalled();
  });

  it('changes an option and starts the next chat with the same model, never with bypass', async () => {
    localStorage.clear();
    const { api, pushes } = fakeApi();
    const store = new ChatStore(api);
    const options = (model: string, mode: string) => [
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
      {
        id: 'mode',
        name: 'Mode',
        category: 'mode',
        type: 'select',
        currentValue: mode,
        options: [
          { value: 'ask', name: 'Ask' },
          { value: 'bypass', name: 'Bypass' },
        ],
      },
    ];

    const first = store.create('A', 'claude', 'Claude');
    store.start(first, '/work/a');
    await vi.waitFor(() => expect(pushes.has('s1:claude:/work/a')).toBe(true));
    pushes.get('s1:claude:/work/a')?.({
      kind: 'config',
      options: options('fast', 'ask'),
      modes: null,
    });
    expect(api.setConfigOption).not.toHaveBeenCalled();

    await store.setOption(first, 'model', 'smart');
    await store.setOption(first, 'mode', 'bypass');
    expect(api.setConfigOption).toHaveBeenCalledWith('s1:claude:/work/a', 'model', 'smart');
    expect(api.setConfigOption).toHaveBeenCalledWith('s1:claude:/work/a', 'mode', 'bypass');
    vi.mocked(api.setConfigOption).mockClear();

    const second = store.create('A', 'claude', 'Claude');
    store.start(second, '/work/a');
    await vi.waitFor(() => expect(pushes.has('s2:claude:/work/a')).toBe(true));
    pushes.get('s2:claude:/work/a')?.({
      kind: 'config',
      options: options('fast', 'ask'),
      modes: null,
    });
    await vi.waitFor(() =>
      expect(api.setConfigOption).toHaveBeenCalledWith('s2:claude:/work/a', 'model', 'smart'),
    );
    expect(api.setConfigOption).toHaveBeenCalledTimes(1);

    // Another agent does not get Claude's model.
    const codex = store.create('A', 'codex', 'Codex');
    store.start(codex, '/work/a');
    await vi.waitFor(() => expect(pushes.has('s3:codex:/work/a')).toBe(true));
    pushes.get('s3:codex:/work/a')?.({
      kind: 'config',
      options: options('fast', 'ask'),
      modes: null,
    });
    expect(api.setConfigOption).toHaveBeenCalledTimes(1);
  });

  it('switches modes for agents that use modes', async () => {
    const { api, pushes } = fakeApi();
    const store = new ChatStore(api);
    const id = store.create('A', 'gemini', 'Gemini');
    store.start(id, '/work/a');
    await vi.waitFor(() => expect(pushes.has('s1:gemini:/work/a')).toBe(true));
    await store.setMode(id, 'yolo');
    expect(api.setMode).toHaveBeenCalledWith('s1:gemini:/work/a', 'yolo');
  });
});
