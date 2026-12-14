// The one packet the sensor sends over LoRa. Its fields are everything that ever leaves the
// sensor's chip: the sensor's id, a counter, and the vibration, loudness, light and battery
// summaries. There is no field for anything else, so nothing else can be sent.
#pragma once

#include <cstddef>
#include <cstdint>

constexpr uint8_t READING_MESSAGE_VERSION = 1;
constexpr size_t MAX_SENSOR_ID_LENGTH = 16;
constexpr size_t READING_TAG_BYTES = 8;
constexpr size_t MAX_READING_MESSAGE_BYTES = 2 + MAX_SENSOR_ID_LENGTH + 18 + READING_TAG_BYTES;

struct ReadingMessage {
  char sensorId[MAX_SENSOR_ID_LENGTH + 1];  // Lowercase letters, digits and dashes.
  uint32_t bootCount;   // Goes up each time the sensor starts, so counters never repeat.
  uint32_t sequence;    // Goes up with each packet since the sensor started.
  uint16_t vibrationMilliG;
  int16_t loudnessDeciDbfs;  // Tenths of a dBFS, so -38.5 dBFS is -385.
  uint32_t lightDeciLux;     // Tenths of a lux.
  uint16_t batteryMillivolts;
};

enum class UnpackResult { Ok, WrongLength, WrongVersion, BadSensorId, WrongTag };

// Writes the packet, signed with the shared key, and returns its length, or 0 when the sensor id
// isn't valid or the packet doesn't fit.
size_t packReadingMessage(const ReadingMessage &message, const uint8_t *key, size_t keyLength,
                          uint8_t *packet, size_t capacity);

// Reads a packet and checks its signature. `message` is filled only when the result is Ok.
UnpackResult unpackReadingMessage(const uint8_t *packet, size_t length, const uint8_t *key,
                                  size_t keyLength, ReadingMessage &message);

bool isSensorIdValid(const char *sensorId);

// Whether a packet's counter comes after the last one the bridge took from that sensor, so a
// recorded packet played back later is refused.
bool isCounterNewer(uint32_t lastBootCount, uint32_t lastSequence, const ReadingMessage &message);
