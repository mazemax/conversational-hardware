/*
 * On-device Mocha screen. Sensor code only writes the shared state below;
 * an LVGL timer (LVGL task) reads it and updates widgets, so a display flush
 * never blocks the 100 Hz sensor loop.
 */

#include <stdio.h>
#include <string.h>

#include "bsp/esp_mosaico.h"
#include "esp_check.h"
#include "esp_log.h"
#include "lvgl.h"

#include "ui.h"

static const char *TAG = "mocha_ui";

#define COLOR_BG      0xFAF0D7
#define COLOR_INK     0x12204F
#define COLOR_MUTED   0x6B6F86
#define COLOR_TEAL    0x1FB5AC
#define COLOR_TEAL_HI 0x7FE3DC
#define COLOR_AMBER   0xF2891F
#define COLOR_CARD    0xF4E2B8
#define ORB_SIZE      150
#define ORB_PULSE     196
#define REFRESH_MS    50

static struct {
    volatile float activity;
    volatile bool moving;
    volatile uint32_t count;
    volatile bool wifi;
    volatile int rssi;
    char mode[8];
    char status[32];
} s_state = {.mode = "explore", .status = "Warming up..."};

static struct {
    lv_obj_t *orb;
    lv_obj_t *mode;
    lv_obj_t *count;
    lv_obj_t *meter;
    lv_obj_t *motion;
    lv_obj_t *link;
    lv_obj_t *status;
    uint32_t shown_count;
} s_ui;

static bool s_ready;

static lv_obj_t *make_label(lv_obj_t *parent, const char *text, const lv_font_t *font,
                            uint32_t color)
{
    lv_obj_t *obj = lv_label_create(parent);
    lv_label_set_text(obj, text);
    lv_obj_set_style_text_font(obj, font, 0);
    lv_obj_set_style_text_color(obj, lv_color_hex(color), 0);
    return obj;
}

static void orb_size_cb(void *obj, int32_t v)
{
    lv_obj_set_size(obj, v, v);
}

static void pulse_orb(void)
{
    lv_anim_t a;
    lv_anim_init(&a);
    lv_anim_set_var(&a, s_ui.orb);
    lv_anim_set_exec_cb(&a, orb_size_cb);
    lv_anim_set_values(&a, ORB_PULSE, ORB_SIZE);
    lv_anim_set_duration(&a, 600);
    lv_anim_set_path_cb(&a, lv_anim_path_ease_out);
    lv_anim_start(&a);
}

static void refresh_cb(lv_timer_t *timer)
{
    (void)timer;
    char buf[48];

    const uint32_t count = s_state.count;
    if (count != s_ui.shown_count) {
        s_ui.shown_count = count;
        snprintf(buf, sizeof(buf), "%u", (unsigned)count);
        lv_label_set_text(s_ui.count, buf);
        pulse_orb();
    }

    const bool moving = s_state.moving;
    lv_obj_set_style_bg_color(s_ui.orb, lv_color_hex(moving ? COLOR_TEAL_HI : COLOR_TEAL), 0);
    int pct = (int)(s_state.activity * 100.0f);
    pct = pct < 0 ? 0 : (pct > 100 ? 100 : pct);
    lv_bar_set_value(s_ui.meter, pct, LV_ANIM_ON);
    lv_label_set_text(s_ui.motion, moving ? "MOVING" : "STILL");
    lv_obj_set_style_text_color(s_ui.motion, lv_color_hex(moving ? COLOR_TEAL : COLOR_MUTED), 0);

    snprintf(buf, sizeof(buf), "%s MODE", strcmp(s_state.mode, "tilt") == 0 ? "TILT" : "EXPLORE");
    lv_label_set_text(s_ui.mode, buf);

    if (s_state.wifi) {
        snprintf(buf, sizeof(buf), "Wi-Fi  %d dBm", s_state.rssi);
    } else {
        snprintf(buf, sizeof(buf), "USB");
    }
    lv_label_set_text(s_ui.link, buf);
    lv_label_set_text(s_ui.status, s_state.status);
}

