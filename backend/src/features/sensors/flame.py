"""Pydantic schema for the flame detection sensor MQTT payload (`parking/sensor/flame`)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated, Any

from pydantic import AwareDatetime, BaseModel, Field, FiniteFloat, StrictBool, model_validator

FLAME_TRUE_STATUSES = frozenset(
    {"FIRE", "FLAME", "FLAME_DETECTED", "DETECTED", "ALERT", "DANGER", "HIGH", "TRUE", "1"}
)
FLAME_FALSE_STATUSES = frozenset(
    {"NORMAL", "SAFE", "CLEAR", "NO_FLAME", "OK", "LOW", "FALSE", "0"}
)


class FlameSensorPayload(BaseModel):
    """Payload published on `parking/sensor/flame`.

    Canonical JSON format:
        {
          "device_id": "yd-esp32-flame",
          "timestamp": "2026-11-29T20:20:00+07:00",
          "detected": true,
          "raw_value": 120
        }

    Also accepts ESP32/RPi5 compatible aliases:
    - `flame_detected` or `flame` (bool) or `status` (`"FIRE"`/`"NORMAL"`) for `detected`
    - `timestamp_unix_s` (int) for `timestamp`
    - `analog_value` or `value` for `raw_value`
    """

    device_id: str = Field(default="flame-sensor-01", min_length=1, max_length=64)
    timestamp: AwareDatetime
    detected: StrictBool
    raw_value: Annotated[FiniteFloat, Field(ge=0)] | None = None

    @model_validator(mode="before")
    @classmethod
    def normalize_incoming_payload(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data

        normalized = dict(data)

        if "timestamp" not in normalized and "timestamp_unix_s" in normalized:
            raw_unix = normalized["timestamp_unix_s"]
            if isinstance(raw_unix, int) and not isinstance(raw_unix, bool) and 0 <= raw_unix <= 253402300799:
                normalized["timestamp"] = datetime.fromtimestamp(raw_unix, tz=UTC)

        if "detected" not in normalized:
            if "flame_detected" in normalized:
                normalized["detected"] = normalized["flame_detected"]
            elif "flame" in normalized:
                normalized["detected"] = normalized["flame"]
            elif isinstance(normalized.get("status"), str):
                status_upper = normalized["status"].strip().upper()
                if status_upper in FLAME_TRUE_STATUSES:
                    normalized["detected"] = True
                elif status_upper in FLAME_FALSE_STATUSES:
                    normalized["detected"] = False

        if "raw_value" not in normalized:
            if "analog_value" in normalized:
                normalized["raw_value"] = normalized["analog_value"]
            elif "value" in normalized:
                normalized["raw_value"] = normalized["value"]

        if isinstance(normalized.get("device_id"), str):
            stripped = normalized["device_id"].strip()
            normalized["device_id"] = stripped or "flame-sensor-01"

        return normalized

    @property
    def measured_at(self) -> datetime:
        return self.timestamp.astimezone(UTC)
