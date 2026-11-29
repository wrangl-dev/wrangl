import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChatHome } from './components/ChatHome';
import { Icon } from './components/Icon';
import { PortfolioPage } from './components/PortfolioPage';
import { SettingsPage } from './components/SettingsPage';
import { Sidebar } from './components/Sidebar';
import { TerminalTabs } from './components/TerminalTabs';
import { UpdateButton } from './components/UpdateButton';
import { WalletPage } from './components/WalletPage';
import { type AppInfo, BROWSER_APP_INFO, loadAppInfo } from './lib/app-info';
import { type ChatStore, chatStore, useChatStore } from './lib/chat-store';
import { folderPicker } from './lib/folders';
import { researchPrompt } from './lib/portfolio';
import {
  addProject,
  loadProjects,
  type Project,
  removeProject,
  saveProjects,
} from './lib/projects';
import { useWatchAlerts } from './lib/use-watch-alerts';
import { useWalletStatus } from './lib/wallet';

const ACTIVE_KEY = 'wrangl.activeProject.v1';

function readActive(projects: Project[]): string | null {
  try {
    const id = localStorage.getItem(ACTIVE_KEY);
    if (id && projects.some((p) => p.id === id)) return id;
  } catch {
    // Storage blocked: fall through to the first project.
  }
  return projects[0]?.id ?? null;
}

interface Props {
  store?: ChatStore;
  pickFolder?: () => Promise<string | null>;
}

