'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { HMSReactiveStore } from '@100mslive/hms-video-store';
import type { HMSActions, HMSNotifications, HMSStore, HMSStoreWrapper } from '@100mslive/hms-video-store';

/**
 * @100mslive/react-sdk doesn't support React 19 yet (peerDependencies caps at
 * <19.0.0, confirmed on its alpha channel too), so this is a thin
 * useSyncExternalStore-based binding over the framework-agnostic
 * @100mslive/hms-video-store package instead — same store/actions/selectors
 * the official React wrapper itself uses internally.
 */
let hmsStore: HMSStoreWrapper | null = null;
let hmsActions: HMSActions | null = null;
let hmsNotifications: HMSNotifications | null = null;

function getHms(): { store: HMSStoreWrapper; actions: HMSActions; notifications: HMSNotifications } {
  if (!hmsStore || !hmsActions || !hmsNotifications) {
    const reactiveStore = new HMSReactiveStore();
    reactiveStore.triggerOnSubscribe();
    hmsStore = reactiveStore.getStore();
    hmsActions = reactiveStore.getActions();
    hmsNotifications = reactiveStore.getNotifications();
  }
  return { store: hmsStore, actions: hmsActions, notifications: hmsNotifications };
}

export function useHMSActions(): HMSActions {
  return getHms().actions;
}

/**
 * Event-based, unlike useHMSStore — needed for one-shot events like join
 * errors, which the SDK clears from its own reactive-store state almost
 * immediately after logging them (confirmed: state.errors is already []
 * moments after a "received error from sdk" log), so selectRecentError can
 * miss them entirely depending on render timing.
 */
export function useHMSNotifications(): HMSNotifications {
  return getHms().notifications;
}

export function useHMSStore<S>(selector: (store: HMSStore) => S): S {
  const { store } = getHms();
  return useSyncExternalStore(
    (onStoreChange) => store.subscribe(onStoreChange, selector),
    () => store.getState(selector),
    () => store.getState(selector),
  );
}

/** Attaches/detaches a track's media stream to a <video> element via a React 19 ref-callback cleanup. */
export function useVideoRef(trackId: string | undefined) {
  const actions = useHMSActions();
  return useCallback(
    (videoElement: HTMLVideoElement | null) => {
      if (!videoElement || !trackId) return;
      void actions.attachVideo(trackId, videoElement);
      return () => {
        void actions.detachVideo(trackId, videoElement);
      };
    },
    [actions, trackId],
  );
}
