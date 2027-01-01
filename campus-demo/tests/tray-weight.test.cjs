const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const moduleText = file => fs.readFileSync(path.resolve(__dirname, '../app', file), 'utf8');

// Only the element methods used by the real weighing dialog. The test inputs
// each pass individual validation, so the combined limit has to catch them.
function element() {
  const parts = new Map();
  return {
    children: [], validity: {valid: true}, value: '',
    style: {setProperty() {}}, classList: {toggle() {}},
    addEventListener(type, fn) { this[type] = fn; },
    querySelector(key) {
      if (!parts.has(key)) parts.set(key, element());
      return parts.get(key);
    },
    append(child) {
      this.children.push(child);
      child.remove = () => this.children.splice(this.children.indexOf(child), 1);
    },
    replaceChildren() { this.children = []; },
    getContext() { return {clearRect() {}}; },
    showModal() { this.open = true; },
    close() { this.open = false; },
    focus() {}, scrollIntoView() {},
  };
}

function tray() {
  const root = element(), get = name => root.querySelector('weigh'+name);
  const window = {}, saves = [];
  vm.runInNewContext(moduleText('ops/weigh.js'), {
    window, document: {getElementById: id => root.querySelector(id), createElement: element},
    icon: () => '',
  });
  window.showTrayWeigh({
    id: 'tray-test', sample: true, detections: [{label: '米饭'}, {label: '鸡蛋'}],
    defaults: {date: '2027-01-01'}, onSave: ({plate}) => saves.push(plate.waste),
  });
  const rows = get('Rows').children;
  const grams = i => rows[i].querySelector('[name="grams"]');
  function fill(i, value) {
    grams(i).value = String(value);
    get('Form').input({target: {name: 'grams'}});
  }
  function check(over) {
    assert.equal(get('Submit').disabled, over);
    assert.equal(get('Error').hidden, !over);
    if (over) assert.match(get('Error').textContent, /10,000 克/);
  }
  const submit = () => get('Form').submit({preventDefault() {}});
  return {get, rows, grams, fill, check, submit, saves};
}

test('两行合计超重时立即提示并阻止提交，改回 10,000 克后可保存', async () => {
  const t = tray();
  t.fill(0, 6000); t.fill(1, 5000);
  t.check(true);
  t.get('Form').input({target: {name: 'dish'}});
  t.check(true);
  await t.submit();
  assert.equal(t.saves.length, 0);
  assert.equal(t.grams(1).value, '5000');
  t.fill(1, 4000.01); t.check(true);
  t.fill(1, 4000); t.check(false);
  await t.submit();
  assert.deepEqual(Array.from(t.saves[0], row => row.grams), [6000, 4000]);
});

test('勾选光盘跳过重量，取消后恢复输入，移除超限行后可继续', async () => {
  const t = tray();
  t.fill(0, 6000); t.fill(1, 5000);
  const clean = t.get('Clean');
  clean.checked = true; clean.onchange(); t.check(false);
  assert.equal(t.get('Grams').textContent, '0');
  clean.checked = false; clean.onchange(); t.check(true);
  t.rows[1].querySelector('button').onclick(); t.check(false);
  await t.submit();
  assert.deepEqual(Array.from(t.saves[0], row => row.grams), [6000]);
});

test('分项小数相加恰好 10 千克时表单与同步层都允许保存，超出 0.01 克会被拦截', async () => {
  const t = tray();
  t.get('Add').onclick();
  t.fill(0, 9999.94); t.fill(1, 0.03); t.fill(2, 0.03); t.check(false);
  t.fill(2, 0.04); t.check(true);

  // Run the offline synchronization path using an in-memory ledger.
  const context = vm.createContext({
    window: {addEventListener() {}}, location: {protocol: 'file:'},
    localStorage: {getItem() {return null;}, setItem() {}},
    id: element, dlg: element(), photo: null, config: '', source: 'live',
    scroll: {}, n: x => x.toFixed(2), repaint() {},
  });
  for (const file of ['engine', 'feed', 'sync']) {
    vm.runInContext(moduleText('insights/'+file+'.js'), context);
  }
  Object.assign(context, {
    A: context.window.PlateAnalytics, api: context.window.FoodFeed,
    calculate: () => ({records: context.live}),
  });
  await vm.runInContext('loadedBook', context);
  const plate = {id: 'tray-test', status: 'valid', date: '2027-01-01', meal: '午餐', window: '一号窗口'};
  const save = amounts => context.saveWeighed({
    sample: false, sales: [], plate: {...plate, waste: amounts.map(grams => ({dish: '米饭', category: '主食', grams}))},
  }, false);
  await save([9999.94, 0.03, 0.03]);
  assert.equal(context.live.plates.length, 1);
  await assert.rejects(save([9999.94, 0.03, 0.04]), /10 千克/);
});
