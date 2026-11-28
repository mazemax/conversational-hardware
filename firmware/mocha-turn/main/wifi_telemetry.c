#include "wifi_telemetry.h"

#include <stdio.h>
#include <string.h>

#include "esp_event.h"
#include "esp_http_client.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "nvs.h"
#include "nvs_flash.h"

#define NVS_NS            "mocha"
#define JSON_MAX          384
#define QUEUE_DEPTH       8
#define URL_MAX           128
#define SESSION_MAX       64
#define BODY_LOG_MAX      200
#define HTTP_TIMEOUT_MS   2000
#define BACKOFF_MIN_MS    1000
#define BACKOFF_MAX_MS    30000
#define ERR_LOG_PERIOD_US (5 * 1000 * 1000)
#define CONNECTED_BIT     BIT0
#define RSSI_PERIOD_MS    1000
#define QUEST_MAX         12

typedef struct {
    char json[JSON_MAX];
} tx_msg_t;

typedef struct {
    char buf[BODY_LOG_MAX + 1];
    int len;
} resp_body_t;

static const char *TAG = "wifi_tel";

static EventGroupHandle_t s_events;
static QueueHandle_t s_queue;
static SemaphoreHandle_t s_lock;
static esp_timer_handle_t s_reconnect_timer;
static esp_netif_t *s_netif;

static char s_ssid[33];
static char s_pass[65];
static char s_url[URL_MAX];
static uint32_t s_url_gen;
static char s_session[2][SESSION_MAX];
static volatile int s_session_idx = -1;
static uint32_t s_backoff_ms = BACKOFF_MIN_MS;
static volatile bool s_reconfiguring;
static bool s_started;
static volatile int s_rssi;
static char s_quest[QUEST_MAX];

static void refresh_rssi(void)
{
    wifi_ap_record_t ap;
    const bool connected = s_events && (xEventGroupGetBits(s_events) & CONNECTED_BIT);
    s_rssi = connected && esp_wifi_sta_get_ap_info(&ap) == ESP_OK ? ap.rssi : 0;
}

static void lock(void) { xSemaphoreTake(s_lock, portMAX_DELAY); }
static void unlock(void) { xSemaphoreGive(s_lock); }

static void nvs_load_str(nvs_handle_t h, const char *key, char *out, size_t cap)
{
    size_t len = cap;
    if (nvs_get_str(h, key, out, &len) != ESP_OK) {
        out[0] = '\0';
    }
}

static esp_err_t nvs_save_strs(const char *k1, const char *v1, const char *k2, const char *v2)
{
    nvs_handle_t h;
    esp_err_t err = nvs_open(NVS_NS, NVS_READWRITE, &h);
    if (err != ESP_OK) {
        return err;
    }
    err = nvs_set_str(h, k1, v1);
    if (err == ESP_OK && k2) {
        err = nvs_set_str(h, k2, v2);
    }
    if (err == ESP_OK) {
        err = nvs_commit(h);
    }
    nvs_close(h);
    return err;
}

static void apply_sta_config(void)
{
    wifi_config_t cfg = {0};
    lock();
    strlcpy((char *)cfg.sta.ssid, s_ssid, sizeof(cfg.sta.ssid));
    strlcpy((char *)cfg.sta.password, s_pass, sizeof(cfg.sta.password));
    cfg.sta.threshold.authmode = s_pass[0] ? WIFI_AUTH_WPA2_PSK : WIFI_AUTH_OPEN;
    unlock();
    cfg.sta.sae_pwe_h2e = WPA3_SAE_PWE_BOTH;
    cfg.sta.scan_method = WIFI_ALL_CHANNEL_SCAN;
    cfg.sta.sort_method = WIFI_CONNECT_AP_BY_SIGNAL;
    esp_err_t err = esp_wifi_set_config(WIFI_IF_STA, &cfg);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "WIFI set_config failed: %s", esp_err_to_name(err));
    }
}

static void try_connect(void)
{
    if (!s_ssid[0]) {
        return;
    }
    esp_err_t err = esp_wifi_connect();
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "WIFI connect failed: %s", esp_err_to_name(err));
    }
}

static void reconnect_timer_cb(void *arg)
{
    (void)arg;
    try_connect();
}

static void schedule_reconnect(void)
{
    esp_timer_stop(s_reconnect_timer);
    esp_timer_start_once(s_reconnect_timer, (uint64_t)s_backoff_ms * 1000);
    s_backoff_ms = s_backoff_ms * 2 > BACKOFF_MAX_MS ? BACKOFF_MAX_MS : s_backoff_ms * 2;
}

