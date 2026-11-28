/*
 * Mocha turn sensor: detect full rotations of the board with the BMI270 gyro.
 * Each full turn on any axis emits "EVENT turn ..." on the console and pulses the motor.
 */

#include <math.h>
#include <stdbool.h>
#include <string.h>

#include "bsp/esp_mosaico.h"
#include "esp_log.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#include "explore.h"
#include "telemetry.h"
#include "wifi_telemetry.h"
#include "tilt.h"
#include "usb_console.h"

static const char *TAG = "mocha_turn";

#define SAMPLE_PERIOD_MS   10
#define CALIB_SAMPLES      150
#define CALIB_MAX_SPREAD   4.0f
#define CALIB_MAX_TRIES    5
#define WARMUP_MS          3000
#define DEADBAND_DPS       20.0f
#define STILL_DPS          6.0f
#define BIAS_TRACK_ALPHA   0.01f
#define STILL_TRACK_MS     500
#define TURN_DEG           360.0f
#define PROGRESS_DEG       90.0f
#define IDLE_RESET_MS      3000
#define STATUS_PERIOD_MS   5000
#define MOTOR_PULSE_MS     120

static const char AXIS_NAME[3] = {'x', 'y', 'z'};

static void motor_pulse(int ms)
{
    (void)bsp_motor_set(true);
    vTaskDelay(pdMS_TO_TICKS(ms));
    (void)bsp_motor_set(false);
}

void tilt_on_cycle(float tilt_deg, uint32_t duration_ms)
{
    telemetry_tilt_cycle(tilt_deg, duration_ms);
    motor_pulse(80);
}

void tilt_on_orientation(float pitch_deg, float roll_deg)
{
    telemetry_orientation(pitch_deg, roll_deg);
}

void explore_on_movement(uint32_t duration_ms)
{
    telemetry_explore_bout(duration_ms);
    motor_pulse(80);
}

static void app_command(const char *line)
{
    if (wifi_telemetry_command(line) || telemetry_command(line) || explore_command(line)) {
        return;
    }
    tilt_command(line);
}

static void set_neutral_from_accel(void)
{
    float sum[3] = {0};
    int n = 0;
    for (int i = 0; i < 20; i++) {
        float a[3];
        if (bsp_imu_get_accel(&a[0], &a[1], &a[2]) == ESP_OK) {
            for (int k = 0; k < 3; k++) {
                sum[k] += a[k];
            }
            n++;
        }
        vTaskDelay(pdMS_TO_TICKS(SAMPLE_PERIOD_MS));
    }
    if (n) {
        tilt_set_neutral(sum[0] / n, sum[1] / n, sum[2] / n);
    }
}

static bool calibrate_once(float bias[3], float *worst_spread)
{
    float sum[3] = {0};
    float lo[3] = {1e9f, 1e9f, 1e9f};
    float hi[3] = {-1e9f, -1e9f, -1e9f};
    int n = 0;
    int fails = 0;
    esp_err_t last_err = ESP_OK;
    for (int i = 0; i < CALIB_SAMPLES; i++) {
        float g[3];
        esp_err_t err = bsp_imu_get_gyro(&g[0], &g[1], &g[2]);
        if (err == ESP_OK) {
            for (int a = 0; a < 3; a++) {
                sum[a] += g[a];
                lo[a] = fminf(lo[a], g[a]);
                hi[a] = fmaxf(hi[a], g[a]);
            }
            n++;
        } else {
            fails++;
            last_err = err;
        }
        vTaskDelay(pdMS_TO_TICKS(SAMPLE_PERIOD_MS));
    }
    if (n < CALIB_SAMPLES / 2) {
        ESP_LOGE(TAG, "gyro read failed %d/%d times (last %s)", fails, CALIB_SAMPLES,
                 esp_err_to_name(last_err));
        *worst_spread = 1e9f;
        return false;
    }
    float worst = 0;
    int worst_axis = 0;
    for (int a = 0; a < 3; a++) {
        bias[a] = sum[a] / n;
        if (hi[a] - lo[a] > worst) {
            worst = hi[a] - lo[a];
            worst_axis = a;
        }
    }
    *worst_spread = worst;
    if (worst > CALIB_MAX_SPREAD) {
        ESP_LOGW(TAG, "gyro not settled (axis %c spread %.1f dps), retrying",
                 AXIS_NAME[worst_axis], worst);
        return false;
    }
    return true;
}

static void calibrate(float bias[3])
{
    ESP_LOGI(TAG, "warming up gyro, keep the board still");
    vTaskDelay(pdMS_TO_TICKS(WARMUP_MS));
    ESP_LOGI(TAG, "calibrating gyro bias");

    float best[3] = {0};
    float best_spread = 1e9f;
    for (int attempt = 1;; attempt++) {
        float b[3];
        float spread;
        if (calibrate_once(b, &spread)) {
            memcpy(bias, b, sizeof(b));
            break;
        }
        if (spread < best_spread) {
            best_spread = spread;
            memcpy(best, b, sizeof(b));
        }
        if (attempt >= CALIB_MAX_TRIES && best_spread < 1e8f) {
            ESP_LOGW(TAG, "using best calibration (spread %.1f dps); bias tracking will refine it",
                     best_spread);
            memcpy(bias, best, sizeof(best));
            break;
        }
        vTaskDelay(pdMS_TO_TICKS(200));
    }
    ESP_LOGI(TAG, "gyro bias dps: %+.2f %+.2f %+.2f", bias[0], bias[1], bias[2]);
}

