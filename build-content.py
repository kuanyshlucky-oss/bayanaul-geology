#!/usr/bin/env python3
# Собирает content/*.json в js/content.js — нужно только для открытия index.html двойным кликом (file://).
import json,glob,os
d={}
for f in sorted(glob.glob('content/*.json')):
    d[f.replace(os.sep,'/')]=json.load(open(f,encoding='utf-8'))
js="""/* Автогенерация: python build-content.py. Работает только при открытии через file:// */
(function(){if(location.protocol!=='file:')return;
var C=%s;
var of=window.fetch;
window.fetch=function(u,o){var k=String(u).split('?')[0];
 if(C[k]!==undefined)return Promise.resolve(new Response(JSON.stringify(C[k]),{status:200,headers:{'Content-Type':'application/json'}}));
 return of?of.apply(this,arguments):Promise.reject(new Error('no fetch'));};
})();
""" % json.dumps(d,ensure_ascii=False,separators=(',',':'))
open('js/content.js','w',encoding='utf-8').write(js)
print(len(js)//1024,'KB')
