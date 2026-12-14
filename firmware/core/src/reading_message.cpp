#include "reading_message.h"

#include <cstring>

#include "sha256.h"

namespace {

void writeUint32(uint8_t *bytes, uint32_t value) {
  bytes[0] = uint8_t(value >> 24);
  bytes[1] = uint8_t(value >> 16);
  bytes[2] = uint8_t(value >> 8);
  bytes[3] = uint8_t(value);
}

void writeUint16(uint8_t *bytes, uint16_t value) {
  bytes[0] = uint8_t(value >> 8);
  bytes[1] = uint8_t(value);
}

uint32_t readUint32(const uint8_t *bytes) {
  return (uint32_t(bytes[0]) << 24) | (uint32_t(bytes[1]) << 16) | (uint32_t(bytes[2]) << 8) |
         uint32_t(bytes[3]);
}

uint16_t readUint16(const uint8_t *bytes) { return uint16_t((bytes[0] << 8) | bytes[1]); }

bool isSensorIdCharacter(char character) {
  return (character >= 'a' && character <= 'z') || (character >= '0' && character <= '9') ||
         character == '-';
}

void signPacket(const uint8_t *key, size_t keyLength, const uint8_t *packet, size_t length,
                uint8_t tag[READING_TAG_BYTES]) {
  uint8_t digest[SHA256_DIGEST_BYTES];
  computeHmacSha256(key, keyLength, packet, length, digest);
  memcpy(tag, digest, READING_TAG_BYTES);
}

}  // namespace

bool isSensorIdValid(const char *sensorId) {
  size_t length = strnlen(sensorId, MAX_SENSOR_ID_LENGTH + 1);
  if (length == 0 || length > MAX_SENSOR_ID_LENGTH) return false;
  for (size_t index = 0; index < length; index++) {
    if (!isSensorIdCharacter(sensorId[index])) return false;
  }
  return true;
}

size_t packReadingMessage(const ReadingMessage &message, const uint8_t *key, size_t keyLength,
                          uint8_t *packet, size_t capacity) {
  if (!isSensorIdValid(message.sensorId)) return 0;
  size_t idLength = strlen(message.sensorId);
  size_t length = 2 + idLength + READING_FIELD_BYTES + READING_TAG_BYTES;
  if (length > capacity) return 0;
  packet[0] = READING_MESSAGE_VERSION;
  packet[1] = uint8_t(idLength);
  memcpy(packet + 2, message.sensorId, idLength);
  uint8_t *fields = packet + 2 + idLength;
  writeUint32(fields, message.bootCount);
  writeUint32(fields + 4, message.sequence);
  writeUint16(fields + 8, message.vibrationMilliG);
  writeUint16(fields + 10, uint16_t(message.loudnessDeciDbfs));
  writeUint32(fields + 12, message.lightDeciLux);
  writeUint16(fields + 16, message.batteryMillivolts);
  uint8_t *sound = fields + 18;
  memcpy(sound, message.sound.bandMeans, SOUND_BAND_COUNT);
  memcpy(sound + SOUND_BAND_COUNT, message.sound.bandPeaks, SOUND_BAND_COUNT);
  memcpy(sound + 2 * SOUND_BAND_COUNT, message.sound.bandSpreads, SOUND_BAND_COUNT);
  writeUint16(sound + 3 * SOUND_BAND_COUNT, message.sound.toneHz);
  sound[3 * SOUND_BAND_COUNT + 2] = uint8_t(message.stage);
  signPacket(key, keyLength, packet, length - READING_TAG_BYTES, packet + length - READING_TAG_BYTES);
  return length;
}

UnpackResult unpackReadingMessage(const uint8_t *packet, size_t length, const uint8_t *key,
                                  size_t keyLength, ReadingMessage &message) {
  if (length < 2) return UnpackResult::WrongLength;
  if (packet[0] != READING_MESSAGE_VERSION) return UnpackResult::WrongVersion;
  size_t idLength = packet[1];
  if (idLength == 0 || idLength > MAX_SENSOR_ID_LENGTH) return UnpackResult::BadSensorId;
  if (length != 2 + idLength + READING_FIELD_BYTES + READING_TAG_BYTES) return UnpackResult::WrongLength;
  uint8_t expectedTag[READING_TAG_BYTES];
  signPacket(key, keyLength, packet, length - READING_TAG_BYTES, expectedTag);
  if (!areBytesEqual(expectedTag, packet + length - READING_TAG_BYTES, READING_TAG_BYTES)) {
    return UnpackResult::WrongTag;
  }
  ReadingMessage unpacked = {};
  memcpy(unpacked.sensorId, packet + 2, idLength);
  if (!isSensorIdValid(unpacked.sensorId)) return UnpackResult::BadSensorId;
  const uint8_t *fields = packet + 2 + idLength;
  unpacked.bootCount = readUint32(fields);
  unpacked.sequence = readUint32(fields + 4);
  unpacked.vibrationMilliG = readUint16(fields + 8);
  unpacked.loudnessDeciDbfs = int16_t(readUint16(fields + 10));
  unpacked.lightDeciLux = readUint32(fields + 12);
  unpacked.batteryMillivolts = readUint16(fields + 16);
  const uint8_t *sound = fields + 18;
  memcpy(unpacked.sound.bandMeans, sound, SOUND_BAND_COUNT);
  memcpy(unpacked.sound.bandPeaks, sound + SOUND_BAND_COUNT, SOUND_BAND_COUNT);
  memcpy(unpacked.sound.bandSpreads, sound + 2 * SOUND_BAND_COUNT, SOUND_BAND_COUNT);
  unpacked.sound.toneHz = readUint16(sound + 3 * SOUND_BAND_COUNT);
  uint8_t stage = sound[3 * SOUND_BAND_COUNT + 2];
  if (stage > uint8_t(MachineStage::Spinning)) return UnpackResult::BadStage;
  unpacked.stage = MachineStage(stage);
  message = unpacked;
  return UnpackResult::Ok;
}

bool isCounterNewer(uint32_t lastBootCount, uint32_t lastSequence, const ReadingMessage &message) {
  if (message.bootCount != lastBootCount) return message.bootCount > lastBootCount;
  return message.sequence > lastSequence;
}

const char *describeUnpackResult(UnpackResult result) {
  switch (result) {
    case UnpackResult::Ok:
      return "ok";
    case UnpackResult::WrongLength:
      return "wrong length, so not a reading";
    case UnpackResult::WrongVersion:
      return "another packet version; flash the sensor and bridge from the same commit";
    case UnpackResult::BadSensorId:
      return "the sensor id isn't valid";
    case UnpackResult::WrongTag:
      return "not signed with LORA_KEY; both config.h files need the same key";
    case UnpackResult::BadStage:
      return "an unknown stage; flash the sensor and bridge from the same commit";
  }
  return "unknown";
}
