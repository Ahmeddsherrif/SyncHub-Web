/* boot.js: starts the app once every other script has loaded. */
setInterval(paintSync,5000);setInterval(()=>{if(S.view==='activity'&&!document.hidden)renderActivity()},15000);
setInterval(()=>document.querySelectorAll('.ago[data-ts]').forEach(n=>{n.textContent=ago(+n.dataset.ts)}),30000);

render();paintSync();
desk.sync.list().then(l=>{FS=l;paintSync()});
desk.getSettings().then(s=>{SET=s;if(s.connected)desk.call({action:'rtinfo'}).then(i=>{RT.url=(i&&i.url)||'';paintSync()}).catch(()=>{});hydrateQueue();updateComposerSubmitHint();render();paintSync();if(s.connected)snapLoad().then(ok=>{if(ok){render();paintSync()}}).catch(()=>{}).finally(()=>mutate('list'));else openCfg()});   // show the saved list at once, then ask only for what changed

addEventListener('online',()=>{hubSig='';pushHubs()});addEventListener('offline',()=>{hubSig='';pushHubs()});
