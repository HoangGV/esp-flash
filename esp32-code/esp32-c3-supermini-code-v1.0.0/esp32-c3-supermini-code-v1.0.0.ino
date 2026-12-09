/*
 * ============================================================================
 * NavBridge — Firmware ESP32-C3 SuperMini (v1.0.0)
 * Nhận dữ liệu dẫn đường từ App Android qua Bluetooth Low Energy (BLE - NUS)
 * và hiển thị sắc nét trên màn hình LCD 16x2 I2C (chế độ tương phản ngoài trời)
 * ============================================================================
 *
 * 1. THƯ VIỆN CẦN CÀI TRONG ARDUINO IDE:
 *    - Board: "ESP32C3 Dev Module" (gói esp32 by Espressif Systems, bản 2.x hoặc 3.x)
 *      * Lưu ý bật "USB CDC On Boot: Enabled" nếu muốn xem Serial Monitor.
 *    - Library Manager: chỉ cần cài 1 thư viện duy nhất:
 *        "LiquidCrystal I2C" by Frank de Brabander
 *    (Thư viện BLEDevice đã có sẵn trong gói ESP32, không cần cài thêm)
 *
 * 2. SƠ ĐỒ NỐI DÂY (ESP32-C3 SuperMini <-> LCD 16x2 I2C PCF8574):
 *    - LCD VCC  --->  5V (chân 5V trên C3 SuperMini để đèn nền sáng mạnh nhất ngoài trời)
 *    - LCD GND  --->  GND
 *    - LCD SDA  --->  GPIO 6  (tránh GPIO 8 có đèn LED xanh & GPIO 9 là chân BOOT)
 *    - LCD SCL  --->  GPIO 7
 *
 * 3. TỐI ƯU ĐỘ SÁNG & TƯƠNG PHẢN NGOÀI TRỜI NẮNG:
 *    - Mặc định cắm sẵn jumper 2 chân "LED" ở mặt sau mạch I2C -> đèn nền 100% tối đa.
 *    - Chỉnh tương phản ngoài trời: vặn biến trở màu xanh dương ở mặt sau module I2C
 *      sao cho chữ sáng rõ nhất, ô nền mờ vừa biến mất (LCD nền xanh dương/chữ trắng
 *      hoặc nền đen/chữ trắng sẽ nhìn rõ dưới nắng).
 *    - (Tùy chọn nâng cao) Nếu muốn chỉnh 3 mức sáng bằng nút nhấn ngoài (GPIO 3 -> GND):
 *      Rút jumper "LED" sau mạch I2C, nối chân trên (anode LED qua transistor NPN/MOSFET
 *      hoặc trở hạn dòng) vào GPIO 4 (PIN_BL_PWM). Nhấn nút ở GPIO 3 để chuyển:
 *      [NẮNG GẮT 100%] -> [RÂM MÁT 75%] -> [BAN ĐÊM 35%].
 * ============================================================================
 */

#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

// ===================== CẤU HÌNH CHÂN ESP32-C3 SUPERMINI ================
static const int PIN_I2C_SDA        = 6;   // An toàn, không đụng LED (GPIO 8) hay BOOT (GPIO 9)
static const int PIN_I2C_SCL        = 7;
static const int PIN_BL_PWM         = 4;   // Tùy chọn PWM đèn nền (nếu tháo jumper LED)
static const int PIN_BRIGHTNESS_BTN = 3;   // Tùy chọn nút nhấn chỉnh sáng (nối GPIO 3 <-> GND)
static const int PIN_STATUS_LED     = 8;   // LED xanh dương có sẵn trên C3 SuperMini (active LOW)

