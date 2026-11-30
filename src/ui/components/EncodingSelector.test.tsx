import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EncodingSelector } from './EncodingSelector';
import { strings } from '../../i18n/en';
import type { DetectionResult, LanguagePack } from '../../languagePacks/types';

function makePack(encodingName: string, displayName: string, status: 'verified' | 'beta'): LanguagePack {
  return {
    encodingName,
    displayName,
    language: 'x',
    script: 'x',
    verificationStatus: status,
    version: { major: 1, minor: 0, patch: 0 },
    sourceReference: 'x',
    mappings: { rules: [], singles: [], combos: [] },
    postProcess: (s) => s,
    signature: { distinctiveChars: [], distinctiveBigrams: [] },
    expectedUnicodeBlocks: [],
  };
}

const packs = [
  makePack('fm-abhaya', 'FM Abhaya', 'verified'),
  makePack('dl-manel', 'DL Manel', 'beta'),
];

const results: DetectionResult[] = [
  { encodingName: 'fm-abhaya', displayName: 'FM Abhaya', confidenceScore: 0.8765, lowConfidence: false },
  { encodingName: 'dl-manel', displayName: 'DL Manel', confidenceScore: 0.3, lowConfidence: false },
];

const lowResults: DetectionResult[] = [
  { encodingName: 'fm-abhaya', displayName: 'FM Abhaya', confidenceScore: 0.05, lowConfidence: true },
];

describe('EncodingSelector', () => {
  it('lists results with formatted confidence in a labelled radiogroup', () => {
    render(<EncodingSelector results={results} packs={packs} selected={null} onSelect={() => {}} />);
    const group = screen.getByRole('radiogroup', { name: strings.aria.encodingSelector });
    expect(within(group).getAllByRole('radio')).toHaveLength(2);
    expect(within(group).getByText('Confidence: 88%')).toBeInTheDocument();
  });

  it('checks the selected radio and calls onSelect on click', async () => {
    const onSelect = vi.fn();
    render(<EncodingSelector results={results} packs={packs} selected="fm-abhaya" onSelect={onSelect} />);
    const radios = screen.getAllByRole('radio');
    expect(radios[0]).toBeChecked();
    await userEvent.click(radios[1]);
    expect(onSelect).toHaveBeenCalledWith('dl-manel');
  });

  it('shows Beta only for beta packs in list and select', () => {
    render(<EncodingSelector results={results} packs={packs} selected={null} onSelect={() => {}} />);
    const group = screen.getByRole('radiogroup');
    const betas = within(group).getAllByText(strings.packs.betaLabel);
    expect(betas).toHaveLength(1);
    expect(betas[0]).toHaveAttribute('title', strings.packs.betaExplanation);
    expect(within(group).getByRole('radio', { name: /FM Abhaya/ })).toBeInTheDocument();
    expect(within(group).getByText('FM Abhaya').parentElement).not.toHaveTextContent('Beta');

    expect(screen.getByRole('option', { name: 'DL Manel (Beta)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'FM Abhaya' })).toBeInTheDocument();
  });

  it('shows notLegacy when results are empty', () => {
    render(<EncodingSelector results={[]} packs={packs} selected={null} onSelect={() => {}} />);
    expect(screen.getByText(strings.detection.notLegacy)).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  });

  it('shows a neutral idle hint instead of notLegacy when the input is empty', () => {
    render(
      <EncodingSelector results={[]} packs={packs} selected={null} onSelect={() => {}} inputEmpty />,
    );
    expect(screen.getByText(strings.detection.idleHint)).toBeInTheDocument();
    expect(screen.queryByText(strings.detection.notLegacy)).not.toBeInTheDocument();
  });
  it('shows notLegacy, low-confidence note and still lists results when all are low confidence', () => {
    render(<EncodingSelector results={lowResults} packs={packs} selected={null} onSelect={() => {}} />);
    expect(screen.getByText(strings.detection.notLegacy)).toBeInTheDocument();
    expect(screen.getByText(strings.detection.lowConfidence)).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(1);
  });

  it('does not show notLegacy when a result is confident', () => {
    render(<EncodingSelector results={results} packs={packs} selected={null} onSelect={() => {}} />);
    expect(screen.queryByText(strings.detection.notLegacy)).not.toBeInTheDocument();
  });

  it('renders the Séance button only when a handler is given, and calls it', async () => {
    const { rerender } = render(
      <EncodingSelector results={[]} packs={packs} selected={null} onSelect={() => {}} />,
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    const onActivateSeance = vi.fn();
    rerender(
      <EncodingSelector results={[]} packs={packs} selected={null} onSelect={() => {}} onActivateSeance={onActivateSeance} />,
    );
    await userEvent.click(screen.getByRole('button', { name: strings.aria.activateSeanceButton }));
    expect(onActivateSeance).toHaveBeenCalledTimes(1);
    expect(screen.getByText(strings.buttons.activateSeance)).toBeInTheDocument();
  });

  it('override select lists all packs and calls onSelect directly', async () => {
    const onSelect = vi.fn();
    render(<EncodingSelector results={[]} packs={packs} selected={null} onSelect={onSelect} />);
    const select = screen.getByRole('combobox', { name: strings.aria.manualOverrideSelector });
    expect(screen.getByText(strings.detection.manualOverrideLabel, { selector: 'label' })).toBeInTheDocument();
    const options = within(select).getAllByRole('option');
    expect(options).toHaveLength(3);
    expect(options[0]).toHaveValue('');
    expect(options[0]).toHaveTextContent(strings.detection.autoDetectOption);
    await userEvent.selectOptions(select, 'dl-manel');
    expect(onSelect).toHaveBeenCalledWith('dl-manel');
  });

  it('choosing Auto-detect after a pack calls onSelect(null)', async () => {
    const onSelect = vi.fn();
    render(<EncodingSelector results={[]} packs={packs} selected="dl-manel" onSelect={onSelect} />);
    const select = screen.getByRole('combobox');
    await userEvent.selectOptions(select, strings.detection.autoDetectOption);
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it('describes only the beta radio with the beta explanation, without aria-description', () => {
    const { container } = render(
      <EncodingSelector results={results} packs={packs} selected={null} onSelect={() => {}} />,
    );
    const beta = screen.getByRole('radio', { name: /DL Manel/ });
    const verified = screen.getByRole('radio', { name: /FM Abhaya/ });
    expect(beta).toHaveAccessibleDescription(strings.packs.betaExplanation);
    expect(verified).not.toHaveAttribute('aria-describedby');
    expect(verified).toHaveAccessibleDescription('');
    expect(screen.getByText(strings.packs.betaLabel)).toHaveAttribute(
      'title',
      strings.packs.betaExplanation,
    );
    expect(container.querySelector('[aria-description]')).toBeNull();
  });

  it('select value follows selected', () => {
    const { rerender } = render(
      <EncodingSelector results={[]} packs={packs} selected={null} onSelect={() => {}} />,
    );
    const select = screen.getByRole('combobox') as HTMLSelectElement;
    expect(select.value).toBe('');
    rerender(<EncodingSelector results={[]} packs={packs} selected="dl-manel" onSelect={() => {}} />);
    expect(select.value).toBe('dl-manel');
  });
});