esp_err_t ui_init(void)
{
    bsp_display_config_t config = BSP_DISPLAY_DEFAULT_CONFIG();
    ESP_RETURN_ON_FALSE(bsp_display_start_with_config(&config), ESP_FAIL, TAG, "display start failed");
    bsp_display_brightness_set(70);
    ESP_RETURN_ON_FALSE(bsp_display_lock(-1), ESP_ERR_TIMEOUT, TAG, "display lock failed");

    lv_obj_t *scr = lv_screen_active();
    lv_obj_set_style_bg_color(scr, lv_color_hex(COLOR_BG), 0);
    lv_obj_set_style_bg_opa(scr, LV_OPA_COVER, 0);
    lv_obj_remove_flag(scr, LV_OBJ_FLAG_SCROLLABLE);

    lv_obj_t *title = make_label(scr, "MOCHA", &lv_font_montserrat_48, COLOR_INK);
    lv_obj_align(title, LV_ALIGN_TOP_LEFT, 28, 22);

    lv_obj_t *badge = lv_obj_create(scr);
    lv_obj_set_size(badge, LV_SIZE_CONTENT, LV_SIZE_CONTENT);
    lv_obj_set_style_bg_color(badge, lv_color_hex(COLOR_INK), 0);
    lv_obj_set_style_radius(badge, 8, 0);
    lv_obj_set_style_border_width(badge, 0, 0);
    lv_obj_set_style_pad_hor(badge, 12, 0);
    lv_obj_set_style_pad_ver(badge, 6, 0);
    lv_obj_align(badge, LV_ALIGN_TOP_RIGHT, -24, 34);
    make_label(badge, "LIVE DEVICE", &lv_font_montserrat_16, 0xFFFFFF);

    s_ui.mode = make_label(scr, "EXPLORE MODE", &lv_font_montserrat_16, COLOR_MUTED);
    lv_obj_align(s_ui.mode, LV_ALIGN_TOP_LEFT, 30, 84);

    s_ui.orb = lv_obj_create(scr);
    lv_obj_set_size(s_ui.orb, ORB_SIZE, ORB_SIZE);
    lv_obj_set_style_radius(s_ui.orb, LV_RADIUS_CIRCLE, 0);
    lv_obj_set_style_bg_color(s_ui.orb, lv_color_hex(COLOR_TEAL), 0);
    lv_obj_set_style_border_width(s_ui.orb, 0, 0);
    lv_obj_set_style_shadow_width(s_ui.orb, 40, 0);
    lv_obj_set_style_shadow_color(s_ui.orb, lv_color_hex(COLOR_TEAL), 0);
    lv_obj_set_style_shadow_opa(s_ui.orb, LV_OPA_40, 0);
    lv_obj_remove_flag(s_ui.orb, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_align(s_ui.orb, LV_ALIGN_CENTER, -90, -6);

    s_ui.count = make_label(scr, "0", &lv_font_montserrat_48, COLOR_INK);
    lv_obj_align(s_ui.count, LV_ALIGN_CENTER, 110, -26);
    lv_obj_t *count_caption = make_label(scr, "WONDERS", &lv_font_montserrat_16, COLOR_MUTED);
    lv_obj_align_to(count_caption, s_ui.count, LV_ALIGN_OUT_BOTTOM_MID, 0, 6);

    lv_obj_t *card = lv_obj_create(scr);
    lv_obj_set_size(card, 424, 96);
    lv_obj_set_style_bg_color(card, lv_color_hex(COLOR_CARD), 0);
    lv_obj_set_style_border_width(card, 0, 0);
    lv_obj_set_style_radius(card, 16, 0);
    lv_obj_remove_flag(card, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_align(card, LV_ALIGN_BOTTOM_MID, 0, -62);

    lv_obj_t *meter_caption = make_label(card, "MOVEMENT", &lv_font_montserrat_16, COLOR_MUTED);
    lv_obj_align(meter_caption, LV_ALIGN_TOP_LEFT, 0, 0);
    s_ui.motion = make_label(card, "STILL", &lv_font_montserrat_16, COLOR_MUTED);
    lv_obj_align(s_ui.motion, LV_ALIGN_TOP_RIGHT, 0, 0);

    s_ui.meter = lv_bar_create(card);
    lv_obj_set_size(s_ui.meter, 392, 22);
    lv_bar_set_range(s_ui.meter, 0, 100);
    lv_obj_set_style_bg_color(s_ui.meter, lv_color_hex(0xE7CF99), LV_PART_MAIN);
    lv_obj_set_style_bg_color(s_ui.meter, lv_color_hex(COLOR_AMBER), LV_PART_INDICATOR);
    lv_obj_align(s_ui.meter, LV_ALIGN_BOTTOM_MID, 0, -2);

    s_ui.link = make_label(scr, "USB", &lv_font_montserrat_16, COLOR_INK);
    lv_obj_align(s_ui.link, LV_ALIGN_BOTTOM_RIGHT, -28, -24);
    s_ui.status = make_label(scr, s_state.status, &lv_font_montserrat_16, COLOR_MUTED);
    lv_obj_align(s_ui.status, LV_ALIGN_BOTTOM_LEFT, 28, -24);

    lv_timer_create(refresh_cb, REFRESH_MS, NULL);
    bsp_display_unlock();
    s_ready = true;
    ESP_LOGI(TAG, "screen ready");
    return ESP_OK;
}

void ui_set_activity(float level, bool moving)
{
    s_state.activity = level;
    s_state.moving = moving;
}

void ui_movement(uint32_t count)
{
    s_state.count = count;
}

void ui_set_mode(const char *mode)
{
    strlcpy(s_state.mode, mode, sizeof(s_state.mode));
}

void ui_set_link(bool wifi, int rssi)
{
    s_state.wifi = wifi;
    s_state.rssi = rssi;
}

void ui_set_status(const char *text)
{
    strlcpy(s_state.status, text, sizeof(s_state.status));
}

bool ui_ready(void)
{
    return s_ready;
}
