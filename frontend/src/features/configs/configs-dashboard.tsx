"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  DoorClosed,
  DoorOpen,
  Lightbulb,
  Loader2,
  Radar,
  Sparkles,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BarrierGateCard } from "@/features/configs/barrier-gate-card";
import { BayConfigSheet } from "@/features/configs/bay-config-sheet";
import { BaysDevicesSection } from "@/features/configs/bays-devices-section";
import {
  ConfigsLotMap,
  type ConfigFocusLayer,
} from "@/features/configs/configs-lot-map";
import { LightingConfigsCard } from "@/features/configs/lighting-configs-card";
import { SensorThresholdsCard } from "@/features/configs/sensor-thresholds-card";
import {
  STREAM_STATUS_LABEL,
  formatTelemetryTime,
} from "@/features/parking/formatters";
import { ParkingSummary } from "@/features/parking/parking-summary";
import { useParkingStream } from "@/hooks/use-parking-stream";
import { saveAdminConfigs } from "@/lib/api/configs";
import { cn } from "@/lib/utils";
import type {
  ManagedBayConfig,
  ParkingConfigsSnapshot,
} from "@/types/configs";
import type {
  ParkingOverviewSnapshot,
  ParkingSlot,
  ParkingStreamStatus,
  ParkingWebSocketEvent,
} from "@/types/parking";

const streamDotStyles: Record<ParkingStreamStatus, string> = {
  connected: "bg-status-available",
  connecting: "bg-status-warning",
  reconnecting: "bg-status-warning",
  mock: "bg-status-warning",
  disconnected: "bg-status-occupied",
};

type BarrierCommandChoice = "auto" | "open" | "closed";

interface ConfigsDashboardProps {
  initialConfigs: ParkingConfigsSnapshot;
  initialParking: ParkingOverviewSnapshot;
  adminEmail: string;
  wsUrl?: string;
}

