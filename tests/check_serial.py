import pty,os,time,io,zlib,select
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
from serial_camera import SerialCamera
a,b=pty.openpty()
c=SerialCamera(dict(port=os.ttyname(b),baud_rate=115200,stability_window=5,stability_threshold_g=2))
c.thread.start()
try:
 time.sleep(.2)
 os.write(a,b'Weight: 12.34\r\n'*5)
 time.sleep(.2)
 assert c.state()['stable'] and c.state()['weight_g']==12.34
 print('legacy scale OK')
 buf=io.BytesIO()
 Image.new('RGB',(320,240),'green').save(buf,'JPEG')
 d=buf.getvalue()
 with ThreadPoolExecutor(1) as pool:
  for mode in ['valid','crc','timeout','recovery']:
   f=pool.submit(c.frame)
   assert select.select([a],[],[],1)[0]
   cmd,key=os.read(a,128).decode().split()
   assert cmd=='SNAP'
   if mode!='timeout':
    os.write(a,b'LOCK_WEIGHT=301.25\r\nTRIGGER_CAMERA\r\n')
    os.write(a,f'JPEG {key} {len(d)} {zlib.crc32(d):08x}\n'.encode()+d[:32])
    time.sleep(.12)
    os.write(a,d[32:] if mode!='crc' else bytes(len(d)-32))
   if mode=='crc': assert isinstance(f.exception(4),ValueError)
   elif mode=='timeout': assert isinstance(f.exception(4),RuntimeError)
   else:
    assert f.result(4).size==(320,240)
    assert c.state()['weight_g']==301.25 and c.state()['stable']
   print(mode,'OK')
 assert c.triggers==3
 os.write(a,b'EVENT: RETURN IDLE (plate removed)\n')
 time.sleep(.2)
 assert c.state()['weight_g'] is None
 print('removed OK')
finally:
 c.close()
 c.thread.join(1)
