// Narrow, deterministic dashboard lookups for Xiaosui. Always name the active data source.
window.foodInsightsReply=question=>{
 const q=question.replace(/[\s，。！？,!.?]/g,'');
 const menu=/(菜谱推荐|推荐菜谱|哪些菜|哪道菜|什么菜|热门菜|菜品调整|供餐建议|建议增供|下架候选|哪个菜)/.test(q)&&/(菜谱推荐|推荐菜谱|供餐建议|增供|调整|下架|删除|撤掉|受欢迎|热门|增加供|多做|减量|供应量|多备)/.test(q);
 const carbon=/(碳排放|碳足迹|排了多少碳)/.test(q);
 const metricQ=/(数据分析|统计面板|光盘率|盘均剩余|每盘平均剩|剩余总重)/.test(q);
 if(!menu&&!carbon&&!metricQ)return null;
 const target=menu?'recipeWidget':'analysisWidget';
 const reply=text=>({text,target});
 if(/(打开|查看|带我去|点开)/.test(q)||/^(小穗)?(数据分析|菜谱推荐)$/.test(q))return reply(menu?'可以在这里选一道菜，查看售出率、剩余率和供餐建议。':'可以在这里查看剩余食物的碳足迹、分餐次统计和试供前后对比。');
 if(carbon&&/(怎么算|如何计算|怎么计算|怎样计算|怎么算出|原理|依据|公式)/.test(q))return reply('将有效餐盘中每类食物的剩余净重乘以对应排放因子，再把各项相加。具体因子可以在核算依据里查看。');
 if(!/(多少|几|结果|分析|查看|推荐|下架|调整|增供|受欢迎|删除|建议|热门|供应量|剩余总重|盘均剩余|光盘率|碳排放量|多做|多备|撤掉)/.test(q))return null;
 if(source==='demo'&&/(实测|实际|实时|学校|全校|本校|真实)/.test(q)&&!q.includes('模拟'))return reply('现在展示的是模拟数据。请先在数据接入里切换到现场实测记录。');
 if(source==='live'&&q.includes('模拟'))return reply('当前选中实时数据。切换到模拟数据后，就能查看演示结果。');
 if(!view||!view.now.count)return reply('所选范围内还没有有效餐盘，请检查数据来源和筛选条件。');
 const label=source==='demo'?'模拟数据':way==='http'?(connectionState!=='ok'||staleData()?'上次接口快照':'接口快照'):sourceLabel[way];
 const lead=label+'，按面板当前筛选，';
 if(/(今天|昨天|明天|上周|去年|午餐|晚餐|早餐|窗口|本周|全年|本月)/.test(q))return reply('请在面板中选择要查的日期、窗口和餐次。现在显示的是'+label+'。');
 if(menu){
  const group=/(下架|删除|撤掉)/.test(q)?'remove':/(调整|减量)/.test(q)?'adjust':'add';
  const names=view.parts.filter(p=>p.action===group).map(p=>p.name);
  if(!names.length)return reply(lead+'暂无符合这项条件的菜品。可以查看推荐规则和各道菜的匹配情况。');
  const picked=names.slice(0,3).join('、')+(names.length>3?'等'+names.length+'道菜':'');
  return reply(lead+picked+({add:'售出率高且剩余少，建议先增供百分之五。',remove:'列为下架候选，请先核对师生反馈再决定。',adjust:'建议调整试供，可以查看每道菜的具体原因。'})[group])
 }
 const v=view.now;
 if(carbon)return reply(lead+v.count+'个有效餐盘里的剩余食物，估算产生了约'+kg(v.co2)+'千克二氧化碳当量的隐含排放。');
 return reply(lead+'共'+v.count+'个有效餐盘，剩余食物共'+kg(v.kg)+'千克，平均每盘'+n(v.average)+'克，光盘率为百分之'+n(v.clearRate*100)+'。')
};
