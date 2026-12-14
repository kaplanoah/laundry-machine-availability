// The bridge keeps each sensor's last counter in the ESP32's preferences, whose keys hold at most
// 15 characters, so a sensor id of up to 16 is turned into a short fixed-length key.
#pragma once

#include <cstddef>

constexpr size_t COUNTER_KEY_BYTES = 10;  // A prefix letter, 8 hex digits and the terminator.

// Writes a key like "b1a2b3c4d" from the prefix and an FNV-1a hash of the sensor id.
void writeCounterKey(const char *sensorId, char prefix, char key[COUNTER_KEY_BYTES]);
