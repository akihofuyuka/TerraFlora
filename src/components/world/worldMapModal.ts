import { reactive } from "vue";

export type MapPickTarget = "none" | "spawn" | "dungeon";

export interface MapFocusPoint {
  x: number;
  y: number;
  label?: string;
  zoom?: number;
}

export interface OpenInteractiveMapOptions {
  pickMode?: MapPickTarget;
  radarPresetId?: string | null;
  focusPoint?: MapFocusPoint | null;
}

export const worldMapModalState = reactive({
  open: false,
  requestSeq: 0,
  pickMode: "none" as MapPickTarget,
  radarPresetId: null as string | null,
  focusPoint: null as MapFocusPoint | null,
});

export function openInteractiveWorldMap(options?: OpenInteractiveMapOptions) {
  worldMapModalState.pickMode = options?.pickMode ?? "none";
  worldMapModalState.radarPresetId = options?.radarPresetId ?? null;
  worldMapModalState.focusPoint = options?.focusPoint ?? null;
  worldMapModalState.requestSeq++;
  worldMapModalState.open = true;
}

export function closeInteractiveWorldMap() {
  worldMapModalState.open = false;
  worldMapModalState.pickMode = "none";
}
