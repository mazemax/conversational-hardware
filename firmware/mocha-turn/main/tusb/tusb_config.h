#pragma once

#include "sdkconfig.h"

#ifdef __cplusplus
extern "C" {
#endif

#define CFG_TUSB_RHPORT0_MODE    (OPT_MODE_DEVICE | OPT_MODE_HIGH_SPEED)
#define BOARD_TUD_RHPORT         0
#define BOARD_TUD_MAX_SPEED      OPT_MODE_HIGH_SPEED

#ifndef CFG_TUSB_MCU
#error CFG_TUSB_MCU must be defined
#endif

#ifndef CFG_TUSB_OS
#define CFG_TUSB_OS              OPT_OS_FREERTOS
#endif

#define CFG_TUSB_OS_INC_PATH     freertos/

#ifndef CFG_TUSB_DEBUG
#define CFG_TUSB_DEBUG           0
#endif

#define CFG_TUD_ENABLED          1
#define CFG_TUD_MAX_SPEED        BOARD_TUD_MAX_SPEED

#ifndef CFG_TUSB_MEM_SECTION
#define CFG_TUSB_MEM_SECTION
#endif

#ifndef CFG_TUSB_MEM_ALIGN
#define CFG_TUSB_MEM_ALIGN       __attribute__((aligned(4)))
#endif

#define CFG_TUD_ENDPOINT0_SIZE   64

#define CFG_TUD_CDC              1
#define CFG_TUD_MSC              0
#define CFG_TUD_HID              0
#define CFG_TUD_MIDI             0
#define CFG_TUD_VENDOR           0

#define CFG_TUD_CDC_RX_BUFSIZE   512
#define CFG_TUD_CDC_TX_BUFSIZE   4096
#define CFG_TUD_CDC_EP_BUFSIZE   512

#ifdef __cplusplus
}
#endif
