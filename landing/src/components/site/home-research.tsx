/** Home sections under Install: what to ask, which agents, and who signs. */

/** Prompts that each map to a tool every agent gets in Wrangl. */
const ASKS = [
  { prompt: 'Research this token before I buy: 0x…', tool: 'token_report' },
  { prompt: 'What launched on Robinhood Chain in the last hour?', tool: 'chain_new_pools' },
  { prompt: "Who's been selling this token today?", tool: 'pool_trades' },
  { prompt: 'Watch this pool and tell me if liquidity drops', tool: 'watchlist_add' },
  { prompt: 'Quote 50 USDG into this token', tool: 'swap_quote' },
  { prompt: 'Show my wallet balance', tool: 'chain_balance' },
];

/** Icons are the agents' own, published in the ACP Registry (public/logos/agents). */
const AGENTS = [
  { id: 'claude-acp', name: 'Claude' },
  { id: 'codex-acp', name: 'Codex' },
  { id: 'gemini', name: 'Gemini CLI' },
  { id: 'github-copilot-cli', name: 'GitHub Copilot' },
  { id: 'cursor', name: 'Cursor' },
  { id: 'antigravity-acp', name: 'Antigravity' },
  { id: 'kimi-code', name: 'Kimi Code' },
  { id: 'qwen-code', name: 'Qwen Code' },
  { id: 'mistral-vibe', name: 'Mistral Vibe' },
  { id: 'junie', name: 'Junie' },
  { id: 'opencode', name: 'OpenCode' },
  { id: 'goose', name: 'goose' },
];

const SAFETY = [
  {
    tag: 'keys',
    title: 'No keys in the app',
    body: 'Wrangl keeps your address, never your seed phrase or private key.',
  },
  {
    tag: 'checks',
    title: 'Simulated first',
    body: 'Every swap is checked before it reaches your wallet. Risky approvals get flagged.',
  },
  {
    tag: 'wallet',
    title: 'Your wallet decides',
    body: 'You confirm or reject in MetaMask, Rabby or the wallet you already use.',
  },
];

export function HomeResearch() {
  return (
    <>
      <section className="block" id="ask" aria-labelledby="ask-title">
        <div className="wrap">
          <p className="kicker">Research</p>
          <h2 id="ask-title">What you can ask</h2>
          <p className="sub">
            Every agent you open gets the same Robinhood Chain tools. Type the question the way
            you'd ask a friend.
          </p>
          <div className="wgrid">
            {ASKS.map((a) => (
              <div className="w ask" key={a.tool}>
                <span className="i">{a.tool}</span>
                <p className="ask-prompt">"{a.prompt}"</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="block" id="agents" aria-labelledby="agents-title">
        <div className="wrap">
          <p className="kicker">Agents</p>
          <h2 id="agents-title">Bring the agent you already use</h2>
          <p className="sub">
            Wrangl runs 40+ agents from the open ACP Registry. Sign in with your own account.
            Nothing is billed through Wrangl.
          </p>
          <ul className="agent-wall" aria-label="Some of the agents Wrangl runs">
            {AGENTS.map((a) => (
              <li key={a.id}>
                <span
                  className="agent-mark"
                  aria-hidden="true"
                  style={{ ['--icon' as string]: `url(/logos/agents/${a.id}.svg)` }}
                />
                <span>{a.name}</span>
              </li>
            ))}
          </ul>
          <p className="agent-more">
            <a href="/features/">See all agents →</a>
          </p>
        </div>
      </section>

      <section className="block" id="sign" aria-labelledby="sign-title">
        <div className="wrap">
          <p className="kicker">Safety</p>
          <h2 id="sign-title">You sign every trade</h2>
          <p className="sub">Agents can research and propose. They can't spend.</p>
          <div className="wgrid">
            {SAFETY.map((s) => (
              <div className="w" key={s.tag}>
                <span className="i">{s.tag}</span>
                <h4>{s.title}</h4>
                <p>{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
