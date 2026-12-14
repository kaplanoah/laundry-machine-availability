#include "summaries.h"

#include <cmath>

namespace {

constexpr double MAX_VIBRATION_MILLI_G = 16000;
constexpr int16_t QUIETEST_DECI_DBFS = -1200;
constexpr double FULL_SCALE = 32768.0;
constexpr double MAX_DECI_LUX = 2000000;

}  // namespace

void resetStatistics(RunningStatistics &statistics) { statistics = {0, 0, 0}; }

void addToStatistics(RunningStatistics &statistics, double value) {
  statistics.count++;
  statistics.sum += value;
  statistics.sumOfSquares += value * value;
}

double findMean(const RunningStatistics &statistics) {
  return statistics.count == 0 ? 0 : statistics.sum / statistics.count;
}

double findStandardDeviation(const RunningStatistics &statistics) {
  if (statistics.count == 0) return 0;
  double mean = findMean(statistics);
  double variance = statistics.sumOfSquares / statistics.count - mean * mean;
  // Rounding can leave a tiny negative variance when every value is the same.
  return variance > 0 ? std::sqrt(variance) : 0;
}

void addAccelerationSample(RunningStatistics &vibration, float xMilliG, float yMilliG,
                           float zMilliG) {
  addToStatistics(vibration,
                  std::sqrt(double(xMilliG) * xMilliG + double(yMilliG) * yMilliG +
                            double(zMilliG) * zMilliG));
}

uint16_t summarizeVibration(const RunningStatistics &vibration) {
  double spread = findStandardDeviation(vibration);
  return uint16_t(std::lround(spread > MAX_VIBRATION_MILLI_G ? MAX_VIBRATION_MILLI_G : spread));
}

void resetLoudness(LoudnessSums &loudness) { loudness = {0, 0, 0}; }

void addAudioSamples(LoudnessSums &loudness, const int16_t *samples, size_t count) {
  for (size_t index = 0; index < count; index++) {
    int64_t sample = samples[index];
    loudness.sum += sample;
    loudness.sumOfSquares += uint64_t(sample * sample);
  }
  loudness.count += count;
}

int16_t summarizeLoudness(const LoudnessSums &loudness) {
  if (loudness.count == 0) return QUIETEST_DECI_DBFS;
  double mean = double(loudness.sum) / double(loudness.count);
  double power = double(loudness.sumOfSquares) / double(loudness.count) - mean * mean;
  if (power <= 0) return QUIETEST_DECI_DBFS;
  double deciDbfs = 100 * std::log10(power / (FULL_SCALE * FULL_SCALE));
  if (deciDbfs < QUIETEST_DECI_DBFS) return QUIETEST_DECI_DBFS;
  if (deciDbfs > 0) return 0;
  return int16_t(std::lround(deciDbfs));
}

uint32_t summarizeLight(const RunningStatistics &light) {
  double deciLux = 10 * findMean(light);
  if (deciLux < 0) return 0;
  return uint32_t(std::lround(deciLux > MAX_DECI_LUX ? MAX_DECI_LUX : deciLux));
}
