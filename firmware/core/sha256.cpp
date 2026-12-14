#include "sha256.h"

#include <cstring>

namespace {

constexpr uint32_t ROUND_CONSTANTS[64] = {
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
    0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
    0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
    0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
    0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
    0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
    0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
    0xc67178f2};

constexpr size_t BLOCK_BYTES = 64;

uint32_t rotateRight(uint32_t value, unsigned bits) {
  return (value >> bits) | (value << (32 - bits));
}

void compressBlock(uint32_t state[8], const uint8_t block[BLOCK_BYTES]) {
  uint32_t words[64];
  for (int index = 0; index < 16; index++) {
    words[index] = (uint32_t(block[index * 4]) << 24) | (uint32_t(block[index * 4 + 1]) << 16) |
                   (uint32_t(block[index * 4 + 2]) << 8) | uint32_t(block[index * 4 + 3]);
  }
  for (int index = 16; index < 64; index++) {
    uint32_t small0 = rotateRight(words[index - 15], 7) ^ rotateRight(words[index - 15], 18) ^
                      (words[index - 15] >> 3);
    uint32_t small1 = rotateRight(words[index - 2], 17) ^ rotateRight(words[index - 2], 19) ^
                      (words[index - 2] >> 10);
    words[index] = words[index - 16] + small0 + words[index - 7] + small1;
  }
  uint32_t a = state[0], b = state[1], c = state[2], d = state[3];
  uint32_t e = state[4], f = state[5], g = state[6], h = state[7];
  for (int index = 0; index < 64; index++) {
    uint32_t big1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
    uint32_t choose = (e & f) ^ (~e & g);
    uint32_t first = h + big1 + choose + ROUND_CONSTANTS[index] + words[index];
    uint32_t big0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
    uint32_t majority = (a & b) ^ (a & c) ^ (b & c);
    uint32_t second = big0 + majority;
    h = g;
    g = f;
    f = e;
    e = d + first;
    d = c;
    c = b;
    b = a;
    a = first + second;
  }
  state[0] += a;
  state[1] += b;
  state[2] += c;
  state[3] += d;
  state[4] += e;
  state[5] += f;
  state[6] += g;
  state[7] += h;
}

}  // namespace

void startSha256(Sha256 &hash) {
  static constexpr uint32_t INITIAL_STATE[8] = {0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
                                                0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19};
  memcpy(hash.state, INITIAL_STATE, sizeof(INITIAL_STATE));
  hash.totalBytes = 0;
  hash.blockLength = 0;
}

void addToSha256(Sha256 &hash, const uint8_t *data, size_t length) {
  hash.totalBytes += length;
  for (size_t index = 0; index < length; index++) {
    hash.block[hash.blockLength++] = data[index];
    if (hash.blockLength == BLOCK_BYTES) {
      compressBlock(hash.state, hash.block);
      hash.blockLength = 0;
    }
  }
}

void finishSha256(Sha256 &hash, uint8_t digest[SHA256_DIGEST_BYTES]) {
  uint64_t totalBits = hash.totalBytes * 8;
  uint8_t padding = 0x80;
  addToSha256(hash, &padding, 1);
  padding = 0;
  while (hash.blockLength != BLOCK_BYTES - 8) addToSha256(hash, &padding, 1);
  uint8_t lengthBytes[8];
  for (int index = 0; index < 8; index++) {
    lengthBytes[index] = uint8_t(totalBits >> (56 - 8 * index));
  }
  addToSha256(hash, lengthBytes, 8);
  for (int index = 0; index < 8; index++) {
    digest[index * 4] = uint8_t(hash.state[index] >> 24);
    digest[index * 4 + 1] = uint8_t(hash.state[index] >> 16);
    digest[index * 4 + 2] = uint8_t(hash.state[index] >> 8);
    digest[index * 4 + 3] = uint8_t(hash.state[index]);
  }
}

void computeHmacSha256(const uint8_t *key, size_t keyLength, const uint8_t *message,
                       size_t messageLength, uint8_t digest[SHA256_DIGEST_BYTES]) {
  uint8_t blockKey[BLOCK_BYTES] = {0};
  if (keyLength > BLOCK_BYTES) {
    Sha256 keyHash;
    startSha256(keyHash);
    addToSha256(keyHash, key, keyLength);
    finishSha256(keyHash, blockKey);
  } else {
    memcpy(blockKey, key, keyLength);
  }
  uint8_t innerPad[BLOCK_BYTES];
  uint8_t outerPad[BLOCK_BYTES];
  for (size_t index = 0; index < BLOCK_BYTES; index++) {
    innerPad[index] = blockKey[index] ^ 0x36;
    outerPad[index] = blockKey[index] ^ 0x5c;
  }
  uint8_t innerDigest[SHA256_DIGEST_BYTES];
  Sha256 hash;
  startSha256(hash);
  addToSha256(hash, innerPad, BLOCK_BYTES);
  addToSha256(hash, message, messageLength);
  finishSha256(hash, innerDigest);
  startSha256(hash);
  addToSha256(hash, outerPad, BLOCK_BYTES);
  addToSha256(hash, innerDigest, SHA256_DIGEST_BYTES);
  finishSha256(hash, digest);
}

bool areBytesEqual(const uint8_t *first, const uint8_t *second, size_t length) {
  uint8_t difference = 0;
  for (size_t index = 0; index < length; index++) difference |= first[index] ^ second[index];
  return difference == 0;
}