// ===================== CẤU HÌNH BLE NORDIC UART (NUS) ==================
static const char* BLE_DEVICE_NAME   = "NAVI-LCD";
static const char* NUS_SERVICE_UUID  = "6E400001-B5A3-F393-E0A9-E50E24DCCA9E";
static const char* NUS_RX_CHAR_UUID  = "6E400002-B5A3-F393-E0A9-E50E24DCCA9E";
static const char* NUS_TX_CHAR_UUID  = "6E400003-B5A3-F393-E0A9-E50E24DCCA9E";

// ===================== CHẾ ĐỘ ĐỘ SÁNG NGOÀI TRỜI =======================
// 255 = 100% (tối ưu ngoài trời nắng), 190 = 75% (bóng râm), 90 = 35% (ban đêm)
static const uint8_t BRIGHTNESS_LEVELS[3] = { 255, 190, 90 };
static const char*   BRIGHTNESS_LABELS[3] = { "SANG: NANG 100%", "SANG: RAM   75%", "SANG: DEM   35%" };
uint8_t currentBrightnessIdx = 0;  // Mặc định 100% ngoài trời nắng

// ===================== KÝ TỰ MŨI TÊN 5x8 CGRAM (KHỚP APP) ==============
enum CustomGlyphSlot : uint8_t {
  GLYPH_LEFT       = 0,
  GLYPH_RIGHT      = 1,
  GLYPH_STRAIGHT   = 2,
  GLYPH_ROUNDABOUT = 3,
  GLYPH_BEAR_LEFT  = 4,
  GLYPH_BEAR_RIGHT = 5
};

byte CHAR_LEFT[8] = {
  0b00000, 0b00100, 0b01100, 0b11111, 0b01100, 0b00100, 0b00000, 0b00000
};
byte CHAR_RIGHT[8] = {
  0b00000, 0b00100, 0b00110, 0b11111, 0b00110, 0b00100, 0b00000, 0b00000
};
byte CHAR_STRAIGHT[8] = {
  0b00100, 0b01110, 0b10101, 0b00100, 0b00100, 0b00100, 0b00100, 0b00000
};
byte CHAR_ROUNDABOUT[8] = {
  0b01110, 0b10001, 0b11101, 0b10001, 0b00001, 0b10001, 0b01110, 0b00000
};
byte CHAR_BEAR_LEFT[8] = {
  0b11110, 0b11000, 0b10100, 0b10010, 0b00001, 0b00001, 0b00000, 0b00000
};
byte CHAR_BEAR_RIGHT[8] = {
  0b01111, 0b00011, 0b00101, 0b01001, 0b10000, 0b10000, 0b00000, 0b00000
};

// ===================== BIẾN TOÀN CỤC ===================================
LiquidCrystal_I2C* lcd = nullptr;
BLEServer*         pServer = nullptr;
BLECharacteristic* pTxChar = nullptr;

portMUX_TYPE rxMux = portMUX_INITIALIZER_UNLOCKED;
String rxAccumBuffer = "";
String pendingPacket = "";
volatile bool hasPendingPacket = false;

volatile bool bleConnected     = false;
bool          prevBleConnected = false;
unsigned long lastPacketMs     = 0;
unsigned long toastUntilMs     = 0;
unsigned long lastBlinkMs      = 0;
bool          blinkState       = false;
bool          showingSignalTimeout = false;

// Lưu nội dung đang hiển thị để chống nhấp nháy dưới trời nắng
char shownRow1[17] = "";
char shownRow2[17] = "";
char navRow1[17]   = "NAVBRIDGE READY ";
char navRow2[17]   = "CHO KET NOI BLE ";

// Chống dội nút chỉnh sáng
int           lastBtnState     = HIGH;
unsigned long lastBtnChangeMs  = 0;

static const unsigned long SIGNAL_TIMEOUT_MS = 15000UL;  // 3x nhịp heartbeat 5s

// ===================== TIỆN ÍCH LCD ====================================
uint8_t detectLcdI2cAddress() {
  const uint8_t candidates[] = { 0x27, 0x3F };
  for (uint8_t addr : candidates) {
    Wire.beginTransmission(addr);
    if (Wire.endTransmission() == 0) {
      return addr;
    }
  }
  return 0x27;  // Mặc định phổ biến nhất
}

