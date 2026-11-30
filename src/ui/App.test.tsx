import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { strings } from '../i18n/en';
import { createLoader } from '../languagePacks/loader';
import { unlockAudio } from '../styles/typewriter';

vi.mock('../styles/typewriter', async (orig) => ({
  ...(await orig<typeof import('../styles/typewriter')>()),
  unlockAudio: vi.fn(async () => {}),
}));

const FM = 'FM Abhaya';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeEach(() => {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: true,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  }));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(unlockAudio).mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const convertButton = () => screen.findByRole('button', { name: strings.aria.convertButton });
const detectButton = () => screen.findByRole('button', { name: strings.aria.detectButton });
const textbox = () => screen.getByRole('textbox');
const outputArea = () => screen.getByRole('region', { name: strings.aria.outputArea });

async function ready() {
  render(<App />);
  const convert = await convertButton();
  await waitFor(() => expect(convert).toBeEnabled());
  return convert;
}

describe('App', () => {
  it('renders the title and enables both buttons after the registry loads', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: strings.app.title })).toBeInTheDocument();
    const convert = await convertButton();
    const detect = await detectButton();
    await waitFor(() => expect(convert).toBeEnabled());
    expect(detect).toBeEnabled();
  });

  it('keeps the input, file, Detect, Convert, override order in the DOM', async () => {
    await ready();
    const chain = [
      textbox(),
      screen.getByRole('button', { name: strings.aria.chooseFileButton }),
      await detectButton(),
      await convertButton(),
      screen.getByRole('combobox'),
    ];
    for (let i = 0; i < chain.length - 1; i++) {
      expect(
        chain[i].compareDocumentPosition(chain[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it('converts a golden string with a manual override', async () => {
    const convert = await ready();
    const registry = await createLoader().loadAll();
    const legacy = 'fmd; lshjkak';
    const golden = registry.getGoldenTests(FM).find((g) => g.legacy === legacy);
    expect(golden).toBeDefined();

    fireEvent.change(textbox(), { target: { value: legacy } });
    await userEvent.selectOptions(screen.getByRole('combobox'), FM);
    await userEvent.click(convert);

    await waitFor(() => expect(outputArea()).toHaveTextContent(golden!.unicode));
    expect(unlockAudio).toHaveBeenCalledTimes(1);
  });

  it('auto-detects FM Abhaya when converting without an override', async () => {
    const convert = await ready();
    fireEvent.change(textbox(), { target: { value: 'Y%S ,xld' } });
    await userEvent.click(convert);

    await waitFor(() => expect(outputArea()).toBeInTheDocument());
    expect(screen.queryByText(strings.conversion.emptyOutput)).not.toBeInTheDocument();
    expect(screen.queryByText(strings.conversion.noEncodingSelected)).not.toBeInTheDocument();
    expect(screen.queryAllByRole('alert').every((el) => el.textContent === '')).toBe(true);
  });

  it('shows an alert when no encoding can be chosen', async () => {
    const convert = await ready();
    fireEvent.change(textbox(), { target: { value: 'This is a plain English sentence.' } });
    await userEvent.click(convert);

    const msg = await screen.findByText(strings.conversion.noEncodingSelected);
    expect(msg).toHaveAttribute('role', 'alert');
  });

  it('unlocks audio once per Convert click', async () => {
    const convert = await ready();
    fireEvent.change(textbox(), { target: { value: 'Y%S ,xld' } });
    await userEvent.click(convert);
    expect(unlockAudio).toHaveBeenCalledTimes(1);
    await userEvent.click(convert);
    expect(unlockAudio).toHaveBeenCalledTimes(2);
  });

  it('Detect shows the FM Abhaya radio', async () => {
    await ready();
    fireEvent.change(textbox(), { target: { value: 'Y%S ,xld' } });
    await userEvent.click(await detectButton());
    // Let the debounced input notification arrive; it must not clear the fresh results.
    await sleep(120);

    const radios = await screen.findAllByRole('radio');
    expect(radios.some((r) => (r as HTMLInputElement).value === FM)).toBe(true);
  });

  it('keeps fresh output when Convert runs right after typing', async () => {
    const convert = await ready();
    await userEvent.selectOptions(screen.getByRole('combobox'), FM);
    fireEvent.change(textbox(), { target: { value: 'fmd; lshjkak' } });
    await userEvent.click(convert);
    await sleep(120);

    expect(screen.queryByText(strings.conversion.emptyOutput)).toBeNull();
    expect(outputArea().textContent?.length).toBeGreaterThan(0);
  });

  it('clears output and detection when the input is edited', async () => {
    const convert = await ready();
    await userEvent.selectOptions(screen.getByRole('combobox'), FM);
    fireEvent.change(textbox(), { target: { value: 'fmd; lshjkak' } });
    await userEvent.click(await detectButton());
    await userEvent.click(convert);
    await sleep(120);

    fireEvent.change(textbox(), { target: { value: 'Y%S' } });
    await waitFor(() =>
      expect(screen.getByText(strings.conversion.emptyOutput)).toBeInTheDocument(),
    );
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe(FM);
  });

  it('moves focus to the override select when no encoding can be chosen', async () => {
    const convert = await ready();
    fireEvent.change(textbox(), { target: { value: 'This is a plain English sentence.' } });
    await userEvent.click(convert);

    await screen.findByText(strings.conversion.noEncodingSelected);
    await waitFor(() => expect(screen.getByRole('combobox')).toHaveFocus());
  });
});
