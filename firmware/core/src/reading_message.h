// The one packet the sensor sends over LoRa. Its fields are everything that ever leaves the
// sensor's chip: the sensor's id, a counter, the vibration, loudness, sound band, light and
// battery summaries, and the sensor's guess at the washer's stage. There is no field for anything
// else, so nothing else can be sent.
#pragma once

#include <cstddef>
#include <cstdint>

#include "sound_bands.h"
#include "stage_guess.h"

constexpr uint8_t READING_MESSAGE_VERSION = 2;
// Short, so the longest packet stays under the airtime limit (airtime.h).
constexpr size_t MAX_SENSOR_ID_LENGTH = 10;
constexpr size_t READING_TAG_BYTES = 8;
constexpr size_t READING_FIELD_BYTES = 18 + 3 * SOUND_BAND_COUNT + 2 + 1;
constexpr size_t MAX_READING_MESSAGE_BYTES =
    2 + MAX_SENSOR_ID_LENGTH + READING_FIELD_BYTES + READING_TAG_BYTES;

struct ReadingMessage {
  char sensorId[MAX_SENSOR_ID_LENGTH + 1];  // Lowercase letters, digits and dashes.
  uint32_t bootCount;   // Goes up each time the sensor starts, so counters never repeat.
  uint32_t sequence;    // Goes up with each packet since the sensor started.
  uint16_t vibrationMilliG;
  int16_t loudnessDeciDbfs;  // Tenths of a dBFS, so -38.5 dBFS is -385.
  uint32_t lightDeciLux;     // Tenths of a lux.
  uint16_t batteryMillivolts;
  SoundSummary sound;
  MachineStage stage;
};

enum class UnpackResult { Ok, WrongLength, WrongVersion, BadSensorId, WrongTag, BadStage };

// Writes the packet, signed with the shared key, and returns its length, or 0 when the sensor id
// isn't valid or the packet doesn't fit.
size_t packReadingMessage(const ReadingMessage &message, const uint8_t *key, size_t keyLength,
                          uint8_t *packet, size_t capacity);

// Reads a packet and checks its signature. `message` is filled only when the result is Ok.
UnpackResult unpackReadingMessage(const uint8_t *packet, size_t length, const uint8_t *key,
                                  size_t keyLength, ReadingMessage &message);

// Says in plain words why a packet was refused, and what to check.
const char *describeUnpackResult(UnpackResult result);

bool isSensorIdValid(const char *sensorId);

// Whether a packet's counter comes after the last one the bridge took from that sensor, so a
// recorded packet played back later is refused.
bool isCounterNewer(uint32_t lastBootCount, uint32_t lastSequence, const ReadingMessage &message);
