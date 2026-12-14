#include "reading_json.h"

#include <cstdio>

size_t writeReadingJson(const ReadingMessage &message, char *json, size_t capacity) {
  // The sensor id is checked to hold only letters, digits and dashes, so it needs no escaping.
  if (!isSensorIdValid(message.sensorId)) return 0;
  int length = snprintf(json, capacity,
                        "{\"sensor\":\"%s\",\"vibration\":%u,\"loudness\":%.1f,\"light\":%.1f,"
                        "\"battery\":%.3f}",
                        message.sensorId, unsigned(message.vibrationMilliG),
                        message.loudnessDeciDbfs / 10.0, message.lightDeciLux / 10.0,
                        message.batteryMillivolts / 1000.0);
  if (length < 0 || size_t(length) >= capacity) return 0;
  return size_t(length);
}
