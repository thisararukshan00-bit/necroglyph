import { useId } from 'react';
import type { Ref } from 'react';
import { strings } from '../../i18n/en';
import type { DetectionResult, LanguagePack } from '../../languagePacks/types';

export interface EncodingSelectorProps {
  results: DetectionResult[];
  packs: LanguagePack[];
  selected: string | null;
  /** Called with null when the user chooses Auto-detect (clears the manual override). */
  onSelect: (encodingName: string | null) => void;
  onActivateSeance?: () => void;
  /** Ref to the manual override select, so callers can move focus to it. */
  overrideSelectRef?: Ref<HTMLSelectElement>;
  /** True when the input is empty: show a neutral hint instead of the not-legacy message. */
  inputEmpty?: boolean;
}

const percentFormat = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });

const srOnly = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  margin: '-1px',
  padding: 0,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
} as const;

export function EncodingSelector({
  results,
  packs,
  selected,
  onSelect,
  onActivateSeance,
  overrideSelectRef,
  inputEmpty = false,
}: EncodingSelectorProps) {
  const groupName = useId();
  const selectId = useId();

  const isBeta = (encodingName: string): boolean =>
    packs.find((p) => p.encodingName === encodingName)?.verificationStatus === 'beta';

  const idle = inputEmpty && results.length === 0;
  const notLegacy = !idle && (results.length === 0 || results.every((r) => r.lowConfidence));
  const hasLowConfidence = results.length > 0 && notLegacy;

  return (
    <div className="encoding-selector">
      {idle && <p className="encoding-selector__idle">{strings.detection.idleHint}</p>}
      {notLegacy && (
        <div className="encoding-selector__not-legacy">
          <p>{strings.detection.notLegacy}</p>
          {onActivateSeance && (
            <button
              type="button"
              aria-label={strings.aria.activateSeanceButton}
              onClick={onActivateSeance}
            >
              {strings.buttons.activateSeance}
            </button>
          )}
        </div>
      )}

      {results.length > 0 && (
        <div role="radiogroup" aria-label={strings.aria.encodingSelector}>
          {results.map((result) => {
            const pct = percentFormat.format(result.confidenceScore * 100);
            const id = `${groupName}-${result.encodingName}`;
            const betaId = `${id}-beta`;
            const beta = isBeta(result.encodingName);
            return (
              <div key={result.encodingName} className="encoding-selector__option">
                <input
                  type="radio"
                  id={id}
                  name={groupName}
                  aria-describedby={beta ? betaId : undefined}
                  value={result.encodingName}
                  checked={selected === result.encodingName}
                  onChange={() => onSelect(result.encodingName)}
                />
                <label htmlFor={id}>
                  <span>{result.displayName}</span>
                  {beta && (
                    <span
                      className="encoding-selector__beta"
                      title={strings.packs.betaExplanation}
                    >
                      {strings.packs.betaLabel}
                    </span>
                  )}{' '}
                  <span>{strings.detection.confidence(pct)}</span>
                </label>
                {beta && (
                  <span id={betaId} style={srOnly}>
                    {strings.packs.betaExplanation}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {hasLowConfidence && <p>{strings.detection.lowConfidence}</p>}

      <div className="encoding-selector__override">
        <label htmlFor={selectId}>{strings.detection.manualOverrideLabel}</label>
        <select
          id={selectId}
          ref={overrideSelectRef}
          aria-label={strings.aria.manualOverrideSelector}
          value={selected ?? ''}
          onChange={(e) => {
            onSelect(e.target.value === '' ? null : e.target.value);
          }}
        >
          <option value="">{strings.detection.autoDetectOption}</option>
          {packs.map((pack) => (
            <option key={pack.encodingName} value={pack.encodingName}>
              {pack.verificationStatus === 'beta'
                ? `${pack.displayName} (${strings.packs.betaLabel})`
                : pack.displayName}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
