import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Page } from './page';

it('keeps still when the mouse takes over from the keyboard', () => {
  const root = document.documentElement;
  root.dataset.input = 'keyboard';
  const { rerender } = render(<Page>Files</Page>);
  root.dataset.input = 'pointer';
  rerender(<Page>Files</Page>);
  expect(screen.getByText('Files').dataset.instant).toBe('true');
  delete root.dataset.input;
});
