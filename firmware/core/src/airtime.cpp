#include "airtime.h"

#include <cmath>

#include "radio_settings.h"

// Semtech's time-on-air formula for spreading factors 7 to 12.
double findAirtimeMs(size_t payloadBytes) {
  double symbolMs = std::pow(2.0, RADIO_SPREADING_FACTOR) / RADIO_BANDWIDTH_KHZ;
  // Low data rate optimization is only needed when a symbol lasts over 16 ms.
  int lowDataRate = symbolMs > 16 ? 1 : 0;
  double bits = 8.0 * double(payloadBytes) - 4 * RADIO_SPREADING_FACTOR + 28 + 16;
  double blocks = std::ceil(bits / (4 * (RADIO_SPREADING_FACTOR - 2 * lowDataRate)));
  double payloadSymbols = 8 + (blocks > 0 ? blocks : 0) * RADIO_CODING_RATE;
  return (RADIO_PREAMBLE_LENGTH + 4.25 + payloadSymbols) * symbolMs;
}
