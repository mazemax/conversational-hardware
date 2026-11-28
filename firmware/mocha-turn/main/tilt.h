#pragma once

#include <stdbool.h>
#include <stdint.h>

typedef struct {
    float tilt_deg;
    int stability_ms;
    int return_ms;
    int refractory_ms;
} tilt_thresholds_t;

void tilt_set_neutral(float ax, float ay, float az);
void tilt_update(float ax, float ay, float az, bool still);
void tilt_command(const char *line);
void tilt_get_thresholds(tilt_thresholds_t *out);
float tilt_get_angle(void);

/* Implemented by the application: called once per counted cycle. */
void tilt_on_cycle(float tilt_deg, uint32_t duration_ms);
void tilt_on_orientation(float pitch_deg, float roll_deg);
