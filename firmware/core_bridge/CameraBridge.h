#pragma once
#include <Arduino.h>
// Call beginCameraBridge with the confirmed CoreS3 RX and TX GPIOs.
// Call serviceCameraBridge in loop before scale polling, on the USB writer task.
static HardwareSerial cameraLink(2);
static bool cameraEnabled=false;
static char requestLine[24];
static size_t usedBytes=0;
static bool beginCameraBridge(int rx,int tx){
  if(rx<0||tx<0||rx==tx)return false;
  cameraLink.setRxBufferSize(8192);
  cameraLink.begin(921600,SERIAL_8N1,rx,tx);
  cameraLink.setTimeout(450);
  cameraEnabled=true;
  return true;
}
static void serviceCameraBridge(){
  if(!cameraEnabled)return;
  while(Serial.available()){
    int ch=Serial.read();
    if(ch=='\r')continue;
    if(ch!='\n'){
      if(usedBytes<sizeof(requestLine)-1)requestLine[usedBytes++]=ch;
      continue;
    }
    requestLine[usedBytes]=0;
    usedBytes=0;
    if(strlen(requestLine)!=13||strncmp(requestLine,"SNAP ",5)||strspn(requestLine+5,"0123456789abcdef")!=8)continue;
    while(cameraLink.available())cameraLink.read();
    cameraLink.printf("%s\n",requestLine);
    char header[64]={},id[9]={};
    size_t n=cameraLink.readBytesUntil('\n',header,sizeof(header)-1);
    unsigned len=0,crc=0;
    if(!n||sscanf(header,"JPEG %8[0-9a-f] %u %8x",id,&len,&crc)!=3||strcmp(id,requestLine+5)||len<4||len>131072){
      Serial.printf("CAM_ERROR %s\n",requestLine+5);return;
    }
    uint8_t *data=(uint8_t*)ps_malloc(len);
    if(!data){Serial.printf("CAM_ERROR %s\n",id);return;}
    if(cameraLink.readBytes(data,len)==len){
      Serial.printf("JPEG %s %u %08x\n",id,len,crc);
      Serial.write(data,len);
    }else Serial.printf("CAM_ERROR %s\n",id);
    free(data);
  }
}
