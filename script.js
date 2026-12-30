if(window.Capacitor?.isNativePlatform?.())document.body.classList.add("native-app");
import {initializeApp} from "https://www.gstatic.com/firebasejs/13.0.0/firebase-app.js";
import {getAuth,onAuthStateChanged,createUserWithEmailAndPassword,signInWithEmailAndPassword,signInWithCredential,signOut,sendEmailVerification,sendPasswordResetEmail,GoogleAuthProvider,signInWithPopup} from "https://www.gstatic.com/firebasejs/13.0.0/firebase-auth.js";
import {getFirestore,initializeFirestore,memoryLocalCache,collection,doc,getDoc,getDocs,query,where,onSnapshot,writeBatch,setDoc,addDoc,updateDoc,deleteDoc,deleteField,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.0.0/firebase-firestore.js";

// Public web config (not secret). Security comes from firestore.rules.
const cfg={
  apiKey:"AIzaSyCHRcDYPgyxRCr13aQmolakzWbWKHQH1Jc",
  authDomain:"bgc-soil-science.firebaseapp.com",
  projectId:"bgc-soil-science",
  storageBucket:"bgc-soil-science.firebasestorage.app",
  messagingSenderId:"876986624931",
  appId:"1:876986624931:web:1ecc605e1d880fe1ca8816"
};
const app=initializeApp(cfg),auth=getAuth(app);
let db;try{db=initializeFirestore(app,{localCache:memoryLocalCache()})}catch(e){console.warn("Memory Firestore cache unavailable; using standard Firestore cache.",e);db=getFirestore(app)}
let googleRegUser=null;
function setGoogleRegMode(u){googleRegUser=u;const f=$("rf"),pw=$("regPasswordFields");if(!f||!pw)return;pw.hidden=!!u;f.elements.e.readOnly=!!u;if(u){f.elements.e.value=u.email||"";f.elements.n.value=u.displayName||"";f.elements.p.required=false;f.elements.p2.required=false}else{f.elements.e.readOnly=false;f.elements.p.required=true;f.elements.p2.required=true}}
const $=i=>document.getElementById(i),B=document.body,NATIVE_CLASS=window.Capacitor?.isNativePlatform?.()?"native-app ":"";
const cacheGet=k=>{try{return JSON.parse(localStorage.getItem("bgc-cache-"+k)||"null")}catch(e){return null}};
const cacheSet=(k,v)=>{try{localStorage.setItem("bgc-cache-"+k,JSON.stringify(v))}catch(e){}};
const OFFLINE_TIMEOUT_MS=6500;
function offlineRequest(promise,ms=OFFLINE_TIMEOUT_MS){
 let timer;
 return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(new Error("Network request timed out"),{code:"offline/timeout"})),ms)})]).finally(()=>clearTimeout(timer));
}
function isNetworkFailure(e){const c=String(e?.code||"");return c==="offline/timeout"||c.startsWith("unavailable")||c.startsWith("network")||c==="auth/network-request-failed"||/network|offline|timeout|unavailable|failed to fetch/i.test(String(e?.message||""))}
function clearPrivateOfflineCache(uid){
 if(!uid)return;
 try{localStorage.removeItem("bgc-cache-user-profile-"+uid);localStorage.removeItem("bgc-cache-admin-role-"+uid);localStorage.removeItem("bgc-cache-user-private-"+uid);localStorage.removeItem("bgc-cache-own-posts-"+uid);localStorage.removeItem("bgc-cache-notifications-"+uid);localStorage.removeItem("bgc-native-push-token")}catch(e){}
}
let offlineDbPromise=null;
function offlineDb(){
 if(!("indexedDB" in window))return Promise.reject(Error("IndexedDB unavailable"));
 if(offlineDbPromise)return offlineDbPromise;
 offlineDbPromise=new Promise((resolve,reject)=>{
  const req=indexedDB.open("gbc-soil-offline-v1",1);
  req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains("directoryPhotos"))db.createObjectStore("directoryPhotos",{keyPath:"id"})};
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error("IndexedDB open failed"));
 });
 return offlineDbPromise;
}
async function saveDirectoryPhotos(rows){
 try{const dbx=await offlineDb();await new Promise((resolve,reject)=>{
  const tx=dbx.transaction("directoryPhotos","readwrite"),store=tx.objectStore("directoryPhotos");store.clear();
  for(const p of rows){if(p.photoData||p.photoURL||p.photoUrl)store.put({id:p.id,photoData:p.photoData||"",photoURL:p.photoURL||"",photoUrl:p.photoUrl||""})}
  tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error("Photo cache aborted"));
 })}catch(e){console.warn("Student photo cache unavailable",e)}
}
async function readDirectoryPhotos(rows){
 try{const dbx=await offlineDb();return await new Promise((resolve,reject)=>{
  const tx=dbx.transaction("directoryPhotos","readonly"),store=tx.objectStore("directoryPhotos"),out=new Map();let left=rows.length;
  if(!left){resolve(rows);return}
  rows.forEach(p=>{const req=store.get(p.id);req.onsuccess=()=>{const photo=req.result;if(photo)Object.assign(p,photo);if(--left===0)resolve(rows)};req.onerror=()=>{if(--left===0)resolve(rows)}});
  tx.onerror=()=>reject(tx.error);
 })}catch(e){return rows}
}
async function clearDirectoryPhotos(){
 try{const dbx=await offlineDb();await new Promise((resolve,reject)=>{const tx=dbx.transaction("directoryPhotos","readwrite");tx.objectStore("directoryPhotos").clear();tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}catch(e){}
}


function cropPhoto(file){
 return new Promise((resolve,reject)=>{
  if(!file||!file.type.startsWith("image/")){reject(Error("Choose an image file."));return}
  const url=URL.createObjectURL(file),img=new Image(),dlg=$("photoCropDialog"),cv=$("photoCropCanvas"),ctx=cv.getContext("2d"),zoom=$("photoCropZoom"),size=300;
  let source=img,done=false,scale=1,x=0,y=0,drag=null,pointers=new Map(),pinchStart=0,pinchZoom=1,pinchAnchor=null,crop={left:30,top:30,size:240},resize=null;
  const finish=value=>{if(done)return;done=true;try{dlg.close()}catch(e){}URL.revokeObjectURL(url);resolve(value)};
  const dimensions=()=>({w:source.naturalWidth||source.width,h:source.naturalHeight||source.height});
  const baseScale=()=>{const d=dimensions();return Math.max(size/d.w,size/d.h)};
  const clampImage=()=>{const d=dimensions();x=Math.min(crop.left,Math.max(size-d.w*scale,x));y=Math.min(crop.top,Math.max(size-d.h*scale,y))};
  const reset=()=>{const d=dimensions();crop={left:30,top:30,size:240};zoom.value="1";scale=baseScale();x=(size-d.w*scale)/2;y=(size-d.h*scale)/2;clampImage()};
  const draw=()=>{
   const d=dimensions();ctx.clearRect(0,0,size,size);ctx.drawImage(source,x,y,d.w*scale,d.h*scale);
   const l=crop.left,t=crop.top,s=crop.size;
   ctx.fillStyle="rgba(0,0,0,.58)";ctx.fillRect(0,0,size,t);ctx.fillRect(0,t+s,size,size-t-s);ctx.fillRect(0,t,l,s);ctx.fillRect(l+s,t,size-l-s,s);
   ctx.strokeStyle="#fff";ctx.lineWidth=2;ctx.strokeRect(l+1,t+1,s-2,s-2);
   ctx.strokeStyle="rgba(255,255,255,.72)";ctx.lineWidth=1;
   for(let n=1;n<3;n++){const q=n*s/3;ctx.beginPath();ctx.moveTo(l+q,t);ctx.lineTo(l+q,t+s);ctx.moveTo(l,t+q);ctx.lineTo(l+s,t+q);ctx.stroke()}
   const k=Math.max(12,Math.min(22,s*.085));ctx.strokeStyle="#fff";ctx.lineWidth=3;
   [[l,t,1,1],[l+s,t,-1,1],[l,t+s,1,-1],[l+s,t+s,-1,-1]].forEach(([cx,cy,h,v])=>{ctx.beginPath();ctx.moveTo(cx+h*k,cy);ctx.lineTo(cx,cy);ctx.lineTo(cx,cy+v*k);ctx.stroke()});
  };
  const zoomAt=(value,ax=crop.left+crop.size/2,ay=crop.top+crop.size/2)=>{const old=scale,pointX=(ax-x)/old,pointY=(ay-y)/old;zoom.value=String(Math.max(1,Math.min(3,value)));scale=baseScale()*Number(zoom.value);x=ax-pointX*scale;y=ay-pointY*scale;clampImage();draw()};
  const hitHandle=(px,py)=>{
   const l=crop.left,t=crop.top,r=l+crop.size,b=t+crop.size,margin=20;
   const nearL=Math.abs(px-l)<margin,nearR=Math.abs(px-r)<margin,nearT=Math.abs(py-t)<margin,nearB=Math.abs(py-b)<margin;
   if(nearT&&nearL)return"tl";if(nearT&&nearR)return"tr";if(nearB&&nearL)return"bl";if(nearB&&nearR)return"br";
   if(nearL&&py>=t-4&&py<=b+4)return"l";if(nearR&&py>=t-4&&py<=b+4)return"r";
   if(nearT&&px>=l-4&&px<=r+4)return"t";if(nearB&&px>=l-4&&px<=r+4)return"b";
   return"";
  };
  const resizeTo=(h,px,py,initial)=>{
   const {left:l,top:t,size:s}=initial,midX=l+s/2,midY=t+s/2;let next=s,nl=l,nt=t,max=300;
   if(h==="l"||h==="r"){const anchor=h==="l"?l+s:l;max=Math.min(h==="l"?anchor:size-anchor,2*midY,2*(size-midY));next=h==="l"?anchor-px:px-anchor;next=Math.max(100,Math.min(max,next));nl=h==="l"?anchor-next:anchor;nt=midY-next/2}
   else if(h==="t"||h==="b"){const anchor=h==="t"?t+s:t;max=Math.min(2*midX,2*(size-midX),h==="t"?anchor:size-anchor);next=h==="t"?anchor-py:py-anchor;next=Math.max(100,Math.min(max,next));nl=midX-next/2;nt=h==="t"?anchor-next:anchor}
   else{
    const right=h==="tr"||h==="br",bottom=h==="bl"||h==="br",ax=right?l:l+s,ay=bottom?t:t+s;
    const dx=px-(right?l+s:l),dy=py-(bottom?t+s:t);
    const delta=(Math.abs(dx)>Math.abs(dy)?(right?dx:-dx):(bottom?dy:-dy));
    const availableX=right?size-ax:ax,availableY=bottom?size-ay:ay;next=Math.max(100,Math.min(availableX,availableY,s+delta));
    nl=right?ax:ax-next;nt=bottom?ay:ay-next;
   }
   crop={left:Math.max(0,Math.min(size-next,nl)),top:Math.max(0,Math.min(size-next,nt)),size:next};
   clampImage();draw();
  };
  img.onload=()=>{
   cv.width=size;cv.height=size;reset();
   $("photoCropCancel").onclick=()=>finish(null);
   $("photoCropRotate").onclick=()=>{const d=dimensions(),rot=document.createElement("canvas");rot.width=d.h;rot.height=d.w;const rctx=rot.getContext("2d");rctx.translate(rot.width/2,rot.height/2);rctx.rotate(Math.PI/2);rctx.drawImage(source,-d.w/2,-d.h/2);source=rot;reset();draw()};
   $("photoCropApply").onclick=()=>{try{const out=document.createElement("canvas");out.width=320;out.height=320;const srcX=(crop.left-x)/scale,srcY=(crop.top-y)/scale,srcSize=crop.size/scale;out.getContext("2d").drawImage(source,srcX,srcY,srcSize,srcSize,0,0,320,320);let q=.82,data=out.toDataURL("image/jpeg",q);while(data.length>145000&&q>.42){q-=.08;data=out.toDataURL("image/jpeg",q)}if(data.length>180000)throw Error("Image is too large after cropping. Choose another photo.");finish(data)}catch(e){$("photoCropMsg").textContent=e.message}};
   zoom.oninput=()=>zoomAt(Number(zoom.value));
   const point=e=>{const rect=cv.getBoundingClientRect();return{x:(e.clientX-rect.left)*(size/rect.width),y:(e.clientY-rect.top)*(size/rect.height)}};
   const distance=()=>{const pts=[...pointers.values()];return pts.length<2?0:Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y)};
   cv.onpointerdown=e=>{e.preventDefault();cv.setPointerCapture(e.pointerId);const p=point(e);pointers.set(e.pointerId,p);if(pointers.size===1){const edge=hitHandle(p.x,p.y);if(edge)resize={edge,start:{...crop}};else drag={px:p.x,py:p.y,x,y}}else if(pointers.size===2){pinchStart=distance();pinchZoom=Number(zoom.value);pinchAnchor={x:( [...pointers.values()][0].x+[...pointers.values()][1].x)/2,y:([...pointers.values()][0].y+[...pointers.values()][1].y)/2};drag=null;resize=null}};
   cv.onpointermove=e=>{if(!pointers.has(e.pointerId))return;const p=point(e);pointers.set(e.pointerId,p);if(pointers.size>=2&&pinchStart){const pts=[...pointers.values()],ax=(pts[0].x+pts[1].x)/2,ay=(pts[0].y+pts[1].y)/2;zoomAt(pinchZoom*distance()/pinchStart,pinchAnchor.x,pinchAnchor.y);x+=ax-pinchAnchor.x;y+=ay-pinchAnchor.y;pinchAnchor={x:ax,y:ay};clampImage();draw()}else if(resize){resizeTo(resize.edge,p.x,p.y,resize.start)}else if(drag){x=drag.x+p.x-drag.px;y=drag.y+p.y-drag.py;clampImage();draw()}};
   const stop=e=>{pointers.delete(e.pointerId);if(pointers.size<2)pinchStart=0;if(!pointers.size){drag=null;resize=null}else if(pointers.size===1){const p=[...pointers.values()][0];drag={px:p.x,py:p.y,x,y};resize=null}};
   cv.onpointerup=stop;cv.onpointercancel=stop;cv.onlostpointercapture=stop;
   $("photoCropMsg").textContent="Drag the photo to move. Pull any crop edge or corner to resize the square.";
   const help=$("photoCropZoom").parentElement.querySelector("span");if(help)help.textContent="Move photo · Drag all four edges/corners to crop · Pinch or zoom";
   draw();dlg.showModal();
  };
  img.onerror=()=>{URL.revokeObjectURL(url);reject(Error("This image format could not be opened. Choose JPG or PNG."))};img.src=url;
 });
}
const revivePosts=a=>(a||[]).map(p=>({...p,createdAt:p.createdAt&&p.createdAt.seconds?{seconds:p.createdAt.seconds,toDate(){return new Date(this.seconds*1000)}}:p.createdAt}));
const storePosts=a=>(a||[]).map(p=>({...p,createdAt:secs(p)?{seconds:secs(p)}:null}));

const ICN={
settings:'<circle cx="12" cy="12" r="3.2"/><path d="M10.2 2.8h3.6l.55 2.25a7.6 7.6 0 011.75 1.02l2.2-.7 1.8 3.12-1.65 1.62a7.8 7.8 0 010 2.02l1.65 1.62-1.8 3.12-2.2-.7a7.6 7.6 0 01-1.75 1.02l-.55 2.25h-3.6l-.55-2.25a7.6 7.6 0 01-1.75-1.02l-2.2.7-1.8-3.12 1.65-1.62a7.8 7.8 0 010-2.02L3.9 8.5l1.8-3.12 2.2.7a7.6 7.6 0 011.75-1.02z"/>',
user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7"/>',
users:'<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-4 3-6 7-6s7 2 7 6M17 5a3.5 3.5 0 010 7M22 20c0-3-2-5-4-5.5"/>',
chat:'<path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/>',
plus:'<path d="M12 5v14M5 12h14"/>',
shield:'<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
news:'<path d="M5 3h14v18H5zM9 8h6M9 12h6M9 16h4"/>',
key:'<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
sparkle:'<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
pencil:'<path d="M4 20l1-5L16 4l4 4L9 19z"/>',
logout:'<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>',
heart:'<path d="M12 20s-8-5-8-11a4.5 4.5 0 018-2.7A4.5 4.5 0 0120 9c0 6-8 11-8 11z"/>',
heartf:'<path fill="currentColor" d="M12 20s-8-5-8-11a4.5 4.5 0 018-2.7A4.5 4.5 0 0120 9c0 6-8 11-8 11z"/>',
cal:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
clip:'<path d="M20 11l-8 8a5 5 0 01-7-7l9-9a3.5 3.5 0 015 5l-9 9a2 2 0 01-3-3l8-8"/>',
lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
pin:'<path d="M9 3h6l-1 6 3 3H7l3-3zM12 12v9"/>',
share:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.7 10.7l6.6-4M8.7 13.3l6.6 4"/>',
check:'<path d="M5 12l5 5 9-10"/>',
camera:'<path d="M4 8h3l2-3h6l2 3h3v12H4z"/><circle cx="12" cy="13" r="3.5"/>',
wa:'<path d="M21 12a9 9 0 01-13.3 7.9L3 21l1.2-4.5A9 9 0 1121 12z"/><path d="M9 9c0 3 3 6 6 6l1.5-1.5-2-1-1 .8c-1-.4-2-1.4-2.4-2.4l.8-1-1-2z"/>',
msg:'<path d="M21 3L3 11l7 3 3 7z"/><path d="M10 14l11-11"/>',
fb:'<path fill="currentColor" stroke="none" d="M14 8h3V4h-3a4 4 0 00-4 4v3H7v4h3v6h4v-6h3l1-4h-4V8z"/>',
copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 012-2h9"/>',
x:'<path d="M6 6l12 12M18 6L6 18"/>',
left:'<path d="M19 12H5M11 6l-6 6 6 6"/>',
sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
moon:'<path d="M20 14.5A8.5 8.5 0 019.5 4 8.5 8.5 0 1020 14.5z"/>',
book:'<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19a2 2 0 012-2h13"/>',
clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
down:'<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
thumb:'<path d="M7 11v9H4v-9zM7 11l4-8a2 2 0 012 2v4h5a2 2 0 012 2.2l-1 6A2 2 0 0117 20H7"/>',
image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>',
bell:'<path d="M18 8a6 6 0 00-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>' ,
download:'<path d="M12 3v12m-5-5l5 5 5-5M4 20h16"/>' ,
menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
up:'<path d="M12 19V5M6 11l6-6 6 6"/>',
palette:'<path d="M12 3a9 9 0 100 18c1.5 0 2-1 2-2s-1-1.5-1-2.5 1-1.5 2-1.5h2a4 4 0 004-4c0-4.5-4-8-9-8z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>'};
const SHP={leaf:'<path d="M20 4C10 4 4 10 4 18c0 1 .2 2 .5 3 1-.4 2-1 3-2 8 0 12.5-6 12.5-15z"/>',
sprout:'<path d="M12 22v-9" stroke="currentColor" stroke-width="2" fill="none"/><path d="M12 13C12 7 7 4 3 4c0 5 3 9 9 9zM12 11c0-4 3-7 8-7 0 4-3 7-8 7z"/>',
petal:'<path d="M12 2c4 4 6 8 6 12a6 6 0 01-12 0c0-4 2-8 6-12z"/>',
drop:'<path d="M12 2s7 7.5 7 13a7 7 0 01-14 0c0-5.5 7-13 7-13z"/>',
bubble:'<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="8.5" cy="8.5" r="2" opacity=".6"/>',
spark:'<path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z"/>',
dust:'<circle cx="12" cy="12" r="4.5"/>',
grain:'<path d="M12 22V9M12 9C9 8 8 5 8 2c3 1 4 4 4 7zm0 0c3-1 4-4 4-7-3 1-4 4-4 7zm0 6c-3-1-4-4-4-7 3 1 4 4 4 7zm0 0c3-1 4-4 4-7-3 1-4 4-4 7z"/>',
cloud:'<path d="M7 18a4 4 0 010-8 5 5 0 019.6-1A4.5 4.5 0 0117 18z"/>',
flower:'<circle cx="12" cy="5.5" r="4"/><circle cx="18.5" cy="10" r="4"/><circle cx="16" cy="17.5" r="4"/><circle cx="8" cy="17.5" r="4"/><circle cx="5.5" cy="10" r="4"/>',
moon:'<path d="M20 14.5A8.5 8.5 0 019.5 4 8.5 8.5 0 1020 14.5z"/>'};
const ico=n=>'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">'+(ICN[n]||"")+"</svg>";
const shp=n=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+(SHP[n]||"")+"</svg>";
const bn=t=>/[\u0980-\u09FF]/.test(t||"")?' class="bn"':"";
const saveBtn=on=>ico(on?"heartf":"heart")+L(on?"saved":"save");
const YR=["1st Year","2nd Year","3rd Year","4th Year","Masters"];
const SS=["2020-2021","2021-2022","2022-2023","2023-2024","2024-2025","2025-2026","2026-2027"];
const TH=[["slate","Slate Mist","#3f5b7a"],["black","Black Night","#2dd4bf"]];
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
const PH=/^(\+?88)?01[3-9]\d{8}$/;
const okUrl=u=>/^https?:\/\//i.test(u||"");
const secs=p=>(p.createdAt&&p.createdAt.seconds)||0;
const byNew=(a,b)=>secs(b)-secs(a);
const byPin=(a,b)=>(b.pinned?1:0)-(a.pinned?1:0)||byNew(a,b);
const isoDay=p=>p.createdAt&&p.createdAt.toDate?p.createdAt.toDate().toISOString().slice(0,10):"";
function fd(p){const d=p.noticeDate?new Date(p.noticeDate+"T00:00:00"):(p.createdAt&&p.createdAt.toDate?p.createdAt.toDate():null);return d&&!isNaN(d)?d.toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"}):""}
function toast(t){try{navigator.vibrate&&navigator.vibrate(12)}catch(x){}const e=$("toast");e.textContent=T(t);e.classList.add("show");clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove("show"),5000)}
function err(e){return T(err0(e))}
function err0(e){const c=(e&&e.code)||"";const m={"auth/email-already-in-use":"This email is already registered. Try logging in.","auth/invalid-credential":"Wrong email or password.","auth/wrong-password":"Wrong email or password.","auth/user-not-found":"Wrong email or password.","auth/invalid-email":"Please enter a valid email.","auth/weak-password":"Password must be at least 8 characters.","auth/too-many-requests":"Too many attempts. Please wait a while and try again.","auth/network-request-failed":"Network problem. Check your internet connection."};
 if(m[c])return m[c];if(c.indexOf("permission")>-1)return "Not allowed. Log in with a verified email, or check the Firestore rules.";return "Something went wrong. "+((e&&e.message)||"")}

document.querySelectorAll(".yr").forEach(s=>s.innerHTML=YR.map(y=>"<option>"+y+"</option>").join(""));
document.querySelectorAll(".ss").forEach(s=>{s.innerHTML=SS.map(y=>"<option>"+y+"</option>").join("");s.value="2025-2026"});
function syncWhatsAppFields(prefix){const same=$(prefix==="reg"?"regWhatsAppSame":"profileWhatsAppSame"),wrap=$(prefix==="reg"?"regWhatsAppAlt":"profileWhatsAppAlt");if(same&&wrap)wrap.hidden=same.checked}
$("regWhatsAppSame").addEventListener("change",()=>syncWhatsAppFields("reg"));$("profileWhatsAppSame").addEventListener("change",()=>{syncWhatsAppFields("profile");syncProfileSave()});syncWhatsAppFields("reg");syncWhatsAppFields("profile");

// Light, dark and system appearance modes.
function setTheme(k){const actual=k==="system"?(matchMedia("(prefers-color-scheme:dark)").matches?"black":"slate"):k==="dark"?"black":"slate";document.documentElement.dataset.theme=actual;try{localStorage.setItem("bgc-theme",k)}catch(e){}if($("sw"))$("sw").classList.toggle("night",actual==="black");document.querySelectorAll("[data-theme-choice]").forEach(b=>b.classList.toggle("active",b.dataset.themeChoice===k));if(typeof fx==="function")fx()}
let st="system";try{st=localStorage.getItem("bgc-theme")||"system"}catch(e){}
if(st==="auto")st="system";if(st==="midnight"||st==="black")st="dark";if(st==="slate")st="light";
setTheme(["light","dark","system"].includes(st)?st:"system");

// state
let HASPOLL=false,PG="",FS=1,DIP=null,LAST=0,DONE=new Set(),RX={},MYRX="",CM=[],REPLY=null,CURN=null,SEEN=[];try{DONE=new Set(JSON.parse(localStorage.getItem("bgc-done")||"[]"));SEEN=JSON.parse(localStorage.getItem("bgc-seen")||"[]")}catch(e){}try{FS=+localStorage.getItem("bgc-fs")||1;LAST=+localStorage.getItem("bgc-last")||0}catch(e){}
let LG="en";try{LG=localStorage.getItem("bgc-lang")||"en"}catch(e){}
let AUTH_READY=false,PUB_ERROR="",AUTH_EVENT_SEQ=0;let me=null,prof=null,adm=false,PUB=[],ALL=[],cat="All";
let RR=[],RY="1st Year",RD="Saturday";

function extras(p){const L=[["Subject",p.subject],["Teacher",p.teacher],["Department",p.department],["Class",p.classYear],["Issued",p.issuedDate],["Deadline",p.deadline],["Time",p.examTime]].filter(x=>x[1]).map(x=>x[0]+": "+esc(x[1]));
 let h=L.length?'<div class="meta">'+L.join(" · ")+"</div>":"";
 if(okUrl(p.attachmentUrl)){const src=imgSrc(p.attachmentUrl),u=esc(p.attachmentUrl);
  if(src)h+='<a href="'+u+'" target="_blank" rel="noopener noreferrer"><img class="pimg" src="'+esc(src)+'" loading="lazy" alt="Attachment preview" onerror="this.parentNode.style.display=\'none\'"></a>';
  h+='<div class="meta"><a class="au" href="'+u+'" target="_blank" rel="noopener noreferrer">'+ico("clip")+'Open attachment</a></div>'}
 return h}
function imgSrc(u){if(!okUrl(u))return "";const m=u.match(/drive\.google\.com\/file\/d\/([\w-]+)/)||u.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([\w-]+)/);
 if(m)return "https://drive.google.com/thumbnail?id="+m[1]+"&sz=w1000";
 return /\.(jpe?g|png|gif|webp)(\?.*)?$/i.test(u)?u:""}
