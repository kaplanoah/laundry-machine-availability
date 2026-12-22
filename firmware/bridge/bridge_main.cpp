// The apartment bridge: a RAK3312 (ESP32-S3 with an SX1262) on Wi-Fi. It listens for the sensor's
// packets, refuses any that aren't signed with the shared key or that replay an old counter, and
// posts each good one to the Worker's /readings. It prints every packet's signal strength, which
// is what the range test reads.
#include <Arduino.h>
#include <HTTPClient.h>
#include <NetworkClientSecure.h>
#include <Preferences.h>
#include <RadioLib.h>
#include <SPI.h>
#include <WiFi.h>
#include <time.h>
#include <counter_key.h>
#include <radio_settings.h>
#include <reading_json.h>
#include <reading_message.h>

#include "config.h"
#include "root_certificates.h"

namespace {

// RAK3312 wiring, from RAK's datasheet and Meshtastic's board definition.
constexpr int LORA_SCK_PIN = 5;
constexpr int LORA_MISO_PIN = 3;
constexpr int LORA_MOSI_PIN = 6;
constexpr int LORA_CS_PIN = 7;
constexpr int LORA_RESET_PIN = 8;
constexpr int LORA_DIO1_PIN = 47;
constexpr int LORA_BUSY_PIN = 48;
constexpr int LORA_POWER_PIN = 4;
constexpr int PERIPHERAL_POWER_PIN = 14;
constexpr int GREEN_LED_PIN = 46;

constexpr uint32_t HTTP_TIMEOUT_MS = 10000;
constexpr uint32_t WIFI_RETRY_MS = 30000;
// Any time after late 2023 means the clock has been set; the board starts at 1970.
constexpr time_t CLOCK_SET_AFTER = 1700000000;

SPIClass loraSpi(HSPI);
SX1262 radio = new Module(LORA_CS_PIN, LORA_DIO1_PIN, LORA_RESET_PIN, LORA_BUSY_PIN, loraSpi);
Preferences counters;
volatile bool packetArrived = false;
uint32_t lastWifiAttemptAt = 0;
bool isClockRequested = false;

// Repeats the reason, since a Serial Monitor that opens after startup misses anything printed once.
void stopWithError(const char *what) {
  while (true) {
    Serial.print("Stopped: ");
    Serial.println(what);
    delay(1000);
  }
}

void IRAM_ATTR notePacketArrived() { packetArrived = true; }

void startRadio() {
  pinMode(LORA_POWER_PIN, OUTPUT);
  digitalWrite(LORA_POWER_PIN, HIGH);
  pinMode(PERIPHERAL_POWER_PIN, OUTPUT);
  digitalWrite(PERIPHERAL_POWER_PIN, HIGH);
  loraSpi.begin(LORA_SCK_PIN, LORA_MISO_PIN, LORA_MOSI_PIN, LORA_CS_PIN);
  int state = radio.begin(RADIO_FREQUENCY_MHZ, RADIO_BANDWIDTH_KHZ, RADIO_SPREADING_FACTOR,
                          RADIO_CODING_RATE, RADIO_SYNC_WORD, RADIO_POWER_DBM,
                          RADIO_PREAMBLE_LENGTH, RADIO_TCXO_VOLTAGE);
  if (state != RADIOLIB_ERR_NONE) stopWithError("the LoRa radio didn't start");
  radio.setDio2AsRfSwitch(true);
  radio.setPacketReceivedAction(notePacketArrived);
  if (radio.startReceive() != RADIOLIB_ERR_NONE) stopWithError("the LoRa radio can't listen");
}

// Sets the clock from the network once Wi-Fi is up, so certificate dates can be checked.
void connectWifi(uint32_t now) {
  if (WiFi.status() == WL_CONNECTED) {
    if (!isClockRequested) {
      Serial.println("Joined Wi-Fi");
      configTime(0, 0, "pool.ntp.org", "time.google.com");
      isClockRequested = true;
    }
    return;
  }
  if (lastWifiAttemptAt != 0 && now - lastWifiAttemptAt < WIFI_RETRY_MS) return;
  lastWifiAttemptAt = now;
  Serial.println("Connecting to Wi-Fi");
  WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
}

// Takes the packet only if its counter is newer than the last one taken from its sensor, and
// remembers it across restarts so an old packet can't be played back after one.
bool takeCounter(const ReadingMessage &message) {
  char bootKey[COUNTER_KEY_BYTES];
  char sequenceKey[COUNTER_KEY_BYTES];
  writeCounterKey(message.sensorId, 'b', bootKey);
  writeCounterKey(message.sensorId, 's', sequenceKey);
  uint32_t lastBoot = counters.getUInt(bootKey, 0);
  uint32_t lastSequence = counters.getUInt(sequenceKey, 0);
  bool isFirst = !counters.isKey(bootKey);
  if (!isFirst && !isCounterNewer(lastBoot, lastSequence, message)) return false;
  counters.putUInt(bootKey, message.bootCount);
  counters.putUInt(sequenceKey, message.sequence);
  return true;
}

void postReading(const ReadingMessage &message) {
  char json[MAX_READING_JSON_BYTES];
  size_t length = writeReadingJson(message, json, sizeof(json));
  if (length == 0) {
    Serial.println("Not posted: the reading didn't fit MAX_READING_JSON_BYTES");
    return;
  }
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("Not posted: no Wi-Fi");
    return;
  }
  if (time(nullptr) < CLOCK_SET_AFTER) {
    Serial.println("Not posted: waiting for the clock to be set from the network");
    return;
  }
  NetworkClientSecure client;
  client.setCACert(ROOT_CERTIFICATES);
  HTTPClient http;
  http.setTimeout(HTTP_TIMEOUT_MS);
  if (!http.begin(client, READINGS_URL)) {
    Serial.println("Not posted: READINGS_URL in config.h isn't a valid address");
    return;
  }
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", "Bearer " BRIDGE_KEY);
  int status = http.POST(reinterpret_cast<uint8_t *>(json), length);
  // The Worker's answer says what's wrong in plain words, and never echoes the key.
  Serial.printf("Posted: HTTP %d %s\n", status, status == 200 ? "" : http.getString().c_str());
  http.end();
}

