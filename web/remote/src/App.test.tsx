// SPDX-License-Identifier: GPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import { App } from './App';

describe('Remote App', () => {
  it('shows the app name', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'HerreraTV' })).toBeInTheDocument();
  });
});