function card(p,i){return '<article class="card notice-list-card" data-n="'+esc(p.id)+'" style="animation-delay:'+Math.min(i,8)*35+'ms"><div class="row"><span class="tag '+esc(p.category)+'">'+esc(p.category)+'</span><span>'+ico("cal")+esc(fd(p))+'</span></div><button class="notice-title'+(bn(p.title)?" bn":"")+'" type="button" data-notice-open="'+esc(p.id)+'">'+esc(p.title)+'</button><div class="notice-list-foot"><span>'+esc(p.subject||p.teacher||"GBC Soil Science")+'</span><span>'+(LG==="bn"?"বিস্তারিত পড়ুন":"Read full notice")+' →</span></div></article>'}
let RDY=false;
function render(){const q=$("q").value.trim().toLowerCase(),sb=$("sub")?$("sub").value:"";$("list").classList.toggle("settled",RDY);RDY=RDY||PUB.length>0;
 const r=PUB.filter(p=>(cat=="All"||p.category==cat||(cat=="Saved"&&SAV.indexOf(p.id)>-1)||(cat=="Done"&&DONE.has(p.id)))&&(!sb||p.subject==sb)&&(!q||[p.title,p.description,p.authorName].join(" ").toLowerCase().indexOf(q)>-1)).sort((a,b)=>(DONE.has(a.id)?1:0)-(DONE.has(b.id)?1:0)||byPin(a,b));
 $("list").innerHTML=r.length?r.map(card).join(""):PUB_ERROR?'<div class="empty-state" style="grid-column:1/-1"><span class="empty-state-icon">⚠️</span><b>নোটিশ লোড করা যায়নি</b><small>ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।</small></div>':'<div class="empty-state" style="grid-column:1/-1"><span class="empty-state-icon">📭</span><b>এখনো কোনো নোটিশ নেই</b><small>নতুন নোটিশ প্রকাশিত হলে এখানে দেখা যাবে।</small></div>'}
let NOTICE_BOOTSTRAPPED=false;
function publishTimeVisible(v){
 if(v==null||v==="")return true;
 let t=NaN;
 if(typeof v==="number")t=v;
 else if(v instanceof Date)t=v.getTime();
 else if(v&&typeof v.toMillis==="function")t=v.toMillis();
 else if(v&&typeof v.seconds==="number")t=v.seconds*1000;
 else if(typeof v==="string")t=Date.parse(v);
 return !Number.isFinite(t)||t<=Date.now();
}
const PUBLISHED_STATUSES=["published","Published","PUBLISHED"];
let PUB_LOAD=0;
async function loadPub(){
 const ticket=++PUB_LOAD,oldIds=new Set(PUB.map(p=>p.id));
 // Paint the last saved notice list immediately; refresh it from Firestore in the background.
 if(!PUB.length){
  const saved=cacheGet("published");
  if(Array.isArray(saved)&&saved.length){
   PUB=revivePosts(saved);PUB_ERROR="";
   fillSubj();render();renderPinnedHome();renderUpcoming();renderDashboard();stats();newBadge();
  }
 }
 try{
  let snap;
  if(adm)snap=await offlineRequest(getDocs(collection(db,"notices")));
  else{
   try{snap=await offlineRequest(getDocs(query(collection(db,"notices"),where("status","in",PUBLISHED_STATUSES))))}
   catch(queryError){snap=await offlineRequest(getDocs(query(collection(db,"notices"),where("status","==","published"))))}
  }
  if(ticket!==PUB_LOAD)return;
  const incoming=snap.docs.map(d=>Object.assign({id:d.id},d.data())),prior=cacheGet("published")||[],rows=snap.metadata?.fromCache?[...new Map([...revivePosts(prior),...incoming].map(p=>[p.id,p])).values()]:incoming;
  PUB=rows.filter(p=>String(p.status||"").trim().toLowerCase()==="published"&&publishTimeVisible(p.publishAt));
  PUB_ERROR="";cacheSet("published",storePosts(PUB));
  if(NOTICE_BOOTSTRAPPED)notifyNewNotices(PUB.filter(p=>!oldIds.has(p.id)));
  NOTICE_BOOTSTRAPPED=true;
 }catch(e){
  if(ticket!==PUB_LOAD)return;
  const saved=cacheGet("published");
  if(saved){PUB=revivePosts(saved);PUB_ERROR=""}else{PUB=[];PUB_ERROR=err(e)}
  if(navigator.onLine)toast(err(e));else toast(L("off"));
 }
 if(ticket!==PUB_LOAD)return;
 fillSubj();render();renderPinnedHome();renderUpcoming();renderDashboard();stats();newBadge();openDeep();
 if(!nativeHomeSplashReady){nativeHomeSplashReady=true;dismissNativeSplash()}
}
let DEEP=false;
function openDeep(){if(DEEP)return;const m=location.hash.match(/^#notice=(.+)$/);if(!m)return;DEEP=true;const id=decodeURIComponent(m[1]);if(PUB.some(p=>p.id==id))openNotice(id);else toast("Notice not found or not published yet.")}
function fillSubj(){const s=$("sub");if(!s)return;const v=s.value,set=[...new Set(PUB.map(p=>String(p.subject||"").trim()).filter(Boolean))].sort();s.innerHTML='<option value="">'+esc(L("cSubAll"))+"</option>"+set.map(x=>"<option>"+esc(x)+"</option>").join("");s.value=set.indexOf(v)>-1?v:""}
function renderPinnedHome(){
 const wrap=$("homePinned"),el=$("homePinnedList");if(!wrap||!el)return;
 const rows=PUB.filter(p=>p.pinned).slice().sort(byPin).slice(0,4);
 wrap.hidden=!rows.length;
 el.innerHTML=rows.map(p=>'<button class="home-pinned-item" type="button" data-notice-open="'+esc(p.id)+'"><span class="home-pinned-tag">📌 '+(LG==="bn"?"পিন করা নোটিশ":"PINNED NOTICE")+'</span><b>'+esc(p.title)+'</b><small>'+esc(p.category||"Notice")+' · '+esc(fd(p))+'</small></button>').join("");
}
function renderUpcoming(){const w=$("upw"),el=$("upcoming");if(!w||!el)return;const now=Date.now();
 const U=PUB.filter(p=>(p.category=="Assignment"&&p.deadline)||(p.category=="Exam"&&p.noticeDate)).map(p=>({p,d:p.category=="Assignment"?p.deadline:p.noticeDate})).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x.d)&&new Date(x.d+"T23:59:59").getTime()>=now).sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:0).slice(0,4);
 w.hidden=!U.length;
 el.innerHTML=U.length?'<div class="row"><b>'+ico("clock")+esc(L("upT"))+"</b></div>"+U.map(x=>'<div class="rrow"><span class="rt">'+esc(fd({noticeDate:x.d}))+'</span><span><b'+bn(x.p.title)+">"+esc(x.p.title)+'</b><small>'+esc(x.p.category)+" · "+esc(x.p.subject||x.p.teacher||"")+"</small></span></div>").join(""):""}
let HOME_STUDENT_COUNT=null,HOME_CLASSES=[],HOME_EXAMS=[],HOME_OFF_STATUS=null;
function renderDashboard(){
 const el=$("smartDashboard");if(!el)return;
 const next=HOME_EXAMS.filter(x=>x.startDate&&x.startDate>=homeIsoDay(new Date())).sort((a,b)=>String(a.startDate).localeCompare(String(b.startDate)))[0];
 const todayText=HOME_CLASSES.length?HOME_CLASSES.map(g=>'<div class="dash-class-year"><b>'+esc(g.year)+'</b>'+g.rows.map(r=>'<div class="dash-class-row"><span>'+esc(r.time)+'</span><span><b>'+esc(r.subject)+'</b><small>'+esc(r.teacher||"")+'</small></span></div>').join("")+'</div>').join(""):'<span class="dash-muted">'+(LG==="bn"?"আজ কোনো ক্লাস নেই":"No classes today")+'</span>';
 const examText=next?'<b>'+esc(next.title)+'</b><small>'+homeNiceDate(next.startDate)+' – '+homeNiceDate(next.endDate)+'</small>':'<span class="dash-muted">'+(LG==="bn"?"কোনো আসন্ন পরীক্ষা নেই":"No upcoming exams")+'</span>';
 const labels=LG==="bn"?["মোট শিক্ষার্থী","মোট প্রকাশিত নোটিশ","আজকের ক্লাস","সামনে পরীক্ষা"]:["Total students","Published notices","Today's classes","Upcoming exam"];
 el.innerHTML='<div class="home-dashboard-grid">'+
 '<section class="home-dash-card"><span class="dash-kicker">'+labels[0]+'</span><strong class="dash-number">'+(HOME_STUDENT_COUNT==null?"—":HOME_STUDENT_COUNT)+'</strong></section>'+
 '<section class="home-dash-card"><span class="dash-kicker">'+labels[1]+'</span><strong class="dash-number">'+PUB.length+'</strong></section>'+
 '<section class="home-dash-card"><span class="dash-kicker">'+(HOME_OFF_STATUS?(LG==="bn"?"কলেজ বন্ধ":"College Off Time"):labels[2])+'</span><div class="dash-detail">'+(HOME_OFF_STATUS?'<b>'+esc(HOME_OFF_STATUS.title)+'</b><small>'+esc(HOME_OFF_STATUS.detail)+'</small>':todayText)+'</div></section>'+
 '<section class="home-dash-card"><span class="dash-kicker">'+labels[3]+'</span><div class="dash-detail">'+examText+'</div></section></div>';
}
async function refreshStudentCount(){
 try{
  if(adm){
   const snap=await getDocs(collection(db,"publicProfiles"));
   HOME_STUDENT_COUNT=snap.size;
   await setDoc(doc(db,"settings","publicStats"),{approvedStudents:snap.size,updatedAt:serverTimestamp()});
  }else{
   const d=await getDoc(doc(db,"settings","publicStats"));
   HOME_STUDENT_COUNT=d.exists()&&Number.isFinite(d.data().approvedStudents)?d.data().approvedStudents:null;
  }
 }catch(e){HOME_STUDENT_COUNT=null}
 renderDashboard();
}
let DIR_LOAD=0,DIR_ROWS=[];
function studentDirectoryCard(p,canOpen){
 const photo=p.photoData||p.photoURL||p.photoUrl||"",theme=/^theme-0[1-9]$/.test(p.cardTheme||"")?p.cardTheme:"theme-01";
 const name=esc(p.name||p.nickname||"Student"),nickname=String(p.nickname||"").trim(),phone=p.showPhone&&p.phone?String(p.phone):"",wa=p.showPhone?(p.whatsappPhone||p.phone||""):"";
 const roll=String(p.roll??"").trim(),session=String(p.session??"").trim().replace(/(20\d{2})\s*[-–/]\s*(20\d{2})/,(m,a,b)=>a+"–"+b);
 const rawYear=String(p.year||"").trim(),yearMap={"First Year":LG==="bn"?"১ম বর্ষ":"1st Year","Second Year":LG==="bn"?"২য় বর্ষ":"2nd Year","Third Year":LG==="bn"?"৩য় বর্ষ":"3rd Year","Fourth Year":LG==="bn"?"৪র্থ বর্ষ":"4th Year","Masters":LG==="bn"?"মাস্টার্স":"Masters","1st Year":LG==="bn"?"১ম বর্ষ":"1st Year","2nd Year":LG==="bn"?"২য় বর্ষ":"2nd Year","3rd Year":LG==="bn"?"৩য় বর্ষ":"3rd Year","4th Year":LG==="bn"?"৪র্থ বর্ষ":"4th Year","১ম বর্ষ":LG==="bn"?"১ম বর্ষ":"1st Year","২য় বর্ষ":LG==="bn"?"২য় বর্ষ":"2nd Year","৩য় বর্ষ":LG==="bn"?"৩য় বর্ষ":"3rd Year","৪র্থ বর্ষ":LG==="bn"?"৪র্থ বর্ষ":"4th Year"};
 const year=yearMap[rawYear]||rawYear,gender=p.gender==="female"?"female":p.gender==="male"?"male":"",genderSymbol=gender==="female"?"♀":gender==="male"?"♂":"";
 const meta='<div class="student-card-meta"><div class="student-card-meta-top"><span>Soil Science</span><i aria-hidden="true">·</i><span>'+esc(session)+'</span></div><div class="student-card-meta-bottom"><span>'+esc(roll)+'</span><i aria-hidden="true">·</i><span>'+esc(year)+'</span></div></div>';
 const waDigits=wa.replace(/[^0-9]/g,"").replace(/^0/,"880"),phoneDigits=phone.replace(/[^0-9+]/g,"");
 const genderBadge=genderSymbol?'<span class="student-gender-badge '+gender+'" aria-label="'+gender+'">'+genderSymbol+'</span>':"";
 const photoMarkup=photo?'<button class="student-photo-trigger student-avatar-wrap" type="button" data-student-photo data-photo-src="'+esc(photo)+'" aria-label="View student photo"><img class="student-avatar" src="'+esc(photo)+'" alt="'+name+'" loading="lazy">'+genderBadge+'</button>':'<div class="student-avatar-wrap student-avatar-placeholder '+(gender||"unknown")+'" aria-hidden="true"><span class="avatar-head"></span><span class="avatar-neck"></span><span class="avatar-body"></span>'+genderBadge+'</div>';
 const fb=p.facebookUrl&&/^https?:\/\//i.test(p.facebookUrl)?'<a class="student-contact-btn student-facebook-btn" href="'+esc(p.facebookUrl)+'" target="_blank" rel="noopener noreferrer">f&nbsp; Facebook</a>':"";
 const whatsapp=waDigits?'<a class="student-contact-btn student-whatsapp-btn" href="https://wa.me/'+esc(waDigits)+'" target="_blank" rel="noopener noreferrer">◉&nbsp; WhatsApp</a>':"";
 const phoneLink=phoneDigits?'<a class="student-contact-btn student-phone-btn" href="tel:'+esc(phoneDigits)+'">☎&nbsp; '+esc(phone)+'</a>':"";
 const contacts=fb||whatsapp||phoneLink?'<div class="student-contact-actions">'+fb+whatsapp+phoneLink+'</div>':"";
 const nicknameMarkup=nickname&&nickname.toLowerCase()!==(p.name||"").trim().toLowerCase()?'<div class="student-card-nickname">“'+esc(nickname)+'”</div>':"";
 return '<article class="card student-card" data-card-theme="'+theme+'" '+(canOpen?'data-u="'+esc(p.id)+'"':'')+'>'+photoMarkup+'<div class="student-card-info"><h3>'+(canOpen?'<button class="au" type="button" data-u="'+esc(p.id)+'">'+name+'</button>':name)+(genderSymbol?'<span class="student-name-gender '+gender+'">'+genderSymbol+'</span>':"")+'</h3>'+nicknameMarkup+meta+contacts+'</div></article>';
}
function updateDirectoryLanguage(){
 const bn=LG==="bn",search=$("studentSearch"),yf=$("studentYearFilter");
 if(search){search.placeholder=bn?"নাম বা রোল দিয়ে খুঁজুন…":"Search by name or roll…";search.setAttribute("aria-label",bn?"শিক্ষার্থী খুঁজুন":"Search students")}
 if(yf){const labels=bn?["সব বর্ষ","১ম বর্ষ","২য় বর্ষ","৩য় বর্ষ","৪র্থ বর্ষ","মাস্টার্স"]:["All Years","1st Year","2nd Year","3rd Year","4th Year","Masters"];[...yf.options].forEach((o,i)=>o.textContent=labels[i]||o.textContent)}
 renderDirectory();
}
function renderDirectory(){
 const el=$("dir");if(!el)return;
 const q=$("studentSearch").value.trim().toLowerCase(),year=$("studentYearFilter").value;
 const rows=DIR_ROWS.filter(p=>(!q||[p.name,p.nickname,p.roll,p.session].join(" ").toLowerCase().includes(q))&&(!year||p.year===year));
 $("studentResultCount").textContent=LG==="bn"?rows.length+" / "+DIR_ROWS.length+" শিক্ষার্থী":rows.length+" / "+DIR_ROWS.length+" students";
 const markup=rows.length?'<div class="grid">'+rows.map(p=>studentDirectoryCard(p,!!(adm||(me&&me.emailVerified&&prof)))).join("")+'</div>':'<div class="empty-state"><span class="empty-state-icon">🔎</span><b>'+(LG==="bn"?"কোনো শিক্ষার্থী পাওয়া যায়নি":"No students found")+'</b><small>'+(LG==="bn"?"নাম, রোল বা বর্ষ পরিবর্তন করে আবার চেষ্টা করুন।":"Try changing the name, roll number or year filter.")+'</small><button class="btn" type="button" id="clearStudentFilters">'+(LG==="bn"?"ফিল্টার মুছুন":"Clear filters")+'</button></div>';
 if(el.innerHTML!==markup)el.innerHTML=markup;
}
$("studentSearch").addEventListener("input",renderDirectory);$("studentYearFilter").addEventListener("change",renderDirectory);
$("dir").addEventListener("click",e=>{if(e.target.closest("#clearStudentFilters")){$("studentSearch").value="";$("studentYearFilter").value="";renderDirectory()}});
let DIR_LAST_LOAD_AT=0;
async function loadDir(force=false){
 const now=Date.now();
 if(!force&&now-DIR_LAST_LOAD_AT<2500)return;
 DIR_LAST_LOAD_AT=now;
 const ticket=++DIR_LOAD,el=$("dir");
 if(!AUTH_READY){el.innerHTML='<div class="directory-skeleton"><i></i><i></i><i></i></div>';return}
 const permitted=!!(adm||(me&&me.emailVerified&&prof));
 if(!permitted){DIR_ROWS=[];el.innerHTML='<div class="empty">'+ico("lock")+(me&&me.emailVerified?(LG==="bn"?"অ্যাডমিন অনুমোদনের পর শিক্ষার্থী তালিকা দেখা যাবে।":"The student list is visible after admin approval."):(LG==="bn"?"শিক্ষার্থী তালিকা দেখতে ভেরিফাইড ইমেইল দিয়ে লগইন করুন।":"Log in with a verified email to see all students."))+"</div>";return}
 const saved=cacheGet("directory");
 if(Array.isArray(saved)){
  DIR_ROWS=await readDirectoryPhotos(saved.map(p=>({...p})));
  renderDirectory();
  // Keep cached cards in place while the single background refresh runs; avoid a flashing status banner.
 }else el.innerHTML='<div class="directory-skeleton"><i></i><i></i><i></i></div>';
 try{
  const snap=await offlineRequest(getDocs(collection(db,"publicProfiles")));
  if(ticket!==DIR_LOAD||PG!=="st")return;
  const incoming=snap.docs.map(d=>Object.assign({id:d.id},d.data())).sort((x,y)=>String(x.name||"").localeCompare(String(y.name||""))),rows=snap.metadata?.fromCache&&Array.isArray(saved)?[...new Map([...saved,...incoming].map(p=>[p.id,p])).values()]:incoming;
  // Public directory cache keeps public profile fields and photos, never phone numbers.
  const safe=rows.map(({phone,showPhone,whatsappPhone,photoData,photoURL,photoUrl,...p})=>({...p,showPhone:false}));
  cacheSet("directory",safe);if(!snap.metadata?.fromCache)await saveDirectoryPhotos(rows);DIR_ROWS=rows;renderDirectory();
  if(!rows.length)el.innerHTML='<div class="empty-state"><span class="empty-state-icon">👨‍🎓</span><b>'+(LG==="bn"?"এখনো কোনো শিক্ষার্থী নেই":"No students yet")+'</b><small>'+(LG==="bn"?"অ্যাডমিন অনুমোদন সম্পন্ন হলে শিক্ষার্থীদের তালিকা এখানে দেখা যাবে।":"Approved students will appear here.")+'</small></div>';
 }catch(e){
  if(ticket!==DIR_LOAD||PG!=="st")return;
  if(Array.isArray(saved)){DIR_ROWS=saved;renderDirectory();/* Keep the already-rendered cached cards stable while offline. */}
  else el.innerHTML='<div class="empty">'+(LG==="bn"?"শিক্ষার্থী তালিকা লোড করা যায়নি: ":"Could not load students: ")+esc(err(e))+"</div>";
 }
}
function renderStudentProfile(uid,a,posts){
 const photo=a.photoData||a.photoURL||a.photoUrl||"",phone=a.showPhone&&a.phone?String(a.phone):"",wa=a.showPhone?(a.whatsappPhone||a.phone||""):"";
 const fb=a.facebookUrl&&/^https?:\/\//i.test(a.facebookUrl)?'<a class="btn student-facebook-btn" href="'+esc(a.facebookUrl)+'" target="_blank" rel="noopener noreferrer">Facebook Profile</a>':"";
 const waDigits=wa.replace(/[^0-9]/g,"").replace(/^0/,"880"),waBtn=waDigits?'<a class="btn student-whatsapp-btn" href="https://wa.me/'+esc(waDigits)+'" target="_blank" rel="noopener noreferrer">WhatsApp</a>':"";
 const phoneBtn=phone?'<a class="btn" href="tel:'+esc(phone.replace(/[^0-9+]/g,""))+'">Call '+esc(phone)+'</a>':"";
 const photoHtml=photo?'<button type="button" class="profile-photo-open" data-student-photo data-photo-src="'+esc(photo)+'"><img class="profile-large-avatar" src="'+esc(photo)+'" alt="'+esc(a.name||"Student")+'"><span>View photo</span></button>':"";
 $("pbody").innerHTML=photoHtml+'<h2>'+esc(a.name||"Student")+'</h2><div class="meta">Roll '+esc(a.roll||"—")+' · Soil Science · '+esc(a.year||"")+' · Session '+esc(a.session||"")+'</div><div class="student-profile-actions">'+fb+waBtn+phoneBtn+'</div><h3 style="margin:14px 0 6px;font-size:1rem">Published posts</h3>'+(posts.length?posts.map(x=>'<div class="meta" style="padding:6px 0;border-bottom:1px solid var(--ln)"><span class="tag '+esc(x.category)+'">'+esc(x.category)+'</span> '+esc(x.title)+' · '+esc(fd(x))+'</div>').join(""):'<p class="meta">No saved published posts.</p>');
 $("prof").showModal();
}
async function openProfile(uid){
 if(!(me&&me.emailVerified&&(prof||adm))){toast("Student profiles are visible to approved students only.");if(!me)$("login").showModal();return}
 const cachedRows=cacheGet("directory")||[],cached=(await readDirectoryPhotos(cachedRows.map(x=>({...x})))).find(x=>x.id===uid);
 if(cached){const savedPosts=revivePosts(cacheGet("published")||[]).filter(x=>x.authorUid===uid).sort(byNew);renderStudentProfile(uid,cached,savedPosts)}
 try{
  const p=await offlineRequest(getDoc(doc(db,"publicProfiles",uid)));if(!p.exists()){if(!cached)toast("Profile not found.");return}
  const a=p.data(),snap=await offlineRequest(getDocs(query(collection(db,"notices"),where("authorUid","==",uid),where("status","==","published"))));
  const posts=snap.docs.map(d=>Object.assign({id:d.id},d.data())).sort(byNew);
  renderStudentProfile(uid,a,posts);
 }catch(e){
  if(!cached)toast(isNetworkFailure(e)?"Showing saved information is not available for this student yet.":err(e));
 }
}

// Native Android push registration (FCM via Capacitor).
let nativePushPlugin=null,nativePushListeners=[];
async function setupNativePush(u){
 if(!window.Capacitor?.isNativePlatform?.()||!notificationsEnabled())return;
 try{
  if(!nativePushPlugin){const mod=await import("@capacitor/push-notifications");nativePushPlugin=mod.PushNotifications}
  const Push=nativePushPlugin;
  if(window.Capacitor.getPlatform?.()==="android"){try{await Push.createChannel({id:"gbc_notifications",name:"GBC Notifications",description:"College notices and student activity",importance:5,vibration:true})}catch(e){}}
  let permission=await Push.checkPermissions();if(permission.receive!=="granted")permission=await Push.requestPermissions();if(permission.receive!=="granted")return;
  if(!nativePushListeners.length){
   nativePushListeners.push(await Push.addListener("registration",async token=>{
    if(!token?.value)return;try{localStorage.setItem("gbc-native-push-token",token.value)}catch(e){}
    if(!me)return;
    try{const ref=doc(db,"pushTokens",me.uid),old=await getDoc(ref),tokens=old.exists()&&Array.isArray(old.data().tokens)?old.data().tokens:[];if(!tokens.includes(token.value))tokens.push(token.value);await setDoc(ref,{tokens:tokens.slice(-8),platform:"android",updatedAt:serverTimestamp()},{merge:true})}catch(e){console.warn("Push token save failed",e)}
   }));
   nativePushListeners.push(await Push.addListener("registrationError",e=>console.warn("FCM registration failed",e)));
   nativePushListeners.push(await Push.addListener("pushNotificationReceived",notification=>{
    const title=String(notification?.title||"").trim(),body=String(notification?.body||"").trim();
    if(title||body)toast([title,body].filter(Boolean).join(": "));
    if($("notificationsDialog")?.open)drawNotifications();
   }));
   nativePushListeners.push(await Push.addListener("pushNotificationActionPerformed",event=>openNotificationFromPush(event?.notification?.data?.notificationId)));
  }
  await Push.register();
 }catch(e){console.warn("Native push setup failed",e)}
}
async function removeNativePushListeners(){for(const l of nativePushListeners){try{await l.remove()}catch(e){}}nativePushListeners=[]}

