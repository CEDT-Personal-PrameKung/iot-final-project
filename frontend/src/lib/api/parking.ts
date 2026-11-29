"use server";

import { MOCK_PARKING_SNAPSHOT } from "@/features/parking/mock-data";
import { fetchBackendJson } from "@/lib/api/backend";
import type {
  EntranceQueue,
  FlameAlert,
  ParkingOverviewSnapshot,
} from "@/types/parking";

const DEFAULT_ENTRANCE_QUEUE: EntranceQueue = {
  status: "NO_VEHICLE",
  distance: null,
  timestamp: null,
};

const DEFAULT_FLAME_ALERT: FlameAlert = {
  detected: false,
  deviceId: null,
  rawValue: null,
  timestamp: null,
};

export type LightingCommand = "ON" | "OFF" | "AUTO";

export interface SetParkingLightResult {
  lightId: string;
  command: LightingCommand;
  isOn: boolean;
  mode: "auto" | "manual";
  updatedAt: string;
}

/**
 * Fetches the initial parking dashboard snapshot from FastAPI (`GET /parking/overview`).
 *
 * Falls back to mock data if the backend service is unreachable so the UI remains
 * usable in offline development or preview builds.
 */
export async function getParkingOverview(): Promise<ParkingOverviewSnapshot> {
  try {
    const result = await fetchBackendJson<
      Omit<ParkingOverviewSnapshot, "entranceQueue" | "flameAlert"> & {
        entranceQueue?: EntranceQueue;
        flameAlert?: FlameAlert;
      }
    >("/parking/overview");
    if (result.ok) {
      return {
        ...result.data,
        entranceQueue: result.data.entranceQueue ?? DEFAULT_ENTRANCE_QUEUE,
        flameAlert: result.data.flameAlert ?? DEFAULT_FLAME_ALERT,
      };
    }
  } catch {
    // Fall back to mock data when the backend is unavailable.
  }

  return MOCK_PARKING_SNAPSHOT;
}

/**
 * Fetches the current flame sensor alert status from FastAPI (`GET /parking/sensor/flame`).
 */
export async function getFlameStatus(): Promise<FlameAlert> {
  try {
    const result = await fetchBackendJson<FlameAlert>("/parking/sensor/flame");
    if (result.ok) {
      return result.data;
    }
  } catch {
    // Default safely when backend is unreachable.
  }

  return DEFAULT_FLAME_ALERT;
}

/**
 * Publishes an authorized lighting command (`ON`, `OFF`, or `AUTO`) through
 * FastAPI (`POST /parking/lighting`) using the server-side httpOnly session cookie.
 */
export async function setParkingLightState(
  lightId: string,
  isOn: boolean,
  command?: LightingCommand,
): Promise<SetParkingLightResult> {
  const payload = command
    ? { lightId, command }
    : { lightId, isOn };

  const result = await fetchBackendJson<SetParkingLightResult>(
    "/parking/lighting",
    {
      method: "POST",
      body: payload,
      includeAuth: true,
      timeoutMs: 10_000,
    },
  );

  if (!result.ok) {
    throw new Error(result.detail);
  }

  return result.data;
}