void applyBrightness() {
  uint8_t level = BRIGHTNESS_LEVELS[currentBrightnessIdx];
  analogWrite(PIN_BL_PWM, level);
  if (lcd != nullptr) {
    if (level > 0) lcd->backlight();
    else lcd->noBacklight();
  }
}

void renderRowsIfChanged(const char* row1, const char* row2, bool force = false) {
  if (lcd == nullptr) return;

  if (force || memcmp(shownRow1, row1, 16) != 0) {
    lcd->setCursor(0, 0);
    for (int i = 0; i < 16; i++) {
      lcd->write((uint8_t)row1[i]);
    }
    memcpy(shownRow1, row1, 16);
    shownRow1[16] = '\0';
  }

  if (force || memcmp(shownRow2, row2, 16) != 0) {
    lcd->setCursor(0, 1);
    for (int i = 0; i < 16; i++) {
      lcd->write((uint8_t)row2[i]);
    }
    memcpy(shownRow2, row2, 16);
    shownRow2[16] = '\0';
  }
}

void padText16(const String& src, char out[17]) {
  int len = src.length();
  for (int i = 0; i < 16; i++) {
    out[i] = (i < len) ? src[i] : ' ';
  }
  out[16] = '\0';
}

uint8_t iconCodeToGlyph(const String& code) {
  if (code == "L")  return GLYPH_LEFT;
  if (code == "R")  return GLYPH_RIGHT;
  if (code == "RB") return GLYPH_ROUNDABOUT;
  if (code == "S")  return GLYPH_STRAIGHT;
  if (code == "BL") return GLYPH_BEAR_LEFT;
  if (code == "BR") return GLYPH_BEAR_RIGHT;
  return GLYPH_STRAIGHT;
}

void formatNavRow1(const String& dist, uint8_t glyphSlot, const String& action, char out[17]) {
  // Ưu tiên có khoảng trắng: "<dist> <glyph> <action>" nếu <= 16 ký tự
  // Nếu vượt 16 ký tự thì thu gọn: "<dist><glyph><action>"
  int spacedLen = dist.length() + 1 + 1 + 1 + action.length();
  bool useSpaces = (spacedLen <= 16);

  int idx = 0;
  for (unsigned int i = 0; i < dist.length() && idx < 16; i++) {
    out[idx++] = dist[i];
  }
  if (useSpaces && idx < 16) out[idx++] = ' ';
  if (idx < 16) out[idx++] = (char)glyphSlot;
  if (useSpaces && idx < 16) out[idx++] = ' ';
  for (unsigned int i = 0; i < action.length() && idx < 16; i++) {
    out[idx++] = action[i];
  }
  while (idx < 16) out[idx++] = ' ';
  out[16] = '\0';
}

// Giải mã gói tin: NAV|<distance>|<iconCode>|<actionText>|<streetName>
void processNavPacket(const String& line) {
  if (!line.startsWith("NAV|")) return;

  int p1 = line.indexOf('|');
  int p2 = line.indexOf('|', p1 + 1);
  int p3 = line.indexOf('|', p2 + 1);
  int p4 = line.indexOf('|', p3 + 1);
  if (p1 < 0 || p2 < 0 || p3 < 0 || p4 < 0) return;

  String distance   = line.substring(p1 + 1, p2);
  String iconCode   = line.substring(p2 + 1, p3);
  String actionText = line.substring(p3 + 1, p4);
  String streetName = line.substring(p4 + 1);

  distance.trim();
  iconCode.trim();
  actionText.trim();
  streetName.trim();

  lastPacketMs = millis();
  showingSignalTimeout = false;

  if (streetName.equalsIgnoreCase("IDLE")) {
    padText16("NAVBRIDGE READY", navRow1);
    padText16("CHO GOOGLE MAPS", navRow2);
  } else {
    uint8_t glyph = iconCodeToGlyph(iconCode);
    formatNavRow1(distance, glyph, actionText, navRow1);
    padText16(streetName, navRow2);
  }

  if (millis() >= toastUntilMs) {
    renderRowsIfChanged(navRow1, navRow2);
  }
}