// Browser Web Push (Firebase Cloud Messaging). Permission is requested only from the settings button.
const WEB_PUSH_VAPID="BHPSCpW0wu17dd7nna-jF9QJUXQEEu2W4NajVkzkda6EYQDHAtsthwqXkTwXBI1hDa_KLGi8q58BIb625yD65Os";
let webPushBusy=false,webMessagingModule=null;
async function setupWebPush(u,askPermission=false){
 if(!u||window.Capacitor?.isNativePlatform?.()||!("Notification" in window)||!("serviceWorker" in navigator)||!window.isSecureContext||webPushBusy)return false;
 webPushBusy=true;
 try{
  if(!webMessagingModule)webMessagingModule=await import("https://www.gstatic.com/firebasejs/13.0.0/firebase-messaging.js");
  if(!await webMessagingModule.isSupported())return false;
  let permission=Notification.permission;
  if(permission!=="granted"&&askPermission)permission=await Notification.requestPermission();
  if(permission!=="granted")return false;
  const registration=await navigator.serviceWorker.register("firebase-messaging-sw.js",{scope:"/firebase-messaging-sw.js"});
  const token=await webMessagingModule.getToken(webMessagingModule.getMessaging(app),{vapidKey:WEB_PUSH_VAPID,serviceWorkerRegistration:registration});
  if(!token)return false;
  const ref=doc(db,"pushTokens",u.uid),old=await getDoc(ref),tokens=old.exists()&&Array.isArray(old.data().tokens)?old.data().tokens:[];
  if(!tokens.includes(token))tokens.push(token);
  await setDoc(ref,{tokens:tokens.slice(-8),platform:"mixed",updatedAt:serverTimestamp()},{merge:true});
  try{localStorage.setItem("gbc-web-push-enabled","1")}catch(e){}
  return true;
 }catch(e){console.warn("Web Push setup failed",e);return false}
 finally{webPushBusy=false}
}
async function disableWebPush(u){
 if(!u||!("serviceWorker" in navigator))return;
 try{
  const registration=await navigator.serviceWorker.getRegistration("/firebase-messaging-sw.js");
  if(!registration)return;
  if(!webMessagingModule)webMessagingModule=await import("https://www.gstatic.com/firebasejs/13.0.0/firebase-messaging.js");
  const messaging=webMessagingModule.getMessaging(app),token=await webMessagingModule.getToken(messaging,{vapidKey:WEB_PUSH_VAPID,serviceWorkerRegistration:registration}).catch(()=>null);
  if(token){const ref=doc(db,"pushTokens",u.uid),snap=await getDoc(ref),tokens=snap.exists()&&Array.isArray(snap.data().tokens)?snap.data().tokens:[];await setDoc(ref,{tokens:tokens.filter(x=>x!==token),platform:"mixed",updatedAt:serverTimestamp()},{merge:true})}
  await webMessagingModule.deleteToken(messaging);
 }catch(e){console.warn("Web Push disable failed",e)}
}


// auth state
async function warmOfflineData(){
 const years=["1st Year","2nd Year","3rd Year","4th Year","Masters"];
 const tasks=[
  (async()=>{const snap=await offlineRequest(getDocs(query(collection(db,"notices"),where("status","in",PUBLISHED_STATUSES))));const incoming=snap.docs.map(d=>Object.assign({id:d.id},d.data())).filter(p=>String(p.status||"").toLowerCase()==="published"&&publishTimeVisible(p.publishAt)),prior=cacheGet("published")||[],rows=snap.metadata?.fromCache?[...new Map([...revivePosts(prior),...incoming].map(p=>[p.id,p])).values()]:incoming;cacheSet("published",storePosts(rows));})(),
  (async()=>{const d=await offlineRequest(getDoc(doc(db,"settings","announcement")));if(!d.metadata?.fromCache||cacheGet("announcement")===null)cacheSet("announcement",d.exists()?String(d.data().text||"").trim():"");})(),
  (async()=>{const d=await offlineRequest(getDoc(doc(db,"settings","collegeOff")));if(!d.metadata?.fromCache||cacheGet("college-off")===null)cacheSet("college-off",d.exists()?d.data():{});})(),
  (async()=>{const snap=await offlineRequest(getDocs(collection(db,"examRoutines")));const incoming=snap.docs.map(d=>Object.assign({id:d.id},d.data())),prior=cacheGet("exam-routines")||[],rows=snap.metadata?.fromCache?[...new Map([...prior,...incoming].map(p=>[p.id,p])).values()]:incoming;cacheSet("exam-routines",rows);})(),
  ...years.map(async y=>{const d=await offlineRequest(getDoc(doc(db,"routines",y)));if(!d.metadata?.fromCache||cacheGet("routine-"+y)===null)cacheSet("routine-"+y,d.exists()&&Array.isArray(d.data().rows)?d.data().rows:[]);})
 ];
 if(me&&me.emailVerified&&prof){
  tasks.push((async()=>{const snap=await offlineRequest(getDocs(collection(db,"publicProfiles")));const incoming=snap.docs.map(d=>Object.assign({id:d.id},d.data())).sort((a,b)=>String(a.name||"").localeCompare(String(b.name||""))),prior=cacheGet("directory")||[],rows=snap.metadata?.fromCache?[...new Map([...prior,...incoming].map(p=>[p.id,p])).values()]:incoming,safe=rows.map(({phone,showPhone,whatsappPhone,photoData,photoURL,photoUrl,...p})=>({...p,showPhone:false}));cacheSet("directory",safe);if(!snap.metadata?.fromCache)await saveDirectoryPhotos(rows);})());
  tasks.push(Promise.resolve().then(()=>cacheSet("user-profile-"+me.uid,prof)));
 }
 await Promise.allSettled(tasks);
}
onAuthStateChanged(auth,async u=>{
 const authRun=++AUTH_EVENT_SEQ;
 if(u){try{
  const idToken=await u.getIdToken(),response=await offlineRequest(fetch("https://bgc-push-api.saidur-r-saimoon.workers.dev/auth/check-account",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken})}),3500);
  if(authRun!==AUTH_EVENT_SEQ)return;
  if(response.status===401){clearPrivateOfflineCache(u.uid);await signOutEverywhere();return}
  const check=await response.json().catch(()=>({}));
  if(response.ok&&check.ok&&check.blocked){clearPrivateOfflineCache(u.uid);await signOutEverywhere();setTimeout(()=>toast("This account has been permanently deleted and cannot be used again."),250);return}
 }catch(e){if(!isNetworkFailure(e))console.warn("Deleted-account check failed",e)}}
 if(authRun!==AUTH_EVENT_SEQ)return;

 const previousUser=me;
 if(previousUser&&(!u||previousUser.uid!==u.uid)){
  // Account transition is handled locally first; network cleanup is best-effort only.
  clearPrivateOfflineCache(previousUser.uid);
  const old=previousUser;
  Promise.resolve().then(async()=>{
   try{const token=localStorage.getItem("gbc-native-push-token");if(token){const ref=doc(db,"pushTokens",old.uid),snap=await offlineRequest(getDoc(ref),2500),tokens=snap.exists()&&Array.isArray(snap.data().tokens)?snap.data().tokens:[];await setDoc(ref,{tokens:tokens.filter(x=>x!==token),platform:"android",updatedAt:serverTimestamp()},{merge:true})}}catch(e){}
   try{await disableWebPush(old)}catch(e){}
  });
 }
 me=u;
 if(!u){
  prof=null;adm=false;AUTH_READY=true;
  B.className=NATIVE_CLASS+(PG?"pg pg-"+PG+" ":"")+(HASPOLL?"":"no-polls");
  route();watchNotifications();dismissNativeSplash();return;
 }
 // Restore known identity and role immediately from this account's own cache.
 adm=cacheGet("admin-role-"+u.uid)===true;
 prof=u.emailVerified?(cacheGet("user-profile-"+u.uid)||null):null;
 try{LG=localStorage.getItem("bgc-lang")==="bn"?"bn":"en"}catch(e){LG="en"}
 applyLang();
 AUTH_READY=true;
 B.className=NATIVE_CLASS+"a-in "+(u.emailVerified?"a-ver ":"")+(prof?"a-apr ":"")+(adm?"a-adm ":"")+(PG?"pg pg-"+PG+" ":"")+(HASPOLL?"":"no-polls");
 route();watchNotifications();dismissNativeSplash();$("adminPhotoTools").hidden=!adm;refreshAdminPendingBadge();
 loadPolls();loadAnn();loadToday();refreshStudentCount();
 // Refresh server state in the background. A timeout/offline error never clears local identity.
 (async()=>{
  try{
   const pref=await offlineRequest(getDoc(doc(db,"userSettings",u.uid)));
   if(pref.exists()){
    const data=pref.data();if(["bn","en"].includes(data.language)){LG=data.language;try{localStorage.setItem("bgc-lang",LG)}catch(e){}applyLang()}
    if(typeof data.notificationsEnabled==="boolean"){try{localStorage.setItem("gbc-notifications-enabled",data.notificationsEnabled?"1":"0");localStorage.setItem("gbc-inapp-notifications",data.notificationsEnabled?"1":"0")}catch(e){}}
   }
  }catch(e){if(!isNetworkFailure(e))console.warn("User preference refresh failed",e)}
  try{
   const adminDoc=await offlineRequest(getDoc(doc(db,"admins",u.uid)));
   adm=adminDoc.exists();cacheSet("admin-role-"+u.uid,adm);
  }catch(e){if(!isNetworkFailure(e))console.warn("Admin role refresh failed",e)}
  if(u.emailVerified){
   try{
    const p=await offlineRequest(getDoc(doc(db,"publicProfiles",u.uid)));
    if(p.exists()){prof=p.data();cacheSet("user-profile-"+u.uid,prof)}
    else if(!prof){prof=null}
   }catch(e){if(!isNetworkFailure(e))console.warn("Profile refresh failed",e)}
  }
  if(auth.currentUser?.uid!==u.uid)return;
  B.className=NATIVE_CLASS+"a-in "+(u.emailVerified?"a-ver ":"")+(prof?"a-apr ":"")+(adm?"a-adm ":"")+(PG?"pg pg-"+PG+" ":"")+(HASPOLL?"":"no-polls");
  route();$("adminPhotoTools").hidden=!adm;refreshAdminPendingBadge();
  if(prof&& !["male","female"].includes(prof.gender)){const profileBtn=document.querySelector('[data-open="prd"]');if(profileBtn)profileBtn.click();}
  if(me&&me.emailVerified&&prof)warmOfflineData();
 })();
 setTimeout(()=>setupNativePush(u),650);
});


// Optional nickname controls
function setNicknameField(which,show){const field=$(which==="reg"?"regNicknameField":"profileNicknameField"),btn=document.querySelector('[data-nickname-toggle="'+which+'"]');if(!field||!btn)return;field.hidden=!show;btn.setAttribute("aria-expanded",show?"true":"false");btn.textContent=show?"− Hide nickname":"＋ Add nickname (optional)"}
document.querySelectorAll("[data-nickname-toggle]").forEach(btn=>btn.addEventListener("click",()=>{const which=btn.dataset.nicknameToggle,field=$(which==="reg"?"regNicknameField":"profileNicknameField"),show=field.hidden;setNicknameField(which,show);if(!show){field.querySelector("input").value="";if(which==="profile")syncProfileSave()}}));
// forms
$("rf").onsubmit=async e=>{e.preventDefault();const f=e.target,m=f.querySelector(".msg"),g=k=>f.elements[k].value.trim();
 if(!googleRegUser&&f.elements.p.value!==f.elements.p2.value){m.textContent="Passwords do not match.";return}
 const ph=g("ph"),waSame=!!f.elements.waSame.checked,wa=waSame?ph:g("wa");if(!PH.test(ph)){m.textContent="A valid Bangladeshi phone number is required (like 01XXXXXXXXX).";return}if(!waSame&&wa&&!PH.test(wa)){m.textContent="Enter a valid WhatsApp number or leave it blank.";return}
 m.textContent="Creating account…";
 const gender=g("gender");if(!["male","female"].includes(gender)){m.textContent="Please select Male or Female.";return}
 const nickname=g("nickname");if(nickname.length>30){m.textContent="Nickname must be 30 characters or fewer.";return}const v={name:g("n"),nickname,gender,roll:g("r"),year:f.elements.y.value,session:f.elements.s.value};
 try{let account=googleRegUser;if(!account)account=(await createUserWithEmailAndPassword(auth,g("e"),f.elements.p.value)).user;
  const b=writeBatch(db);
  b.set(doc(db,"users",account.uid),Object.assign({},v,{phone:ph,whatsappPhone:wa||"",whatsappSame:waSame},{email:account.email,createdAt:serverTimestamp()}));
  await b.commit();await notifyAdmins("student_registered",{text:"New student registration is waiting for review.",targetType:"student",targetId:account.uid});if(!googleRegUser)await sendEmailVerification(account);
  googleRegUser=null;f.reset();setGoogleRegMode(null);m.textContent="";$("reg").close();toast("Registration submitted. Your account will appear after admin approval.")}
 catch(x){m.textContent=err(x),shake(m)}};
async function startGoogleAuth(from){const form=from==="reg"?$("rf"):$("lf"),m=form.querySelector(".msg");m.textContent="Connecting to Google…";try{let user;if(window.Capacitor&&typeof window.Capacitor.isNativePlatform==="function"&&window.Capacitor.isNativePlatform()){const nativeAuth=await import("./native-auth.js");const nativeResult=await nativeAuth.signInWithGoogle();const idToken=nativeResult&&nativeResult.credential&&nativeResult.credential.idToken;if(!idToken)throw Error("Google did not return an ID token. Check Firebase Android SHA-1 setup.");const credential=GoogleAuthProvider.credential(idToken);user=(await signInWithCredential(auth,credential)).user}else{const provider=new GoogleAuthProvider();user=(await signInWithPopup(auth,provider)).user}const existing=await getDoc(doc(db,"users",user.uid));if(existing.exists()){$("login").close();$("reg").close();m.textContent="";return}setGoogleRegMode(user);$("rf").querySelector(".msg").textContent="Complete your student details to submit registration.";if(from==="login"){$("login").close();$("reg").showModal()}m.textContent=""}catch(x){if(x&&x.code==="SIGN_IN_CANCELED"){m.textContent="Google sign-in cancelled."}else{m.textContent=err(x);shake(m)}}}$("googleLogin").onclick=()=>startGoogleAuth("login");$("googleRegister").onclick=()=>startGoogleAuth("reg");
document.querySelectorAll('[data-open="reg"]').forEach(b=>b.addEventListener("click",()=>setGoogleRegMode(null)));
let loginSubmitting=false;
$("lf").onsubmit=async e=>{e.preventDefault();if(loginSubmitting)return;loginSubmitting=true;const f=e.target,m=f.querySelector(".msg"),submit=f.querySelector('button[type="submit"],button:not([type])');if(submit)submit.disabled=true;m.textContent="Logging in…";
 try{await signInWithEmailAndPassword(auth,f.elements.e.value.trim(),f.elements.p.value);f.reset();m.textContent="";if($("login").open)$("login").close()}catch(x){m.textContent=err(x);shake(m)}finally{loginSubmitting=false;if(submit)submit.disabled=false}};
$("forgot").onclick=async()=>{const m=$("lf").querySelector(".msg"),em=$("lf").elements.e.value.trim();
 if(!em){m.textContent="Type your email above first.";return}
 try{await sendPasswordResetEmail(auth,em);m.textContent="Password reset email sent (check Spam)."}catch(x){m.textContent=err(x),shake(m)}};
$("resend").onclick=async()=>{try{await sendEmailVerification(auth.currentUser);toast("Verification email sent. Check inbox and Spam.")}catch(x){toast(err(x))}};
function detachPushToken(u){
 if(!u)return;
 let token="";try{token=localStorage.getItem("gbc-native-push-token")||"";localStorage.removeItem("gbc-native-push-token")}catch(e){}
 // Never delay a manual logout on a network request.
 Promise.resolve().then(async()=>{
  try{if(token){const ref=doc(db,"pushTokens",u.uid),snap=await offlineRequest(getDoc(ref),1800),tokens=snap.exists()&&Array.isArray(snap.data().tokens)?snap.data().tokens:[];await setDoc(ref,{tokens:tokens.filter(x=>x!==token),platform:"android",updatedAt:serverTimestamp()},{merge:true})}}catch(e){}
  try{await disableWebPush(u)}catch(e){}
 });
 try{if(nativePushPlugin)nativePushPlugin.unregister().catch(()=>{})}catch(e){}
}

async function signOutEverywhere(){if(window.Capacitor?.isNativePlatform?.()){try{const nativeAuth=await import("./native-auth.js");await nativeAuth.signOutFromGoogle()}catch(e){console.warn("Native auth sign-out failed",e)}}await signOut(auth)}
async function logoutCurrentUser(){const u=me||auth.currentUser;if(u)detachPushToken(u);await signOutEverywhere();$("settings")?.close();location.reload()}
$("logout").onclick=logoutCurrentUser;
let PROFILE_ORIGINAL="",PROFILE_DIRTY=false,pendingProfilePhoto="",removeProfilePhoto=false;const profileSnapshot=()=>{const f=$("mf").elements;return JSON.stringify([f.n.value.trim(),f.nickname.value.trim(),f.gender.value,removeProfilePhoto?"__REMOVE_PHOTO__":(pendingProfilePhoto||prof?.photoData||""),!!f.showPhone.checked,!!f.waSame.checked,f.wa.value.trim(),f.facebookUrl.value.trim(),f.cardTheme.value])};function setStudentThemePicker(value){const chosen=/^theme-0[1-9]$/.test(value||"")?value:"theme-01";$("studentCardTheme").value=chosen;document.querySelectorAll("[data-card-theme-choice]").forEach(b=>{const active=b.dataset.cardThemeChoice===chosen;b.classList.toggle("active",active);b.setAttribute("aria-pressed",active?"true":"false")})} $("studentThemeOptions").addEventListener("click",e=>{const b=e.target.closest("[data-card-theme-choice]");if(!b)return;setStudentThemePicker(b.dataset.cardThemeChoice);syncProfileSave()});function syncProfileSave(){PROFILE_DIRTY=!!PROFILE_ORIGINAL&&profileSnapshot()!==PROFILE_ORIGINAL;$("profileSave").disabled=!PROFILE_DIRTY;$("profileSave").textContent=PROFILE_DIRTY?(LG==="bn"?"পরিবর্তন সেভ করুন":"Save changes"):(LG==="bn"?"কোনো পরিবর্তন নেই":"No changes")}
$("mf").addEventListener("input",syncProfileSave);$("mf").addEventListener("change",syncProfileSave);
$("profilePhotoFile").addEventListener("change",async e=>{const f=e.target.files[0],m=$("profilePhotoMsg");if(!f)return;m.textContent="Opening crop tool…";try{const cropped=await cropPhoto(f);if(cropped){pendingProfilePhoto=cropped;removeProfilePhoto=false;$("profilePhotoPreview").src=cropped;$("profilePhotoPreview").hidden=false;$("profilePhotoRemove").hidden=false;m.textContent="1:1 photo ready to save."}else m.textContent="Crop cancelled.";syncProfileSave()}catch(x){m.textContent=err(x);pendingProfilePhoto="";syncProfileSave()}e.target.value=""});$("profilePhotoRemove").onclick=()=>{pendingProfilePhoto="";removeProfilePhoto=true;$("profilePhotoPreview").removeAttribute("src");$("profilePhotoPreview").hidden=true;$("profilePhotoRemove").hidden=true;$("profilePhotoFile").value="";$("profilePhotoMsg").textContent="Photo will be removed when you save changes.";syncProfileSave()};$("profileCancel").onclick=()=>{if(PROFILE_DIRTY&&!confirm(LG==="bn"?"সেভ না করা পরিবর্তন বাতিল করবেন?":"Discard unsaved changes?"))return;$("prd").close()};$("prd").addEventListener("cancel",e=>{if(PROFILE_DIRTY){e.preventDefault();if(confirm(LG==="bn"?"সেভ না করা পরিবর্তন বাতিল করবেন?":"Discard unsaved changes?"))$("prd").close()}});$("prd").addEventListener("click",e=>{if(e.target===$("prd")&&PROFILE_DIRTY){e.preventDefault();if(!confirm(LG==="bn"?"সেভ না করা পরিবর্তন বাতিল করবেন?":"Discard unsaved changes?"))return;$("prd").close()}});
$("mf").onsubmit=async e=>{e.preventDefault();const f=e.target,m=$("profileSaveMsg");const name=f.elements.n.value.trim(),nickname=f.elements.nickname.value.trim(),gender=f.elements.gender.value,showPhone=!!f.elements.showPhone.checked,phone=f.elements.ph.value.trim(),waSame=!!f.elements.waSame.checked,wa=waSame?phone:f.elements.wa.value.trim(),facebookUrl=f.elements.facebookUrl.value.trim(),cardTheme=/^theme-0[1-9]$/.test(f.elements.cardTheme.value)?f.elements.cardTheme.value:"theme-01";if(!["male","female"].includes(gender)){m.textContent="Please select Male or Female.";return}if(name.length<2||name.length>80){m.textContent=LG==="bn"?"নাম ২ থেকে ৮০ অক্ষরের মধ্যে দিন।":"Name must be 2–80 characters.";return}if(nickname.length>30){m.textContent=LG==="bn"?"নিকনেম ৩০ অক্ষরের মধ্যে দিন।":"Nickname must be 30 characters or fewer.";return}if(showPhone&&!PH.test(phone)){m.textContent=LG==="bn"?"ডিরেক্টরিতে দেখানোর আগে সঠিক ফোন নম্বর প্রয়োজন।":"A valid phone number is required to show it in the directory.";return}if(showPhone&&wa&&!PH.test(wa)){m.textContent=LG==="bn"?"সঠিক WhatsApp নম্বর দিন অথবা ফাঁকা রাখুন।":"Enter a valid WhatsApp number or leave it blank.";return}if(facebookUrl){try{const u=new URL(facebookUrl);if(u.protocol!=="https:"||!["facebook.com","www.facebook.com","m.facebook.com"].includes(u.hostname)){throw new Error("Invalid Facebook URL")}}catch(_){m.textContent=LG==="bn"?"সঠিক Facebook প্রোফাইল লিংক দিন।":"Enter a valid https://www.facebook.com/ profile link.";return}}m.textContent=LG==="bn"?"সেভ হচ্ছে…":"Saving…";$("profileSave").disabled=true;try{const photoData=removeProfilePhoto?"":(pendingProfilePhoto||prof.photoData||"");const b=writeBatch(db);b.update(doc(db,"users",me.uid),{name,nickname,gender,whatsappPhone:wa,whatsappSame:waSame});const publicUpdate={name,nickname,gender,photoData,showPhone,cardTheme};if(showPhone){publicUpdate.phone=phone;publicUpdate.whatsappPhone=wa}else{publicUpdate.phone=deleteField();publicUpdate.whatsappPhone=deleteField()}if(facebookUrl)publicUpdate.facebookUrl=facebookUrl;else publicUpdate.facebookUrl=deleteField();b.update(doc(db,"publicProfiles",me.uid),publicUpdate);await b.commit();prof={...prof,name,nickname,gender,photoData,showPhone,facebookUrl,cardTheme,whatsappPhone:showPhone?(wa||phone):""};if(showPhone)prof.phone=phone;else{delete prof.phone;delete prof.whatsappPhone}if(!facebookUrl)delete prof.facebookUrl;pendingProfilePhoto="";removeProfilePhoto=false;PROFILE_ORIGINAL=profileSnapshot();PROFILE_DIRTY=false;m.textContent=LG==="bn"?"পরিবর্তন সেভ হয়েছে":"Changes saved";$("prd").close();toast(LG==="bn"?"প্রোফাইল আপডেট হয়েছে":"Profile updated.");loadDir(true)}catch(x){m.textContent=err(x);syncProfileSave();shake(m)}};

// new post
const pf=$("pf"),pc=$("pcat");
const sync=()=>{pf.querySelectorAll("[data-for]").forEach(d=>d.hidden=d.dataset.for.split(" ").indexOf(pc.value)<0);$("dl").textContent=pc.value=="Exam"?"Exam date":pc.value=="Assignment"?"Assignment date (optional)":pc.value=="Resource"?"Date (optional)":"Notice date"};
pc.onchange=sync;sync();
pf.onsubmit=async e=>{e.preventDefault();const m=pf.querySelector(".msg"),g=k=>pf.elements[k].value.trim();
 if(!(me&&me.emailVerified&&prof)){m.textContent="A verified account with a profile is required.";return}
 const d={category:pc.value,title:g("title"),description:g("description"),authorUid:me.uid,authorName:prof.name,status:"pending",createdAt:serverTimestamp()};
 pf.querySelectorAll("[data-for]").forEach(w=>{if(w.hidden)return;w.querySelectorAll("input").forEach(i=>{if(i.value.trim())d[i.name]=i.value.trim()})});
 if(d.category=="Resource"&&!d.attachmentUrl){m.textContent="Add the Drive link for the material.";shake(m);return}
 if(d.attachmentUrl&&!okUrl(d.attachmentUrl)){m.textContent="Attachment link must start with http:// or https://";return}
 m.textContent="Submitting…";
 try{const created=await addDoc(collection(db,"notices"),d);await notifyAdmins("post_pending",{noticeId:created.id,noticeTitle:d.title,text:"A new post is waiting for approval.",targetType:"post",targetId:created.id});pf.reset();sync();m.textContent="";$("post").close();toast("Submitted! It will appear after admin approval.");burst()}catch(x){m.textContent=err(x),shake(m)}};

