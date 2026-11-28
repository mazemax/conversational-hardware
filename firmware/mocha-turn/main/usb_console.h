#pragma once

#include "esp_err.h"

esp_err_t usb_console_init(void);

typedef void (*usb_console_cmd_cb_t)(const char *line);

void usb_console_set_command_handler(usb_console_cmd_cb_t cb);
