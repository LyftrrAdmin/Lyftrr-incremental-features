'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { HMSReactiveStore } from '@100mslive/hms-video-store';
import type { HMSActions, HMSStore, HMSStoreWrapper } from '@100mslive/hms-video-store';

/**
 * @100mslive/react-sdk doesn't support React 19 yet (peerDependencies caps at
 * <19.0.0, confirmed on its alpha channel too), so this is a thin
 * useSyncExternalStore-based binding over the framework-agnostic
 * @100mslive/hms-video-store package instead — same store/actions/selectors
 * the official React wrapper itself uses internally.
 */
let hmsStore: HMSStoreWrapper | null = null;
let hmsActions: HMSActions | null = null;

function getHms(): { store: HMSStoreWrapper; actions: HMSActions } {
  if (!hmsStore || !hmsActions) {
    const reactiveStore = new HMSReactiveStore();
    reactiveStore.triggerOnSubscribe();
    hmsStore = reactiveStore.getStore();
    hmsActions = reactiveStore.getActions();
  }
  return { store: hmsStore, actions: hmsActions };
}

export function useHMSActions(): HMSActions {
  return getHms().actions;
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