// admin panel
function refreshAdminPendingBadge(){
 const btn=$("admbtn"),menuBadge=$("menuNotificationBadge"),postBadge=$("adminPostsBadge"),studentBadge=$("adminStudentsBadge");
 if(!adm||!me||!notificationsEnabled()){
  [btn,menuBadge,postBadge,studentBadge].forEach(x=>{if(x){x.hidden=true;x.classList.remove("has-pending");x.removeAttribute("data-pending-count")}});
  return;
 }
 const unread=notificationRows.filter(n=>!n.read);
 const students=unread.filter(n=>n.type==="student_registered").length;
 const posts=unread.filter(n=>n.type==="post_pending").length;
 const total=unread.length;
 if(btn){btn.classList.toggle("has-pending",total>0);if(total){btn.dataset.pendingCount=String(total);btn.title="Unread admin notifications: "+total}else{btn.removeAttribute("data-pending-count");btn.title="No unread admin notifications"}}
 [[menuBadge,total],[postBadge,posts],[studentBadge,students]].forEach(([el,n])=>{if(el){el.hidden=!n;el.textContent=n>9?"9+":String(n)}});
}
async function logAdminActivity(action,detail){
 if(!adm||!me)return;
 try{await addDoc(collection(db,"adminActivity"),{actorUid:me.uid,actorName:(prof&&prof.name)||me.email||"Admin",action:String(action).slice(0,60),detail:String(detail||"").slice(0,180),createdAt:serverTimestamp()})}catch(e){}
}
async function loadAdminActivity(){
 const ticket=beginAdminView("activity");$("alist").innerHTML='<div class="empty">Loading activity history…</div>';
 try{const snap=await getDocs(collection(db,"adminActivity"));if(!isCurrentAdminView("activity",ticket))return;
  const rows=snap.docs.map(d=>Object.assign({id:d.id},d.data())).sort((a,b)=>((b.createdAt&&b.createdAt.seconds)||0)-((a.createdAt&&a.createdAt.seconds)||0)).slice(0,100);
  $("alist").innerHTML=rows.length?rows.map(x=>'<div class="card"><div class="row"><b>'+esc(x.action)+'</b><span class="meta">'+(x.createdAt&&x.createdAt.toDate?esc(x.createdAt.toDate().toLocaleString()):"")+'</span></div><div>'+esc(x.detail||"")+'</div><div class="meta">'+esc(x.actorName||"Admin")+'</div></div>').join(""):'<div class="empty">No admin activity recorded yet.</div>';
 }catch(e){if(isCurrentAdminView("activity",ticket))$("alist").innerHTML='<div class="empty">Could not load activity history: '+esc(err(e))+'</div>'}
}
$("aactivity").onclick=()=>{if(adm)loadAdminActivity()};
const iso=p=>p.noticeDate||isoDay(p);
function drawAdmin(){
 const s=String($("afs").value||"all").toLowerCase(),c=String($("afc").value||"All"),q=String($("afq").value||"").trim().toLowerCase(),dt=$("afd").value;
 const r=ALL.filter(p=>{const st=String(p.status||"pending").trim().toLowerCase(),cat=String(p.category||"Notice");return (s==="all"||st===s)&&(c==="All"||cat===c)&&(!dt||p.noticeDate===dt||isoDay(p)===dt)&&(!q||[p.title,p.description,p.authorName].join(" ").toLowerCase().includes(q))}).sort(byNew);
 $("alist").innerHTML=summary()+'<div class="meta" style="margin:8px 2px">Showing '+r.length+' of '+ALL.length+' posts</div>'+(r.length?r.map(p=>{const st=String(p.status||"pending").trim().toLowerCase(),cat=String(p.category||"Notice"),scheduled=st==="pending"&&typeof p.publishAt==="number"&&p.publishAt>Date.now(),statusLabel=scheduled?"Scheduled":st==="pending"?"Pending":st;const isNew=notificationRows.some(n=>!n.read&&n.type==="post_pending"&&n.noticeId===p.id);return '<div class="card"><div class="row"><span class="tag '+esc(cat)+'">'+esc(cat)+'</span><span class="tag">'+esc(statusLabel)+'</span>'+(isNew?'<span class="tag new-item">NEW</span>':"")+'</div><h3>'+esc(p.title)+'</h3><p>'+esc(p.description)+'</p>'+extras(p)+'<div class="meta">By '+esc(p.authorName)+" · "+esc(fd(p))+(scheduled?" · Publishes "+esc(new Date(p.publishAt).toLocaleString()):"")+(p.publishAt&&st==="published"?" · Published schedule: "+esc(new Date(p.publishAt).toLocaleString()):"")+'</div><div class="acts">'+(st==="pending"?'<input type="datetime-local" class="pa" data-pa="'+p.id+'" title="Choose publish date and time" value="'+(scheduled?esc(new Date(p.publishAt-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16)):"")+'">':"")+(st==="pending"?(scheduled?'<button class="btn pri" data-act="approve" data-id="'+p.id+'">Update schedule</button>':'<button class="btn pri" data-act="approve" data-id="'+p.id+'">Approve / Schedule</button>'):"")+(st!=="rejected"?'<button class="btn" data-act="reject" data-id="'+p.id+'">Reject</button>':"")+(st==="published"?'<button class="btn" data-act="pin" data-o="'+(p.pinned?1:0)+'" data-id="'+p.id+'">'+(p.pinned?"Unpin":"Pin")+'</button>':"")+'<button class="btn" data-act="edit" data-id="'+p.id+'">Edit</button><button class="btn" data-act="del" data-id="'+p.id+'">Delete</button></div></div>'}).join(""):'<div class="empty">Nothing here. Check that the selected filters are set to All.</div>')}
let ADMIN_VIEW="posts",ADMIN_VIEW_TOKEN=0;
const beginAdminView=view=>{ADMIN_VIEW=view;return ++ADMIN_VIEW_TOKEN};
const isCurrentAdminView=(view,ticket)=>ADMIN_VIEW===view&&ADMIN_VIEW_TOKEN===ticket;
async function loadAll(){
 markNotificationsSeen(["post_pending"]);
 const ticket=beginAdminView("posts");
 $("afs").value="all";$("afc").value="All";$("afd").value="";$("afq").value="";
 $("alist").innerHTML='<div class="empty">Loading all notices from Firebase…</div>';
 try{
  let snap=await getDocs(collection(db,"notices"));
  if(!isCurrentAdminView("posts",ticket))return;
  const rows=snap.docs.map(d=>Object.assign({id:d.id},d.data())),now=Date.now();
  const futurePublished=rows.filter(p=>String(p.status||"").toLowerCase()==="published"&&typeof p.publishAt==="number"&&p.publishAt>now);
  const dueScheduled=rows.filter(p=>String(p.status||"").toLowerCase()==="pending"&&typeof p.publishAt==="number"&&p.publishAt<=now);
  if(futurePublished.length||dueScheduled.length){
   const wb=writeBatch(db);
   futurePublished.forEach(p=>wb.update(doc(db,"notices",p.id),{status:"pending"}));
   dueScheduled.forEach(p=>wb.update(doc(db,"notices",p.id),{status:"published"}));
   await wb.commit();
   if(!isCurrentAdminView("posts",ticket))return;
   snap=await getDocs(collection(db,"notices"));
   if(!isCurrentAdminView("posts",ticket))return;
   if(dueScheduled.length){for(const p of dueScheduled){await notifyStudent(p.authorUid,"post_approved",{noticeId:p.id,noticeTitle:p.title,text:"Your scheduled post has been published.",targetType:"post",targetId:p.id});await notifyPublishedNotice(p)}loadPub()}
  }
  ALL=snap.docs.map(d=>Object.assign({id:d.id},d.data()));
  drawAdmin();
 }catch(x){if(isCurrentAdminView("posts",ticket))$("alist").innerHTML='<div class="empty">Could not load notices: '+esc(err(x))+'</div>'}
}
["afs","afc","afd","afq"].forEach(i=>{$(i).oninput=drawAdmin});
$("aposts").onclick=loadAll;
let SU=[],APPROVED_STUDENTS=new Set();

function numericStudentRoll(u){const v=String(u.roll??"").trim();return /^\d+$/.test(v)?Number(v):null}
function rollAuditMarkup(){const nums=SU.map(numericStudentRoll).filter(n=>n!==null),max=nums.length?Math.max(...nums):253301;return '<section class="card roll-audit"><h3>Roll sequence checker</h3><div class="af"><label>Start roll<input id="rollAuditStart" type="number" value="253301"></label><label>End roll<input id="rollAuditEnd" type="number" value="'+max+'"></label></div><div class="acts"><button class="btn pri" type="button" data-act="roll-check">Check missing rolls</button><button class="btn" type="button" data-act="roll-export-all">Download sorted student list</button><button class="btn" type="button" data-act="roll-export-missing">Download missing rolls</button></div><div id="rollAuditResult" class="meta">Enter the roll range and check to find gaps.</div></section>'}
function downloadStudentCsv(filename,headers,rows){const cell=v=>{v=String(v==null?'':v);if(/^[=+\-@]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};const blob=new Blob(["\ufeff"+[headers,...rows].map(r=>r.map(cell).join(',')).join("\r\n")],{type:'text/csv;charset=utf-8'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),3000)}

$("astu").onclick=async()=>{
 markNotificationsSeen(["student_registered"]);
 const ticket=beginAdminView("students");
 try{
  const [users,profiles]=await Promise.all([getDocs(collection(db,"users")),getDocs(collection(db,"publicProfiles"))]);
  if(!isCurrentAdminView("students",ticket))return;
  const ok=new Set(profiles.docs.map(d=>d.id));APPROVED_STUDENTS=ok;
  SU=users.docs.map(d=>Object.assign({id:d.id},d.data())).sort((x,y)=>(numericStudentRoll(x)??Number.MAX_SAFE_INTEGER)-(numericStudentRoll(y)??Number.MAX_SAFE_INTEGER)||String(x.name||"").localeCompare(String(y.name||"")));
  $("alist").innerHTML=rollAuditMarkup()+'<div class="card"><b>'+SU.filter(u=>!ok.has(u.id)).length+' waiting for approval</b><div class="acts"><button class="btn pri" data-act="approveallstudents">Approve all waiting students</button></div></div>'+SU.map(u=>{
   const approved=ok.has(u.id),isNew=notificationRows.some(n=>!n.read&&n.type==="student_registered"&&n.targetId===u.id);
   return '<div class="card" data-student-id="'+esc(u.id)+'"><div class="row"><h3>'+esc(u.name)+'</h3><span class="tag">'+(approved?"Approved":"Pending")+'</span>'+(isNew?'<span class="tag new-item">NEW</span>':"")+'</div><div class="meta">Roll '+esc(u.roll)+" · "+esc(u.year)+" · Session "+esc(u.session)+"<br>"+esc(u.email)+(u.phone?"<br>Phone: "+esc(u.phone):"")+'</div><div class="acts">'+(approved?"":'<button class="btn pri" data-act="approve-student" data-id="'+u.id+'">Approve</button>')+'<button class="btn" data-act="deluser" data-id="'+u.id+'">Delete account permanently</button>'+"</div></div>"
  }).join("")||'<div class="empty">No students.</div>';
 }catch(x){if(isCurrentAdminView("students",ticket))toast(err(x))}
};
$("alist").onclick=async e=>{const b=e.target.closest("button[data-act]");if(!b)return;const id=b.dataset.id,a=b.dataset.act,p=ALL.find(x=>x.id==id);
if(a==="roll-check"||a==="roll-export-all"||a==="roll-export-missing"){
 const start=Number($("rollAuditStart").value),end=Number($("rollAuditEnd").value);
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||end-start>100000){toast("Enter a valid roll range (maximum 100,000 numbers).");return}
 const seen=new Map();SU.forEach(u=>{const n=numericStudentRoll(u);if(n!==null&&n>=start&&n<=end){if(!seen.has(n))seen.set(n,[]);seen.get(n).push(u)}});
 const missing=[];for(let n=start;n<=end;n++)if(!seen.has(n))missing.push(n);
 if(a==="roll-check")$("rollAuditResult").innerHTML="<b>Range:</b> "+start+"–"+end+"<br><b>Present:</b> "+seen.size+"<br><b>Missing:</b> "+missing.length+"<div class='roll-missing-list'>"+(missing.length?missing.join(", "):"No missing rolls in this range.")+"</div>";
 else if(a==="roll-export-missing")downloadStudentCsv("missing-rolls.csv",["Missing Roll"],missing.map(n=>[n]));
 else downloadStudentCsv("students-by-roll.csv",["Name","Roll","Year","Session","Email","Status"],SU.filter(u=>numericStudentRoll(u)!==null).sort((x,y)=>numericStudentRoll(x)-numericStudentRoll(y)).map(u=>[u.name,u.roll,u.year,u.session,u.email,APPROVED_STUDENTS.has(u.id)?"Approved":"Waiting"]));
 return
}
if(a=="approveallstudents"){const pending=SU.filter(u=>!APPROVED_STUDENTS.has(u.id));if(!pending.length){toast("No students are waiting.");return}if(!confirm("Approve all "+pending.length+" waiting students?"))return;try{const batch=writeBatch(db);pending.forEach(u=>batch.set(doc(db,"publicProfiles",u.id),{name:u.name,nickname:u.nickname||"",gender:u.gender,roll:u.roll,year:u.year,session:u.session,whatsappPhone:u.whatsappSame===false?"":(u.whatsappPhone||u.phone||"")}));await batch.commit();await Promise.all(pending.map(u=>notifyStudent(u.id,"account_approved",{text:"Your student account has been approved.",targetType:"student",targetId:u.id})));await logAdminActivity("Students approved",pending.length+" accounts approved together");toast(pending.length+" students approved.");refreshStudentCount();refreshAdminPendingBadge();$("astu").click()}catch(x){toast(err(x))}return}
 if(a=="radd"){const v=k=>$(k).value.trim(),r={day:$("rd").value,time:v("rt"),subject:v("rs"),teacher:v("rth"),room:v("rr")};
  if(!r.time||!r.subject){toast("Add the time and the subject.");return}RR.push(r);RD=r.day;drawRou();await saveRou("Class added and saved.");return}
 if(a=="redit"){const i=+b.dataset.i,r=RR[i];if(!r)return;const day=prompt("Day (Saturday to Friday)",r.day||"Saturday");if(day===null)return;const time=prompt("Class time",r.time||"");if(time===null)return;const subject=prompt("Subject",r.subject||"");if(subject===null)return;const teacher=prompt("Teacher",r.teacher||"");if(teacher===null)return;const room=prompt("Room",r.room||"");if(room===null)return;if(!["Saturday","Sunday","Monday","Tuesday","Wednesday","Thursday","Friday"].includes(day)||!time.trim()||!subject.trim()){toast("Enter a valid day, time and subject.");return}RR[i]={...r,day,time:time.trim(),subject:subject.trim(),teacher:teacher.trim(),room:room.trim()};drawRou();await saveRou("Class updated.");return}
 if(a=="rdel"){RR.splice(+b.dataset.i,1);drawRou();await saveRou("Class removed.");return}
 if(a=="rsave"){await saveRou("Routine saved.");return}
 if(a=="eradd"){const title=$("ertitle").value.trim(),startDate=$("erstart").value,endDate=$("erend").value,details=$("erdetails").value.trim();
  if(!title||!startDate||!endDate||!details){toast("Fill in the exam title, both dates and routine details.");return}
  if(endDate<startDate){toast("Last exam date cannot be before start date.");return}
  try{await addDoc(collection(db,"examRoutines"),{title,startDate,endDate,details,createdAt:serverTimestamp()});await logAdminActivity("Exam routine added",title+" · "+startDate+" to "+endDate);toast("Exam routine saved.");await adminExamRoutine();loadToday()}catch(x){toast(err(x))}return}
 if(a=="erdel"){if(!confirm("Delete this exam routine?"))return;try{await deleteDoc(doc(db,"examRoutines",id));await logAdminActivity("Exam routine deleted",id);toast("Exam routine deleted.");await adminExamRoutine();loadToday()}catch(x){toast(err(x))}return}
 if(a=="offsave"||a=="offclear"){const closedFrom=a=="offclear"?"":$("offfrom").value,openOn=a=="offclear"?"":$("offopen").value;
  if(a=="offsave"&&(!closedFrom||!openOn||openOn<=closedFrom)){toast("Choose a closing date and a later opening date.");return}
  try{if(a=="offclear")await deleteDoc(doc(db,"settings","collegeOff"));else await setDoc(doc(db,"settings","collegeOff"),{closedFrom,openOn,updatedAt:serverTimestamp()});await logAdminActivity(a=="offclear"?"College off dates cleared":"College off dates updated",a=="offclear"?"College closure dates removed":closedFrom+" to "+openOn);toast(a=="offclear"?"College off dates cleared.":"College off dates saved.");loadToday();await adminCollegeOff()}catch(x){toast(err(x))}return}
 if(a=="asave"||a=="aclear"){const viewTicket=ADMIN_VIEW_TOKEN;try{await setDoc(doc(db,"settings","announcement"),{text:a=="asave"?$("at").value.trim().slice(0,200):"",updatedAt:serverTimestamp()});await logAdminActivity("Announcement updated",a=="asave"?$("at").value.trim().slice(0,150):"Announcement cleared");toast("Announcement saved.");loadAnn();if(a=="aclear"&&isCurrentAdminView("announcement",viewTicket)&&$("at"))$("at").value=""}catch(x){toast(err(x))}return}
 if(a=="pin"){try{await updateDoc(doc(db,"notices",id),{pinned:b.dataset.o!="1"});await loadAll();loadPub()}catch(x){toast(err(x))}return}
 if(a=="approveall"){const P=ALL.filter(x=>String(x.status||"pending").trim().toLowerCase()=="pending"&&!(typeof x.publishAt==="number"&&x.publishAt>Date.now())).slice(0,400);if(!P.length||!confirm("Approve all "+P.length+" pending posts?"))return;
  try{const wb=writeBatch(db);P.forEach(x=>wb.update(doc(db,"notices",x.id),{status:"published"}));await wb.commit();for(const post of P){await notifyStudent(post.authorUid,"post_approved",{noticeId:post.id,noticeTitle:post.title,text:"Your post has been approved and published.",targetType:"post",targetId:post.id});await notifyPublishedNotice(post)}await loadAll();loadPub();toast("Approved "+P.length+" posts.")}catch(x){toast(err(x))}return}
 if(a=="pcreate"){const q=$("pq").value.trim(),o=$("po").value.split("\n").map(x=>x.trim().slice(0,100)).filter(Boolean);
  if(!q||o.length<2||o.length>6){toast("Add a question and 2 to 6 options.");return}
  try{await addDoc(collection(db,"polls"),{question:q,options:o,open:true,createdAt:serverTimestamp()});await logAdminActivity("Poll created",q);toast("Poll created.");adminPolls();loadPolls()}catch(x){toast(err(x))}return}
 if(a=="ptoggle"){try{await updateDoc(doc(db,"polls",id),{open:b.dataset.o!="1"});await logAdminActivity(b.dataset.o=="1"?"Poll closed":"Poll reopened",id);adminPolls();loadPolls()}catch(x){toast(err(x))}return}
 if(a=="pdel"){if(!confirm("Delete this poll and all its votes?"))return;
  try{const v=await getDocs(collection(db,"polls",id,"votes"));await Promise.all(v.docs.map(x=>deleteDoc(x.ref)));await deleteDoc(doc(db,"polls",id));await logAdminActivity("Poll deleted",id);adminPolls();loadPolls()}catch(x){toast(err(x))}return}
 if(a=="approve-student"){const u=SU.find(x=>x.id==id);if(!u)return;try{const gender=u.gender||prompt("Enter gender for this account: male or female");if(!["male","female"].includes(gender)){toast("Choose male or female before approval.");return}await setDoc(doc(db,"publicProfiles",id),{name:u.name,nickname:u.nickname||"",gender,roll:u.roll,year:u.year,session:u.session,whatsappPhone:u.whatsappSame===false?"":(u.whatsappPhone||u.phone||"")});await notifyStudent(id,"account_approved",{text:"Your student account has been approved.",targetType:"student",targetId:id});await logAdminActivity("Student approved",u.name+" · "+u.roll);toast("Approved.");refreshStudentCount();refreshAdminPendingBadge();$("astu").click()}catch(x){toast(err(x))}return}
 if(a=="deluser"){const u=SU.find(x=>x.id==id);if(!u)return;if(!confirm("Permanently delete this student account, including its Firebase login? This cannot be undone."))return;try{const idToken=await me.getIdToken(true),response=await fetch("https://bgc-push-api.saidur-r-saimoon.workers.dev/admin/delete-user",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken,targetUid:id})}),result=await response.json().catch(()=>({}));if(!response.ok||!result.ok)throw Error(result.detail||result.error||"Account deletion failed.");clearPrivateOfflineCache(id);await logAdminActivity("Student account permanently deleted",u.name+" · "+u.roll);toast("Student account permanently deleted.");refreshStudentCount();refreshAdminPendingBadge();$("astu").click()}catch(x){toast(err(x))}return}
 if(!p)return;
 try{
  if(a=="approve"||a=="reject"){
   if(a=="reject"){await updateDoc(doc(db,"notices",id),{status:"rejected"});await notifyStudent(p.authorUid,"post_rejected",{noticeId:id,noticeTitle:p.title,text:"Your post was rejected.",targetType:"post",targetId:id});await logAdminActivity("Notice rejected",p?p.title:id);}
   else{
    const scheduleInput=($("alist").querySelector('[data-pa="'+id+'"]')||{}).value||"";
    const publishAt=scheduleInput?Date.parse(scheduleInput):Date.now();
    if(scheduleInput&&!Number.isFinite(publishAt)){toast("Choose a valid publication date and time.");return}
    const scheduled=publishAt>Date.now();
    await updateDoc(doc(db,"notices",id),{status:scheduled?"pending":"published",publishAt});
    if(!scheduled){await notifyStudent(p.authorUid,"post_approved",{noticeId:id,noticeTitle:p.title,text:"Your post has been approved and published.",targetType:"post",targetId:id});await notifyPublishedNotice({...p,id})}
    await logAdminActivity(scheduled?"Notice scheduled":"Notice published",p.title);
    if(!scheduled)okTick();
   }
  }
  else if(a=="del"){if(!confirm("Delete this post permanently? This cannot be undone."))return;await deleteDoc(doc(db,"notices",id));await logAdminActivity("Notice deleted",p?p.title:id)}
  else if(a=="edit"){const t=prompt("Title",p.title);if(t===null)return;const d=prompt("Details",p.description);if(d===null)return;if(!t.trim()||!d.trim()){toast("Title and details are required.");return}await updateDoc(doc(db,"notices",id),{title:t.trim(),description:d.trim()});await logAdminActivity("Notice edited",t.trim())}
  await loadAll();loadPub();refreshAdminPendingBadge()}catch(x){toast(err(x))}};
$("admbtn").onclick=()=>{menu(false);$("ap").showModal();loadAll()};

// share
async function share(p){const url=location.href.split("#")[0]+"#notice="+encodeURIComponent(p.id),x=p.category+": "+p.title+"\n"+p.description.slice(0,150)+(p.description.length>150?"…":"")+"\n"+url;
 try{if(navigator.share){await navigator.share({title:p.title,text:x});return}await navigator.clipboard.writeText(x);toast("Copied. Paste it in your group.")}
 catch(e){if(e&&e.name=="AbortError")return;toast("Could not share. Copy the text manually.")}}

// my posts
let MINE=[];
async function loadMine(){try{const s=await getDocs(query(collection(db,"notices"),where("authorUid","==",me.uid)));MINE=s.docs.map(d=>Object.assign({id:d.id},d.data())).sort(byNew);
 $("mlist").innerHTML=MINE.length?MINE.map(p=>'<div class="card" data-mine-id="'+esc(p.id)+'"><div class="row"><span class="tag '+esc(p.category)+'">'+esc(p.category)+'</span><span class="tag">'+esc(p.status)+'</span></div><h3>'+esc(p.title)+'</h3><p>'+esc(p.description)+"</p>"+'<div class="acts">'+(p.status=="pending"?'<button class="btn" data-m="edit" data-id="'+p.id+'">Edit</button>':"")+'<button class="btn" data-m="del" data-id="'+p.id+'">Delete</button></div>'+"</div>").join(""):'<div class="empty">You have not posted anything yet.</div>'}
 catch(x){$("mlist").innerHTML='<div class="empty">'+esc(err(x))+"</div>"}}
$("mlist").onclick=async e=>{const b=e.target.closest("button[data-m]");if(!b)return;const id=b.dataset.id,p=MINE.find(x=>x.id==id);if(!p)return;
 try{if(b.dataset.m=="del"){if(!confirm("Delete this post? This cannot be undone."))return;await deleteDoc(doc(db,"notices",id))}
 else{const t=prompt("Title",p.title);if(t===null)return;const d=prompt("Details",p.description);if(d===null)return;if(!t.trim()||!d.trim()){toast("Title and details are required.");return}await updateDoc(doc(db,"notices",id),{title:t.trim(),description:d.trim()})}
 loadMine();loadPub()}catch(x){toast(err(x))}};

// polls
function pollCard(p){const show=p.mine>=0||!p.open;
 return '<div class="card"><div class="row"><span class="tag">Poll</span><span>'+(p.open?"Open":"Closed")+" · "+p.total+' votes</span></div><h3>'+esc(p.question)+"</h3>"+p.options.map((o,i)=>show?'<div class="bar2"><div style="width:'+(p.total?Math.round(p.cnt[i]*100/p.total):0)+'%"></div><span>'+esc(o)+" — "+p.cnt[i]+(p.mine==i?" "+ico("check"):"")+"</span></div>":'<button class="btn" style="text-align:left" data-vote="'+i+'" data-id="'+p.id+'">'+esc(o)+"</button>").join("")+"</div>"}
