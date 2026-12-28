importScripts("https://www.gstatic.com/firebasejs/13.0.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/13.0.0/firebase-messaging-compat.js");
firebase.initializeApp({
 apiKey:"AIzaSyCHRcDYPgyxRCr13aQmolakzWbWKHQH1Jc",
 authDomain:"bgc-soil-science.firebaseapp.com",
 projectId:"bgc-soil-science",
 storageBucket:"bgc-soil-science.firebasestorage.app",
 messagingSenderId:"876986624931",
 appId:"1:876986624931:web:1ecc605e1d880fe1ca8816"
});
const messaging=firebase.messaging();
messaging.onBackgroundMessage(payload=>{
 const n=payload.notification||{},d=payload.data||{};
 return self.registration.showNotification(n.title||"GBC Soil Science",{
  body:n.body||"You have a new update.",
  icon:"https://soil-science-gbc.pages.dev/icon-192.png",
  badge:"https://soil-science-gbc.pages.dev/icon-192.png",
  data:{url:d.url||"https://soil-science-gbc.pages.dev/#/notifications"}
 });
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 const url=event.notification.data?.url||"https://soil-science-gbc.pages.dev/#/notifications";
 event.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(list=>{
  for(const client of list){if("focus" in client)return client.navigate(url).then(c=>c&&c.focus())}
  return clients.openWindow(url);
 }));
});
