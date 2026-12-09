/*
 * Nhấp nháy LED tích hợp (GPIO 2) và gửi nhịp hoạt động qua Serial.
 * Board mặc định: ESP32 Dev Module (esp32:esp32:esp32)
 */

#ifndef LED_BUILTIN
#define LED_BUILTIN 2
#endif

unsigned long cycleCount = 0;

void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  delay(200);
  Serial.println("[Blink LED] ESP32 đã sẵn sàng.");
}

void loop() {
  cycleCount++;
  digitalWrite(LED_BUILTIN, HIGH);
  Serial.printf("[#%lu] LED BẬT (GPIO %d)\n", cycleCount, LED_BUILTIN);
  delay(500);

  digitalWrite(LED_BUILTIN, LOW);
  Serial.printf("[#%lu] LED TẮT (GPIO %d)\n", cycleCount, LED_BUILTIN);
  delay(500);
}
