#include "sound_bands.h"

#include <cmath>
#include <cstring>

namespace {

constexpr double QUIETEST_DBFS = -120;
constexpr double FULL_SCALE = 32768.0;
constexpr double PI = 3.14159265358979323846;
constexpr double HZ_PER_BIN = double(SOUND_SAMPLE_RATE) / SOUND_FRAME_SAMPLES;
constexpr double LEVEL_STEPS_PER_DB = 2;
constexpr double SPREAD_STEPS_PER_DB = 4;

static_assert((SOUND_FRAME_SAMPLES & (SOUND_FRAME_SAMPLES - 1)) == 0,
              "The FFT needs a power-of-two frame");
static_assert(SOUND_BAND_EDGES_HZ[SOUND_BAND_COUNT] * 2 <= SOUND_SAMPLE_RATE,
              "The top band must end at or below half the sample rate");

// Worked out once: the Hann window, which keeps a loud band from leaking into its neighbors, and
// the FFT's twiddle factors.
struct FftTables {
  float window[SOUND_FRAME_SAMPLES];
  float cosines[SOUND_BIN_COUNT];
  float sines[SOUND_BIN_COUNT];
  double windowPower;  // The sum of the window's squares, to undo its effect on power.
};

FftTables buildFftTables() {
  FftTables tables = {};
  for (size_t index = 0; index < SOUND_FRAME_SAMPLES; index++) {
    double weight = 0.5 - 0.5 * std::cos(2 * PI * double(index) / SOUND_FRAME_SAMPLES);
    tables.window[index] = float(weight);
    tables.windowPower += weight * weight;
  }
  for (size_t index = 0; index < SOUND_BIN_COUNT; index++) {
    tables.cosines[index] = float(std::cos(2 * PI * double(index) / SOUND_FRAME_SAMPLES));
    tables.sines[index] = float(-std::sin(2 * PI * double(index) / SOUND_FRAME_SAMPLES));
  }
  return tables;
}

const FftTables &readFftTables() {
  static const FftTables tables = buildFftTables();
  return tables;
}

size_t findBin(double hz) { return size_t(hz / HZ_PER_BIN); }

double convertPowerToDbfs(double meanSquare) {
  if (meanSquare <= 0) return QUIETEST_DBFS;
  double dbfs = 10 * std::log10(meanSquare);
  return dbfs < QUIETEST_DBFS ? QUIETEST_DBFS : dbfs;
}

// An in-place radix-2 FFT.
void transform(float *real, float *imaginary, const FftTables &tables) {
  for (size_t index = 1, reversed = 0; index < SOUND_FRAME_SAMPLES; index++) {
    size_t bit = SOUND_FRAME_SAMPLES >> 1;
    for (; reversed & bit; bit >>= 1) reversed ^= bit;
    reversed ^= bit;
    if (index < reversed) {
      float swap = real[index];
      real[index] = real[reversed];
      real[reversed] = swap;
      swap = imaginary[index];
      imaginary[index] = imaginary[reversed];
      imaginary[reversed] = swap;
    }
  }
  for (size_t length = 2; length <= SOUND_FRAME_SAMPLES; length <<= 1) {
    size_t step = SOUND_FRAME_SAMPLES / length;
    for (size_t start = 0; start < SOUND_FRAME_SAMPLES; start += length) {
      for (size_t offset = 0; offset < length / 2; offset++) {
        float cosine = tables.cosines[offset * step];
        float sine = tables.sines[offset * step];
        size_t even = start + offset;
        size_t odd = even + length / 2;
        float oddReal = real[odd] * cosine - imaginary[odd] * sine;
        float oddImaginary = real[odd] * sine + imaginary[odd] * cosine;
        real[odd] = real[even] - oddReal;
        imaginary[odd] = imaginary[even] - oddImaginary;
        real[even] += oddReal;
        imaginary[even] += oddImaginary;
      }
    }
  }
}

// Adds the full frame's power in each band and bin to the sums.
void addFrame(SoundBands &bands) {
  const FftTables &tables = readFftTables();
  double mean = 0;
  for (int16_t sample : bands.frame) mean += sample;
  mean /= SOUND_FRAME_SAMPLES;
  for (size_t index = 0; index < SOUND_FRAME_SAMPLES; index++) {
    // The offset is taken out first: windowed, it would leak into the lowest band.
    bands.real[index] = float((bands.frame[index] - mean) / FULL_SCALE) * tables.window[index];
    bands.imaginary[index] = 0;
  }
  transform(bands.real, bands.imaginary, tables);
  // Each positive-frequency bin stands for its negative twin too, hence the 2.
  double scale = 2 / (SOUND_FRAME_SAMPLES * tables.windowPower);
  for (size_t bin = 0; bin < SOUND_BIN_COUNT; bin++) {
    double power = double(bands.real[bin]) * bands.real[bin] +
                   double(bands.imaginary[bin]) * bands.imaginary[bin];
    bands.binPowerSums[bin] += float(power * scale);
  }
  for (size_t band = 0; band < SOUND_BAND_COUNT; band++) {
    double meanSquare = 0;
    for (size_t bin = findBin(SOUND_BAND_EDGES_HZ[band]);
         bin < findBin(SOUND_BAND_EDGES_HZ[band + 1]); bin++) {
      meanSquare += double(bands.real[bin]) * bands.real[bin] +
                    double(bands.imaginary[bin]) * bands.imaginary[bin];
    }
    meanSquare *= scale;
    double level = convertPowerToDbfs(meanSquare);
    bands.meanSquareSums[band] += meanSquare;
    bands.levelSums[band] += level;
    bands.levelSquareSums[band] += level * level;
    if (bands.frameCount == 0 || level > bands.peakLevels[band]) bands.peakLevels[band] = level;
  }
  bands.frameCount++;
}

uint8_t encodeSpread(double db) {
  long steps = std::lround(db * SPREAD_STEPS_PER_DB);
  if (steps < 0) return 0;
  return steps > 255 ? 255 : uint8_t(steps);
}

uint16_t findToneHz(const SoundBands &bands) {
  size_t loudestBin = 0;
  float loudestPower = 0;
  for (size_t bin = findBin(SOUND_BAND_EDGES_HZ[0]); bin < SOUND_BIN_COUNT; bin++) {
    if (bands.binPowerSums[bin] > loudestPower) {
      loudestPower = bands.binPowerSums[bin];
      loudestBin = bin;
    }
  }
  return uint16_t(std::lround(double(loudestBin) * HZ_PER_BIN));
}

}  // namespace

