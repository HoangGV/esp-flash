/*
 * Đọc nhiệt độ và độ ẩm từ cảm biến DHT22 nối vào chân GPIO 4.
 * Xuất dữ liệu định dạng JSON mỗi 2 giây qua Serial 115200 baud.
 * Thư viện cần cài: "DHT sensor library" và "Adafruit Unified Sensor"
 */

#include <DHT.h>

#define DHTPIN 4
#define DHTTYPE DHT22

DHT dht(DHTPIN, DHTTYPE);

void setup() {
  Serial.begin(115200);
  dht.begin();
  delay(300);
  Serial.println("[DHT22] Đã khởi tạo cảm biến trên GPIO 4.");
}

void loop() {
  float humidity = dht.readHumidity();
  float temperature = dht.readTemperature();

  if (isnan(humidity) || isnan(temperature)) {
    Serial.println("{\"error\":\"Không đọc được dữ liệu từ DHT22\"}");
  } else {
    float heatIndex = dht.computeHeatIndex(temperature, humidity, false);
    Serial.printf(
      "{\"temp_c\":%.1f,\"humidity\":%.1f,\"heat_index_c\":%.1f}\n",
      temperature,
      humidity,
      heatIndex
    );
  }
  delay(2000);
}
