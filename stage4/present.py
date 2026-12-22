"""Display live project excerpts on a projector over SSH."""
import subprocess
import sys
from pathlib import Path
from locate import locate

lines = locate()
ui, app, auth, test = 'static/index.html', 'app.py', 'canteen_access.py', 'stage4/demo_export.py'
pages = {
    '1': ('重量自动更新', '秤的读数怎样显示到网页上？',
          [(ui,1817,0),(ui,752,1,'health'),(ui,752,3,'grams'),(app,119,4,'scale.state()')],
          '等本次刷新结束，再过 800 毫秒查询设备状态。画面另有刷新流程。'),
    '2': ('保存按钮联动', '餐盘还在晃，工作人员能点保存吗？',
          [(ui,751,0,"el('save').disabled"),(ui,752,1,'stable='),(ui,910,0,'busy='),(ui,910,1,'latest=')],
          '正在操作、设备离线、读数不稳、缺少识别结果，任意一项都会禁用保存。'),
    '3': ('入库前复核重量', '按钮亮起后又挪动餐盘，后台如何处理？',
          [(app,257,3)],'保存时重新读取秤的状态。重量不稳、缺失或超出范围，返回 409，暂不入库。'),
    '4': ('按角色显示功能', '为什么只读成员看不到导出按钮？',
          [(ui,620,0,'reader='),(ui,708,0,'exportData'),(ui,663,0,'toTeam')],
          '根据当前角色调整页面入口。指向最近记录的导出 CSV，再看成员管理入口。'),
    '5': ('后端检查导出权限', '直接请求接口，还能拿到 CSV 吗？',
          [(auth,75,2),(auth,86,0),(auth,86,3,'JSONResponse')],
          '服务器从会话识别用户。只读成员请求导出时，直接返回 403。'),
    '6': ('对照测试的设计', '怎样保证两次测试只换了登录身份？',
          [(test,17,7),(test,47,4)],'两个账号访问同一路径。还要检查成功响应的文件类型和西兰花记录。'),
    '7': ('按食堂筛选台账', '管理员导出时，取的是哪家食堂的记录？',
          [(app,303,0),(app,308,0)],'看 WHERE site=? 和绑定的 site()。这段查询限定了导出范围。'),
    '8': ('运行导出对照测试', '现场比较只读成员和管理员的返回结果',[],
          '临时测试库使用模拟设备，调用项目后端路由。这里没有测量台上的餐盘。'),
    '9': ('防止重复记账', '连续提交同一次识别，会多算一盘吗？',
          [(app,250,4),(app,277,0),(app,77,0)],'保存成功后移除待存结果。数据库还对识别编号设置了唯一约束。')
}

def excerpt(file, anchor, offset, match=None):
    first = lines.get(str(anchor),anchor)
    start = first + offset if match else first
    print(f'\n{Path(file).resolve()}  L{start}' + (f'–{first+offset}' if start != first+offset else ''))
    rows = Path(file).read_text(encoding='utf8').splitlines()
    for num in range(start,first+offset+1):
        row = rows[num-1]
        if match:
            row = next((s.strip() for s in row.split(';') if match in s),row)
            if len(row)>120 and match in row:
                i = max(0,row.index(match)-30)
                row = ('…' if i else '')+row[i:i+105]+'…'
        print(f'{num:4} │ {row}')

key = 'm'
while True:
    if sys.stdout.isatty():
        print('\033[2J\033[H',end='')
    print('智眼识余  /  第二环节    同一个平台，不同的身份\n')
    if key in pages:
        title, question, parts, tip = pages[key]
        print(f'{key}  {title}  ·  {question}')
        for part in parts:
            excerpt(*part)
        if key == '8':
            sys.stdout.flush()
            result = subprocess.run(['.venv/bin/python','-B','-W','ignore:Using:Warning:fastapi.testclient',test])
            print('对照测试通过' if not result.returncode else '测试未通过，请核对上方错误')
        print('\n看点  '+tip)
    else:
        for k,(title,question,*_) in pages.items():
            if k in '1489':
                print({'1':'回收窗口','4':'岗位与权限','8':'现场实测','9':'评委追问'}[k])
            print(f'  {k}  {title}  ｜  {question}')
        print('\n主讲顺序  1 → 2 → 3 → 4 → 5 → 8 → 7')
    try:
        key = input('\n输入编号直接切换  ·  m 目录  ·  q 退出  > ').strip().lower()
    except EOFError:
        break
    if key == 'q':
        break
