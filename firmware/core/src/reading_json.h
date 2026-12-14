// The JSON the bridge posts to the Worker's /readings for one packet, in the units the Worker
// takes: milli-g, dBFS, lux and volts.
#pragma once

#include <cstddef>

#include "reading_message.h"

// Writes the JSON and returns its length, or 0 when it doesn't fit.
size_t writeReadingJson(const ReadingMessage &message, char *json, size_t capacity);
