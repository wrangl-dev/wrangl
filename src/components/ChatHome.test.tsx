import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import type { AgentEvent } from '../lib/chat';
import { ChatStore } from '../lib/chat-store';
import type { Project } from '../lib/projects';
import { ChatHome } from './ChatHome';

let push: (e: AgentEvent) => void = () => {};
const calls: { cmd: string; args: unknown[] }[] = [];

vi.mock('../lib/agents', async (orig) => ({
  ...(await orig<typeof import('../lib/agents')>()),
  listAgents: () =>
    Promise.resolve([
      {
        id: 'fake',
        name: 'Fake Agent',
        version: '1',
        description: '',
        icon: null,
        website: null,
        launch: 'npx',
      },
      {
        id: 'other',
        name: 'Other Agent',
        version: '1',
        description: '',
        icon: null,
        website: null,
        launch: 'npx',
      },
    ]),
  loadSelectedAgent: () => 'fake',
  saveSelectedAgent: () => {},
}));

vi.mock('../lib/chat', async (orig) => ({
  ...(await orig<typeof import('../lib/chat')>()),
  startChat: (agentId: string, cwd: string, onEvent: (e: AgentEvent) => void) => {
    calls.push({ cmd: 'start', args: [agentId, cwd] });
    push = onEvent;
    return Promise.resolve('session-1');
  },
  sendPrompt: (...args: unknown[]) => {
    calls.push({ cmd: 'prompt', args });
    return Promise.resolve();
  },
  answerPermission: (...args: unknown[]) => {
    calls.push({ cmd: 'permission', args });
    return Promise.resolve();
  },
  cancelTurn: (...args: unknown[]) => {
    calls.push({ cmd: 'cancel', args });
    return Promise.resolve();
  },
  setConfigOption: (...args: unknown[]) => {
    calls.push({ cmd: 'config', args });
    return Promise.resolve();
  },
  setMode: (...args: unknown[]) => {
    calls.push({ cmd: 'mode', args });
    return Promise.resolve();
  },
  stopChat: (...args: unknown[]) => {
    calls.push({ cmd: 'stop', args });
    return Promise.resolve();
  },
}));

const project = { id: 'p', name: 'storefront', path: '/work/storefront' };

/** ChatHome plus the parent's job: remember which chat was created. */
function Harness({
  project: p,
  findFiles,
}: {
  project: Project | null;
  findFiles?: (cwd: string, query: string) => Promise<string[]>;
}) {
  const [store] = useState(() => new ChatStore());
  const [chatId, setChatId] = useState<string | null>(null);
  return (
    <ChatHome
      project={p}
      chatId={chatId}
      onChatCreated={setChatId}
      store={store}
      findFiles={findFiles}
    />
  );
}