void app_main(void)
{
    if (usb_console_init() != ESP_OK) {
        ESP_LOGW(TAG, "USB console unavailable, logging on UART0 only");
    }
    vTaskDelay(pdMS_TO_TICKS(1500));
    if (wifi_telemetry_init() != ESP_OK) {
        ESP_LOGW(TAG, "Wi-Fi telemetry unavailable");
    }
    telemetry_init();
    ESP_LOGW(TAG, "BOOT reset_reason=%d (1=poweron 3=sw 4=panic 5=int_wdt 6=task_wdt 7=wdt 9=brownout)",
             (int)esp_reset_reason());

    const bsp_imu_config_t config = BSP_IMU_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(bsp_motor_init());
    ESP_ERROR_CHECK(bsp_imu_init());
    ESP_ERROR_CHECK(bsp_imu_start(&config));
    vTaskDelay(pdMS_TO_TICKS(100));

    float bias[3];
    calibrate(bias);
    set_neutral_from_accel();
    usb_console_set_command_handler(app_command);
    motor_pulse(60);
    ESP_LOGI(TAG, "ready: turn the board one full rotation");

    float angle[3] = {0};
    int progress[3] = {0};
    int turns = 0;
    float peak[3] = {0};
    const float dt = SAMPLE_PERIOD_MS / 1000.0f;
    TickType_t last_motion = xTaskGetTickCount();
    TickType_t last_status = last_motion;
    TickType_t last_wake = last_motion;
    TickType_t still_since = last_motion;

    while (true) {
        float acc[3];
        const bool have_acc = bsp_imu_get_accel(&acc[0], &acc[1], &acc[2]) == ESP_OK;

        float g[3];
        if (bsp_imu_get_gyro(&g[0], &g[1], &g[2]) == ESP_OK) {
            const TickType_t now = xTaskGetTickCount();
            bool moving = false;

            bool still = true;
            for (int a = 0; a < 3; a++) {
                if (fabsf(g[a] - bias[a]) > STILL_DPS) {
                    still = false;
                }
            }
            if (have_acc) {
                tilt_update(acc[0], acc[1], acc[2], still);
                explore_update(acc[0], acc[1], acc[2]);
            }
            tilt_thresholds_t th;
            tilt_get_thresholds(&th);
            telemetry_tick(&th);
            if (!still) {
                still_since = now;
            } else if (now - still_since >= pdMS_TO_TICKS(STILL_TRACK_MS)) {
                for (int a = 0; a < 3; a++) {
                    bias[a] += BIAS_TRACK_ALPHA * (g[a] - bias[a]);
                }
            }

            for (int a = 0; a < 3; a++) {
                const float w = g[a] - bias[a];
                if (fabsf(w) > fabsf(peak[a])) {
                    peak[a] = w;
                }
                if (fabsf(w) < DEADBAND_DPS) {
                    continue;
                }
                moving = true;
                angle[a] += w * dt;

                const int q = (int)(fabsf(angle[a]) / PROGRESS_DEG);
                if (q > progress[a] && fabsf(angle[a]) < TURN_DEG) {
                    progress[a] = q;
                    ESP_LOGI(TAG, "EVENT progress axis=%c deg=%.0f", AXIS_NAME[a], angle[a]);
                }

                if (fabsf(angle[a]) >= TURN_DEG) {
                    turns++;
                    ESP_LOGI(TAG, "EVENT turn axis=%c dir=%s count=%d", AXIS_NAME[a],
                             angle[a] > 0 ? "ccw" : "cw", turns);
                    motor_pulse(MOTOR_PULSE_MS);
                    for (int b = 0; b < 3; b++) {
                        angle[b] = 0;
                        progress[b] = 0;
                    }
                    break;
                }
            }

            if (moving) {
                last_motion = now;
            } else if (now - last_motion > pdMS_TO_TICKS(IDLE_RESET_MS)) {
                for (int a = 0; a < 3; a++) {
                    angle[a] = 0;
                    progress[a] = 0;
                }
            }

            if (now - last_status >= pdMS_TO_TICKS(STATUS_PERIOD_MS)) {
                ESP_LOGI(TAG, "status angle=%+.0f %+.0f %+.0f peak_dps=%+.0f %+.0f %+.0f "
                         "bias=%+.1f %+.1f %+.1f turns=%d",
                         angle[0], angle[1], angle[2], peak[0], peak[1], peak[2],
                         bias[0], bias[1], bias[2], turns);
                peak[0] = peak[1] = peak[2] = 0;
                last_status = now;
            }
        }
        xTaskDelayUntil(&last_wake, pdMS_TO_TICKS(SAMPLE_PERIOD_MS));
    }
}
