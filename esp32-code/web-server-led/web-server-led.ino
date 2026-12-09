/*
 * Web Server đơn giản chạy ở chế độ SoftAP để bật/tắt LED GPIO 2 từ trình duyệt điện thoại hoặc máy tính.
 * Kết nối Wi-Fi: ESP32-Control (Mật khẩu: 12345678), sau đó mở http://192.168.4.1
 */

#include <WiFi.h>
#include <WebServer.h>

#ifndef LED_BUILTIN
#define LED_BUILTIN 2
#endif

const char* AP_SSID = "ESP32-Control";
const char* AP_PASS = "12345678";

WebServer server(80);
bool ledState = false;

String renderPage() {
  String html = "<!doctype html><html lang='vi'><head><meta charset='utf-8'>";
  html += "<meta name='viewport' content='width=device-width,initial-scale=1'>";
  html += "<title>ESP32 GPIO Control</title>";
  html += "<style>body{font-family:sans-serif;max-width:420px;margin:48px auto;padding:0 20px;color:#141413;}";
  html += "a.btn{display:inline-block;margin-top:16px;padding:12px 20px;background:#4168e1;color:#fff;text-decoration:none;border-radius:4px;}</style></head><body>";
  html += "<h1>Điều khiển LED ESP32</h1>";
  html += "<p>Trạng thái hiện tại: <strong>";
  html += ledState ? "ĐANG BẬT" : "ĐANG TẮT";
  html += "</strong></p>";
  html += "<a class='btn' href='/toggle'>";
  html += ledState ? "Tắt đèn LED" : "Bật đèn LED";
  html += "</a></body></html>";
  return html;
}

void handleRoot() {
  server.send(200, "text/html", renderPage());
}

void handleToggle() {
  ledState = !ledState;
  digitalWrite(LED_BUILTIN, ledState ? HIGH : LOW);
  server.sendHeader("Location", "/");
  server.send(303);
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, LOW);

  WiFi.softAP(AP_SSID, AP_PASS);
  Serial.printf("[Web Server] AP: %s | IP: %s\n", AP_SSID, WiFi.softAPIP().toString().c_str());

  server.on("/", handleRoot);
  server.on("/toggle", handleToggle);
  server.begin();
}

void loop() {
  server.handleClient();
}
