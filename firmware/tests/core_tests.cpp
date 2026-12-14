// Host tests for the firmware's core: everything the boards run that doesn't touch hardware.
// Build and run with `npm run test:firmware`.
#include <cmath>
#include <cstdio>
#include <cstring>
#include <string>

#include "../core/src/airtime.h"
#include "../core/src/battery.h"
#include "../core/src/counter_key.h"
#include "../core/src/reading_json.h"
#include "../core/src/reading_message.h"
#include "../core/src/sha256.h"
#include "../core/src/send_policy.h"
#include "../core/src/sound_bands.h"
#include "../core/src/stage_guess.h"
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
  const uint8_t means[SOUND_BAND_COUNT] = {158, 163, 149, 140, 116, 93, 59, 0};
  const uint8_t spreads[SOUND_BAND_COUNT] = {0, 1, 2, 4, 8, 16, 32, 255};
  memcpy(message.sound.bandMeans, means, SOUND_BAND_COUNT);
  memset(message.sound.bandPeaks, 180, SOUND_BAND_COUNT);
  message.sound.bandPeaks[7] = 240;
  memcpy(message.sound.bandSpreads, spreads, SOUND_BAND_COUNT);
  message.sound.toneHz = 94;
  message.stage = MachineStage::Tumbling;
  return message;
}

void testPacketRoundTrips() {
  uint8_t packet[MAX_READING_MESSAGE_BYTES];
  ReadingMessage original = createMessage();
  size_t length = packReadingMessage(original, KEY, sizeof(KEY), packet, sizeof(packet));
  CHECK(length == 2 + 6 + 45 + READING_TAG_BYTES);
  CHECK(MAX_READING_MESSAGE_BYTES == 65);
  ReadingMessage unpacked = {};
  CHECK(unpackReadingMessage(packet, length, KEY, sizeof(KEY), unpacked) == UnpackResult::Ok);
  CHECK(strcmp(unpacked.sensorId, "washer") == 0);
  CHECK(unpacked.bootCount == 3 && unpacked.sequence == 41);
  CHECK(unpacked.vibrationMilliG == 425 && unpacked.loudnessDeciDbfs == -385);
  CHECK(unpacked.lightDeciLux == 1205 && unpacked.batteryMillivolts == 3912);
  CHECK(memcmp(&unpacked.sound, &original.sound, sizeof(original.sound)) == 0);
  CHECK(unpacked.stage == MachineStage::Tumbling);
}

void testPacketRefusesTheOldVersion() {
  uint8_t packet[MAX_READING_MESSAGE_BYTES];
  ReadingMessage message = createMessage();
  size_t length = packReadingMessage(message, KEY, sizeof(KEY), packet, sizeof(packet));
  CHECK(packet[0] == 2);
  packet[0] = 1;
  ReadingMessage unpacked = {};
  CHECK(unpackReadingMessage(packet, length, KEY, sizeof(KEY), unpacked) ==
        UnpackResult::WrongVersion);
}

void testPacketRefusesAnUnknownStage() {
  uint8_t packet[MAX_READING_MESSAGE_BYTES];
  ReadingMessage message = createMessage();
  message.stage = MachineStage(4);
  size_t length = packReadingMessage(message, KEY, sizeof(KEY), packet, sizeof(packet));
  ReadingMessage unpacked = {};
  CHECK(unpackReadingMessage(packet, length, KEY, sizeof(KEY), unpacked) == UnpackResult::BadStage);
}

