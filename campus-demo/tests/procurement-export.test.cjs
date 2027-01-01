const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const code = fs.readFileSync(path.resolve(__dirname, '../app/ops/procure.js'), 'utf8');

// Capture the same Blob and file name used by the browser download button.
async function download(input) {
  let file, name;
  const window = {};
  vm.runInNewContext(code, {
    window,
    Blob,
    URL: {
      createObjectURL(blob) { file = blob; return 'blob:test'; },
      revokeObjectURL() {},
    },
    document: {
      createElement(tag) {
        assert.equal(tag, 'a');
        return { click() { name = this.download; } };
      },
    },
    setTimeout(fn) { fn(); },
  });
  window.hlPurchase.exportPlan(input);
  assert.equal(file.type, 'text/csv;charset=utf-8');
  const bytes = Buffer.from(await file.arrayBuffer());
  assert.equal(bytes.subarray(0, 3).toString('hex'), 'efbbbf');
  return { name, rows: bytes.subarray(3).toString('utf8').split('\r\n') };
}

const plan = {
  date: '2027-01-02', source: 'sample', scope: '午餐', count: 2, reserve: 5,
  items: [
    {name: '大米', need: 0.1, stock: 1, buy: 0},
    {name: '鸡蛋', need: 0.2, stock: 0.001, buy: 0.209},
  ],
  dishes: [{name: '蛋炒饭', kg: 0.4}],
};

test('已保存的草稿携带原始保存时间、账号和版本号，同日不同版本文件名不同', async () => {
  const saved = {...plan, id: 17, author: '采购员', createdAt: '2027-01-01T12:34:56.789Z'};
  const {rows, name} = await download(saved);
  assert.equal(rows[0], '"智眼识余 · 采购草稿","2027-01-02","演示盘"');
  assert.ok(rows.includes('"草稿状态","已保存"'));
  assert.ok(rows.includes('"草稿编号","#17"'));
  assert.ok(rows.includes('"保存人","采购员"'));
  assert.ok(rows.includes('"保存时间","2027-01-01T12:34:56.789Z"'));
  assert.match(name, /#17\.csv$/);
  assert.notEqual(name, (await download({...saved, id: 18})).name);
});

test('未保存的计划不虚构身份，原料合计按各行净采购量求和', async () => {
  const {rows, name} = await download(plan);
  assert.match(name, /未保存\.csv$/);
  assert.ok(rows.includes('"草稿状态","未保存"'));
  for (const field of ['草稿编号', '保存人', '保存时间']) {
    assert.ok(rows.includes('"'+field+'","—"'));
  }
  // Surplus rice must not reduce the number of eggs needed.
  assert.ok(rows.includes('"原料合计","0.3","1.001","0.209"'));
  assert.ok(rows.includes('"蛋炒饭","0.4"'));
});

test('包含公式前缀的保存人和菜名按文本导出，保留逗号和引号', async () => {
  const {rows} = await download({
    ...plan, id: 2, createdAt: '2027-01-01T09:00:00Z', author: '-buyer',
    dishes: [{name: ' =X("a,b")', kg: 1}],
  });
  assert.ok(rows.includes('"保存人","\'-buyer"'));
  assert.ok(rows.includes('"\' =X(""a,b"")","1"'));
});
