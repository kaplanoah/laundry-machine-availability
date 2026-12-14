// When the sensor sends a summary: whenever the machine is moving or loud enough that the Worker
// might count it, and otherwise a heartbeat so the Worker can tell a quiet machine from a dead
// sensor.
#pragma once

#include <cstdint>

struct SendSettings {
  // Both gates sit below the Worker's own thresholds (20 mg and -45 dBFS in
  // worker/src/detection-settings.js), so nothing the Worker would count is left unsent.
  uint16_t vibrationGateMilliG;
  int16_t loudnessGateDeciDbfs;
  uint32_t heartbeatMs;
};

constexpr SendSettings SEND_SETTINGS = {10, -500, 15u * 60u * 1000u};

// Whether to send this window's summary. `msSinceLastSend` is ignored before the first send.
bool shouldSendSummary(const SendSettings &settings, uint16_t vibrationMilliG,
                       int16_t loudnessDeciDbfs, bool hasSent, uint32_t msSinceLastSend);
