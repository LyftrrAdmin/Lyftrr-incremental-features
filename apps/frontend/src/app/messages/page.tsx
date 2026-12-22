'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import { initialsFromName } from '@/lib/connect';
import {
  fetchConnections,
  fetchPeerMessages,
  sendPeerMessage,
  type ConnectRequestView,
  type PeerMessage,
} from '@/lib/peer-connect';

const POLL_INTERVAL_MS = 5000;

function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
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
      className={[
        'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors',
        active ? 'bg-accent-cyan/10' : 'hover:bg-elevated',
      ].join(' ')}
    >
      {other_user.avatar_url ? (
        <img src={other_user.avatar_url} alt={other_user.name} className="h-10 w-10 shrink-0 rounded-full object-cover" />
      ) : (
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-gold/20 text-xs font-bold text-accent-gold"
          aria-hidden
        >
          {initialsFromName(other_user.name)}
        </div>
      )}
      <span className={['truncate text-sm font-medium', active ? 'text-accent-cyan' : 'text-text-primary'].join(' ')}>
        {other_user.name}
      </span>
    </button>
  );
}

export default function MessagesPage() {
  const { isLoaded, isSignedIn } = useAuth();

  const [connections, setConnections] = useState<ConnectRequestView[]>([]);
  const [connectionsLoading, setConnectionsLoading] = useState(false);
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
    void (async () => {
      setConnectionsLoading(true);
      setConnectionsError(null);
      try {
        const res = await fetchConnections(ac.signal);
        if (ac.signal.aborted) return;
        setConnections(res.connections);
        // ?c=<connectionId> (from the Connections page's "Message" button) opens that conversation.
        const wanted = new URLSearchParams(window.location.search).get('c');
        const preselect = wanted && res.connections.some((c) => c.id === wanted) ? wanted : null;
        setSelectedId((prev) => prev ?? preselect ?? res.connections[0]?.id ?? null);
      } catch {
        if (ac.signal.aborted) return;
        setConnectionsError('Could not load connections.');
      } finally {
        if (!ac.signal.aborted) setConnectionsLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn]);

  const loadMessages = useCallback((connectionId: string, signal?: AbortSignal) => {
    return fetchPeerMessages(connectionId, { page: 1, limit: 50 }, signal).then((res) => {
      if (signal?.aborted) return;
      setMessages(res.messages);
    });
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    const ac = new AbortController();
    setMessagesLoading(true);
    setMessagesError(null);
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

  const handleSend = () => {
    const content = draft.trim();
    if (!content || !selectedId || sending) return;
    setSending(true);
    sendPeerMessage(selectedId, content)
      .then((message) => {
        setMessages((prev) => [...prev, message]);
        setDraft('');
      })
      .catch(() => {
        setMessagesError('Could not send message. Try again.');
      })
      .finally(() => setSending(false));
  };

  const selectedConnection = connections.find((c) => c.id === selectedId) ?? null;

  if (!isLoaded) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-muted">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-secondary">Sign in to view your messages.</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col px-8 py-7">
      <header className="mb-6">
        <h1 className="font-display text-2xl font-bold text-text-primary">Messages</h1>
        <p className="mt-1 text-xs text-text-secondary">Direct conversations with your connected peers.</p>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden rounded-card border border-white/[0.06] bg-surface">
        <div className="flex w-64 shrink-0 flex-col overflow-y-auto border-r border-white/[0.06]">
          {connectionsLoading ? (
            <p className="p-4 text-sm text-text-muted">Loading…</p>
          ) : connectionsError ? (
            <p className="p-4 text-sm text-text-secondary">{connectionsError}</p>
          ) : connections.length === 0 ? (
            <div className="p-4">
              <p className="text-sm font-medium text-text-primary">No connections yet</p>
              <p className="mt-1 text-xs text-text-muted">
                Once you connect with a peer, you can message them here.
              </p>
            </div>
          ) : (
            connections.map((connection) => (
              <ConnectionRow
                key={connection.id}
                connection={connection}
                active={connection.id === selectedId}
                onSelect={() => setSelectedId(connection.id)}
              />
            ))
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          {!selectedConnection ? (
            <div className="flex flex-1 items-center justify-center">
              <p className="text-sm text-text-muted">Select a conversation to start messaging.</p>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 border-b border-white/[0.06] px-5 py-3">
                {selectedConnection.other_user.avatar_url ? (
                  <img
                    src={selectedConnection.other_user.avatar_url}
                    alt={selectedConnection.other_user.name}
                    className="h-9 w-9 rounded-full object-cover"
                  />
                ) : (
                  <div
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-gold/20 text-xs font-bold text-accent-gold"
                    aria-hidden
                  >
                    {initialsFromName(selectedConnection.other_user.name)}
                  </div>
                )}
                <p className="text-sm font-semibold text-text-primary">{selectedConnection.other_user.name}</p>
              </div>

              <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4">
                {messagesLoading ? (
                  <p className="text-sm text-text-muted">Loading conversation…</p>
                ) : messagesError ? (
                  <p className="text-sm text-text-secondary">{messagesError}</p>
                ) : messages.length === 0 ? (
                  <p className="text-sm text-text-muted">No messages yet — say hello!</p>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {messages.map((message) => {
                      const fromThem = message.sender_id === selectedConnection.other_user.id;
                      return (
                        <div key={message.id} className={['flex', fromThem ? 'justify-start' : 'justify-end'].join(' ')}>
                          <div
                            className={[
                              'max-w-[70%] rounded-lg px-3.5 py-2 text-sm',
                              fromThem ? 'bg-surface-2 text-text-primary' : 'bg-accent-cyan/20 text-text-primary',
                            ].join(' ')}
                          >
                            <p className="whitespace-pre-wrap break-words">{message.content}</p>
                            <p className="mt-1 text-[10px] text-text-muted">{timeLabel(message.sent_at)}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 border-t border-white/[0.06] px-5 py-3">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder="Type a message…"
                  className="flex-1 rounded-lg border border-white/[0.08] bg-surface-2 px-4 py-2.5 text-sm text-text-primary placeholder:text-text-muted outline-none transition-colors focus:border-accent-cyan"
                />
                <button
                  type="button"
                  onClick={handleSend}
                  disabled={!draft.trim() || sending}
                  className="inline-flex shrink-0 items-center justify-center rounded-lg !bg-accent-cyan px-4 py-2.5 text-sm font-medium !text-base transition-all hover:!opacity-90 disabled:cursor-default disabled:opacity-50"
                >
                  Send
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
