// How long a LoRa packet is on the air with the shared radio settings. US rules for the 915 MHz
// band allow 400 ms on one channel at a time, so every packet must stay under that.
#pragma once

#include <cstddef>
#include <cstdint>

constexpr uint32_t MAX_AIRTIME_MS = 400;

// The airtime in milliseconds of a packet with this many payload bytes, with the explicit header
// and CRC RadioLib sends by default.
double findAirtimeMs(size_t payloadBytes);
