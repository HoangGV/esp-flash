/*
 * Phát tín hiệu quảng bá Bluetooth Low Energy (BLE) định danh thiết bị ESP32.
 * Có thể kiểm tra ngay bằng ứng dụng nRF Connect trên điện thoại.
 */

#include <BLEDevice.h>
#include <BLEUtils.h>
#include <BLEServer.h>

#define DEVICE_NAME "ESP32-Beacon-01"
#define SERVICE_UUID "4fafc201-1fb5-459e-8fcc-c5c9c331914b"

void setup() {
  Serial.begin(115200);
  BLEDevice::init(DEVICE_NAME);

  BLEServer* server = BLEDevice::createServer();
  BLEService* service = server->createService(SERVICE_UUID);
  service->start();

  BLEAdvertising* advertising = BLEDevice::getAdvertising();
  advertising->addServiceUUID(SERVICE_UUID);
  advertising->setScanResponse(true);
  advertising->setMinPreferred(0x06);
  BLEDevice::startAdvertising();

  Serial.printf("[BLE Beacon] Đang phát quảng bá với tên: %s\n", DEVICE_NAME);
}

void loop() {
  delay(5000);
  Serial.println("[BLE Beacon] Trạng thái: đang hoạt động.");
}
