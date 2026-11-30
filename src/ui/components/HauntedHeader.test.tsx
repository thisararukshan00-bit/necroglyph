import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { HauntedHeader } from './HauntedHeader';
import { strings } from '../../i18n/en';

describe('HauntedHeader', () => {
  it('renders the title as a level-1 heading inside the banner', () => {
    render(<HauntedHeader />);
    const banner = screen.getByRole('banner');
    expect(
      within(banner).getByRole('heading', { level: 1, name: 'Necroglyph' }),
    ).toBeInTheDocument();
  });

  it('renders the subtitle from strings inside the banner', () => {
    render(<HauntedHeader />);
    const banner = screen.getByRole('banner');
    expect(within(banner).getByText(strings.app.subtitle)).toBeInTheDocument();
  });
});
