// The sensor's own guess at what the washer is doing, from one window's summaries. The Worker
// keeps deciding the machine's status from the summaries; it logs this guess beside its own so
// the two can be compared, and work can move onto the chip once the guess proves itself.
#pragma once

#include <cstdint>

#include "sound_bands.h"

enum class MachineStage : uint8_t { Idle = 0, Water = 1, Tumbling = 2, Spinning = 3 };

struct StageSettings {
  uint16_t tumblingFromMilliG;  // Below this the drum is still.
  uint16_t spinningFromMilliG;
  // Water filling or draining is loudest from 500 Hz to 4 kHz. While the drum is still, any of
  // those bands averaging this loud or louder means water is running.
  int16_t waterFromDeciDbfs;
};

// Guesses until real cycles are logged; tune them against the Worker's readings.
constexpr StageSettings DEFAULT_STAGE_SETTINGS = {20, 150, -550};

MachineStage guessStage(const StageSettings &settings, uint16_t vibrationMilliG,
                        const SoundSummary &sound);

// The stage's name as the Worker takes it: "idle", "water", "tumbling" or "spinning".
const char *nameStage(MachineStage stage);
