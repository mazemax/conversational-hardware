#pragma once

#include <stdbool.h>

#include "esp_err.h"

esp_err_t wifi_telemetry_init(void);

/* Console hook for wifi/url/session/wifistatus. Returns true if the line was handled. */
bool wifi_telemetry_command(const char *line);

bool wifi_telemetry_ready(void);

/* Non-blocking. Drops the oldest queued message when full. */
void wifi_telemetry_post(const char *json);

int wifi_telemetry_rssi(void);

/* NULL when no session is set. */
const char *wifi_telemetry_session(void);

/* Quest state echoed by the server ("active", "paused", ...); "" until known. */
const char *wifi_telemetry_quest_state(void);
