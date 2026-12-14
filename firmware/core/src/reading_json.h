// The JSON the bridge posts to the Worker's /readings for one packet, in the units the Worker
// takes: milli-g, dBFS, lux, volts and Hz, with each sound band list lowest band first.
#pragma once

#include <cstddef>

#include "reading_message.h"

// Room for the longest reading: the longest id and every field at its widest.
constexpr size_t MAX_READING_JSON_BYTES = 384;

// Writes the JSON and returns its length, or 0 when it doesn't fit.
size_t writeReadingJson(const ReadingMessage &message, char *json, size_t capacity);