void testUnpackResultsAreDescribed() {
  CHECK(strstr(describeUnpackResult(UnpackResult::WrongVersion), "same commit") != nullptr);
  CHECK(strstr(describeUnpackResult(UnpackResult::WrongTag), "LORA_KEY") != nullptr);
  CHECK(strstr(describeUnpackResult(UnpackResult::BadStage), "stage") != nullptr);
  CHECK(strstr(describeUnpackResult(UnpackResult::WrongLength), "length") != nullptr);
  CHECK(strstr(describeUnpackResult(UnpackResult::BadSensorId), "id") != nullptr);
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
  for (const char *badId : {"", "Washer", "washer 1", "washer\"", "abcdefghijk"}) {
    memset(message.sensorId, 0, sizeof(message.sensorId));
    strncpy(message.sensorId, badId, MAX_SENSOR_ID_LENGTH);
    if (strlen(badId) > MAX_SENSOR_ID_LENGTH) {
      // An id one too long fills the buffer with no terminator in reach of the length check.
      memcpy(message.sensorId, badId, MAX_SENSOR_ID_LENGTH + 1);
    }
    CHECK(packReadingMessage(message, KEY, sizeof(KEY), packet, sizeof(packet)) == 0);
  }
  CHECK(isSensorIdValid("w-1"));
  CHECK(isSensorIdValid("abcdefghij"));
}

void testPacketNeedsRoom() {
  uint8_t packet[MAX_READING_MESSAGE_BYTES];
  ReadingMessage message = createMessage();
  CHECK(packReadingMessage(message, KEY, sizeof(KEY), packet, 2 + 6 + 45 + 7) == 0);
  CHECK(packReadingMessage(message, KEY, sizeof(KEY), packet, 2 + 6 + 45 + 8) == 2 + 6 + 45 + 8);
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
  char json[MAX_READING_JSON_BYTES];
  ReadingMessage message = createMessage();
  size_t length = writeReadingJson(message, json, sizeof(json));
  std::string expected =
      "{\"sensor\":\"washer\",\"vibration\":425,\"loudness\":-38.5,\"light\":120.5,"
      "\"battery\":3.912,"
      "\"bandMeans\":[-41.0,-38.5,-45.5,-50.0,-62.0,-73.5,-90.5,-120.0],"
      "\"bandPeaks\":[-30.0,-30.0,-30.0,-30.0,-30.0,-30.0,-30.0,0.0],"
      "\"bandSpreads\":[0.00,0.25,0.50,1.00,2.00,4.00,8.00,63.75],"
      "\"tone\":94,\"stage\":\"tumbling\"}";
  CHECK(std::string(json, length) == expected);
  CHECK(writeReadingJson(message, json, 20) == 0);
  CHECK(writeReadingJson(message, json, expected.size()) == 0);  // No room for the terminator.
  CHECK(writeReadingJson(message, json, expected.size() + 1) == expected.size());
  // The widest reading still fits.
  ReadingMessage widest = message;
  strcpy(widest.sensorId, "abcdefghij");
  widest.vibrationMilliG = 65535;
  widest.loudnessDeciDbfs = -32768;
  widest.lightDeciLux = 4294967295u;
  widest.batteryMillivolts = 65535;
  memset(widest.sound.bandMeans, 0, SOUND_BAND_COUNT);
  memset(widest.sound.bandPeaks, 0, SOUND_BAND_COUNT);
  memset(widest.sound.bandSpreads, 255, SOUND_BAND_COUNT);
  widest.sound.toneHz = 65535;
  widest.stage = MachineStage::Spinning;
  CHECK(writeReadingJson(widest, json, sizeof(json)) > 0);
}

void testStageNamesMatchTheWorker() {
  CHECK(strcmp(nameStage(MachineStage::Idle), "idle") == 0);
  CHECK(strcmp(nameStage(MachineStage::Water), "water") == 0);
  CHECK(strcmp(nameStage(MachineStage::Tumbling), "tumbling") == 0);
  CHECK(strcmp(nameStage(MachineStage::Spinning), "spinning") == 0);
}

// A test tone as 16-bit samples, at a fraction of full scale.
void writeTone(int16_t *samples, size_t count, double hz, double amplitude, int16_t offset) {
  for (size_t index = 0; index < count; index++) {
    double time = double(index) / SOUND_SAMPLE_RATE;
    samples[index] =
        int16_t(std::lround(offset + amplitude * 32767 * std::sin(2 * 3.14159265358979 * hz * time)));
  }
}

