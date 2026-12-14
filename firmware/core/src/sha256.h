// SHA-256 and HMAC-SHA256, small enough for both boards and testable on a computer. The sensor
// signs each LoRa packet with HMAC-SHA256 so the bridge can refuse packets from anyone else.
#pragma once

#include <cstddef>
#include <cstdint>

constexpr size_t SHA256_DIGEST_BYTES = 32;

struct Sha256 {
  uint32_t state[8];
  uint64_t totalBytes;
  uint8_t block[64];
  size_t blockLength;
};

void startSha256(Sha256 &hash);
void addToSha256(Sha256 &hash, const uint8_t *data, size_t length);
void finishSha256(Sha256 &hash, uint8_t digest[SHA256_DIGEST_BYTES]);

void computeHmacSha256(const uint8_t *key, size_t keyLength, const uint8_t *message,
                       size_t messageLength, uint8_t digest[SHA256_DIGEST_BYTES]);

// Compares in time that doesn't depend on where the bytes differ.
bool areBytesEqual(const uint8_t *first, const uint8_t *second, size_t length);
