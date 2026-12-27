"""Bounded chat endpoint for the shared canteen station. No stored conversations."""
import json
import threading
import urllib.request
from fastapi import HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

class Chat(BaseModel):
    question: str = Field(min_length=1, max_length=300)
    history: str = Field(default="", max_length=500)
    context: str = Field(default="", max_length=500)

SYSTEM = """你叫小穗，是“智眼识余”绿色食堂平台的减废助手。以自然简洁的中文直接回答当前问题，通常不超过80字，不复述指令。你能解释节粮方法、分析餐次盘均和菜品标注。没有记录时仍能对话，不能杜撰现场数据。模拟数据不能当真实数据。整盘净重不代表单菜重量，标注次数不等于浪费率。只提出试验和验证方法，不给出臆测的克数、比例、产量或承诺执行操作。"""
running=threading.Event()
active=0
lock=threading.Lock()
slots=threading.BoundedSemaphore(3)

def attach(app):
    @app.post("/api/xiaosui")
    def chat(payload: Chat, request: Request):
        if request.headers.get("sec-fetch-site") == "cross-site":
            raise HTTPException(403,"仅限本站请求")
        if not slots.acquire(blocking=False):
            raise HTTPException(429,"小穗正忙，请稍后再试")
        def stream():
            global active
            with lock:
                active+=1
                running.set()
            try:
                messages=[dict(role="system",content=SYSTEM)]
                for line in payload.history.splitlines()[-12:]:
                    if line.startswith("用户："):
                        messages.append(dict(role="user",content=line[3:]))
                    elif line.startswith("小穗：") and messages[-1]["role"]=="user":
                        messages.append(dict(role="assistant",content=line[3:]))
                if messages[-1]["role"]=="user":
                    messages.pop()
                question=payload.question.removesuffix("（请结合上文，用两句具体的话回答。）")
                if payload.context and not payload.context.startswith("日常问答"):
                    question="统计参考："+payload.context+"\n"+question
                if any(k in question for k in ("举例","例子","具体","比如")):
                    question+=" 请用一个具体场景描述人物的实际做法或对话，避免重复上一条回答。"
                messages.append(dict(role="user",content=question))
                body=dict(messages=messages,
                          temperature=0.55, repeat_penalty=1.12, max_tokens=155, stream=True, chat_template_kwargs={"enable_thinking":False})
                req=urllib.request.Request("http://127.0.0.1:18766/v1/chat/completions",data=json.dumps(body).encode(),headers={"Content-Type":"application/json"})
                with urllib.request.urlopen(req,timeout=110) as response:
                    for raw in response:
                        if raw.startswith(b'data: ') and raw.strip()!=b'data: [DONE]':
                            token=json.loads(raw[6:])["choices"][0]["delta"].get("content")
                            if token:
                                yield json.dumps({"text":token},ensure_ascii=False)+"\n"
                yield '{"done":true}\n'
            except Exception:
                yield '{"error":true}\n'
            finally:
                with lock:
                    active-=1
                    if not active:running.clear()
                slots.release()
        return StreamingResponse(stream(),media_type="application/x-ndjson",headers={"Cache-Control":"no-store"})