async function loadPolls(){const el=$("pl"),saved=cacheGet("polls")||[];
 if(!navigator.onLine){HASPOLL=saved.length>0;B.classList.toggle("no-polls",!HASPOLL);el.innerHTML=saved.length?saved.map(pollCard).join(""):'<div class="empty" style="grid-column:1/-1">Polls are read-only offline. Connect once to refresh them.</div>';return}
 if(!(me&&me.emailVerified&&(prof||adm))){el.innerHTML='<div class="empty" style="grid-column:1/-1">'+ico("lock")+'Polls are visible to approved students.</div>';HASPOLL=false;B.classList.add("no-polls");return}
 if(saved.length){HASPOLL=true;B.classList.remove("no-polls");el.innerHTML=saved.map(pollCard).join("")}
 try{const ps=await getDocs(collection(db,"polls"));
  const votes=await Promise.all(ps.docs.map(d=>getDocs(collection(db,"polls",d.id,"votes"))));
  const L=ps.docs.map((d,i)=>{const o=d.data(),v=votes[i],cnt=o.options.map(()=>0);let mine=-1;
   v.docs.forEach(x=>{const choice=x.data().choice;if(Number.isInteger(choice)&&cnt[choice]!==undefined)cnt[choice]++;if(x.id==me.uid)mine=choice});
   return Object.assign({id:d.id,cnt,mine,total:v.size},o)});
  L.sort(byNew);cacheSet("polls",L);HASPOLL=L.length>0;B.classList.toggle("no-polls",!HASPOLL);el.innerHTML=L.length?L.map(pollCard).join(""):'<div class="empty" style="grid-column:1/-1">No polls right now.</div>'}
 catch(x){if(!saved.length)el.innerHTML='<div class="empty" style="grid-column:1/-1">'+esc(err(x))+"</div>"}}
async function vote(pid,i){try{await setDoc(doc(db,"polls",pid,"votes",me.uid),{choice:i});toast("Vote saved.");burst();loadPolls()}catch(x){toast(err(x))}}
async function adminPolls(){
 const ticket=beginAdminView("polls");
 try{
  const ps=await getDocs(collection(db,"polls"));
  if(!isCurrentAdminView("polls",ticket))return;
  const votes=await Promise.all(ps.docs.map(d=>getDocs(collection(db,"polls",d.id,"votes"))));
  const L=ps.docs.map((d,i)=>{const p=Object.assign({id:d.id},d.data()),counts=p.options.map(()=>0);votes[i].docs.forEach(v=>{const choice=v.data().choice;if(Number.isInteger(choice)&&counts[choice]!==undefined)counts[choice]++});return {...p,counts,total:votes[i].size}}).sort(byNew);
  $("alist").innerHTML='<div class="card"><h3>New poll</h3><input id="pq" maxlength="200" placeholder="Question"><textarea id="po" placeholder="One option per line (2 to 6)"></textarea><div class="acts"><button class="btn pri" data-act="pcreate">Create poll</button></div></div>'+L.map(p=>'<div class="card"><div class="row"><span class="tag">'+(p.open?"Open":"Closed")+'</span><span class="meta">'+p.total+' votes</span></div><h3>'+esc(p.question)+'</h3>'+p.options.map((o,i)=>'<div class="bar2"><div style="width:'+(p.total?Math.round(p.counts[i]*100/p.total):0)+'%"></div><span>'+esc(o)+' — '+p.counts[i]+'</span></div>').join('')+'<div class="acts"><button class="btn" data-act="ptoggle" data-o="'+(p.open?1:0)+'" data-id="'+p.id+'">'+(p.open?"Close":"Reopen")+'</button><button class="btn" data-act="pdel" data-id="'+p.id+'">Delete</button></div></div>').join("");
 }catch(x){if(isCurrentAdminView("polls",ticket))toast(err(x))}
}
$("apolls").onclick=adminPolls;

// Reliable admin tab handling: capture taps before other delegated UI handlers.
$("aann").onclick=async()=>{const box=$("alist");box.innerHTML='<div class="empty">Loading announcement…</div>';try{await adminAnn()}catch(x){box.innerHTML='<div class="empty">Could not open announcement: '+esc(err(x))+'</div>'}};
$("arou").onclick=async()=>{const box=$("alist");box.innerHTML='<div class="empty">Loading routine…</div>';try{await adminRou()}catch(x){box.innerHTML='<div class="empty">Could not open routine: '+esc(err(x))+'</div>'}};
// CSV
$("acsv").onclick=async()=>{try{const [s,p]=await Promise.all([getDocs(collection(db,"users")),getDocs(collection(db,"publicProfiles"))]);const ok=new Set(p.docs.map(d=>d.id));
 const L=s.docs.map(d=>Object.assign({id:d.id},d.data())).sort((x,y)=>x.name.localeCompare(y.name));
 const c=v=>{v=String(v==null?"":v);if(/^[=+\-@]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};
 const rows=[["Name","Roll","Year","Session","Phone","Email","Status"]].concat(L.map(u=>[u.name,u.roll,u.year,u.session,u.phone,u.email,ok.has(u.id)?"Approved":"Waiting"]));
 const blob=new Blob(["\ufeff"+rows.map(r=>r.map(c).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"});
 const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="students.csv";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),3000)}catch(x){toast(err(x))}};

// ui
$("chips").onclick=e=>{const b=e.target.closest("button");if(!b)return;cat=b.dataset.c;[].forEach.call($("chips").children,c=>c.classList.toggle("on",c==b));render()};
let qT=0;$("q").oninput=()=>{clearTimeout(qT);qT=setTimeout(render,180)};$("sub").onchange=render;
function menu(o){if(document.body.classList.contains("pg-not"))o=false;const n=$("nav"),backdrop=$("mbk");n.classList.toggle("open",!!o);backdrop.classList.toggle("on",!!o);backdrop.style.display=o?"block":"none";backdrop.style.pointerEvents=o?"auto":"none";backdrop.setAttribute("aria-hidden",o?"false":"true");$("bg").classList.toggle("open",!!o);$("bg").innerHTML=(o?ico("x"):ico("menu"))+'<span id="menuNotificationBadge" class="nav-badge" hidden></span>';if(adm)refreshAdminPendingBadge();else if(typeof drawNotifications==="function")drawNotifications();
 if(o)[].forEach.call(n.children,(c,i)=>c.style.setProperty("--i",i))}
$("bg").onclick=()=>menu(!$("nav").classList.contains("open"));
$("mbk").onclick=()=>menu(false);
addEventListener("keydown",e=>{if(e.key=="Escape")menu(false)});
$("cpnum").onclick=async()=>{try{await navigator.clipboard.writeText("+8801610426493");toast(L("copied"))}catch(e){toast("+8801610426493")}};
document.addEventListener("click",e=>{
 const ps=e.target.closest("[data-poster]");if(ps){const p=PUB.find(x=>x.id==ps.dataset.poster);if(p)poster(p);return}
 const dn=e.target.closest("[data-done]");if(dn){const k=dn.dataset.done;if(DONE.has(k))DONE.delete(k);else DONE.add(k);try{localStorage.setItem("bgc-done",JSON.stringify(Array.from(DONE)))}catch(x){}render();return}
 const rxb=e.target.closest("[data-rx]");if(rxb){react(rxb.dataset.rx);return}
 const rp=e.target.closest("[data-reply]");if(rp){REPLY={id:rp.dataset.reply,name:rp.dataset.rn};drawX();const t=$("cmt");if(t)t.focus();return}
 if(e.target.closest("[data-rcancel]")){REPLY=null;drawX();return}
 const cdl=e.target.closest("[data-cdel]");if(cdl){delCm(cdl.dataset.cdel);return}
 if(e.target.closest("#cmsend")){sendCm();return}
 const studentPhoto=e.target.closest("[data-student-photo]");if(studentPhoto){e.preventDefault();lightbox(studentPhoto.dataset.photoSrc);return}
 const imb=e.target.closest(".pimg.big");if(imb){e.preventDefault();lightbox(imb.src);return}
 const dl=e.target.closest("[data-del]");if(dl){const id=dl.dataset.del;if(!confirm("Delete this post? This cannot be undone."))return;
  deleteDoc(doc(db,"notices",id)).then(()=>{$("nd").close();toast("Post deleted.");loadPub()}).catch(x=>toast(err(x)));return}
 const sv=e.target.closest("[data-save]");if(sv){const k=sv.dataset.save,i=SAV.indexOf(k),p=PUB.find(x=>x.id===k);if(i>-1){SAV.splice(i,1);if(me)deleteDoc(doc(db,"notices",k,"saves",me.uid)).catch(x=>console.warn("Save sync failed",x))}else{SAV.push(k);if(me&&prof)setDoc(doc(db,"notices",k,"saves",me.uid),{at:serverTimestamp()}).then(()=>writeNoticeNotification(p,"save",{})).catch(x=>console.warn("Save sync failed",x))}try{localStorage.setItem("bgc-saved",JSON.stringify(SAV))}catch(x){}render();sv.innerHTML=saveBtn(SAV.indexOf(k)>-1);return}
 const sh=e.target.closest("[data-share]");if(sh){const p=PUB.find(x=>x.id==sh.dataset.share);if(p)share(p);return}
 const vt=e.target.closest("[data-vote]");if(vt){vote(vt.dataset.id,+vt.dataset.vote);return}
 const u=e.target.closest("[data-u]");if(u){openProfile(u.dataset.u);return}
 const cd=e.target.closest("article[data-n]");if(cd&&!e.target.closest("a,button")){location.hash="notice="+encodeURIComponent(cd.dataset.n);return}
 const o=e.target.closest("[data-open]");
 if(o){menu(false);const k=o.dataset.open;
  if((k=="post"||k=="prd"||k=="mine")&&!prof){toast("Your profile could not be loaded. Log out, log in again, and make sure your email is verified.");return}
  if(k=="prd"){const f=$("mf").elements;$("showPhoneLabel").textContent=LG==="bn"?"স্টুডেন্ট ডিরেক্টরিতে আমার ফোন নম্বর দেখান":"Show my phone number in the student directory";$("showPhoneNote").textContent=LG==="bn"?"ঐচ্ছিক—ডিফল্টভাবে বন্ধ থাকবে। চালু করলে শুধু অনুমোদিত ও লগইন করা শিক্ষার্থীরা নম্বরটি দেখতে পাবে। চাইলে যেকোনো সময় বন্ধ করতে পারবেন।":"Optional. Off by default. If enabled, your number is visible only to approved, signed-in students. You can turn it off anytime.";pendingProfilePhoto="";removeProfilePhoto=false;$("profilePhotoFile").value="";$("profilePhotoPreview").src=prof.photoData||"";$("profilePhotoPreview").hidden=!prof.photoData;$("profilePhotoRemove").hidden=false;$("profilePhotoMsg").textContent="";f.n.value=prof.name;f.nickname.value=prof.nickname||"";setNicknameField("profile",!!prof.nickname);f.gender.value=prof.gender||"";f.facebookUrl.value=prof.facebookUrl||"";f.cardTheme.value=prof.cardTheme||"theme-01";setStudentThemePicker(f.cardTheme.value);f.r.value=prof.roll;f.y.value=prof.year;f.s.value=prof.session;f.ph.value="";f.showPhone.checked=!!prof.showPhone;f.waSame.checked=true;f.wa.value="";syncWhatsAppFields("profile");PROFILE_ORIGINAL="";PROFILE_DIRTY=false;getDoc(doc(db,"users",me.uid)).then(d=>{if(d.exists()){f.ph.value=d.data().phone||"";if(!f.gender.value&&["male","female"].includes(d.data().gender))f.gender.value=d.data().gender;f.waSame.checked=d.data().whatsappSame!==false;f.wa.value=d.data().whatsappPhone&&d.data().whatsappPhone!==d.data().phone?d.data().whatsappPhone:"";syncWhatsAppFields("profile");PROFILE_ORIGINAL=profileSnapshot();syncProfileSave();}}).catch(()=>{});PROFILE_ORIGINAL=profileSnapshot();$("profileSaveMsg").textContent="";$("profileSave").disabled=true;$("profileSave").textContent=LG==="bn"?"কোনো পরিবর্তন নেই":"No changes"}
  if(k=="mine")loadMine();if(k=="reg"&&$("login").open)$("login").close();if(k==="reg"){const rf=$("rf");rf.elements.nickname.value="";setNicknameField("reg",false)}if(!$(k).open)$(k).showModal()}
 if(e.target.closest("[data-notice-back]")){e.preventDefault();$("nd").close();location.hash="#/notices";return}
 const nt=e.target.closest("[data-notice-open]");if(nt){location.hash="notice="+encodeURIComponent(nt.dataset.noticeOpen);return}
 if(e.target.closest("[data-page-back]")){const d=e.target.closest("dialog");if(!d)return;
  if(d.id==="prd"&&PROFILE_DIRTY&&!confirm(LG==="bn"?"সেভ না করা পরিবর্তন বাতিল করবেন?":"Discard unsaved changes?"))return;
  if(d.id==="post"){const f=$("pf");if((f.elements.title.value.trim()||f.elements.description.value.trim())&&!confirm(LG==="bn"?"পোস্টটি জমা দেওয়া হয়নি। লেখা বাদ দিয়ে বের হবেন?":"Discard this unfinished post?"))return}
  d.close();return}
 if(e.target.closest("[data-close]")){const d=e.target.closest("dialog");if(d.id==="prd"&&PROFILE_DIRTY&&!confirm(LG==="bn"?"সেভ না করা পরিবর্তন বাতিল করবেন?":"Discard unsaved changes?"))return;d.close();}
 if(e.target.tagName=="DIALOG"&&e.target.id!=="prd")e.target.close();
 if(e.target.closest("nav"))menu(false)});

// ---- design extras ----
function chips(p){let h=p.pinned?'<span class="chip hot">'+ico("pin")+L("pin")+"</span>":"";const now=Date.now(),dd=s=>Math.ceil((new Date(s+"T23:59:59")-now)/864e5);
 if(p.createdAt&&p.createdAt.seconds&&now-p.createdAt.seconds*1000<3*864e5)h+='<span class="chip new">'+L("new")+"</span>";
 if(p.category=="Assignment"&&p.deadline){const d=dd(p.deadline);h+=(d>=0?ring(d):"")+(d<0?'<span class="chip late">Overdue</span>':d==0?'<span class="chip hot">Due today</span>':'<span class="chip '+(d<=2?"hot":"ok")+'">'+d+" day"+(d>1?"s":"")+" left</span>")}
 if(p.category=="Exam"&&p.noticeDate){const d=dd(p.noticeDate);if(d>=0)h+='<span class="chip '+(d<=2?"hot":"ok")+'">'+(d==0?"Today":d==1?"Tomorrow":d+" days")+"</span>"}
 return h}
function countUp(el,to){if(!el)return;const from=+el.textContent||0,t0=performance.now(),f=t=>{const k=Math.min(1,(t-t0)/700);el.textContent=Math.round(from+(to-from)*k);if(k<1)requestAnimationFrame(f)};requestAnimationFrame(f)}
function stats(){const c=k=>PUB.filter(p=>p.category==k).length;
 countUp($("sN"),c("Notice"));countUp($("sA"),c("Assignment"));countUp($("sE"),c("Exam"));
 const L=PUB.slice().sort(byNew).slice(0,3);$("tick").innerHTML=L.length?L.map(p=>"<i>"+esc(p.title)+"</i>").join(""):"<i>No updates yet</i>"}
const pg=document.createElement("div");pg.id="prog";B.appendChild(pg);
const tp=document.createElement("button");tp.id="top2";tp.innerHTML=ico("up");tp.setAttribute("aria-label","Back to top");tp.onclick=()=>scrollTo({top:0,behavior:"smooth"});B.appendChild(tp);
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add("vis");io.unobserve(e.target)}}),{threshold:.12});
document.querySelectorAll(".hd,.stat,.themes").forEach(x=>{x.classList.add("rv");io.observe(x)});

// ---- bigger design updates ----
let SAV=[];try{SAV=JSON.parse(localStorage.getItem("bgc-saved")||"[]")}catch(e){}
const calm=false;
(function(){const el=$("ty"),WS={en:["notices","assignments","exam updates","class polls","everything Soil Science"],bn:["নোটিশ","অ্যাসাইনমেন্ট","পরীক্ষার খবর","ক্লাস পোল","সয়েল সায়েন্সের সবকিছু"]};let w=0,i=0,del=false;
 if(calm){el.textContent=WS.en[0];return}
 (function t(){const W=WS[LG]||WS.en,s=W[w%W.length];el.textContent=s.slice(0,i);
  if(!del&&i<s.length){i++;setTimeout(t,85)}else if(!del){del=true;setTimeout(t,1400)}
  else if(i>0){i--;setTimeout(t,40)}else{del=false;w=(w+1)%W.length;setTimeout(t,300)}})()})();

function burst(){try{navigator.vibrate&&navigator.vibrate([20,30,20])}catch(x){}okTick();if(calm)return;for(let i=0;i<18;i++){const s=document.createElement("span");s.className="bu";s.innerHTML=shp(["leaf","spark","petal","dust"][i%4]);s.style.color=i%2?"var(--a2)":"var(--ac)";const a=Math.random()*6.28,d=90+Math.random()*130;s.style.setProperty("--x",Math.cos(a)*d+"px");s.style.setProperty("--y",Math.sin(a)*d+"px");B.appendChild(s);setTimeout(()=>s.remove(),1000)}}

// ---- full notice view ----
const linkify=t=>esc(t).replace(/(https?:\/\/[^\s<]+)/g,u=>'<a href="'+u+'" target="_blank" rel="noopener noreferrer">'+u+"</a>");
function openNotice(id){const p=PUB.find(x=>x.id==id);if(!p)return;
 const rows=[["Subject",p.subject],["Teacher",p.teacher],["Department",p.department],["Class",p.classYear],["Issued",p.issuedDate],["Deadline",p.deadline],["Exam time",p.examTime]].filter(x=>x[1]),src=imgSrc(p.attachmentUrl),u=esc(p.attachmentUrl||"");
 $("ndb").innerHTML='<div class="notice-site-head"><button class="btn" type="button" data-notice-back>← '+(LG==="bn"?"সব নোটিসে ফিরুন":"Back to all notices")+'</button><div><b>GBC Soil Science</b><small>Student Notice Board / Notice</small></div></div><div class="notice-paper"><div class="row"><span class="tag '+esc(p.category)+'">'+esc(p.category)+"</span>"+chips(p)+"<span>"+ico("cal")+esc(fd(p))+"</span></div><h2"+bn(p.title)+">"+esc(p.title)+"</h2>"
 +(rows.length?'<div class="facts">'+rows.map(r=>"<div><small>"+r[0]+"</small><b>"+esc(r[1])+"</b></div>").join("")+"</div>":"")
 +'<div class="nbody'+(bn(p.description)?" bn":"")+'">'+linkify(p.description)+"</div>"
 +(src?'<a href="'+u+'" target="_blank" rel="noopener noreferrer"><img class="pimg big" src="'+esc(src)+'" alt="Attachment" onerror="this.parentNode.style.display=\'none\'"></a>':"")
 +(okUrl(p.attachmentUrl)?'<p><a class="btn pri" style="text-decoration:none;display:inline-block" href="'+u+'" target="_blank" rel="noopener noreferrer">'+ico("clip")+'Open attachment</a></p>':"")
 +'<div class="acts"><button class="btn" data-share="'+esc(p.id)+'">'+ico("share")+L("share")+'</button><button class="btn" data-save="'+esc(p.id)+'">'+saveBtn(SAV.indexOf(p.id)>-1)+'</button><button class="btn" data-poster="'+esc(p.id)+'">'+ico("image")+T("Share as image")+'</button>'+calBtn(p)+((adm||(me&&p.authorUid==me.uid))?'<button class="btn" data-del="'+esc(p.id)+'">'+ico("x")+'Delete</button>':"")+'</div><div class="meta" style="margin-top:12px">Posted by <button class="au" data-u="'+esc(p.authorUid)+'">'+esc(p.authorName)+"</button></div>"+(adm?'<div class="meta" id="vw"></div>':"")+'<div id="cm" class="cmbox"></div></div>';
 CURN=p.id;REPLY=null;RX={};MYRX="";CM=[];$("nd").showModal();loadX(p);viewTrack(p)}

// ---- language, admin summary, offline, extras ----
const TR={nNot:["Notices","নোটিশ"],nStu:["Students","শিক্ষার্থী"],nAdm:["Admin Info","অ্যাডমিন তথ্য"],nGrp:["Notice Group","নোটিশ গ্রুপ"],nLog:["Log in","লগইন"],nReg:["Register","রেজিস্টার"],nNew:["New post","নতুন পোস্ট"],nPrf:["My profile","আমার প্রোফাইল"],nMine:["My posts","আমার পোস্ট"],nAdmP:["Admin panel","অ্যাডমিন প্যানেল"],nOut:["Log out","লগআউট"],browse:["Browse notices","নোটিশ দেখুন"],stay:["Stay updated with","আপডেট পান:"],sub:["Shared by students, approved by the admin.","শিক্ষার্থীরা শেয়ার করে, অ্যাডমিন অনুমোদন করেন।"],hLat:["LATEST UPDATES","সর্বশেষ আপডেট"],hBoard:["Notice Board","নোটিশ বোর্ড"],srch:["Search title, details or author…","শিরোনাম, বিবরণ বা লেখক খুঁজুন…"],cAll:["All","সব"],cSubAll:["All subjects","সব বিষয়"],upT:["Upcoming deadlines & exams","আসন্ন ডেডলাইন ও পরীক্ষা"],cNot:["Notice","নোটিশ"],cAss:["Assignment","অ্যাসাইনমেন্ট"],cExa:["Exam","পরীক্ষা"],cSav:["Saved","সংরক্ষিত"],sN:["Notices","নোটিশ"],sA:["Assignments","অ্যাসাইনমেন্ট"],sE:["Exams","পরীক্ষা"],hPoll:["CLASS POLLS","ক্লাস পোল"],hPollT:["Polls","পোল"],hStu:["STUDENT DIRECTORY","শিক্ষার্থী তালিকা"],hStuT:["Our Students","আমাদের শিক্ষার্থী"],tHome:["Home","হোম"],tNot:["Notices","নোটিশ"],tPoll:["Polls","পোল"],tStu:["Students","শিক্ষার্থী"],tLog:["Log in","লগইন"],tPrf:["Profile","প্রোফাইল"],more:["Read full notice →","পুরো নোটিশ পড়ুন →"],share:["Share","শেয়ার"],save:["Save","সেভ"],saved:["Saved","সেভ করা"],by:["By","লেখক:"],new:["NEW","নতুন"],pin:["URGENT","জরুরি"],ref:["Refreshed","রিফ্রেশ হয়েছে"],back:["Back","পেছনে"],nLib:["Library","লাইব্রেরি"],nRou:["Routine","ক্লাস রুটিন"],hLibS:["STUDY MATERIAL","পড়ার উপকরণ"],hLib:["Library","লাইব্রেরি"],hRouS:["CLASS ROUTINE","ক্লাস রুটিন"],hRou:["Class Routine","ক্লাস রুটিন"],srch2:["Search material…","উপকরণ খুঁজুন…"],cTheme:["Theme","থিম"],cDone:["Done","শেষ করা"],doneB:["Mark done","শেষ করেছি"],doneD:["Done","শেষ"],cFx:["Effects","ইফেক্ট"],cText:["Text size","লেখার আকার"],qLib:["Lecture notes, questions, suggestions","লেকচার নোট, প্রশ্ন, সাজেশন"],qRou:["See the weekly class schedule","সাপ্তাহিক ক্লাসের সময়সূচি দেখুন"],wTitle:["Welcome! Log in or create an account","স্বাগতম! লগইন করুন বা অ্যাকাউন্ট খুলুন"],wText:["Log in or register to post notices, vote in polls and see your classmates. You can read all notices without an account.","নোটিশ পোস্ট করতে, পোলে ভোট দিতে ও সহপাঠীদের দেখতে লগইন বা রেজিস্টার করুন। নোটিশ পড়তে কোনো অ্যাকাউন্ট লাগে না।"],copied:["Number copied","নম্বর কপি হয়েছে"],off:["You are offline","আপনি অফলাইনে আছেন"],on:["Back online","আবার অনলাইনে"]};
const L=k=>(TR[k]||[k,k])[LG=="bn"?1:0];
function applyLang(){document.documentElement.lang=LG;updateDirectoryLanguage();
 document.querySelectorAll("[data-t]").forEach(e=>{const t=L(e.dataset.t);e.innerHTML=(e.dataset.ic?ico(e.dataset.ic):"")+esc(t)});
 document.querySelectorAll("[data-tp]").forEach(e=>{e.placeholder=L(e.dataset.tp)});
 $("lgEN").classList.toggle("on",LG=="en");$("lgBN").classList.toggle("on",LG=="bn");render();renderUpcoming();renderDashboard();walk(document.body);document.querySelectorAll("nav [data-t]").forEach(e=>{e.title=e.textContent})}
