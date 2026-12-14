#include "send_policy.h"

bool shouldSendSummary(const SendSettings &settings, uint16_t vibrationMilliG,
                       int16_t loudnessDeciDbfs, bool hasSent, uint32_t msSinceLastSend) {
  if (!hasSent) return true;
  if (vibrationMilliG >= settings.vibrationGateMilliG) return true;
  if (loudnessDeciDbfs >= settings.loudnessGateDeciDbfs) return true;
  return msSinceLastSend >= settings.heartbeatMs;
}
