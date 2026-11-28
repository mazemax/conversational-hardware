/*
 * Tilt-and-return recognition (PRD F-D2b).
 * One cycle = tilt beyond threshold from the calibrated neutral, held stable,
 * then returned to neutral within the return window. Refractory between cycles.
 */

#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "esp_log.h"
#include "esp_timer.h"

#include "tilt.h"

static const char *TAG = "mocha_tilt";

#define NEUTRAL_DEG       12.0f
#define ORIENT_PERIOD_MS  100
#define RAD2DEG           57.29578f
#define AUTO_NEUTRAL_MS   1500
#define AUTO_NEUTRAL_DEG  8.0f

typedef enum {
    TILT_NEUTRAL = 0,
    TILT_LEAVING,
    TILT_HOLDING,
    TILT_HELD,
    TILT_WAIT_NEUTRAL,
} tilt_phase_t;

static volatile tilt_thresholds_t s_th = {
    .tilt_deg = 30.0f,
    .stability_ms = 300,
    .return_ms = 2000,
    .refractory_ms = 1500,
};

static float s_neutral[3] = {0, 0, 1};
static volatile bool s_recalibrate;
static tilt_phase_t s_phase;
static int64_t s_left_neutral_ms;
static int64_t s_over_since_ms;
static int64_t s_held_at_ms;
static int64_t s_last_cycle_ms = -100000;
static int64_t s_last_orient_ms;
static int64_t s_still_since_ms = -1;
static float s_max_tilt;
static uint32_t s_seq;
static volatile float s_tilt_now;

static int64_t now_ms(void)
{
    return esp_timer_get_time() / 1000;
}

