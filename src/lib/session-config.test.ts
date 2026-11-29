import {
  type ConfigOption,
  choicesToRestore,
  rememberChoice,
  splitOptions,
} from './session-config';

const select = (id: string, category: string | null, current: string, values: string[]) =>
  ({
    id,
    name: id,
    category,
    type: 'select',
    currentValue: current,
    options: values.map((value) => ({ value, name: value })),
  }) satisfies ConfigOption;

// What Claude Agent 0.113 sends.
const claude = [
  select('model', 'model', 'sonnet', ['sonnet', 'opus']),
  select('effort', 'thought_level', 'default', ['default', 'low', 'high']),
  select('fast', 'model_config', 'off', ['off', 'on']),
  select('ultracode', 'model_config', 'auto', ['auto', 'on']),
  select('mode', 'mode', 'default', ['default', 'bypassPermissions']),
];

describe('session options', () => {
  it('puts model, effort and mode in the bar and the rest under More', () => {
    const { main, more } = splitOptions(claude);
    expect(main.map((o) => o.id)).toEqual(['model', 'effort', 'mode']);
    expect(more.map((o) => o.id)).toEqual(['fast', 'ultracode']);
  });

  it('hides an option with a single choice', () => {
    const { main } = splitOptions([select('model', 'model', 'only', ['only'])]);
    expect(main).toEqual([]);
  });

  it('remembers model and effort per agent, never the mode', () => {
    localStorage.clear();
    rememberChoice('claude', claude[0], 'opus');
    rememberChoice('claude', claude[1], 'high');
    rememberChoice('claude', claude[4], 'bypassPermissions');
    expect(choicesToRestore('claude', claude)).toEqual([
      { id: 'model', value: 'opus' },
      { id: 'effort', value: 'high' },
    ]);
    expect(choicesToRestore('codex', claude)).toEqual([]);
    // A remembered model the agent no longer offers is skipped.
    expect(choicesToRestore('claude', [select('model', 'model', 'sonnet', ['sonnet'])])).toEqual(
      [],
    );
  });
});
