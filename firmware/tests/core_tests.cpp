// Host tests for the firmware's core: everything the boards run that doesn't touch hardware.
// Build and run with `npm run test:firmware`.
#include <cmath>
#include <cstdio>
#include <cstring>
#include <string>

#include "../core/src/battery.h"
#include "../core/src/counter_key.h"
#include "../core/src/reading_json.h"
#include "../core/src/reading_message.h"
#include "../core/src/sha256.h"
#include "../core/src/send_policy.h"
#include "../core/src/summaries.h"

namespace {

int failures = 0;
int checks = 0;

void check(bool passed, const char *what, int line) {
  checks++;
  if (!passed) {
    failures++;
    printf("FAIL line %d: %s\n", line, what);
  }
}

#define CHECK(condition) check((condition), #condition, __LINE__)

std::string toHex(const uint8_t *bytes, size_t length) {
  static const char DIGITS[] = "0123456789abcdef";
  std::string hex;
  for (size_t index = 0; index < length; index++) {
    hex += DIGITS[bytes[index] >> 4];
    hex += DIGITS[bytes[index] & 15];
  }
  return hex;
}

std::string hashText(const char *text) {
  Sha256 hash;
  startSha256(hash);
  addToSha256(hash, reinterpret_cast<const uint8_t *>(text), strlen(text));
  uint8_t digest[SHA256_DIGEST_BYTES];
  finishSha256(hash, digest);
  return toHex(digest, SHA256_DIGEST_BYTES);
}

void testSha256MatchesNistVectors() {
  CHECK(hashText("") == "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  CHECK(hashText("abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  CHECK(hashText("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq") ==
        "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
  std::string million(1000000, 'a');
  CHECK(hashText(million.c_str()) ==
        "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0");
}

void testHmacMatchesRfc4231() {
  uint8_t digest[SHA256_DIGEST_BYTES];
  uint8_t key1[20];
  memset(key1, 0x0b, sizeof(key1));
  const char *message1 = "Hi There";
  computeHmacSha256(key1, sizeof(key1), reinterpret_cast<const uint8_t *>(message1),
                    strlen(message1), digest);
  CHECK(toHex(digest, SHA256_DIGEST_BYTES) ==
        "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7");
  // A key longer than a block is hashed first.
  uint8_t key6[131];
  memset(key6, 0xaa, sizeof(key6));
  const char *message6 = "Test Using Larger Than Block-Size Key - Hash Key First";
  computeHmacSha256(key6, sizeof(key6), reinterpret_cast<const uint8_t *>(message6),
                    strlen(message6), digest);
  CHECK(toHex(digest, SHA256_DIGEST_BYTES) ==
        "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54");
}

const uint8_t KEY[32] = {7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7,
                         7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7};

ReadingMessage createMessage() {
  ReadingMessage message = {};
  strcpy(message.sensorId, "washer");
  message.bootCount = 3;
  message.sequence = 41;
  message.vibrationMilliG = 425;
  message.loudnessDeciDbfs = -385;
  message.lightDeciLux = 1205;
  message.batteryMillivolts = 3912;
  return message;
}

void testPacketRoundTrips() {
  uint8_t packet[MAX_READING_MESSAGE_BYTES];
  ReadingMessage original = createMessage();
  size_t length = packReadingMessage(original, KEY, sizeof(KEY), packet, sizeof(packet));
  CHECK(length == 2 + 6 + 18 + READING_TAG_BYTES);
  ReadingMessage unpacked = {};
  CHECK(unpackReadingMessage(packet, length, KEY, sizeof(KEY), unpacked) == UnpackResult::Ok);
  CHECK(strcmp(unpacked.sensorId, "washer") == 0);
  CHECK(unpacked.bootCount == 3 && unpacked.sequence == 41);
  CHECK(unpacked.vibrationMilliG == 425 && unpacked.loudnessDeciDbfs == -385);
  CHECK(unpacked.lightDeciLux == 1205 && unpacked.batteryMillivolts == 3912);
}

void testPacketRefusesTamperingAndOtherKeys() {
  uint8_t packet[MAX_READING_MESSAGE_BYTES];
  ReadingMessage message = createMessage();
  size_t length = packReadingMessage(message, KEY, sizeof(KEY), packet, sizeof(packet));
  ReadingMessage unpacked = {};
  for (size_t index = 0; index < length; index++) {
    uint8_t changed[MAX_READING_MESSAGE_BYTES];
    memcpy(changed, packet, length);
    changed[index] ^= 1;
    CHECK(unpackReadingMessage(changed, length, KEY, sizeof(KEY), unpacked) != UnpackResult::Ok);
  }
  uint8_t otherKey[32];
  memset(otherKey, 8, sizeof(otherKey));
  CHECK(unpackReadingMessage(packet, length, otherKey, sizeof(otherKey), unpacked) ==
        UnpackResult::WrongTag);
  CHECK(unpackReadingMessage(packet, length - 1, KEY, sizeof(KEY), unpacked) ==
        UnpackResult::WrongLength);
  CHECK(unpackReadingMessage(packet, 1, KEY, sizeof(KEY), unpacked) == UnpackResult::WrongLength);
}

void testPacketRefusesBadSensorIds() {
  uint8_t packet[MAX_READING_MESSAGE_BYTES];
  ReadingMessage message = createMessage();
  for (const char *badId : {"", "Washer", "washer 1", "washer\"", "abcdefghijklmnopq"}) {
    memset(message.sensorId, 0, sizeof(message.sensorId));
    strncpy(message.sensorId, badId, MAX_SENSOR_ID_LENGTH);
    if (strlen(badId) > MAX_SENSOR_ID_LENGTH) {
      // A 17-character id fills the buffer with no terminator in reach of the length check.
      memcpy(message.sensorId, badId, MAX_SENSOR_ID_LENGTH + 1);
    }
    CHECK(packReadingMessage(message, KEY, sizeof(KEY), packet, sizeof(packet)) == 0);
  }
  CHECK(isSensorIdValid("w-1"));
  CHECK(isSensorIdValid("abcdefghijklmnop"));
}

void testPacketNeedsRoom() {
  uint8_t packet[MAX_READING_MESSAGE_BYTES];
  ReadingMessage message = createMessage();
  CHECK(packReadingMessage(message, KEY, sizeof(KEY), packet, 2 + 6 + 18 + 7) == 0);
}

void testCounterRefusesReplays() {
  ReadingMessage message = createMessage();  // Boot 3, sequence 41.
  CHECK(isCounterNewer(3, 40, message));
  CHECK(!isCounterNewer(3, 41, message));
  CHECK(!isCounterNewer(3, 42, message));
  CHECK(isCounterNewer(2, 900, message));
  CHECK(!isCounterNewer(4, 0, message));
}

void testVibrationLeavesOutGravityWhateverTheMounting() {
  RunningStatistics still;
  resetStatistics(still);
  for (int index = 0; index < 100; index++) addAccelerationSample(still, 0, 707.1f, 707.1f);
  CHECK(summarizeVibration(still) == 0);
  RunningStatistics shaking;
  resetStatistics(shaking);
  for (int index = 0; index < 100; index++) {
    addAccelerationSample(shaking, index % 2 == 0 ? 1050 : 950, 0, 0);
  }
  CHECK(summarizeVibration(shaking) == 50);
  RunningStatistics empty;
  resetStatistics(empty);
  CHECK(summarizeVibration(empty) == 0);
}

void testLoudnessIgnoresOffsetAndClamps() {
  LoudnessSums loudness;
  resetLoudness(loudness);
  int16_t silence[64];
  for (int16_t &sample : silence) sample = 1200;  // A DC offset alone is silence.
  addAudioSamples(loudness, silence, 64);
  CHECK(summarizeLoudness(loudness) == -1200);
  resetLoudness(loudness);
  int16_t square[64];
  for (int index = 0; index < 64; index++) square[index] = index % 2 == 0 ? 3277 : -3277;
  addAudioSamples(loudness, square, 64);
  // A square wave at a tenth of full scale is -20 dBFS.
  CHECK(std::abs(summarizeLoudness(loudness) - (-200)) <= 1);
  resetLoudness(loudness);
  CHECK(summarizeLoudness(loudness) == -1200);
  int16_t loudest[2] = {-32768, 32767};
  addAudioSamples(loudness, loudest, 2);
  CHECK(summarizeLoudness(loudness) <= 0 && summarizeLoudness(loudness) >= -1);
}

void testLightAveragesAndClamps() {
  RunningStatistics light;
  resetStatistics(light);
  addToStatistics(light, 100);
  addToStatistics(light, 141);
  CHECK(summarizeLight(light) == 1205);
  resetStatistics(light);
  addToStatistics(light, 500000);
  CHECK(summarizeLight(light) == 2000000);
}

void testJsonMatchesWhatTheWorkerTakes() {
  char json[160];
  ReadingMessage message = createMessage();
  size_t length = writeReadingJson(message, json, sizeof(json));
  CHECK(std::string(json, length) ==
        "{\"sensor\":\"washer\",\"vibration\":425,\"loudness\":-38.5,\"light\":120.5,"
        "\"battery\":3.912}");
  CHECK(writeReadingJson(message, json, 20) == 0);
}

void testSendPolicySendsActivityAndHeartbeats() {
  const SendSettings &settings = SEND_SETTINGS;
  CHECK(shouldSendSummary(settings, 0, -1200, false, 0));  // The first summary after starting.
  CHECK(!shouldSendSummary(settings, 9, -501, true, 60000));
  CHECK(shouldSendSummary(settings, 10, -1200, true, 30000));
  CHECK(shouldSendSummary(settings, 0, -500, true, 30000));
  CHECK(!shouldSendSummary(settings, 0, -1200, true, 15u * 60u * 1000u - 1));
  CHECK(shouldSendSummary(settings, 0, -1200, true, 15u * 60u * 1000u));
  // The gates stay below the Worker's: 20 mg and -45 dBFS.
  CHECK(settings.vibrationGateMilliG < 20 && settings.loudnessGateDeciDbfs < -450);
}

void testBatteryReadingConvertsToMillivolts() {
  CHECK(convertBatteryReadingToMillivolts(0) == 0);
  // 3.7 V through the divider reads about 2919 of 4096.
  CHECK(convertBatteryReadingToMillivolts(2919) == 3699);
  CHECK(convertBatteryReadingToMillivolts(4095) == 5189);
}

void testCounterKeyFitsPreferencesAndDiffersBySensor() {
  char washer[COUNTER_KEY_BYTES];
  char dryer[COUNTER_KEY_BYTES];
  writeCounterKey("washer", 'b', washer);
  writeCounterKey("dryer", 'b', dryer);
  CHECK(strlen(washer) == 9 && washer[0] == 'b');
  CHECK(strcmp(washer, dryer) != 0);
  char sequence[COUNTER_KEY_BYTES];
  writeCounterKey("washer", 's', sequence);
  CHECK(strcmp(washer + 1, sequence + 1) == 0 && sequence[0] == 's');
  char empty[COUNTER_KEY_BYTES];
  writeCounterKey("", 'b', empty);
  CHECK(strcmp(empty, "b811c9dc5") == 0);  // FNV-1a's offset basis: nothing hashed.
}

}  // namespace

int main() {
  testSha256MatchesNistVectors();
  testHmacMatchesRfc4231();
  testPacketRoundTrips();
  testPacketRefusesTamperingAndOtherKeys();
  testPacketRefusesBadSensorIds();
  testPacketNeedsRoom();
  testCounterRefusesReplays();
  testVibrationLeavesOutGravityWhateverTheMounting();
  testLoudnessIgnoresOffsetAndClamps();
  testLightAveragesAndClamps();
  testJsonMatchesWhatTheWorkerTakes();
  testSendPolicySendsActivityAndHeartbeats();
  testBatteryReadingConvertsToMillivolts();
  testCounterKeyFitsPreferencesAndDiffersBySensor();
  printf("%d of %d firmware checks passed\n", checks - failures, checks);
  return failures == 0 ? 0 : 1;
}
