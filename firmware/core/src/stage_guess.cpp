#include "stage_guess.h"

namespace {

// The 500 Hz to 4 kHz bands.
constexpr size_t FIRST_WATER_BAND = 3;
constexpr size_t LAST_WATER_BAND = 5;

}  // namespace

MachineStage guessStage(const StageSettings &settings, uint16_t vibrationMilliG,
                        const SoundSummary &sound) {
  if (vibrationMilliG >= settings.spinningFromMilliG) return MachineStage::Spinning;
  if (vibrationMilliG >= settings.tumblingFromMilliG) return MachineStage::Tumbling;
  for (size_t band = FIRST_WATER_BAND; band <= LAST_WATER_BAND; band++) {
    if (decodeLevel(sound.bandMeans[band]) * 10 >= settings.waterFromDeciDbfs) {
      return MachineStage::Water;
    }
  }
  return MachineStage::Idle;
}

const char *nameStage(MachineStage stage) {
  switch (stage) {
    case MachineStage::Water:
      return "water";
    case MachineStage::Tumbling:
      return "tumbling";
    case MachineStage::Spinning:
      return "spinning";
    case MachineStage::Idle:
      break;
  }
  return "idle";
}