static void normalize(float v[3])
{
    float n = sqrtf(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    if (n > 1e-3f) {
        v[0] /= n;
        v[1] /= n;
        v[2] /= n;
    }
}

static void print_thresholds(void)
{
    ESP_LOGI(TAG, "STATE tilt=%.0f stability=%d return=%d refractory=%d",
             s_th.tilt_deg, s_th.stability_ms, s_th.return_ms, s_th.refractory_ms);
}

void tilt_set_neutral(float ax, float ay, float az)
{
    s_neutral[0] = ax;
    s_neutral[1] = ay;
    s_neutral[2] = az;
    normalize(s_neutral);
    s_phase = TILT_NEUTRAL;
    ESP_LOGI(TAG, "neutral set: %+.2f %+.2f %+.2f", s_neutral[0], s_neutral[1], s_neutral[2]);
    print_thresholds();
}

void tilt_update(float ax, float ay, float az, bool still)
{
    const int64_t now = now_ms();

    if (s_recalibrate) {
        s_recalibrate = false;
        tilt_set_neutral(ax, ay, az);
        return;
    }

    float g[3] = {ax, ay, az};
    normalize(g);
    float dot = g[0] * s_neutral[0] + g[1] * s_neutral[1] + g[2] * s_neutral[2];
    dot = fmaxf(-1.0f, fminf(1.0f, dot));
    const float tilt = acosf(dot) * RAD2DEG;
    s_tilt_now = tilt;

    if (now - s_last_orient_ms >= ORIENT_PERIOD_MS) {
        const float pitch = atan2f(-ax, sqrtf(ay * ay + az * az)) * RAD2DEG;
        const float roll = atan2f(ay, az) * RAD2DEG;
        ESP_LOGI(TAG, "ORIENT pitch=%.1f roll=%.1f tilt=%.1f", pitch, roll, tilt);
        tilt_on_orientation(pitch, roll);
        s_last_orient_ms = now;
    }

    const tilt_thresholds_t th = s_th;

    if (!still || s_phase == TILT_HOLDING || s_phase == TILT_HELD) {
        s_still_since_ms = -1;
    } else if (s_still_since_ms < 0) {
        s_still_since_ms = now;
    } else if (now - s_still_since_ms >= AUTO_NEUTRAL_MS && tilt > AUTO_NEUTRAL_DEG) {
        ESP_LOGI(TAG, "held still at %.0f deg, adopting new neutral", tilt);
        s_still_since_ms = -1;
        tilt_set_neutral(ax, ay, az);
        return;
    }

    switch (s_phase) {
    case TILT_NEUTRAL:
        if (tilt > NEUTRAL_DEG) {
            s_phase = TILT_LEAVING;
            s_left_neutral_ms = now;
            s_max_tilt = tilt;
        }
        break;

    case TILT_LEAVING:
        s_max_tilt = fmaxf(s_max_tilt, tilt);
        if (tilt <= NEUTRAL_DEG) {
            s_phase = TILT_NEUTRAL;
        } else if (tilt >= th.tilt_deg) {
            s_phase = TILT_HOLDING;
            s_over_since_ms = now;
        }
        break;

    case TILT_HOLDING:
        s_max_tilt = fmaxf(s_max_tilt, tilt);
        if (tilt < th.tilt_deg) {
            s_phase = (tilt <= NEUTRAL_DEG) ? TILT_NEUTRAL : TILT_LEAVING;
        } else if (now - s_over_since_ms >= th.stability_ms) {
            s_phase = TILT_HELD;
            s_held_at_ms = now;
        }
        break;

    case TILT_HELD:
        s_max_tilt = fmaxf(s_max_tilt, tilt);
        if (tilt <= NEUTRAL_DEG) {
            if (now - s_last_cycle_ms >= th.refractory_ms) {
                s_seq++;
                s_last_cycle_ms = now;
                ESP_LOGI(TAG, "EVENT cycle seq=%u tilt=%.1f dur=%lld",
                         (unsigned)s_seq, s_max_tilt, (long long)(now - s_left_neutral_ms));
                tilt_on_cycle(s_max_tilt, (uint32_t)(now - s_left_neutral_ms));
            } else {
                ESP_LOGI(TAG, "cycle suppressed (refractory)");
            }
            s_phase = TILT_NEUTRAL;
        } else if (tilt >= th.tilt_deg) {
            s_held_at_ms = now;
        } else if (now - s_held_at_ms > th.return_ms) {
            ESP_LOGI(TAG, "return too slow, cycle discarded");
            s_phase = TILT_WAIT_NEUTRAL;
        }
        break;

    case TILT_WAIT_NEUTRAL:
        if (tilt <= NEUTRAL_DEG) {
            s_phase = TILT_NEUTRAL;
        }
        break;
    }
}

void tilt_command(const char *line)
{
    char key[16] = {0};
    float value = 0;
    if (strncmp(line, "neutral", 7) == 0) {
        s_recalibrate = true;
        return;
    }
    if (strncmp(line, "state", 5) == 0) {
        print_thresholds();
        return;
    }
    if (sscanf(line, "%15s %f", key, &value) != 2) {
        ESP_LOGW(TAG, "unknown command: %s", line);
        return;
    }
    if (strcmp(key, "tilt") == 0 && value > NEUTRAL_DEG && value < 90) {
        s_th.tilt_deg = value;
    } else if (strcmp(key, "stability") == 0 && value >= 0) {
        s_th.stability_ms = (int)value;
    } else if (strcmp(key, "return") == 0 && value > 0) {
        s_th.return_ms = (int)value;
    } else if (strcmp(key, "refractory") == 0 && value >= 0) {
        s_th.refractory_ms = (int)value;
    } else {
        ESP_LOGW(TAG, "bad threshold: %s", line);
        return;
    }
    print_thresholds();
}

void tilt_get_thresholds(tilt_thresholds_t *out)
{
    out->tilt_deg = s_th.tilt_deg;
    out->stability_ms = s_th.stability_ms;
    out->return_ms = s_th.return_ms;
    out->refractory_ms = s_th.refractory_ms;
}

float tilt_get_angle(void)
{
    return s_tilt_now;
}
