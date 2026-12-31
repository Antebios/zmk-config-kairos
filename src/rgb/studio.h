#pragma once

#include <stdint.h>

void studio_get(uint8_t report[16]);
int studio_set(const uint8_t *data, int length);
