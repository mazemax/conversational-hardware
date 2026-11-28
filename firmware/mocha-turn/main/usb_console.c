#include <stdarg.h>
#include <stdio.h>
#include <string.h>

#include "esp_check.h"
#include "esp_log.h"
#include "esp_private/usb_phy.h"
#include "esp_system.h"
#include "soc/lp_system_reg.h"
#include "soc/soc.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "tusb.h"

#include "usb_console.h"

static const char *TAG = "usb_console";
static usb_phy_handle_t s_phy;
static vprintf_like_t s_uart_vprintf;
static usb_console_cmd_cb_t s_cmd_cb;

void usb_console_set_command_handler(usb_console_cmd_cb_t cb)
{
    s_cmd_cb = cb;
}

static void tusb_task(void *arg)
{
    (void)arg;
    while (true) {
        tud_task();
    }
}

static int log_to_cdc(const char *fmt, va_list args)
{
    char buf[256];
    va_list copy;
    va_copy(copy, args);
    int len = vsnprintf(buf, sizeof(buf), fmt, copy);
    va_end(copy);

    if (len > 0 && tud_cdc_connected()) {
        if (len >= (int)sizeof(buf)) {
            len = sizeof(buf) - 1;
        }
        tud_cdc_write(buf, (uint32_t)len);
        tud_cdc_write_flush();
    }
    return s_uart_vprintf ? s_uart_vprintf(fmt, args) : len;
}

static void handle_command(const char *cmd)
{
    if (strncmp(cmd, "dfu", 3) == 0) {
        ESP_LOGW(TAG, "rebooting into ROM download mode");
        vTaskDelay(pdMS_TO_TICKS(100));
        REG_SET_BIT(LP_SYSTEM_REG_SYS_CTRL_REG, LP_SYSTEM_REG_FORCE_DOWNLOAD_BOOT);
        esp_restart();
    } else if (strncmp(cmd, "reboot", 6) == 0) {
        ESP_LOGW(TAG, "rebooting");
        vTaskDelay(pdMS_TO_TICKS(100));
        esp_restart();
    } else if (s_cmd_cb) {
        s_cmd_cb(cmd);
    }
}

void tud_cdc_rx_cb(uint8_t itf)
{
    static char line[160];
    static size_t len;
    uint8_t buf[64];
    uint32_t n = tud_cdc_n_read(itf, buf, sizeof(buf));
    for (uint32_t i = 0; i < n; i++) {
        char c = (char)buf[i];
        if (c == '\r' || c == '\n') {
            line[len] = '\0';
            if (len) {
                handle_command(line);
            }
            len = 0;
        } else if (len < sizeof(line) - 1) {
            line[len++] = c;
        }
    }
}

esp_err_t usb_console_init(void)
{
    usb_phy_config_t phy_conf = {
        .controller = USB_PHY_CTRL_OTG,
        .target = USB_PHY_TARGET_UTMI,
        .otg_mode = USB_OTG_MODE_DEVICE,
        .otg_speed = USB_PHY_SPEED_HIGH,
    };
    ESP_RETURN_ON_ERROR(usb_new_phy(&phy_conf, &s_phy), TAG, "USB PHY init failed");
    ESP_RETURN_ON_FALSE(tusb_init(), ESP_FAIL, TAG, "TinyUSB init failed");
    ESP_RETURN_ON_FALSE(xTaskCreate(tusb_task, "tusb", 4096, NULL, 5, NULL) == pdPASS,
                        ESP_ERR_NO_MEM, TAG, "TinyUSB task create failed");
    s_uart_vprintf = esp_log_set_vprintf(log_to_cdc);
    return ESP_OK;
}
