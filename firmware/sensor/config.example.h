// Copy this file to config.h (which git ignores) and fill it in. Never commit config.h.
#pragma once

#include <cstdint>

// This sensor's id, sent with every reading: 1 to 16 lowercase letters, digits or dashes. The
// Worker answers about the sensor named "washer".
#define SENSOR_ID "washer"

// The 32-byte key that signs each packet. Make one with `openssl rand -hex 32` and write it here as
// bytes; the bridge's config.h needs the same key.
const uint8_t LORA_KEY[32] = {
    0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77,
    0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77};

// 1 to send every 5 seconds whatever the machine is doing, for the range test; 0 for normal use.
#define RANGE_TEST_MODE 0
