/*
 * Quét danh sách mạng Wi-Fi 2.4GHz xung quanh định kỳ mỗi 5 giây.
 * In SSID, cường độ tín hiệu (RSSI), kênh và chuẩn bảo mật qua Serial 115200 baud.
 */

#include <WiFi.h>

const char* authModeToString(wifi_auth_mode_t mode) {
  switch (mode) {
    case WIFI_AUTH_OPEN: return "Mở";
    case WIFI_AUTH_WEP: return "WEP";
    case WIFI_AUTH_WPA_PSK: return "WPA";
    case WIFI_AUTH_WPA2_PSK: return "WPA2";
    case WIFI_AUTH_WPA_WPA2_PSK: return "WPA/WPA2";
    case WIFI_AUTH_WPA3_PSK: return "WPA3";
    default: return "Khác";
  }
}

void setup() {
  Serial.begin(115200);
  WiFi.mode(WIFI_STA);
  WiFi.disconnect(true);
  delay(300);
  Serial.println("[WiFi Scanner] Bắt đầu quét mạng Wi-Fi...");
}

void loop() {
  int networkCount = WiFi.scanNetworks();
  Serial.println("----------------------------------------");
  if (networkCount <= 0) {
    Serial.println("Không tìm thấy mạng Wi-Fi nào.");
  } else {
    Serial.printf("Tìm thấy %d mạng Wi-Fi:\n", networkCount);
    for (int i = 0; i < networkCount; i++) {
      Serial.printf(
        "%02d. %-24s | %4d dBm | CH %2d | %s\n",
        i + 1,
        WiFi.SSID(i).c_str(),
        WiFi.RSSI(i),
        WiFi.channel(i),
        authModeToString(WiFi.encryptionType(i))
      );
    }
  }
  WiFi.scanDelete();
  delay(5000);
}
