// Copy this file to config.h (which git ignores) and fill it in. Never commit config.h.
#pragma once

#include <cstdint>

#define WIFI_NAME "your Wi-Fi name"
#define WIFI_PASSWORD "your Wi-Fi password"

// Where readings go: your Worker's address with /readings on the end.
#define READINGS_URL "https://example.com/readings"

// The BRIDGE_KEY set on the Worker (see Bridge in the README).
#define BRIDGE_KEY "replace with your bridge key"

// The same 32-byte key as in the sensor's config.h.
const uint8_t LORA_KEY[32] = {
    0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77,
    0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77, 0x77};
