import {
  type ConfigOption,
  choicesOf,
  type ModeState,
  showModes,
  visibleOptions,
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

/**
 * The agent's own choices for this chat, next to the agent's name: model, effort, approval mode
 * and whatever else it offers. Each one is a plain select, so keyboard and screen readers work.
 */
export function SessionControls({ options, modes, onOption, onMode }: Props) {
  const shown = visibleOptions(options);
  const withModes = showModes(options, modes);
  if (shown.length === 0 && !withModes) return null;

  return (
    <div className="session-controls">
      {shown.map((o) => {
        if (o.type === 'boolean') {
          const on = o.currentValue === true;
          return (
            <button
              key={o.id}
              type="button"
              className="session-toggle"
              aria-pressed={on}
              title={o.description ?? undefined}
              onClick={() => onOption(o.id, !on)}
            >
              {o.name}
            </button>
          );
        }
        const choices = choicesOf(o);
        const current = choices.find((c) => c.value === o.currentValue);
        const warn = o.category === 'mode' && unguarded(current?.value, current?.name);
        return (
          <select
            key={o.id}
            className="session-select"
            data-warn={warn || undefined}
            aria-label={o.name}
            title={current?.description ?? o.description ?? o.name}
            value={String(o.currentValue)}
            onChange={(e) => onOption(o.id, e.target.value)}
          >
            {choices.map((c) => (
              <option key={c.value} value={c.value}>
                {c.name}
              </option>
            ))}
          </select>
        );
      })}
      {withModes && modes && (
        <select
          className="session-select"
          data-warn={
            unguarded(
              modes.currentModeId,
              modes.availableModes.find((m) => m.id === modes.currentModeId)?.name,
            ) || undefined
          }
          aria-label="Mode"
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
    </div>
  );
}
