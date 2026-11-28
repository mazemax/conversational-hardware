#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "tilt.h"

void telemetry_init(void);
void telemetry_tilt_cycle(float tilt_deg, uint32_t duration_ms);
void telemetry_explore_bout(uint32_t duration_ms);
void telemetry_orientation(float pitch_deg, float roll_deg);
void telemetry_tick(const tilt_thresholds_t *th);

/* Handles `mode tilt|explore`; returns true if the line was a telemetry command. */
bool telemetry_command(const char *line);
const char *telemetry_get_mode(void);

/* True while the server reports the quest paused or stopped (PRD F-D5). */
bool telemetry_movement_gated(void);
