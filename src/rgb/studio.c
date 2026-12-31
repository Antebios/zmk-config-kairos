#include <zephyr/device.h>
#include <zephyr/drivers/led_strip.h>
#include <zephyr/dt-bindings/input/input-event-codes.h>
#include <zephyr/kernel.h>
#include <zephyr/logging/log.h>
#include <zephyr/settings/settings.h>
#include <zephyr/sys/byteorder.h>
#include <zmk/event_manager.h>
#include <zmk/rgb_underglow.h>

#include "profile.h"
#include "studio.h"

LOG_MODULE_DECLARE(zmk, CONFIG_ZMK_LOG_LEVEL);

enum { IDLE, RECEIVING, SENDING, DONE, SPLIT_ERROR, STORAGE_ERROR };
enum { ACK = 0x4b01, NACK, RESYNC };

static struct rgb_profile active;
static struct rgb_upload upload;
static K_MUTEX_DEFINE(active_lock);
static bool enabled;
static atomic_t layers = ATOMIC_INIT(1);
static atomic_t state;
static K_SEM_DEFINE(wake, 0, 1);

// Use ZMK's existing animation tick and blanking path, never a second SPI writer.
static int update(const struct device *dev, struct led_rgb *pixels, size_t count) {
    bool on;
    if (count != RGB_KEYS || zmk_rgb_underglow_get_state(&on)) {
        return -EINVAL;
    }
    k_mutex_lock(&active_lock, K_FOREVER);
    if (enabled && on) {
        uint32_t now = k_uptime_get_32(), mask = atomic_get(&layers);
        for (unsigned i = 0; i < RGB_KEYS; i++) {
            struct rgb_color c = rgb_render(rgb_resolve(&active, i, mask), now);
            pixels[i] = (struct led_rgb){.r = c.r, .g = c.g, .b = c.b};
        }
    }
    k_mutex_unlock(&active_lock);
    return led_strip_update_rgb(DEVICE_DT_GET(DT_NODELABEL(led_strip)), pixels, count);
}

static const struct led_strip_driver_api strip_api = {.update_rgb = update};
DEVICE_DT_DEFINE(DT_NODELABEL(studio_strip), NULL, NULL, NULL, NULL, POST_KERNEL,
                 CONFIG_KERNEL_INIT_PRIORITY_DEVICE, &strip_api);

static void activate(const struct rgb_profile *profile) {
    k_mutex_lock(&active_lock, K_FOREVER);
    active = *profile;
    enabled = true;
    k_mutex_unlock(&active_lock);
}

static int restore(const char *name, size_t len, settings_read_cb read_cb, void *arg) {
    if (strcmp(name, "v1")) {
        return -ENOENT;
    }
    static struct rgb_profile saved;
    if (len != sizeof(saved) || read_cb(arg, &saved, len) != len) {
        return -EINVAL;
    }
    for (unsigned i = 0; i < RGB_WORDS; i++) {
        if (!rgb_valid(saved.words[i], i)) {
            return -EINVAL;
        }
    }
    activate(&saved);
    return 0;
}
SETTINGS_STATIC_HANDLER_DEFINE(studio, "krgb", NULL, restore, NULL, NULL);

static bool commit(void) {
    if (upload.persist && settings_save_one("krgb/v1", &upload.local, sizeof(upload.local))) {
        LOG_ERR("RGB profile save failed");
        return false;
    }
    activate(&upload.local);
    return true;
}

static int stage(struct rgb_profile *right, unsigned op, uint32_t id, uint32_t a, uint32_t b) {
    int current = atomic_get(&state);
    if (current == SENDING || (op != BEGIN && current != RECEIVING)) {
        return -EBUSY;
    }
    enum rgb_result result = rgb_stage(&upload, right, op, id, a, b);
    if (result == REJECTED) {
        return -EINVAL;
    }
    atomic_set(&state, result == READY ? SENDING : RECEIVING);
    if (result == READY) {
        k_sem_give(&wake);
    }
    return 0;
}

#ifdef CONFIG_ZMK_SPLIT_ROLE_CENTRAL
#include <zephyr/input/input.h>
#include <zmk/events/layer_state_changed.h>
#include <zmk/keymap.h>
#include <zmk/split/central.h>

static struct rgb_profile right;
static K_SEM_DEFINE(response, 0, 1);
static atomic_t reply;
static atomic_t refresh = ATOMIC_INIT(1);

void studio_get(uint8_t report[16]) {
    memset(report, 0, 16);
    memcpy(report, "KR\x01", 3);
    report[3] = atomic_get(&state);
    sys_put_le32(upload.token, report + 4);
    report[8] = upload.next;
}

// Feature transfers are serialized by USB. The worker owns both buffers while SENDING.
int studio_set(const uint8_t *data, int length) {
    if (length != 16 || memcmp(data, "KR\x01", 3)) {
        return -EINVAL;
    }
    return stage(&right, data[3], sys_get_le32(data + 4), sys_get_le32(data + 8),
                 sys_get_le32(data + 12));
}

