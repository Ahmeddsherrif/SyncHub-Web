/* boot.js: starts the app once every other script has loaded. */
setInterval(paintSync,5000);setInterval(()=>{if(S.view==='activity'&&!document.hidden)renderActivity()},15000);
setInterval(()=>document.querySelectorAll('.ago[data-ts]').forEach(n=>{n.textContent=ago(+n.dataset.ts)}),30000);

render();paintSync();
desk.sync.list().then(l=>{FS=l;paintSync()});
desk.getSettings().then(s=>{SET=s;if(s.connected)desk.call({action:'rtinfo'}).then(i=>{RT.url=(i&&i.url)||'';paintSync()}).catch(()=>{});hydrateQueue();updateComposerSubmitHint();render();paintSync();if(s.connected)mutate('list');else openCfg()});

addEventListener('online',()=>{hubSig='';pushHubs()});addEventListener('offline',()=>{hubSig='';pushHubs()});