describe('ChatHome', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('starts the agent in the project on the first message and streams the answer', async () => {
    render(<Harness project={project} />);
    await screen.findByRole('button', { name: /Fake Agent/ });

    const box = screen.getByRole('textbox', { name: 'Message' });
    fireEvent.change(box, { target: { value: 'Check a token' } });
    fireEvent.keyDown(box, { key: 'Enter' });

    expect(await screen.findByText('Check a token', { selector: '.msg-user' })).toBeInTheDocument();
    await vi.waitFor(() => expect(calls.map((c) => c.cmd)).toEqual(['start', 'prompt']));
    expect(calls[0].args).toEqual(['fake', '/work/storefront']);
    expect(calls[1].args).toEqual(['session-1', 'Check a token', [], '/work/storefront']);
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument();

    act(() => {
      push({ kind: 'status', state: 'ready' });
      push({
        kind: 'update',
        update: {
          sessionUpdate: 'agent_message_chunk',
          content: { type: 'text', text: 'Looks safe.' },
        },
      });
      push({ kind: 'turnEnd', stopReason: 'end_turn' });
    });
    expect(screen.getByText('Looks safe.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    expect(screen.getByLabelText('Chat title')).toHaveTextContent('Check a token');
  });

  it('shows a permission request and sends the choice', async () => {
    render(<Harness project={project} />);
    await screen.findByRole('button', { name: /Fake Agent/ });
    const box = screen.getByRole('textbox', { name: 'Message' });
    fireEvent.change(box, { target: { value: 'list files' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await vi.waitFor(() => expect(calls.some((c) => c.cmd === 'prompt')).toBe(true));

    act(() =>
      push({
        kind: 'permission',
        requestId: 'r1',
        toolCall: { title: 'Run ls' },
        options: [
          { optionId: 'allow', name: 'Allow', kind: 'allow_once' },
          { optionId: 'deny', name: 'Deny', kind: 'reject_once' },
        ],
      }),
    );
    expect(screen.getByText(/wants to: Run ls/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    await vi.waitFor(() =>
      expect(calls.find((c) => c.cmd === 'permission')?.args).toEqual(['session-1', 'r1', 'allow']),
    );
  });

  it('stop cancels the turn', async () => {
    render(<Harness project={project} />);
    await screen.findByRole('button', { name: /Fake Agent/ });
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'go' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Stop' }));
    await vi.waitFor(() => expect(calls.some((c) => c.cmd === 'cancel')).toBe(true));
  });

  it('@ opens a file menu; the picked file goes with the message', async () => {
    const findFiles = vi.fn(async (_cwd: string, query: string) =>
      ['src/App.tsx', 'src/lib/app-info.ts'].filter((f) => f.toLowerCase().includes(query)),
    );
    render(<Harness project={project} findFiles={findFiles} />);
    await screen.findByRole('button', { name: /Fake Agent/ });
    const box = screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement;

    fireEvent.change(box, { target: { value: 'read @app', selectionStart: 9 } });
    const menu = await screen.findByRole('listbox', { name: 'Files' });
    expect(findFiles).toHaveBeenLastCalledWith('/work/storefront', 'app');
    expect(menu.querySelectorAll('[role="option"]')).toHaveLength(2);

    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(box.value).toBe('read @src/lib/app-info.ts ');
    expect(screen.queryByRole('listbox', { name: 'Files' })).toBeNull();

    fireEvent.keyDown(box, { key: 'Enter' });
    await vi.waitFor(() =>
      expect(calls.find((c) => c.cmd === 'prompt')?.args).toEqual([
        'session-1',
        'read @src/lib/app-info.ts',
        ['src/lib/app-info.ts'],
        '/work/storefront',
      ]),
    );
    expect(await screen.findByLabelText('Attached files')).toHaveTextContent('app-info.ts');
  });

  it('starts a picked agent at once and shows its sign-in before any message', async () => {
    render(<Harness project={project} />);
    fireEvent.click(await screen.findByRole('button', { name: /Fake Agent/ }));
    fireEvent.click(screen.getByRole('option', { name: /Fake Agent/ }));
    await vi.waitFor(() => expect(calls.map((c) => c.cmd)).toEqual(['start']));
    expect(calls[0].args).toEqual(['fake', '/work/storefront']);

    act(() =>
      push({
        kind: 'authRequired',
        methods: [{ id: 'login', name: 'Log in' }],
        message: 'Sign in first.',
      }),
    );
    expect(screen.getByRole('group', { name: 'Sign in' })).toHaveTextContent(
      'Fake Agent needs you to sign in. Sign in first.',
    );
    expect(screen.getByText('Finish the sign-in, then send your message.')).toBeInTheDocument();
  });

  it('switching agents before the first message stops the first one', async () => {
    render(<Harness project={project} />);
    fireEvent.click(await screen.findByRole('button', { name: /Fake Agent/ }));
    fireEvent.click(screen.getByRole('option', { name: /Fake Agent/ }));
    fireEvent.click(screen.getByRole('button', { name: /Fake Agent/ }));
    fireEvent.click(screen.getByRole('option', { name: /Other Agent/ }));
    await vi.waitFor(() => expect(calls.filter((c) => c.cmd === 'stop')).toHaveLength(1));
    expect(calls.filter((c) => c.cmd === 'start').map((c) => c.args[0])).toEqual(['fake', 'other']);

    const box = screen.getByRole('textbox', { name: 'Message' });
    fireEvent.change(box, { target: { value: 'hello' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await vi.waitFor(() => expect(calls.some((c) => c.cmd === 'prompt')).toBe(true));
    expect(calls.filter((c) => c.cmd === 'start')).toHaveLength(2);
  });

  it("shows the agent's model and mode and sends a change", async () => {
    render(<Harness project={project} />);
    await screen.findByRole('button', { name: /Fake Agent/ });
    const box = screen.getByRole('textbox', { name: 'Message' });
    fireEvent.change(box, { target: { value: 'hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await vi.waitFor(() => expect(calls.some((c) => c.cmd === 'prompt')).toBe(true));
    expect(screen.queryByRole('combobox', { name: 'Model' })).not.toBeInTheDocument();

    act(() =>
      push({
        kind: 'config',
        options: [
          {
            id: 'model',
            name: 'Model',
            category: 'model',
            type: 'select',
            currentValue: 'fast',
            options: [
              { value: 'fast', name: 'Fast' },
              { value: 'smart', name: 'Smart' },
            ],
          },
        ],
        modes: {
          currentModeId: 'ask',
          availableModes: [
            { id: 'ask', name: 'Ask first' },
            { id: 'bypassPermissions', name: 'Bypass permissions' },
          ],
        },
      }),
    );
    const model = screen.getByRole('combobox', { name: 'Model' });
    expect(model).toHaveValue('fast');
    fireEvent.change(model, { target: { value: 'smart' } });
    await vi.waitFor(() =>
      expect(calls.find((c) => c.cmd === 'config')?.args).toEqual(['session-1', 'model', 'smart']),
    );

    const mode = screen.getByRole('combobox', { name: 'Mode' });
    expect(mode).not.toHaveAttribute('data-warn');
    act(() =>
      push({
        kind: 'update',
        update: {
          sessionUpdate: 'current_mode_update',
          currentModeId: 'bypassPermissions',
        } as never,
      }),
    );
    expect(mode).toHaveValue('bypassPermissions');
    expect(mode).toHaveAttribute('data-warn');
    fireEvent.change(mode, { target: { value: 'ask' } });
    await vi.waitFor(() =>
      expect(calls.find((c) => c.cmd === 'mode')?.args).toEqual(['session-1', 'ask']),
    );
  });

  it('a new chat starts its agent at once, so its options show before any message', async () => {
    const { unmount } = render(<Harness project={project} />);
    await screen.findByRole('button', { name: /Fake Agent/ });
    await vi.waitFor(() => expect(calls.map((c) => c.cmd)).toEqual(['start']));
    act(() =>
      push({
        kind: 'config',
        options: [
          {
            id: 'mode',
            name: 'Mode',
            category: 'mode',
            type: 'select',
            currentValue: 'default',
            options: [
              { value: 'default', name: 'Default' },
              { value: 'bypassPermissions', name: 'Bypass Permissions' },
            ],
          },
        ],
        modes: null,
      }),
    );
    expect(screen.getByRole('combobox', { name: 'Mode' })).toHaveValue('default');

    // Leaving without a message closes the chat and its agent.
    unmount();
    await vi.waitFor(() => expect(calls.map((c) => c.cmd)).toContain('stop'));
  });

  it('cannot send without a project', async () => {
    render(<Harness project={null} />);
    await screen.findByRole('button', { name: /Fake Agent/ });
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'hi' } });
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });
});
