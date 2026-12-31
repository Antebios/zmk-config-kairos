#include <assert.h>
#include <string.h>
#include "../../src/rgb/profile.h"

int main(void) {
    struct rgb_profile p;
    memset(&p, 0xff, sizeof(p));
    uint32_t red = 0x6464c800;
    p.words[0] = red;
    p.words[22] = red + 120;
    p.words[8 * RGB_KEYS] = red + 240;
    p.words[9 * RGB_KEYS] = 0;
    assert(rgb_valid(0xb2aac92c, 0));
    assert(!rgb_valid(0xb2aac92c | 0x7f000000, 0));
    assert(!rgb_valid(RGB_INHERIT, 0) && rgb_valid(RGB_INHERIT, 22));
    assert(rgb_resolve(&p, 0, 1 | 2 | (1 << 7)) == red + 120);
    assert(rgb_resolve(&p, 0, 1 | 2 | 4) == red);
    assert(rgb_resolve(&p, 0, 1 | 2 | (1 << 11)) == red + 240);
    assert(rgb_resolve(&p, 0, 1 | 2 | (1 << 11) | (1 << 12)) == 0);
    assert(rgb_render(red, 500).r == 51);
    assert(rgb_render(red | (1u << 23), 250).r == 25);
    assert(rgb_render(red | (1u << 31), 500).r == 0);
    struct rgb_color cyan = rgb_render(red | 0x80800000, 500);
    assert(cyan.r == 0 && cyan.g == 51 && cyan.b == 51);

    struct rgb_upload usb = {0}, split = {0};
    struct rgb_profile right = {0};
    assert(rgb_stage(&usb, &right, BEGIN, 17, 0, 0) == STAGED);
    assert(rgb_stage(&usb, &right, 0, 16, red, red) == REJECTED);
    assert(rgb_stage(&usb, &right, 1, 17, red, red) == REJECTED);
    assert(rgb_stage(&usb, &right, 0, 17, red, RGB_INHERIT) == REJECTED);
    assert(rgb_stage(&usb, &right, SAVE, 17, 0, 0) == REJECTED);
    for (unsigned i = 0; i < RGB_WORDS; i++) {
        assert(rgb_stage(&usb, &right, i, 17, red, red + 120) == STAGED);
    }
    uint32_t left_sum = rgb_checksum(&usb.local), right_sum = rgb_checksum(&right);
    assert(left_sum == 0x3e2530f5 && right_sum == 0x45a38eb5);
    assert(rgb_stage(&usb, &right, APPLY, 17, left_sum, left_sum) == REJECTED);
    assert(rgb_stage(&usb, &right, APPLY, 17, left_sum, right_sum) == READY && !usb.persist);
    assert(rgb_stage(&split, NULL, BEGIN, 17, 0, 0) == STAGED);
    for (unsigned i = 0; i < RGB_WORDS; i++) {
        assert(rgb_stage(&split, NULL, i, 17, right.words[i], 0) == STAGED);
    }
    assert(rgb_stage(&split, NULL, SAVE, 17, right_sum, 0) == READY && split.persist);
    assert(!memcmp(&right, &split.local, sizeof(right)));
    return 0;
}