// ===================== CALLBACK BLE ====================================
class NavServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* server) override {
    bleConnected = true;
  }

  void onDisconnect(BLEServer* server) override {
    bleConnected = false;
  }
};

class NavRxCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* pCharacteristic) override {
    // Dùng getData() + getLength() để tương thích cả ESP32 Arduino Core 2.x và 3.x
    uint8_t* data = pCharacteristic->getData();
    size_t len    = pCharacteristic->getLength();
    if (data == nullptr || len == 0) return;

    portENTER_CRITICAL(&rxMux);
    for (size_t i = 0; i < len; i++) {
      char c = (char)data[i];
      if (c == '\r') continue;
      if (c == '\n') {
        if (rxAccumBuffer.length() > 0) {
          pendingPacket = rxAccumBuffer;
          hasPendingPacket = true;
          rxAccumBuffer = "";
        }
      } else if (rxAccumBuffer.length() < 128) {
        rxAccumBuffer += c;
      }
    }
    portEXIT_CRITICAL(&rxMux);
  }
};

void setupBle() {
  BLEDevice::init(BLE_DEVICE_NAME);
  BLEDevice::setMTU(185);

  pServer = BLEDevice::createServer();
  pServer->setCallbacks(new NavServerCallbacks());

  BLEService* pService = pServer->createService(NUS_SERVICE_UUID);

  BLECharacteristic* pRxChar = pService->createCharacteristic(
    NUS_RX_CHAR_UUID,
    BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR
  );
  pRxChar->setCallbacks(new NavRxCallbacks());

  pTxChar = pService->createCharacteristic(
    NUS_TX_CHAR_UUID,
    BLECharacteristic::PROPERTY_NOTIFY
  );
  pTxChar->addDescriptor(new BLE2902());

  pService->start();

  BLEAdvertising* pAdvertising = BLEDevice::getAdvertising();
  pAdvertising->addServiceUUID(NUS_SERVICE_UUID);
  pAdvertising->setScanResponse(true);
  pAdvertising->setMinPreferred(0x06);
  pAdvertising->setMaxPreferred(0x12);
  BLEDevice::startAdvertising();
}

void setupLcd() {
  pinMode(PIN_BL_PWM, OUTPUT);
  pinMode(PIN_BRIGHTNESS_BTN, INPUT_PULLUP);
  pinMode(PIN_STATUS_LED, OUTPUT);
  digitalWrite(PIN_STATUS_LED, HIGH);  // Tắt LED (active LOW trên C3 SuperMini)

  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
  Wire.setClock(100000);  // 100kHz ổn định khi dây dài trên xe máy

  uint8_t i2cAddr = detectLcdI2cAddress();
  lcd = new LiquidCrystal_I2C(i2cAddr, 16, 2);
  lcd->init();
  lcd->display();
  applyBrightness();

  // Nạp 6 mũi tên 5x8 vào CGRAM
  lcd->createChar(GLYPH_LEFT,       CHAR_LEFT);
  lcd->createChar(GLYPH_RIGHT,      CHAR_RIGHT);
  lcd->createChar(GLYPH_STRAIGHT,   CHAR_STRAIGHT);
  lcd->createChar(GLYPH_ROUNDABOUT, CHAR_ROUNDABOUT);
  lcd->createChar(GLYPH_BEAR_LEFT,  CHAR_BEAR_LEFT);
  lcd->createChar(GLYPH_BEAR_RIGHT, CHAR_BEAR_RIGHT);

  padText16("NAVI-LCD v1.0.0", navRow1);
  padText16("CHO KET NOI BLE", navRow2);
  renderRowsIfChanged(navRow1, navRow2, true);
}

