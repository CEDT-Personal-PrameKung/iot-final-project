"use client";

import { Power, PowerOff, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { LightingAutomationConfigs } from "@/types/configs";

type LightingCommandChoice = "auto" | "on" | "off";

interface LightingConfigsCardProps {
  value: LightingAutomationConfigs;
  onChange: (next: LightingAutomationConfigs) => void;
}

function resolveLightingChoice(
  config: LightingAutomationConfigs,
): LightingCommandChoice {
  if (config.globalMode === "auto") {
    return "auto";
  }
  return config.lights.some((light) => light.isOn) ? "on" : "off";
}

export function LightingConfigsCard({
  value,
  onChange,
}: LightingConfigsCardProps) {
  const activeChoice = resolveLightingChoice(value);

  const handleSelectChoice = (choice: LightingCommandChoice) => {
    if (choice === "auto") {
      onChange({
        ...value,
        globalMode: "auto",
        lights: value.lights.map((light) => ({ ...light, mode: "auto" })),
      });
      return;
    }

    const nextIsOn = choice === "on";
    onChange({
      ...value,
      globalMode: "manual",
      lights: value.lights.map((light) => ({
        ...light,
        mode: "manual",
        isOn: nextIsOn,
      })),
    });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>Parking Lighting</CardTitle>
            <CardDescription>
              Shared Auto (LDR), On, and Off control for all parking bay lights
            </CardDescription>
          </div>
          <Badge variant="outline" className="font-mono text-xs">
            YD-ESP32-23 · LDR / ADC
          </Badge>
        </div>
      </CardHeader>

      <CardContent>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-medium">Lighting Control</span>
            <span className="text-xs text-muted-foreground">
              Send Auto (LDR), On, or Off to all three bay lights together.
            </span>
          </div>

          <div
            role="group"
            aria-label="Parking lighting control"
            className="inline-flex items-center gap-1.5"
          >
            <Button
              type="button"
              variant={activeChoice === "auto" ? "default" : "outline"}
              aria-pressed={activeChoice === "auto"}
              onClick={() => handleSelectChoice("auto")}
              className={cn(
                activeChoice === "auto" &&
                  "bg-status-available text-status-available-foreground hover:bg-status-available/90",
              )}
            >
              <Sparkles aria-hidden="true" data-icon="inline-start" />
              Auto
            </Button>
            <Button
              type="button"
              variant={activeChoice === "on" ? "default" : "outline"}
              aria-pressed={activeChoice === "on"}
              onClick={() => handleSelectChoice("on")}
              className={cn(
                activeChoice === "on" &&
                  "bg-status-warning text-status-warning-foreground hover:bg-status-warning/90",
              )}
            >
              <Power aria-hidden="true" data-icon="inline-start" />
              On
            </Button>
            <Button
              type="button"
              variant={activeChoice === "off" ? "default" : "outline"}
              aria-pressed={activeChoice === "off"}
              onClick={() => handleSelectChoice("off")}
              className={cn(
                activeChoice === "off" &&
                  "bg-status-occupied text-status-occupied-foreground hover:bg-status-occupied/90",
              )}
            >
              <PowerOff aria-hidden="true" data-icon="inline-start" />
              Off
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
