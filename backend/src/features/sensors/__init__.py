"""Sensor telemetry and processing."""

from src.features.sensors.entrance import (
    EntranceIrReading,
    EntranceQueuePayload,
    EntranceSensorPayload,
    ObstacleReading,
    QueueStatus,
)
from src.features.sensors.environment import (
    EnvironmentMeasurements,
    EnvironmentReading,
    record_environment_reading,
)
from src.features.sensors.flame import FlameSensorPayload

__all__ = [
    "EntranceIrReading",
    "EntranceQueuePayload",
    "EntranceSensorPayload",
    "EnvironmentMeasurements",
    "EnvironmentReading",
    "FlameSensorPayload",
    "ObstacleReading",
    "QueueStatus",
    "record_environment_reading",
]
