'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/clerk-react';
import { Avatar } from '@/components/ui/Avatar';
import { PageShell, ghostBtn, panelCls, primaryBtn } from '@/components/webinars/webinar-ui';
import {
  fetchConnections,
  fetchPeerMessages,
  riserConnectHref,
  sendPeerMessage,
  type ConnectRequestView,
  type PeerMessage,
} from '@/lib/peer-connect';

const POLL_INTERVAL_MS = 5000;

const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

function timeLabel(iso: string): string {
  return timeFmt.format(new Date(iso));
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return dayFmt.format(d);
}

function ConnectionRow({
  connection,
  active,
  onSelect,
}: {
  connection: ConnectRequestView;
  active: boolean;
  onSelect: () => void;
}) {
  const { other_user } = connection;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? 'true' : undefined}
      className={`flex w-full items-center gap-3 rounded-[14px] px-3 py-3 text-left transition-colors ${
        active ? 'bg-white/[0.08] ring-1 ring-brand-cyan/60' : 'hover:bg-white/[0.04]'
      }`}
    >
      <Avatar name={other_user.name} src={other_user.avatar_url ?? undefined} size="md" className="shrink-0 ring-1 ring-accent-cyan/70" />
      <span className={`truncate font-outfit text-sm font-medium ${active ? 'text-white' : 'text-auth-text'}`}>{other_user.name}</span>
    </button>
  );
}

/**
 * Direct messages with accepted peer connections. Same shell and theme as
 * Feeds / Webinars / Connect (top bar, dark rounded panels, brand gradient).
 * ?c=<connectionId> opens that conversation (Connect > Risers "Message" button).
 */
