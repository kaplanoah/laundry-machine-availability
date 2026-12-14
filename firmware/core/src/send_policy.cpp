#include "send_policy.h"

bool isActiveSummary(const SendSettings &settings, uint16_t vibrationMilliG,
                     int16_t loudnessDeciDbfs) {
  return vibrationMilliG >= settings.vibrationGateMilliG ||
         loudnessDeciDbfs >= settings.loudnessGateDeciDbfs;
}

bool shouldSendSummary(const SendSettings &settings, uint16_t vibrationMilliG,
                       int16_t loudnessDeciDbfs, bool hasSent, uint32_t msSinceLastSend,
                       uint32_t msSinceActive) {
  return !hasSent || isActiveSummary(settings, vibrationMilliG, loudnessDeciDbfs) ||
         msSinceActive <= settings.quietTailMs || msSinceLastSend >= settings.heartbeatMs;
}