void handlePacket() {
  uint8_t packet[MAX_READING_MESSAGE_BYTES + 1];
  size_t length = radio.getPacketLength();
  if (length > MAX_READING_MESSAGE_BYTES) length = sizeof(packet);
  int state = radio.readData(packet, length);
  float rssi = radio.getRSSI();
  float snr = radio.getSNR();
  radio.startReceive();
  if (state != RADIOLIB_ERR_NONE) {
    Serial.printf("Garbled packet (radio %d), RSSI %.0f dBm, SNR %.1f dB\n", state, rssi, snr);
    return;
  }
  ReadingMessage message;
  UnpackResult result = unpackReadingMessage(packet, length, LORA_KEY, sizeof(LORA_KEY), message);
  if (result != UnpackResult::Ok) {
    Serial.printf("Refused a packet: %s. RSSI %.0f dBm\n", describeUnpackResult(result), rssi);
    return;
  }
  Serial.printf("Packet from %s #%lu.%lu (%s), RSSI %.0f dBm, SNR %.1f dB\n", message.sensorId,
                (unsigned long)message.bootCount, (unsigned long)message.sequence,
                nameStage(message.stage), rssi, snr);
  digitalWrite(GREEN_LED_PIN, HIGH);
  if (takeCounter(message)) {
    postReading(message);
  } else {
    Serial.println("Refused: an old counter, so a replayed packet");
  }
  digitalWrite(GREEN_LED_PIN, LOW);
}

}  // namespace

void setup() {
  Serial.begin(115200);
  pinMode(GREEN_LED_PIN, OUTPUT);
  if (!counters.begin("counters", false)) stopWithError("can't open the counter store");
  WiFi.mode(WIFI_STA);
  connectWifi(millis());
  startRadio();
}

void loop() {
  connectWifi(millis());
  if (packetArrived) {
    packetArrived = false;
    handlePacket();
  }
  delay(5);
}
