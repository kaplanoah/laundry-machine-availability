#include <Arduino.h>
// The basement sensor: a RAK4631 with a RAK1904 accelerometer, a RAK12010 light sensor and a
// RAK18000 microphone. It only reads its sensors, hands the samples to the core's summaries, and
// sends each summary over LoRa. The microphone's samples are turned into loudness and sound band
// numbers as they arrive and then overwritten; they are never kept past one 64 ms frame, and
// never printed or sent.
#include <Adafruit_LittleFS.h>
#include <Adafruit_VEML7700.h>
#include <InternalFileSystem.h>
#include <PDM.h>
#include <RadioLib.h>
#include <SparkFunLIS3DH.h>
#include <Wire.h>
#include <battery.h>
#include <radio_settings.h>
#include <reading_message.h>
#include <send_policy.h>
#include <sound_bands.h>
#include <stage_guess.h>
#include <summaries.h>

#include "config.h"

using namespace Adafruit_LittleFS_Namespace;

namespace {

// RAK4631 wiring, from RAK's datasheet and examples.
constexpr int LORA_CS_PIN = 42;
constexpr int LORA_DIO1_PIN = 47;
constexpr int LORA_RESET_PIN = 38;
constexpr int LORA_BUSY_PIN = 46;
constexpr int LORA_POWER_PIN = 37;
constexpr int SENSOR_POWER_PIN = 34;  // WB_IO2 switches the 3.3 V rail that powers the slots.
constexpr int BATTERY_PIN = PIN_A0;   // The battery divider, on AIN3.
constexpr int MICROPHONE_DATA_PIN = 21;
constexpr int MICROPHONE_CLOCK_PIN = 4;
constexpr uint8_t ACCELEROMETER_ADDRESS = 0x18;
constexpr int MICROPHONE_SAMPLE_RATE = SOUND_SAMPLE_RATE;
constexpr size_t MICROPHONE_BUFFER_SAMPLES = 256;

constexpr uint32_t WINDOW_MS = RANGE_TEST_MODE ? 5000 : 30000;
constexpr uint32_t ACCELERATION_PERIOD_MS = 20;  // 50 samples a second.
constexpr uint32_t LIGHT_PERIOD_MS = 1000;
const char *const BOOT_COUNT_PATH = "/boot_count";

SX1262 radio = new Module(LORA_CS_PIN, LORA_DIO1_PIN, LORA_RESET_PIN, LORA_BUSY_PIN);
LIS3DH accelerometer(I2C_MODE, ACCELEROMETER_ADDRESS);
Adafruit_VEML7700 lightSensor;

RunningStatistics vibration;
RunningStatistics light;
LoudnessSums loudness;
SoundBands soundBands;

int16_t microphoneBuffer[MICROPHONE_BUFFER_SAMPLES];
int16_t microphoneSamples[MICROPHONE_BUFFER_SAMPLES];  // Taken out of the buffer, then summarized.
volatile size_t microphoneSamplesReady = 0;

uint32_t bootCount = 0;
uint32_t sequence = 0;
bool hasSent = false;
uint32_t lastSendAt = 0;
uint32_t lastActiveAt = 0;
bool sawActivity = false;
uint32_t windowStartedAt = 0;
uint32_t lastAccelerationAt = 0;
uint32_t lastLightAt = 0;

// Repeats the reason, since a Serial Monitor that opens after startup misses anything printed once.
void stopWithError(const char *what) {
  while (true) {
    Serial.print("Stopped: ");
    Serial.println(what);
    delay(1000);
  }
}

// Counts this start in flash, so packet counters never repeat after a restart.
uint32_t countBoot() {
  InternalFS.begin();
  uint32_t count = 0;
  File file(InternalFS);
  if (file.open(BOOT_COUNT_PATH, FILE_O_READ)) {
    file.read(&count, sizeof(count));
    file.close();
  }
  count++;
  InternalFS.remove(BOOT_COUNT_PATH);
  if (!file.open(BOOT_COUNT_PATH, FILE_O_WRITE)) stopWithError("can't save the boot count");
  file.write(reinterpret_cast<const uint8_t *>(&count), sizeof(count));
  file.close();
  return count;
}

void receiveMicrophoneSamples() {
  int bytes = PDM.available();
  if (bytes > int(sizeof(microphoneBuffer))) bytes = sizeof(microphoneBuffer);
  PDM.read(microphoneBuffer, bytes);
  microphoneSamplesReady = size_t(bytes) / sizeof(int16_t);
}

void startRadio() {
  pinMode(LORA_POWER_PIN, OUTPUT);
  digitalWrite(LORA_POWER_PIN, HIGH);
  int state = radio.begin(RADIO_FREQUENCY_MHZ, RADIO_BANDWIDTH_KHZ, RADIO_SPREADING_FACTOR,
                          RADIO_CODING_RATE, RADIO_SYNC_WORD, RADIO_POWER_DBM,
                          RADIO_PREAMBLE_LENGTH, RADIO_TCXO_VOLTAGE);
  if (state != RADIOLIB_ERR_NONE) stopWithError("the LoRa radio didn't start");
  radio.setDio2AsRfSwitch(true);
}

void startSensors() {
  pinMode(SENSOR_POWER_PIN, OUTPUT);
  digitalWrite(SENSOR_POWER_PIN, HIGH);
  delay(100);
  Wire.begin();
  accelerometer.settings.accelSampleRate = 50;
  accelerometer.settings.accelRange = 4;
  if (accelerometer.begin() != 0) stopWithError("the RAK1904 accelerometer didn't answer");
  if (!lightSensor.begin()) stopWithError("the RAK12010 light sensor didn't answer");
  lightSensor.setGain(VEML7700_GAIN_1_8);
  lightSensor.setIntegrationTime(VEML7700_IT_100MS);
  PDM.setPins(MICROPHONE_DATA_PIN, MICROPHONE_CLOCK_PIN, -1);
  PDM.setBufferSize(sizeof(microphoneBuffer));
  PDM.onReceive(receiveMicrophoneSamples);
  if (!PDM.begin(1, MICROPHONE_SAMPLE_RATE)) stopWithError("the RAK18000 microphone didn't start");
  analogReference(AR_INTERNAL_3_0);
  analogReadResolution(BATTERY_ADC_BITS);
}

void startWindow(uint32_t now) {
  resetStatistics(vibration);
  resetStatistics(light);
  resetLoudness(loudness);
  resetSoundBands(soundBands);
  windowStartedAt = now;
}

void addMicrophoneSamples() {
  if (microphoneSamplesReady == 0) return;
  // Copied out quickly with interrupts off, then summarized with them back on: an FFT takes too
  // long to hold up the radio and I2C.
  noInterrupts();
  size_t count = microphoneSamplesReady;
  memcpy(microphoneSamples, microphoneBuffer, count * sizeof(int16_t));
  microphoneSamplesReady = 0;
  interrupts();
  addAudioSamples(loudness, microphoneSamples, count);
  addSoundSamples(soundBands, microphoneSamples, count);
}

ReadingMessage summarizeWindow() {
  ReadingMessage message = {};
  strncpy(message.sensorId, SENSOR_ID, MAX_SENSOR_ID_LENGTH);
  message.bootCount = bootCount;
  message.sequence = sequence;
  message.vibrationMilliG = summarizeVibration(vibration);
  message.loudnessDeciDbfs = summarizeLoudness(loudness);
  message.lightDeciLux = summarizeLight(light);
  message.sound = summarizeSound(soundBands);
  message.stage = guessStage(DEFAULT_STAGE_SETTINGS, message.vibrationMilliG, message.sound);
  message.batteryMillivolts = convertBatteryReadingToMillivolts(uint16_t(analogRead(BATTERY_PIN)));
  return message;
}

void sendMessage(const ReadingMessage &message) {
  uint8_t packet[MAX_READING_MESSAGE_BYTES];
  size_t length = packReadingMessage(message, LORA_KEY, sizeof(LORA_KEY), packet, sizeof(packet));
  if (length == 0) stopWithError("SENSOR_ID in config.h isn't a valid id");
  int state = radio.transmit(packet, length);
  Serial.printf(
      "Sent #%lu: vibration %u mg, loudness %d.%d dBFS, tone %u Hz, %s, battery %u mV, radio %d\n",
      (unsigned long)message.sequence, message.vibrationMilliG, message.loudnessDeciDbfs / 10,
      abs(message.loudnessDeciDbfs % 10), message.sound.toneHz, nameStage(message.stage),
      message.batteryMillivolts, state);
  radio.sleep();
}

}  // namespace

