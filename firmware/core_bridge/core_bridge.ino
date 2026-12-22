#include "CameraBridge.h"
// Compile test only. UART remains disabled until the expansion connector is identified.
void setup(){Serial.begin(115200);beginCameraBridge(-1,-1);}
void loop(){serviceCameraBridge();delay(1);}