export function App({ store = chatStore, pickFolder }: Props) {
  useChatStore(store);
  const picker = useMemo(() => pickFolder ?? folderPicker(), [pickFolder]);
  const [info, setInfo] = useState<AppInfo>(BROWSER_APP_INFO);
  const [error, setError] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>(() => loadProjects());
  const [activeId, setActiveId] = useState<string | null>(() => readActive(projects));
  // The open chat per project; missing or null means "new chat".
  const [openChat, setOpenChat] = useState<Record<string, string | null>>({});
  // Projects whose terminal panel exists; their shells keep running when another is shown.
  const [terminalProjects, setTerminalProjects] = useState<string[]>([]);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  const [portfolioOpen, setPortfolioOpen] = useState(false);
  // A request to put in a new chat's composer, and a counter so the same one can be sent again.
  const [seed, setSeed] = useState<{ text: string; n: number }>({ text: '', n: 0 });
  const alerts = useWatchAlerts();
  const wallet = useWalletStatus(5000);
  const walletPending = wallet.snapshot?.requests.length ?? 0;
  // A proposal from an agent opens the Wallet page so it is not missed.
  const [seenPending, setSeenPending] = useState(0);
  useEffect(() => {
    if (walletPending > seenPending) {
      setWalletOpen(true);
      setSettingsOpen(false);
      setPortfolioOpen(false);
    }
    setSeenPending(walletPending);
  }, [walletPending, seenPending]);

  // Saved chats come back after a restart.
  useEffect(() => {
    void store.restore();
  }, [store]);

  useEffect(() => {
    loadAppInfo()
      .then(setInfo)
      .catch((e: unknown) => setError(String(e)));
  }, []);

  useEffect(() => saveProjects(projects), [projects]);
  useEffect(() => {
    try {
      if (activeId) localStorage.setItem(ACTIVE_KEY, activeId);
    } catch {
      // Not remembered across restarts; fine.
    }
  }, [activeId]);

  // Ctrl+` (Cmd+` on macOS) shows or hides the terminal, like most editors.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '`') {
        e.preventDefault();
        setTerminalOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // A project gets its terminals the first time the panel is shown for it.
  useEffect(() => {
    if (terminalOpen && activeId && !terminalProjects.includes(activeId)) {
      setTerminalProjects((list) => [...list, activeId]);
    }
  }, [terminalOpen, activeId, terminalProjects]);

  const add = useCallback(
    (path: string) => {
      const next = addProject(projects, path);
      setProjects(next.list);
      setActiveId(next.project.id);
    },
    [projects],
  );

  const remove = useCallback(
    (id: string) => {
      const rest = removeProject(projects, id);
      setProjects(rest);
      store.removeProject(id);
      setTerminalProjects((list) => list.filter((p) => p !== id));
      if (id === activeId) setActiveId(rest[0]?.id ?? null);
    },
    [projects, activeId, store],
  );

  // Wallet, Settings and Portfolio cover the chat: going to a chat or project closes them.
  const closePages = () => {
    setSettingsOpen(false);
    setWalletOpen(false);
    setPortfolioOpen(false);
  };

  const selectChat = (projectId: string, chatId: string | null) => {
    closePages();
    setActiveId(projectId);
    setOpenChat((m) => ({ ...m, [projectId]: chatId }));
  };

  const selectProject = (projectId: string) => {
    closePages();
    setActiveId(projectId);
  };

  const removeChat = (chatId: string) => {
    store.remove(chatId);
    setOpenChat((m) =>
      Object.fromEntries(Object.entries(m).map(([p, c]) => [p, c === chatId ? null : c])),
    );
  };

  const active = projects.find((p) => p.id === activeId) ?? null;
  const activeChatId = active ? (openChat[active.id] ?? null) : null;

  return (
    <div className="shell">
      <Sidebar
        projects={projects}
        activeId={activeId}
        activeChatId={activeChatId}
        // A new chat without a message is the draft row, not a listed chat.
        chatsOf={(id) => store.list(id).filter((c) => !store.isEmpty(c.id))}
        isBusy={(id) => store.busy(id)}
        onSelect={selectProject}
        onSelectChat={selectChat}
        onRemoveChat={removeChat}
        pickFolder={picker}
        onAdd={add}
        onRemove={remove}
        settingsOpen={settingsOpen}
        onOpenSettings={() => {
          setSettingsOpen((o) => !o);
          setWalletOpen(false);
          setPortfolioOpen(false);
        }}
        walletOpen={walletOpen}
        onOpenWallet={() => {
          setWalletOpen((o) => !o);
          setSettingsOpen(false);
          setPortfolioOpen(false);
        }}
        portfolioOpen={portfolioOpen}
        onOpenPortfolio={() => {
          setPortfolioOpen((o) => !o);
          setSettingsOpen(false);
          setWalletOpen(false);
        }}
        walletPending={walletPending}
      />

      <main className="workspace">
        <ChatHome
          // A fresh composer per project and chat.
          key={`${active?.id ?? 'none'}:${activeChatId ?? 'new'}:${seed.n}`}
          initialDraft={activeChatId ? '' : seed.text}
          project={active}
          chatId={activeChatId}
          onChatCreated={(id) => active && selectChat(active.id, id)}
          store={store}
        />
        {/* Over the chat; chats and their agents keep running underneath. */}
        {settingsOpen && <SettingsPage onClose={() => setSettingsOpen(false)} />}
        {walletOpen && <WalletPage onClose={() => setWalletOpen(false)} />}
        {portfolioOpen && (
          <PortfolioPage
            onClose={() => setPortfolioOpen(false)}
            onResearch={(symbol, address) => {
              setPortfolioOpen(false);
              if (active) selectChat(active.id, null);
              setSeed((s) => ({ text: researchPrompt(symbol, address), n: s.n + 1 }));
            }}
            onOpenWallet={() => {
              setPortfolioOpen(false);
              setWalletOpen(true);
            }}
          />
        )}
        {alerts.notices.length > 0 && (
          <div className="toasts" role="status" aria-label="Price alerts">
            {alerts.notices.map((n) => (
              <div key={n.id} className="toast">
                <span>{n.text}</span>
                <button type="button" aria-label="Dismiss" onClick={() => alerts.dismiss(n.id)}>
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
        {projects
          .filter((p) => terminalProjects.includes(p.id))
          .map((p) => (
            <TerminalTabs
              key={p.id}
              visible={terminalOpen && p.id === activeId}
              cwd={p.path}
              onHide={() => setTerminalOpen(false)}
            />
          ))}
      </main>

      <footer className="statusbar">
        {active && (
          <span className="status-item" title={active.path}>
            <Icon name="folder" size={12} />
            {active.path}
          </span>
        )}
        <span className="status-spacer" />
        {error && <span className="error">{error}</span>}
        <span className="status-item">
          <Icon name="chain" size={12} />
          Robinhood Chain {info.chainId}
        </span>
        <span className="status-item muted">v{info.version}</span>
        <UpdateButton />
        <button
          type="button"
          className="status-button"
          aria-pressed={terminalOpen}
          title="Toggle terminal (Ctrl+`)"
          onClick={() => setTerminalOpen((open) => !open)}
        >
          <Icon name="terminal" size={12} />
          Terminal
        </button>
      </footer>
    </div>
  );
}
