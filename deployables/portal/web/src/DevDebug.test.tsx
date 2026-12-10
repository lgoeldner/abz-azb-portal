import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DevDebug } from './DevDebug';
import { Session, SubmissionList } from './ui';
import { MemoryRouter } from 'react-router-dom';

afterEach(() => vi.unstubAllEnvs());

it('renders no debug DOM when DEV is false, even when data is supplied', () => {
  vi.stubEnv('DEV', false);
  const { container } = render(<DevDebug label="Private" data={{ body: 'private sentinel' }} />);

  expect(container).toBeEmptyDOMElement();
});

it('keeps contribution debug metadata outside its navigation link and omits private text', () => {
  const submission = {
    id: 'submission-1',
    category_id: 'memory',
    author_id: 'student-1',
    author_name: 'Name sentinel',
    title: 'Title sentinel',
    body: 'Body sentinel',
    context: 'Context sentinel',
    status: 'pending' as const,
    version: 2,
    created_at: '2026-10-23T12:00:00Z',
    updated_at: '2026-10-23T12:00:00Z',
    attachments: [],
  };
  render(
    <MemoryRouter>
      <Session.Provider
        value={{
          user: {
            id: 'student-1',
            name: 'Name sentinel',
            role: 'student',
            status: 'active' as const,
            category_ids: [],
            created_at: '2026-10-01T00:00:00Z',
          },
          consent_required: false,
          contact_email: 'test@abizeitbetrug.de',
          csrf_token: 'secret',
        }}
      >
        <SubmissionList
          items={[submission]}
          categories={[
            {
              id: 'memory',
              name: 'Erinnerungen',
              description: '',
              kind: 'memory',
              ongoing: true,
              closes_at: null,
              repeatable: true,
              status: 'open',
              hidden: false,
              allow_self_vote: false,
              allow_phrases: false,
              duo: false,
              exact_choices: false,
              options: [],
              my_option_id: null,
              my_option_ids: [],
              all_people: false,
              max_choices: 1,
              version: 1,
              created_at: '2026-10-01T00:00:00Z',
              opened_at: null,
              ballot_count: null,
              participation: null,
            },
          ]}
        />
      </Session.Provider>
    </MemoryRouter>,
  );

  const disclosure = screen.getByText('Debug: Beitrag').closest('details')!;
  const link = screen.getByRole('link', { name: /Title sentinel/ });
  expect(link).not.toContainElement(disclosure);
  expect(disclosure).not.toHaveTextContent(/Title sentinel|Body sentinel|Context sentinel|Name sentinel|secret/);
  expect(disclosure).toHaveTextContent('submission-1');
});
