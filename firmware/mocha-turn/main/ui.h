#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "esp_err.h"

esp_err_t ui_init(void);
bool ui_ready(void);

/* Thread-safe setters: store state only; the LVGL timer applies it. */
void ui_set_activity(float level, bool moving);
void ui_movement(uint32_t count);
void ui_set_mode(const char *mode);
void ui_set_link(bool wifi, int rssi);
void ui_set_status(const char *text);
