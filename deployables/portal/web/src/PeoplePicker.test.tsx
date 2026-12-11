import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PeoplePicker, type PeoplePickerOption } from './PeoplePicker';

const people: PeoplePickerOption[] = [
  { id: 'alice', name: 'Alice Beispiel', user_id: 'user-alice' },
  { id: 'bob', name: 'Bob Beispiel', user_id: 'user-bob' },
  { id: 'mia', name: 'Mia Beispiel', user_id: 'user-mia' },
  ...['Anna Berg', 'Elias Koch', 'Lina Schulz', 'Noah Braun', 'Emma Wolf', 'Paul Lang', 'Clara Maier'].map((name) => ({
    id: name,
    name,
  })),
];

describe('PeoplePicker', () => {
  it('replaces a single selection, enforces a larger limit, and disables a person who cannot self-vote', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <PeoplePicker
        legend="Personen auswählen"
        options={people}
        selectedIds={['alice']}
        onChange={onChange}
        maxSelected={1}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Bob Beispiel' }));
    expect(onChange).toHaveBeenLastCalledWith(['bob']);

    rerender(
      <PeoplePicker
        legend="Personen auswählen"
        options={people}
        selectedIds={['alice', 'bob']}
        onChange={onChange}
        maxSelected={2}
        disabledUserIds={['user-mia']}
      />,
    );
    expect(screen.getByText('2 von 2 ausgewählt')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Mia Beispiel/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Alice Beispiel entfernen/ })).toBeInTheDocument();

    rerender(
      <PeoplePicker
        legend="Personen auswählen"
        options={people}
        selectedIds={[]}
        onChange={onChange}
        maxSelected={2}
        disabled
      />,
    );
    expect(screen.getByRole('searchbox', { name: 'Person suchen' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Alice Beispiel' })).toBeDisabled();
  });

  it('keeps choice ballot rows accessible and lets people remove selected chips', () => {
    const onChange = vi.fn();
    const { container } = render(
      <PeoplePicker
        mode="ballot"
        legend="Optionen auswählen"
        options={people.slice(0, 3)}
        selectedIds={['alice']}
        onChange={onChange}
        maxSelected={2}
      />,
    );

    expect(screen.getByRole('group', { name: 'Optionen auswählen' })).toBeInTheDocument();
    expect(screen.queryByText('1 von 2 ausgewählt')).toBeNull();
    const row = screen.getByRole('button', { name: 'Alice Beispiel' });
    expect(row).toHaveAttribute('aria-pressed', 'true');
    expect(row.querySelector('svg.ballot-choice-mark')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('button', { name: 'Alice Beispiel entfernen' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Alice Beispiel entfernen' }));
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(container.querySelector('.ballot-choice-list')).toBeInTheDocument();
  });

  it('offers ballot search from five options and keeps chip text out of the searchbox name', () => {
    const picker = (count: number) => (
      <PeoplePicker
        mode="ballot"
        legend="Personen auswählen"
        options={people.slice(0, count)}
        selectedIds={['alice']}
        onChange={() => {}}
        maxSelected={2}
      />
    );
    const { rerender } = render(picker(4));
    expect(screen.queryByRole('searchbox')).toBeNull();

    rerender(picker(5));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Person suchen' }), { target: { value: 'mia' } });
    expect(screen.getByRole('button', { name: 'Mia Beispiel' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bob Beispiel' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Alice Beispiel entfernen' })).toBeInTheDocument();
  });

  it('disables the ballot search, choices, and selected chips when the picker is disabled', () => {
    render(
      <PeoplePicker
        mode="ballot"
        legend="Personen auswählen"
        options={people.slice(0, 5)}
        selectedIds={['alice']}
        onChange={() => {}}
        maxSelected={2}
        disabled
      />,
    );

    expect(screen.getByRole('searchbox', { name: 'Person suchen' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Alice Beispiel' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Alice Beispiel entfernen' })).toBeDisabled();
  });
});