static void on_wifi_event(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    (void)arg;
    if (base == WIFI_EVENT && id == WIFI_EVENT_STA_START) {
        s_started = true;
        try_connect();
    } else if (base == WIFI_EVENT && id == WIFI_EVENT_STA_DISCONNECTED) {
        const wifi_event_sta_disconnected_t *ev = data;
        const bool was_connected = xEventGroupGetBits(s_events) & CONNECTED_BIT;
        xEventGroupClearBits(s_events, CONNECTED_BIT);
        s_rssi = 0;
        if (s_reconfiguring && ev->reason == WIFI_REASON_ASSOC_LEAVE) {
            s_reconfiguring = false;
            return;
        }
        if (was_connected || s_backoff_ms == BACKOFF_MIN_MS) {
            ESP_LOGW(TAG, "WIFI disconnected reason=%d", ev->reason);
        }
        schedule_reconnect();
    } else if (base == IP_EVENT && id == IP_EVENT_STA_GOT_IP) {
        const ip_event_got_ip_t *ev = data;
        s_backoff_ms = BACKOFF_MIN_MS;
        xEventGroupSetBits(s_events, CONNECTED_BIT);
        refresh_rssi();
        ESP_LOGI(TAG, "WIFI connected ip=" IPSTR " rssi=%d", IP2STR(&ev->ip_info.ip), s_rssi);
    }
}

static esp_err_t on_http_event(esp_http_client_event_t *evt)
{
    resp_body_t *body = evt->user_data;
    if (evt->event_id == HTTP_EVENT_ON_DATA && body && evt->data_len > 0) {
        int room = BODY_LOG_MAX - body->len;
        int n = evt->data_len < room ? evt->data_len : room;
        if (n > 0) {
            memcpy(body->buf + body->len, evt->data, n);
            body->len += n;
            body->buf[body->len] = '\0';
        }
    }
    return ESP_OK;
}

static void update_quest_state(const char *body)
{
    static const char key[] = "\"questState\":";
    const char *p = strstr(body, key);
    if (!p) {
        return;
    }
    p += sizeof(key) - 1;
    char next[QUEST_MAX] = "";
    if (*p == '"') {
        p++;
        size_t n = 0;
        while (p[n] && p[n] != '"' && n < QUEST_MAX - 1) {
            n++;
        }
        memcpy(next, p, n);
        next[n] = '\0';
    }
    lock();
    const bool changed = strcmp(next, s_quest) != 0;
    if (changed) {
        strlcpy(s_quest, next, sizeof(s_quest));
    }
    unlock();
    if (changed) {
        ESP_LOGI(TAG, "QUEST state=%s", next[0] ? next : "none");
    }
}

static void sender_task(void *arg)
{
    (void)arg;
    static tx_msg_t msg;
    static resp_body_t body;
    esp_http_client_handle_t client = NULL;
    uint32_t client_gen = 0;
    int64_t last_err_log = 0;
    uint32_t failures = 0;
    int64_t last_rssi = 0;

    while (true) {
        const bool got = xQueueReceive(s_queue, &msg, pdMS_TO_TICKS(RSSI_PERIOD_MS)) == pdTRUE;
        const int64_t t = esp_timer_get_time();
        if (t - last_rssi >= RSSI_PERIOD_MS * 1000LL) {
            refresh_rssi();
            last_rssi = t;
        }
        if (!got) {
            continue;
        }
        if (!wifi_telemetry_ready()) {
            continue;
        }

        lock();
        const uint32_t gen = s_url_gen;
        char endpoint[URL_MAX + 16];
        snprintf(endpoint, sizeof(endpoint), "%s/api/telemetry", s_url);
        unlock();

        if (client && client_gen != gen) {
            esp_http_client_cleanup(client);
            client = NULL;
        }
        if (!client) {
            const esp_http_client_config_t cfg = {
                .url = endpoint,
                .method = HTTP_METHOD_POST,
                .timeout_ms = HTTP_TIMEOUT_MS,
                .keep_alive_enable = true,
                .disable_auto_redirect = true,
                .event_handler = on_http_event,
                .user_data = &body,
            };
            client = esp_http_client_init(&cfg);
            if (!client) {
                ESP_LOGE(TAG, "WIFI http client init failed");
                vTaskDelay(pdMS_TO_TICKS(1000));
                continue;
            }
            esp_http_client_set_header(client, "Content-Type", "application/json");
            client_gen = gen;
        }

        body.len = 0;
        body.buf[0] = '\0';
        esp_http_client_set_post_field(client, msg.json, (int)strlen(msg.json));
        esp_err_t err = esp_http_client_perform(client);
        const int64_t now = esp_timer_get_time();
        if (err != ESP_OK) {
            failures++;
            if (now - last_err_log >= ERR_LOG_PERIOD_US) {
                ESP_LOGW(TAG, "WIFI post failed: %s (failures=%lu)", esp_err_to_name(err),
                         (unsigned long)failures);
                last_err_log = now;
            }
            esp_http_client_close(client);
            continue;
        }
        const int status = esp_http_client_get_status_code(client);
        if (status < 200 || status >= 300) {
            failures++;
            if (now - last_err_log >= ERR_LOG_PERIOD_US) {
                ESP_LOGW(TAG, "WIFI post status=%d body=%s", status, body.buf);
                last_err_log = now;
            }
        } else {
            failures = 0;
            update_quest_state(body.buf);
        }
    }
}

