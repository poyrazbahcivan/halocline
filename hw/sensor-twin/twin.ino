// Halocline sensor twin: reads water temperature (DS18B20), pH (analog probe via ADS1115) and light (BH1750) once a
// minute and posts JSON to the Halocline engine on the home network. Deep-sleeps between readings.
#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Adafruit_ADS1X15.h>
#include <BH1750.h>
#include "secrets.h"   // WIFI_SSID, WIFI_PASS, TWIN_URL, TWIN_SECRET (not committed)

#define PIN_1WIRE 4
#define PIN_SDA 8
#define PIN_SCL 9
#define SLEEP_S 60

// two-point pH calibration in volts at 25 °C (measure in buffer solutions, then store)
RTC_DATA_ATTR float v7 = 1.500f, v4 = 2.030f;
RTC_DATA_ATTR uint32_t seq = 0;

OneWire ow(PIN_1WIRE);
DallasTemperature temp(&ow);
Adafruit_ADS1115 ads;
BH1750 lux;

static float readPhVolts() {
  // median of 9 readings rejects pump spikes
  float v[9];
  for (int i = 0; i < 9; i++) { v[i] = ads.computeVolts(ads.readADC_SingleEnded(0)); delay(20); }
  for (int i = 1; i < 9; i++) for (int j = i; j > 0 && v[j - 1] > v[j]; j--) { float t = v[j]; v[j] = v[j - 1]; v[j - 1] = t; }
  return v[4];
}

static float voltsToPh(float v, float tC) {
  float slope = (7.0f - 4.01f) / (v7 - v4);            // pH per volt at calibration temperature
  slope *= (25.0f + 273.15f) / (tC + 273.15f);          // Nernst temperature compensation
  return 7.0f + (v - v7) * slope;
}

void setup() {
  Wire.begin(PIN_SDA, PIN_SCL);
  temp.begin(); temp.setResolution(12);
  bool adsOk = ads.begin(0x48); ads.setGain(GAIN_ONE);   // ±4.096 V
  bool luxOk = lux.begin(BH1750::ONE_TIME_HIGH_RES_MODE);

  temp.requestTemperatures();
  float tC = temp.getTempCByIndex(0);
  bool tOk = tC > -20 && tC < 60;
  float ph = adsOk ? voltsToPh(readPhVolts(), tOk ? tC : 25.0f) : NAN;
  float lx = luxOk ? lux.readLightLevel() : NAN;

  WiFi.mode(WIFI_STA); WiFi.begin(WIFI_SSID, WIFI_PASS);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) delay(250);
  if (WiFi.status() == WL_CONNECTED) {
    char body[192];
    snprintf(body, sizeof body, "{\"seq\":%lu,\"t\":%s,\"ph\":%s,\"lux\":%s,\"rssi\":%d}", (unsigned long)seq++,
             tOk ? String(tC, 2).c_str() : "null", isnan(ph) ? "null" : String(ph, 3).c_str(),
             isnan(lx) ? "null" : String(lx, 1).c_str(), WiFi.RSSI());
    HTTPClient http; http.begin(TWIN_URL); http.addHeader("Content-Type", "application/json"); http.addHeader("X-Twin-Secret", TWIN_SECRET);
    http.setTimeout(4000); http.POST((uint8_t *)body, strlen(body)); http.end();
  }
  WiFi.disconnect(true); WiFi.mode(WIFI_OFF);
  esp_sleep_enable_timer_wakeup((uint64_t)SLEEP_S * 1000000ULL);
  esp_deep_sleep_start();
}

void loop() {}