const setLang=l=>{LG=l;try{localStorage.setItem("bgc-lang",l)}catch(e){}applyLang();if(typeof drawNotifications==="function")drawNotifications();if(me)setDoc(doc(db,"userSettings",me.uid),{language:l,notificationsEnabled:notificationsEnabled(),updatedAt:serverTimestamp()},{merge:true}).catch(e=>console.warn("Language preference sync failed",e))};
$("lgEN").onclick=()=>setLang("en");$("lgBN").onclick=()=>setLang("bn");
function updateSettingsLabels(){const bn=LG==="bn";$("settingsTitle").textContent=bn?"সেটিংস":"Settings";settingsAccountLabel.textContent=bn?"অ্যাকাউন্ট":"Account";settingsAccountHint.textContent=bn?"বর্তমান অ্যাকাউন্ট থেকে বের হয়ে অন্য অ্যাকাউন্টে লগইন করতে পারবেন।":"Sign out of the current account to use a different account.";settingsLogout.textContent=bn?"অ্যাকাউন্ট পরিবর্তন / লগআউট":"Switch account / Log out";settingsAccount.hidden=!(me||auth.currentUser);if($("pushNotificationLabel"))$("pushNotificationLabel").textContent=bn?"Push Notification":"Push notifications";if($("pushNotificationToggle"))$("pushNotificationToggle").textContent=notificationsEnabled()?(bn?"বন্ধ করুন":"Turn off"):(bn?"চালু করুন":"Turn on");$("themeLabel").textContent=bn?"থিম":"Appearance";$("themeHint").textContent=bn?"লাইট, ডার্ক অথবা ডিভাইসের থিম অনুসরণ করুন।":"Choose light, dark or follow your device.";$("lightText").textContent=bn?"লাইট":"Light";$("darkText").textContent=bn?"ডার্ক":"Dark";$("systemText").textContent=bn?"সিস্টেম":"System";$("languageLabel").textContent=bn?"ভাষা":"Language";$("textSizeLabel").textContent=bn?"লেখার আকার":"Text size";$("settingsFoot").textContent=bn?"আপনার পছন্দ এই ডিভাইসে সংরক্ষিত থাকবে।":"Your choices are saved on this device.";if($("apkLabel"))$("apkLabel").textContent=bn?"অ্যান্ড্রয়েড অ্যাপ":"Android App";if($("apkHint"))$("apkHint").textContent=bn?"নেটিভ Android অ্যাপ ডাউনলোড করুন।":"Download the native Android application.";if($("apkText"))$("apkText").textContent=bn?"Android অ্যাপ ডাউনলোড":"Download Android App";if($("settingsTabLabel"))$("settingsTabLabel").textContent=bn?"আরও":"More";$("settingsEN").classList.toggle("active",!bn);$("settingsBN").classList.toggle("active",bn)}
const settingsAccount=document.createElement("div");
settingsAccount.className="settings-group";
settingsAccount.hidden=true;
settingsAccount.innerHTML='<b></b><p></p><button class="btn" type="button"></button>';
$("settings").appendChild(settingsAccount);
const settingsAccountLabel=settingsAccount.querySelector("b"),settingsAccountHint=settingsAccount.querySelector("p"),settingsLogout=settingsAccount.querySelector("button");
settingsLogout.onclick=logoutCurrentUser;
$("settingsOpen").onclick=()=>{menu(false);settingsAccount.hidden=!(me||auth.currentUser);updateSettingsLabels();if(!$("settings").open)$("settings").showModal();updateNoticeAlertUI()};
$("pushNotificationToggle").onclick=()=>setNotificationsEnabled(!notificationsEnabled());
function updateNoticeAlertUI(){const on=localStorage.getItem("gbc-notice-alerts")==="1",permission=("Notification" in window)?Notification.permission:"unsupported";$("noticeAlertToggle").textContent=on?(LG==="bn"?"পুশ নোটিফিকেশন বন্ধ করুন":"Disable push notifications"):(LG==="bn"?"পুশ নোটিফিকেশন চালু করুন":"Enable push notifications");$("noticeAlertStatus").textContent=permission==="granted"?(LG==="bn"?"ওয়েবসাইট বন্ধ থাকলেও সমর্থিত ব্রাউজারে নোটিফিকেশন আসবে।":"Notifications can arrive even when the website is closed in supported browsers."):(permission==="denied"?(LG==="bn"?"ব্রাউজার সেটিংসে নোটিফিকেশন অনুমতি চালু করুন।":"Enable notifications in your browser settings."):(LG==="bn"?"চালু করলে নোটিফিকেশন অনুমতি চাইবে।":"Enable this to allow background notifications."))}
$("noticeAlertToggle").onclick=async()=>{if(localStorage.getItem("gbc-notice-alerts")==="1"){localStorage.removeItem("gbc-notice-alerts");try{localStorage.removeItem("gbc-web-push-enabled")}catch(e){}await disableWebPush(me);updateNoticeAlertUI();return}if(!("Notification" in window)){toast(LG==="bn"?"এই ব্রাউজারে নোটিফিকেশন নেই":"Notifications are not supported in this browser");return}const p=await Notification.requestPermission();if(p==="granted"){localStorage.setItem("gbc-notice-alerts","1");const ok=await setupWebPush(me,true);toast(ok?(LG==="bn"?"ব্যাকগ্রাউন্ড পুশ নোটিফিকেশন চালু হয়েছে":"Background push notifications enabled"):(LG==="bn"?"অনুমতি হয়েছে, তবে Push সেটআপ সম্পন্ন হয়নি":"Permission granted, but push setup did not complete"))}else toast(LG==="bn"?"নোটিফিকেশন অনুমতি পাওয়া যায়নি":"Notification permission was not granted");updateNoticeAlertUI()};
function notifyNewNotices(items){if(!items.length||localStorage.getItem("gbc-notice-alerts")!=="1"||!("Notification" in window)||Notification.permission!=="granted")return;items.slice(0,3).forEach(p=>{const n=new Notification("GBC Soil Science — New Notice",{body:p.title,icon:"logo.jpg"});n.onclick=()=>{window.focus();location.hash="notice="+encodeURIComponent(p.id);n.close()}})}
setInterval(()=>{if(navigator.onLine&&!document.hidden)loadPub()},120000);
setInterval(()=>{if(adm&&ADMIN_VIEW==="posts"&&!document.hidden&&ALL.some(p=>(String(p.status||"").toLowerCase()==="pending"&&typeof p.publishAt==="number"&&p.publishAt<=Date.now())||(String(p.status||"").toLowerCase()==="published"&&typeof p.publishAt==="number"&&p.publishAt>Date.now())))loadAll()},30000);
setInterval(()=>{if(adm&&!document.hidden)refreshAdminPendingBadge()},60000);
$("nd").addEventListener("close",()=>{if(location.hash.startsWith("#notice=")){history.replaceState(null,"",location.pathname+location.search+"#/notices")}DEEP=false});
$("themeOptions").onclick=e=>{const b=e.target.closest("[data-theme-choice]");if(b)setTheme(b.dataset.themeChoice)};
$("settingsEN").onclick=()=>{setLang("en");updateSettingsLabels()};
$("settingsBN").onclick=()=>{setLang("bn");updateSettingsLabels()};
$("settingsSmaller").onclick=()=>{FS=Math.max(.85,+(FS-.05).toFixed(2));document.documentElement.style.setProperty("--fs",FS);try{localStorage.setItem("bgc-fs",FS)}catch(e){}};
$("settingsLarger").onclick=()=>{FS=Math.min(1.25,+(FS+.05).toFixed(2));document.documentElement.style.setProperty("--fs",FS);try{localStorage.setItem("bgc-fs",FS)}catch(e){}};
updateSettingsLabels();

document.querySelectorAll("[data-ic]:not([data-t])").forEach(e=>e.insertAdjacentHTML("afterbegin",ico(e.dataset.ic)));
applyLang();
function summary(){const c=k=>ALL.filter(p=>String(p.status||"pending").trim().toLowerCase()===k).length;
 return '<div class="facts"><div><small>Pending</small><b>'+c("pending")+'</b></div><div><small>Published</small><b>'+c("published")+'</b></div><div><small>Rejected</small><b>'+c("rejected")+"</b></div></div>"+(c("pending")?'<div class="acts"><button class="btn pri" data-act="approveall">Approve all pending ('+c("pending")+")</button></div>":"")}
matchMedia("(prefers-color-scheme:dark)").addEventListener("change",()=>{let s="";try{s=localStorage.getItem("bgc-theme")}catch(e){}if(s=="system"||s=="auto")setTheme("system")});
if("serviceWorker" in navigator)addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));
addEventListener("offline",()=>{B.classList.add("offline");toast(L("off"));loadPub();loadPolls();loadAnn();if(PG=="rou")loadRoutine()});addEventListener("online",()=>{B.classList.remove("offline");toast(L("on"));loadPub();loadPolls();loadAnn();warmOfflineData();if(PG==="st")loadDir(true);if(PG==="rou")loadRoutine(true)});if(!navigator.onLine)B.classList.add("offline");
// Keep Android's native launch splash visible until the first Home screen data/render pass finishes.
let nativeSplashDismissed=false;
let nativeHomeSplashReady=false;
const dismissNativeSplash=()=>{
 if(nativeSplashDismissed)return;
 nativeSplashDismissed=true;
 document.documentElement.classList.remove("native-splash-active");
 B.classList.remove("native-splash-active");
 if(!(window.Capacitor&&typeof window.Capacitor.isNativePlatform==="function"&&window.Capacitor.isNativePlatform()))return;
 requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(async()=>{
  try{const {SplashScreen}=await import("@capacitor/splash-screen");await SplashScreen.hide({fadeOutDuration:220})}catch(e){console.warn("Native splash hide failed",e)}
 },180)));
};
const finishNativeSplashAfter=task=>{if(!window.Capacitor?.isNativePlatform?.()||nativeHomeSplashReady)return;Promise.resolve(task).catch(()=>{}).finally(()=>{if(!nativeHomeSplashReady){nativeHomeSplashReady=true;dismissNativeSplash()}})};
// Safety net: never leave the native launch layer covering an interactive WebView.
setTimeout(()=>{if(!nativeSplashDismissed){console.warn("Native splash watchdog released the launch screen.");dismissNativeSplash()}},5500);
// No timed auto-hide: keep the native splash visible until the first page has rendered.

if(!calm&&matchMedia("(hover:hover)").matches){const ls=$("list");
 ls.addEventListener("pointermove",e=>{const c=e.target.closest(".card");if(!c||c.classList.contains("sk"))return;const r=c.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;c.style.transform="perspective(700px) rotateY("+x*6+"deg) rotateX("+(-y*6)+"deg) translateY(-3px)"});
 ls.addEventListener("pointerout",e=>{const c=e.target.closest(".card");if(c)c.style.transform=""})}
{const tabs=[].slice.call(document.querySelectorAll(".tabbar a")),so=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting)tabs.forEach(a=>a.classList.toggle("on",a.getAttribute("href")=="#"+e.target.id))}),{rootMargin:"-45% 0px -50% 0px"});
 ["top","board","polls","students"].forEach(i=>{const s=$(i);if(s)so.observe(s)})}


// ---- always-on animations, theme by theme ----
var FXC={slate:[["cloud","bubble","cloud"],"drift"],black:[["spark","moon","spark"],"twinkle"]};
function fx(){const t=document.documentElement.dataset.theme,c=FXC&&FXC[t];if(!c)return;
 let f=$("fx");if(!f){f=document.createElement("div");f.id="fx";B.appendChild(f)}
 f.className="fx "+c[1];f.innerHTML="";const r=Math.random,still=c[1]=="drift"||c[1]=="twinkle";
 for(let i=0;i<7;i++){const p=document.createElement("i");p.className="fxp "+(i%2?"a":"b");p.innerHTML=shp(c[0][i%c[0].length]);
  p.style.cssText="left:"+r()*100+"%;top:"+(still?r()*100+"%":"0")+";font-size:"+(12+r()*20)+"px;animation-duration:"+(8+r()*10)+"s;animation-delay:"+(-r()*14)+"s;--dx:"+((r()-.5)*160)+"px;--dy:"+((r()-.5)*120)+"px";f.appendChild(p)}
 if(t=="slate")for(let i=0;i<2;i++){const m=document.createElement("div");m.className="mist m"+i;f.appendChild(m)}
 if(t=="black")for(let i=0;i<2;i++){const s=document.createElement("div");s.className="shoot s"+i;f.appendChild(s)}
 const h=document.querySelector(".hero");h.querySelectorAll(".pt").forEach(x=>x.remove());
 for(let i=0;i<4;i++){const p=document.createElement("i");p.className="pt";p.innerHTML=shp(c[0][i%c[0].length]);p.style.left=(10+i*24)+"%";p.style.fontSize=(14+r()*10)+"px";p.style.animationDuration=(9+r()*8)+"s";p.style.animationDelay=(-r()*9)+"s";h.appendChild(p)}}
function wipe(e){const w=document.createElement("div");w.className="wipe";w.style.left=e.clientX+"px";w.style.top=e.clientY+"px";B.appendChild(w);setTimeout(()=>w.remove(),950)}
document.addEventListener("pointerdown",e=>{const t=e.target.closest(".btn,.ct,.chips button,.tabbar a,.tabbar button,nav>a");if(!t)return;
 const r=t.getBoundingClientRect(),d=Math.max(r.width,r.height)*2,s=document.createElement("span");s.className="rp";
 s.style.cssText="width:"+d+"px;height:"+d+"px;left:"+(e.clientX-r.left-d/2)+"px;top:"+(e.clientY-r.top-d/2)+"px";t.appendChild(s);setTimeout(()=>s.remove(),650)});
fx();

// ---- admin photo: put a square admin.jpg (or admin.png) next to index.html in GitHub ----
{const i=$("admImg"),F=["admin.jpg","admin.png","logo.jpg"];let k=0;i.onerror=()=>{k++;if(k<F.length){i.classList.toggle("ph",k<2);i.src=F[k]}};i.src=F[0]}

// ================= big update =================
var BN={"studentSearch":"নাম বা রোল দিয়ে খুঁজুন…","Log in":"লগইন","Register":"রেজিস্টার","Create account":"অ্যাকাউন্ট খুলুন","Use your email and password. Your email must be verified first.":"আপনার ইমেইল ও পাসওয়ার্ড দিন। আগে ইমেইল ভেরিফাই করা থাকতে হবে।","Email":"ইমেইল","Password":"পাসওয়ার্ড","Forgot password?":"পাসওয়ার্ড ভুলে গেছেন?","We will email you a verification link (this is not an SMS code). Your email and phone number stay private (only the admin can see them). The admin must approve your account before it appears in the student list.":"আমরা আপনার ইমেইলে একটি ভেরিফিকেশন লিংক পাঠাবো (এটি SMS কোড নয়)। আপনার ইমেইল ও ফোন নম্বর গোপন থাকবে (শুধু অ্যাডমিন দেখতে পারবেন)। শিক্ষার্থী তালিকায় আসার আগে অ্যাডমিনকে আপনার অ্যাকাউন্ট অনুমোদন করতে হবে।","Full name":"পুরো নাম","Roll number":"রোল নম্বর","Phone number * (private, only the admin can see)":"ফোন নম্বর * (গোপন, শুধু অ্যাডমিন দেখবেন)","Department":"বিভাগ","Year":"বর্ষ","Session":"সেশন","Password (min 8 characters)":"পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)","Confirm password":"পাসওয়ার্ড আবার দিন","My profile":"আমার প্রোফাইল","Name, roll, year and session are visible to verified students. Your email is private.":"নাম, রোল, বর্ষ ও সেশন ভেরিফাইড শিক্ষার্থীরা দেখতে পারবে। আপনার ইমেইল গোপন থাকবে।","Save":"সেভ","New post":"নতুন পোস্ট","Posts are reviewed by the admin before they appear publicly. Optional fields can stay blank.":"পোস্ট প্রকাশের আগে অ্যাডমিন যাচাই করবেন। ঐচ্ছিক ঘর ফাঁকা রাখা যাবে।","Category":"ক্যাটাগরি","Title *":"শিরোনাম *","Subject / course":"বিষয় / কোর্স","Year / class":"বর্ষ / ক্লাস","Date":"তারিখ","Notice date":"নোটিশের তারিখ","Exam date":"পরীক্ষার তারিখ","Assignment date (optional)":"অ্যাসাইনমেন্টের তারিখ (ঐচ্ছিক)","Date (optional)":"তারিখ (ঐচ্ছিক)","Issued date":"দেওয়ার তারিখ","Submission deadline":"জমার শেষ তারিখ","Teacher (Sir/Madam)":"শিক্ষক (স্যার/ম্যাডাম)","Exam time":"পরীক্ষার সময়","Details *":"বিস্তারিত *","Attachment link (PDF/image, optional)":"সংযুক্তির লিংক (PDF/ছবি, ঐচ্ছিক)","Submit for approval":"অনুমোদনের জন্য জমা দিন","Notice":"নোটিশ","Assignment":"অ্যাসাইনমেন্ট","Exam":"পরীক্ষা","Resource":"শেখার উপকরণ","My posts":"আমার পোস্ট","You can delete your posts at any time. Pending posts can also be edited.":"আপনি যেকোনো সময় নিজের পোস্ট মুছতে পারবেন। অপেক্ষমাণ পোস্ট এডিটও করা যাবে।","Edit":"এডিট","Delete":"মুছুন","Admin panel":"অ্যাডমিন প্যানেল","Posts":"পোস্ট","Students":"শিক্ষার্থী","Polls":"পোল","Routine":"রুটিন","Announcement":"ঘোষণা","⬇ Students CSV":"⬇ শিক্ষার্থী CSV","Pending":"অপেক্ষমাণ","Published":"প্রকাশিত","Rejected":"বাতিল","All":"সব","Approve":"অনুমোদন","Reject":"বাতিল করুন","Pin":"পিন","Unpin":"পিন খুলুন","Approved":"অনুমোদিত","Waiting":"অপেক্ষায়","Remove from list":"তালিকা থেকে সরান","Delete record":"রেকর্ড মুছুন","Open":"চালু","Closed":"বন্ধ","Close":"বন্ধ করুন","Reopen":"আবার চালু করুন","New poll":"নতুন পোল","Create poll":"পোল বানান","Poll":"পোল","Website Admin":"ওয়েবসাইট অ্যাডমিন","Government Barishal College, Barishal":"সরকারি বরিশাল কলেজ, বরিশাল","Government Barishal College":"সরকারি বরিশাল কলেজ","WhatsApp":"হোয়াটসঅ্যাপ","Messenger":"মেসেঞ্জার","Facebook":"ফেসবুক","Copy number":"নম্বর কপি করুন","Send a message":"মেসেজ পাঠান","Visit profile":"প্রোফাইল দেখুন","Tap to copy the WhatsApp number":"হোয়াটসঅ্যাপ নম্বর কপি করতে চাপুন","Roll 253321":"রোল ২৫৩৩২১","1st Year Honours":"১ম বর্ষ (সম্মান)","Soil Science":"মৃত্তিকা বিজ্ঞান","Session 2025-2026":"সেশন ২০২৫-২০২৬","Soil Science Department":"মৃত্তিকা বিজ্ঞান বিভাগ","Student Notice Board":"শিক্ষার্থী নোটিশ বোর্ড","GBC Soil Science — Student Notice Board":"বিজিসি মৃত্তিকা বিজ্ঞান — শিক্ষার্থী নোটিশ বোর্ড","Department of Soil Science, Government Barishal College, Barishal, Bangladesh.":"মৃত্তিকা বিজ্ঞান বিভাগ, সরকারি বরিশাল কলেজ, বরিশাল, বাংলাদেশ।","Soil Science 2025-2026 Notice Group (Messenger)":"মৃত্তিকা বিজ্ঞান ২০২৫-২০২৬ নোটিশ গ্রুপ (মেসেঞ্জার)","Unofficial student-run website. Posts are shared by students and approved by the admin.":"শিক্ষার্থীদের পরিচালিত অনানুষ্ঠানিক ওয়েবসাইট। পোস্ট শিক্ষার্থীরা দেয়, অ্যাডমিন অনুমোদন করেন।","This email is already registered. Try logging in.":"এই ইমেইল আগেই রেজিস্টার করা আছে। লগইন করে দেখুন।","Wrong email or password.":"ইমেইল বা পাসওয়ার্ড ভুল।","Please enter a valid email.":"সঠিক ইমেইল দিন।","Password must be at least 8 characters.":"পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।","Too many attempts. Please wait a while and try again.":"অনেকবার চেষ্টা হয়েছে। একটু পরে আবার চেষ্টা করুন।","Network problem. Check your internet connection.":"নেটওয়ার্ক সমস্যা। ইন্টারনেট সংযোগ দেখুন।","Not allowed. Log in with a verified email, or check the Firestore rules.":"অনুমতি নেই। ভেরিফাইড ইমেইল দিয়ে লগইন করুন।","Submitted! It will appear after admin approval.":"জমা হয়েছে! অ্যাডমিন অনুমোদনের পর দেখা যাবে।","Account created. Verify your email (check Spam). The admin will then confirm your account.":"অ্যাকাউন্ট খোলা হয়েছে। ইমেইল ভেরিফাই করুন (Spam দেখুন)। এরপর অ্যাডমিন আপনার অ্যাকাউন্ট নিশ্চিত করবেন।","Passwords do not match.":"পাসওয়ার্ড মেলেনি।","Vote saved.":"ভোট জমা হয়েছে।","Post deleted.":"পোস্ট মুছে ফেলা হয়েছে।","Profile updated.":"প্রোফাইল আপডেট হয়েছে।","Delete this post? This cannot be undone.":"এই পোস্ট মুছবেন? এটা ফেরানো যাবে না।","Delete this comment? This cannot be undone.":"এই মন্তব্য মুছবেন? এটা ফেরানো যাবে না।","Share as image":"ছবি করে শেয়ার","Add to calendar":"ক্যালেন্ডারে যোগ করুন","Saturday":"শনিবার","Sunday":"রবিবার","Monday":"সোমবার","Tuesday":"মঙ্গলবার","Wednesday":"বুধবার","Thursday":"বৃহস্পতিবার","Friday":"শুক্রবার","Today":"আজ","No routine has been added yet.":"এখনো কোনো রুটিন দেওয়া হয়নি।","Overdue":"সময় শেষ","Due today":"আজ শেষ","Poster saved.":"ছবি সেভ হয়েছে।","Routine saved.":"রুটিন সেভ হয়েছে।","Add class":"ক্লাস যোগ করুন","Save routine":"রুটিন সেভ করুন","Announcement saved.":"ঘোষণা সেভ হয়েছে।","Clear":"মুছে ফেলুন","No study material yet.":"এখনো কোনো শেখার উপকরণ নেই।","Add the Drive link for the material.":"উপকরণের ড্রাইভ লিংক দিন।","Add the time and the subject.":"সময় ও বিষয় লিখুন।","Class routine":"ক্লাস রুটিন","Reply":"উত্তর","Send":"পাঠান","Comments":"মন্তব্য","No comments yet.":"এখনো কোনো মন্তব্য নেই।","Replying to":"উত্তর দিচ্ছেন","Write a comment…":"মন্তব্য লিখুন…","Log in as an approved student to see reactions and comments.":"প্রতিক্রিয়া ও মন্তব্য দেখতে অনুমোদিত শিক্ষার্থী হিসেবে লগইন করুন।","Like":"পছন্দ","Love":"ভালোবাসা","Thanks":"ধন্যবাদ","Viewed by":"দেখেছেন","Today's classes":"আজকের ক্লাস","Next class":"পরের ক্লাস","No classes today.":"আজ কোনো ক্লাস নেই।","Mark done":"শেষ করেছি","Scheduled":"নির্ধারিত"};
function T(s){return(LG=="bn"&&BN&&BN[s])||s}
function walk(root){if(!BN)return;if(LG!="bn"&&!walk.did)return;if(LG=="bn")walk.did=1;
 const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
 while(n=w.nextNode()){const p=n.parentNode;if(!p||/^(SCRIPT|STYLE|TEXTAREA|OPTION)$/.test(p.nodeName)||(p.closest&&p.closest(".nbody,[data-keep]")))continue;
  if(n.__en===undefined){const t=n.nodeValue.replace(/\s+/g," ").trim();if(!BN[t])continue;n.__en=n.nodeValue;n.__k=t}
  n.nodeValue=LG=="bn"?n.__en.match(/^\s*/)[0]+BN[n.__k]+n.__en.match(/\s*$/)[0]:n.__en}
 root.querySelectorAll&&root.querySelectorAll("[placeholder]").forEach(e=>{if(e.__p===undefined)e.__p=e.placeholder;const t=BN[e.__p];if(t)e.placeholder=LG=="bn"?t:e.__p})}
["list","alist","mlist","pl","ll","rl","dir","ndb","pbody","pf"].forEach(i=>{const e=$(i);if(!e)return;let q=0;new MutationObserver(()=>{if(q||LG!="bn")return;q=requestAnimationFrame(()=>{q=0;walk(e)})}).observe(e,{childList:true,subtree:true})});
walk(document.body);

function shake(el){const d=el&&el.closest&&el.closest("dialog");if(!d)return;d.classList.remove("shk");void d.offsetWidth;d.classList.add("shk")}
function okTick(){const d=document.createElement("div");d.className="okt";d.innerHTML='<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="23"/><path d="M14 27l8 8 16-17"/></svg>';B.appendChild(d);setTimeout(()=>d.remove(),1500)}
function ring(d){const f=Math.max(0,Math.min(d,14))/14,c=2*Math.PI*7;return '<span class="dring'+(d<=2?" hot":"")+'"><svg viewBox="0 0 20 20"><circle class="bg" cx="10" cy="10" r="7"/><circle class="fg" cx="10" cy="10" r="7" stroke-dasharray="'+c.toFixed(1)+'" stroke-dashoffset="'+(c*(1-f)).toFixed(1)+'"/></svg></span>'}
function calBtn(p){const d=p.category=="Exam"?p.noticeDate:p.category=="Assignment"?p.deadline:"";if(!d||!/^\d{4}-\d{2}-\d{2}$/.test(d))return"";
 const nx=new Date(d+"T00:00:00");nx.setDate(nx.getDate()+1);const b=nx.getFullYear()+String(nx.getMonth()+1).padStart(2,"0")+String(nx.getDate()).padStart(2,"0");
 const u="https://calendar.google.com/calendar/render?action=TEMPLATE&text="+encodeURIComponent(p.title)+"&details="+encodeURIComponent((p.description||"").slice(0,500))+"&dates="+d.replace(/-/g,"")+"/"+b;
 return '<a class="btn" href="'+esc(u)+'" target="_blank" rel="noopener">'+ico("cal")+T("Add to calendar")+"</a>"}