esp_err_t wifi_telemetry_init(void)
{
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        err = nvs_flash_init();
    }
    if (err != ESP_OK) {
        return err;
    }

    s_events = xEventGroupCreate();
    s_queue = xQueueCreate(QUEUE_DEPTH, sizeof(tx_msg_t));
    s_lock = xSemaphoreCreateMutex();
    if (!s_events || !s_queue || !s_lock) {
        return ESP_ERR_NO_MEM;
    }

    nvs_handle_t h;
    if (nvs_open(NVS_NS, NVS_READONLY, &h) == ESP_OK) {
        nvs_load_str(h, "ssid", s_ssid, sizeof(s_ssid));
        nvs_load_str(h, "pass", s_pass, sizeof(s_pass));
        nvs_load_str(h, "url", s_url, sizeof(s_url));
        nvs_close(h);
    }

    err = esp_netif_init();
    if (err != ESP_OK) {
        return err;
    }
    err = esp_event_loop_create_default();
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
        return err;
    }
    s_netif = esp_netif_create_default_wifi_sta();

    const esp_timer_create_args_t targs = {
        .callback = reconnect_timer_cb,
        .name = "wifi_reconn",
    };
    err = esp_timer_create(&targs, &s_reconnect_timer);
    if (err != ESP_OK) {
        return err;
    }

    wifi_init_config_t wcfg = WIFI_INIT_CONFIG_DEFAULT();
    err = esp_wifi_init(&wcfg);
    if (err != ESP_OK) {
        return err;
    }
    esp_event_handler_register(WIFI_EVENT, ESP_EVENT_ANY_ID, on_wifi_event, NULL);
    esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP, on_wifi_event, NULL);
    esp_wifi_set_storage(WIFI_STORAGE_RAM);
    esp_wifi_set_mode(WIFI_MODE_STA);
    apply_sta_config();
    err = esp_wifi_start();
    if (err != ESP_OK) {
        return err;
    }
    esp_wifi_set_ps(WIFI_PS_NONE);

    if (xTaskCreate(sender_task, "wifi_tx", 6144, NULL, 3, NULL) != pdPASS) {
        return ESP_ERR_NO_MEM;
    }

    if (!s_ssid[0]) {
        ESP_LOGW(TAG, "WIFI no credentials; use: wifi <ssid> <password>");
    }
    if (!s_url[0]) {
        ESP_LOGW(TAG, "WIFI no url; use: url http://<host>:<port>");
    }
    return ESP_OK;
}

static void log_status(void)
{
    char ip[16] = "0.0.0.0";
    esp_netif_ip_info_t info;
    const bool connected = xEventGroupGetBits(s_events) & CONNECTED_BIT;
    if (connected && esp_netif_get_ip_info(s_netif, &info) == ESP_OK) {
        snprintf(ip, sizeof(ip), IPSTR, IP2STR(&info.ip));
    }
    refresh_rssi();
    lock();
    ESP_LOGI(TAG, "WIFI status connected=%d ip=%s rssi=%d url=%s", connected ? 1 : 0, ip,
             wifi_telemetry_rssi(), s_url[0] ? s_url : "-");
    unlock();
}

