/*
 * Dò toàn bộ địa chỉ thiết bị ngoại vi trên bus I2C (SDA = GPIO 21, SCL = GPIO 22).
 * Hữu ích khi kiểm tra kết nối màn hình OLED, cảm biến BME280, MPU6050, RTC DS3231.
 */

#include <Wire.h>

#define I2C_SDA 21
#define I2C_SCL 22

void setup() {
  Serial.begin(115200);
  Wire.begin(I2C_SDA, I2C_SCL);
  delay(300);
  Serial.printf("[I2C Scanner] Quét bus I2C (SDA=%d, SCL=%d)...\n", I2C_SDA, I2C_SCL);
}

void loop() {
  int foundCount = 0;
  Serial.println("Đang quét địa chỉ 0x01..0x7E...");

  for (uint8_t address = 1; address < 127; address++) {
    Wire.beginTransmission(address);
    uint8_t error = Wire.endTransmission();

    if (error == 0) {
      Serial.printf("  -> Tìm thấy thiết bị I2C tại 0x%02X\n", address);
      foundCount++;
    } else if (error == 4) {
      Serial.printf("  -> Lỗi không xác định tại 0x%02X\n", address);
    }
  }

  if (foundCount == 0) {
    Serial.println("Không tìm thấy thiết bị I2C nào.");
  } else {
    Serial.printf("Hoàn tất: phát hiện %d thiết bị.\n", foundCount);
  }

  delay(4000);
}
