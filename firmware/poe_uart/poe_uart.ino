#include <Arduino.h>
#include <esp_camera.h>
#include <esp_rom_crc.h>
bool ready=false;
void setup(){
  Serial.begin(115200);
  Serial2.begin(921600,SERIAL_8N1,25,33);
  Serial2.setTimeout(120);
  camera_config_t c={};
  c.pin_pwdn=-1; c.pin_reset=15; c.pin_xclk=27;
  c.pin_sccb_sda=14; c.pin_sccb_scl=12;
  c.pin_d7=19; c.pin_d6=36; c.pin_d5=18; c.pin_d4=39;
  c.pin_d3=5; c.pin_d2=34; c.pin_d1=35; c.pin_d0=32;
  c.pin_vsync=22; c.pin_href=26; c.pin_pclk=21;
  c.xclk_freq_hz=20000000; c.ledc_timer=LEDC_TIMER_0; c.ledc_channel=LEDC_CHANNEL_0;
  c.pixel_format=PIXFORMAT_JPEG; c.frame_size=FRAMESIZE_VGA;
  c.jpeg_quality=14; c.fb_count=2; c.fb_location=CAMERA_FB_IN_PSRAM;
  c.grab_mode=CAMERA_GRAB_LATEST;
  ready=esp_camera_init(&c)==ESP_OK;
  Serial.println(ready?"Camera ready":"Camera init failed");
}
void loop(){
  if(!Serial2.available()){delay(2);return;}
  char line[24]={};
  size_t n=Serial2.readBytesUntil('\n',line,sizeof(line)-1);
  if(n!=13 || strncmp(line,"SNAP ",5) || strspn(line+5,"0123456789abcdef")!=8)return;
  camera_fb_t *fb=ready?esp_camera_fb_get():nullptr;
  if(!fb){Serial2.println("CAM_ERROR");return;}
  uint32_t crc=esp_rom_crc32_le(0,fb->buf,fb->len);
  Serial2.printf("JPEG %s %u %08lx\n",line+5,(unsigned)fb->len,(unsigned long)crc);
  Serial2.write(fb->buf,fb->len);
  esp_camera_fb_return(fb);
}
