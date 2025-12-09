import { atom } from "jotai";
import type { SyncState } from "../../sync/protocol.js";

export const syncStateAtom = atom<SyncState>({
  status: "idle",
  progress: 0,
});
