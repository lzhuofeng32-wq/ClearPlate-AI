import asyncio, os, struct, time
from collections import deque
from fastapi import HTTPException, Request, Response

SOCKET = os.environ.get('XDG_RUNTIME_DIR',f'/run/user/{os.getuid()}')+'/xiaosui-asr.sock'
pending = asyncio.Lock()
recent = deque()

async def transcribe(data, voice=False):
    reader,writer = await asyncio.open_unix_connection(SOCKET.replace('xiaosui-asr','xiaosui-tts') if voice else SOCKET)
    try:
        writer.write(struct.pack('!I',len(data)))
        writer.write(data)
        await writer.drain()
        size,=struct.unpack('!I',await reader.readexactly(4))
        if voice:
            if not 44<size<=5000000: raise OSError()
            return await reader.readexactly(size)
        if size>8192: raise OSError()
        return (await reader.readexactly(size)).decode()
    finally:
        writer.close()

def attach_asr(app):
    @app.post('/api/xiaosui/asr')
    async def asr(request:Request):
        if request.headers.get('content-type')!='application/octet-stream':
            raise HTTPException(415,'需要 16 kHz 单声道 PCM')
        length=request.headers.get('content-length','')
        if not length.isdecimal() or len(length)>6 or not 8000<=int(length)<=640000 or int(length)%2:
            raise HTTPException(413,'音频长度应为 0.25 至 20 秒')
        now=time.monotonic()
        while recent and now-recent[0]>60:recent.popleft()
        if len(recent)>=40 or pending.locked():raise HTTPException(429,'请稍后再试')
        recent.append(now)
        try:
            async with asyncio.timeout(10):
                data=await request.body()
            if len(data)!=int(length):raise HTTPException(400,'录音不完整')
            if pending.locked():raise HTTPException(429,'请稍后再试')
            async with pending:
                text=await asyncio.wait_for(transcribe(data),31)
        except (OSError,asyncio.IncompleteReadError,TimeoutError):
            raise HTTPException(503,'本机识别服务暂不可用')
        return {'text':text}

    voice_lock=asyncio.Lock()
    spoken=deque()

    @app.post('/api/xiaosui/tts')
    async def synthesize(request:Request):
        length=request.headers.get('content-length','')
        if request.headers.get('content-type','').split(';')[0]!='text/plain':
            raise HTTPException(415,'请使用纯文本')
        if not length.isdecimal() or len(length)>3 or not 1<=int(length)<=420:
            raise HTTPException(413,'文本过长')
        now=time.monotonic()
        while spoken and now-spoken[0]>60:spoken.popleft()
        if len(spoken)>=70 or voice_lock.locked():raise HTTPException(429,'正在朗读')
        spoken.append(now)
        try:
            data=await asyncio.wait_for(request.body(),4)
            if len(data)!=int(length) or len(data.decode())>120:raise HTTPException(400,'请缩短文本')
            if voice_lock.locked():raise HTTPException(429,'正在朗读')
            async with voice_lock:
                audio=await asyncio.wait_for(transcribe(data,True),25)
        except UnicodeError:
            raise HTTPException(400,'无效文本')
        except (OSError,asyncio.IncompleteReadError,TimeoutError):
            raise HTTPException(503,'语音合成服务暂不可用')
        return Response(content=audio,media_type='audio/wav',headers={'Cache-Control':'no-store'})
