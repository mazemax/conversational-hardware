#pragma once

#include <stdbool.h>
#include <stdint.h>

void explore_update(float ax, float ay, float az);

/* Returns true if the line was an explore command. */
bool explore_command(const char *line);

/* Implemented by the application: called once per counted movement bout. */
void explore_on_movement(uint32_t duration_ms);