static void receive(struct input_event *event) {
    if (event->type != INPUT_EV_MSC) {
        return;
    }
    if (event->code == RESYNC) {
        atomic_set(&refresh, 1);
        k_sem_give(&wake);
    } else if ((event->code == ACK || event->code == NACK) && atomic_get(&state) == SENDING &&
               (uint32_t)event->value == upload.token) {
        atomic_set(&reply, event->code);
        k_sem_give(&response);
    }
}
INPUT_CALLBACK_DEFINE(DEVICE_DT_GET(DT_NODELABEL(trackpad_split)), receive);

static int layer_change(const zmk_event_t *event) {
    uint32_t mask = zmk_keymap_layer_state() | BIT(zmk_keymap_layer_default());
    if (atomic_set(&layers, mask) != mask) {
        atomic_set(&refresh, 1);
        k_sem_give(&wake);
    }
    return ZMK_EV_EVENT_BUBBLE;
}
ZMK_LISTENER(studio_layers, layer_change);
ZMK_SUBSCRIPTION(studio_layers, zmk_layer_state_changed);

static int send_word(unsigned index, uint32_t id, uint32_t value) {
    struct zmk_behavior_binding binding = {.behavior_dev = "krgb", .param1 = id, .param2 = value};
    struct zmk_behavior_binding_event event = {.position = index, .timestamp = k_uptime_get()};
    return zmk_split_central_invoke_behavior(0, &binding, event, true);
}

static void refresh_layer(void) {
    if (atomic_cas(&refresh, 1, 0) && send_word(LAYERS, 0, atomic_get(&layers))) {
        atomic_set(&refresh, 1);
    }
}

static int transfer(void) {
    uint32_t token = upload.token;
    k_sem_reset(&response);
    if (send_word(BEGIN, token, 0)) {
        return SPLIT_ERROR;
    }
    for (unsigned i = 0; i < RGB_WORDS; i++) {
        k_sleep(K_MSEC(15));
        refresh_layer();
        if (send_word(i, token, right.words[i])) {
            return SPLIT_ERROR;
        }
    }
    if (send_word(upload.persist ? SAVE : APPLY, token, rgb_checksum(&right)) ||
        k_sem_take(&response, K_SECONDS(3))) {
        return SPLIT_ERROR;
    }
    if (atomic_get(&reply) != ACK) {
        return STORAGE_ERROR;
    }
    return commit() ? DONE : STORAGE_ERROR;
}

static void worker(void *a, void *b, void *c) {
    while (true) {
        k_sem_take(&wake, K_FOREVER);
        if (atomic_get(&state) == SENDING) {
            atomic_set(&state, transfer());
        }
        refresh_layer();
    }
}
#else
#include <drivers/behavior.h>
#include <zmk/events/split_peripheral_status_changed.h>
#include <zmk/split/peripheral.h>

static atomic_t resync;

// An unsynced miscellaneous input is not a key or pointer report. Reuse the existing
// split input characteristic without changing the paired devices' service tables.
static void reply(unsigned code, uint32_t id) {
    struct zmk_split_transport_peripheral_event event = {
        .type = ZMK_SPLIT_TRANSPORT_PERIPHERAL_EVENT_TYPE_INPUT_EVENT,
        .data.input_event = {.reg = 0, .type = INPUT_EV_MSC, .code = code, .value = id}};
    if (zmk_split_peripheral_report_event(&event)) {
        LOG_WRN("RGB split reply failed");
    }
}

static int connection_change(const zmk_event_t *event) {
    if (as_zmk_split_peripheral_status_changed(event)->connected) {
        atomic_set(&resync, 1);
        k_sem_give(&wake);
    } else {
        atomic_set(&layers, 1);
    }
    return ZMK_EV_EVENT_BUBBLE;
}
ZMK_LISTENER(studio_connection, connection_change);
ZMK_SUBSCRIPTION(studio_connection, zmk_split_peripheral_status_changed);

static int receive(struct zmk_behavior_binding *binding, struct zmk_behavior_binding_event event) {
    unsigned op = event.position;
    uint32_t id = binding->param1, value = binding->param2;
    if (op == LAYERS) {
        atomic_set(&layers, value);
        return 0;
    }
    return stage(NULL, op, id, value, 0);
}
static const struct behavior_driver_api api = {.binding_pressed = receive};
BEHAVIOR_DT_DEFINE(DT_NODELABEL(krgb), NULL, NULL, NULL, NULL, POST_KERNEL,
                   CONFIG_KERNEL_INIT_PRIORITY_DEFAULT, &api);

static void worker(void *a, void *b, void *c) {
    while (true) {
        k_sem_take(&wake, K_FOREVER);
        if (atomic_get(&state) == SENDING) {
            bool ok = commit();
            reply(ok ? ACK : NACK, upload.token);
            atomic_set(&state, IDLE);
        }
        if (atomic_cas(&resync, 1, 0)) {
            k_sleep(K_SECONDS(1));
            reply(RESYNC, 0);
        }
    }
}
#endif

K_THREAD_DEFINE(studio_worker, 2048, worker, NULL, NULL, NULL, 10, 0, 0);
