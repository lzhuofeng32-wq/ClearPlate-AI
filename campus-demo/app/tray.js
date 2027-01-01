;(()=>{
 const tray=document.getElementById('tray'),body=document.body;
 const pane=tray.querySelector('.workspace');
 const update=()=>{
   if(body.dataset.page==='tray'){
     pane.scrollTop=tray.querySelector('#foods').scrollTop=0;
     tray.querySelector('#returnHome').focus({preventScroll:true})
   }else if(body.dataset.page==='home'&&!document.querySelector('dialog[open]')){
     document.getElementById('widget').focus({preventScroll:true})
   }
 };
 new MutationObserver(records=>{
   if(body.dataset.page==='tray'||records.some(r=>r.oldValue==='tray'))update()
 }).observe(body,{attributes:true,attributeFilter:['data-page'],attributeOldValue:true});
 if(body.dataset.page==='tray')update();
 document.addEventListener('click',e=>{
   if(body.dataset.page!=='tray'||document.querySelector('dialog[open]'))return;
   if(e.target===body||e.target===document.documentElement)location.hash='home'
 });
})();


;