SoundSummary summarizeTone(double hz, double amplitude, size_t frames) {
  static int16_t samples[SOUND_FRAME_SAMPLES * 8];
  static SoundBands bands;
  writeTone(samples, SOUND_FRAME_SAMPLES * frames, hz, amplitude, 900);
  resetSoundBands(bands);
  addSoundSamples(bands, samples, SOUND_FRAME_SAMPLES * frames);
  return summarizeSound(bands);
}

bool isNear(int value, int expected, int tolerance) {
  return value >= expected - tolerance && value <= expected + tolerance;
}

void testSoundLevelsEncodeInHalfDecibels() {
  CHECK(encodeLevel(-120) == 0 && encodeLevel(-200) == 0);
  CHECK(encodeLevel(0) == 240 && encodeLevel(3) == 240);
  CHECK(encodeLevel(-9.03) == 222);
  CHECK(decodeLevel(222) == -9.0);
  CHECK(decodeLevel(0) == -120 && decodeLevel(240) == 0);
}

void testSoundPlacesAToneInItsBand() {
  // Half full scale is a power of 0.125, -9.0 dBFS (code 222), at 1,500 Hz in the 1-2 kHz band.
  SoundSummary middle = summarizeTone(1500, 0.5, 4);
  CHECK(isNear(middle.bandMeans[4], 222, 2) && isNear(middle.bandPeaks[4], 222, 2));
  CHECK(middle.bandSpreads[4] <= 1);
  CHECK(middle.toneHz == 1500);
  for (size_t band = 0; band < SOUND_BAND_COUNT; band++) {
    if (band != 4) CHECK(middle.bandMeans[band] < 100);  // Under -70 dBFS.
  }
  // A low hum lands in the lowest band: 0.1 of full scale is -23.0 dBFS, code 194.
  SoundSummary hum = summarizeTone(93.75, 0.1, 1);
  CHECK(isNear(hum.bandMeans[0], 194, 2));
  CHECK(hum.bandMeans[1] < hum.bandMeans[0] - 40);
  CHECK(hum.toneHz == 94);
  // And a whine near the top lands in the top band.
  SoundSummary whine = summarizeTone(7000, 0.5, 1);
  CHECK(isNear(whine.bandMeans[7], 222, 2) && whine.bandMeans[6] < 100);
  CHECK(whine.toneHz == 7000);
}

void testSoundMeasuresPeakAndSpread() {
  // Four frames at half full scale, then four 20 dB quieter.
  static int16_t samples[SOUND_FRAME_SAMPLES * 8];
  writeTone(samples, SOUND_FRAME_SAMPLES * 4, 1500, 0.5, 0);
  writeTone(samples + SOUND_FRAME_SAMPLES * 4, SOUND_FRAME_SAMPLES * 4, 1500, 0.05, 0);
  static SoundBands bands;
  resetSoundBands(bands);
  addSoundSamples(bands, samples, SOUND_FRAME_SAMPLES * 8);
  SoundSummary summary = summarizeSound(bands);
  CHECK(isNear(summary.bandPeaks[4], 222, 2));
  // The average power is 0.063125, -12.0 dBFS; the level moves 10 dB each way, 40 quarter-dB.
  CHECK(isNear(summary.bandMeans[4], 216, 2));
  CHECK(isNear(summary.bandSpreads[4], 40, 2));
}

void testSoundBandsAddUpToTheLoudness() {
  // Steady noise, from a fixed pseudo-random sequence.
  static int16_t samples[SOUND_FRAME_SAMPLES * 8];
  uint32_t state = 12345;
  for (int16_t &sample : samples) {
    state = state * 1664525u + 1013904223u;
    sample = int16_t((int32_t(state >> 16) - 32768) / 4);
  }
  static SoundBands bands;
  resetSoundBands(bands);
  addSoundSamples(bands, samples, sizeof(samples) / sizeof(samples[0]));
  double total = 0;
  for (double sum : bands.meanSquareSums) total += sum / bands.frameCount;
  LoudnessSums loudness;
  resetLoudness(loudness);
  addAudioSamples(loudness, samples, sizeof(samples) / sizeof(samples[0]));
  double totalDeciDbfs = 100 * std::log10(total);
  CHECK(std::abs(totalDeciDbfs - summarizeLoudness(loudness)) <= 5);
}

