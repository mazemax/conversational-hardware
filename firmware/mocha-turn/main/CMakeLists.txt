idf_component_register(SRCS "main.c" "explore.c" "telemetry.c" "tilt.c" "ui.c" "usb_console.c" "wifi_telemetry.c"
                       INCLUDE_DIRS "." "tusb"
                       PRIV_REQUIRES esp_driver_gpio esp_timer esp_wifi esp_netif esp_event nvs_flash esp_http_client)

idf_build_get_property(build_components BUILD_COMPONENTS)
if(tinyusb IN_LIST build_components)
    set(tinyusb_name tinyusb)
else()
    set(tinyusb_name espressif__tinyusb)
endif()

idf_component_get_property(tusb_lib ${tinyusb_name} COMPONENT_LIB)
target_include_directories(${tusb_lib} BEFORE PUBLIC "${PROJECT_DIR}/main/tusb")
target_sources(${tusb_lib} PRIVATE "${PROJECT_DIR}/main/tusb/usb_descriptors.c")

cmake_policy(SET CMP0079 NEW)
target_link_libraries(${tusb_lib} PRIVATE ${COMPONENT_LIB})
