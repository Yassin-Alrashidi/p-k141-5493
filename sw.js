var C='shadows-crm-v139';
var A=['./','index.html','css/app.css?v=139','css/light.css?v=139','css/polish.css?v=139','css/desktop.css?v=139','css/inbox.css?v=139','js/config.js?v=139','js/i18n.js?v=139','js/store.js?v=139','js/dial.js?v=139','js/fx.js?v=139','js/inbox.core.js?v=139','js/inbox.ui.js?v=139','js/app.js?v=139','js/desktop.js?v=139','assets/pin.webp?v=139','assets/owl-head.webp','assets/owl-wings.webp','assets/owl-plate.webp','assets/wordmark.webp','assets/icon-192.png','assets/icon-512.png','assets/icon-maskable-512.png','assets/apple-touch-icon.png','assets/eye.webp','manifest.webmanifest','join.html','results.html'];
self.addEventListener('install',function(e){e.waitUntil(caches.open(C).then(function(c){return c.addAll(A)}).then(function(){return self.skipWaiting()}))});
/* activate never reloads the page. It cleans old caches, takes control, and tells the open
   windows which build it holds; the page decides whether that is a real change and reloads
   itself once. The old handler navigated every window here, which reloaded the app on open. */
self.addEventListener('activate',function(e){e.waitUntil(caches.keys().then(function(k){return Promise.all(k.filter(function(x){return x!==C&&x!=='shadows-fonts'}).map(function(x){return caches.delete(x)}))}).then(function(){return self.clients.claim()}).then(function(){return self.clients.matchAll({type:'window'})}).then(function(cl){cl.forEach(function(c){try{c.postMessage({v:C})}catch(x){}})}))});
self.addEventListener('fetch',function(e){var r=e.request;if(r.method!=='GET')return;var u=new URL(r.url);if(/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)){e.respondWith(caches.open('shadows-fonts').then(function(c){return c.match(r).then(function(m){return m||fetch(r).then(function(res){c.put(r,res.clone());return res})})}));return}if(u.origin!==location.origin)return;
/* the page itself: network first, bypassing the HTTP cache, so a deploy lands on the next open */
var doc=r.mode==='navigate'||(r.headers.get('accept')||'').indexOf('text/html')>-1;
if(doc){e.respondWith(fetch(r,{cache:'reload'}).then(function(res){var cp=res.clone();caches.open(C).then(function(c){c.put(r,cp)});return res}).catch(function(){return caches.match(r).then(function(m){return m||caches.match('index.html')})}));return}
/* every other file carries ?v=, so the normal HTTP cache is enough; no forced revalidation */
e.respondWith(fetch(r).then(function(res){var cp=res.clone();caches.open(C).then(function(c){c.put(r,cp)});return res}).catch(function(){return caches.match(r)}))});
