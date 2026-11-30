import { useEffect, useRef } from 'react';
import {
  type ConfigOption,
  choicesOf,
  type ModeState,
  showModes,
  splitOptions,
} from '../lib/session-config';

interface Props {
  options: ConfigOption[];
  modes: ModeState | null;
  onOption: (configId: string, value: string | boolean) => void;
  onMode: (modeId: string) => void;
}

/** Modes that let the agent act without asking get a warning colour. */
const UNGUARDED = /bypass|full[-_ ]?access|yolo|dangerous|skip/i;

function unguarded(...texts: (string | null | undefined)[]) {
  return texts.some((t) => t && UNGUARDED.test(t));
}

/** One option: a select for choices, a pressed/unpressed button for on/off. */
function OptionControl({
  option,
  onOption,
}: {
  option: ConfigOption;
  onOption: Props['onOption'];
}) {
  if (option.type === 'boolean') {
    const on = option.currentValue === true;
    return (
      <button
        type="button"
        className="session-toggle"
        aria-pressed={on}
        title={option.description ?? undefined}
        onClick={() => onOption(option.id, !on)}
      >
        {option.name}
      </button>
    );
  }
  const choices = choicesOf(option);
  const current = choices.find((c) => c.value === option.currentValue);
  const warn = option.category === 'mode' && unguarded(current?.value, current?.name);
  return (
    <select
      className="session-select"
      data-warn={warn || undefined}
      aria-label={option.name}
      title={`${option.name}: ${current?.description ?? current?.name ?? ''}`}
      value={String(option.currentValue)}
      onChange={(e) => onOption(option.id, e.target.value)}
    >
      {choices.map((c) => (
        <option key={c.value} value={c.value}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

/** The rest of an agent's options, each with its name, behind a small button. */
function MoreOptions({
  options,
  onOption,
}: {
  options: ConfigOption[];
  onOption: Props['onOption'];
}) {
  const root = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = (e: Event) => {
      const details = root.current;
      if (!details?.open) return;
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !details.contains(e.target as Node)) {
        details.open = false;
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);

  return (
    <details className="session-more" ref={root}>
      <summary aria-label="More options" title="More options">
        <span aria-hidden="true">⋯</span>
      </summary>
      <div className="session-more-menu">
        {options.map((o) => (
          <div className="session-more-row" key={o.id}>
            <span className="session-more-name" title={o.description ?? undefined}>
              {o.name}
            </span>
            <OptionControl option={o} onOption={onOption} />
          </div>
        ))}
      </div>
    </details>
  );
}

/**
 * The agent's own choices for this chat, next to the agent's name, laid out like Claude's:
 * model, effort and approval mode in the bar, anything else the agent offers under "More".
 */
export function SessionControls({ options, modes, onOption, onMode }: Props) {
  const { main, more } = splitOptions(options);
  const withModes = showModes(options, modes);
  if (main.length === 0 && more.length === 0 && !withModes) return null;
  const currentMode = modes?.availableModes.find((m) => m.id === modes.currentModeId);

  return (
    <div className="session-controls">
      {main.map((o) => (
        <OptionControl key={o.id} option={o} onOption={onOption} />
      ))}
      {withModes && modes && (
        <select
          className="session-select"
          data-warn={unguarded(modes.currentModeId, currentMode?.name) || undefined}
          aria-label="Mode"
          title={`Mode: ${currentMode?.description ?? currentMode?.name ?? ''}`}
          value={modes.currentModeId}
          onChange={(e) => onMode(e.target.value)}
        >
          {modes.availableModes.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      )}
      {more.length > 0 && <MoreOptions options={more} onOption={onOption} />}
    </div>
  );
}
