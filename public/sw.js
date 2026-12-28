/* StrainAI service worker: shows the server's buy and sell notifications, also while the dashboard is closed.
   It does not cache anything; the dashboard always loads fresh from your server. */
'use strict';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>{
 let m={};try{m=e.data?e.data.json():{}}catch(x){m={title:'StrainAI',body:e.data?e.data.text():''}}
 e.waitUntil(self.registration.showNotification(String(m.title||'StrainAI'),{body:String(m.body||''),tag:m.tag?String(m.tag):undefined,icon:'/icon-192.png',badge:'/icon-192.png',data:{url:m.url==='/owner'?'/owner':'/dashboard'},timestamp:Date.now()}))});
self.addEventListener('notificationclick',e=>{e.notification.close();
 const url=(e.notification.data||{}).url||'/dashboard';
 e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{for(const c of list)if('focus'in c&&(url!=='/owner'||new URL(c.url).pathname.startsWith('/owner')))return c.focus();return self.clients.openWindow(url)}))});