async function poster(p){try{await Promise.all([document.fonts.load('700 56px "Noto Sans Bengali"'),document.fonts.load('400 38px "Noto Sans Bengali"'),document.fonts.load('700 56px "Playfair Display"')])}catch(e){}
 const W=1080,H=1350,c=document.createElement("canvas");c.width=W;c.height=H;const x=c.getContext("2d"),cs=getComputedStyle(document.documentElement),g=v=>cs.getPropertyValue(v).trim(),FN="'Noto Sans Bengali','Playfair Display',sans-serif";
 const bg=x.createLinearGradient(0,0,W,H);bg.addColorStop(0,g("--ac"));bg.addColorStop(1,g("--a2"));x.fillStyle=bg;x.fillRect(0,0,W,H);
 x.fillStyle=g("--s");x.beginPath();if(x.roundRect)x.roundRect(50,50,W-100,H-100,48);else x.rect(50,50,W-100,H-100);x.fill();
 const wrap=(t,f,w,mx)=>{x.font=f;const o=[];let l="";for(const wd of String(t).replace(/\s*\n\s*/g," \n ").split(/ +/)){if(wd=="\n"){o.push(l);l="";continue}const tr=l?l+" "+wd:wd;if(x.measureText(tr).width>w&&l){o.push(l);l=wd}else l=tr}if(l)o.push(l);return o.slice(0,mx)};
 let y=150;x.fillStyle=g("--ac");x.font="700 40px "+FN;x.fillText(T(p.category),110,y);
 x.fillStyle=g("--mu");x.font="400 34px "+FN;x.textAlign="right";x.fillText(fd(p),W-110,y);x.textAlign="left";y+=80;
 x.fillStyle=g("--tx");wrap(p.title,"700 62px "+FN,W-220,4).forEach(l=>{x.font="700 62px "+FN;x.fillText(l,110,y);y+=84});y+=16;
 const meta=[p.subject,p.teacher,p.deadline&&"Deadline: "+p.deadline,p.examTime].filter(Boolean).join("  •  ");
 if(meta){x.fillStyle=g("--ac");x.font="600 34px "+FN;x.fillText(wrap(meta,"600 34px "+FN,W-220,1)[0],110,y);y+=64}
 x.fillStyle=g("--tx");x.globalAlpha=.88;wrap(p.description,"400 40px "+FN,W-220,11).forEach(l=>{x.font="400 40px "+FN;x.fillText(l,110,y);y+=62});x.globalAlpha=1;
 x.fillStyle=g("--ln");x.fillRect(110,H-290,W-220,3);
 const im=await new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.onerror=()=>r(null);i.src="logo.jpg"});
 if(im){x.save();x.beginPath();x.arc(165,H-195,55,0,6.283);x.clip();x.fillStyle="#fff";x.fillRect(110,H-250,110,110);x.drawImage(im,115,H-245,100,100);x.restore()}
 x.fillStyle=g("--tx");x.font="700 36px "+FN;x.fillText("Soil Science, Government Barishal College",250,H-195);
 x.fillStyle=g("--mu");x.font="400 30px "+FN;x.fillText(location.host+location.pathname,250,H-150);
 c.toBlob(async b=>{if(!b)return;const f=new File([b],"notice.png",{type:"image/png"});
  try{if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.share({files:[f],title:p.title});return}}catch(e){if(e&&e.name=="AbortError")return}
  const a=document.createElement("a");a.href=URL.createObjectURL(b);a.download="notice.png";B.appendChild(a);a.click();a.remove();toast("Poster saved.")},"image/png")}

async function loadAnn(){let t="";try{const d=await offlineRequest(getDoc(doc(db,"settings","announcement")));t=d.exists()?String(d.data().text||"").trim():"";cacheSet("announcement",t)}catch(e){t=cacheGet("announcement")||""}let hid="";try{hid=sessionStorage.getItem("bgc-ann")}catch(e){}$("annT").textContent=t;$("ann").hidden=!t||hid==t}
$("annX").onclick=()=>{try{sessionStorage.setItem("bgc-ann",$("annT").textContent)}catch(e){}$("ann").hidden=true};
async function adminAnn(){const ticket=beginAdminView("announcement");let cur="",readError="";try{const d=await getDoc(doc(db,"settings","announcement"));if(d.exists())cur=d.data().text||""}catch(e){readError=err(e)}if(!isCurrentAdminView("announcement",ticket))return;
 $("alist").innerHTML=(readError?'<div class="empty">Could not load saved announcement: '+esc(readError)+'</div>':"")+'<div class="card"><h3>Announcement</h3><div class="meta">Shown at the very top for everyone. Leave empty and press Clear to remove it.</div><textarea id="at" maxlength="200" style="min-height:80px">'+esc(cur)+'</textarea><div class="acts"><button class="btn pri" data-act="asave">Save</button><button class="btn" data-act="aclear">Clear</button></div></div>'}


