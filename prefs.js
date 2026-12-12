/* Local preferences: the one place that reads and writes localStorage for app settings.
   Every value has a default, a corrupt value never throws, and a full/blocked storage never breaks the app. */
const PREFS=(()=>{
  const P='sh_';
  const get=(key,dflt='')=>{try{const v=localStorage.getItem(P+key);return v===null?dflt:v}catch(e){return dflt}};
  const set=(key,val)=>{try{val===null||val===undefined?localStorage.removeItem(P+key):localStorage.setItem(P+key,String(val))}catch(e){}};
  const json=(key,dflt)=>{try{const v=JSON.parse(localStorage.getItem(P+key));return v===null||v===undefined?dflt:v}catch(e){return dflt}};
  const setJson=(key,val)=>{try{localStorage.setItem(P+key,JSON.stringify(val))}catch(e){}};
  return{get,set,json,setJson}})();
