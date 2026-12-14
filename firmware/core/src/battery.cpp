#include "battery.h"

#include <cmath>

namespace {

constexpr double REFERENCE_MILLIVOLTS = 3000.0;
constexpr double DIVIDER_CORRECTION = 1.73;

}  // namespace

uint16_t convertBatteryReadingToMillivolts(uint16_t reading) {
  double millivolts =
      reading * REFERENCE_MILLIVOLTS / double(1u << BATTERY_ADC_BITS) * DIVIDER_CORRECTION;
  return uint16_t(std::lround(millivolts));
}
