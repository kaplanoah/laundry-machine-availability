// The LoRa settings the sensor and the bridge must share, or they can't hear each other.
#pragma once

#include <cstdint>

constexpr float RADIO_FREQUENCY_MHZ = 915.0f;  // US 902-928 MHz band.
constexpr float RADIO_BANDWIDTH_KHZ = 125.0f;
// Spreading factor 9 trades airtime for range through basement floors. With coding rate 4/5,
// the longest reading stays under 400 ms on the air (airtime.h).
constexpr uint8_t RADIO_SPREADING_FACTOR = 9;
constexpr uint8_t RADIO_CODING_RATE = 5;  // 4/5.
constexpr uint8_t RADIO_SYNC_WORD = 0x12;  // Private networks, not LoRaWAN's 0x34.
constexpr int8_t RADIO_POWER_DBM = 17;
constexpr uint16_t RADIO_PREAMBLE_LENGTH = 8;
// Both cores' SX1262 is clocked by a TCXO that DIO3 powers at 1.8 V.
constexpr float RADIO_TCXO_VOLTAGE = 1.8f;