export function ConfigsDashboard({
  initialConfigs,
  initialParking,
  adminEmail,
  wsUrl: serverWsUrl,
}: ConfigsDashboardProps) {
  const wsUrl = serverWsUrl || process.env.NEXT_PUBLIC_PARKING_WS_URL;

  const [configs, setConfigs] =
    useState<ParkingConfigsSnapshot>(initialConfigs);
  const configsRef = useRef<ParkingConfigsSnapshot>(initialConfigs);
  const [focusLayer, setFocusLayer] = useState<ConfigFocusLayer>("all");
  const [selectedBayId, setSelectedBayId] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<
    "idle" | "syncing" | "synced" | "error"
  >("synced");
  const [syncError, setSyncError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);
  const isLocalSaveInFlightRef = useRef(false);

  const handleStreamEvent = useCallback((event: ParkingWebSocketEvent) => {
    if (isLocalSaveInFlightRef.current) {
      return;
    }

    if (event.type === "lighting_status" && event.payload.length > 0) {
      const liveById = new Map(event.payload.map((item) => [item.id, item]));
      const liveGlobalMode = event.payload[0]?.mode;
      const liveUpdatedAt = event.payload[0]?.updatedAt;
      const current = configsRef.current;
      const next: ParkingConfigsSnapshot = {
        ...current,
        updatedAt: liveUpdatedAt ?? current.updatedAt,
        lighting: {
          ...current.lighting,
          globalMode: liveGlobalMode ?? current.lighting.globalMode,
          lights: current.lighting.lights.map((light) => {
            const live = liveById.get(light.id);
            if (!live) {
              return light;
            }
            return {
              ...light,
              isOn: live.isOn,
              mode: live.mode,
            };
          }),
        },
      };
      configsRef.current = next;
      setConfigs(next);
      return;
    }

    if (event.type === "barrier_status") {
      const current = configsRef.current;
      const next: ParkingConfigsSnapshot = {
        ...current,
        updatedAt: event.payload.updatedAt ?? current.updatedAt,
        barrier: {
          ...current.barrier,
          state: event.payload.state,
          mode: event.payload.mode,
          lastOperatedAt:
            event.payload.updatedAt ?? current.barrier.lastOperatedAt,
        },
      };
      configsRef.current = next;
      setConfigs(next);
      return;
    }

    if (event.type === "snapshot") {
      const current = configsRef.current;
      const liveById = new Map(
        event.payload.lights.map((item) => [item.id, item]),
      );
      const liveGlobalMode = event.payload.lights[0]?.mode;
      const next: ParkingConfigsSnapshot = {
        ...current,
        updatedAt: event.payload.updatedAt,
        lighting: {
          ...current.lighting,
          globalMode: liveGlobalMode ?? current.lighting.globalMode,
          lights: current.lighting.lights.map((light) => {
            const live = liveById.get(light.id);
            if (!live) {
              return light;
            }
            return {
              ...light,
              isOn: live.isOn,
              mode: live.mode,
            };
          }),
        },
        barrier: event.payload.barrier
          ? {
              ...current.barrier,
              state: event.payload.barrier.state,
              mode: event.payload.barrier.mode,
              lastOperatedAt:
                event.payload.barrier.updatedAt ??
                current.barrier.lastOperatedAt,
            }
          : current.barrier,
      };
      configsRef.current = next;
      setConfigs(next);
    }
  }, []);

  const { snapshot: parking, streamStatus } = useParkingStream({
    initialSnapshot: initialParking,
    wsUrl,
    onEvent: handleStreamEvent,
  });
  const isMockStream = streamStatus === "mock";

  const slotById = useMemo(() => {
    const map: Record<string, ParkingSlot> = {};
    for (const slot of parking.slots) {
      map[slot.id] = slot;
    }
    return map;
  }, [parking.slots]);

  const selectedBay = useMemo(
    () => configs.bays.find((bay) => bay.id === selectedBayId) ?? null,
    [configs.bays, selectedBayId],
  );

  const applyRealtimeUpdate = useCallback(
    (
      updater: (prev: ParkingConfigsSnapshot) => ParkingConfigsSnapshot,
    ) => {
      setSyncState("syncing");
      setSyncError(null);
      isLocalSaveInFlightRef.current = true;
      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;

      const next = updater(configsRef.current);
      configsRef.current = next;
      setConfigs(next);

      void saveAdminConfigs(next)
        .then((persisted) => {
          if (requestSeqRef.current !== seq) {
            return;
          }
          isLocalSaveInFlightRef.current = false;
          const synced: ParkingConfigsSnapshot = {
            ...configsRef.current,
            updatedAt: persisted.updatedAt,
            dataSource: persisted.dataSource,
          };
          configsRef.current = synced;
          setConfigs(synced);
          setSyncState("synced");
        })
        .catch((error: unknown) => {
          if (requestSeqRef.current !== seq) {
            return;
          }
          isLocalSaveInFlightRef.current = false;
          setSyncError(
            error instanceof Error
              ? error.message
              : "Failed to save configuration",
          );
          setSyncState("error");
        });
    },
    [],
  );

  const handleBarrierCommand = useCallback(
    (command: BarrierCommandChoice) => {
      const nowIso = new Date().toISOString();
      applyRealtimeUpdate((prev) => ({
        ...prev,
        barrier:
          command === "auto"
            ? {
                ...prev.barrier,
                mode: "auto",
                lastOperatedAt: nowIso,
              }
            : {
                ...prev.barrier,
                state: command,
                mode: "manual",
                lastOperatedAt: nowIso,
              },
      }));
    },
    [applyRealtimeUpdate],
  );

  const handleToggleMapLight = useCallback(
    (_lightId: string, nextState: boolean) => {
      applyRealtimeUpdate((prev) => ({
        ...prev,
        lighting: {
          ...prev.lighting,
          globalMode: "manual",
          lights: prev.lighting.lights.map((light) => ({
            ...light,
            mode: "manual",
            isOn: nextState,
          })),
        },
      }));
    },
    [applyRealtimeUpdate],
  );

  const handleUpdateSingleBay = useCallback(
    (bayId: string, patch: Partial<ManagedBayConfig>) => {
      applyRealtimeUpdate((prev) => ({
        ...prev,
        bays: prev.bays.map((bay) =>
          bay.id === bayId ? { ...bay, ...patch } : bay,
        ),
      }));
    },
    [applyRealtimeUpdate],
  );

  const isGateOpen = configs.barrier.state === "open";
  const activeGateChoice: BarrierCommandChoice =
    configs.barrier.mode === "auto" ? "auto" : configs.barrier.state;
  const activeLightsCount = configs.lighting.lights.filter((l) => l.isOn).length;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
      {/* Header matching /parking with live auto-apply indicator */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-semibold tracking-tight">Configs</h1>
          <p className="text-sm text-muted-foreground">
            Real-time bay sensor thresholds, lighting control, and manual
            barrier gate ·{" "}
            <span className="font-medium text-foreground">{adminEmail}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isMockStream && (
            <Badge variant="outline" className="gap-1.5">
              <span
                aria-hidden="true"
                className={cn(
                  "size-2 rounded-full",
                  streamDotStyles[streamStatus],
                )}
              />
              {STREAM_STATUS_LABEL[streamStatus]}
            </Badge>
          )}
          <Badge
            variant="outline"
            role="status"
            title={syncError ?? undefined}
            className={cn(
              "gap-1.5 tabular-nums",
              syncState === "synced" &&
                "border-transparent bg-status-available-muted text-status-available",
              syncState === "error" &&
                "border-transparent bg-status-occupied-muted text-status-occupied",
            )}
          >
            {syncState === "syncing" ? (
              <>
                <Loader2 aria-hidden="true" className="size-3 animate-spin" />
                Applying live…
              </>
            ) : syncState === "error" ? (
              <>
                <AlertCircle aria-hidden="true" className="size-3" />
                {syncError ?? "Sync failed"}
              </>
            ) : (
              <>
                <CheckCircle2 aria-hidden="true" className="size-3" />
                Auto-applied · {formatTelemetryTime(configs.updatedAt)}
              </>
            )}
          </Badge>
        </div>
      </div>

      {/* Same horizontal Fire Safety, Queue & Environment Telemetry strip as /parking */}
      <ParkingSummary
        environment={parking.environment}
        entranceQueue={parking.entranceQueue}
        flameAlert={parking.flameAlert}
      />

      {/* Easy-access Quick Barrier Control Bar (Auto / Open / Close) */}
      <Card size="sm">
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors",
                isGateOpen
                  ? "bg-status-available-muted text-status-available"
                  : "bg-status-occupied-muted text-status-occupied",
              )}
            >
              {isGateOpen ? (
                <DoorOpen className="size-5" />
              ) : (
                <DoorClosed className="size-5" />
              )}
            </span>

            <div className="flex flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">Barrier Gate</span>
                <Badge
                  variant="outline"
                  className={cn(
                    "border-transparent",
                    isGateOpen
                      ? "bg-status-available-muted text-status-available"
                      : "bg-status-occupied-muted text-status-occupied",
                  )}
                >
                  {isGateOpen ? "Open" : "Closed"}
                </Badge>
                <Badge variant="secondary" className="text-[11px]">
                  {configs.barrier.mode === "auto" ? "Auto" : "Manual"}
                </Badge>
              </div>
              <span className="text-xs text-muted-foreground">
                {configs.barrier.mode === "auto"
                  ? "Automatic gate operation"
                  : "Manual override"}{" "}
                · {activeLightsCount} of {configs.lighting.lights.length} bay
                lights on
              </span>
            </div>
          </div>

          <div
            role="group"
            aria-label="Barrier gate control"
            className="flex flex-wrap items-center gap-2"
          >
            <Button
              type="button"
              size="default"
              variant={activeGateChoice === "auto" ? "default" : "outline"}
              aria-pressed={activeGateChoice === "auto"}
              onClick={() => handleBarrierCommand("auto")}
              className={cn(
                activeGateChoice === "auto" &&
                  "bg-status-warning text-status-warning-foreground hover:bg-status-warning/90",
              )}
            >
              <Sparkles aria-hidden="true" data-icon="inline-start" />
              Auto
            </Button>
            <Button
              type="button"
              size="default"
              variant={activeGateChoice === "open" ? "default" : "outline"}
              aria-pressed={activeGateChoice === "open"}
              onClick={() => handleBarrierCommand("open")}
              className={cn(
                activeGateChoice === "open" &&
                  "bg-status-available text-status-available-foreground hover:bg-status-available/90",
              )}
            >
              <DoorOpen aria-hidden="true" data-icon="inline-start" />
              Open Gate
            </Button>
            <Button
              type="button"
              size="default"
              variant={activeGateChoice === "closed" ? "default" : "outline"}
              aria-pressed={activeGateChoice === "closed"}
              onClick={() => handleBarrierCommand("closed")}
              className={cn(
                activeGateChoice === "closed" &&
                  "bg-status-occupied text-status-occupied-foreground hover:bg-status-occupied/90",
              )}
            >
              <DoorClosed aria-hidden="true" data-icon="inline-start" />
              Close Gate
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Interactive Config Map + Layer Focus Tabs */}
      <section aria-label="Interactive configuration map" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight">Parking Map</h2>

          <Tabs
            value={focusLayer}
            onValueChange={(nextValue) => {
              if (
                nextValue === "all" ||
                nextValue === "sensors" ||
                nextValue === "lighting" ||
                nextValue === "gate" ||
                nextValue === "bays"
              ) {
                setFocusLayer(nextValue);
              }
            }}
          >
            <TabsList aria-label="Highlight configuration layer">
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="sensors">
                <Radar aria-hidden="true" className="size-3.5" />
                Sensors ({configs.bays.length})
              </TabsTrigger>
              <TabsTrigger value="lighting">
                <Lightbulb aria-hidden="true" className="size-3.5" />
                Lighting ({activeLightsCount}/{configs.lighting.lights.length})
              </TabsTrigger>
              <TabsTrigger value="gate">
                <DoorOpen aria-hidden="true" className="size-3.5" />
                Gate
              </TabsTrigger>
              <TabsTrigger value="bays">
                <Cpu aria-hidden="true" className="size-3.5" />
                Bays &amp; Devices
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <ConfigsLotMap
          bays={configs.bays}
          slotById={slotById}
          sensors={configs.sensors}
          lights={configs.lighting.lights}
          barrier={configs.barrier}
          focusLayer={focusLayer}
          selectedBayId={selectedBayId}
          onSelectBay={(bay) => setSelectedBayId(bay.id)}
          onToggleLight={handleToggleMapLight}
          onBarrierCommand={handleBarrierCommand}
        />
      </section>

      {/* Contextual Real-Time Controls synced with Map Focus Layer */}
      {focusLayer === "all" && (
        <div className="flex flex-col gap-6">
          <SensorThresholdsCard
            value={configs.sensors}
            onChange={(sensors) =>
              applyRealtimeUpdate((prev) => ({ ...prev, sensors }))
            }
          />
          <LightingConfigsCard
            value={configs.lighting}
            onChange={(lighting) =>
              applyRealtimeUpdate((prev) => ({ ...prev, lighting }))
            }
          />
          <BarrierGateCard
            value={configs.barrier}
            onChange={(barrier) =>
              applyRealtimeUpdate((prev) => ({ ...prev, barrier }))
            }
            onCommand={handleBarrierCommand}
          />
        </div>
      )}

      {focusLayer === "sensors" && (
        <SensorThresholdsCard
          value={configs.sensors}
          onChange={(sensors) =>
            applyRealtimeUpdate((prev) => ({ ...prev, sensors }))
          }
        />
      )}

      {focusLayer === "lighting" && (
        <LightingConfigsCard
          value={configs.lighting}
          onChange={(lighting) =>
            applyRealtimeUpdate((prev) => ({ ...prev, lighting }))
          }
        />
      )}

      {focusLayer === "gate" && (
        <BarrierGateCard
          value={configs.barrier}
          onChange={(barrier) =>
            applyRealtimeUpdate((prev) => ({ ...prev, barrier }))
          }
          onCommand={handleBarrierCommand}
        />
      )}

      {focusLayer === "bays" && (
        <BaysDevicesSection
          bays={configs.bays}
          gateways={configs.gateways}
          onBaysChange={(bays) =>
            applyRealtimeUpdate((prev) => ({ ...prev, bays }))
          }
        />
      )}

      <BayConfigSheet
        bay={selectedBay}
        liveSlot={selectedBay ? (slotById[selectedBay.id] ?? null) : null}
        sensors={configs.sensors}
        onUpdateBay={handleUpdateSingleBay}
        onFocusSensors={() => setFocusLayer("sensors")}
        onClose={() => setSelectedBayId(null)}
      />
    </main>
  );
}