void testSoundFillsFramesAcrossCalls() {
  static int16_t samples[SOUND_FRAME_SAMPLES * 2];
  writeTone(samples, SOUND_FRAME_SAMPLES * 2, 375, 0.3, 0);
  static SoundBands whole;
  resetSoundBands(whole);
  addSoundSamples(whole, samples, SOUND_FRAME_SAMPLES * 2);
  static SoundBands pieces;
  resetSoundBands(pieces);
  addSoundSamples(pieces, samples, 100);
  CHECK(pieces.frameCount == 0);
  addSoundSamples(pieces, samples + 100, 1000);
  CHECK(pieces.frameCount == 1 && pieces.frameFill == 76);
  addSoundSamples(pieces, samples + 1100, SOUND_FRAME_SAMPLES * 2 - 1100);
  CHECK(pieces.frameCount == 2 && pieces.frameFill == 0);
  for (size_t band = 0; band < SOUND_BAND_COUNT; band++) {
    CHECK(pieces.meanSquareSums[band] == whole.meanSquareSums[band]);
  }
}

bool isSilent(const SoundSummary &summary) {
  for (size_t band = 0; band < SOUND_BAND_COUNT; band++) {
    if (summary.bandMeans[band] != 0 || summary.bandPeaks[band] != 0) return false;
    if (summary.bandSpreads[band] != 0) return false;
  }
  return summary.toneHz == 0;
}

void testSoundReadsSilentWithoutSound() {
  static SoundBands bands;
  resetSoundBands(bands);
  CHECK(isSilent(summarizeSound(bands)));  // No full frame yet.
  static int16_t offsetOnly[SOUND_FRAME_SAMPLES];
  for (int16_t &sample : offsetOnly) sample = -2500;  // A DC offset alone is silence.
  addSoundSamples(bands, offsetOnly, SOUND_FRAME_SAMPLES);
  CHECK(isSilent(summarizeSound(bands)));
  // Even the loudest square wave stays at or under 0 dBFS.
  static int16_t loudest[SOUND_FRAME_SAMPLES];
  for (size_t index = 0; index < SOUND_FRAME_SAMPLES; index++) {
    loudest[index] = (index / 4) % 2 == 0 ? 32767 : -32768;
  }
  resetSoundBands(bands);
  addSoundSamples(bands, loudest, SOUND_FRAME_SAMPLES);
  SoundSummary summary = summarizeSound(bands);
  for (uint8_t peak : summary.bandPeaks) CHECK(peak <= LOUDEST_LEVEL_CODE);
  CHECK(summary.bandMeans[5] > 230);  // A 2 kHz square wave is loudest in the 2-4 kHz band.
  CHECK(summary.toneHz == 2000);
}

SoundSummary createQuietSound() {
  SoundSummary sound = {};
  memset(sound.bandMeans, encodeLevel(-80), SOUND_BAND_COUNT);
  return sound;
}

