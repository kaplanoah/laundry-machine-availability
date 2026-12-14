// The RAK4631's battery voltage from its ADC reading. The board halves the battery through a
// divider into AIN3, read with the 3.0 V internal reference at 12 bits; RAK's own examples use the
// same 1.73 correction.
#pragma once

#include <cstdint>

constexpr uint8_t BATTERY_ADC_BITS = 12;

uint16_t convertBatteryReadingToMillivolts(uint16_t reading);
