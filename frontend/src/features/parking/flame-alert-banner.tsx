"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, DoorOpen, Flame, ShieldAlert } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatTelemetryTime } from "@/features/parking/formatters";
import type { FlameAlert } from "@/types/parking";

const BASE_RECONNECT_DELAY_MS = 1_500;
const MAX_RECONNECT_DELAY_MS = 30_000;

function parseFlameSocketMessage(raw: string): FlameAlert | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("type" in parsed) ||
      !("payload" in parsed) ||
      typeof parsed.payload !== "object" ||
      parsed.payload === null
    ) {
      return null;
    }

    if (parsed.type === "flame_alert") {
      const payload = parsed.payload as Partial<FlameAlert>;
      if (typeof payload.detected === "boolean") {
        return {
          detected: payload.detected,
          deviceId: payload.deviceId ?? null,
          rawValue:
            typeof payload.rawValue === "number" ? payload.rawValue : null,
          timestamp:
            typeof payload.timestamp === "string" ? payload.timestamp : null,
        };
      }
    }

    if (
      parsed.type === "snapshot" &&
      "flameAlert" in parsed.payload &&
      typeof parsed.payload.flameAlert === "object" &&
      parsed.payload.flameAlert !== null
    ) {
      const alert = parsed.payload.flameAlert as Partial<FlameAlert>;
      if (typeof alert.detected === "boolean") {
        return {
          detected: alert.detected,
          deviceId: alert.deviceId ?? null,
          rawValue: typeof alert.rawValue === "number" ? alert.rawValue : null,
          timestamp:
            typeof alert.timestamp === "string" ? alert.timestamp : null,
        };
      }
    }

    return null;
  } catch {
    return null;
  }
}

interface FlameAlertBannerProps {
  initialAlert: FlameAlert;
  wsUrl?: string;
  isAdmin: boolean;
}

export function FlameAlertBanner({
  initialAlert,
  wsUrl: serverWsUrl,
  isAdmin,
}: FlameAlertBannerProps) {
  const wsUrl = serverWsUrl || process.env.NEXT_PUBLIC_PARKING_WS_URL;
  const [alert, setAlert] = useState<FlameAlert>(initialAlert);
  const reconnectAttemptsRef = useRef(0);

  useEffect(() => {
    if (!wsUrl) {
      return;
    }

    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let isDisposed = false;

    const connect = () => {
      if (isDisposed) {
        return;
      }

      socket = new WebSocket(wsUrl);

      socket.onopen = () => {
        reconnectAttemptsRef.current = 0;
      };

      socket.onmessage = (message) => {
        if (typeof message.data !== "string") {
          return;
        }
        const nextAlert = parseFlameSocketMessage(message.data);
        if (nextAlert) {
          setAlert(nextAlert);
        }
      };

      socket.onerror = () => {
        socket?.close();
      };

      socket.onclose = () => {
        if (isDisposed) {
          return;
        }
        reconnectAttemptsRef.current += 1;
        const delay = Math.min(
          BASE_RECONNECT_DELAY_MS * 2 ** (reconnectAttemptsRef.current - 1),
          MAX_RECONNECT_DELAY_MS,
        );
        reconnectTimer = setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      isDisposed = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
      }
      socket?.close();
    };
  }, [wsUrl]);

  if (!alert.detected) {
    return null;
  }

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="border-b border-status-occupied/40 bg-status-occupied text-status-occupied-foreground"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 flex size-9 shrink-0 animate-pulse items-center justify-center rounded-full bg-background/20"
          >
            <Flame className="size-5" />
          </span>

          <div className="flex flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 text-sm font-semibold tracking-tight uppercase">
                <AlertTriangle aria-hidden="true" className="size-4" />
                Fire Alert Detected
              </span>
              <Badge
                variant="outline"
                className="border-current/30 bg-background/15 text-[11px] text-current"
              >
                LIVE SENSOR
              </Badge>
              {alert.timestamp && (
                <span className="text-xs opacity-90 tabular-nums">
                  {formatTelemetryTime(alert.timestamp)}
                </span>
              )}
            </div>

            <p className="text-sm opacity-95">
              {isAdmin
                ? "Flame sensor triggered in the parking lot. Verify the area immediately and open the barrier gate for emergency evacuation."
                : "Fire detected in the parking area. Please evacuate immediately and keep the entrance clear."}
            </p>

            {(alert.deviceId || alert.rawValue !== null) && (
              <p className="font-mono text-xs opacity-85 tabular-nums">
                {alert.deviceId ? `Sensor: ${alert.deviceId}` : "Flame sensor"}
                {alert.rawValue !== null ? ` · Reading: ${alert.rawValue}` : ""}
              </p>
            )}
          </div>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              nativeButton={false}
              render={<Link href="/configs" />}
              size="sm"
              variant="secondary"
              className="gap-1.5"
            >
              <DoorOpen aria-hidden="true" data-icon="inline-start" />
              Barrier Control
            </Button>
            <Button
              nativeButton={false}
              render={<Link href="/reports" />}
              size="sm"
              variant="outline"
              className="gap-1.5 border-current/30 bg-background/10 text-current hover:bg-background/20 hover:text-current"
            >
              <ShieldAlert aria-hidden="true" data-icon="inline-start" />
              Activity Logs
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