void checkBrightnessButton() {
  int reading = digitalRead(PIN_BRIGHTNESS_BTN);
  unsigned long now = millis();
  if (reading != lastBtnState && (now - lastBtnChangeMs) > 60) {
    lastBtnChangeMs = now;
    lastBtnState = reading;
    if (reading == LOW) {
      currentBrightnessIdx = (currentBrightnessIdx + 1) % 3;
      applyBrightness();

      char toast1[17], toast2[17];
      padText16(BRIGHTNESS_LABELS[currentBrightnessIdx], toast1);
      padText16("CHINH TUONG PHAN", toast2);
      renderRowsIfChanged(toast1, toast2, true);
      toastUntilMs = now + 1500UL;
    }
  }
}

void updateStatusLed(unsigned long now) {
  if (bleConnected) {
    // Sáng liên tục (active LOW) khi đã kết nối điện thoại
    digitalWrite(PIN_STATUS_LED, LOW);
  } else if (now - lastBlinkMs >= 600UL) {
    // Nháy chậm khi đang chờ kết nối BLE
    lastBlinkMs = now;
    blinkState = !blinkState;
    digitalWrite(PIN_STATUS_LED, blinkState ? LOW : HIGH);
  }
}

void setup() {
  Serial.begin(115200);
  setupLcd();
  setupBle();
  Serial.println("NavBridge ESP32-C3 SuperMini v1.0.0 started (BLE: NAVI-LCD)");
}

void loop() {
  unsigned long now = millis();

  // 1. LED báo trạng thái + nút chuyển mức độ sáng ngoài trời / bóng râm / ban đêm
  updateStatusLed(now);
  checkBrightnessButton();

  // 2. Xử lý trạng thái kết nối / ngắt kết nối BLE
  if (bleConnected != prevBleConnected) {
    prevBleConnected = bleConnected;
    if (bleConnected) {
      lastPacketMs = now;
      showingSignalTimeout = false;
      padText16("DA KET NOI BLE!", navRow1);
      padText16("CHO GOOGLE MAPS", navRow2);
      renderRowsIfChanged(navRow1, navRow2, true);
    } else {
      padText16("NAVI-LCD v1.0.0", navRow1);
      padText16("CHO KET NOI BLE", navRow2);
      renderRowsIfChanged(navRow1, navRow2, true);
      // Phát quảng cáo BLE lại ngay để app Android tự động kết nối lại
      delay(200);
      BLEDevice::startAdvertising();
    }
  }

  // 3. Đọc gói tin BLE mới nhất an toàn trên vòng lặp chính
  if (hasPendingPacket) {
    String packetCopy;
    portENTER_CRITICAL(&rxMux);
    packetCopy = pendingPacket;
    hasPendingPacket = false;
    portEXIT_CRITICAL(&rxMux);

    Serial.print("RX: ");
    Serial.println(packetCopy);
    processNavPacket(packetCopy);
  }

  // 4. Hết thời gian thông báo độ sáng -> vẽ lại màn hình dẫn đường
  if (toastUntilMs > 0 && now >= toastUntilMs) {
    toastUntilMs = 0;
    renderRowsIfChanged(navRow1, navRow2, true);
  }

  // 5. Nếu đã kết nối nhưng mất nhịp heartbeat quá 15 giây -> về màn hình chờ
  if (bleConnected && !showingSignalTimeout && (now - lastPacketMs) > SIGNAL_TIMEOUT_MS) {
    showingSignalTimeout = true;
    padText16("NAVBRIDGE READY", navRow1);
    padText16("CHO GOOGLE MAPS", navRow2);
    if (toastUntilMs == 0) {
      renderRowsIfChanged(navRow1, navRow2);
    }
  }

  delay(10);
}