let ROUTINE_LOAD=0;
function paintRoutine(el,R){
 const D=["Saturday","Sunday","Monday","Tuesday","Wednesday","Thursday","Friday"],today=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][new Date().getDay()];
 const markup=R.length?D.filter(x=>R.some(r=>r.day==x)).map((x,i)=>'<div class="card rday'+(x==today?" today":"")+'" style="animation-delay:'+i*70+'ms"><div class="row"><h3>'+x+"</h3>"+(x==today?'<span class="chip new">Today</span>':"")+"</div>"+R.filter(r=>r.day==x).sort((a,b)=>String(a.time).localeCompare(String(b.time))).map(r=>'<div class="rrow"><span class="rt">'+esc(r.time)+"</span><span><b>"+esc(r.subject)+"</b><small>"+esc([r.teacher,r.room].filter(Boolean).join(" · "))+"</small></span></div>").join("")+"</div>").join(""):'<div class="empty-state" style="grid-column:1/-1"><span class="empty-state-icon">🗓️</span><b>এই বর্ষের রুটিন এখনো প্রকাশিত হয়নি</b><small>Admin রুটিন প্রকাশ করলে এখানে দেখা যাবে।</small></div>';
 if(el.innerHTML!==markup)el.innerHTML=markup;
}
let ROUTINE_LAST_LOAD_AT=0;
async function loadRoutine(force=false){
 const now=Date.now();
 if(!force&&now-ROUTINE_LAST_LOAD_AT<2500)return;
 ROUTINE_LAST_LOAD_AT=now;
 const ticket=++ROUTINE_LOAD,el=$("rl"),y=$("ry").value||"1st Year";
 let R=cacheGet("routine-"+y)||[];
 // Paint the saved routine immediately; connectivity is determined by the request result.
 paintRoutine(el,R);
 try{
  const d=await offlineRequest(getDoc(doc(db,"routines",y)));if(d.exists()&&(!d.metadata?.fromCache||!R.length)){R=d.data().rows||[];cacheSet("routine-"+y,R)}else if(!d.metadata?.fromCache&&!d.exists()){R=[];cacheSet("routine-"+y,R)}try{localStorage.setItem("bgc-last-year",y)}catch(e){}
 }catch(e){if(!R.length&&navigator.onLine)toast(err(e))}
 if(ticket!==ROUTINE_LOAD||PG!=="rou"||$("ry").value!==y)return;
 paintRoutine(el,R);
}
function downloadRoutinePDF(){
 const y=$("ry").value||"1st Year",rows=cacheGet("routine-"+y)||[];
 if(!rows.length){toast("এই বর্ষের কোনো রুটিন নেই।");return}
 const days=["Saturday","Sunday","Monday","Tuesday","Wednesday","Thursday","Friday"];
 const grouped=days.map(day=>({day,rows:rows.filter(r=>r.day===day).slice().sort((a,b)=>String(a.time||"").localeCompare(String(b.time||""),undefined,{numeric:true}))})).filter(g=>g.rows.length);
 const escHtml=v=>esc(v||"");
 const body=grouped.map(g=>'<section><h2>'+g.day+'</h2><table><thead><tr><th>সময়</th><th>বিষয়</th><th>শিক্ষক</th><th>রুম</th></tr></thead><tbody>'+g.rows.map(r=>'<tr><td>'+escHtml(r.time)+'</td><td>'+escHtml(r.subject)+'</td><td>'+escHtml(r.teacher)+'</td><td>'+escHtml(r.room)+'</td></tr>').join("")+'</tbody></table></section>').join("");
 const w=window.open("","_blank");if(!w){toast("PDF তৈরি করতে পপ-আপ অনুমতি দিন।");return}
 const title=y.replace(/[^a-z0-9]+/gi,"-")+"-Class-Routine";
 w.document.open();w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>'+title+'</title><style>body{font-family:Arial,sans-serif;color:#172b45;padding:24px}header{text-align:center;border-bottom:2px solid #174b80;padding-bottom:14px;margin-bottom:18px}h1{font-size:22px;margin:4px}header p{margin:5px;font-size:12px}section{margin:14px 0;break-inside:avoid}h2{font-size:15px;background:#eaf1f8;padding:8px;border-left:4px solid #174b80}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #aebdce;padding:8px;text-align:left}th{background:#f1f5f9}@page{size:A4;margin:14mm}@media print{body{padding:0}}</style></head><body><header><h1>Government Barishal College</h1><p>Department of Soil Science</p><h2>'+escHtml(y)+' — Weekly Class Routine</h2></header>'+body+'<script>window.onload=()=>setTimeout(()=>window.print(),250);window.onafterprint=()=>window.close();<\/script></body></html>');
 w.document.close();
}
$("routineDownload").onclick=downloadRoutinePDF;$("ry").onchange=loadRoutine;
async function saveRou(msg){try{await setDoc(doc(db,"routines",RY),{rows:RR,updatedAt:serverTimestamp()});await logAdminActivity("Routine updated",RY+" · "+msg);toast(msg);okTick()}catch(x){toast(err(x))}}
async function adminRou(y){const ticket=beginAdminView("routine");RY=y||RY;let readError="";try{const d=await getDoc(doc(db,"routines",RY));RR=d.exists()?(d.data().rows||[]):[]}catch(e){RR=[];readError=err(e)}if(!isCurrentAdminView("routine",ticket))return;drawRou();if(readError)$("alist").insertAdjacentHTML("afterbegin",'<div class="empty">Could not load routine: '+esc(readError)+'</div>')}
function drawRou(){const D=["Saturday","Sunday","Monday","Tuesday","Wednesday","Thursday","Friday"];
 $("alist").innerHTML='<div class="card"><h3>Class routine</h3><select id="rry">'+YR.map(v=>"<option"+(v==RY?" selected":"")+">"+v+"</option>").join("")+'</select><select id="rd">'+D.map(v=>"<option>"+v+"</option>").join("")+'</select><input id="rt" maxlength="30" placeholder="Time, e.g. 9:00 - 10:00"><input id="rs" maxlength="80" placeholder="Subject"><input id="rth" maxlength="60" placeholder="Teacher"><input id="rr" maxlength="30" placeholder="Room"><div class="acts"><button class="btn pri" data-act="radd">Add class</button><button class="btn" data-act="rsave">Save routine</button></div></div>'+RR.map((r,i)=>'<div class="card"><b>'+esc(r.day)+" · "+esc(r.time)+"</b><div>"+esc(r.subject)+'</div><div class="meta">'+esc([r.teacher,r.room].filter(Boolean).join(" · "))+'</div><div class="acts"><button class="btn" data-act="redit" data-i="'+i+'">Edit</button><button class="btn" data-act="rdel" data-i="'+i+'">Delete</button></div></div>').join("");if($("rd"))$("rd").value=RD}
$("alist").onchange=e=>{if(e.target.id=="rry")adminRou(e.target.value)};
let EXAMS=[];
async function adminExamRoutine(){
 const ticket=beginAdminView("examRoutine");$("alist").innerHTML='<div class="empty">Loading exam routines…</div>';
 try{const snap=await getDocs(collection(db,"examRoutines"));if(!isCurrentAdminView("examRoutine",ticket))return;
  const today=homeIsoDay(new Date());EXAMS=snap.docs.map(d=>Object.assign({id:d.id},d.data()));
  // Keep historical exam routines; never delete academic records automatically.
  drawExamRoutine();
 }catch(e){if(isCurrentAdminView("examRoutine",ticket))$("alist").innerHTML='<div class="empty">Could not load exam routines: '+esc(err(e))+'</div>'}
}
function drawExamRoutine(){
 $("alist").innerHTML='<div class="card"><h3>New exam routine</h3><label>Exam name / title</label><input id="ertitle" maxlength="120" placeholder="e.g. 1st Year Final Examination"><label>Start date</label><input id="erstart" type="date"><label>Last exam date</label><input id="erend" type="date"><label>Routine details</label><textarea id="erdetails" maxlength="5000" placeholder="Enter subject, date, time and room details"></textarea><div class="acts"><button class="btn pri" data-act="eradd">Save exam routine</button></div></div>'+EXAMS.slice().sort((a,b)=>String(a.startDate).localeCompare(String(b.startDate))).map(x=>'<div class="card"><h3>'+esc(x.title)+'</h3><div class="meta">'+homeNiceDate(x.startDate)+' – '+homeNiceDate(x.endDate)+'</div><p>'+esc(x.details||"")+'</p><div class="acts"><button class="btn" data-act="erdel" data-id="'+esc(x.id)+'">Delete</button></div></div>').join("")}
async function adminCollegeOff(){
 const ticket=beginAdminView("collegeOff");$("alist").innerHTML='<div class="empty">'+(LG==="bn"?"কলেজ বন্ধের সময় লোড হচ্ছে…":"Loading college off time…")+'</div>';let v={};
 try{const d=await getDoc(doc(db,"settings","collegeOff"));if(d.exists())v=d.data()}catch(e){if(!isCurrentAdminView("collegeOff",ticket))return;$("alist").innerHTML='<div class="empty">'+(LG==="bn"?"কলেজ বন্ধের সময় লোড করা যায়নি: ":"Could not load college off time: ")+esc(err(e))+'</div>';return}
 if(!isCurrentAdminView("collegeOff",ticket))return;
 $("alist").innerHTML='<div class="card"><h3>'+(LG==="bn"?"কলেজ বন্ধের সময়":"College Off Time")+'</h3><p class="meta">'+(LG==="bn"?"কলেজ বন্ধের শুরুর তারিখ এবং পুনরায় খোলার তারিখ নির্ধারণ করুন। পুনরায় খোলার তারিখটি বন্ধের সময়ের অন্তর্ভুক্ত নয়। শুক্রবার ও শনিবার সাপ্তাহিক ছুটি হিসেবে স্বয়ংক্রিয়ভাবে গণ্য হয়।":"Set the first closed date and the date college reopens. The reopening date is not included in the closure. Friday and Saturday are automatically weekly holidays.")+'</p><label>'+(LG==="bn"?"বন্ধ শুরুর তারিখ":"Closure start date")+'</label><input id="offfrom" type="date" value="'+esc(v.closedFrom||"")+'"><label>'+(LG==="bn"?"কলেজ পুনরায় খোলার তারিখ":"College reopening date")+'</label><input id="offopen" type="date" value="'+esc(v.openOn||"")+'"><div class="acts"><button class="btn pri" data-act="offsave">'+(LG==="bn"?"তারিখ সংরক্ষণ":"Save dates")+'</button><button class="btn" data-act="offclear">'+(LG==="bn"?"তারিখ মুছুন":"Clear dates")+'</button></div></div>';
}
$("aexam").onclick=adminExamRoutine;
$("aoff").onclick=adminCollegeOff;

// Routine and Announcement are handled by the capture listener below.

function newBadge(){const b=$("nb");if(!b)return;const n=LAST?PUB.filter(p=>p.category!="Resource"&&secs(p)*1000>LAST).length:0;b.hidden=!n;b.textContent=n>9?"9+":n}
const saveLast=()=>{try{localStorage.setItem("bgc-last",Date.now())}catch(e){}};
addEventListener("pagehide",saveLast);document.addEventListener("visibilitychange",()=>{if(document.hidden)saveLast()});if(!LAST)saveLast();
{const a=document.querySelector('.tabbar a[href="#/notices"]');if(a)a.addEventListener("click",()=>{if($("nb"))$("nb").hidden=true})}

function setFS(v){FS=Math.max(.85,Math.min(1.4,v));document.documentElement.style.setProperty("--fs",FS);try{localStorage.setItem("bgc-fs",FS)}catch(e){}}
$("fsm").onclick=()=>setFS(FS-.1);$("fsp").onclick=()=>setFS(FS+.1);setFS(FS);


{const n=$("nd");let y0=null;
 n.addEventListener("touchstart",e=>{y0=n.scrollTop<=0?e.touches[0].clientY:null},{passive:true});
 n.addEventListener("touchmove",e=>{if(y0==null||innerWidth>760)return;const dy=e.touches[0].clientY-y0;if(dy>0)n.style.transform="translateY("+dy+"px)"},{passive:true});
 n.addEventListener("touchend",e=>{if(y0==null)return;const dy=e.changedTouches[0].clientY-y0;n.style.transform="";if(dy>110&&innerWidth<=760)n.close();y0=null})}
{const O=["All","Notice","Assignment","Exam","Saved","Done"],ls=$("list");let x0=0,y1=0;
 ls.addEventListener("touchstart",e=>{x0=e.touches[0].clientX;y1=e.touches[0].clientY},{passive:true});
 ls.addEventListener("touchend",e=>{const dx=e.changedTouches[0].clientX-x0,dy=e.changedTouches[0].clientY-y1;if(Math.abs(dx)<70||Math.abs(dy)>45)return;
  const i=O.indexOf(cat),j=Math.max(0,Math.min(O.length-1,i+(dx<0?1:-1)));if(j!=i){const b=[].find.call($("chips").children,c=>c.dataset.c==O[j]);if(b)b.click()}})}
{const sb=document.createElement("div");sb.id="soilbar";sb.innerHTML='<i class="sf"></i><span class="sp">'+shp("sprout")+"</span>";B.appendChild(sb);
 const sf=sb.querySelector(".sf"),sp=sb.querySelector(".sp");let tk=false;
 const up=()=>{const h=document.documentElement,m=h.scrollHeight-h.clientHeight,p=m>0?h.scrollTop/m:0;pg.style.transform="scaleX("+p+")";tp.classList.toggle("show",h.scrollTop>500);sf.style.transform="scaleY("+p+")";sp.style.transform="translateY("+(p*(innerHeight-60))+"px) scale("+(.7+p*.8)+")";tk=false};
 addEventListener("scroll",()=>{if(!tk){tk=true;requestAnimationFrame(up)}},{passive:true});up()}

// ---- pages: #/students  #/library  #/routine ----
let lastPG="";
function route(){
 // Always clear the drawer and backdrop before switching page layouts, especially the standalone Notices view.
 menu(false);
 const hash=location.hash.split("?")[0],noticeMatch=hash.match(/^#notice=(.+)$/);
 if(noticeMatch){
  const nid=decodeURIComponent(noticeMatch[1]);PG="not";
  B.classList.remove("pg","pg-st","pg-lib","pg-rou","pg-not");B.classList.add("pg","pg-not");
  document.querySelectorAll(".tabbar [data-tab]").forEach(el=>el.classList.toggle("on",el.dataset.tab==="notices"));
  if(PUB.some(p=>p.id===nid)){DEEP=true;openNotice(nid)}
  else if(AUTH_READY){DEEP=false;$("list").innerHTML='<div class="empty">Loading notice details…</div>';loadPub()}
  else $("list").innerHTML='<div class="empty">Loading notice details…</div>';
  if(PG!==lastPG){lastPG=PG;scrollTo(0,0)}
  return;
 }
 if($("nd").open)$("nd").close();
 const m={"#/students":"st","#/routine":"rou","#/notices":"not"};PG=m[hash]||"";
 B.classList.remove("pg","pg-st","pg-lib","pg-rou","pg-not");if(PG)B.classList.add("pg","pg-"+PG);
 document.querySelectorAll(".tabbar [data-tab]").forEach(el=>{const k=el.dataset.tab;el.classList.toggle("on",k===(PG==="st"?"students":PG==="not"?"notices":PG==="rou"?"routine":"home"))});
 if(PG==="st"){if(AUTH_READY)finishNativeSplashAfter(loadDir());else $("dir").innerHTML='<div class="empty">Checking login and loading students…</div>'}
 if(PG==="not"){cat="All";$("q").value="";$("sub").value="";fillSubj();render();if(AUTH_READY)loadPub();else $("list").innerHTML='<div class="empty">Loading notices…</div>'}
 if(PG==="rou"){const y=$("ry");if(prof&&prof.year&&!y.dataset.set){y.value=prof.year;y.dataset.set="1"}if(AUTH_READY)finishNativeSplashAfter(loadRoutine());else $("rl").innerHTML='<div class="empty" style="grid-column:1/-1">Loading class routine…</div>'}
 if(!PG&&AUTH_READY)loadPub();
 if(PG!==lastPG){lastPG=PG;scrollTo(0,0)}
}
// Android WebView touch recovery: allow the native click first; synthesize a
// single fallback only when WebView fails to dispatch that click.
let nativePendingTap=null,nativePendingTimer=0;
const nativeTapSelector='button,a,[role="button"],.btn,.ct,.tabbar a,nav>a';
document.addEventListener("pointerup",e=>{
 if(!window.Capacitor?.isNativePlatform?.()||e.pointerType!=="touch")return;
 const target=e.target?.closest?.(nativeTapSelector);
 if(!target||target.disabled||target.getAttribute("aria-disabled")==="true")return;
 const pending={target};nativePendingTap=pending;clearTimeout(nativePendingTimer);
 nativePendingTimer=setTimeout(()=>{
  if(nativePendingTap!==pending)return;nativePendingTap=null;
  if(target.isConnected&&!target.disabled&&target.getAttribute("aria-disabled")!=="true")target.click();
 },220);
},true);
document.addEventListener("click",e=>{
 if(window.Capacitor?.isNativePlatform?.()&&e.isTrusted&&nativePendingTap&&
    e.target?.closest?.(nativeTapSelector)===nativePendingTap.target){
  clearTimeout(nativePendingTimer);nativePendingTap=null;
 }
 const a=e.target.closest('a[href^="#/"],.tabbar a[href="#top"]');if(!a)return;
 const target=a.getAttribute("href");if(!target)return;e.preventDefault();
 if(a.closest("nav"))menu(false);
 if(target==="#top"){if(location.hash)location.hash="";else route();scrollTo(0,0)}
 else if(location.hash!==target)location.hash=target;else route();
},true);
addEventListener("hashchange",route);addEventListener("popstate",route);
route();
// Keep the native Android launch splash visible until loadPub() completes its first render.
// Do not hide it here: eager hiding exposed a blank WebView while startup was still running.

// Android hardware Back: close the current overlay first, then return through app pages.
let nativeBackInstalled=false;
async function installNativeBack(){
 if(nativeBackInstalled||!window.Capacitor?.isNativePlatform?.())return;
 nativeBackInstalled=true;
 try{
  const {App}=await import("@capacitor/app");
  await App.addListener("backButton",async({canGoBack})=>{
   if($("nav")?.classList.contains("open")){menu(false);return}
   const dialogs=[...document.querySelectorAll("dialog[open]")];
   if(dialogs.length){
    const d=dialogs[dialogs.length-1];
    if(d.id==="nd"&&location.hash.startsWith("#notice=")){history.back();return}
    if(d.id==="prd"&&PROFILE_DIRTY&&!confirm(LG==="bn"?"সেভ না করা পরিবর্তন বাতিল করবেন?":"Discard unsaved changes?"))return;
    if(d.id==="post"){
     const f=$("pf");
     if((f.elements.title.value.trim()||f.elements.description.value.trim())&&!confirm(LG==="bn"?"অসম্পূর্ণ পোস্টটি বাদ দেবেন?":"Discard this unfinished post?"))return;
    }
    d.close();return;
   }
   if(location.hash&&history.length>1){history.back();return}
   if(canGoBack){history.back();return}
   await App.exitApp();
  });
 }catch(e){console.warn("Native back handling unavailable",e)}
}
installNativeBack();


// ================= comments, reactions, views, today, lightbox =================
const RXT=[["like","thumb","Like"]];
let notificationUnsub=null, notificationRows=[];
async function dispatchPushNotification(notificationId){
 try{if(!me||!notificationId)return;const idToken=await me.getIdToken();await fetch("https://bgc-push-api.saidur-r-saimoon.workers.dev/send",{method:"POST",mode:"no-cors",headers:{"Content-Type":"text/plain;charset=UTF-8"},body:JSON.stringify({idToken,notificationId})})}catch(e){console.warn("Push dispatch failed",e)}
}
async function createAppNotification({recipientUid,type,noticeId="",noticeTitle="",text="",targetType="",targetId=""}){
 if(!me||!recipientUid||recipientUid===me.uid)return null;
 try{
  const ref=doc(collection(db,"notifications"));
  await setDoc(ref,{recipientUid,actorUid:me.uid,actorName:(prof&&prof.name)||me.displayName||me.email||"GBC Soil Science",noticeId:String(noticeId||""),noticeTitle:String(noticeTitle||"").slice(0,150),type,text:String(text||"").slice(0,500),targetType:String(targetType||""),targetId:String(targetId||""),createdAt:serverTimestamp(),read:false});
  dispatchPushNotification(ref.id);return ref.id;
 }catch(e){console.warn("Notification could not be saved",type,e);return null}
}
async function notifyAdmins(type,details={}){
 if(!me)return;
 try{const admins=await getDocs(collection(db,"admins"));await Promise.all(admins.docs.map(d=>createAppNotification({recipientUid:d.id,type,noticeId:details.noticeId||"",noticeTitle:details.noticeTitle||"",text:details.text||"",targetType:details.targetType||"",targetId:details.targetId||""})))}catch(e){console.warn("Admin notification dispatch failed",e)}
}
async function notifyStudent(uid,type,details={}){
 return createAppNotification({recipientUid:uid,type,noticeId:details.noticeId||"",noticeTitle:details.noticeTitle||"",text:details.text||"",targetType:details.targetType||"student",targetId:details.targetId||uid});
}
async function notifyPublishedNotice(p){
 if(!adm||!me||!p?.id||p.category!=="Notice")return;
 try{
  const snap=await getDocs(collection(db,"publicProfiles")),ids=snap.docs.map(d=>d.id).filter(uid=>uid!==me.uid);
  for(let i=0;i<ids.length;i+=25)await Promise.all(ids.slice(i,i+25).map(uid=>createAppNotification({recipientUid:uid,type:"notice_published",noticeId:p.id,noticeTitle:p.title||"New notice",text:"A new notice has been published.",targetType:"notice",targetId:p.id})));
 }catch(e){console.warn("Published notice notifications failed",e)}
}
async function writeNoticeNotification(p,type,detail){
 if(!me||!prof||!p||!p.authorUid||p.authorUid===me.uid)return;
 const words={like:"liked your post",comment:"commented on your post",save:"saved your post"};
 return createAppNotification({recipientUid:p.authorUid,noticeId:p.id,noticeTitle:p.title||"Post",type,text:type==="comment"?String(detail?.text||words.comment):words[type]||"New activity",targetType:type==="comment"?"comment":"post",targetId:type==="comment"?(detail?.id||p.id):p.id});
}
let notificationSelectMode=false,selectedNotificationIds=new Set(),notificationHoldTimer=null,suppressNotificationClickUntil=0;
function notificationsEnabled(){try{return localStorage.getItem("gbc-notifications-enabled")!=="0"&&localStorage.getItem("gbc-inapp-notifications")!=="0"}catch(e){return true}}
async function setNotificationsEnabled(enabled){
 const value=!!enabled;try{localStorage.setItem("gbc-notifications-enabled",value?"1":"0");localStorage.setItem("gbc-inapp-notifications",value?"1":"0")}catch(e){}
 if(me)try{await setDoc(doc(db,"userSettings",me.uid),{language:LG,notificationsEnabled:value,updatedAt:serverTimestamp()},{merge:true})}catch(e){console.warn("Notification preference sync failed",e)}
 if(value){if(window.Capacitor?.isNativePlatform?.())setupNativePush(me);else if(me&&"Notification" in window&&Notification.permission==="granted")setupWebPush(me,false)}
 else await disablePushNotifications(me);
 drawNotifications();if(typeof updateNoticeAlertUI==="function")updateNoticeAlertUI();if(typeof updateSettingsLabels==="function")updateSettingsLabels();
}
async function disablePushNotifications(u){
 try{const token=localStorage.getItem("gbc-native-push-token");if(u&&token){const ref=doc(db,"pushTokens",u.uid),snap=await getDoc(ref),tokens=snap.exists()&&Array.isArray(snap.data().tokens)?snap.data().tokens:[];await setDoc(ref,{tokens:tokens.filter(x=>x!==token),platform:"android",updatedAt:serverTimestamp()},{merge:true})}}catch(e){console.warn("Native push token removal failed",e)}
 try{if(nativePushPlugin)await nativePushPlugin.unregister()}catch(e){}
 await disableWebPush(u);
}
function notificationMessage(n){
 const actor=n.actorName||(LG==="bn"?"কেউ একজন":"Someone"),bn=LG==="bn";
 const messages={like:bn?actor+" তোমার পোস্টে Like দিয়েছে":actor+" liked your post",comment:bn?actor+" তোমার পোস্টে Comment করেছে":actor+" commented on your post",save:bn?actor+" তোমার পোস্ট Save করেছে":actor+" saved your post",notice_published:bn?"নতুন নোটিশ প্রকাশিত হয়েছে":"A new notice has been published",post_approved:bn?"তোমার পোস্ট অনুমোদিত হয়েছে":"Your post was approved",post_rejected:bn?"তোমার পোস্ট Reject করা হয়েছে":"Your post was rejected",account_approved:bn?"তোমার অ্যাকাউন্ট অনুমোদিত হয়েছে":"Your account was approved",account_rejected:bn?"তোমার অ্যাকাউন্ট অনুমোদিত হয়নি":"Your account was not approved",student_registered:bn?actor+" নতুন Student Registration করেছে":actor+" submitted a new student registration",post_pending:bn?actor+" একটি Post Approval-এর জন্য পাঠিয়েছে":actor+" submitted a post for approval"};
 return messages[n.type]||String(n.text||(bn?"নতুন আপডেট":"New update"));
}
async function markNotificationsSeen(types){
 const unread=notificationRows.filter(n=>!n.read&&(!types||types.includes(n.type)));
 if(!unread.length)return;
 await Promise.all(unread.map(n=>updateDoc(doc(db,"notifications",n.id),{read:true}).catch(e=>console.warn("Could not mark notification read",e))));
 const ids=new Set(unread.map(n=>n.id));notificationRows=notificationRows.map(n=>ids.has(n.id)?Object.assign({},n,{read:true}):n);drawNotifications();
}
function resetNotificationSelection(){notificationSelectMode=false;selectedNotificationIds.clear();drawNotifications()}
function drawNotifications(){
 const box=$("notificationsList"),badge=$("notificationBadge"),toggle=$("notificationMasterToggle"),readAll=$("notificationsReadAll"),tools=$("notificationSelectTools"),count=$("notificationSelectedCount"),selectAll=$("notificationSelectAll"),del=$("notificationDeleteSelected"),cancel=$("notificationCancelSelect");if(!box||!badge)return;
 const enabled=notificationsEnabled(),unread=notificationRows.filter(n=>!n.read).length;
 badge.hidden=!enabled||!unread;badge.textContent=unread>9?"9+":String(unread);const menuBadge=$("menuNotificationBadge");if(menuBadge){if(adm)refreshAdminPendingBadge();else{menuBadge.hidden=!enabled||!unread;menuBadge.textContent=unread>9?"9+":String(unread)}}
 if(toggle)toggle.textContent=enabled?(LG==="bn"?"সব নোটিফিকেশন বন্ধ করুন":"Turn off all notifications"):(LG==="bn"?"সব নোটিফিকেশন চালু করুন":"Turn on all notifications");
 if(readAll)readAll.hidden=!enabled||!unread;
 if(tools)tools.hidden=!enabled||!notificationSelectMode;
 if(count)count.textContent=LG==="bn"?selectedNotificationIds.size+"টি নির্বাচিত":selectedNotificationIds.size+" selected";
 if(selectAll)selectAll.textContent=selectedNotificationIds.size===notificationRows.length?(LG==="bn"?"সব বাতিল":"Deselect all"):(LG==="bn"?"সব সিলেক্ট":"Select all");
 if(del){del.disabled=!selectedNotificationIds.size;del.textContent=LG==="bn"?"ডিলিট ("+selectedNotificationIds.size+")":"Delete ("+selectedNotificationIds.size+")"}
 if(cancel)cancel.textContent=LG==="bn"?"বাতিল":"Cancel";
 box.innerHTML=!enabled?'<div class="empty">'+(LG==="bn"?"এই ডিভাইসে নোটিফিকেশন বন্ধ আছে। আপডেট দেখতে চালু করুন।":"Notifications are turned off on this device. Turn them on to view updates.")+'</div>':(notificationRows.length?notificationRows.map(n=>{const selected=selectedNotificationIds.has(n.id);return '<button class="notification-item'+(n.read?"":" unread")+(selected?" selected":"")+'" type="button" data-notification-id="'+esc(n.id)+'" data-notice-id="'+esc(n.noticeId||"")+'">'+(notificationSelectMode?'<span class="notification-select-mark">'+(selected?"✓":"")+'</span>':'')+'<span class="notification-icon">'+ico(n.type==="like"||n.type==="save"?"heart":n.type==="notice_published"?"news":n.type==="account_approved"||n.type==="account_rejected"||n.type==="student_registered"?"users":"bell")+'</span><span class="notification-copy"><b>'+esc(notificationMessage(n))+'<small>'+esc(n.noticeTitle||"")+' · '+esc(n.createdAt&&n.createdAt.toDate?n.createdAt.toDate().toLocaleString():"Just now")+'</small></span>'+(n.read?"":'<i class="notification-dot"></i>')+'</button>'}).join(""):'<div class="empty">'+(LG==="bn"?"এখনো কোনো নোটিফিকেশন নেই।":"No notifications yet.")+'</div>');
}
$("notificationMasterToggle").onclick=()=>{const turnOff=notificationsEnabled();setNotificationsEnabled(!turnOff);if(turnOff)localStorage.removeItem("gbc-notice-alerts")};
$("notificationsReadAll").onclick=async()=>{const unread=notificationRows.filter(n=>!n.read);await Promise.all(unread.map(n=>updateDoc(doc(db,"notifications",n.id),{read:true}).catch(()=>{})));notificationRows=notificationRows.map(n=>Object.assign({},n,{read:true}));drawNotifications()};
$("notificationSelectAll").onclick=()=>{if(selectedNotificationIds.size===notificationRows.length)selectedNotificationIds.clear();else notificationRows.forEach(n=>selectedNotificationIds.add(n.id));drawNotifications()};
$("notificationCancelSelect").onclick=()=>resetNotificationSelection();
$("notificationDeleteSelected").onclick=async()=>{const ids=Array.from(selectedNotificationIds);if(!ids.length)return;if(!confirm(LG==="bn"?ids.length+"টি নোটিফিকেশন ডিলিট করবেন?":"Delete "+ids.length+" selected notifications?"))return;const btn=$("notificationDeleteSelected");btn.disabled=true;try{await Promise.all(ids.map(id=>deleteDoc(doc(db,"notifications",id))));notificationRows=notificationRows.filter(n=>!selectedNotificationIds.has(n.id));selectedNotificationIds.clear();notificationSelectMode=false;drawNotifications();toast(LG==="bn"?"নির্বাচিত নোটিফিকেশন ডিলিট হয়েছে":"Selected notifications deleted")}catch(e){toast(err(e));drawNotifications()}};
async function openNotificationFromPush(id){
 if(!AUTH_READY){setTimeout(()=>openNotificationFromPush(id),1200);return}
 if(!me)return;
 $("notificationsDialog")?.showModal();
 if(!id)return;
 try{
  const snap=await getDoc(doc(db,"notifications",id));
  if(!snap.exists()||snap.data().recipientUid!==me.uid)return;
  if(!notificationRows.some(n=>n.id===id)){notificationRows.unshift(Object.assign({id},snap.data()));drawNotifications()}
  setTimeout(()=>{const el=document.querySelector('[data-notification-id="'+CSS.escape(id)+'"]');if(el)el.click()},180);
 }catch(e){console.warn("Could not open pushed notification",e)}
}
function watchNotifications(){
 if(notificationUnsub){notificationUnsub();notificationUnsub=null}notificationRows=[];drawNotifications();if(!me)return;
 notificationUnsub=onSnapshot(query(collection(db,"notifications"),where("recipientUid","==",me.uid)),snap=>{notificationRows=snap.docs.map(d=>Object.assign({id:d.id},d.data())).sort((a,b)=>((b.createdAt&&b.createdAt.seconds)||0)-((a.createdAt&&a.createdAt.seconds)||0)).slice(0,60);drawNotifications();if(adm&&ADMIN_VIEW==="posts")drawAdmin();else if(adm&&ADMIN_VIEW==="students")$("astu").click()},e=>console.warn("Notification listener",e));
}
$("notificationsOpen").onclick=()=>{if(!me){toast("Log in to view notifications.");return}$("notificationsDialog").showModal();drawNotifications();markNotificationsSeen()};
$("notificationsList").addEventListener("pointerdown",e=>{const b=e.target.closest("[data-notification-id]");if(!b)return;clearTimeout(notificationHoldTimer);notificationHoldTimer=setTimeout(()=>{notificationSelectMode=true;selectedNotificationIds.add(b.dataset.notificationId);suppressNotificationClickUntil=Date.now()+700;drawNotifications()},520)});
$("notificationsList").addEventListener("pointerup",()=>clearTimeout(notificationHoldTimer));
$("notificationsList").addEventListener("pointerleave",()=>clearTimeout(notificationHoldTimer));
$("notificationsList").addEventListener("pointercancel",()=>clearTimeout(notificationHoldTimer));
$("notificationsList").addEventListener("click",async e=>{
 const b=e.target.closest("[data-notification-id]");if(!b)return;
 if(Date.now()<suppressNotificationClickUntil){e.preventDefault();return}
 const n=notificationRows.find(x=>x.id===b.dataset.notificationId);if(!n)return;
 if(notificationSelectMode){if(selectedNotificationIds.has(n.id))selectedNotificationIds.delete(n.id);else selectedNotificationIds.add(n.id);drawNotifications();return}
 if(!n.read){try{await updateDoc(doc(db,"notifications",n.id),{read:true})}catch(e){}}
 $("notificationsDialog").close();
 if(n.type==="student_registered"||n.type==="post_pending"){
  if(adm){$("ap").showModal();if(n.type==="student_registered"){$("astu").click();setTimeout(()=>document.querySelector('[data-student-id="'+CSS.escape(n.targetId||"")+'"]')?.scrollIntoView({behavior:"smooth",block:"center"}),250)}else{$("aposts").click();setTimeout(()=>{const target=document.querySelector('[data-id="'+CSS.escape(n.targetId||n.noticeId||"")+'"]');target?.scrollIntoView({behavior:"smooth",block:"center"})},250)}}
  return;
 }
 if(n.type==="account_approved"||n.type==="account_rejected"){if(n.type==="account_approved")$("prof").showModal();return}
 if(n.type==="post_approved"||n.type==="post_rejected"){$("mine").showModal();loadMine();setTimeout(()=>document.querySelector('[data-mine-id="'+CSS.escape(n.noticeId||"") +'"]')?.scrollIntoView({behavior:"smooth",block:"center"}),250);return}
 if(n.noticeId){location.hash="#/notices";setTimeout(()=>{const p=PUB.find(x=>x.id===n.noticeId);if(p)openNotice(p.id)},180)}
});

function cmErr(m){const e=$("cmerr");if(e)e.textContent=m}
async function loadX(p){const box=$("cm");if(!box)return;
 if(!(me&&me.emailVerified&&(prof||adm))){box.innerHTML='<div class="meta">'+ico("lock")+T("Log in as an approved student to see reactions and comments.")+"</div>";return}
 try{const r=await Promise.all([getDocs(collection(db,"notices",p.id,"reactions")),getDocs(collection(db,"notices",p.id,"comments"))]);
  if(CURN!==p.id)return;RX={};MYRX="";r[0].docs.forEach(d=>{const t=d.data().type;if(t==="like"){RX.like=(RX.like||0)+1;if(d.id==me.uid)MYRX="like"}});
  CM=r[1].docs.map(d=>Object.assign({id:d.id},d.data())).sort((a,b)=>secs(a)-secs(b));drawX()}
 catch(e){box.innerHTML='<div class="meta">'+esc(err(e))+"</div>"}}
function drawX(){const box=$("cm");if(!box||!me)return;const keep=$("cmt")?$("cmt").value:"";
 const top=CM.filter(c=>!c.parentId),rep=id=>CM.filter(c=>c.parentId==id),
 when=c=>new Date(secs(c)*1000).toLocaleString([],{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}),
 one=(c,d)=>'<div class="cmt'+(d?" rp":"")+'"><div class="cm-h"><b>'+esc(c.authorName)+"</b><small>"+esc(when(c))+'</small></div><div class="cm-t'+(bn(c.text)?" bn":"")+'">'+esc(c.text)+'</div><div class="acts"><button class="au" data-reply="'+esc(c.parentId||c.id)+'" data-rn="'+esc(c.authorName)+'">'+ico("chat")+T("Reply")+"</button>"+((adm||c.authorUid==me.uid)?'<button class="au" data-cdel="'+esc(c.id)+'">'+ico("x")+T("Delete")+"</button>":"")+"</div></div>";
 box.innerHTML='<div class="rxrow">'+RXT.map(r=>'<button class="rx'+(MYRX==r[0]?" on":"")+'" data-rx="'+r[0]+'">'+ico(r[1])+(MYRX===r[0]?(LG==="bn"?"আনলাইক":"Unlike"):T(r[2]))+" <b>"+(RX[r[0]]||0)+"</b></button>").join("")+'</div><h3 class="cmh">'+T("Comments")+" ("+CM.length+")</h3>"
 +(top.length?top.map(c=>one(c,false)+rep(c.id).map(r=>one(r,true)).join("")).join(""):'<div class="meta">'+T("No comments yet.")+"</div>")
 +'<div class="cmw"><div id="rpl" class="meta">'+(REPLY?T("Replying to")+" <b>"+esc(REPLY.name)+'</b> <button class="au" data-rcancel="1">'+ico("x")+"</button>":"")+'</div><textarea id="cmt" maxlength="500" placeholder="'+esc(T("Write a comment…"))+'"></textarea><div class="meta" id="cmerr"></div><button class="btn pri" id="cmsend" type="button">'+ico("msg")+T("Send")+"</button></div>";
 if(keep)$("cmt").value=keep}
async function react(t){if(!me||!CURN)return;
 try{if(MYRX==t){await deleteDoc(doc(db,"notices",CURN,"reactions",me.uid));RX[t]=Math.max(0,(RX[t]||1)-1);MYRX=""}
  else{await setDoc(doc(db,"notices",CURN,"reactions",me.uid),{type:t,at:serverTimestamp()});if(t==="like"){const p=PUB.find(x=>x.id===CURN);writeNoticeNotification(p,"like",{})}if(MYRX)RX[MYRX]=Math.max(0,(RX[MYRX]||1)-1);RX[t]=(RX[t]||0)+1;MYRX=t}drawX()}
 catch(x){cmErr(err(x))}}
async function sendCm(){const el=$("cmt"),t=el?el.value.trim():"";if(!t||!CURN)return;if(!prof){cmErr("Your profile could not be loaded.");return}
 try{const d={text:((REPLY?"@"+REPLY.name+" ":"")+t).slice(0,500),authorUid:me.uid,authorName:prof.name,parentId:REPLY?REPLY.id:"",createdAt:serverTimestamp()};
  const r=await addDoc(collection(db,"notices",CURN,"comments"),d);
  const notice=PUB.find(x=>x.id===CURN);writeNoticeNotification(notice,"comment",{id:r.id,text:t});
  CM.push(Object.assign({id:r.id},d,{createdAt:{seconds:Math.floor(Date.now()/1000)}}));REPLY=null;$("cmt").value="";drawX()}
 catch(x){cmErr(err(x))}}
async function delCm(id){if(!confirm(T("Delete this comment? This cannot be undone.")))return;
 try{const ids=[id].concat(CM.filter(c=>c.parentId==id).map(c=>c.id));await Promise.all(ids.map(i=>deleteDoc(doc(db,"notices",CURN,"comments",i))));CM=CM.filter(c=>ids.indexOf(c.id)<0);drawX()}
 catch(x){cmErr(err(x))}}
function viewTrack(p){if(!(me&&me.emailVerified&&(prof||adm)))return;
 if(adm)getDocs(collection(db,"notices",p.id,"views")).then(s=>{const e=$("vw");if(e)e.innerHTML=ico("users")+T("Viewed by")+" "+s.size}).catch(()=>{});
 if(SEEN.indexOf(p.id)>-1)return;SEEN.push(p.id);try{localStorage.setItem("bgc-seen",JSON.stringify(SEEN.slice(-300)))}catch(e){}
 setDoc(doc(db,"notices",p.id,"views",me.uid),{at:serverTimestamp()}).catch(()=>{})}
function lightbox(src){const d=document.createElement("dialog");d.id="lb";d.innerHTML='<img src="'+esc(src)+'" alt=""><button type="button" aria-label="Close">'+ico("x")+"</button>";
 d.addEventListener("click",()=>d.close());d.addEventListener("close",()=>d.remove());B.appendChild(d);d.showModal()}
function homeIsoDay(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
function homeAddIsoDays(s,n){const d=new Date(s+"T12:00:00");d.setDate(d.getDate()+n);return homeIsoDay(d)}
function homeNiceDate(s){if(!s)return"";return new Date(s+"T12:00:00").toLocaleDateString(LG==="bn"?"bn-BD":"en-GB",{day:"numeric",month:"short",year:"numeric"})}
let HOME_LOAD=0;
async function loadToday(){
 const w=$("todayw"),el=$("today"),examEl=$("examRoutineHome");if(!w||!el)return;
 const ticket=++HOME_LOAD,now=new Date(),today=homeIsoDay(now),day=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][now.getDay()],years=["1st Year","2nd Year","3rd Year","4th Year","Masters"];
 const cachedOff=cacheGet("college-off")||{},cachedGroups=years.map(y=>({year:y,rows:cacheGet("routine-"+y)||[]}));
 const paintClasses=(off,groups)=>{
  const manual=!!(off&&/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(off.closedFrom||"")&&/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(off.openOn||"")&&today>=off.closedFrom&&today<off.openOn),closed=manual||now.getDay()===5||now.getDay()===6;
  const detail=manual?(LG==="bn"?homeNiceDate(off.closedFrom)+" থেকে "+homeNiceDate(off.openOn)+" পর্যন্ত কলেজ বন্ধ থাকবে।":"The college will remain closed from "+homeNiceDate(off.closedFrom)+" to "+homeNiceDate(off.openOn)+"."):(LG==="bn"?"সাপ্তাহিক ছুটি।":"Weekly holiday.");
  HOME_OFF_STATUS=closed?{title:LG==="bn"?"কলেজ বন্ধ":"College Closed",detail}:null;
  HOME_CLASSES=closed?[]:groups.map(g=>({year:g.year,rows:g.rows.filter(r=>r&&r.day===day).sort((x,y)=>String(x.time||"").localeCompare(String(y.time||"")))})).filter(g=>g.rows.length);
  renderDashboard();
  el.innerHTML='<div class="row"><b>'+ico("clock")+T("Today\'s classes")+" · "+T(day)+" · "+esc(homeNiceDate(today))+'</b></div>'+(closed?'<div class="college-off-banner"><b>'+esc(HOME_OFF_STATUS.title)+'</b><span>'+esc(detail)+'</span></div>':(HOME_CLASSES.length?HOME_CLASSES.map(g=>'<div class="today-year"><b>'+esc(g.year)+'</b>'+g.rows.map(r=>'<div class="rrow"><span class="rt">'+esc(r.time||"")+'</span><span><b>'+esc(r.subject||"")+'</b><small>'+esc([r.teacher,r.room].filter(Boolean).join(" · "))+'</small></span></div>').join("")+'</div>').join(""):'<div class="meta">'+T("No classes today.")+'</div>'));
 };
 const savedExams=cacheGet("exam-routines")||[];
 if(cachedGroups.some(g=>g.rows.length)){paintClasses(cachedOff,cachedGroups);w.hidden=false}
 else{el.innerHTML='<div class="meta">'+(LG==="bn"?"রুটিন লোড হচ্ছে…":"Loading class routine…")+'</div>';w.hidden=false}
 try{
  const results=await offlineRequest(Promise.all([getDoc(doc(db,"settings","collegeOff")),...years.map(y=>getDoc(doc(db,"routines",y)))]));
  if(ticket!==HOME_LOAD)return;
  const off=results[0].exists()?results[0].data():{},groups=[];
  cacheSet("college-off",off);
  years.forEach((y,i)=>{const d=results[i+1];if(d.exists())groups.push({year:y,rows:Array.isArray(d.data().rows)?d.data().rows:[]});cacheSet("routine-"+y,d.exists()&&Array.isArray(d.data().rows)?d.data().rows:[])});
  paintClasses(off,groups);
 }catch(e){
  if(ticket!==HOME_LOAD)return;
  paintClasses(cachedOff,cachedGroups);
 }
 try{
  const snap=await offlineRequest(getDocs(collection(db,"examRoutines")));if(ticket!==HOME_LOAD)return;
  const exams=snap.docs.map(d=>Object.assign({id:d.id},d.data())).filter(x=>x.endDate&&today<=homeAddIsoDays(x.endDate,7)).sort((x,y)=>String(x.startDate).localeCompare(String(y.startDate)));
  HOME_EXAMS=exams;cacheSet("exam-routines",exams);renderDashboard();
  if(examEl){examEl.hidden=!exams.length;examEl.innerHTML=exams.length?'<div class="row"><b>'+(LG==="bn"?"পরীক্ষার রুটিন":"Exam Routine")+'</b></div>'+exams.map(x=>'<div class="exam-home-item"><h3>'+esc(x.title)+'</h3><div class="meta">'+homeNiceDate(x.startDate)+' – '+homeNiceDate(x.endDate)+'</div><p>'+esc(x.details||"")+'</p></div>').join(""):""}
 }catch(e){
  if(ticket!==HOME_LOAD)return;
  HOME_EXAMS=savedExams;renderDashboard();
  if(examEl){examEl.hidden=!savedExams.length;examEl.innerHTML=savedExams.length?'<div class="row"><b>'+(LG==="bn"?"পরীক্ষার রুটিন":"Exam Routine")+'</b></div>'+savedExams.map(x=>'<div class="exam-home-item"><h3>'+esc(x.title)+'</h3><div class="meta">'+homeNiceDate(x.startDate)+' – '+homeNiceDate(x.endDate)+'</div><p>'+esc(x.details||"")+'</p></div>').join(""):""}
 }
}


async function loadAdminPhoto(){const im=$("admImg"),saved=cacheGet("admin-photo");if(saved)im.src=saved;try{const d=await getDoc(doc(db,"settings","adminProfile"));if(d.exists()&&(d.data().photoData||d.data().photoURL)){im.src=d.data().photoData||d.data().photoURL;cacheSet("admin-photo",im.src)}}catch(e){}}
loadAdminPhoto();
let pendingAdminPhoto="";$("adminPhotoFile").addEventListener("change",async e=>{const f=e.target.files[0],m=$("adminPhotoMsg");if(!f)return;m.textContent="Opening crop tool…";try{const cropped=await cropPhoto(f);if(cropped){pendingAdminPhoto=cropped;$("admImg").src=cropped;m.textContent="1:1 photo ready. Tap Upload photo to save."}else m.textContent="Crop cancelled."}catch(x){m.textContent=err(x);pendingAdminPhoto=""}e.target.value=""});$("adminPhotoUpload").onclick=async()=>{const m=$("adminPhotoMsg"),btn=$("adminPhotoUpload");if(!adm||!me){m.textContent="Admin permission could not be verified. Log in with the admin account and try again.";return}if(!pendingAdminPhoto){m.textContent="Choose and crop an image first.";return}btn.disabled=true;m.textContent="Saving photo…";try{await setDoc(doc(db,"settings","adminProfile"),{photoData:pendingAdminPhoto,updatedAt:serverTimestamp()});cacheSet("admin-photo",pendingAdminPhoto);pendingAdminPhoto="";m.textContent="Admin photo updated. Saved in Firestore."}catch(e){m.textContent=err(e)+(e&&e.code?" ["+e.code+"]":"")}finally{btn.disabled=false}};



// Keep the mobile header minimal while scrolling: show only the hamburger menu.
(()=>{const h=document.querySelector("header");if(!h)return;const sync=()=>h.classList.toggle("is-scrolled",window.scrollY>90);window.addEventListener("scroll",sync,{passive:true});sync()})();

const pushOpenParams=new URLSearchParams(location.search);
if(pushOpenParams.get("openNotifications")==="1"){
 const pushedNotificationId=pushOpenParams.get("notificationId")||"";
 history.replaceState(null,"",location.pathname+location.hash);
 setTimeout(()=>openNotificationFromPush(pushedNotificationId),1600);
}
