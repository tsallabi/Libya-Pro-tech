import { useSyncExternalStore } from 'react';
import { getState, subscribe, type State } from './store';

export const useStore = (): State => useSyncExternalStore(subscribe, getState);