static void cmd_wifi(const char *args)
{
    while (*args == ' ') {
        args++;
    }
    const char *sp = strchr(args, ' ');
    const size_t ssid_len = sp ? (size_t)(sp - args) : strlen(args);
    const char *pass = sp ? sp + 1 : "";
    if (ssid_len == 0 || ssid_len >= sizeof(s_ssid) || strlen(pass) >= sizeof(s_pass)) {
        ESP_LOGW(TAG, "WIFI usage: wifi <ssid> <password> (ssid<=32, password<=64)");
        return;
    }

    lock();
    memcpy(s_ssid, args, ssid_len);
    s_ssid[ssid_len] = '\0';
    strlcpy(s_pass, pass, sizeof(s_pass));
    unlock();

    esp_err_t err = nvs_save_strs("ssid", s_ssid, "pass", s_pass);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "WIFI save failed: %s", esp_err_to_name(err));
    }
    ESP_LOGI(TAG, "WIFI credentials saved ssid=%s, connecting", s_ssid);

    esp_timer_stop(s_reconnect_timer);
    s_backoff_ms = BACKOFF_MIN_MS;
    if (xEventGroupGetBits(s_events) & CONNECTED_BIT) {
        s_reconfiguring = true;
    }
    esp_wifi_disconnect();
    apply_sta_config();
    if (s_started) {
        try_connect();
    }
}

static void cmd_url(const char *args)
{
    while (*args == ' ') {
        args++;
    }
    size_t len = strlen(args);
    while (len && (args[len - 1] == '/' || args[len - 1] == ' ')) {
        len--;
    }
    if (len == 0 || len >= URL_MAX || strncmp(args, "http", 4) != 0) {
        ESP_LOGW(TAG, "WIFI usage: url http://<host>:<port>");
        return;
    }
    lock();
    memcpy(s_url, args, len);
    s_url[len] = '\0';
    s_url_gen++;
    unlock();
    esp_err_t err = nvs_save_strs("url", s_url, NULL, NULL);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "WIFI url save failed: %s", esp_err_to_name(err));
    }
    ESP_LOGI(TAG, "WIFI url=%s", s_url);
}

static void cmd_session(const char *args)
{
    while (*args == ' ') {
        args++;
    }
    if (*args == '\0' || strcmp(args, "clear") == 0) {
        s_session_idx = -1;
        ESP_LOGI(TAG, "WIFI session cleared");
        return;
    }
    if (strlen(args) >= SESSION_MAX) {
        ESP_LOGW(TAG, "WIFI session id too long (max %d)", SESSION_MAX - 1);
        return;
    }
    const int next = s_session_idx == 0 ? 1 : 0;
    strlcpy(s_session[next], args, SESSION_MAX);
    s_session_idx = next;
    ESP_LOGI(TAG, "WIFI session=%s", s_session[next]);
}

bool wifi_telemetry_command(const char *line)
{
    if (!line) {
        return false;
    }
    const bool is_wifi = strncmp(line, "wifi ", 5) == 0;
    const bool is_url = strncmp(line, "url ", 4) == 0;
    const bool is_session = strcmp(line, "session") == 0 || strncmp(line, "session ", 8) == 0;
    const bool is_status = strcmp(line, "wifistatus") == 0;
    if (!is_wifi && !is_url && !is_session && !is_status) {
        return false;
    }
    if (!s_events) {
        ESP_LOGW(TAG, "WIFI not initialised");
    } else if (is_status) {
        log_status();
    } else if (is_wifi) {
        cmd_wifi(line + 5);
    } else if (is_url) {
        cmd_url(line + 4);
    } else {
        cmd_session(line + 7);
    }
    return true;
}

bool wifi_telemetry_ready(void)
{
    return s_events && (xEventGroupGetBits(s_events) & CONNECTED_BIT) && s_url[0];
}

void wifi_telemetry_post(const char *json)
{
    if (!s_queue || !json) {
        return;
    }
    const size_t len = strlen(json);
    if (len >= JSON_MAX) {
        ESP_LOGW(TAG, "WIFI telemetry too large (%u bytes), dropped", (unsigned)len);
        return;
    }
    tx_msg_t msg;
    memcpy(msg.json, json, len + 1);
    while (xQueueSend(s_queue, &msg, 0) != pdTRUE) {
        tx_msg_t old;
        xQueueReceive(s_queue, &old, 0);
    }
}

int wifi_telemetry_rssi(void)
{
    return s_rssi;
}

const char *wifi_telemetry_session(void)
{
    const int idx = s_session_idx;
    return idx < 0 ? NULL : s_session[idx];
}

const char *wifi_telemetry_quest_state(void)
{
    return s_quest;
}