void setup() {
  Serial.begin(115200);
  bootCount = countBoot();
  startRadio();
  radio.sleep();
  startSensors();
  startWindow(millis());
}

void loop() {
  uint32_t now = millis();
  if (now - lastAccelerationAt >= ACCELERATION_PERIOD_MS) {
    lastAccelerationAt = now;
    addAccelerationSample(vibration, accelerometer.readFloatAccelX() * 1000,
                          accelerometer.readFloatAccelY() * 1000,
                          accelerometer.readFloatAccelZ() * 1000);
  }
  if (now - lastLightAt >= LIGHT_PERIOD_MS) {
    lastLightAt = now;
    addToStatistics(light, lightSensor.readLux());
  }
  addMicrophoneSamples();
  if (now - windowStartedAt >= WINDOW_MS) {
    ReadingMessage message = summarizeWindow();
    if (isActiveSummary(SEND_SETTINGS, message.vibrationMilliG, message.loudnessDeciDbfs)) {
      lastActiveAt = now;
      sawActivity = true;
    }
    uint32_t msSinceActive = sawActivity ? now - lastActiveAt : UINT32_MAX;
    if (msSinceActive > SEND_SETTINGS.quietTailMs) sawActivity = false;
    bool send = RANGE_TEST_MODE || shouldSendSummary(SEND_SETTINGS, message.vibrationMilliG,
                                                      message.loudnessDeciDbfs, hasSent,
                                                      now - lastSendAt, msSinceActive);
    if (send) {
      sendMessage(message);
      sequence++;
      hasSent = true;
      lastSendAt = now;
    }
    startWindow(now);
  }
  delay(1);
}
