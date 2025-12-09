import { useEffect, useCallback } from "react";
import { useAtom } from "jotai";
import { syncStateAtom } from "../atoms/sync.js";
import { getSyncManager } from "../../sync/SyncManager.js";
import { info } from "../../utils/logger.js";

export function useSync() {
  const [syncState, setSyncState] = useAtom(syncStateAtom);

  // Initialize and subscribe to sync manager
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    async function init() {
      const manager = await getSyncManager();
      
      // Update initial state
      setSyncState(manager.getState());

      // Subscribe to updates
      unsubscribe = manager.subscribe((state) => {
        setSyncState(state);
      });

      // Start sync if not already running and not recently synced
      if (manager.getState().status === "idle") {
         info("app", "Auto-starting sync on mount");
         manager.startSync(true); // Full sync to ensure backfill and eventual consistency
      }
    }

    init();

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [setSyncState]);

  const startSync = useCallback(async (fullSync: boolean = false) => {
    const manager = await getSyncManager();
    manager.startSync(fullSync);
  }, []);

  const stopSync = useCallback(async () => {
    const manager = await getSyncManager();
    manager.stopSync();
  }, []);

  return {
    syncState,
    startSync,
    stopSync,
  };
}