uint8_t encodeLevel(double dbfs) {
  long steps = std::lround((dbfs - QUIETEST_DBFS) * LEVEL_STEPS_PER_DB);
  if (steps < 0) return 0;
  return steps > LOUDEST_LEVEL_CODE ? LOUDEST_LEVEL_CODE : uint8_t(steps);
}

double decodeLevel(uint8_t code) { return QUIETEST_DBFS + code / LEVEL_STEPS_PER_DB; }

void resetSoundBands(SoundBands &bands) { memset(&bands, 0, sizeof(bands)); }

void addSoundSamples(SoundBands &bands, const int16_t *samples, size_t count) {
  while (count > 0) {
    size_t room = SOUND_FRAME_SAMPLES - bands.frameFill;
    size_t taken = count < room ? count : room;
    memcpy(bands.frame + bands.frameFill, samples, taken * sizeof(int16_t));
    bands.frameFill += taken;
    samples += taken;
    count -= taken;
    if (bands.frameFill == SOUND_FRAME_SAMPLES) {
      addFrame(bands);
      bands.frameFill = 0;
    }
  }
}

SoundSummary summarizeSound(const SoundBands &bands) {
  SoundSummary summary = {};
  if (bands.frameCount == 0) return summary;
  for (size_t band = 0; band < SOUND_BAND_COUNT; band++) {
    double frames = bands.frameCount;
    summary.bandMeans[band] = encodeLevel(convertPowerToDbfs(bands.meanSquareSums[band] / frames));
    summary.bandPeaks[band] = encodeLevel(bands.peakLevels[band]);
    double levelMean = bands.levelSums[band] / frames;
    double variance = bands.levelSquareSums[band] / frames - levelMean * levelMean;
    // Rounding can leave a tiny negative variance when every frame is the same.
    summary.bandSpreads[band] = encodeSpread(variance > 0 ? std::sqrt(variance) : 0);
  }
  summary.toneHz = findToneHz(bands);
  return summary;
}
