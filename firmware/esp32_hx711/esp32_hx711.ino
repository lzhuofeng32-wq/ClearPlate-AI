// Arduino ESP32-S3, USB CDC On Boot: Enabled. HX711 by bogde.
#include <HX711.h>
HX711 scale;
constexpr int DATA_PIN = 16;
constexpr int CLOCK_PIN = 4;
constexpr float COUNTS_PER_GRAM = 0.0f; // Replace with measured signed slope.
constexpr float MAX_GRAMS = 5000.0f;
long emptyOffset;
bool haveOffset = false;

void setup() {
  Serial.begin(9600);
  scale.begin(DATA_PIN, CLOCK_PIN);
}
void loop() {
  if (!scale.wait_ready_timeout(500)) {
    Serial.println("ERROR: HX711 not ready");
  } else {
    long raw = scale.read();
    if (COUNTS_PER_GRAM == 0) {
      Serial.printf("Raw: %ld\n", raw);
    } else {
      if (!haveOffset) { // Power up with an unloaded platform.
        emptyOffset = raw;
        haveOffset = true;
      }
      float grams = (raw - emptyOffset) / COUNTS_PER_GRAM;
      if (fabs(grams) > MAX_GRAMS) Serial.println("ERROR: overload");
      else Serial.printf("Weight: %.2f\n", grams);
    }
  }
  delay(500);
}
