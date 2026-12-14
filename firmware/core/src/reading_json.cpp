#include "reading_json.h"

#include <cstdarg>
#include <cstdio>

namespace {

// Appends to the JSON, and marks it failed once it no longer fits.
struct JsonWriter {
  char *json;
  size_t capacity;
  size_t length;
  bool fits;
};

__attribute__((format(printf, 2, 3))) void append(JsonWriter &writer, const char *format, ...) {
  if (!writer.fits) return;
  va_list arguments;
  va_start(arguments, format);
  int added = vsnprintf(writer.json + writer.length, writer.capacity - writer.length, format,
                        arguments);
  va_end(arguments);
  if (added < 0 || size_t(added) >= writer.capacity - writer.length) {
    writer.fits = false;
    return;
  }
  writer.length += size_t(added);
}

void appendLevels(JsonWriter &writer, const char *name, const uint8_t *codes) {
  append(writer, ",\"%s\":[", name);
  for (size_t band = 0; band < SOUND_BAND_COUNT; band++) {
    append(writer, band == 0 ? "%.1f" : ",%.1f", decodeLevel(codes[band]));
  }
  append(writer, "]");
}

}  // namespace

size_t writeReadingJson(const ReadingMessage &message, char *json, size_t capacity) {
  // The sensor id is checked to hold only letters, digits and dashes, so it needs no escaping.
  if (!isSensorIdValid(message.sensorId) || capacity == 0) return 0;
  JsonWriter writer = {json, capacity, 0, true};
  append(writer,
         "{\"sensor\":\"%s\",\"vibration\":%u,\"loudness\":%.1f,\"light\":%.1f,\"battery\":%.3f",
         message.sensorId, unsigned(message.vibrationMilliG), message.loudnessDeciDbfs / 10.0,
         message.lightDeciLux / 10.0, message.batteryMillivolts / 1000.0);
  appendLevels(writer, "bandMeans", message.sound.bandMeans);
  appendLevels(writer, "bandPeaks", message.sound.bandPeaks);
  append(writer, ",\"bandSpreads\":[");
  for (size_t band = 0; band < SOUND_BAND_COUNT; band++) {
    append(writer, band == 0 ? "%.2f" : ",%.2f", message.sound.bandSpreads[band] / 4.0);
  }
  append(writer, "],\"tone\":%u,\"stage\":\"%s\"}", unsigned(message.sound.toneHz),
         nameStage(message.stage));
  return writer.fits ? writer.length : 0;
}
