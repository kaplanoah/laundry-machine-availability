// How loud the microphone was in each of eight frequency bands over a window, so detection can
// tell a motor's hum from running water or a spin's whine. Every sample is used: samples are
// gathered in frames of 1,024, turned into band energies with an FFT and then overwritten. Only
// running sums outlast a frame, and they can't be turned back into sound.
#pragma once

#include <cstddef>
#include <cstdint>

constexpr size_t SOUND_BAND_COUNT = 8;
constexpr size_t SOUND_FRAME_SAMPLES = 1024;  // 64 ms at 16,000 samples a second.
constexpr uint32_t SOUND_SAMPLE_RATE = 16000;
constexpr size_t SOUND_BIN_COUNT = SOUND_FRAME_SAMPLES / 2;

// The bands' edges in Hz: band 0 runs from the first edge to the second, and so on. Each band is
// an octave, except that the top octave is split in two. A frame's FFT bins are 15.625 Hz wide,
// so even the lowest band spans four of them.
constexpr double SOUND_BAND_EDGES_HZ[SOUND_BAND_COUNT + 1] = {62.5, 125,  250,  500, 1000,
                                                              2000, 4000, 6000, 8000};

// Levels travel as one byte each, in half-dB steps above -120 dBFS: 0 is -120 dBFS or quieter
// and 240 is 0 dBFS, full scale. Spreads travel in quarter-dB steps.
constexpr uint8_t LOUDEST_LEVEL_CODE = 240;

// What a window's sound comes down to: per band, the average level, the loudest frame's level,
// and how much the level moved from frame to frame; and the frequency of the strongest tone.
struct SoundSummary {
  uint8_t bandMeans[SOUND_BAND_COUNT];    // Half-dB steps above -120 dBFS.
  uint8_t bandPeaks[SOUND_BAND_COUNT];    // Half-dB steps above -120 dBFS.
  uint8_t bandSpreads[SOUND_BAND_COUNT];  // Standard deviation, in quarter-dB steps.
  uint16_t toneHz;  // The loudest FFT bin's frequency, or 0 when there was no sound.
};

struct SoundBands {
  uint32_t frameCount;
  double meanSquareSums[SOUND_BAND_COUNT];  // Band power, as a fraction of full scale squared.
  double levelSums[SOUND_BAND_COUNT];       // Each frame's band level in dBFS, for the spread.
  double levelSquareSums[SOUND_BAND_COUNT];
  double peakLevels[SOUND_BAND_COUNT];
  float binPowerSums[SOUND_BIN_COUNT];  // Power per FFT bin, to find the strongest tone.
  int16_t frame[SOUND_FRAME_SAMPLES];   // The frame being filled; overwritten by the next one.
  size_t frameFill;
  float real[SOUND_FRAME_SAMPLES];  // FFT workspace, kept here rather than on a small stack.
  float imaginary[SOUND_FRAME_SAMPLES];
};

void resetSoundBands(SoundBands &bands);

// Adds samples in any count. Each time a frame fills, its power in each band is added to the
// sums. A full-scale sine has a power of 0.5 in its band, and for steady sound the bands together
// come to about the loudness summary's power.
void addSoundSamples(SoundBands &bands, const int16_t *samples, size_t count);

// A window with no full frame reads as silence: every level at the bottom and no tone.
SoundSummary summarizeSound(const SoundBands &bands);

uint8_t encodeLevel(double dbfs);
double decodeLevel(uint8_t code);
