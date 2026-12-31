#pragma once

#include <stdbool.h>
#include <stdint.h>

#define RGB_KEYS 22
#define RGB_SCENES 10
#define RGB_WORDS (RGB_KEYS * RGB_SCENES)
#define RGB_INHERIT UINT32_MAX

enum { BEGIN = RGB_WORDS, APPLY, SAVE, LAYERS };

struct rgb_profile {
    uint32_t words[RGB_WORDS];
};

struct rgb_upload {
    struct rgb_profile local;
    uint32_t token;
    unsigned next;
    bool persist;
};

static inline bool rgb_valid(uint32_t word, unsigned index) {
    if (word == RGB_INHERIT) {
        return index >= RGB_KEYS;
    }
    return (word & 511) < 360 && ((word >> 9) & 127) <= 100 && ((word >> 16) & 127) <= 100 &&
           ((word >> 24) & 127) <= 100;
}

static inline uint32_t rgb_checksum(const struct rgb_profile *profile) {
    uint32_t hash = 2166136261u;
    for (unsigned i = 0; i < RGB_WORDS; i++) {
        hash = (hash ^ profile->words[i]) * 16777619u;
    }
    return hash;
}

enum rgb_result { REJECTED, STAGED, READY };

// Both transports use the same ordered transaction. Only the central stages two halves.
static inline enum rgb_result rgb_stage(struct rgb_upload *upload, struct rgb_profile *right,
                                        unsigned op, uint32_t id, uint32_t a, uint32_t b) {
    if (op == BEGIN && id) {
        upload->token = id;
        upload->next = 0;
        return STAGED;
    }
    if (!id || id != upload->token) {
        return REJECTED;
    }
    if (op < RGB_WORDS && op == upload->next && rgb_valid(a, op) && (!right || rgb_valid(b, op))) {
        upload->local.words[op] = a;
        if (right) {
            right->words[op] = b;
        }
        upload->next++;
        return STAGED;
    }
    if ((op != APPLY && op != SAVE) || upload->next != RGB_WORDS ||
        a != rgb_checksum(&upload->local) || (right && b != rgb_checksum(right))) {
        return REJECTED;
    }
    upload->persist = op == SAVE;
    return READY;
}

static inline uint32_t rgb_resolve(const struct rgb_profile *profile, unsigned led,
                                   uint32_t layers) {
    unsigned mode = (layers & ((1u << 10) | (1u << 12)))              ? 9
                    : (layers & ((1u << 8) | (1u << 9) | (1u << 11))) ? 8
                    : (layers & (1u << 7))                            ? 7
                                                                      : 0;
    if (mode && profile->words[mode * RGB_KEYS + led] != RGB_INHERIT) {
        return profile->words[mode * RGB_KEYS + led];
    }
    for (int layer = 6; layer > 0; layer--) {
        if (layers & (1u << layer)) {
            uint32_t word = profile->words[layer * RGB_KEYS + led];
            if (word != RGB_INHERIT) {
                return word;
            }
            break;
        }
    }
    return profile->words[led];
}

struct rgb_color {
    uint8_t r, g, b;
};

// Same four HSV effects and periods as the desktop. Limit the experimental strip's power.
static inline struct rgb_color rgb_render(uint32_t word, uint32_t ms) {
    unsigned hue = word & 511, sat = (word >> 9) & 127, value = (word >> 16) & 127;
    unsigned speed = (word >> 24) & 127;
    unsigned effect = ((word >> 23) & 1) | ((word >> 30) & 2);
    unsigned period = 8000 - speed * 70;
    unsigned phase = (ms % period) * 360 / period;
    if (effect == 1) {
        value = value * (phase < 180 ? phase : 360 - phase) / 180;
    } else if (effect == 2 && phase >= 180) {
        value = 0;
    } else if (effect == 3) {
        hue = (hue + phase) % 360;
    }
    unsigned high = value * 51 / 100;
    unsigned low = high * (100 - sat) / 100;
    unsigned delta = (high - low) * (hue % 60) / 60;
    switch (hue / 60) {
    case 0:
        return (struct rgb_color){high, low + delta, low};
    case 1:
        return (struct rgb_color){high - delta, high, low};
    case 2:
        return (struct rgb_color){low, high, low + delta};
    case 3:
        return (struct rgb_color){low, high - delta, high};
    case 4:
        return (struct rgb_color){low + delta, low, high};
    default:
        return (struct rgb_color){high, low, high - delta};
    }
}
