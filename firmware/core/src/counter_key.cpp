#include "counter_key.h"

#include <cstdint>

void writeCounterKey(const char *sensorId, char prefix, char key[COUNTER_KEY_BYTES]) {
  static const char DIGITS[] = "0123456789abcdef";
  uint32_t hash = 2166136261u;
  for (const char *character = sensorId; *character != '\0'; character++) {
    hash ^= uint8_t(*character);
    hash *= 16777619u;
  }
  key[0] = prefix;
  for (int index = 0; index < 8; index++) {
    key[1 + index] = DIGITS[(hash >> (28 - 4 * index)) & 15];
  }
  key[9] = '\0';
}
