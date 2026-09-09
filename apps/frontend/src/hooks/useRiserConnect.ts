import { useState } from 'react';
import { sendConnectRequest, ConnectRequestError } from '@/lib/peer-connect';
import type { RecommendedRiser, RiserConnectionStatus } from '@/lib/lifter-dashboard-extras';

export type RiserConnectionState = 'idle' | 'connecting' | 'pending' | 'accepted' | 'declined';

/** Shared "+ Connect" behaviour for the Recommended Risers carousel — used
 * identically by dashboard-lifter/page.tsx and connect-lifter/page.tsx, which
 * both render the same RecommendedRiserCard against the same
 * fetchRecommendedRisers() list. Seeds each riser's state from the API's own
 * connection_status (rather than resetting to "idle" on every reload) and
 * reconciles a duplicate-request rejection into the real status instead of
 * silently leaving the button re-clickable. */
export function useRiserConnect() {
  const [connectingRiserId, setConnectingRiserId] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<Map<string, RiserConnectionStatus>>(new Map());

  function connectionStateFor(riser: RecommendedRiser): RiserConnectionState {
    if (connectingRiserId === riser.riser_id) return 'connecting';
    const status = overrides.get(riser.riser_id) ?? riser.connection_status;
    return status === 'none' ? 'idle' : status;
  }

  async function handleConnect(riserId: string) {
    if (connectingRiserId) return;
    setConnectingRiserId(riserId);
    try {
      await sendConnectRequest(riserId);
      setOverrides((prev) => new Map(prev).set(riserId, 'pending'));
    } catch (err) {
      if (err instanceof ConnectRequestError) {
        if (err.message === 'already_connected') {
          setOverrides((prev) => new Map(prev).set(riserId, err.connectionStatus ?? 'pending'));
        } else if (err.message === 'previously_declined') {
          setOverrides((prev) => new Map(prev).set(riserId, 'declined'));
        }
        // Other errors (validation/peer-not-found/internal) — leave state
        // untouched so the button stays actionable and the Lifter can retry.
      }
    } finally {
      setConnectingRiserId(null);
    }
  }

  return { connectionStateFor, handleConnect, connectingRiserId };
}