void testStageGuessFollowsVibrationThenWater() {
  const StageSettings &settings = DEFAULT_STAGE_SETTINGS;
  SoundSummary quiet = createQuietSound();
  CHECK(guessStage(settings, 0, quiet) == MachineStage::Idle);
  CHECK(guessStage(settings, 19, quiet) == MachineStage::Idle);
  CHECK(guessStage(settings, 20, quiet) == MachineStage::Tumbling);
  CHECK(guessStage(settings, 149, quiet) == MachineStage::Tumbling);
  CHECK(guessStage(settings, 150, quiet) == MachineStage::Spinning);
  // Water running while the drum is still, heard in any of the 500 Hz to 4 kHz bands.
  for (size_t band = 3; band <= 5; band++) {
    SoundSummary water = quiet;
    water.bandMeans[band] = encodeLevel(-55);
    CHECK(guessStage(settings, 5, water) == MachineStage::Water);
    water.bandMeans[band] = encodeLevel(-55.5);
    CHECK(guessStage(settings, 5, water) == MachineStage::Idle);
    water.bandMeans[band] = encodeLevel(-30);
    CHECK(guessStage(settings, 60, water) == MachineStage::Tumbling);
  }
  // A loud hum or hiss outside those bands isn't water.
  SoundSummary hum = quiet;
  hum.bandMeans[0] = encodeLevel(-20);
  hum.bandMeans[7] = encodeLevel(-20);
  CHECK(guessStage(settings, 5, hum) == MachineStage::Idle);
  // The settings are what decide.
  StageSettings strict = {50, 400, -300};
  CHECK(guessStage(strict, 60, quiet) == MachineStage::Tumbling);
  CHECK(guessStage(strict, 49, quiet) == MachineStage::Idle);
  CHECK(guessStage(strict, 400, quiet) == MachineStage::Spinning);
}

void testLongestPacketStaysUnderTheAirtimeLimit() {
  // Semtech's calculator: 10 bytes at SF9, 125 kHz, 4/5 is 144.4 ms.
  CHECK(std::abs(findAirtimeMs(10) - 144.384) < 0.01);
  CHECK(findAirtimeMs(MAX_READING_MESSAGE_BYTES) < MAX_AIRTIME_MS);
  CHECK(findAirtimeMs(MAX_READING_MESSAGE_BYTES + 2) >= MAX_AIRTIME_MS);
}

void testSendPolicySendsActivityAndHeartbeats() {
  const SendSettings &settings = SEND_SETTINGS;
  CHECK(shouldSendSummary(settings, 0, -1200, false, 0, UINT32_MAX));
  CHECK(!shouldSendSummary(settings, 9, -501, true, 60000, UINT32_MAX));
  CHECK(shouldSendSummary(settings, 10, -1200, true, 30000, UINT32_MAX));
  CHECK(shouldSendSummary(settings, 0, -500, true, 30000, UINT32_MAX));
  CHECK(shouldSendSummary(settings, 0, -1200, true, 30000, settings.quietTailMs));
  CHECK(!shouldSendSummary(settings, 0, -1200, true, 30000, settings.quietTailMs + 1));
  CHECK(!shouldSendSummary(settings, 0, -1200, true, settings.heartbeatMs - 1, UINT32_MAX));
  CHECK(shouldSendSummary(settings, 0, -1200, true, settings.heartbeatMs, UINT32_MAX));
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
  testPacketRefusesTheOldVersion();
  testPacketRefusesAnUnknownStage();
  testUnpackResultsAreDescribed();
  testPacketRefusesTamperingAndOtherKeys();
  testPacketRefusesBadSensorIds();
  testPacketNeedsRoom();
  testCounterRefusesReplays();
  testVibrationLeavesOutGravityWhateverTheMounting();
  testLoudnessIgnoresOffsetAndClamps();
  testSoundLevelsEncodeInHalfDecibels();
  testSoundPlacesAToneInItsBand();
  testSoundMeasuresPeakAndSpread();
  testSoundBandsAddUpToTheLoudness();
  testSoundFillsFramesAcrossCalls();
  testSoundReadsSilentWithoutSound();
  testStageGuessFollowsVibrationThenWater();
  testLongestPacketStaysUnderTheAirtimeLimit();
  testLightAveragesAndClamps();
  testJsonMatchesWhatTheWorkerTakes();
  testStageNamesMatchTheWorker();
  testSendPolicySendsActivityAndHeartbeats();
  testBatteryReadingConvertsToMillivolts();
  testCounterKeyFitsPreferencesAndDiffersBySensor();
  printf("%d of %d firmware checks passed\n", checks - failures, checks);
  return failures == 0 ? 0 : 1;
}
