import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PeopleToConnect } from '../PeopleToConnect';
import type { NetworkPerson } from '@/lib/webinar-api';

const api = vi.hoisted(() => ({ fetchWebinarPeople: vi.fn(), sendConnectRequest: vi.fn() }));

vi.mock('@/lib/webinar-api', () => ({ fetchWebinarPeople: api.fetchWebinarPeople }));
vi.mock('@/lib/peer-connect', () => ({
  sendConnectRequest: api.sendConnectRequest,
  riserConnectHref: () => '/connect-lifter',
  ConnectRequestError: class extends Error {},
}));
vi.mock('../webinar-ui', () => ({ panelCls: '' }));

const person = (over: Partial<NetworkPerson> = {}): NetworkPerson => ({
  id: 'p1',
  name: 'Myra Rai',
  avatar_url: null,
  current_role: 'Lead Designer',
  current_company: 'AppIn',
  industry: 'TECH',
  years_experience: '6-10',
  bio: 'Designs tools for analysts.',
  skills: ['python', 'data_analysis'],
  shared_skills: ['python'],
  same_industry: true,
  shared_target_role: null,
  connections_count: 4,
  match_score: 75,
  connect_status: 'none',
  can_connect: true,
  has_lifter_profile: false,
  webinar: null,
  ...over,
});

describe('PeopleToConnect', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('shows the full card and sends a connect request once', async () => {
    api.fetchWebinarPeople.mockResolvedValue({ webinar_people: [], journey_people: [person()] });
    api.sendConnectRequest.mockResolvedValue({ autoAccepted: false });
    render(<PeopleToConnect />);

    const card = await screen.findByRole('article', { name: 'Myra Rai' });
    for (const text of ['Lead Designer, AppIn', '4 Connections', '75% Similar Journey', '1 shared skill: Python']) {
      expect(within(card).getByText(text)).toBeInTheDocument();
    }
    expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '75');

    fireEvent.click(within(card).getByRole('button', { name: 'Connect with Myra Rai' }));
    expect(await within(card).findByRole('button', { name: 'Pending' })).toBeDisabled();
    expect(api.sendConnectRequest).toHaveBeenCalledTimes(1);
    expect(api.sendConnectRequest).toHaveBeenCalledWith('p1');
  });

  it('opens and closes the profile, and offers no connect button where none is allowed', async () => {
    api.fetchWebinarPeople.mockResolvedValue({
      webinar_people: [person({ can_connect: false, webinar: { kind: 'your_host', webinar_title: 'SQL', webinar_slug: 'sql' } })],
      journey_people: [],
    });
    render(<PeopleToConnect />);

    const card = await screen.findByRole('article', { name: 'Myra Rai' });
    expect(within(card).queryByRole('button', { name: /connect with/i })).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'View Profile' }));
    expect(within(screen.getByRole('dialog')).getByText('Designs tools for analysts.')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('shows four people until asked for more (wide screens hide the fourth)', async () => {
    const five = [1, 2, 3, 4, 5].map((n) => person({ id: `p${n}`, name: `Person ${n}` }));
    api.fetchWebinarPeople.mockResolvedValue({ webinar_people: [], journey_people: five });
    render(<PeopleToConnect />);

    expect(await screen.findAllByRole('article')).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 5' }));
    expect(screen.getAllByRole('article')).toHaveLength(5);
  });

  it('reports a failed connect and a failed load', async () => {
    api.fetchWebinarPeople.mockRejectedValueOnce(new Error('down')).mockResolvedValue({ webinar_people: [], journey_people: [person()] });
    api.sendConnectRequest.mockRejectedValue(new Error('down'));
    render(<PeopleToConnect />);

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Connect with Myra Rai' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not send the request');
    expect(screen.getByRole('button', { name: 'Connect with Myra Rai' })).toBeEnabled();
  });
});
