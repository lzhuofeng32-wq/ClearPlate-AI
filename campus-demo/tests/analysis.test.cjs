const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../app/insights/feed.js');
require('../app/insights/engine.js');
require('../app/ops/procure.js');
const { FoodFeed, PlateAnalytics, hlPurchase } = window;

test('an amended tray counts once and clean plates stay in the denominator', () => {
  const parsed = FoodFeed.parse(FoodFeed.example());
  const v = PlateAnalytics.summarize(parsed);
  assert.equal(v.count, 3);
  assert.equal(v.duplicate, 1);
  assert.equal(v.pending, 1);
  assert.equal(v.invalid, 1);
  assert.equal(v.clean, 2);
  assert.equal(v.average, 30);
  assert.ok(Math.abs(v.co2 - (0.055 * 1.016 + 0.035 * 0.266)) < 1e-9);
  assert.ok(PlateAnalytics.recommendations(parsed).every(x => x.action === 'observe'));
});

test('no valid sample is different from a clean plate', () => {
  const parsed = FoodFeed.parse({ ...FoodFeed.example(), plates: [], sales: [] });
  const v = PlateAnalytics.summarize(parsed);
  assert.equal(v.co2, null);
  assert.equal(v.clearRate, null);
});

test('merge shared ingredients before applying stock and reserve', () => {
  const plan = hlPurchase.start({ parts: [
    { name: '炒鸡蛋', days: 2, sold: 20, action: 'keep' },
    { name: '水煮蛋', days: 2, sold: 10, action: 'keep' }
  ] });
  plan.reserve = 5;
  plan.stock.set('鸡蛋', 3);
  const result = hlPurchase.verify(plan);
  assert.deepEqual(result.items, [{ name: '鸡蛋', need: 17.4, stock: 3, buy: 15.27 }]);
});