export default function MessagesPage() {
  const { isLoaded, isSignedIn } = useAuth();

  const [connections, setConnections] = useState<ConnectRequestView[]>([]);
  const [connectionsLoading, setConnectionsLoading] = useState(true);
  const [connectionsError, setConnectionsError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [messages, setMessages] = useState<PeerMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    fetchConnections(ac.signal)
      .then((res) => {
        if (ac.signal.aborted) return;
        setConnections(res.connections);
        const wanted = new URLSearchParams(window.location.search).get('c');
        const preselect = wanted && res.connections.some((c) => c.id === wanted) ? wanted : null;
        const first = preselect ?? res.connections[0]?.id ?? null;
        if (first) setMessagesLoading(true);
        setSelectedId((prev) => prev ?? first);
      })
      .catch(() => {
        if (!ac.signal.aborted) setConnectionsError('Could not load your connections.');
      })
      .finally(() => {
        if (!ac.signal.aborted) setConnectionsLoading(false);
      });
    return () => ac.abort();
  }, [isLoaded, isSignedIn]);

  const loadMessages = useCallback((connectionId: string, signal?: AbortSignal) => {
    return fetchPeerMessages(connectionId, { page: 1, limit: 50 }, signal).then((res) => {
      if (signal?.aborted) return;
      setMessages(res.messages);
    });
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    const ac = new AbortController();
    loadMessages(selectedId, ac.signal)
      .catch(() => {
        if (!ac.signal.aborted) setMessagesError('Could not load this conversation.');
      })
      .finally(() => {
        if (!ac.signal.aborted) setMessagesLoading(false);
      });

    const interval = setInterval(() => {
      void loadMessages(selectedId).catch(() => {});
    }, POLL_INTERVAL_MS);

    return () => {
      ac.abort();
      clearInterval(interval);
    };
  }, [selectedId, loadMessages]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  const selectConversation = (id: string) => {
    if (id === selectedId) return;
    setMessages([]);
    setMessagesError(null);
    setMessagesLoading(true);
    setDraft('');
    setSelectedId(id);
  };

  const handleSend = () => {
    const content = draft.trim();
    if (!content || !selectedId || sending) return;
    setSending(true);
    setMessagesError(null);
    sendPeerMessage(selectedId, content)
      .then((message) => {
        setMessages((prev) => [...prev, message]);
        setDraft('');
      })
      .catch(() => setMessagesError('Could not send your message. Please try again.'))
      .finally(() => setSending(false));
  };

  const selected = connections.find((c) => c.id === selectedId) ?? null;

  return (
    <PageShell wide>
      <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Messages</h1>
          <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-base">Direct conversations with your connections.</p>
        </div>
        <Link href={riserConnectHref('connected')} className={ghostBtn}>
          My connections
        </Link>
      </header>

      {!isLoaded ? (
        <div className={`${panelCls} h-[520px] animate-pulse`} />
      ) : !isSignedIn ? (
        <div className={`${panelCls} px-6 py-16 text-center font-outfit text-sm text-dash-text-quiet`}>Sign in to view your messages.</div>
      ) : connectionsLoading ? (
        <div className={`${panelCls} h-[520px] animate-pulse`} />
      ) : connectionsError ? (
        <div className={`${panelCls} px-6 py-16 text-center font-outfit text-sm text-dash-badge-red`}>{connectionsError}</div>
      ) : connections.length === 0 ? (
        <div className={`${panelCls} flex flex-col items-center px-6 py-16 text-center`}>
          <p className="font-outfit text-lg font-semibold text-white">No conversations yet</p>
          <p className="mt-1 max-w-[420px] font-outfit text-sm text-dash-text-quiet">
            Once someone accepts your connect request (or you accept theirs), you can message them here.
          </p>
          <Link href={riserConnectHref()} className={`${primaryBtn} mt-5`}>
            Find people to connect with
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-4 lg:h-[calc(100vh-260px)] lg:min-h-[520px] lg:flex-row">
          {/* Conversation list */}
          <aside className={`${panelCls} flex max-h-[260px] flex-col overflow-hidden lg:max-h-none lg:w-[320px] lg:shrink-0`}>
            <p className="border-b border-white/[0.06] px-5 py-4 font-outfit text-sm font-medium text-auth-text">
              Connections <span className="text-dash-text-quiet">({connections.length})</span>
            </p>
            <div className="flex-1 space-y-1 overflow-y-auto p-2">
              {connections.map((c) => (
                <ConnectionRow key={c.id} connection={c} active={c.id === selectedId} onSelect={() => selectConversation(c.id)} />
              ))}
            </div>
          </aside>

          {/* Conversation */}
          <section className={`${panelCls} flex min-h-[480px] min-w-0 flex-1 flex-col overflow-hidden`}>
            {!selected ? (
              <div className="flex flex-1 items-center justify-center p-6">
                <p className="font-outfit text-sm text-dash-text-quiet">Select a conversation to start messaging.</p>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3 border-b border-white/[0.06] px-6 py-4">
                  <Avatar
                    name={selected.other_user.name}
                    src={selected.other_user.avatar_url ?? undefined}
                    size="md"
                    className="ring-1 ring-accent-cyan/70"
                  />
                  <div className="min-w-0">
                    <p className="truncate font-outfit text-base font-semibold text-white">{selected.other_user.name}</p>
                    <p className="font-outfit text-xs text-dash-text-faint">Connected</p>
                  </div>
                </div>

                <div ref={scrollRef} className="flex-1 overflow-y-auto px-6 py-5">
                  {messagesLoading ? (
                    <p className="font-outfit text-sm text-dash-text-quiet">Loading conversation…</p>
                  ) : messages.length === 0 ? (
                    <div className="flex h-full items-center justify-center">
                      <p className="font-outfit text-sm text-dash-text-quiet">No messages yet. Say hello!</p>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      {messages.map((m, i) => {
                        const fromThem = m.sender_id === selected.other_user.id;
                        const showDay = i === 0 || dayLabel(messages[i - 1]!.sent_at) !== dayLabel(m.sent_at);
                        return (
                          <div key={m.id}>
                            {showDay && (
                              <p className="my-3 text-center font-outfit text-[11px] uppercase tracking-wide text-dash-text-faint">
                                {dayLabel(m.sent_at)}
                              </p>
                            )}
                            <div className={`flex ${fromThem ? 'justify-start' : 'justify-end'}`}>
                              <div
                                className={`max-w-[75%] rounded-[16px] px-4 py-2.5 font-outfit text-sm ${
                                  fromThem
                                    ? 'rounded-bl-[6px] bg-white/[0.07] text-auth-text'
                                    : 'brand-gradient-bg rounded-br-[6px] text-white'
                                }`}
                              >
                                <p className="whitespace-pre-wrap break-words">{m.content}</p>
                                <p className={`mt-1 text-[10px] ${fromThem ? 'text-dash-text-faint' : 'text-white/75'}`}>{timeLabel(m.sent_at)}</p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {messagesError && (
                  <p role="alert" className="px-6 pb-2 font-outfit text-xs text-dash-badge-red">
                    {messagesError}
                  </p>
                )}

                <div className="flex items-end gap-3 border-t border-white/[0.06] px-6 py-4">
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    rows={1}
                    maxLength={2000}
                    placeholder="Write a message…"
                    aria-label="Message"
                    className="max-h-[140px] min-h-[44px] flex-1 resize-none rounded-[12px] border border-dash-input-border bg-dash-input-bg px-4 py-3 font-outfit text-sm text-auth-text outline-none placeholder:text-dash-placeholder focus:border-brand-cyan"
                  />
                  <button type="button" onClick={handleSend} disabled={!draft.trim() || sending} className={primaryBtn}>
                    {sending ? 'Sending…' : 'Send'}
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </PageShell>
  );
}
