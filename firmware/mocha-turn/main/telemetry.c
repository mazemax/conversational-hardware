/*
 * Builds TelemetryMessage JSON (mocha/lib/types.ts) and sends it over Wi-Fi.
 * Every message carries inputSource "live". Movement seq persists in NVS so it
 * stays monotonic across reboots; ts uses SNTP wall time once synced.
 */

#include <stdio.h>
#include <string.h>
#include <sys/time.h>

#include "esp_log.h"
#include "esp_netif_sntp.h"
#include "esp_timer.h"
#include "nvs.h"

#include "telemetry.h"
#include "wifi_telemetry.h"

static const char *TAG = "mocha_tx";

#define ORIENT_PERIOD_MS  100
#define STATE_PERIOD_MS   2000
#define NVS_NS            "mocha"

static char s_mode[8] = "explore";
static uint32_t s_seq;
static int64_t s_last_orient_ms;
static int64_t s_last_state_ms;
static bool s_sntp_started;

static int64_t uptime_ms(void)
{
    return esp_timer_get_time() / 1000;
}

static long long wall_ms(void)
{
    struct timeval tv;
    gettimeofday(&tv, NULL);
    if (tv.tv_sec > 1700000000) {
        return (long long)tv.tv_sec * 1000 + tv.tv_usec / 1000;
    }
    return uptime_ms();
}

static void session_field(char *buf, size_t len)
{
    const char *sid = wifi_telemetry_session();
    if (sid) {
        snprintf(buf, len, ",\"sessionId\":\"%s\"", sid);
    } else {
        buf[0] = '\0';
    }
}

static void save_u32(const char *key, uint32_t v)
{
    nvs_handle_t h;
    if (nvs_open(NVS_NS, NVS_READWRITE, &h) == ESP_OK) {
        nvs_set_u32(h, key, v);
        nvs_commit(h);
        nvs_close(h);
    }
}

void telemetry_init(void)
{
    nvs_handle_t h;
    if (nvs_open(NVS_NS, NVS_READWRITE, &h) == ESP_OK) {
        uint32_t seq = 0;
        if (nvs_get_u32(h, "seq", &seq) == ESP_OK) {
            s_seq = seq + 1;
        }
        size_t len = sizeof(s_mode);
        char mode[8];
        if (nvs_get_str(h, "mode", mode, &len) == ESP_OK &&
                (strcmp(mode, "tilt") == 0 || strcmp(mode, "explore") == 0)) {
            strcpy(s_mode, mode);
        }
        nvs_close(h);
    }
    ESP_LOGI(TAG, "TX mode=%s next_seq=%u", s_mode, (unsigned)(s_seq + 1));
}

static void maybe_start_sntp(void)
{
    if (!s_sntp_started && wifi_telemetry_ready()) {
        esp_sntp_config_t cfg = ESP_NETIF_SNTP_DEFAULT_CONFIG("pool.ntp.org");
        if (esp_netif_sntp_init(&cfg) == ESP_OK) {
            s_sntp_started = true;
        }
    }
}

static void send_movement(const char *mode, uint32_t duration_ms, float tilt_deg, bool has_tilt)
{
    if (strcmp(mode, s_mode) != 0 || !wifi_telemetry_ready()) {
        return;
    }
    s_seq++;
    save_u32("seq", s_seq);
    char sid[64];
    session_field(sid, sizeof(sid));
    char meta[64];
    if (has_tilt) {
        snprintf(meta, sizeof(meta), "{\"tiltDeg\":%.1f,\"durationMs\":%u}", tilt_deg,
                 (unsigned)duration_ms);
    } else {
        snprintf(meta, sizeof(meta), "{\"durationMs\":%u}", (unsigned)duration_ms);
    }
    const bool suppressed = telemetry_movement_gated();
    char json[256];
    snprintf(json, sizeof(json),
             "{\"type\":\"movement\",\"seq\":%u,\"mode\":\"%s\",\"ts\":%lld,"
             "\"inputSource\":\"live\"%s,\"meta\":%s%s}",
             (unsigned)s_seq, mode, wall_ms(), suppressed ? ",\"suppressed\":true" : "", meta,
             sid);
    wifi_telemetry_post(json);
    ESP_LOGI(TAG, "TX movement seq=%u mode=%s%s", (unsigned)s_seq, mode,
             suppressed ? " suppressed" : "");
}

void telemetry_tilt_cycle(float tilt_deg, uint32_t duration_ms)
{
    send_movement("tilt", duration_ms, tilt_deg, true);
}

void telemetry_explore_bout(uint32_t duration_ms)
{
    send_movement("explore", duration_ms, 0, false);
}

void telemetry_orientation(float pitch_deg, float roll_deg)
{
    const int64_t now = uptime_ms();
    if (now - s_last_orient_ms < ORIENT_PERIOD_MS || !wifi_telemetry_ready()) {
        return;
    }
    s_last_orient_ms = now;
    char sid[64];
    session_field(sid, sizeof(sid));
    char json[192];
    snprintf(json, sizeof(json),
             "{\"type\":\"orientation\",\"pitchDeg\":%.1f,\"rollDeg\":%.1f,\"ts\":%lld,"
             "\"inputSource\":\"live\"%s}",
             pitch_deg, roll_deg, wall_ms(), sid);
    wifi_telemetry_post(json);
}

void telemetry_tick(const tilt_thresholds_t *th)
{
    maybe_start_sntp();
    const int64_t now = uptime_ms();
    if (now - s_last_state_ms < STATE_PERIOD_MS || !wifi_telemetry_ready()) {
        return;
    }
    s_last_state_ms = now;
    char sid[64];
    session_field(sid, sizeof(sid));
    char json[320];
    snprintf(json, sizeof(json),
             "{\"type\":\"state\",\"ts\":%lld,\"inputSource\":\"live\",\"audioPath\":\"web\","
             "\"wifiRssi\":%d,\"thresholds\":{\"tiltDeg\":%.1f,\"stabilityMs\":%d,"
             "\"returnMs\":%d,\"refractoryMs\":%d}%s}",
             wall_ms(), wifi_telemetry_rssi(), th->tilt_deg, th->stability_ms, th->return_ms,
             th->refractory_ms, sid);
    wifi_telemetry_post(json);
}

bool telemetry_command(const char *line)
{
    if (strncmp(line, "mode", 4) != 0) {
        return false;
    }
    const char *arg = line + 4;
    while (*arg == ' ') {
        arg++;
    }
    if (strcmp(arg, "tilt") == 0 || strcmp(arg, "explore") == 0) {
        strcpy(s_mode, arg);
        nvs_handle_t h;
        if (nvs_open(NVS_NS, NVS_READWRITE, &h) == ESP_OK) {
            nvs_set_str(h, "mode", s_mode);
            nvs_commit(h);
            nvs_close(h);
        }
    }
    ESP_LOGI(TAG, "TX mode=%s (wifi posts only this mode's movements)", s_mode);
    return true;
}

const char *telemetry_get_mode(void)
{
    return s_mode;
}

bool telemetry_movement_gated(void)
{
    const char *q = wifi_telemetry_quest_state();
    return strcmp(q, "paused") == 0 || strcmp(q, "stopped") == 0;
}
