/**
 * What an agent lets the user choose for a chat (model, effort, approval mode, ...), as ACP
 * sends it. Each agent names its own options, so the app shows whatever it offers.
 */

export interface ConfigChoice {
  value: string;
  name: string;
  description?: string | null;
}

interface ConfigGroup {
  group: string;
  name: string;
  options: ConfigChoice[];
}

/** An ACP session config option. `select` has choices (maybe grouped); `boolean` is on/off. */
export interface ConfigOption {
  id: string;
  name: string;
  description?: string | null;
  /** `model`, `mode`, `thought_level`, `model_config`, or anything else; only a hint. */
  category?: string | null;
  type: 'select' | 'boolean' | string;
  currentValue: string | boolean;
  options?: (ConfigChoice | ConfigGroup)[];
}

/** An agent's older session modes, used when it has no `mode` config option. */
export interface ModeState {
  currentModeId: string;
  availableModes: { id: string; name: string; description?: string | null }[];
}

/** The choices of a select option, with groups flattened. */
export function choicesOf(option: ConfigOption): ConfigChoice[] {
  return (option.options ?? []).flatMap((c) => ('group' in c ? c.options : [c]));
}

const ORDER = ['model', 'thought_level', 'mode'];

const showable = (o: ConfigOption) =>
  (o.type === 'select' && choicesOf(o).length > 1) || o.type === 'boolean';
const rank = (o: ConfigOption) => {
  const i = ORDER.indexOf(o.category ?? '');
  return i === -1 ? ORDER.length : i;
};

/**
 * The options the composer can show, split like Claude's: model, effort and mode in the bar,
 * everything else (fast mode, extra model settings, an agent's own switches) under "More".
 */
export function splitOptions(options: ConfigOption[]): {
  main: ConfigOption[];
  more: ConfigOption[];
} {
  const shown = options.filter(showable);
  return {
    main: shown.filter((o) => rank(o) < ORDER.length).sort((a, b) => rank(a) - rank(b)),
    more: shown.filter((o) => rank(o) === ORDER.length),
  };
}

/** True when the modes deserve their own picker: the agent has no `mode` config option. */
export function showModes(options: ConfigOption[], modes: ModeState | null): modes is ModeState {
  return (
    modes !== null && modes.availableModes.length > 1 && !options.some((o) => o.category === 'mode')
  );
}

/**
 * Choices a new chat starts with, per agent: the model and effort picked last time. The approval
 * mode is never carried over, so skipping approvals is always a choice made in that chat.
 */
const REMEMBERED = new Set(['model', 'thought_level']);
const KEY = 'wrangl.agent-config.v1';

type Remembered = Record<string, Record<string, string | boolean>>;

function readAll(): Remembered {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Remembered) : {};
  } catch {
    return {};
  }
}

export function rememberChoice(agentId: string, option: ConfigOption, value: string | boolean) {
  if (!REMEMBERED.has(option.category ?? '')) return;
  const all = readAll();
  all[agentId] = { ...all[agentId], [option.id]: value };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Not remembered; the choice still applies to this chat.
  }
}

/** Remembered choices that differ from what a fresh session offers and are still valid. */
export function choicesToRestore(
  agentId: string,
  options: ConfigOption[],
): { id: string; value: string | boolean }[] {
  const saved = readAll()[agentId] ?? {};
  return options.flatMap((o) => {
    const value = saved[o.id];
    if (value === undefined || value === o.currentValue || !REMEMBERED.has(o.category ?? '')) {
      return [];
    }
    const valid =
      o.type === 'boolean'
        ? typeof value === 'boolean'
        : choicesOf(o).some((c) => c.value === value);
    return valid ? [{ id: o.id, value }] : [];
  });
}
