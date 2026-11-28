/*
 * Carry-and-explore recognition: moving vs still, never speed.
 * Score = rolling std-dev of the high-passed acceleration magnitude (m/s^2).
 * A bout counts once the score stays above threshold for the hold time;
 * continuous walking yields one event per refractory period; stillness ends the bout.
 */

#include <math.h>
#include <stdio.h>
#include <string.h>

#include "esp_log.h"
#include "esp_timer.h"

#include "explore.h"

static const char *TAG = "mocha_explore";

#define G_MS2             9.80665f
#define LP_ALPHA          0.02f
#define VAR_ALPHA         0.04f
#define GAP_TOLERANCE_MS  600
#define SCORE_PERIOD_MS   500

static volatile float s_threshold = 0.5f;
static volatile int s_hold_ms = 3000;
static volatile int s_still_ms = 1000;
static volatile int s_refractory_ms = 4000;

static bool s_init;
static float s_lp;
static float s_var;
static bool s_in_bout;
static int64_t s_bout_start_ms;
static int64_t s_segment_start_ms;
static int64_t s_last_moving_ms;
static int64_t s_last_event_ms = -100000;
static int64_t s_last_score_log_ms;
static uint32_t s_seq;
static volatile float s_score;
static volatile bool s_moving;

static int64_t now_ms(void)
{
    return esp_timer_get_time() / 1000;
}

static void print_config(void)
{
    ESP_LOGI(TAG, "EXPLORE_CFG threshold=%.2f hold=%d still=%d refractory=%d",
             s_threshold, s_hold_ms, s_still_ms, s_refractory_ms);
}

void explore_update(float ax, float ay, float az)
{
    const int64_t now = now_ms();
    const float mag = sqrtf(ax * ax + ay * ay + az * az) * G_MS2;

    if (!s_init) {
        s_lp = mag;
        s_init = true;
        print_config();
        return;
    }

    s_lp += LP_ALPHA * (mag - s_lp);
    const float hp = mag - s_lp;
    s_var += VAR_ALPHA * (hp * hp - s_var);
    const float score = sqrtf(s_var);
    const bool moving = score > s_threshold;
    s_score = score;
    s_moving = moving;

    if (moving) {
        if (!s_in_bout) {
            s_in_bout = true;
            s_bout_start_ms = now;
            s_segment_start_ms = now;
        }
        s_last_moving_ms = now;
    } else if (s_in_bout && now - s_last_moving_ms > GAP_TOLERANCE_MS) {
        if (now - s_last_moving_ms >= s_still_ms) {
            ESP_LOGI(TAG, "bout ended after %lld ms (still)",
                     (long long)(s_last_moving_ms - s_bout_start_ms));
            s_in_bout = false;
        }
    }

    if (s_in_bout && now - s_last_moving_ms <= GAP_TOLERANCE_MS &&
            now - s_segment_start_ms >= s_hold_ms &&
            now - s_last_event_ms >= s_refractory_ms) {
        s_seq++;
        ESP_LOGI(TAG, "EVENT explore seq=%u dur=%lld", (unsigned)s_seq,
                 (long long)(now - s_segment_start_ms));
        const uint32_t dur = (uint32_t)(now - s_segment_start_ms);
        s_last_event_ms = now;
        s_segment_start_ms = now;
        explore_on_movement(dur);
    }

    if (now - s_last_score_log_ms >= SCORE_PERIOD_MS) {
        ESP_LOGI(TAG, "EXPLORE score=%.2f moving=%d bout=%d", score, moving, s_in_bout);
        s_last_score_log_ms = now;
    }
}

bool explore_command(const char *line)
{
    char key[16] = {0};
    float value = 0;
    if (strncmp(line, "explore", 7) == 0 && sscanf(line + 7, "%f", &value) != 1) {
        print_config();
        return true;
    }
    if (sscanf(line, "%15s %f", key, &value) != 2) {
        return false;
    }
    if (strcmp(key, "explore") == 0 && value > 0) {
        s_threshold = value;
    } else if (strcmp(key, "hold") == 0 && value >= 0) {
        s_hold_ms = (int)value;
    } else if (strcmp(key, "still") == 0 && value >= 0) {
        s_still_ms = (int)value;
    } else if (strcmp(key, "erefractory") == 0 && value >= 0) {
        s_refractory_ms = (int)value;
    } else {
        return false;
    }
    print_config();
    return true;
}

float explore_get_score(void)
{
    return s_score;
}

bool explore_is_moving(void)
{
    return s_moving;
}
