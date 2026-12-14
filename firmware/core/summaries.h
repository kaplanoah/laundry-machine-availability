// Turns 30 seconds of raw sensor samples into the few numbers a reading carries. Samples are
// added as they're read and then dropped: only running sums are kept, never the samples.
#pragma once

#include <cstddef>
#include <cstdint>

// Mean and spread of a stream of values, from running sums.
struct RunningStatistics {
  uint32_t count;
  double sum;
  double sumOfSquares;
};

void resetStatistics(RunningStatistics &statistics);
void addToStatistics(RunningStatistics &statistics, double value);
double findMean(const RunningStatistics &statistics);
double findStandardDeviation(const RunningStatistics &statistics);

// How much the acceleration's strength moved around its average, in milli-g. Gravity adds the
// same strength whichever way the sensor is mounted, so the spread leaves it out without
// calibration.
void addAccelerationSample(RunningStatistics &vibration, float xMilliG, float yMilliG,
                           float zMilliG);
uint16_t summarizeVibration(const RunningStatistics &vibration);

// Loudness of the microphone's samples, as their power without the DC offset, in tenths of a
// dBFS. Integer sums keep it exact and fast for tens of thousands of samples a second.
struct LoudnessSums {
  uint64_t count;
  int64_t sum;
  uint64_t sumOfSquares;
};

void resetLoudness(LoudnessSums &loudness);
void addAudioSamples(LoudnessSums &loudness, const int16_t *samples, size_t count);
int16_t summarizeLoudness(const LoudnessSums &loudness);

uint32_t summarizeLight(const RunningStatistics &light);
