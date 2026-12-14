/**
 * NEON STRIKE 8P — TypeScript game logic
 * Converted from the supplied HTML file. The original UI and CSS are kept in
 * index.html and style.css; this file contains the game/runtime logic.
 *
 * Three.js r128 and PeerJS 1.5.4 are loaded as browser globals by index.html.
 */
// @ts-nocheck

 type GameMode = 'single' | 'tutorial' | 'practice' | 'boss' | 'online';
 type BattleRule = 'ffa' | 'duel' | 'teams2' | 'teams4';
 type TeamId = 0 | 1 | 2 | 3 | null;

 interface WeaponDefinition {
   name: string;
   mag: number;
   reserve: number;
   damage: number;
   rate: number;
   reload: number;
   spread: number;
   range: number;
   pellets?: number;
   rocket?: boolean;
 }

 interface PlayerState {
   id: string;
   name: string;
   color: number;
   mesh: any;
   hp: number;
   shield: number;
   score: number;
   kills: number;
   alive: boolean;
   pos: any;
   vel?: any;
   yaw?: number;
   pitch?: number;
   team?: TeamId;
   skinId?: string;
   [key: string]: any;
 }

 interface BotState extends PlayerState {
   isBoss?: boolean;
   dummy?: boolean;
   respawn?: number;
   target?: any;
 }

 interface NetworkEnvelope {
   type: string;
   [key: string]: unknown;
 }

declare const THREE: any;
declare const Peer: any;

(() => {
'use strict';
function showThreeDependencyFailure(){
 const status=document.getElementById('onlineStatus');if(status)status.textContent='3D表示ライブラリを読み込めません。ネット接続を確認して再読み込みしてください。';
 const overlay=document.getElementById('overlay'),card=document.getElementById('overlayCard'),start=document.getElementById('startBtn');
 if(start)start.disabled=true;
 if(card)card.innerHTML='<h2>⚠ 3Dライブラリの読み込みに失敗</h2><p>Three.jsを2つの配信元から読み込めませんでした。インターネット接続を確認し、再読み込みしてください。</p><div class="overlay-actions"><button class="primary" onclick="location.reload()">再読み込み</button></div>';
 if(overlay)overlay.classList.add('show');
}
function boot(){
const $ = (id: string): any => document.getElementById(id);
const MAX_PLAYERS=8, ARENA=48, ARENA_LIMIT=45.5, CPU_COLORS=[0xff405f,0xff9638,0xffdf3f,0x36df8a,0xff4dcc,0x6380ff,0xb66cff], TEAM_COLORS=[0x35bfff,0xff4f68,0x43df91,0xffd34e], TEAM_NAMES=['青','赤','緑','黄'], clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), rand=(a,b)=>a+Math.random()*(b-a), pick=a=>a[Math.floor(Math.random()*a.length)];
let scene: any, camera: any, renderer: any, clock: any, raycaster: any;
 let worldReady = false, gameStarted = false, paused = false;
 let mode: GameMode = 'single';
 let peer: any = null, isHost = false, myId = 'local';
 let connections: Map<string, any> = new Map();
 let players: Map<string, PlayerState> = new Map();
 let bots: BotState[] = [], items: any[] = [], projectiles: any[] = [], particles: any[] = [];
 let obstacles: any[] = [], jumpPads: any[] = [], keys: Record<string, boolean> = {}, mouseLocked = false;
let mouseDragActive=false,lastMouseClientX=0,lastMouseClientY=0;
let local={name:'プレイヤー',pos:null,vel:null,yaw:0,pitch:0,hp:100,shield:0,score:0,kills:0,super:0,grenades:2,alive:true,respawn:0,team:null};
let battleRule: BattleRule = 'ffa';
 let matchSeconds=300,matchElapsed=0,quality='high',soundOn=true,audioCtx=null,lastNet=0,itemTimer=0,eventTimer=38,eventActive=0,toastTimer=0,fireCooldown=0,reloadTimer=0,weaponIndex=0,boosts={speed:0,rapid:0,damage:0},tutorialStep=0,tutorialMove=0,practiceTargets=0,matchEnded=false,remotePlayers=0,hostId=null,playerColor=0x4edcff,savedCpuCount=Number(document.getElementById('cpuCount').value)||5,lastMatchRule='ffa';
function makeArenaFloorTexture(){
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;
 const ctx=canvas.getContext('2d');
 const bg=ctx.createLinearGradient(0,0,512,512);bg.addColorStop(0,'#152b40');bg.addColorStop(.5,'#0d1d30');bg.addColorStop(1,'#182b3e');
 ctx.fillStyle=bg;ctx.fillRect(0,0,512,512);
 // Subtle steel panels and a luminous technical grid; no external image is needed.
 for(let y=0;y<512;y+=64){for(let x=0;x<512;x+=64){
   ctx.fillStyle=((x/64+y/64)%2===0)?'rgba(58,111,142,.10)':'rgba(5,16,29,.14)';
   ctx.fillRect(x+2,y+2,60,60);
   ctx.strokeStyle='rgba(104,211,244,.13)';ctx.lineWidth=1;ctx.strokeRect(x+2.5,y+2.5,59,59);
   ctx.fillStyle='rgba(109,232,255,.18)';ctx.fillRect(x+6,y+6,3,3);
 }}
 ctx.strokeStyle='rgba(88,210,245,.24)';ctx.lineWidth=2;
 for(let p=0;p<=512;p+=32){ctx.beginPath();ctx.moveTo(p,0);ctx.lineTo(p,512);ctx.stroke();ctx.beginPath();ctx.moveTo(0,p);ctx.lineTo(512,p);ctx.stroke();}
 ctx.strokeStyle='rgba(255,90,172,.12)';ctx.lineWidth=3;ctx.strokeRect(9,9,494,494);
 const tex=new THREE.CanvasTexture(canvas);tex.wrapS=THREE.RepeatWrapping;tex.wrapT=THREE.RepeatWrapping;
 if('colorSpace' in tex&&THREE.SRGBColorSpace)tex.colorSpace=THREE.SRGBColorSpace;else if(THREE.sRGBEncoding)tex.encoding=THREE.sRGBEncoding;
 tex.needsUpdate=true;return tex;
}
const weapons=[{name:'アサルトライフル',mag:40,reserve:160,damage:22,rate:.12,reload:1.25,spread:.012,range:85},{name:'パルスショットガン',mag:8,reserve:48,damage:13,rate:.72,reload:1.55,spread:.075,pellets:8,range:34},{name:'ロケットランチャー',mag:4,reserve:20,damage:95,rate:1.05,reload:1.8,spread:.006,range:70,rocket:true}];
let ammo=weapons.map(w=>w.mag),reserve=weapons.map(w=>w.reserve);
const modeNames={single:'CPU対戦',tutorial:'チュートリアル',practice:'練習モード',boss:'CPUボス8人戦',online:'オンライン対戦'};
function status(t){$('onlineStatus').textContent=t}
if(!window.Peer){const peerFallback=document.createElement('script');peerFallback.src='https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';peerFallback.onload=()=>status('オンライン通信ライブラリの予備読み込みが完了しました。');peerFallback.onerror=()=>status('オンライン通信を読み込めません。CPU戦・練習はそのまま遊べます。');document.head.appendChild(peerFallback)}
function showToast(t,ms=2100){$('toast').textContent=t;$('toast').classList.add('show');toastTimer=ms/1000}
function tone(freq=440,dur=.08,type='sine',vol=.04){if(!soundOn)return;try{audioCtx=audioCtx||new(window.AudioContext||window.webkitAudioContext)();const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(vol,audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+dur);o.connect(g);g.connect(audioCtx.destination);o.start();o.stop(audioCtx.currentTime+dur)}catch(e){}}
function setMode(m){mode=m;if(m==='single')refreshBattleRule();else if($('matchRule').value==='duel'){$('cpuCount').disabled=false;$('cpuCount').value=String(clamp(savedCpuCount||5,1,7));refreshCPUControls()}$('menu').setAttribute('data-mode',m);document.querySelectorAll('.mode-card').forEach(b=>b.classList.toggle('selected',b.dataset.mode===m));$('matchRuleField').style.display=m==='single'?'grid':'none';$('playerTeamField').style.display=m==='single'&&isTeamBattle()?'grid':'none';$('teamRuleHint').style.display=m==='single'&&isTeamBattle()?'block':'none';$('modeHint').textContent=({single:'選択中：CPU対戦 — 個人戦・タイマン戦・2チーム戦・4チーム戦を選べます。CPUは1〜7人、強さは1〜11です。',tutorial:'選択中：チュートリアル — 移動・ジャンプ・射撃の基本操作を順番に学びます。',practice:'選択中：練習モード — 敵は反撃しません。弾数無制限で標的射撃を練習できます。',boss:'選択中：CPUボス8人戦 — 大型ボスとCPU部隊に挑む総力戦です。',online:'選択中：オンライン対戦 — 部屋を作成するか、部屋番号で参加します。最大8人で対戦できます。CPU設定は使用しません。'})[m];}
document.querySelectorAll('.mode-card').forEach(b=>b.addEventListener('click',()=>setMode(b.dataset.mode)));
function refreshCPUControls(){const count=$('cpuCount'),level=$('cpuLevel'),countValue=$('cpuValue'),levelValue=$('levelValue');const countPct=(Number(count.value)-1)/(Number(count.max)-Number(count.min))*100;const levelPct=(Number(level.value)-1)/(Number(level.max)-Number(level.min))*100;count.style.setProperty('--range-fill',countPct+'%');level.style.setProperty('--range-fill',levelPct+'%');countValue.textContent=count.value+'人';const lv=Number(level.value);const tier=lv<=3?'low':lv<=7?'mid':'high';levelValue.dataset.tier=tier;levelValue.textContent='レベル'+lv;level.style.setProperty('--range-color',tier==='low'?'#39e59a':tier==='mid'?'#ffd34f':'#ff536b')}$('cpuCount').addEventListener('input',refreshCPUControls);$('cpuLevel').addEventListener('input',refreshCPUControls);refreshCPUControls();
function isTeamBattle(){return mode==='single'&&(battleRule==='teams2'||battleRule==='teams4')}
function getTeamCount(){return battleRule==='teams4'?4:2}
function teamColor(team){return TEAM_COLORS[clamp(Number(team)||0,0,TEAM_COLORS.length-1)]}
function refreshBattleRule(){const rule=$('matchRule').value;battleRule=rule;const wasDuel=lastMatchRule==='duel';const isDuel=rule==='duel';if(isDuel){if(!wasDuel)savedCpuCount=Number($('cpuCount').value)||5;$('cpuCount').value='1'}else if(wasDuel){$('cpuCount').value=String(clamp(savedCpuCount||5,1,7))}$('cpuCount').disabled=isDuel;$('cpuValue').textContent=isDuel?'1人':$('cpuCount').value+'人';const teamMode=rule==='teams2'||rule==='teams4';$('playerTeamField').style.display=teamMode?'grid':'none';$('teamRuleHint').style.display=teamMode?'block':'none';const count=rule==='teams4'?4:2;const teamSelect=$('playerTeam');const current=Number(teamSelect.value)||0;teamSelect.innerHTML=Array.from({length:count},(_,i)=>`<option value="${i}">${TEAM_NAMES[i]}チーム</option>`).join('');teamSelect.value=String(Math.min(current,count-1));lastMatchRule=rule;refreshCPUControls();}
$('matchRule').addEventListener('change',refreshBattleRule);refreshBattleRule();
$('soundBtn').addEventListener('click',()=>{soundOn=!soundOn;$('soundBtn').textContent=soundOn?'♪ 効果音 ON':'♪ 効果音 OFF';if(soundOn)tone(660)});
$('rulesBtn').onclick=()=>$('rulesPanel').open=!$('rulesPanel').open;$('disclosureBtn').onclick=()=>$('disclosurePanel').open=!$('disclosurePanel').open;$('howtoBtn').onclick=()=>document.querySelectorAll('details.disclosure')[2].open=!document.querySelectorAll('details.disclosure')[2].open;
$('sourceBtn').onclick=()=>{const v=$('sourceView');if(v.style.display==='block'){v.style.display='none';$('sourceBtn').textContent='＜/＞ HTMLソースを表示'}else{v.textContent='<!DOCTYPE html>\n'+document.documentElement.outerHTML;v.style.display='block';$('sourceBtn').textContent='＜/＞ HTMLソースを閉じる';v.scrollIntoView({behavior:'smooth',block:'nearest'})}};
function updatePointerHint(){const hint=$('pointerHint');if(!hint)return;const touch=(navigator.maxTouchPoints||0)>0||(window.matchMedia&&window.matchMedia('(pointer: coarse)').matches);hint.classList.toggle('show',!!(gameStarted&&!paused&&!mouseLocked&&!touch))}
function requestGamePointerLock(){if(!renderer||!renderer.domElement||!gameStarted||paused)return false;const touch=(navigator.maxTouchPoints||0)>0||(window.matchMedia&&window.matchMedia('(pointer: coarse)').matches);if(touch)return false;const canvas=renderer.domElement;if(document.pointerLockElement===canvas){mouseLocked=true;updatePointerHint();return true}if(typeof canvas.requestPointerLock!=='function'){updatePointerHint();return false}try{const result=canvas.requestPointerLock();if(result&&typeof result.catch==='function'){result.catch(()=>{mouseLocked=document.pointerLockElement===canvas;updatePointerHint()})}return true}catch(err){mouseLocked=document.pointerLockElement===canvas;updatePointerHint();return false}}
function initWorld(){if(worldReady)return;quality=$('quality').value;scene=new THREE.Scene();scene.background=new THREE.Color(0x081827);scene.fog=new THREE.FogExp2(0x081827,.0085);camera=new THREE.PerspectiveCamera(76,innerWidth/innerHeight,.1,260);camera.rotation.order='YXZ';camera.position.set(0,1.72,0);renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,quality==='high'?1.8:quality==='medium'?1.3:1));renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=quality==='high';renderer.shadowMap.type=THREE.PCFSoftShadowMap;if('outputColorSpace' in renderer&&THREE.SRGBColorSpace)renderer.outputColorSpace=THREE.SRGBColorSpace;else if(THREE.sRGBEncoding)renderer.outputEncoding=THREE.sRGBEncoding;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;$('gameCanvas').appendChild(renderer.domElement);scene.add(new THREE.HemisphereLight(0x9bdfff,0x172035,1.35));const key=new THREE.DirectionalLight(0xffe6cf,2.0);key.position.set(-25,42,18);key.castShadow=quality==='high';key.shadow.mapSize.set(1024,1024);scene.add(key);const fill=new THREE.PointLight(0x168cff,50,75);fill.position.set(0,13,0);scene.add(fill);const mag=new THREE.PointLight(0xff2f9d,24,65);mag.position.set(24,9,-20);scene.add(mag);createArena();clock=new THREE.Clock();raycaster=new THREE.Raycaster();raycaster.far=100;window.addEventListener('resize',resize);document.addEventListener('mousemove',onMouseMove);document.addEventListener('pointerlockchange',()=>{mouseLocked=document.pointerLockElement===renderer.domElement;updatePointerHint()});document.addEventListener('pointerlockerror',()=>{mouseLocked=false;showToast('マウス固定を利用できません。左ボタンを押しながらドラッグすると視点を動かせます。',3000);updatePointerHint()});renderer.domElement.addEventListener('mousedown',e=>{if(e.button===0&&gameStarted&&!paused){mouseDragActive=true;lastMouseClientX=e.clientX;lastMouseClientY=e.clientY}});renderer.domElement.addEventListener('click',()=>{requestGamePointerLock()});document.addEventListener('mouseup',e=>{if(e.button===0)mouseDragActive=false});worldReady=true;}
function mat(color,emissive=0x000000,rough=.65,metal=.1){return new THREE.MeshStandardMaterial({color,emissive,roughness:rough,metalness:metal})}
function addBox(x,y,z,sx,sy,sz,color,emissive=0,solid=true){const m=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),mat(color,emissive));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;scene.add(m);if(solid)obstacles.push({x,z,hx:sx/2,hz:sz/2,top:sy+y});return m}
function findOpenPosition(min=-39,max=39,radius=.8){for(let attempt=0;attempt<80;attempt++){const x=rand(min,max),z=rand(min,max);const blocked=obstacles.some(o=>Math.abs(x-o.x)<o.hx+radius&&Math.abs(z-o.z)<o.hz+radius);const crowded=bots.some(b=>b.alive&&b.mesh.position.distanceTo(new THREE.Vector3(x,0,z))<3.2);if(!blocked&&!crowded)return new THREE.Vector3(x,0,z)}return new THREE.Vector3(0,0,0)}
function assignBotTeam(bot,team){bot.team=team;bot.teamColor=teamColor(team);if(bot.teamRing){bot.mesh.remove(bot.teamRing);disposeObjectResources(bot.teamRing)}const ring=new THREE.Mesh(new THREE.TorusGeometry(.68,.065,7,26),new THREE.MeshBasicMaterial({color:bot.teamColor,transparent:true,opacity:.95}));ring.rotation.x=Math.PI/2;ring.position.y=.11;bot.mesh.add(ring);bot.teamRing=ring;/* CPU nameplate keeps its skin role (e.g. CPU・パワー型); team is identified by this colored ring. */}
function chooseNextTeam(counts,start){let chosen=start,best=Infinity;for(let step=1;step<=counts.length;step++){const t=(start+step)%counts.length;if(counts[t]<best){best=counts[t];chosen=t}}return chosen}
function getTeamTotals(){const totals=Array(4).fill(0);if(local.team!==null&&local.team!==undefined)totals[local.team]+=local.score;for(const b of bots)if(b.team!==null&&b.team!==undefined)totals[b.team]+=b.score||0;return totals}
function createArena(){obstacles.length=0;const floorTexture=makeArenaFloorTexture();floorTexture.wrapS=THREE.RepeatWrapping;floorTexture.wrapT=THREE.RepeatWrapping;floorTexture.repeat.set(18,18);if('colorSpace' in floorTexture&&THREE.SRGBColorSpace)floorTexture.colorSpace=THREE.SRGBColorSpace;else if(THREE.sRGBEncoding)floorTexture.encoding=THREE.sRGBEncoding;const floor=new THREE.Mesh(new THREE.PlaneGeometry(120,120),new THREE.MeshStandardMaterial({color:0x9ab6c9,map:floorTexture,roughness:.72,metalness:.35}));floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);scene.userData.arenaFloor=floor;const grid=new THREE.GridHelper(110,55,0x1e7e9b,0x1e405c);grid.position.y=.012;scene.add(grid);scene.userData.arenaGrid=grid;const ringMat=mat(0x172f49,0x073b60,.4,.5);scene.userData.arenaWallMaterial=ringMat;for(let i=0;i<4;i++){const a=i*Math.PI/2;const wall=new THREE.Mesh(new THREE.BoxGeometry(98,8,1.5),ringMat);wall.position.set(Math.sin(a)*49,4,Math.cos(a)*49);wall.rotation.y=a;scene.add(wall);/* 外周はmoveLocalの座標制限で処理する。回転壁に共通の矩形判定を付けると中央に見えない壁ができるため、障害物一覧には登録しない。 */}for(let i=0;i<12;i++){let a=i/12*Math.PI*2,r=rand(16,35),x=Math.cos(a)*r,z=Math.sin(a)*r;let sx=rand(2.2,4.5),sz=rand(2.2,4.5),h=rand(2.5,5.7);const c=i%3===0?0x174a62:i%3===1?0x31305d:0x254052;addBox(x,h/2,z,sx,h,sz,c,i%3===0?0x052f44:0,false);const light=new THREE.PointLight(i%2?0x3eefff:0xff45a4,4,10);light.position.set(x,h+1,z);scene.add(light);if(i%2===0)obstacles.push({x,z,hx:sx/2,hz:sz/2,top:h})}
for(const [x,z] of [[-14,-13],[14,-13],[-14,13],[14,13],[0,-28],[0,28]]){const pad=new THREE.Group();const base=new THREE.Mesh(new THREE.CylinderGeometry(2.2,2.2,.35,32),mat(0x145a81,0x00bfff,.25,.6));base.position.y=.18;pad.add(base);const ring=new THREE.Mesh(new THREE.TorusGeometry(1.65,.09,8,36),mat(0x62f6ff,0x00cfff,.2,.3));ring.rotation.x=Math.PI/2;ring.position.y=.42;pad.add(ring);pad.position.set(x,0,z);pad.userData.jumpPad=true;scene.add(pad);jumpPads.push(pad)}
const center=new THREE.Mesh(new THREE.CylinderGeometry(7.6,7.6,.35,48),mat(0x183c5d,0x0d71ac,.35,.7));center.position.y=.17;scene.add(center);const core=new THREE.Mesh(new THREE.OctahedronGeometry(2.3,1),mat(0x3c9eff,0x176bff,.2,.35));core.position.set(0,5,0);scene.add(core);core.userData.core=true;scene.userData.core=core;scene.userData.arenaCore=core;for(let i=0;i<8;i++){const p=new THREE.PointLight(i%2?0x00ccff:0xff2e9c,3,16);const a=i/8*Math.PI*2;p.position.set(Math.cos(a)*9,4,Math.sin(a)*9);scene.add(p)}
// Decorative skyline, overhead beams and arena pylons
for(let i=0;i<18;i++){const a=i/18*Math.PI*2,r=rand(54,64),h=rand(8,22),p=new THREE.Mesh(new THREE.BoxGeometry(rand(1.5,3.8),h,rand(1.5,3.8)),mat(0x122b42,0x061a2c,.8));p.position.set(Math.cos(a)*r,h/2-1,Math.sin(a)*r);scene.add(p)}
}
function resize(){if(!renderer)return;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)}
function makeAvatar(color,name,big=false,tag=''){const g=new THREE.Group();const scale=big?1.9:1;const armor=mat(color,color,.45,.25),dark=mat(0x25344c,0x112b52,.6),body=new THREE.Mesh(new THREE.CylinderGeometry(.39*scale,.47*scale,1.18*scale,12),armor);body.position.y=.96*scale;body.castShadow=true;g.add(body);for(const side of [-1,1]){const arm=new THREE.Mesh(new THREE.BoxGeometry(.2*scale,.72*scale,.24*scale),armor);arm.position.set(side*.48*scale,1.04*scale,0);arm.castShadow=true;g.add(arm);const leg=new THREE.Mesh(new THREE.BoxGeometry(.23*scale,.64*scale,.3*scale),dark);leg.position.set(side*.2*scale,.34*scale,0);leg.castShadow=true;g.add(leg)}const head=new THREE.Mesh(new THREE.SphereGeometry(.29*scale,14,12),mat(0xd6e8ef,0x203040,.5));head.position.y=1.72*scale;head.castShadow=true;g.add(head);const visor=new THREE.Mesh(new THREE.BoxGeometry(.43*scale,.12*scale,.12*scale),mat(0x50edff,0x20bfff,.2,.65));visor.position.set(0,1.76*scale,-.23*scale);g.add(visor);const pack=new THREE.Mesh(new THREE.BoxGeometry(.5*scale,.56*scale,.25*scale),dark);pack.position.set(0,1.1*scale,.38*scale);g.add(pack);const s=nameSprite(name,color,tag||(big?'ボス':'敵CPU'));s.position.y=2.25*scale;g.add(s);g.userData.scale=scale;return g}
function nameSprite(name,color,tag='CPU'){const c=document.createElement('canvas');c.width=512;c.height=96;const x=c.getContext('2d');const accent='#'+Number(color).toString(16).padStart(6,'0');x.shadowColor=accent;x.shadowBlur=13;x.fillStyle='rgba(2,10,20,.88)';x.roundRect(5,8,502,80,18);x.fill();x.shadowBlur=0;x.strokeStyle=accent;x.lineWidth=5;x.stroke();x.fillStyle=accent;x.fillRect(15,19,8,58);x.textAlign='left';x.font='bold 17px Arial';x.fillText(String(tag).slice(0,12),38,34);x.fillStyle='#ffffff';x.font='bold 34px Arial';x.fillText(String(name).slice(0,18),38,69);const t=new THREE.CanvasTexture(c);const s=new THREE.Sprite(new THREE.SpriteMaterial({map:t,transparent:true,depthTest:false}));s.scale.set(3.5,.68,1);return s}
function spawnPlayer(id,name,color,isLocal=false){if(players.has(id))return players.get(id);const mesh=makeAvatar(color,name,false,'プレイヤー');mesh.visible=!isLocal;scene.add(mesh);const p={id,name,color,mesh,hp:100,shield:0,score:0,kills:0,alive:true,pos:new THREE.Vector3(rand(-12,12),0,rand(-12,12)),yaw:0,isLocal};mesh.position.copy(p.pos);players.set(id,p);return p}
function spawnBot(name,index,isBoss=false,dummy=false){const color=isBoss?0xff365e:dummy?0x8e9ca7:CPU_COLORS[index%CPU_COLORS.length];const mesh=makeAvatar(color,name,isBoss,dummy?'練習用':isBoss?'ボス':'敵CPU');mesh.position.copy(findOpenPosition(-35,35,.8));scene.add(mesh);const bot={id:'bot_'+index+'_'+Math.random().toString(36).slice(2,7),name,mesh,hp:isBoss?950:dummy?1:100,maxHP:isBoss?950:100,isBoss,dummy,alive:true,respawn:0,attack:rand(.5,2),move:rand(1,3),strafe:Math.random()<.5?-1:1,target:new THREE.Vector3(rand(-34,34),0,rand(-34,34)),level:Number($('cpuLevel').value),color,score:0,kills:0,team:null,teamColor:null};bots.push(bot);return bot}
function disposeObjectResources(root){if(!root)return;const geometries=new Set(),materials=new Set(),textures=new Set();root.traverse?.(o=>{if(o.geometry)geometries.add(o.geometry);const ms=Array.isArray(o.material)?o.material:(o.material?[o.material]:[]);for(const m of ms){materials.add(m);for(const k of ['map','alphaMap','emissiveMap','normalMap','roughnessMap','metalnessMap','aoMap','lightMap'])if(m[k]?.dispose)textures.add(m[k])}});geometries.forEach(g=>g.dispose?.());materials.forEach(m=>m.dispose?.());textures.forEach(t=>t.dispose?.())}
function clearEntities(){for(const p of players.values())if(p.mesh){scene.remove(p.mesh);disposeObjectResources(p.mesh)}players.clear();for(const b of bots){scene.remove(b.mesh);disposeObjectResources(b.mesh)}bots=[];for(const it of items){scene.remove(it.mesh);disposeObjectResources(it.mesh)}items=[];for(const p of projectiles){scene.remove(p.mesh);disposeObjectResources(p.mesh)}projectiles=[];for(const p of particles){scene.remove(p.mesh);disposeObjectResources(p.mesh)}particles=[]}
function setupMatch(){const onlineRoster=mode==='online'?[...players.values()].map(p=>({id:p.id,name:p.name,color:p.color,skinId:p.skinId||'cyan',x:p.pos.x,z:p.pos.z,score:p.score,hp:p.hp})):[];clearEntities();battleRule=mode==='single'?$('matchRule').value:'ffa';local.name=($('playerName').value.trim()||'プレイヤー').slice(0,14);local.team=isTeamBattle()?clamp(Number($('playerTeam').value)||0,0,getTeamCount()-1):null;local.pos=new THREE.Vector3(0,0,0);local.vel=new THREE.Vector3();local.yaw=0;local.pitch=0;local.hp=100;local.shield=0;local.score=0;local.kills=0;local.super=0;local.grenades=2;local.alive=true;local.respawn=0;camera.position.set(0,1.72,0);camera.rotation.set(0,0,0);matchSeconds=Number($('matchTime').value);matchElapsed=0;quality=$('quality').value;matchEnded=false;profileMatchRecordedForCurrentMatch=false;paused=false;ammo=weapons.map(w=>w.mag);reserve=weapons.map(w=>w.reserve);weaponIndex=0;boosts={speed:0,rapid:0,damage:0};tutorialStep=0;tutorialMove=0;itemTimer=8;eventTimer=40;eventActive=0;practiceTargets=0;hostId=isHost?myId:null;
 if(mode==='online'){const p=spawnPlayer(myId,local.name,playerColor,true);p.pos.copy(local.pos);for(const old of onlineRoster){if(old.id===myId)continue;const q=spawnPlayer(old.id,old.name,old.color,false,old.skinId);q.pos.set(old.x||0,0,old.z||0);q.score=old.score||0;q.hp=old.hp||100}}
 else if(mode==='practice'){for(let i=0;i<6;i++)spawnBot('標的 '+(i+1),i,false,true)}
 else if(mode==='tutorial'){for(let i=0;i<3;i++){const b=spawnBot('練習ドローン '+(i+1),i,false,true);b.mesh.position.set((i-1)*5,0,-18);b.hp=1}}
 else{let count=mode==='single'&&battleRule==='duel'?1:Number($('cpuCount').value);if(mode==='boss')count=Math.max(1,count);const teamMode=isTeamBattle();for(let i=0;i<count;i++){const bot=spawnBot(mode==='boss'&&i===0?'アリーナボス':'CPU '+String(i+1).padStart(2,'0'),i,mode==='boss'&&i===0,false);if(teamMode&&!bot.isBoss){const team=(local.team+1+i)%getTeamCount();assignBotTeam(bot,team)}}}
 if(mode==='boss'){const boss=bots.find(b=>b.isBoss);if(boss){boss.mesh.position.set(0,0,-27);$('bossBar').style.display='block';$('bossLabel').textContent='⚠ アリーナボス ／ 体力 950'} }else $('bossBar').style.display='none';
 if(mode==='online'){}else{for(let i=0;i<4;i++)spawnItem(true)}
 updateHUD();
}
function beginGame(fromHost=false){if(mode==='online'&&!isHost&&!fromHost){showToast('ホストがゲームを開始するまでお待ちください');return}if(mode==='online'&&players.size>MAX_PLAYERS){showToast('最大8人です');return}if(!worldReady)initWorld();quality=$('quality').value;renderer.setPixelRatio(Math.min(devicePixelRatio,quality==='high'?1.8:quality==='medium'?1.3:1));renderer.shadowMap.enabled=quality==='high';setupMatch();gameStarted=true;paused=false;$('menu').style.display='none';$('hud').style.display='block';$('overlay').classList.remove('show');requestGamePointerLock();updatePointerHint();if(mode==='online'&&isHost){broadcast({type:'gameStart',stageId:selectedStageId});spawnItem(true)}if(mode==='tutorial')showToast('チュートリアル開始：WASDで移動しよう');else if(mode==='boss')showToast('ボス戦開始！巨大ボスを撃破せよ');else if(mode==='single'&&isTeamBattle())showToast(TEAM_NAMES[local.team]+'チームで出撃！味方と協力して勝利しよう');else if(mode==='single'&&battleRule==='duel')showToast('タイマン戦開始！1対1で勝負！');else showToast(mode==='practice'?'練習開始：自由に射撃しよう':'アリーナ開始！');clock.start();animate();}
$('startBtn').onclick=()=>{if(mode==='online'){if(isHost){if(players.size===0)spawnPlayer(myId,local.name,playerColor,true);beginGame()}else showToast('オンラインはルーム作成、または参加が必要です')}else beginGame()};
function connectPeer(){if(!window.Peer){status('PeerJSを読み込めません。オンラインにはインターネット接続が必要です。');return false}return true}
$('hostBtn').onclick=()=>{setMode('online');if(!connectPeer())return;if(peer)peer.destroy();connections.clear();isHost=true;myId='';local.name=($('playerName').value.trim()||'主催者').slice(0,14);status('ルームを作成中...');peer=new Peer(undefined,{debug:1});peer.on('open',id=>{myId=id;hostId=id;if(!worldReady)initWorld();clearEntities();spawnPlayer(myId,local.name,playerColor,true);$('roomIdInput').value=id;status('ホスト準備完了！ ルームIDを共有してください。参加者 '+players.size+'/8');showToast('ルーム作成完了：IDを共有しよう')});peer.on('connection',conn=>{if(players.size>=MAX_PLAYERS){conn.on('open',()=>conn.send({type:'full'}));setTimeout(()=>conn.close(),500);return}wireConnection(conn)});peer.on('error',e=>status('接続エラー：'+e.type));peer.on('disconnected',()=>status('シグナリング接続が切断されました。再接続を試してください。'))};
$('joinBtn').onclick=()=>{setMode('online');if(!connectPeer())return;if(!worldReady)initWorld();const room=$('roomIdInput').value.trim();if(!room){status('ルームIDを入力してください');return}if(peer)peer.destroy();isHost=false;myId='';local.name=($('playerName').value.trim()||'プレイヤー').slice(0,14);status('ルームへ接続中...');peer=new Peer(undefined,{debug:1});peer.on('open',id=>{myId=id;const conn=peer.connect(room,{reliable:true});wireConnection(conn);conn.on('open',()=>{hostId=room;conn.send({type:'join',id,name:local.name,color:playerColor,skinId:playerProfile.equippedSkin});status('ホストへ接続しました。参加者情報を受信中...')})});peer.on('error',e=>status('接続エラー：'+e.type));};
function wireConnection(conn){connections.set(conn.peer,conn);conn.on('data',data=>handleNetwork(data,conn));conn.on('close',()=>{connections.delete(conn.peer);if(players.has(conn.peer)){scene.remove(players.get(conn.peer).mesh);players.delete(conn.peer);updateHUD()}status('プレイヤーが退出しました。接続中 '+players.size+'/8')});conn.on('error',()=>status('通信エラーが発生しました'))}
function broadcast(data,except=null){connections.forEach((c,id)=>{if(id!==except&&c.open){try{c.send(data)}catch(e){}}})}
function handleNetwork(d,conn){if(!d||typeof d!=='object')return;if(d.type==='full'){status('このルームは満員です（最大8人）');conn.close();return}if(d.type==='join'&&isHost){if(players.size>=MAX_PLAYERS){conn.send({type:'full'});conn.close();return}const p=spawnPlayer(d.id,String(d.name||'プレイヤー').slice(0,14),Number(d.color)||0x62dfff,false,d.skinId);p.pos.set(rand(-8,8),0,rand(-8,8));conn.send({type:'welcome',id:myId,hostName:local.name,players:[...players.values()].map(q=>({id:q.id,name:q.name,color:q.color,skinId:q.skinId||'cyan',x:q.pos.x,z:q.pos.z,score:q.score,hp:q.hp})),started:gameStarted,items:items.map(it=>({id:it.id,kind:it.kind,x:it.mesh.position.x,z:it.mesh.position.z}))});broadcast({type:'playerJoin',player:{id:d.id,name:p.name,color:p.color,skinId:p.skinId||'cyan',x:p.pos.x,z:p.pos.z}},d.id);status('ホスト中： '+players.size+'/8 人が参加');}
 else if(d.type==='welcome'){hostId=d.id;for(const p of d.players||[]){if(p.id===myId)continue;const q=spawnPlayer(p.id,p.name,p.color,false,p.skinId);q.pos.set(p.x||0,0,p.z||0);q.score=p.score||0;q.hp=p.hp||100}if(!players.has(myId))spawnPlayer(myId,local.name,playerColor,true);status('ルーム接続完了。ホストの開始を待っています。 '+players.size+'/8');if(d.started){beginGame(true);for(const it of (d.items||[]))createItem(it,true)}}
 else if(d.type==='playerJoin'){const p=d.player;if(p&&p.id!==myId){const q=spawnPlayer(p.id,p.name,p.color,false,p.skinId);q.pos.set(p.x||0,0,p.z||0)}status('プレイヤー参加：'+players.size+'/8')}
 else if(d.type==='pose'){const q=players.get(d.id);if(q){q.pos.set(d.x,0,d.z);q.mesh.position.set(d.x,0,d.z);q.mesh.rotation.y=d.yaw;q.hp=d.hp??q.hp}if(isHost)broadcast(d,conn.peer)}
 else if(d.type==='shotRequest'&&isHost){resolveOnlineShot(d)}
 else if(d.type==='damage'){const q=players.get(d.target);if(q){q.hp=clamp(q.hp-d.amount,0,100);if(q.id===myId){local.hp=q.hp;damageEffect()}if(q.hp<=0){q.hp=0;q.score-=1;if(d.shooter&&players.has(d.shooter)){const s=players.get(d.shooter);s.score+=100;s.kills+=1;if(s.id===myId){local.score=s.score;local.kills=s.kills;local.super=clamp(local.super+18*getEquippedSkinStats().zGain,0,100)}}if(q.id===myId)respawnLocal();else{q.pos.set(rand(-20,20),0,rand(-20,20));q.hp=100}}}broadcast(d,conn.peer);updateHUD()}
 else if(d.type==='shotFx'){spawnShotFx(new THREE.Vector3(d.x,d.y,d.z),new THREE.Vector3(d.dx,d.dy,d.dz),d.rocket);if(isHost)broadcast(d,conn.peer)}
 else if(d.type==='itemSpawn'){createItem(d.item,true);if(isHost)broadcast(d,conn.peer)}
 else if(d.type==='itemTaken'){if(isHost){if(items.some(it=>it.id===d.id)){removeItemById(d.id);conn.send(d);broadcast(d,conn.peer)}}else{removeItemById(d.id);if(d.picker===myId)applyItem(d.kind)}}
 else if(d.type==='gameStart'){if(!gameStarted){mode='online';beginGame(true)} }
 else if(d.type==='chatEvent'){showToast(d.text)}
 else if(d.type==='superRequest'&&isHost){resolveOnlineSuper(d)}
 else if(d.type==='superFx'){showEvent('スーパー衝撃波！');if(isHost)broadcast(d,conn.peer)}
}
function resolveOnlineShot(d){const origin=new THREE.Vector3(d.x,d.y,d.z),dir=new THREE.Vector3(d.dx,d.dy,d.dz).normalize();let best=null,bestT=Infinity;for(const p of players.values()){if(p.id===d.shooter||p.hp<=0)continue;const center=p.pos.clone().add(new THREE.Vector3(0,1.05,0)),to=center.sub(origin),t=to.dot(dir);if(t<0||t>85)continue;const closest=origin.clone().addScaledVector(dir,t);const dist=closest.distanceTo(center);if(dist<.95&&t<bestT){best=p;bestT=t}}if(best){const amount=(Number(d.damage)||20)/(best.skinStats?.defense||1);best.hp=Math.max(0,best.hp-amount);const dead=best.hp<=0;const msg={type:'damage',target:best.id,amount:amount,shooter:d.shooter,dead};if(dead&&players.has(d.shooter)){const s=players.get(d.shooter);s.score+=100;s.kills+=1;if(d.shooter===myId){local.score=s.score;local.kills=s.kills;local.super=clamp(local.super+18*getEquippedSkinStats().zGain,0,100)}}broadcast(msg);if(best.id===myId){local.hp=best.hp;damageEffect();if(dead)respawnLocal()}if(dead){best.hp=100;best.pos.set(rand(-25,25),0,rand(-25,25));best.mesh.position.copy(best.pos)}updateHUD()} }
function resolveOnlineSuper(d){const center=new THREE.Vector3(d.x,0,d.z),attacker=players.get(d.shooter),attack=attacker?.skinStats?.attack||1;for(const p of players.values()){if(p.id===d.shooter||p.hp<=0)continue;if(p.pos.distanceTo(center)<13){if(resolveOnlineParryImpact(p,d.shooter))continue;const amount=65*attack/(p.skinStats?.defense||1),msg={type:'damage',target:p.id,amount,shooter:d.shooter};if(p.id===myId){local.hp=Math.max(0,local.hp-amount);damageEffect();if(local.hp<=0)respawnLocal()}else p.hp=Math.max(0,p.hp-amount);broadcast(msg)}}broadcast({type:'superFx',x:d.x,z:d.z})}
function onMouseMove(e){if(!gameStarted||paused||!camera)return;const locked=!!(renderer&&document.pointerLockElement===renderer.domElement);let dx=0,dy=0;if(locked){mouseLocked=true;dx=Number(e.movementX)||0;dy=Number(e.movementY)||0}else if(e.buttons===1&&mouseDragActive){dx=e.clientX-lastMouseClientX;dy=e.clientY-lastMouseClientY;lastMouseClientX=e.clientX;lastMouseClientY=e.clientY}else{if(e.buttons!==1)mouseDragActive=false;return}if(dx===0&&dy===0)return;local.yaw-=dx*.00225;local.pitch=clamp(local.pitch-dy*.00215,-1.48,1.48);camera.rotation.set(local.pitch,local.yaw,0,'YXZ')}
document.addEventListener('keydown',e=>{keys[e.code]=true;if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();if(!gameStarted||paused)return;if(e.code==='Escape'){pauseGame();return}if(e.code==='KeyR')reload();if(e.code==='Digit1')switchWeapon(0);if(e.code==='Digit2')switchWeapon(1);if(e.code==='Digit3')switchWeapon(2);if(e.code==='KeyQ')useSuper();if(e.code==='KeyG')throwGrenade()});document.addEventListener('keyup',e=>keys[e.code]=false);
function resolveLocalObstacleCollisions(previousX,previousZ){for(let pass=0;pass<2;pass++){for(const o of obstacles){if(local.pos.y>=o.top)continue;const minX=o.x-o.hx-.58,maxX=o.x+o.hx+.58,minZ=o.z-o.hz-.58,maxZ=o.z+o.hz+.58;if(local.pos.x>minX&&local.pos.x<maxX&&local.pos.z>minZ&&local.pos.z<maxZ){const pushX=Math.min(local.pos.x-minX,maxX-local.pos.x),pushZ=Math.min(local.pos.z-minZ,maxZ-local.pos.z);if(pushX<pushZ){local.pos.x=previousX<=o.x?minX:maxX}else{local.pos.z=previousZ<=o.z?minZ:maxZ}}}}}
function moveLocal(dt){if(!local.pos)return;const speed=(keys.ShiftLeft||keys.ShiftRight?9:6.2)*(boosts.speed>0?1.45:1)*getEquippedSkinStats().speed;const forward=new THREE.Vector3(-Math.sin(local.yaw),0,-Math.cos(local.yaw)),right=new THREE.Vector3(Math.cos(local.yaw),0,-Math.sin(local.yaw)),wish=new THREE.Vector3();if(keys.KeyW)wish.add(forward);if(keys.KeyS)wish.sub(forward);if(keys.KeyD)wish.add(right);if(keys.KeyA)wish.sub(right);if(wish.lengthSq()>0){wish.normalize().multiplyScalar(speed*dt);const oldX=local.pos.x,oldZ=local.pos.z;local.pos.x=clamp(local.pos.x+wish.x,-ARENA_LIMIT,ARENA_LIMIT);local.pos.z=clamp(local.pos.z+wish.z,-ARENA_LIMIT,ARENA_LIMIT);resolveLocalObstacleCollisions(oldX,oldZ);tutorialMove+=wish.length()}local.vel.y-=20*dt;local.pos.y+=local.vel.y*dt;if(local.pos.y<=0){local.pos.y=0;local.vel.y=0;if(keys.Space&&!local.jumpLock){local.vel.y=8.2;local.jumpLock=true;tone(330,.1,'sine')}}if(!keys.Space)local.jumpLock=false;
 for(const pad of jumpPads){const dx=local.pos.x-pad.position.x,dz=local.pos.z-pad.position.z;if(dx*dx+dz*dz<2.7*2.7&&local.pos.y<.2&&local.vel.y<=.5){local.vel.y=15;showToast('ジャンプ台ブースト！');tone(780,.13,'triangle')}}
 local.pos.x=clamp(local.pos.x,-ARENA_LIMIT,ARENA_LIMIT);local.pos.z=clamp(local.pos.z,-ARENA_LIMIT,ARENA_LIMIT);camera.position.set(local.pos.x,1.72+local.pos.y,local.pos.z);camera.rotation.set(local.pitch,local.yaw,0,'YXZ');if(mode==='online'){const p=players.get(myId);if(p){p.pos.copy(local.pos);p.hp=local.hp}if(isHost)broadcast({type:'pose',id:myId,x:local.pos.x,z:local.pos.z,yaw:local.yaw,hp:local.hp})}
}
function switchWeapon(i){weaponIndex=i;$('weaponName').textContent=weapons[i].name;updateHUD();tone(480,.04)}
function reload(){const w=weapons[weaponIndex];if(reloadTimer>0||ammo[weaponIndex]>=w.mag||reserve[weaponIndex]<=0)return;reloadTimer=w.reload;showToast('リロード中...');tone(220,.08,'square')}
function finishReload(){const i=weaponIndex,w=weapons[i],need=w.mag-ammo[i],take=Math.min(need,reserve[i]);ammo[i]+=take;reserve[i]-=take;reloadTimer=0;updateHUD();tone(560,.06)}
function getDirection(spread=0){const d=new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion);if(spread){d.x+=rand(-spread,spread);d.y+=rand(-spread,spread);d.z+=rand(-spread,spread);d.normalize()}return d}
function shoot(){if(!gameStarted||paused||fireCooldown>0||reloadTimer>0)return;const w=weapons[weaponIndex];if(mode==='practice'||mode==='tutorial'){}else if(ammo[weaponIndex]<=0){reload();return}else ammo[weaponIndex]--;fireCooldown=w.rate*(boosts.rapid>0?.55:1);const muzzle=camera.position.clone(),damage=w.damage*(boosts.damage>0?1.6:1)*getEquippedSkinStats().attack;if(w.rocket){const dir=getDirection(w.spread);launchRocket(muzzle,dir,damage)}else{const rays=w.pellets||1;for(let k=0;k<rays;k++){const dir=getDirection(w.spread);raycaster.set(muzzle,dir);raycaster.far=w.range;const targets=bots.filter(b=>b.alive&&(!isTeamBattle()||b.team!==local.team)).map(b=>b.mesh);const hits=raycaster.intersectObjects(targets,true);if(hits.length){const bot=bots.find(b=>b.alive&&(!isTeamBattle()||b.team!==local.team)&&isChildOf(hits[0].object,b.mesh));if(bot)damageBot(bot,damage,null)}}spawnMuzzle()}if(mode==='online'){const dir=getDirection(0);const msg={type:'shotRequest',shooter:myId,weapon:weaponIndex,x:muzzle.x,y:muzzle.y,z:muzzle.z,dx:dir.x,dy:dir.y,dz:dir.z,damage};if(isHost)resolveOnlineShot(msg);else{const h=connections.get(hostId);if(h?.open)h.send(msg)}}local.super=clamp(local.super+2*getEquippedSkinStats().zGain,0,100);if(mode==='tutorial'&&tutorialStep===2){tutorialStep=3;showToast('命中！アイテムを集めてみよう')}updateHUD();tone(w.rocket?120:weaponIndex===1?150:260,.055,w.rocket?'sawtooth':'square',.025)}
function isChildOf(obj,parent){let n=obj;while(n){if(n===parent)return true;n=n.parent}return false}
function spawnShotFx(origin,dir,rocket=false){const end=origin.clone().add(dir.clone().multiplyScalar(rocket?5:2.4));const geometry=new THREE.BufferGeometry().setFromPoints([origin,end]);const line=new THREE.Line(geometry,new THREE.LineBasicMaterial({color:rocket?0xff8b42:0x8beeff,transparent:true,opacity:.9}));scene.add(line);particles.push({mesh:line,life:.09,max:.09,kind:'flash'});}
function spawnMuzzle(){const g=new THREE.Mesh(new THREE.SphereGeometry(.17,8,8),new THREE.MeshBasicMaterial({color:0xffd36b}));g.position.copy(camera.position).add(getDirection().multiplyScalar(.75));scene.add(g);particles.push({mesh:g,life:.07,max:.07,kind:'flash'});}
function damageBot(bot,amount,attacker=null){if(!bot||!bot.alive)return;if(attacker===null&&isTeamBattle()&&bot.team===local.team)return;if(attacker&&isTeamBattle()&&attacker.team!==null&&attacker.team===bot.team)return;bot.hp-=calculateBattleDamage(amount,attacker,bot,{attackIncluded:true});if(attacker===null)local.super=clamp(local.super+amount*.045*getEquippedSkinStats().zGain,0,100);spawnBurst(bot.mesh.position.clone().add(new THREE.Vector3(0,1,0)),0xffd36b,5);if(bot.hp<=0){bot.alive=false;bot.mesh.visible=false;bot.respawn=mode==='practice'||mode==='tutorial'?1.2:4.5;const reward=bot.dummy?0:bot.isBoss?250:100;if(attacker===null){local.score+=reward;local.kills++}else{attacker.score=(attacker.score||0)+reward;attacker.kills=(attacker.kills||0)+1}if(mode==='tutorial'&&tutorialStep>=2){tutorialStep=3}showToast((attacker?attacker.name:local.name)+' が '+bot.name+' を撃破！ +'+reward);tone(bot.isBoss?90:730,.22,'triangle');if(bot.isBoss){$('bossBar').style.display='none';local.super=100}else if(mode!=='practice'&&mode!=='tutorial'&&Math.random()<.32&&attacker===null)spawnItem(true)}updateHUD()}
function getBotTarget(bot){const candidates=[];if(local.alive&&(!isTeamBattle()||bot.team!==local.team))candidates.push({kind:'local',pos:local.pos});if(mode==='single'||mode==='online'){for(const other of bots){if(other===bot||!other.alive||other.dummy||other.isBoss&&mode!=='single')continue;if(isTeamBattle()&&other.team===bot.team)continue;candidates.push({kind:'bot',bot:other,pos:other.mesh.position})}}if(!candidates.length)return null;candidates.sort((a,b)=>bot.mesh.position.distanceToSquared(a.pos)-bot.mesh.position.distanceToSquared(b.pos));return candidates[0]}
function botAI(dt){const level=Number($('cpuLevel').value),difficulty=(level-1)/10;for(const b of bots){if(!b.alive){b.respawn-=dt;if(b.respawn<=0){b.alive=true;b.hp=b.maxHP;b.mesh.visible=true;b.mesh.position.copy(findOpenPosition(-39,39,.9));b.target.copy(findOpenPosition(-38,38,.5))}continue}if(b.dummy){b.mesh.rotation.y=Math.sin(performance.now()*.001+b.id.length)*.18;continue}const targetInfo=getBotTarget(b);if(!targetInfo)continue;const target=targetInfo.pos;const pos=b.mesh.position;const dx=target.x-pos.x,dz=target.z-pos.z,dist=Math.hypot(dx,dz);b.move-=dt;if(b.move<=0||b.mesh.position.distanceTo(b.target)<2||b.target.distanceTo(target)>18){b.move=rand(1.1,2.8);const angle=rand(0,Math.PI*2),radius=dist>14?rand(5,13):rand(4,9);b.target.set(clamp(target.x+Math.cos(angle)*radius,-40,40),0,clamp(target.z+Math.sin(angle)*radius,-40,40))}const mx=b.target.x-pos.x,mz=b.target.z-pos.z,moveDist=Math.hypot(mx,mz);if(moveDist>1){const vx=mx/moveDist,vz=mz/moveDist,sideX=-vz*b.strafe,sideZ=vx*b.strafe,speed=(b.isBoss?2.1:3.2+difficulty*2.5)*(b.skinStats?.speed||1);pos.x=clamp(pos.x+(vx+sideX*.22)*speed*dt,-42,42);pos.z=clamp(pos.z+(vz+sideZ*.22)*speed*dt,-42,42)}b.mesh.rotation.y=Math.atan2(dx,dz);b.attack-=dt;const aimLimit=.94-difficulty*.16;if(b.attack<=0&&dist<(b.isBoss?34:29)){b.attack=rand(1.5,2.5)-difficulty*.8;const dir=new THREE.Vector3(dx,0,dz).normalize(),view=new THREE.Vector3(0,0,1).applyAxisAngle(new THREE.Vector3(0,1,0),b.mesh.rotation.y);if(dir.dot(view)>aimLimit&&Math.random()<(.28+difficulty*.62)){const dmg=(b.isBoss?18:7+level*1.15)*(b.skinStats?.attack||1);if(targetInfo.kind==='local')hitLocal(dmg,b);else damageBot(targetInfo.bot,dmg,b);spawnEnemyShot(pos.clone().add(new THREE.Vector3(0,1.5,0)),target.clone().add(new THREE.Vector3(0,1,0)),b.teamColor|| (b.isBoss?0xff2e75:0xff9a50))}}}}
function hitLocal(amount,attacker=null){if(mode==='practice'||mode==='tutorial')return;if(attacker&&isTeamBattle()&&attacker.team===local.team)return;amount=calculateBattleDamage(amount,attacker,{isLocal:true},{attackIncluded:true});const block=Math.min(local.shield,amount);local.shield-=block;local.hp-=amount-block;damageEffect();if(local.hp<=0){local.hp=0;local.score=Math.max(0,local.score-25);if(attacker){attacker.score=(attacker.score||0)+100;attacker.kills=(attacker.kills||0)+1;showToast(attacker.name+' に撃破された！')}respawnLocal()}updateHUD()}
function damageEffect(){const f=$('damageFlash');f.classList.add('on');setTimeout(()=>f.classList.remove('on'),130);tone(100,.12,'sawtooth',.03)}
function respawnLocal(){local.hp=100;local.shield=0;local.pos.copy(findOpenPosition(-39,39,1.1));local.vel.set(0,0,0);local.super=clamp(local.super+10*getEquippedSkinStats().zGain,0,100);camera.position.set(local.pos.x,1.72,local.pos.z);showToast('復活！');updateHUD()}
function spawnEnemyShot(from,to,color){const dir=to.clone().sub(from).normalize();const mesh=new THREE.Mesh(new THREE.SphereGeometry(.12,8,8),new THREE.MeshBasicMaterial({color}));mesh.position.copy(from);scene.add(mesh);projectiles.push({mesh,vel:dir.clone().multiplyScalar(17),life:1.35,enemy:true,visualOnly:true,damage:0})}
function launchRocket(from,dir,damage){if(mode==='practice'||mode==='tutorial'){const target=from.clone().add(dir.clone().multiplyScalar(35));explode(target,damage,7);return}const mesh=new THREE.Mesh(new THREE.SphereGeometry(.22,10,10),new THREE.MeshStandardMaterial({color:0xff9b49,emissive:0xff3c00,emissiveIntensity:2}));mesh.position.copy(from).add(dir.clone().multiplyScalar(1));scene.add(mesh);projectiles.push({mesh,vel:dir.multiplyScalar(36),life:2.8,rocket:true,damage});spawnBurst(from,0xffa33b,4)}
function explode(pos,damage,radius){spawnBurst(pos,0xff873c,24,1.6);for(const b of bots){if(!b.alive||(isTeamBattle()&&b.team===local.team))continue;const d=b.mesh.position.distanceTo(pos);if(d<radius)damageBot(b,damage*(1-d/radius*.45),null)}if(mode==='online'){if(isHost)resolveOnlineSuper({shooter:myId,x:pos.x,z:pos.z});else connections.get(hostId)?.send({type:'superRequest',shooter:myId,x:pos.x,z:pos.z})}tone(80,.25,'sawtooth',.06)}
function throwGrenade(){if(local.grenades<=0){showToast('手榴弾がありません');return}local.grenades--;const d=getDirection();const p=camera.position.clone().add(d.clone().multiplyScalar(1));const mesh=new THREE.Mesh(new THREE.SphereGeometry(.22,12,10),mat(0x6dff9b,0x21d963,.3));mesh.position.copy(p);scene.add(mesh);projectiles.push({mesh,vel:d.multiplyScalar(13).add(new THREE.Vector3(0,5,0)),life:1.2,grenade:true,damage:85*getEquippedSkinStats().attack});updateHUD();tone(330,.08,'square')}
function useSuper(){if(local.super<100){showToast('必殺技にはゲージ100%が必要です');return}local.super=0;const pos=local.pos.clone();spawnBurst(pos.clone().add(new THREE.Vector3(0,1,0)),0x8c6bff,45,2.5);if(mode==='online'){if(isHost){resolveOnlineSuper({shooter:myId,x:pos.x,z:pos.z});broadcast({type:'superFx',x:pos.x,z:pos.z})}else connections.get(hostId)?.send({type:'superRequest',shooter:myId,x:pos.x,z:pos.z});}else{for(const b of bots){if(b.alive&&(!isTeamBattle()||b.team!==local.team)&&b.mesh.position.distanceTo(pos)<14)damageBot(b,(b.isBoss?180:150)*getEquippedSkinStats().attack,null)}}showEvent('スーパー衝撃波');showToast('必殺技を発動！');if(mode==='tutorial'&&tutorialStep===5){tutorialStep=6;showToast('チュートリアル完了！おめでとう！',2400)}tone(880,.3,'sawtooth',.08);updateHUD()}
function spawnBurst(pos,color,count=12,size=1){for(let i=0;i<count;i++){const mesh=new THREE.Mesh(new THREE.SphereGeometry(rand(.035,.12)*size,6,6),new THREE.MeshBasicMaterial({color,transparent:true}));mesh.position.copy(pos);scene.add(mesh);particles.push({mesh,vel:new THREE.Vector3(rand(-1,1),rand(-.2,1.4),rand(-1,1)).multiplyScalar(rand(3,9)),life:rand(.25,.8),max:.8,kind:'spark'})}}
function createItem(d,fromNet=false){const kinds={health:{c:0x50ff9a,label:'回復'},shield:{c:0x53baff,label:'盾'},speed:{c:0xffe45c,label:'加速'},rapid:{c:0xff63df,label:'連射'},damage:{c:0xff814f,label:'攻撃強化'},rocket:{c:0xa985ff,label:'ロケット'},super:{c:0x76f7ff,label:'必殺技'}};const k=d.kind||pick(Object.keys(kinds)),info=kinds[k]||kinds.health;const mesh=new THREE.Group();const cube=new THREE.Mesh(new THREE.OctahedronGeometry(.68,1),new THREE.MeshStandardMaterial({color:info.c,emissive:info.c,emissiveIntensity:1.25,metalness:.55,roughness:.22}));mesh.add(cube);const ring=new THREE.Mesh(new THREE.TorusGeometry(.8,.055,8,24),new THREE.MeshBasicMaterial({color:info.c}));ring.rotation.x=Math.PI/2;mesh.add(ring);mesh.position.set(d.x??rand(-37,37),1.25,d.z??rand(-37,37));mesh.userData={id:d.id||Math.random().toString(36).slice(2),kind:k};scene.add(mesh);items.push({mesh,id:mesh.userData.id,kind:k});}
function spawnItem(force=false){if(!force&&items.length>=7)return;const kind=pick(['health','shield','speed','rapid','damage','rocket','super']);const d={id:Math.random().toString(36).slice(2,10),kind,x:rand(-37,37),z:rand(-37,37)};createItem(d);if(mode==='online'&&isHost)broadcast({type:'itemSpawn',item:d})}
function removeItemById(id){const i=items.findIndex(x=>x.id===id);if(i>=0){const item=items[i];scene.remove(item.mesh);disposeObjectResources(item.mesh);items.splice(i,1)}}
function applyItem(k){if(mode==='tutorial'&&tutorialStep===3){tutorialStep=4;local.super=100;showToast('アイテム獲得！必殺技ゲージが満タン。Qキーで発動！')}else local.super=clamp(local.super+20*getEquippedSkinStats().zGain,0,100);if(k==='health'){local.hp=Math.min(100,local.hp+35);showToast('回復キット +35')}if(k==='shield'){local.shield=Math.min(100,local.shield+50);showToast('シールド +50')}if(k==='speed'){boosts.speed=12;showToast('移動速度アップ 12秒')}if(k==='rapid'){boosts.rapid=10;showToast('連射速度アップ 10秒')}if(k==='damage'){boosts.damage=10;showToast('攻撃力アップ 10秒')}if(k==='rocket'){reserve[2]+=6;showToast('ロケット弾 +6')}if(k==='super'){local.super=100;showToast('必殺技ゲージ最大！')}local.score+=5;updateHUD();tone(780,.1,'triangle')}
function updateItems(dt){itemTimer-=dt;if(itemTimer<=0){itemTimer=rand(8,14);if(items.length<7&&(mode!=='online'||isHost))spawnItem()}for(const it of [...items]){it.mesh.rotation.y+=dt*1.4;it.mesh.position.y=1.25+Math.sin(performance.now()*.002+it.mesh.position.x)*.18;const pos=local.pos;if(pos&&new THREE.Vector3(it.mesh.position.x,0,it.mesh.position.z).distanceTo(pos)<1.6){if(mode==='online'){const msg={type:'itemTaken',id:it.id,kind:it.kind,picker:myId};if(isHost){removeItemById(it.id);applyItem(it.kind);broadcast(msg)}else{connections.get(hostId)?.send(msg);removeItemById(it.id)}}else{removeItemById(it.id);applyItem(it.kind)}}}}
function updateProjectiles(dt){for(let i=projectiles.length-1;i>=0;i--){const p=projectiles[i];p.life-=dt;if(p.grenade){p.vel.y-=12*dt;p.mesh.position.addScaledVector(p.vel,dt);if(p.mesh.position.y<.25){p.mesh.position.y=.25;p.vel.y*=-.45;p.vel.x*=.7;p.vel.z*=.7}}else p.mesh.position.addScaledVector(p.vel,dt);if(p.enemy&&!p.visualOnly&&p.mesh.position.distanceTo(camera.position)<.8){hitLocal(p.damage);p.life=0}if(p.rocket&&p.life<2.55){for(const b of bots){if(b.alive&&(!isTeamBattle()||b.team!==local.team)&&b.mesh.position.distanceTo(p.mesh.position)<1.5){explode(p.mesh.position,p.damage,9);p.life=0;p.exploded=true;break}}}if(p.life<=0){if((p.rocket||p.grenade)&&!p.exploded)explode(p.mesh.position.clone(),p.damage||80,p.grenade?8:9);scene.remove(p.mesh);disposeObjectResources(p.mesh);projectiles.splice(i,1)}}}
function updateParticles(dt){for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=dt;if(p.vel)p.mesh.position.addScaledVector(p.vel,dt);if(p.kind==='spark')p.vel.y-=3*dt;if(p.mesh.material.opacity!==undefined)p.mesh.material.opacity=Math.max(0,p.life/p.max);if(p.life<=0){scene.remove(p.mesh);disposeObjectResources(p.mesh);particles.splice(i,1)}}}
function updateEvents(dt){eventTimer-=dt;if(eventTimer<=0){eventTimer=rand(47,65);eventActive=12;showEvent(pick(['エネルギー急上昇','イオン嵐','コア暴走']));spawnBurst(new THREE.Vector3(0,2,0),0x48eaff,30,1.5);for(const b of bots){if(b.alive&&b.mesh.position.length()<12)damageBot(b,b.isBoss?35:25)}if(local.pos.length()<12){local.super=clamp(local.super+25*getEquippedSkinStats().zGain,0,100);local.shield=clamp(local.shield+15,0,100);showToast('コア地帯：必殺技 +25 ／ シールド +15')}}if(eventActive>0)eventActive-=dt;const core=scene.userData.core;if(core){core.rotation.y+=dt*.6;core.rotation.x+=dt*.25;core.position.y=5+Math.sin(performance.now()*.001)*.65}}
function showEvent(t){$('eventBanner').textContent=t;$('eventBanner').classList.add('show');setTimeout(()=>$('eventBanner').classList.remove('show'),2200)}
function updateHUD(){if(!gameStarted&&$('hud').style.display==='none')return;$('hpText').textContent=Math.ceil(local.hp);$('hpBar').style.width=clamp(local.hp,0,100)+'%';$('shieldText').textContent=Math.ceil(local.shield);$('shieldBar').style.width=clamp(local.shield,0,100)+'%';$('scoreText').textContent=local.score;$('killText').textContent=local.kills;$('playerCountText').textContent=(mode==='online'?players.size:(mode==='practice'||mode==='tutorial'?1:bots.filter(b=>!b.dummy).length+1))+'/8';$('superText').textContent=Math.floor(local.super)+'%';$('superBar').style.width=local.super+'%';$('grenadeText').textContent=local.grenades;$('ammoText').textContent=mode==='practice'||mode==='tutorial'?'∞':ammo[weaponIndex];$('reserveText').textContent=mode==='practice'||mode==='tutorial'?'∞':reserve[weaponIndex];$('weaponName').textContent=weapons[weaponIndex].name;const teamHud=$('teamHud');if(isTeamBattle()&&local.team!==null){teamHud.style.display='block';$('teamText').textContent=TEAM_NAMES[local.team]+'チーム '+(getTeamTotals()[local.team]||0)+'点';$('teamText').style.color='#'+teamColor(local.team).toString(16).padStart(6,'0')}else teamHud.style.display='none';const ranked=[...players.values()].map(p=>({name:p.name,score:p.id===myId?local.score:p.score,me:p.id===myId,color:p.color||0x4edcff,team:null}));if(mode!=='online')ranked.push({name:local.name,score:local.score,me:true,color:0x4edcff,team:local.team});bots.filter(b=>!b.dummy).forEach(b=>ranked.push({name:b.name,score:b.score||0,me:false,color:b.color,team:b.team}));ranked.sort((a,b)=>b.score-a.score);$('leaderRows').innerHTML=ranked.slice(0,6).map((p,i)=>{const c=(Number(p.color)||0x4edcff).toString(16).padStart(6,'0').slice(-6),teamMark=isTeamBattle()&&p.team!==null?`<small style="color:#${teamColor(p.team).toString(16).padStart(6,'0')};font-weight:900">[${TEAM_NAMES[p.team]}]</small>`:'';return `<div class="leader-row ${p.me?'me':''}"><span><i class="rank-dot" style="--rank-color:#${c}"></i>${i+1}. ${escapeHTML(p.name)} ${teamMark}</span><b>${p.score}</b></div>`}).join('');const boss=bots.find(b=>b.isBoss);if(boss){$('bossBar').style.display='block';$('bossHPBar').style.width=clamp(boss.hp/boss.maxHP*100,0,100)+'%'}else $('bossBar').style.display='none'}
function escapeHTML(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function updateRadar(){const c=$('radar'),x=c.getContext('2d'),w=c.width,h=c.height;x.clearRect(0,0,w,h);x.fillStyle='#071726';x.fillRect(0,0,w,h);x.strokeStyle='#214761';x.lineWidth=1;for(let i=1;i<5;i++){x.beginPath();x.moveTo(i*w/5,0);x.lineTo(i*w/5,h);x.stroke();x.beginPath();x.moveTo(0,i*h/5);x.lineTo(w,i*h/5);x.stroke()}const sx=v=>w/2+v/ARENA*w*.44,sy=v=>h/2+v/ARENA*h*.44;x.fillStyle=isTeamBattle()?'#'+teamColor(local.team).toString(16).padStart(6,'0'):'#50eaff';x.beginPath();x.arc(sx(local.pos.x),sy(local.pos.z),4,0,Math.PI*2);x.fill();x.strokeStyle='#50eaff';x.beginPath();x.moveTo(sx(local.pos.x),sy(local.pos.z));x.lineTo(sx(local.pos.x-Math.sin(local.yaw)*5),sy(local.pos.z-Math.cos(local.yaw)*5));x.stroke();for(const b of bots){if(!b.alive)continue;const bx=sx(b.mesh.position.x),by=sy(b.mesh.position.z);if(isTeamBattle()&&b.team!==null){x.strokeStyle='#'+teamColor(b.team).toString(16).padStart(6,'0');x.lineWidth=2;x.beginPath();x.arc(bx,by,6,0,Math.PI*2);x.stroke()}x.fillStyle=b.isBoss?'#ff365e':b.dummy?'#9bb1bd':'#'+Number(b.color).toString(16).padStart(6,'0').slice(-6);x.beginPath();x.arc(bx,by,b.isBoss?5:4,0,Math.PI*2);x.fill()}for(const p of players.values()){if(p.id===myId)continue;x.fillStyle='#b18cff';x.beginPath();x.arc(sx(p.pos.x),sy(p.pos.z),3,0,Math.PI*2);x.fill()}}
function updateTimer(dt){if(matchSeconds>0){matchElapsed+=dt;const left=Math.max(0,matchSeconds-matchElapsed);$('timeText').textContent=String(Math.floor(left/60)).padStart(2,'0')+':'+String(Math.floor(left%60)).padStart(2,'0');if(left<=0&&!matchEnded)endMatch() }else $('timeText').textContent='∞';}
function updateTutorial(dt){if(mode!=='tutorial')return;if(tutorialStep===0){$('toast').textContent='手順1：WASDキーで移動してみよう';$('toast').classList.add('show');if(tutorialMove>4){tutorialStep=1;showToast('手順2：スペースキーでジャンプ！')}}else if(tutorialStep===1){if(local.pos.y>.5){tutorialStep=2;showToast('手順3：照準を合わせて左クリック！')}}else if(tutorialStep===3){$('toast').textContent='手順4：光るアイテムに近づいて取得！';$('toast').classList.add('show')}else if(tutorialStep===4&&local.super>=100){tutorialStep=5;showToast('手順5：Qキーで必殺技を発動！')}else if(tutorialStep===5){$('toast').textContent='手順5：Qキーで必殺技を発動！';$('toast').classList.add('show')}}
function pauseGame(){if(!gameStarted||matchEnded)return;paused=true;mouseDragActive=false;document.exitPointerLock?.();$('overlayCard').innerHTML=`<h2>⏸ 一時停止</h2><p>アリーナは一時停止中です。準備ができたら戦闘に戻りましょう。</p><div class="overlay-actions"><button class="primary" id="resumeBtn">戦闘に戻る</button><button id="menuBtn">タイトルへ戻る</button></div>`;$('overlay').classList.add('show');$('resumeBtn').onclick=()=>{paused=false;$('overlay').classList.remove('show');clock.getDelta();requestGamePointerLock();updatePointerHint()};$('menuBtn').onclick=returnToMenu}
function returnToMenu(){gameStarted=false;paused=false;keys={};mouseDragActive=false;document.exitPointerLock?.();updatePointerHint();$('overlay').classList.remove('show');$('hud').style.display='none';$('teamHud').style.display='none';$('menu').style.display='block';$('bossBar').style.display='none';if(mode==='online'&&isHost)broadcast({type:'chatEvent',text:'ホストが試合を終了しました'});}
function animate(){if(!gameStarted)return;requestAnimationFrame(animate);const frameDt=Math.min(clock.getDelta(),.045);if(hitStopRemaining>0)hitStopRemaining=Math.max(0,hitStopRemaining-frameDt);const dt=hitStopRemaining>0?0:frameDt;if(!paused){if(fireCooldown>0)fireCooldown-=dt;if(reloadTimer>0){reloadTimer-=dt;if(reloadTimer<=0)finishReload()}for(const k of Object.keys(boosts))boosts[k]=Math.max(0,boosts[k]-dt);moveLocal(dt);if(keys.Space&&local.pos.y===0&&local.vel.y===0){}botAI(dt);updateItems(dt);updateProjectiles(dt);updateParticles(dt);updateEvents(dt);updateTimer(dt);updateTutorial(dt);if(mode==='online'){lastNet+=dt;if(lastNet>.075){lastNet=0;if(!isHost){const h=connections.get(hostId);if(h?.open)h.send({type:'pose',id:myId,x:local.pos.x,z:local.pos.z,yaw:local.yaw,hp:local.hp})}else broadcast({type:'pose',id:myId,x:local.pos.x,z:local.pos.z,yaw:local.yaw,hp:local.hp})}}if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)$('toast').classList.remove('show')}updateHUD();if(Math.floor(matchElapsed*4)%2===0)updateRadar()}if(!paused&&cameraShakeRemaining>0&&local.pos){cameraShakeRemaining=Math.max(0,cameraShakeRemaining-frameDt);const shake=cameraShakeStrength*(cameraShakeRemaining/.24);camera.position.x=local.pos.x+(Math.random()-.5)*shake;camera.position.y=1.72+local.pos.y+(Math.random()-.5)*shake*.45;camera.position.z=local.pos.z+(Math.random()-.5)*shake}else if(!paused&&local.pos){camera.position.set(local.pos.x,1.72+local.pos.y,local.pos.z)}renderer.render(scene,camera)}
rendererClickHandler();function rendererClickHandler(){document.addEventListener('mousedown',e=>{if(e.button===0&&gameStarted&&!paused&&mouseLocked)shoot()});$('touchFire').addEventListener('touchstart',e=>{e.preventDefault();shoot()},{passive:false});$('touchDash').addEventListener('touchstart',e=>{e.preventDefault();keys.ShiftLeft=true},{passive:false});$('touchDash').addEventListener('touchend',()=>keys.ShiftLeft=false);$('touchSuper').addEventListener('touchstart',e=>{e.preventDefault();useSuper()},{passive:false});document.querySelectorAll('[data-key]').forEach(b=>{const k=b.dataset.key;b.addEventListener('touchstart',e=>{e.preventDefault();keys[k]=true},{passive:false});b.addEventListener('touchend',()=>keys[k]=false);b.addEventListener('mousedown',()=>keys[k]=true);b.addEventListener('mouseup',()=>keys[k]=false)})}
window.addEventListener('beforeunload',()=>{try{if(peer)peer.destroy()}catch(e){}});
// Keep the CPU combat and the local game completely available without creating an online room.

// ===== 本格対戦システム拡張：段階チュートリアル／補給箱／撃破目標／戦闘ログ =====
let tutorialLook=0,tutorialHit=0,tutorialWeaponChanged=false,targetScore=1000,killFeedQueue=[],lastSupplyDropAt=0;
let killStreak=0;
const TUTORIAL_STEPS=[
 {title:'移動してみよう',text:'W・A・S・Dキーを押して、アリーナ内を歩いてみよう。前後左右に移動できます。',cmd:'W A S D'},
 {title:'周囲を見回そう',text:'ゲーム画面をクリックしてマウスを固定し、マウスを動かして敵や補給地点を探そう。',cmd:'マウス移動'},
 {title:'ジャンプしよう',text:'障害物を避けたり、敵の射撃をかわしたりするためにジャンプしてみよう。',cmd:'SPACE'},
 {title:'練習ドローンを撃とう',text:'照準をドローンに合わせて左クリック。命中すると相手の体力が減ります。',cmd:'左クリック'},
 {title:'武器を切り替えよう',text:'ショットガンに切り替えてみよう。近距離では複数の弾を同時に発射できます。',cmd:'2'},
 {title:'手榴弾補給箱を拾おう',text:'緑色に光る箱まで移動し、近づいて手榴弾を3個補充しよう。',cmd:'箱に近づく'},
 {title:'手榴弾を投げよう',text:'手榴弾は放物線を描いて飛び、少し時間がたつと爆発します。味方の近くでは注意！',cmd:'G'},
 {title:'必殺技を発動しよう',text:'補給箱で満タンになった必殺技ゲージを使って、周囲の敵に強力な衝撃波を放とう。',cmd:'Q'},
 {title:'訓練完了！',text:'基本操作は習得できました。CPU対戦でチーム戦やアイテムを使いこなそう！',cmd:'おつかれさま！'}
];
function renderTutorialGuide(){const panel=$('tutorialGuide');if(!panel)return;if(mode!=='tutorial'){panel.style.display='none';return}panel.style.display='block';const idx=clamp(tutorialStep,0,8),step=TUTORIAL_STEPS[idx];$('tutorialStepCount').textContent=(idx+1)+' / 8';$('tutorialProgressBar').style.width=((idx+1)/8*100)+'%';$('tutorialStepTitle').textContent=step.title;$('tutorialStepText').textContent=step.text;$('tutorialCommand').textContent=step.cmd;if(idx===8)$('tutorialStepCount').textContent='完了';}
function setTutorialStep(step){if(mode!=='tutorial')return;tutorialStep=clamp(step,0,8);renderTutorialGuide();if(tutorialStep<8)showToast('訓練 '+(tutorialStep+1)+'/8：'+TUTORIAL_STEPS[tutorialStep].title,1900);else showToast('チュートリアル完了！ 全操作を習得しました。',3200)}
function addKillFeed(killer,target,tag='撃破'){const box=$('killFeed');if(!box)return;const row=document.createElement('div');row.className='kill-feed-entry';row.innerHTML='<b>'+escapeHTML(killer)+'</b>　'+escapeHTML(tag)+'　'+escapeHTML(target);box.prepend(row);while(box.children.length>4)box.removeChild(box.lastChild);setTimeout(()=>row.remove(),5200)}
function dropGrenadeBox(){if(!gameStarted||paused)return;if(performance.now()-lastSupplyDropAt<5000){showToast('補給箱の設置は5秒ごとにできます');return}if(local.grenades<3){showToast('補給箱を置くには手榴弾が3個必要です');return}if(mode==='online'&&!isHost){const h=connections.get(hostId);if(!h?.open){showToast('ホストとの接続がありません');return}}local.grenades-=3;lastSupplyDropAt=performance.now();const forward=new THREE.Vector3(-Math.sin(local.yaw),0,-Math.cos(local.yaw));const x=clamp(local.pos.x+forward.x*2.2,-ARENA_LIMIT,ARENA_LIMIT),z=clamp(local.pos.z+forward.z*2.2,-ARENA_LIMIT,ARENA_LIMIT);const d={id:'supply_'+Math.random().toString(36).slice(2,10),kind:'grenadeBox',x,z};createItem(d,true);if(mode==='online'){if(isHost)broadcast({type:'itemSpawn',item:d});else connections.get(hostId).send({type:'itemSpawn',item:d})}showToast('手榴弾補給箱を設置！ 近づくと+3個');updateHUD();tone(520,.12,'triangle')}
function resolveOnlineExplosion(d){if(!isHost||!d)return;const radius=Number(d.radius)||8,damage=Number(d.damage)||85,center=new THREE.Vector3(Number(d.x)||0,0,Number(d.z)||0);for(const p of players.values()){if(p.id===d.shooter||p.hp<=0)continue;const distance=Math.hypot(p.pos.x-center.x,p.pos.z-center.z);if(distance>=radius)continue;if(resolveOnlineParryImpact(p,d.shooter))continue;const amount=Math.max(1,Math.round(calculateBattleDamage(damage*(1-distance/radius*.55),players.get(d.shooter),p,{attackIncluded:true})));const before=p.hp;p.hp=Math.max(0,p.hp-amount);const dead=p.hp<=0;const msg={type:'damage',target:p.id,amount,shooter:d.shooter,dead};if(p.id===myId){local.hp=p.hp;damageEffect();if(dead){local.score=Math.max(0,local.score-1);respawnLocal()}}if(dead&&players.has(d.shooter)){const shooter=players.get(d.shooter);shooter.score+=100;shooter.kills+=1;if(shooter.id===myId){local.score=shooter.score;local.kills=shooter.kills;local.super=clamp(local.super+18*getEquippedSkinStats().zGain,0,100)}}broadcast(msg);if(dead&&p.id!==myId){p.hp=100;p.pos.set(rand(-25,25),0,rand(-25,25));p.mesh.position.copy(p.pos)} }broadcast({type:'explosionFx',x:center.x,z:center.z,radius});updateHUD()}
const __handleNetworkExpanded=handleNetwork;
handleNetwork=function(d,conn){if(d?.type==='explosionRequest'&&isHost){resolveOnlineExplosion(d);return}if(d?.type==='explosionFx'){spawnBurst(new THREE.Vector3(Number(d.x)||0,0,Number(d.z)||0),0xff873c,24,1.5);return}__handleNetworkExpanded(d,conn)};


// setupMatch の初期値を強化。訓練では手榴弾を使い切った状態から補給を体験する。
const __setupMatchExpanded=setupMatch;
setupMatch=function(){__setupMatchExpanded();targetScore=Number($('scoreLimit')?.value??1000);killStreak=0;lastSupplyDropAt=0;killFeedQueue=[];const feed=$('killFeed');if(feed)feed.innerHTML='';tutorialLook=0;tutorialHit=0;tutorialWeaponChanged=false;local.supplyCharges=0;if(mode==='tutorial'){local.grenades=0;local.super=0;for(const it of [...items])if(it.kind==='grenadeBox')removeItemById(it.id);createItem({id:'tutorial_grenade_supply',kind:'grenadeBox',x:5,z:-9},true);renderTutorialGuide()}else renderTutorialGuide();updateHUD()};

// 補給箱は他のアイテムと形を変え、遠くからでも判別できるようにする。
createItem=function(d,fromNet=false){const k=d.kind||'health';if(items.some(it=>it.id===(d.id||'')))return;const kinds={health:{c:0x50ff9a,label:'回復'},shield:{c:0x53baff,label:'盾'},speed:{c:0xffe45c,label:'加速'},rapid:{c:0xff63df,label:'連射'},damage:{c:0xff814f,label:'攻撃強化'},rocket:{c:0xa985ff,label:'ロケット'},super:{c:0x76f7ff,label:'必殺技'},grenadeBox:{c:0x45ff91,label:'手榴弾補給箱'}};const info=kinds[k]||kinds.health;const mesh=new THREE.Group();if(k==='grenadeBox'){const crate=new THREE.Mesh(new THREE.BoxGeometry(1.2,.9,1),new THREE.MeshStandardMaterial({color:0x167a44,emissive:0x0d9c4c,emissiveIntensity:1.15,metalness:.32,roughness:.36}));crate.position.y=.55;mesh.add(crate);const bandMat=new THREE.MeshStandardMaterial({color:0x9bffbc,emissive:0x32ff83,emissiveIntensity:.8});const band1=new THREE.Mesh(new THREE.BoxGeometry(1.24,.13,1.04),bandMat);band1.position.y=.55;mesh.add(band1);const crossV=new THREE.Mesh(new THREE.BoxGeometry(.18,.58,.07),new THREE.MeshBasicMaterial({color:0xffffff}));crossV.position.set(0,.58,-.54);mesh.add(crossV);const crossH=new THREE.Mesh(new THREE.BoxGeometry(.48,.16,.07),new THREE.MeshBasicMaterial({color:0xffffff}));crossH.position.set(0,.58,-.55);mesh.add(crossH);const label=nameSprite('手榴弾補給箱',0x67ff9a,'補給 +3');label.position.y=1.55;label.scale.set(2.5,.48,1);mesh.add(label)}else{const cube=new THREE.Mesh(new THREE.OctahedronGeometry(.68,1),new THREE.MeshStandardMaterial({color:info.c,emissive:info.c,emissiveIntensity:1.25,metalness:.55,roughness:.22}));mesh.add(cube)}const ring=new THREE.Mesh(new THREE.TorusGeometry(k==='grenadeBox'?1.05:.8,.055,8,24),new THREE.MeshBasicMaterial({color:info.c}));ring.rotation.x=Math.PI/2;ring.position.y=.08;mesh.add(ring);mesh.position.set(d.x??rand(-37,37),k==='grenadeBox'?.02:1.25,d.z??rand(-37,37));mesh.userData={id:d.id||Math.random().toString(36).slice(2),kind:k};scene.add(mesh);items.push({mesh,id:mesh.userData.id,kind:k,amount:3});return mesh};

spawnItem=function(force=false,kindOverride=null,point=null){if(!force&&items.length>=7)return null;const pool=['health','shield','speed','rapid','damage','rocket','super','grenadeBox'];const kind=kindOverride||pick(pool);const d={id:Math.random().toString(36).slice(2,10),kind,x:point?.x??rand(-37,37),z:point?.z??rand(-37,37)};createItem(d);if(mode==='online'&&isHost)broadcast({type:'itemSpawn',item:d});return d};

const __applyItemExpanded=applyItem;
applyItem=function(k){if(k==='grenadeBox'){const old=local.grenades;if(old>=9){showToast('手榴弾は最大9個です');return}local.grenades=Math.min(9,local.grenades+3);const gained=local.grenades-old;local.score+=5;if(mode==='tutorial'){local.super=100;if(tutorialStep===5)setTutorialStep(6)}showToast('手榴弾補給箱を回収！ 手榴弾 +'+gained+'個');updateHUD();tone(820,.13,'triangle');return}if(mode==='tutorial'){const saved=tutorialStep;tutorialStep=-1;__applyItemExpanded(k);tutorialStep=saved;return}__applyItemExpanded(k)};

// アイテムは全員の画面で同じように回転・浮遊し、取得時はホストを基準に同期。
updateItems=function(dt){itemTimer-=dt;if(itemTimer<=0){itemTimer=rand(8,14);if(items.length<7&&(mode!=='online'||isHost))spawnItem()}for(const it of [...items]){it.mesh.rotation.y+=dt*(it.kind==='grenadeBox'?.65:1.4);if(it.kind!=='grenadeBox')it.mesh.position.y=1.25+Math.sin(performance.now()*.002+it.mesh.position.x)*.18;else it.mesh.position.y=.02+Math.sin(performance.now()*.002+it.mesh.position.x)*.08;const pos=local.pos;if(pos&&Math.hypot(it.mesh.position.x-pos.x,it.mesh.position.z-pos.z)<(it.kind==='grenadeBox'?2.0:1.6)){if(mode==='online'){const msg={type:'itemTaken',id:it.id,kind:it.kind,picker:myId};if(isHost){removeItemById(it.id);applyItem(it.kind);broadcast(msg)}else{connections.get(hostId)?.send(msg);removeItemById(it.id)}}else{removeItemById(it.id);applyItem(it.kind)}}}};

// 手榴弾・ロケットの爆発は必殺技通信と分離。以前は爆発のたびにオンライン必殺技処理へ流れる可能性があった。
explode=function(pos,damage,radius){spawnBurst(pos,0xff873c,28,1.7);for(const b of bots){if(!b.alive||(isTeamBattle()&&b.team===local.team))continue;const dist=b.mesh.position.distanceTo(pos);if(dist<radius)damageBot(b,damage*(1-dist/radius*.45),null)}if(mode==='online'){const packet={type:'explosionRequest',shooter:myId,x:pos.x,z:pos.z,damage,radius};if(isHost)resolveOnlineExplosion(packet);else connections.get(hostId)?.send(packet)}tone(80,.25,'sawtooth',.06)};

const __throwGrenadeExpanded=throwGrenade;
throwGrenade=function(){const before=local.grenades;if(before<=0){showToast('手榴弾がありません。緑色の補給箱を探そう');return}__throwGrenadeExpanded();if(local.grenades===before-1){if(mode==='tutorial'&&tutorialStep===6)setTutorialStep(7);showToast('手榴弾を投擲！ 距離を取ろう',1300)}};

// CPU撃破時に補給箱を落とし、連続撃破には小さな報酬を付与。
const __damageBotExpanded=damageBot;
damageBot=function(bot,amount,attacker=null){if(!bot||!bot.alive)return;const wasAlive=bot.alive,oldHp=bot.hp;__damageBotExpanded(bot,amount,attacker);if(mode==='tutorial'&&tutorialStep===3&&bot.dummy&&bot.hp<oldHp){tutorialHit++;setTutorialStep(4)}if(wasAlive&&!bot.alive&&!bot.dummy&&!bot.isBoss){if(attacker===null){killStreak++;if(killStreak===3){local.score+=25;showEvent('3連続撃破！');showToast('3連続撃破ボーナス +25点')}else if(killStreak===5){local.grenades=Math.min(9,local.grenades+1);showEvent('5連続撃破！');showToast('5連続撃破報酬：手榴弾 +1')}addKillFeed(local.name,bot.name,'撃破')}else addKillFeed(attacker.name,bot.name,'撃破');if(mode!=='tutorial'&&mode!=='practice'&&Math.random()<.38)spawnItem(true,'grenadeBox',{x:bot.mesh.position.x,z:bot.mesh.position.z})}updateHUD()};

const __hitLocalExpanded=hitLocal;
hitLocal=function(amount,source=null){killStreak=0;__hitLocalExpanded(amount,source)};

// 分かりやすいチュートリアル進行。各ステップは実際の操作を検知して進む。
const __moveLocalExpanded=moveLocal;
moveLocal=function(dt){__moveLocalExpanded(dt);if(mode==='tutorial'&&tutorialStep===0&&tutorialMove>3.2)setTutorialStep(1);if(mode==='tutorial'&&tutorialStep===2&&local.pos&&local.pos.y>.35)setTutorialStep(3)};
const __mouseMoveExpanded=onMouseMove;
onMouseMove=function(e){__mouseMoveExpanded(e);if(mode==='tutorial'&&tutorialStep===1&&(mouseLocked||e.buttons===1)){tutorialLook+=Math.abs(e.movementX||0)+Math.abs(e.movementY||0);if(tutorialLook>65)setTutorialStep(2)}};
const __switchWeaponExpanded=switchWeapon;
switchWeapon=function(i){__switchWeaponExpanded(i);if(mode==='tutorial'&&tutorialStep===4&&i===1){tutorialWeaponChanged=true;setTutorialStep(5)}};
const __shootExpanded=shoot;
shoot=function(){if(mode==='tutorial'&&tutorialStep===3){const before=bots.reduce((n,b)=>n+(b.dummy?b.hp:0),0);__shootExpanded();const after=bots.reduce((n,b)=>n+(b.dummy?b.hp:0),0);if(after<before&&tutorialStep===3)setTutorialStep(4);return}__shootExpanded()};
const __useSuperExpanded=useSuper;
useSuper=function(){const before=local.super;__useSuperExpanded();if(mode==='tutorial'&&tutorialStep===7&&before>=100){setTutorialStep(8)}};
updateTutorial=function(){};
$('tutorialCollapse').onclick=()=>{$('tutorialGuide').classList.toggle('collapsed');$('tutorialCollapse').textContent=$('tutorialGuide').classList.contains('collapsed')?'ガイドを開く':'ガイドを小さくする'};

// 試合中のコマンド表。Zで開き、ボタンまたはESCで戦闘へ戻る。
function showInGameCommands(){
 if(!gameStarted||paused)return;
 paused=true;document.exitPointerLock?.();
 const rows=[
  ['W A S D','移動','move'],['マウス','視点・照準','view'],
  ['左クリック','パンチ／銃器モードでは射撃','punch'],['右クリック','キック（長いリーチ・大ダメージ）','kick'],
  ['E','ガード／0.25秒以内のジャストガード','guard'],['C','格闘モード／銃器モード切替','mode'],
  ['SPACE','ジャンプ','jump'],['SHIFT','ダッシュ','dash'],['R','リロード','reload'],
  ['1・2・3','ライフル／ショットガン／ロケット（タッチ画面にも表示）','weapon'],['C／タッチ切替','格闘・銃器モード切替','mode'],['R／タッチ装填','リロード','reload'],['0','素手に戻る','view'],
  ['G','手榴弾を投げる','grenade'],['Q','必殺技（ゲージ100%）','super'],['Z','このコマンド表を開く','table'],['ESC','一時停止','view']
 ];
 $('overlayCard').innerHTML=`<h2>📖 格闘コマンド表</h2><p>色付きのキー表示と説明を対応させています。</p><div class="command-modal-grid">${rows.map(r=>`<div class="command-modal-row"><kbd class="keycap key-${r[2]}">${r[0]}</kbd><span>${r[1]}</span></div>`).join('')}</div><p class="command-modal-note">緑色の手榴弾補給箱はアリーナ内のランダムな場所に不定期で出現します。近づくと手榴弾が3個増えます。</p><div class="overlay-actions"><button class="primary" id="commandResume">戦闘に戻る</button></div>`;
 $('overlay').classList.add('show');$('commandResume').onclick=()=>{paused=false;$('overlay').classList.remove('show');clock.getDelta();requestGamePointerLock();updatePointerHint()};
}
$('commandsBtn').onclick=()=>$('commandPanel').open=!$('commandPanel').open;
document.addEventListener('keydown',e=>{if(!gameStarted||paused)return;if(e.code==='KeyZ'&&!e.repeat){e.preventDefault();showInGameCommands()}});
$('touchGrenade').addEventListener('touchstart',e=>{e.preventDefault();throwGrenade()},{passive:false});
if($('touchMode'))$('touchMode').addEventListener('touchstart',e=>{e.preventDefault();if(gameStarted&&!paused)toggleCombatStyle()},{passive:false});
if($('touchReload'))$('touchReload').addEventListener('touchstart',e=>{e.preventDefault();if(gameStarted&&!paused)reload()},{passive:false});
if($('touchWeapon1'))$('touchWeapon1').addEventListener('touchstart',e=>{e.preventDefault();if(gameStarted&&!paused)switchWeapon(0)},{passive:false});
if($('touchWeapon2'))$('touchWeapon2').addEventListener('touchstart',e=>{e.preventDefault();if(gameStarted&&!paused)switchWeapon(1)},{passive:false});
if($('touchWeapon3'))$('touchWeapon3').addEventListener('touchstart',e=>{e.preventDefault();if(gameStarted&&!paused)switchWeapon(2)},{passive:false});

// 得点目標を設け、時間制限なしでも明確な試合終了条件を作る。

const __updateHUDExtended=updateHUD;
updateHUD=function(){__updateHUDExtended();const goal=$('targetScoreHud');if(!goal)return;if(targetScore<=0){goal.textContent='得点目標なし';return}let current=0;if(isTeamBattle())current=getTeamTotals()[local.team]||0;else current=Math.max(local.score,...bots.filter(b=>!b.dummy).map(b=>b.score||0),...[...players.values()].map(p=>p.score||0));goal.textContent='目標 '+targetScore.toLocaleString()+'点 ／ 首位 '+current.toLocaleString()+'点'};
const __updateTimerExpanded=updateTimer;
updateTimer=function(dt){__updateTimerExpanded(dt);if(!gameStarted||matchEnded||targetScore<=0)return;let top=0;if(isTeamBattle()){top=Math.max(...getTeamTotals().slice(0,getTeamCount()))}else{top=Math.max(local.score,...bots.filter(b=>!b.dummy).map(b=>b.score||0),...[...players.values()].map(p=>p.score||0))}if(top>=targetScore){showEvent('得点目標達成！');endMatch()}};


// ===== 格闘アクション大改造：パンチ／キック／ガード／銃器切替／ランダム補給 =====
let combatStyle='melee', meleePunchCooldown=0, meleeKickCooldown=0, meleeComboStep=0, meleeComboWindow=0;
let meleeView=null, meleeFistParts=null, meleeGunView=null, meleeBootView=null, meleeViewKind='', meleeViewTimer=0;
let meleeAnimQueue=[], meleeGuardProgress=0, meleeGuardToastAt=0, grenadeCrateTimer=rand(24,38), rareCrateAnnounced=false;

function combatBanner(text,kind='melee'){
 const el=$('combatModeBanner'); if(!el)return; el.textContent=text; el.className='combat-mode-banner'+(kind==='gun'?' gun':kind==='guard'?' guard':'');
}
function updateCombatHUD(){
 const name=$('weaponName'),ammoPanel=$('ammoPanel'),fire=$('touchFire');
 if(name)name.textContent=combatStyle==='melee'?'素手格闘':weapons[weaponIndex].name;
 if(ammoPanel)ammoPanel.style.display=combatStyle==='gun'?'block':'none';
 if(fire)fire.textContent=combatStyle==='melee'?'パンチ':'射撃';
 const melee=combatStyle==='melee';
 const setTouchVisible=(id,visible)=>{const el=$(id);if(el)el.style.display=visible?'':'none'};
 setTouchVisible('touchKick',melee);setTouchVisible('touchGuard',melee);
 setTouchVisible('touchReload',!melee);
 setTouchVisible('touchWeapon1',!melee);setTouchVisible('touchWeapon2',!melee);setTouchVisible('touchWeapon3',!melee);
 const modeButton=$('touchMode');if(modeButton)modeButton.textContent=melee?'銃器へ':'格闘へ';
 [['touchWeapon1',0],['touchWeapon2',1],['touchWeapon3',2]].forEach(([id,i])=>{const el=$(id);if(el){el.classList.toggle('active',weaponIndex===i);el.setAttribute('aria-pressed',String(weaponIndex===i))}});
 if($('crosshair'))$('crosshair').classList.toggle('gun-active',combatStyle==='gun');
 if(combatStyle==='gun')combatBanner('銃器モード・'+weapons[weaponIndex].name,'gun');
 else if(keys.KeyE)combatBanner('ガード中・被ダメージ軽減','guard');
 else combatBanner('格闘モード・素手','melee');
}
function makeViewModel(){
 if(meleeView||!camera)return;
 meleeView=new THREE.Group(); meleeView.renderOrder=999;
 const armMat=new THREE.MeshStandardMaterial({color:0x263e5c,metalness:.72,roughness:.28,depthTest:false});
 const gloveMat=new THREE.MeshStandardMaterial({color:0xffb34f,emissive:0x7a3100,emissiveIntensity:.55,metalness:.45,roughness:.24,depthTest:false});
 const trimMat=new THREE.MeshBasicMaterial({color:0x5ceaff,depthTest:false});
 const fists=[];
 for(const side of [-1,1]){
   const arm=new THREE.Mesh(new THREE.BoxGeometry(.22,.48,.24),armMat); arm.position.set(side*.38,-.52,-.76); arm.rotation.x=-.18; arm.frustumCulled=false; meleeView.add(arm);
   const fist=new THREE.Mesh(new THREE.IcosahedronGeometry(.19,1),gloveMat); fist.position.set(side*.38,-.34,-.9); fist.frustumCulled=false; meleeView.add(fist);
   const stripe=new THREE.Mesh(new THREE.BoxGeometry(.24,.055,.26),trimMat); stripe.position.set(side*.38,-.43,-.78); stripe.frustumCulled=false; meleeView.add(stripe);
   fists.push({arm,fist,stripe,side,baseArm:arm.position.clone(),baseFist:fist.position.clone(),baseStripe:stripe.position.clone()});
 }
 meleeFistParts=fists;
 meleeGunView=new THREE.Group();
 const gunMat=new THREE.MeshStandardMaterial({color:0x172b42,metalness:.82,roughness:.22,depthTest:false});
 const gunGlow=new THREE.MeshBasicMaterial({color:0x52eaff,depthTest:false});
 const body=new THREE.Mesh(new THREE.BoxGeometry(.24,.22,.72),gunMat);body.position.set(.36,-.43,-.96);meleeGunView.add(body);
 const barrel=new THREE.Mesh(new THREE.BoxGeometry(.105,.105,.58),gunMat);barrel.position.set(.36,-.39,-1.55);meleeGunView.add(barrel);
 const grip=new THREE.Mesh(new THREE.BoxGeometry(.14,.3,.18),gunMat);grip.position.set(.36,-.66,-.78);grip.rotation.x=-.28;meleeGunView.add(grip);
 const rail=new THREE.Mesh(new THREE.BoxGeometry(.13,.035,.45),gunGlow);rail.position.set(.36,-.31,-1.02);meleeGunView.add(rail);
 meleeView.add(meleeGunView);
 meleeBootView=new THREE.Group();
 const bootMat=new THREE.MeshStandardMaterial({color:0xffa64d,emissive:0x6b2600,emissiveIntensity:.5,metalness:.5,roughness:.25,depthTest:false});
 const boot=new THREE.Mesh(new THREE.BoxGeometry(.32,.23,.62),bootMat);boot.position.set(.15,-.52,-1.05);meleeBootView.add(boot);
 const sole=new THREE.Mesh(new THREE.BoxGeometry(.34,.06,.64),trimMat);sole.position.set(.15,-.64,-1.05);meleeBootView.add(sole);
 meleeView.add(meleeBootView);meleeBootView.visible=false;
 camera.add(meleeView);scene.add(camera);
 updateCombatHUD();
}
const __initWorldForMelee=initWorld;
initWorld=function(){__initWorldForMelee();makeViewModel();if(typeof applyEquippedNeonSkin==='function')applyEquippedNeonSkin()};
const __makeAvatarForMelee=makeAvatar;
makeAvatar=function(...args){const g=__makeAvatarForMelee(...args);if(g&&g.children.length>=5)g.userData.meleeParts={leftArm:g.children[1],rightArm:g.children[2],leftLeg:g.children[3],rightLeg:g.children[4]};return g};
function animateModelAttack(mesh,kind){
 const parts=mesh?.userData?.meleeParts;if(!parts)return;
 const part=kind==='kick'?parts.rightLeg:(meleeComboStep%2?parts.rightArm:parts.leftArm);
 const axis='x',from=part.rotation[axis],to=kind==='kick'?-1.15:-1.65;
 meleeAnimQueue.push({part,axis,from,to,time:0,duration:kind==='kick'?.42:.28});
}
function updateMeleeAnimations(dt){
 for(let i=meleeAnimQueue.length-1;i>=0;i--){const a=meleeAnimQueue[i];a.time+=dt;const t=clamp(a.time/a.duration,0,1);const pulse=t<.42?t/.42:(1-t)/.58;a.part.rotation[a.axis]=a.from+(a.to-a.from)*Math.max(0,pulse);if(t>=1){a.part.rotation[a.axis]=a.from;meleeAnimQueue.splice(i,1)}}
}
function updateMeleeView(dt){
 if(!meleeView)return;
 meleePunchCooldown=Math.max(0,meleePunchCooldown-dt);meleeKickCooldown=Math.max(0,meleeKickCooldown-dt);meleeComboWindow=Math.max(0,meleeComboWindow-dt);
 if(meleeComboWindow<=0)meleeComboStep=0;
 if(meleeViewTimer>0)meleeViewTimer=Math.max(0,meleeViewTimer-dt);
 const active=meleeViewTimer>0,progress=active?1-meleeViewTimer/(meleeViewKind==='kick'?.42:.28):0,pulse=active?Math.sin(Math.PI*clamp(progress,0,1)):0;
 if(meleeGunView)meleeGunView.visible=combatStyle==='gun';
 for(const f of (meleeFistParts||[])){
   const isActive=meleeViewKind==='punch'&&active&&f.side===(meleeComboStep%2?1:-1);
   const reach=isActive?pulse*.58:0;
   f.arm.position.set(f.baseArm.x+(isActive?pulse*.05:0),f.baseArm.y,f.baseArm.z-reach*.55);
   f.fist.position.set(f.baseFist.x+(isActive?pulse*.12:0),f.baseFist.y,f.baseFist.z-reach);
   f.stripe.position.set(f.baseStripe.x,f.baseStripe.y,f.baseStripe.z-reach*.55);
   const show=combatStyle==='melee'&&!(meleeViewKind==='kick'&&active);
   f.arm.visible=show;f.fist.visible=show;f.stripe.visible=show;
 }
 if(meleeBootView){meleeBootView.visible=combatStyle==='melee'&&meleeViewKind==='kick'&&active;meleeBootView.position.set(.0,-pulse*.16,-pulse*.55)}
}
function showMeleeFlash(color=0xffd17a){const el=$('meleeFlash');if(!el)return;el.style.borderColor='#'+color.toString(16).padStart(6,'0');el.style.boxShadow='0 0 22px #'+color.toString(16).padStart(6,'0');el.classList.remove('show');void el.offsetWidth;el.classList.add('show')}
function meleeForward(yaw=local.yaw){return new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw)).normalize()}
function findMeleeBotTarget(range,cone){
 const origin=new THREE.Vector3(local.pos.x,0,local.pos.z),forward=meleeForward();let best=null,bestDist=Infinity;
 for(const b of bots){if(!b.alive)continue;if(isTeamBattle()&&b.team===local.team)continue;const p=b.mesh.position.clone();p.y=0;const delta=p.sub(origin),dist=delta.length();if(dist<.001||dist>range)continue;if(forward.dot(delta.normalize())<cone)continue;if(dist<bestDist){best=b;bestDist=dist}}
 return best;
}
let hitStopRemaining=0,cameraShakeRemaining=0,cameraShakeStrength=0;
function triggerHitFeedback(amount,kind='punch'){
 hitStopRemaining=Math.max(hitStopRemaining,kind==='kick'?.085:.052);
 cameraShakeRemaining=kind==='kick'?.24:.17;cameraShakeStrength=kind==='kick'?.34:.22;
 const layer=$('hitNumberLayer');if(layer){const node=document.createElement('span');node.className='hit-number'+(kind==='kick'?' kick':'');node.style.left=(50+(Math.random()-.5)*13)+'%';node.innerHTML='<small>'+(kind==='kick'?'HEAVY HIT':'HIT')+'</small>−'+Math.max(1,Math.round(amount));layer.appendChild(node);setTimeout(()=>node.remove(),700)}
 showMeleeFlash(kind==='kick'?0xff8c3c:0xffd36b);tone(kind==='kick'?105:235,kind==='kick'?.13:.075,kind==='kick'?'sawtooth':'square',kind==='kick'?.065:.045);
}
function doLocalMelee(kind){
 if(!gameStarted||paused||!local.alive||combatStyle!=='melee'||keys.KeyE)return;
 const isKick=kind==='kick';if(isKick?meleeKickCooldown>0:meleePunchCooldown>0)return;
 if(isKick)meleeKickCooldown=.78;else{meleePunchCooldown=.31;meleeComboStep=meleeComboWindow>0?(meleeComboStep%3)+1:1;meleeComboWindow=1.05}
 meleeViewKind=kind;meleeViewTimer=isKick?.42:.28;const target=findMeleeBotTarget(isKick?3.85:3.05,isKick?.08:.16);
 if(target){recordProfileComboHit();const damage=(isKick?42:([0,19,25,35][meleeComboStep]||19))*getEquippedSkinStats().attack;damageBot(target,damage,null);triggerHitFeedback(damage,kind);const f=meleeForward();target.mesh.position.x=clamp(target.mesh.position.x+f.x*(isKick?1.55:.55),-ARENA_LIMIT,ARENA_LIMIT);target.mesh.position.z=clamp(target.mesh.position.z+f.z*(isKick?1.55:.55),-ARENA_LIMIT,ARENA_LIMIT);spawnBurst(target.mesh.position.clone().add(new THREE.Vector3(0,1.05,0)),isKick?0xff9c4e:0xffd16e,isKick?18:10,isKick?1.3:1);showMeleeFlash(isKick?0xff8c3c:0xffd36b);if(!isKick&&meleeComboStep===3){showToast('三連パンチ！ コンボ成功',900);local.super=clamp(local.super+8*getEquippedSkinStats().zGain,0,100)}else showToast(isKick?'キック命中！':'パンチ命中！',650);}
 else{spawnBurst(camera.position.clone().add(meleeForward().multiplyScalar(isKick?2.2:1.7)).add(new THREE.Vector3(0,-.15,0)),0x82dfff,5,.55);showMeleeFlash(0x82dfff)}
 if(mode==='tutorial'&&tutorialStep===4&&isKick&&target)setTutorialStep(5);
 if(mode==='online'){
   const packet={type:'meleeRequest',shooter:myId,kind,yaw:local.yaw,combo:meleeComboStep};
   if(isHost)resolveOnlineMelee(packet);else{const h=connections.get(hostId);if(h?.open)h.send(packet);else showToast('ホストとの接続がありません')}
 }
 updateHUD();tone(isKick?125:kind==='punch'?210:180,isKick?.13:.075,isKick?'sawtooth':'square',.045);
}
function punch(){doLocalMelee('punch')}
function kick(){doLocalMelee('kick')}
function toggleCombatStyle(force){
 const next=force|| (combatStyle==='melee'?'gun':'melee');combatStyle=next;
 if(combatStyle==='melee'){showToast('格闘モード：パンチ・キック・ガード',1100)}else{showToast('銃器モード：'+weapons[weaponIndex].name,1100)}
 updateCombatHUD();updateHUD();
}
const __switchWeaponOldMelee=switchWeapon;
switchWeapon=function(i){weaponIndex=clamp(Number(i)||0,0,weapons.length-1);combatStyle='gun';$('weaponName').textContent=weapons[weaponIndex].name;updateCombatHUD();updateHUD();tone(480,.04)};
const __shootBeforeMelee=shoot;
shoot=function(){if(combatStyle==='melee'){punch();return}__shootBeforeMelee()};
const __spawnEnemyShotBeforeMelee=spawnEnemyShot;
spawnEnemyShot=function(from,to,color){if(from&&to&&from.distanceTo(to)<4.9)return;__spawnEnemyShotBeforeMelee(from,to,color)};
const __botAIBeforeMelee=botAI;
botAI=function(dt){
 __botAIBeforeMelee(dt);
 if(mode==='practice'||mode==='tutorial')return;
 for(const b of bots){if(!b.alive||b.dummy)continue;const info=getBotTarget(b);if(!info)continue;const target=info.pos,dx=target.x-b.mesh.position.x,dz=target.z-b.mesh.position.z,dist=Math.hypot(dx,dz);b.meleeCooldown=(b.meleeCooldown??rand(.2,.8))-dt;
   if(dist<8&&dist>2.15){const step=(2.4+(Number(b.level)||1)*.11)*(b.skinStats?.speed||1)*dt;b.mesh.position.x=clamp(b.mesh.position.x+dx/dist*step,-ARENA_LIMIT,ARENA_LIMIT);b.mesh.position.z=clamp(b.mesh.position.z+dz/dist*step,-ARENA_LIMIT,ARENA_LIMIT)}
   if(dist<=3.45&&b.meleeCooldown<=0){b.meleeCooldown=rand(.72,1.12);const amount=(b.isBoss?24:10+(Number(b.level)||1)*1.45)*(b.skinStats?.attack||1);animateModelAttack(b.mesh,Math.random()<.28?'kick':'punch');if(info.kind==='local')hitLocal(amount,b);else if(info.kind==='bot')damageBot(info.bot,amount,b);spawnBurst(b.mesh.position.clone().add(new THREE.Vector3(0,1,0)),b.color,5,.6)}
 }
};
const __makeAvatarAnimationBase=makeAvatar;
// CPU models created after this point carry named limb references for visible strike animation.
makeAvatar=function(...args){const m=__makeAvatarAnimationBase(...args);if(m?.children?.length>=5)m.userData.meleeParts={leftArm:m.children[1],rightArm:m.children[2],leftLeg:m.children[3],rightLeg:m.children[4]};return m};
const __hitLocalBeforeGuard=hitLocal;
hitLocal=function(amount,attacker=null){amount/=getEquippedSkinStats().defense;if(keys.KeyE){amount*=.32;if(performance.now()-meleeGuardToastAt>1700){meleeGuardToastAt=performance.now();showToast('ガード成功！ ダメージを軽減',650);tone(520,.04,'triangle')}}return __hitLocalBeforeGuard(amount,attacker)};
const __updateParticlesBeforeMelee=updateParticles;
updateParticles=function(dt){__updateParticlesBeforeMelee(dt);updateMeleeView(dt);updateMeleeAnimations(dt);if(mode==='tutorial'&&tutorialStep===5&&keys.KeyE){meleeGuardProgress+=dt;if(meleeGuardProgress>0.85){meleeGuardProgress=0;setTutorialStep(6)}}else if(mode==='tutorial'&&tutorialStep===5&&!keys.KeyE)meleeGuardProgress=0};
const __updateHUDBeforeMelee=updateHUD;
updateHUD=function(){__updateHUDBeforeMelee();updateCombatHUD()};
const __setupMatchBeforeMelee=setupMatch;
setupMatch=function(){__setupMatchBeforeMelee();profileComboCount=0;profileComboAt=0;combatStyle='melee';meleePunchCooldown=meleeKickCooldown=meleeComboStep=meleeComboWindow=0;meleeViewKind='';meleeViewTimer=0;meleeGuardProgress=0;grenadeCrateTimer=rand(22,34);if(meleeView)meleeView.visible=true;updateCombatHUD();updateHUD()};

// 手榴弾補給箱はプレイヤーが設置せず、アリーナのランダム地点に不定期出現。
function dropGrenadeBox(){showToast('補給箱はアリーナ内に不定期で出現します。緑色の箱を探そう！',2200)}
const __spawnItemBeforeRareCrate=spawnItem;
spawnItem=function(force=false,kindOverride=null,point=null){
 if(kindOverride==='grenadeBox'){
   if(items.some(it=>it.kind==='grenadeBox'))return null;
   const spot={x:rand(-36,36),z:rand(-36,36)};
   return __spawnItemBeforeRareCrate(true,'grenadeBox',spot);
 }
 if(!kindOverride){const pool=['health','shield','speed','rapid','damage','rocket','super'];const kind=pick(pool);const d={id:Math.random().toString(36).slice(2,10),kind,x:rand(-37,37),z:rand(-37,37)};createItem(d);if(mode==='online'&&isHost)broadcast({type:'itemSpawn',item:d});return d}
 return __spawnItemBeforeRareCrate(force,kindOverride,point)
};
const __updateItemsBeforeRareCrate=updateItems;
updateItems=function(dt){
 itemTimer-=dt;if(itemTimer<=0){itemTimer=rand(9,15);if(items.length<7&&(mode!=='online'||isHost))spawnItem()}
 if(mode!=='tutorial'){
   grenadeCrateTimer-=dt;
   if(grenadeCrateTimer<=0){grenadeCrateTimer=rand(30,48);if(!items.some(it=>it.kind==='grenadeBox')&&(mode!=='online'||isHost)){spawnItem(true,'grenadeBox');showEvent('手榴弾補給箱が出現！');if(mode==='online'&&isHost)broadcast({type:'chatEvent',text:'緑色の手榴弾補給箱がアリーナに出現！'})}}
 }
 for(const it of [...items]){
   it.mesh.rotation.y+=dt*(it.kind==='grenadeBox'?.75:1.4);
   if(it.kind!=='grenadeBox')it.mesh.position.y=1.25+Math.sin(performance.now()*.002+it.mesh.position.x)*.18;
   else it.mesh.position.y=.02+Math.sin(performance.now()*.002+it.mesh.position.x)*.08;
   const pos=local.pos;if(pos&&Math.hypot(it.mesh.position.x-pos.x,it.mesh.position.z-pos.z)<(it.kind==='grenadeBox'?2.0:1.6)){
     if(mode==='online'){const msg={type:'itemTaken',id:it.id,kind:it.kind,picker:myId};if(isHost){removeItemById(it.id);applyItem(it.kind);broadcast(msg)}else{connections.get(hostId)?.send(msg);removeItemById(it.id)}}
     else{removeItemById(it.id);applyItem(it.kind)}
   }
 }
};
const __applyItemBeforeMelee=applyItem;
applyItem=function(k){if(k==='grenadeBox'){const old=local.grenades;local.grenades=Math.min(9,local.grenades+3);const gained=local.grenades-old;if(gained>0){local.score+=5;showToast('補給箱を回収！ 手榴弾 +'+gained+'個');tone(820,.13,'triangle')}else showToast('手榴弾は最大9個です');if(mode==='tutorial'&&tutorialStep===6)setTutorialStep(7);updateHUD();return}__applyItemBeforeMelee(k)};
const __throwGrenadeBeforeMelee=throwGrenade;
throwGrenade=function(){const before=local.grenades;__throwGrenadeBeforeMelee();if(before>local.grenades&&mode==='tutorial'&&tutorialStep===7)setTutorialStep(8)};

// オンライン近接攻撃。ホスト側で距離・向き・ダメージを判定し、結果を全員へ配信。
function resolveOnlineMelee(d){
 if(!isHost||!d)return;const attacker=players.get(d.shooter);if(!attacker)return;
 const yaw=Number.isFinite(Number(d.yaw))?Number(d.yaw):Number(attacker.yaw||attacker.mesh.rotation.y||0),forward=meleeForward(yaw),range=d.kind==='kick'?3.85:3.05,cone=d.kind==='kick'?.08:.16;
 let best=null,bestDist=Infinity;
 for(const target of players.values()){
   if(target.id===attacker.id||target.hp<=0)continue;if(target.team!==null&&attacker.team!==null&&target.team===attacker.team)continue;
   const delta=new THREE.Vector3(target.pos.x-attacker.pos.x,0,target.pos.z-attacker.pos.z),dist=delta.length();if(dist>range||dist<.001)continue;if(forward.dot(delta.normalize())<cone)continue;if(dist<bestDist){best=target;bestDist=dist}
 }
 if(!best){broadcast({type:'meleeFx',x:attacker.pos.x+forward.x*2,z:attacker.pos.z+forward.z*2,kind:d.kind,hit:false});return}
 if(best.parryUntil&&Date.now()<=best.parryUntil){best.parryUntil=0;resolveOnlineParryWaveFrom(best,attacker.id);const push=attacker.pos.clone().sub(best.pos);if(push.lengthSq()<.001)push.set(0,0,1);push.normalize();attacker.pos.addScaledVector(push,6);attacker.pos.x=clamp(attacker.pos.x,-ARENA_LIMIT,ARENA_LIMIT);attacker.pos.z=clamp(attacker.pos.z,-ARENA_LIMIT,ARENA_LIMIT);attacker.mesh.position.copy(attacker.pos);const gain=38*(best.skinStats?.zGain||1);if(best.id===myId){local.super=clamp(local.super+gain,0,100);showToast('ジャストガード成功！ Zゲージ +'+Math.round(gain));showParryVisual()}broadcast({type:'parryFx',target:best.id,attacker:attacker.id,attackerX:attacker.pos.x,attackerZ:attacker.pos.z,defenderX:best.pos.x,defenderZ:best.pos.z,gain});broadcast({type:'pose',id:attacker.id,x:attacker.pos.x,z:attacker.pos.z,yaw:attacker.yaw||0,hp:attacker.hp});updateHUD();return;}let amount=(d.kind==='kick'?42:d.combo===3?35:d.combo===2?25:19)*(attacker.skinStats?.attack||1)*overdriveMultiplier()/(best.skinStats?.defense||1);if(best.guard)amount*=.32;
 best.hp=Math.max(0,best.hp-amount);const dead=best.hp<=0;
 if(dead){best.score=Math.max(0,(best.score||0)-1);if(attacker){attacker.score=(attacker.score||0)+100;attacker.kills=(attacker.kills||0)+1;if(attacker.id===myId){local.score=attacker.score;local.kills=attacker.kills;local.super=clamp(local.super+18*getEquippedSkinStats().zGain,0,100)}}}
 if(best.id===myId){local.hp=best.hp;damageEffect();if(dead){local.score=Math.max(0,local.score-1);respawnLocal()}}
 const msg={type:'meleeDamage',target:best.id,amount,shooter:attacker.id,dead,kind:d.kind};broadcast(msg);
 if(dead&&best.id!==myId){best.hp=100;best.pos.set(rand(-25,25),0,rand(-25,25));best.mesh.position.copy(best.pos)}
 broadcast({type:'meleeFx',x:best.pos.x,z:best.pos.z,kind:d.kind,hit:true,shooter:attacker.id,amount,color:d.kind==='kick'?0xff9850:0xffd36b});updateHUD();
}
const __handleNetworkBeforeMelee=handleNetwork;
handleNetwork=function(d,conn){
 if(d?.type==='meleeFx'&&d.hit&&d.shooter===myId)recordProfileComboHit();
 if(d?.type==='meleeRequest'&&isHost){resolveOnlineMelee(d);return}
 if(d?.type==='meleeDamage'){__handleNetworkBeforeMelee({...d,type:'damage'},conn);return}
 if(d?.type==='meleeFx'){spawnBurst(new THREE.Vector3(Number(d.x)||0,1,Number(d.z)||0),Number(d.color)||0xffbd63,d.hit?15:6,d.hit?1.05:.55);if(d.hit&&d.shooter===myId)triggerHitFeedback(Number(d.amount)||20,d.kind||'punch');return}
 if(d?.type==='guardState'){const p=players.get(d.id);if(p)p.guard=!!d.guard;return}
 if(d?.type==='pose'){const p=players.get(d.id);if(p)p.yaw=Number(d.yaw)||0}
 __handleNetworkBeforeMelee(d,conn)
};
function sendGuardState(value){if(mode!=='online')return;const p=players.get(myId);if(p)p.guard=value;const packet={type:'guardState',id:myId,guard:value};if(isHost)broadcast(packet);else connections.get(hostId)?.send(packet)}

// 新しい段階式チュートリアル：移動→視点→ジャンプ→パンチ→キック→ガード→補給箱→手榴弾。
TUTORIAL_STEPS.splice(0,TUTORIAL_STEPS.length,
 {title:'移動してみよう',text:'W・A・S・Dで前後左右へ移動。アリーナの中を自由に歩いてみよう。',cmd:'W A S D'},
 {title:'周囲を見回そう',text:'ゲーム画面をクリックしてマウスを固定し、マウスを動かして周囲を確認しよう。',cmd:'マウス移動'},
 {title:'ジャンプしよう',text:'スペースキーでジャンプ。ジャンプ台に乗るとさらに高く飛べるよ。',cmd:'SPACE'},
 {title:'パンチを当てよう',text:'照準を相手に向けて左クリック。近づいてパンチを当てよう。3回連続でコンボになるよ。',cmd:'左クリック：パンチ'},
 {title:'キックを決めよう',text:'右クリックでキック。パンチより少し遠くまで届き、大きなダメージを与えるよ。',cmd:'右クリック：キック'},
 {title:'ガードを覚えよう',text:'Eキーを押し続けてガード。攻撃を受けるダメージを大幅に減らせるよ。',cmd:'E：ガード'},
 {title:'補給箱を探そう',text:'緑色に光る手榴弾補給箱を探して近づこう。箱は試合中に不定期で出現するよ。',cmd:'緑色の箱に近づく'},
 {title:'手榴弾を投げよう',text:'補給箱で手榴弾を受け取ったらGキー。少し離れて爆発を避けよう。',cmd:'G：手榴弾'},
 {title:'訓練完了！',text:'パンチ・キック・ガード・手榴弾を習得！Cキーや1〜3キーで銃器にも切り替えられるよ。',cmd:'準備完了！'}
);
renderTutorialGuide=function(){const panel=$('tutorialGuide');if(!panel)return;if(mode!=='tutorial'){panel.style.display='none';return}panel.style.display='block';const idx=clamp(tutorialStep,0,TUTORIAL_STEPS.length-1),step=TUTORIAL_STEPS[idx];$('tutorialStepCount').textContent=idx>=TUTORIAL_STEPS.length-1?'完了':(idx+1)+' / '+(TUTORIAL_STEPS.length-1);$('tutorialProgressBar').style.width=((idx+1)/TUTORIAL_STEPS.length*100)+'%';$('tutorialStepTitle').textContent=step.title;$('tutorialStepText').textContent=step.text;$('tutorialCommand').textContent=step.cmd;};

const __applyItemTutorialMelee=applyItem;
applyItem=function(k){__applyItemTutorialMelee(k)};

// 操作イベント：左クリック＝パンチ／銃、右クリック＝キック、E＝ガード、C＝格闘と銃器の切替。
document.addEventListener('mousedown',e=>{if(!gameStarted||paused||!mouseLocked)return;if(e.button===2){e.preventDefault();if(combatStyle==='melee')kick();else showToast('キックはCキーで格闘モードに戻すと使えます',1100)}},{capture:true});
document.addEventListener('contextmenu',e=>{if(gameStarted)e.preventDefault()});
document.addEventListener('keydown',e=>{
 if(!gameStarted||paused)return;
 if(e.code==='KeyC'&&!e.repeat){e.preventDefault();toggleCombatStyle()}
 if(e.code==='Digit0'&&!e.repeat){e.preventDefault();combatStyle='melee';updateCombatHUD();updateHUD()}
 if(e.code==='KeyE'&&!e.repeat){sendGuardState(true);updateCombatHUD()}
});
document.addEventListener('keyup',e=>{if(e.code==='KeyE'){sendGuardState(false);updateCombatHUD()}});
if($('touchKick'))$('touchKick').addEventListener('touchstart',e=>{e.preventDefault();kick()},{passive:false});
if($('touchGuard')){$('touchGuard').addEventListener('touchstart',e=>{e.preventDefault();keys.KeyE=true;sendGuardState(true);updateCombatHUD()},{passive:false});$('touchGuard').addEventListener('touchend',()=>{keys.KeyE=false;sendGuardState(false);updateCombatHUD()});}

if($('commandsBtn'))$('commandsBtn').onclick=()=>$('commandPanel').open=!$('commandPanel').open;
function showInGameCommands(){
 if(!gameStarted||paused)return;
 paused=true;document.exitPointerLock?.();
 const rows=[
  ['W A S D','移動','move'],['マウス','視点・照準','view'],
  ['左クリック','パンチ／銃器モードでは射撃','punch'],['右クリック','キック（長いリーチ・大ダメージ）','kick'],
  ['E','ガード／0.25秒以内のジャストガード','guard'],['C','格闘モード／銃器モード切替','mode'],
  ['SPACE','ジャンプ','jump'],['SHIFT','ダッシュ','dash'],['R','リロード','reload'],
  ['1・2・3','ライフル／ショットガン／ロケット（タッチ画面にも表示）','weapon'],['C／タッチ切替','格闘・銃器モード切替','mode'],['R／タッチ装填','リロード','reload'],['0','素手に戻る','view'],
  ['G','手榴弾を投げる','grenade'],['Q','必殺技（ゲージ100%）','super'],['Z','このコマンド表を開く','table'],['ESC','一時停止','view']
 ];
 $('overlayCard').innerHTML=`<h2>📖 格闘コマンド表</h2><p>色付きのキー表示と説明を対応させています。</p><div class="command-modal-grid">${rows.map(r=>`<div class="command-modal-row"><kbd class="keycap key-${r[2]}">${r[0]}</kbd><span>${r[1]}</span></div>`).join('')}</div><p class="command-modal-note">緑色の手榴弾補給箱はアリーナ内のランダムな場所に不定期で出現します。近づくと手榴弾が3個増えます。</p><div class="overlay-actions"><button class="primary" id="commandResume">戦闘に戻る</button></div>`;
 $('overlay').classList.add('show');$('commandResume').onclick=()=>{paused=false;$('overlay').classList.remove('show');clock.getDelta()};
}

// Keep the mobile action pads in sync with the desktop combat actions.
if($('touchFire'))$('touchFire').textContent='パンチ';
combatStyle='melee';updateCombatHUD();

status('3Dエンジンの準備完了。モードを選んで「対戦開始」を押してください。');

// ===== 勝敗演出の強化・隠しステージ解放システム =====
const HIDDEN_STAGE_META_KEY='neon_strike_stage_achievements_v1';
const ARENA_STAGES=[
 {id:'neon',name:'ネオン・シティ',icon:'🌃',tag:'通常ステージ',description:'ネオン街の標準アリーナ。',condition:'最初から選択可能',floor:0x91aabd,gridA:0x1e7e9b,gridB:0x1e405c,wall:0x172f49,core:0x3c9eff,background:0x081827,fog:0x081827,accent:0x1b9cff},
 {id:'sky',name:'天空聖域',icon:'☁️',tag:'隠しステージ',description:'雲海に浮かぶ高高度の決闘場。',condition:'CPU対戦で3回勝利する',floor:0x9ebed1,gridA:0x8ceaff,gridB:0x315a88,wall:0x27577d,core:0x9ceeff,background:0x142e54,fog:0x142e54,accent:0x76dfff},
 {id:'magma',name:'溶岩炉心',icon:'🌋',tag:'隠しステージ',description:'赤熱する炉心を囲む灼熱の闘技場。',condition:'CPUを累計20体撃破する',floor:0x8b6560,gridA:0xff8b42,gridB:0x69302d,wall:0x61272d,core:0xff642e,background:0x321018,fog:0x321018,accent:0xff572e},
 {id:'void',name:'虚空神殿',icon:'🌌',tag:'最終隠しステージ',description:'重力のゆらぐ紫電の異空間。',condition:'累計5勝・累計30撃破・ボス撃破1回',floor:0x746a91,gridA:0xb77bff,gridB:0x44336d,wall:0x30234f,core:0xe081ff,background:0x100b2a,fog:0x100b2a,accent:0xb16cff}
];
function readStageMeta(){try{const raw=JSON.parse(localStorage.getItem(HIDDEN_STAGE_META_KEY)||'{}');return {wins:Math.max(0,Number(raw.wins)||0),kills:Math.max(0,Number(raw.kills)||0),bossClears:Math.max(0,Number(raw.bossClears)||0),unlocked:{...(raw.unlocked||{})}}}catch(_){return {wins:0,kills:0,bossClears:0,unlocked:{}}}}
let stageMeta=readStageMeta();

// ===== 永続プレイヤープロフィール・戦績・実績・ネオンスキン =====
const PLAYER_PROFILE_KEY='neon_strike_player_profile_v1';
const PROFILE_SKINS=[
 {id:'cyan',name:'ネオンシアン',color:0x00f3ff,unlock:'最初から使用可能',attack:1.00,defense:1.00,speed:1.00,zGain:1.00,role:'バランス型'},
 {id:'crimson',name:'クリムゾンレッド',color:0xff1e56,unlock:'累計5撃破で解放',attack:1.15,defense:.95,speed:1.00,zGain:1.00,role:'パワー型'},
 {id:'emerald',name:'エメラルド',color:0x00ff88,unlock:'累計2勝で解放',attack:.95,defense:.95,speed:1.15,zGain:1.00,role:'スピード型'},
 {id:'gold',name:'インペリアルゴールド',color:0xffd700,unlock:'累計5勝で解放',attack:1.05,defense:1.20,speed:.90,zGain:1.00,role:'ヘビー・防御型'},
 {id:'voidpurple',name:'ヴォイドパープル',color:0xb829ff,unlock:'Zコマンド累計15回で解放',attack:1.05,defense:1.00,speed:1.05,zGain:1.20,role:'テクニカル・Z技特化型'}
];
const PROFILE_TITLES=[
 {id:'rookie',name:'新人ファイター',unlock:'初期称号'},
 {id:'firstblood',name:'初撃の覇者',unlock:'累計1撃破'},
 {id:'hunter',name:'討伐ハンター',unlock:'累計25撃破'},
 {id:'combo',name:'連撃の達人',unlock:'最大3連続コンボ'},
 {id:'tactician',name:'戦術参謀',unlock:'Zコマンド10回使用'},
 {id:'explorer',name:'秘境の探求者',unlock:'隠しステージ1つクリア'},
 {id:'conqueror',name:'全域制覇者',unlock:'隠しステージ全3種クリア'}
];
const PROFILE_ACHIEVEMENTS=[
 {id:'first_blood',name:'初撃',desc:'対戦で相手を1体撃破する',metric:'totalKills',target:1,unit:'撃破',skins:[],titles:['firstblood']},
 {id:'hunter_25',name:'歴戦の狩人',desc:'累計25体を撃破する',metric:'totalKills',target:25,unit:'撃破',skins:[],titles:['hunter']},
 {id:'combo_3',name:'三連撃',desc:'1回の連続攻撃で3ヒットを達成する',metric:'maxCombo',target:3,unit:'ヒット',skins:[],titles:['combo']},
 {id:'z_tactician',name:'コマンド熟練',desc:'Zキーでコマンド表を10回開く',metric:'zCommandUses',target:10,unit:'回',skins:[],titles:['tactician']},
 {id:'hidden_one',name:'秘境の探検家',desc:'隠しステージで1種類以上勝利する',metric:'hiddenStageClears',target:1,unit:'ステージ',skins:[],titles:['explorer']},
 {id:'hidden_all',name:'アリーナ完全制覇',desc:'3種類すべての隠しステージで勝利する',metric:'hiddenStageClears',target:3,unit:'ステージ',skins:[],titles:['conqueror']}
];
function defaultProfile(){return {stats:{totalKills:0,maxCombo:0,zCommandUses:0,totalMatches:0,wins:0,losses:0,draws:0,hiddenStageAttempts:0,stageWins:0,stageKills:0,stageBossClears:0},hiddenStageClears:[],achievements:[],unlockedSkins:['cyan'],unlockedTitles:['rookie'],equippedSkin:'cyan',equippedTitle:'rookie'};}
function readPlayerProfile(){
 const d=defaultProfile();
 try{
  const raw=JSON.parse(localStorage.getItem(PLAYER_PROFILE_KEY)||'{}');
  const stats=raw.stats||{};
  d.stats.totalKills=Math.max(0,Number(stats.totalKills)||0);
  d.stats.maxCombo=Math.max(0,Number(stats.maxCombo)||0);
  d.stats.zCommandUses=Math.max(0,Number(stats.zCommandUses)||0);
  d.stats.totalMatches=Math.max(0,Number(stats.totalMatches)||0);
  d.stats.wins=Math.max(0,Number(stats.wins)||0);
  d.stats.losses=Math.max(0,Number(stats.losses)||0);
  d.stats.draws=Math.max(0,Number(stats.draws)||0);
  d.stats.hiddenStageAttempts=Math.max(0,Number(stats.hiddenStageAttempts)||0);
  d.stats.stageWins=Math.max(0,Number(stats.stageWins)||0);
  d.stats.stageKills=Math.max(0,Number(stats.stageKills)||0);
  d.stats.stageBossClears=Math.max(0,Number(stats.stageBossClears)||0);
  d.hiddenStageClears=Array.isArray(raw.hiddenStageClears)?raw.hiddenStageClears.filter(id=>['sky','magma','void'].includes(id)):[];
  d.achievements=Array.isArray(raw.achievements)?raw.achievements.filter(id=>PROFILE_ACHIEVEMENTS.some(a=>a.id===id)):[];
  d.unlockedSkins=['cyan'];
  if(d.stats.totalKills>=5)d.unlockedSkins.push('crimson');
  if(d.stats.wins>=2)d.unlockedSkins.push('emerald');
  if(d.stats.wins>=5)d.unlockedSkins.push('gold');
  if(d.stats.zCommandUses>=15)d.unlockedSkins.push('voidpurple');
  d.unlockedTitles=Array.from(new Set(['rookie',...(Array.isArray(raw.unlockedTitles)?raw.unlockedTitles:[])])).filter(id=>PROFILE_TITLES.some(x=>x.id===id));
  const legacySkin=raw.equippedSkin==='default'?'cyan':raw.equippedSkin;
  d.equippedSkin=d.unlockedSkins.includes(legacySkin)?legacySkin:'cyan';
  d.equippedTitle=d.unlockedTitles.includes(raw.equippedTitle)?raw.equippedTitle:'rookie';
 }catch(_){return d}
 return d;
}
let playerProfile=readPlayerProfile();
let profileMatchRecordedForCurrentMatch=false;
let profileComboCount=0,profileComboAt=0,profileCurrentNewUnlocks=[];
const CPU_SKIN_PREF_KEY='neon_strike_cpu_skin_pref_v1';
let cpuSkinPreference=(()=>{try{const v=JSON.parse(localStorage.getItem(CPU_SKIN_PREF_KEY)||'{}');return {mode:['random','same','fixed'].includes(v.mode)?v.mode:'random',fixed:PROFILE_SKINS.some(x=>x.id===v.fixed)?v.fixed:'crimson'}}catch(_){return {mode:'random',fixed:'crimson'}}})();
function getSkinById(id){return PROFILE_SKINS.find(x=>x.id===id)||PROFILE_SKINS[0]}
function getEquippedSkin(){return getSkinById(playerProfile.equippedSkin)}
function getEquippedSkinStats(){const s=getEquippedSkin();return {attack:s.attack,defense:s.defense,speed:s.speed,zGain:s.zGain}}
function skinPercent(v){const n=Math.round((v-1)*100);return (n>0?'+':'')+n+'%'}
function skinBonusText(s){return `攻撃 ${skinPercent(s.attack)} ／ 防御 ${skinPercent(s.defense)} ／ 速度 ${skinPercent(s.speed)}${s.zGain!==1?' ／ Zゲージ +'+Math.round((s.zGain-1)*100)+'%':''}`}
function applySkinToAvatar(mesh,skin){
 if(!mesh||!skin)return;
 const tint=(m)=>{if(!m)return;const list=Array.isArray(m)?m:[m];for(const x of list){if(x.color?.setHex)x.color.setHex(skin.color);if(x.emissive?.setHex){x.emissive.setHex(skin.color);x.emissiveIntensity=.52}x.needsUpdate=true}};
 [0,1,2].forEach(i=>{const o=mesh.children?.[i];if(o?.material)tint(o.material)});
 const visor=mesh.children?.[6];if(visor?.material)tint(visor.material);
 const old=mesh.children?.find(c=>c.isSprite);if(old){mesh.remove(old);old.material?.map?.dispose?.();old.material?.dispose?.()}
 const tag=mesh.userData?.skinTag||'CPU';const label=nameSprite(mesh.userData?.skinName||'CPU',skin.color,tag);label.position.y=2.25*(mesh.userData?.scale||1);mesh.add(label);
}
const __spawnBotBeforeSkinPerformance=spawnBot;
spawnBot=function(name,index,isBoss=false,dummy=false){
 const bot=__spawnBotBeforeSkinPerformance(name,index,isBoss,dummy);
 if(!dummy){const skin=chooseCpuSkin(index);bot.skinId=skin.id;bot.skinStats=skin;bot.color=skin.color;bot.mesh.userData.skinName=bot.name;bot.mesh.userData.skinTag=isBoss?'ボス':`CPU・${skin.role}`;applySkinToAvatar(bot.mesh,skin)}
 return bot;
};
const __spawnPlayerBeforeSkinPerformance=spawnPlayer;
spawnPlayer=function(id,name,color,isLocal=false,skinId=null){
 const p=__spawnPlayerBeforeSkinPerformance(id,name,color,isLocal);
 const skin=isLocal?getEquippedSkin():(PROFILE_SKINS.find(x=>x.id===skinId)||PROFILE_SKINS.find(x=>x.color===Number(color))||getSkinById('cyan'));
 p.skinId=skin.id;p.skinStats=skin;p.color=skin.color;
 p.mesh.userData.skinName=name;p.mesh.userData.skinTag=isLocal?'プレイヤー':`対戦相手・${skin.role}`;
 if(!isLocal)applySkinToAvatar(p.mesh,skin);
 return p;
};
function evaluateBattleSkinUnlocks(silent=false){
 const st=playerProfile.stats,checks=[['crimson',st.totalKills>=5],['emerald',st.wins>=2],['gold',st.wins>=5],['voidpurple',st.zCommandUses>=15]],newly=[];
 for(const [id,ok] of checks){if(ok&&!playerProfile.unlockedSkins.includes(id)){playerProfile.unlockedSkins.push(id);newly.push(getSkinById(id))}}
 if(newly.length){savePlayerProfile();if(!silent)newly.forEach((skin,i)=>setTimeout(()=>{showToast('🎨 限定スキン解放：'+skin.name,3000);tone(800+i*95,.18,'triangle')},i*350))}
 return newly;
}
function persistCpuSkinPreference(){const modeEl=$('cpuSkinMode'),fixedEl=$('cpuFixedSkin');if(modeEl)cpuSkinPreference.mode=modeEl.value;if(fixedEl)cpuSkinPreference.fixed=fixedEl.value;try{localStorage.setItem(CPU_SKIN_PREF_KEY,JSON.stringify(cpuSkinPreference))}catch(_){}syncCpuSkinPreferenceUI()}
function syncCpuSkinPreferenceUI(){const m=$('cpuSkinMode'),f=$('cpuFixedSkin');if(!m||!f)return;m.value=cpuSkinPreference.mode;f.value=cpuSkinPreference.fixed;f.disabled=cpuSkinPreference.mode!=='fixed';const note=$('cpuSkinHelp');if(note)note.textContent=cpuSkinPreference.mode==='random'?'試合開始ごとにCPU全員へ5種類のスキンをランダムに割り当てます。':cpuSkinPreference.mode==='same'?'CPU全員があなたと同じスキンになります。性能も同じです。':'CPU全員に指定したスキンを適用します。性能補正も反映されます。'}
function chooseCpuSkin(index){if(cpuSkinPreference.mode==='same')return getEquippedSkin();if(cpuSkinPreference.mode==='fixed')return getSkinById(cpuSkinPreference.fixed);return PROFILE_SKINS[Math.floor(Math.random()*PROFILE_SKINS.length)]}
function renderQuickSkinPanel(){
 const root=$('skinQuickChoices');if(!root)return;
 const st=playerProfile.stats,skin=getEquippedSkin();
 const statRoot=$('skinQuickStats');if(statRoot)statRoot.innerHTML=`<span>🏆 勝利 <b>${st.wins}</b></span><span>⚔️ 撃破 <b>${st.totalKills}</b></span><span>🎮 試合 <b>${st.totalMatches}</b></span><span>✦ Z使用 <b>${st.zCommandUses}</b></span>`;
 root.innerHTML=PROFILE_SKINS.map(x=>{const unlocked=playerProfile.unlockedSkins.includes(x.id),selected=playerProfile.equippedSkin===x.id;return `<button type="button" class="quick-skin ${selected?'active':''}" data-quick-skin="${x.id}" ${unlocked?'':'disabled'} style="--skin-color:#${x.color.toString(16).padStart(6,'0')}"><i></i><b>${escapeHTML(x.name)}</b><small>${unlocked?skinBonusText(x):'🔒 '+escapeHTML(x.unlock)}</small></button>`}).join('');
 const current=$('skinQuickCurrent');if(current)current.innerHTML=`<span class="quick-skin-dot" style="background:#${skin.color.toString(16).padStart(6,'0')}"></span><b>${escapeHTML(skin.name)}</b><small>${escapeHTML(skin.role)} ／ ${skinBonusText(skin)}</small>`;
 root.querySelectorAll('[data-quick-skin]').forEach(btn=>btn.addEventListener('click',()=>{const id=btn.dataset.quickSkin;if(!playerProfile.unlockedSkins.includes(id))return;playerProfile.equippedSkin=id;savePlayerProfile();applyEquippedNeonSkin();renderQuickSkinPanel();renderPlayerProfile();showToast('スキン装備：'+getSkinById(id).name)}));
}
function savePlayerProfile(){try{localStorage.setItem(PLAYER_PROFILE_KEY,JSON.stringify(playerProfile));return true}catch(_){showToast('ブラウザ保存に失敗しました。プライベートモード等を確認してください',3000);return false}}
function profileMetricValue(metric){return metric==='hiddenStageClears'?playerProfile.hiddenStageClears.length:Number(playerProfile.stats[metric])||0}
function evaluateProfileAchievements(silent=false){
 const newly=[];
 for(const a of PROFILE_ACHIEVEMENTS){
  if(playerProfile.achievements.includes(a.id)||profileMetricValue(a.metric)<a.target)continue;
  playerProfile.achievements.push(a.id);
  for(const id of a.skins)if(!playerProfile.unlockedSkins.includes(id))playerProfile.unlockedSkins.push(id);
  for(const id of a.titles)if(!playerProfile.unlockedTitles.includes(id))playerProfile.unlockedTitles.push(id);
  newly.push(a);
 }
 if(newly.length){savePlayerProfile();if(!silent){newly.forEach((a,i)=>{setTimeout(()=>{showToast('🏆 実績解除：'+a.name,2600);tone(760+i*110,.18,'triangle')},i*450)})}}
 evaluateBattleSkinUnlocks(silent);
 return newly;
}
function profileUnlockCondition(a){return a.metric==='hiddenStageClears'?`隠しステージ ${profileMetricValue(a.metric)} / ${a.target} 種`:`${profileMetricValue(a.metric).toLocaleString('ja-JP')} / ${a.target.toLocaleString('ja-JP')} ${a.unit}`}
function applyEquippedNeonSkin(){
 const skin=getEquippedSkin();
 playerColor=skin.color;
 const tint=(material,color,emissive=true)=>{if(!material)return;if(material.color?.setHex)material.color.setHex(color);if(emissive&&material.emissive?.setHex){material.emissive.setHex(color);material.emissiveIntensity=.48}material.needsUpdate=true};
 for(const part of (meleeFistParts||[])){tint(part.fist?.material,skin.color,true);tint(part.stripe?.material,skin.color,false)}
 if(meleeBootView)meleeBootView.traverse(o=>{if(o.isMesh&&o.material&&o.material.color)tint(o.material,skin.color,true)});
 if(meleeGunView)meleeGunView.traverse(o=>{if(o.isMesh&&o.material&&o.material.color&&o.material.emissive)tint(o.material,skin.color,true)});
 const localPlayer=players.get(myId);if(localPlayer?.mesh){const body=localPlayer.mesh.children?.[0];if(body?.material?.color)tint(body.material,skin.color,true);applySkinToAvatar(localPlayer.mesh,skin);localPlayer.skinId=skin.id;localPlayer.skinStats=skin;localPlayer.color=skin.color}
 const title=PROFILE_TITLES.find(x=>x.id===playerProfile.equippedTitle)||PROFILE_TITLES[0];
 const summary=$('profileIdentity');if(summary)summary.innerHTML=`<span class="profile-swatch" style="display:inline-block;vertical-align:middle;background:#${skin.color.toString(16).padStart(6,'0')}"></span> 使用中：<b>${escapeHTML(skin.name)}</b> ／ 称号 <b>${escapeHTML(title.name)}</b>`;const titleHud=$('profileTitleHud');if(titleHud)titleHud.textContent='称号：'+title.name;
}
function renderPlayerProfile(){
 const root=$('achievementContent');if(!root)return;
 const st=playerProfile.stats,hidden=playerProfile.hiddenStageClears.length,rate=Math.round(hidden/3*100);
 const wins=st.wins,losses=st.losses,draws=st.draws;
 const skin=PROFILE_SKINS.find(x=>x.id===playerProfile.equippedSkin)||PROFILE_SKINS[0];
 const title=PROFILE_TITLES.find(x=>x.id===playerProfile.equippedTitle)||PROFILE_TITLES[0];
 $('profileSummary').textContent=`撃破 ${st.totalKills} ／ 実績 ${playerProfile.achievements.length}/${PROFILE_ACHIEVEMENTS.length}`;
 root.innerHTML=`
  <div class="profile-summary-grid">
   <div class="profile-stat"><b>${st.totalKills.toLocaleString('ja-JP')}</b><small>累計撃破数</small></div>
   <div class="profile-stat"><b>${st.maxCombo.toLocaleString('ja-JP')}</b><small>最大コンボ数</small></div>
   <div class="profile-stat"><b>${st.zCommandUses.toLocaleString('ja-JP')}</b><small>Zコマンド使用回数</small></div>
   <div class="profile-stat"><b>${st.totalMatches.toLocaleString('ja-JP')}</b><small>完了試合数</small></div>
   <div class="profile-stat"><b>${wins.toLocaleString('ja-JP')}</b><small>勝利数</small></div>
   <div class="profile-stat"><b>${losses.toLocaleString('ja-JP')}</b><small>敗北数</small></div>
   <div class="profile-stat"><b>${draws.toLocaleString('ja-JP')}</b><small>引き分け</small></div>
   <div class="profile-stat"><b>${hidden}/3</b><small>隠しステージ制覇</small></div>
   <div class="profile-stat"><b>${st.stageWins.toLocaleString('ja-JP')}</b><small>隠しステージ用CPU勝利</small></div>
   <div class="profile-stat"><b>${st.stageKills.toLocaleString('ja-JP')}</b><small>隠しステージ用CPU撃破</small></div>
   <div class="profile-stat"><b>${st.stageBossClears.toLocaleString('ja-JP')}</b><small>ボス撃破記録</small></div>
  </div>
  <div class="profile-progress-box"><div class="profile-progress-head"><span>🌌 隠しステージクリア率</span><b>${rate}%</b></div><div class="profile-progress-track"><i style="width:${rate}%"></i></div><small style="display:block;margin-top:6px;color:#b9cde0;font-size:10px">クリア済み：${hidden===0?'なし':playerProfile.hiddenStageClears.map(id=>({sky:'天空聖域',magma:'溶岩炉心',void:'虚空神殿'}[id])).join('・')}</small></div>
  <div class="profile-section-title">🏅 実績・トロフィー</div>
  <div class="profile-achievement-grid">${PROFILE_ACHIEVEMENTS.map(a=>{const v=Math.min(a.target,profileMetricValue(a.metric)),pct=Math.round(v/a.target*100),unlocked=playerProfile.achievements.includes(a.id);return `<div class="profile-achievement ${unlocked?'unlocked':''}"><strong>${unlocked?'🏆':'🔒'} ${a.name}</strong><p>${a.desc}</p><small>${unlocked?'達成済み':profileUnlockCondition(a)}</small><div class="profile-progress-track"><i style="width:${pct}%;background:${unlocked?'linear-gradient(90deg,#ffd66b,#fff0a8)':'linear-gradient(90deg,#38cfff,#8e79ff)'}"></i></div></div>`}).join('')}</div>
  <div class="profile-section-title">🎨 ネオンスキン（キャラクターカラー）</div>
  <div class="profile-cosmetic-grid">${PROFILE_SKINS.map(x=>{const unlocked=playerProfile.unlockedSkins.includes(x.id),selected=playerProfile.equippedSkin===x.id;return `<button type="button" class="profile-cosmetic ${selected?'selected':''}" data-profile-skin="${x.id}" ${unlocked?'':'disabled'}><i class="profile-swatch" style="background:#${x.color.toString(16).padStart(6,'0')};color:#${x.color.toString(16).padStart(6,'0')}"></i><span class="profile-cosmetic-text"><b>${escapeHTML(x.name)} ${selected?'<span class="profile-equipped">使用中</span>':''}</b><small>${unlocked?'選択できます':'🔒 '+escapeHTML(x.unlock)}</small><small class="profile-skin-bonus">${escapeHTML(skinBonusText(x))}</small></span></button>`}).join('')}</div>
  <div class="profile-section-title">🎖 称号（プロフィール表示）</div>
  <div class="profile-cosmetic-grid">${PROFILE_TITLES.map(x=>{const unlocked=playerProfile.unlockedTitles.includes(x.id),selected=playerProfile.equippedTitle===x.id;return `<button type="button" class="profile-cosmetic ${selected?'selected':''}" data-profile-title="${x.id}" ${unlocked?'':'disabled'}><i class="profile-swatch" style="background:${selected?'linear-gradient(135deg,#ffd66b,#a66bff)':'#233a51'};color:#ffd66b">${selected?'★':'◇'}</i><span class="profile-cosmetic-text"><b>${escapeHTML(x.name)} ${selected?'<span class="profile-equipped">装備中</span>':''}</b><small>${unlocked?'装備できます':'🔒 '+escapeHTML(x.unlock)}</small></span></button>`}).join('')}</div>
  <div id="profileIdentity" class="profile-progress-box" style="margin-top:12px">使用中スキン・称号を読み込み中…</div>
  <p class="hint">戦績・獲得実績・選択中のスキンと称号は、このブラウザのlocalStorageに保存されます。同じブラウザ・同じ保存領域で再び開くと引き継がれます。</p>`;
 root.querySelectorAll('[data-profile-skin]').forEach(btn=>btn.addEventListener('click',()=>{const id=btn.dataset.profileSkin;if(!playerProfile.unlockedSkins.includes(id))return;playerProfile.equippedSkin=id;savePlayerProfile();applyEquippedNeonSkin();renderPlayerProfile();showToast('ネオンスキン変更：'+(PROFILE_SKINS.find(x=>x.id===id)?.name||id))}));
 root.querySelectorAll('[data-profile-title]').forEach(btn=>btn.addEventListener('click',()=>{const id=btn.dataset.profileTitle;if(!playerProfile.unlockedTitles.includes(id))return;playerProfile.equippedTitle=id;savePlayerProfile();applyEquippedNeonSkin();renderPlayerProfile();showToast('称号を装備：'+(PROFILE_TITLES.find(x=>x.id===id)?.name||id))}));
 applyEquippedNeonSkin();renderQuickSkinPanel();
}
function recordProfileComboHit(){
 const now=performance.now();if(now-profileComboAt>1250)profileComboCount=0;
 profileComboCount++;profileComboAt=now;
 if(profileComboCount>playerProfile.stats.maxCombo){playerProfile.stats.maxCombo=profileComboCount;savePlayerProfile();const unlocked=evaluateProfileAchievements();if(unlocked.length)renderPlayerProfile()}
}
function recordProfileZCommand(){playerProfile.stats.zCommandUses++;savePlayerProfile();const unlocked=evaluateProfileAchievements();renderPlayerProfile();renderQuickSkinPanel()}
function recordProfileMatch(){
 const result=judgeMatchOutcome();
 const trackable=['single','boss','online'].includes(mode);
 if(!trackable)return [];
 playerProfile.stats.totalMatches++;
 playerProfile.stats.totalKills+=Math.max(0,Number(local.kills)||0);
 if(result==='win')playerProfile.stats.wins++;
 else if(result==='lose')playerProfile.stats.losses++;
 else if(result==='draw')playerProfile.stats.draws++;
 if(mode==='single'||mode==='boss'){
  playerProfile.stats.stageKills+=Math.max(0,Number(local.kills)||0);
  if(result==='win')playerProfile.stats.stageWins++;
  if(mode==='boss'&&bots.some(b=>b.isBoss&&!b.alive))playerProfile.stats.stageBossClears++;
  // Hidden-stage and profile counters are mirrored from the same match result.
  stageMeta.wins=playerProfile.stats.stageWins;
  stageMeta.kills=playerProfile.stats.stageKills;
  stageMeta.bossClears=playerProfile.stats.stageBossClears;
  saveStageMeta();
  if(selectedStageId!=='neon'){
   playerProfile.stats.hiddenStageAttempts++;
   if(result==='win'&&!playerProfile.hiddenStageClears.includes(selectedStageId))playerProfile.hiddenStageClears.push(selectedStageId);
  }
 }
 savePlayerProfile();const newly=evaluateProfileAchievements();renderPlayerProfile();renderQuickSkinPanel();return newly;
}
$('profileBtn').onclick=()=>{$('achievementPanel').open=true;renderPlayerProfile();renderQuickSkinPanel();$('achievementPanel').scrollIntoView({behavior:'smooth',block:'nearest'})};
if($('cpuSkinMode')){$('cpuSkinMode').addEventListener('change',persistCpuSkinPreference);$('cpuFixedSkin').addEventListener('change',persistCpuSkinPreference);syncCpuSkinPreferenceUI()}
const __showCommandsBeforeProfile=showInGameCommands;
showInGameCommands=function(){if(gameStarted&&!paused)recordProfileZCommand();return __showCommandsBeforeProfile()};

function saveStageMeta(){try{localStorage.setItem(HIDDEN_STAGE_META_KEY,JSON.stringify(stageMeta))}catch(_){}}
function syncStageProgressStores(){
 const st=playerProfile.stats;
 st.stageWins=Math.max(Number(st.stageWins)||0,Number(stageMeta.wins)||0);
 st.stageKills=Math.max(Number(st.stageKills)||0,Number(stageMeta.kills)||0);
 st.stageBossClears=Math.max(Number(st.stageBossClears)||0,Number(stageMeta.bossClears)||0);
 stageMeta.wins=st.stageWins;stageMeta.kills=st.stageKills;stageMeta.bossClears=st.stageBossClears;
 saveStageMeta();savePlayerProfile();
}
function stageIsUnlocked(id){if(id==='neon')return true;if(id==='sky')return !!stageMeta.unlocked.sky||stageMeta.wins>=3;if(id==='magma')return !!stageMeta.unlocked.magma||stageMeta.kills>=20;if(id==='void')return !!stageMeta.unlocked.void||(stageMeta.wins>=5&&stageMeta.kills>=30&&stageMeta.bossClears>=1);return false}
function evaluateStageUnlocks(){const newly=[];for(const st of ARENA_STAGES){if(st.id==='neon')continue;if(stageIsUnlocked(st.id)&&!stageMeta.unlocked[st.id]){stageMeta.unlocked[st.id]=true;newly.push(st)}}saveStageMeta();return newly}
let selectedStageId=(()=>{try{const id=localStorage.getItem('neon_strike_selected_stage')||'neon';return ARENA_STAGES.some(st=>st.id===id&&stageIsUnlocked(id))?id:'neon'}catch(_){return 'neon'}})();
function stageProgress(st){if(st.id==='sky')return {n:Math.min(3,stageMeta.wins),max:3,label:`勝利 ${Math.min(3,stageMeta.wins)} / 3`};if(st.id==='magma')return {n:Math.min(20,stageMeta.kills),max:20,label:`撃破 ${Math.min(20,stageMeta.kills)} / 20`};if(st.id==='void')return {n:Math.min(5,stageMeta.wins)+Math.min(30,stageMeta.kills)/6+Math.min(1,stageMeta.bossClears)*5,max:15,label:`勝利 ${Math.min(5,stageMeta.wins)}/5・撃破 ${Math.min(30,stageMeta.kills)}/30・ボス ${Math.min(1,stageMeta.bossClears)}/1`};return {n:1,max:1,label:'解放済み'}}
function stageRemainingText(st){
 if(st.id==='sky')return `あと${Math.max(0,3-stageMeta.wins)}勝`;
 if(st.id==='magma')return `あと${Math.max(0,20-stageMeta.kills)}撃破`;
 if(st.id==='void')return `残り：勝利${Math.max(0,5-stageMeta.wins)}回・撃破${Math.max(0,30-stageMeta.kills)}体・ボス撃破${Math.max(0,1-stageMeta.bossClears)}回`;
 return '';
}
function renderStageCards(){
 const grid=$('stageGrid');if(!grid)return;
 const unlockedCount=ARENA_STAGES.filter(st=>st.id!=='neon'&&stageIsUnlocked(st.id)).length;
 $('stageUnlockSummary').textContent=`隠しステージ ${unlockedCount} / 3 解放`;
 grid.innerHTML=ARENA_STAGES.map(st=>{
  const unlocked=stageIsUnlocked(st.id),selected=selectedStageId===st.id,pr=stageProgress(st);
  const label=unlocked?st.name:'？？？',sub=unlocked?st.description:st.condition;
  const pct=Math.max(0,Math.min(100,Math.round(pr.n/pr.max*100)));
  const progress=unlocked?`<small class="stage-unlocked-note">${selected?'現在選択中のステージ':'選択できます'}</small>`:`<div class="stage-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div><div class="stage-progress-meta"><span>${escapeHTML(pr.label)}</span><b>${pct}%</b></div><small class="stage-remaining">${escapeHTML(stageRemainingText(st))}</small>`;
  return `<button type="button" class="stage-card ${selected?'selected':''} ${unlocked?'':'locked'}" data-stage="${st.id}" style="--stage-color:#${st.accent.toString(16).padStart(6,'0')};--stage-glow:#${st.accent.toString(16).padStart(6,'0')}" ${unlocked?'':'aria-disabled="true"'}><span class="stage-state">${unlocked?(selected?'選択中':'解放済み'):'🔒 未解放'}</span><span class="stage-icon">${unlocked?st.icon:'❔'}</span><strong>${label}</strong><small>${sub}</small>${progress}</button>`;
 }).join('');
 const current=ARENA_STAGES.find(st=>st.id===selectedStageId)||ARENA_STAGES[0];
 $('stageCurrentText').textContent=`選択中：${current.name}　｜　${current.description}`;
 grid.querySelectorAll('[data-stage]').forEach(btn=>btn.addEventListener('click',()=>{
  const id=btn.dataset.stage;if(!stageIsUnlocked(id)){const st=ARENA_STAGES.find(x=>x.id===id);showToast('まだ解放されていません：'+st.condition,2400);return}
  selectedStageId=id;try{localStorage.setItem('neon_strike_selected_stage',id)}catch(_){}
  renderStageCards();if(worldReady)applyArenaStage();showToast('ステージ変更：'+(ARENA_STAGES.find(x=>x.id===id)?.name||id));
 }));
}
function buildStageDecor(st){if(!scene)return;const old=scene.userData.hiddenStageDecor;if(old){scene.remove(old);disposeObjectResources(old)}const group=new THREE.Group();group.name='HiddenStageDecor';const accent=st.accent;const glowMat=new THREE.MeshStandardMaterial({color:accent,emissive:accent,emissiveIntensity:1.2,metalness:.35,roughness:.25});const darkMat=new THREE.MeshStandardMaterial({color:st.wall,emissive:st.background,emissiveIntensity:.25,metalness:.65,roughness:.35});
 const coords=[[-39,-34],[39,-34],[-39,34],[39,34],[-34,0],[34,0]];
 coords.forEach((p,i)=>{if(st.id==='sky'){const pillar=new THREE.Mesh(new THREE.CylinderGeometry(.55,.95,10+(i%2)*3,7),glowMat);pillar.position.set(p[0],5,p[1]);group.add(pillar);const ring=new THREE.Mesh(new THREE.TorusGeometry(1.45,.09,8,32),glowMat);ring.rotation.x=Math.PI/2;ring.position.set(p[0],2.1,p[1]);group.add(ring)}else if(st.id==='magma'){const base=new THREE.Mesh(new THREE.CylinderGeometry(1.4,1.8,.65,12),darkMat);base.position.set(p[0],.32,p[1]);group.add(base);const flame=new THREE.Mesh(new THREE.ConeGeometry(.8+(i%3)*.18,4+(i%2)*2,7),glowMat);flame.position.set(p[0],2.6,p[1]);group.add(flame);const light=new THREE.PointLight(accent,5,15);light.position.set(p[0],3,p[1]);group.add(light)}else if(st.id==='void'){const crystal=new THREE.Mesh(new THREE.OctahedronGeometry(1.3+(i%3)*.35,0),glowMat);crystal.position.set(p[0],3+(i%2)*2,p[1]);crystal.rotation.set(.35*i,.6*i,.22*i);group.add(crystal);const ring=new THREE.Mesh(new THREE.TorusGeometry(1.8,.055,8,32),darkMat);ring.rotation.set(Math.PI/2,.2*i,0);ring.position.set(p[0],1.4,p[1]);group.add(ring)}});
 scene.add(group);scene.userData.hiddenStageDecor=group;}
function applyArenaStage(){if(!worldReady||!scene)return;const st=ARENA_STAGES.find(x=>x.id===selectedStageId)||ARENA_STAGES[0];if(scene.background&&scene.background.isColor)scene.background.setHex(st.background);if(scene.fog&&scene.fog.color)scene.fog.color.setHex(st.fog);const floor=scene.userData.arenaFloor;if(floor?.material?.color)floor.material.color.setHex(st.floor);const grid=scene.userData.arenaGrid;if(grid?.material){const mats=Array.isArray(grid.material)?grid.material:[grid.material];if(mats[0]?.color)mats[0].color.setHex(st.gridA);if(mats[1]?.color)mats[1].color.setHex(st.gridB)}const wall=scene.userData.arenaWallMaterial;if(wall?.color)wall.color.setHex(st.wall);const core=scene.userData.arenaCore;if(core?.material?.color){core.material.color.setHex(st.core);if(core.material.emissive)core.material.emissive.setHex(st.accent)}buildStageDecor(st);}
function judgeMatchOutcome(){if(mode==='tutorial')return 'training';if(mode==='practice')return 'practice';if(mode==='boss'){const boss=bots.find(b=>b.isBoss);return boss&&!boss.alive?'win':'lose'}if(isTeamBattle()){const totals=getTeamTotals().slice(0,getTeamCount()),best=Math.max(...totals),my=totals[local.team]||0;return my===best?(totals.filter(v=>v===best).length===1?'win':'draw'):'lose'}const rivals=[];for(const b of bots)if(!b.dummy)rivals.push(Number(b.score)||0);for(const p of players.values())if(p.id!==myId)rivals.push(Number(p.score)||0);if(!rivals.length)return local.score>0?'win':'draw';const best=Math.max(...rivals);return local.score>best?'win':local.score===best?'draw':'lose'}
function createResultSparks(){return `<div class="result-card-sparks">${Array.from({length:28},(_,i)=>`<i style="--x:${(i*37)%100}%;--h:${(i*47)%360};--d:${2.2+(i%7)*.31}s;--delay:${-(i%11)*.23}s"></i>`).join('')}</div>`}
function endMatch(){
 if(matchEnded)return;
 let profileNewAchievements=[];
 if(!profileMatchRecordedForCurrentMatch){
  profileMatchRecordedForCurrentMatch=true;
  profileNewAchievements=recordProfileMatch();
 }
 matchEnded=true;gameStarted=false;paused=true;document.exitPointerLock?.();updatePointerHint();
 const outcome=judgeMatchOutcome();
 const isCpuProgress=mode==='single'||mode==='boss';
 let newlyStages=[];
 if(isCpuProgress){
  // recordProfileMatch has already updated the mirrored counters. Only evaluate unlocks here.
  stageMeta.wins=playerProfile.stats.stageWins;
  stageMeta.kills=playerProfile.stats.stageKills;
  stageMeta.bossClears=playerProfile.stats.stageBossClears;
  newlyStages=evaluateStageUnlocks();saveStageMeta();
 }
 const localScore=Number(local.score)||0;
 let resultLine=`最終得点：${localScore.toLocaleString('ja-JP')}点`;
 if(isTeamBattle()){
  const totals=getTeamTotals().slice(0,getTeamCount());
  resultLine=`${TEAM_NAMES[local.team]}チーム：${totals[local.team]||0}点<br>${totals.map((v,i)=>`${TEAM_NAMES[i]}チーム ${v}点`).join('　｜　')}`;
 }else if(mode==='boss'){
  const boss=bots.find(b=>b.isBoss);resultLine=`ボス状態：${boss&&!boss.alive?'撃破成功':'未撃破'} ／ ボス戦の記録を保存しました`;
 }
 const title=outcome==='win'?(mode==='boss'?'ボス撃破！':isTeamBattle()?'チーム勝利！':'勝利！'):outcome==='lose'?(isTeamBattle()?'チーム敗北…':'敗北…'):outcome==='draw'?'引き分け':outcome==='practice'?'練習終了':'訓練完了！';
 const subtitle=outcome==='win'?'見事な勝利！ アリーナを制覇しました。':outcome==='lose'?'今回は敗北。戦い方を変えて、もう一度挑戦しよう。':outcome==='draw'?'互角の勝負！ 次の決着に持ち越しです。':outcome==='training'?'基本操作を最後まで確認しました。実戦に挑戦しよう！':'自由練習を終了しました。';
 const icon=outcome==='win'?'🏆':outcome==='lose'?'💥':outcome==='draw'?'⚖️':'🥋';
 const cls=outcome==='win'?'result-win-card':outcome==='lose'?'result-lose-card':'result-draw-card';
 const banner=outcome==='win'?'VICTORY':outcome==='lose'?'DEFEAT':outcome==='draw'?'DRAW':'TRAINING CLEAR';
 const unlockHtml=newlyStages.length?`<div class="result-unlock">🔓 隠しステージ解放！ ${newlyStages.map(x=>x.name).join(' ／ ')}</div>`:'';
 const medal=outcome==='win'&&local.kills>=5?'<div class="result-spotlight">⭐ 連続撃破の活躍！ 今回の戦績は特別記録として保存されました。</div>':'';
 const equippedTitle=PROFILE_TITLES.find(x=>x.id===playerProfile.equippedTitle)||PROFILE_TITLES[0];
 const achievementHtml=profileNewAchievements.length?`<div class="result-unlock">🏆 実績解除：${profileNewAchievements.map(a=>escapeHTML(a.name)).join(' ／ ')}</div>`:'';
 $('overlay').classList.remove('result-win','result-lose','result-draw');
 $('overlay').classList.add(outcome==='win'?'result-win':outcome==='lose'?'result-lose':'result-draw');
 $('overlayCard').className=`overlay-card ${cls}`;
 $('overlayCard').innerHTML=`${outcome==='win'?createResultSparks():''}<div class="profile-result-title">装備中の称号：${escapeHTML(equippedTitle.name)}</div><div class="result-kicker">${banner} ／ NEON STRIKE 8P</div><div class="result-emblem">${icon}</div><h2 class="result-title">${title}</h2><p class="result-subtitle">${subtitle}</p><div class="result-stats"><div><b>${localScore.toLocaleString('ja-JP')}</b><small>獲得得点</small></div><div><b>${local.kills||0}</b><small>撃破数</small></div><div><b>${Math.floor(matchElapsed)}秒</b><small>戦闘時間</small></div></div><div class="result-spotlight">${resultLine}</div>${medal}${achievementHtml}${unlockHtml}<div class="result-spotlight">隠しステージ進行：勝利 ${stageMeta.wins}回 ／ 累計撃破 ${stageMeta.kills}体 ／ ボス撃破 ${stageMeta.bossClears}回</div><div class="overlay-actions"><button class="primary" id="againBtn">もう一度戦う</button><button id="menuBtn">タイトルへ戻る</button></div>`;
 $('overlay').classList.add('show');
 $('againBtn').onclick=()=>{$('overlay').classList.remove('result-win','result-lose','result-draw');$('overlayCard').className='overlay-card';$('overlay').classList.remove('show');gameStarted=false;beginGame()};
 $('menuBtn').onclick=returnToMenu;renderStageCards();
 if(newlyStages.length){tone(920,.22,'triangle');showToast('隠しステージ解放！ '+newlyStages.map(x=>x.name).join('・'),3500)}else if(outcome==='win')tone(780,.18,'triangle');else if(outcome==='lose')tone(125,.32,'sawtooth');
}

const __handleNetworkBeforeStages=handleNetwork;
handleNetwork=function(d,conn){if(d?.type==='gameStart'&&d.stageId&&ARENA_STAGES.some(st=>st.id===d.stageId)){selectedStageId=d.stageId;applyArenaStage()}__handleNetworkBeforeStages(d,conn)};
const __beginGameBeforeStages=beginGame;
beginGame=function(fromHost=false){$('overlay').classList.remove('result-win','result-lose','result-draw');$('overlayCard').className='overlay-card';__beginGameBeforeStages(fromHost);if(worldReady)applyArenaStage();};
const __setupMatchBeforeStages=setupMatch;
setupMatch=function(){__setupMatchBeforeStages();if(worldReady)applyArenaStage();};
const __returnToMenuBeforeStages=returnToMenu;
returnToMenu=function(){__returnToMenuBeforeStages();$('overlay').classList.remove('result-win','result-lose','result-draw');$('overlayCard').className='overlay-card';renderStageCards()};

// ===== 追加戦闘機能：ジャストガード／戦闘ステータス／サドンデス =====
let parryPressedAt=-100000,parryCooldownUntil=0,overdriveActive=false,overdriveTriggered=false,overdriveBannerTimer=0;
function overdriveMultiplier(){return overdriveActive?1.3:1}
function showParryVisual(){
 const banner=$('parryBanner');if(banner){banner.classList.remove('show');void banner.offsetWidth;banner.classList.add('show')}
 if(local.pos&&scene){spawnBurst(local.pos.clone().add(new THREE.Vector3(0,1.1,0)),0x66fff1,34,1.5);const ring=new THREE.Mesh(new THREE.TorusGeometry(1,.09,8,42),new THREE.MeshBasicMaterial({color:0x7dfff0,emissive:0x19dccc,emissiveIntensity:1.8,transparent:true,opacity:.95}));ring.rotation.x=Math.PI/2;ring.position.set(local.pos.x,.18,local.pos.z);ring.scale.setScalar(1.8);scene.add(ring);particles.push({mesh:ring,life:.42,max:.42,kind:'parryRing'});cameraShakeRemaining=.28;cameraShakeStrength=.4;hitStopRemaining=Math.max(hitStopRemaining,.09)}
 tone(980,.09,'triangle',.07);setTimeout(()=>{if(banner)banner.classList.remove('show')},820);
}
function performLocalParry(attacker){
 const now=performance.now();if(!attacker||now-parryPressedAt>250||now<parryCooldownUntil)return false;
 if(isTeamBattle()&&attacker.team===local.team)return false;
 parryPressedAt=-100000;parryCooldownUntil=now+950;
 const gain=38*getEquippedSkinStats().zGain;local.super=clamp(local.super+gain,0,100);
 const origin=local.pos.clone(),forward=meleeForward(),affected=[];
 for(const b of bots){if(!b.alive||b.dummy||(isTeamBattle()&&b.team===local.team))continue;const delta=new THREE.Vector3(b.mesh.position.x-origin.x,0,b.mesh.position.z-origin.z),dist=delta.length();if(dist>9||dist<.001)continue;const dir=delta.clone().normalize();if(forward.dot(dir)<-.15&&b!==attacker)continue;const push=dir.clone().multiplyScalar(Math.max(3.8,7.2-dist*.28));b.mesh.position.x=clamp(b.mesh.position.x+push.x,-ARENA_LIMIT,ARENA_LIMIT);b.mesh.position.z=clamp(b.mesh.position.z+push.z,-ARENA_LIMIT,ARENA_LIMIT);if(b.target?.copy)b.target.copy(b.mesh.position);b.attack=Math.max(Number(b.attack)||0,.7);b.meleeCooldown=Math.max(Number(b.meleeCooldown)||0,.55);affected.push(b)}
 if(mode==='online'){
  if(isHost)resolveLocalParryKnockback(origin,forward);
  else{const h=connections.get(hostId);if(h?.open)h.send({type:'parryShockwaveRequest',id:myId,x:origin.x,z:origin.z,yaw:local.yaw})}
 }
 showParryVisual();showToast('⚡ ジャストガード成功！ 敵を弾き返した ／ Z +'+Math.round(gain),1900);updateHUD();
 return true;
}
function resolveOnlineParryWaveFrom(defender,excludeId=null){
 if(!isHost||!defender)return;const origin=defender.pos.clone(),yaw=Number(defender.yaw??defender.mesh?.rotation?.y)||0,forward=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw)),moved=[];
 for(const p of players.values()){if(p.id===defender.id||p.id===excludeId||p.hp<=0)continue;if(isTeamBattle()&&p.team===defender.team)continue;const delta=new THREE.Vector3(p.pos.x-origin.x,0,p.pos.z-origin.z),dist=delta.length();if(dist>9||dist<.001)continue;const dir=delta.normalize();if(forward.dot(dir)<-.15)continue;p.pos.addScaledVector(dir,Math.max(3.5,6.5-dist*.22));p.pos.x=clamp(p.pos.x,-ARENA_LIMIT,ARENA_LIMIT);p.pos.z=clamp(p.pos.z,-ARENA_LIMIT,ARENA_LIMIT);p.mesh.position.copy(p.pos);moved.push({id:p.id,x:p.pos.x,z:p.pos.z})}
 if(moved.length)broadcast({type:'parryKnockback',players:moved,owner:defender.id});
}
function resolveOnlineParryImpact(defender,attackerId){
 if(!isHost||!defender||!defender.parryUntil||Date.now()>defender.parryUntil)return false;
 defender.parryUntil=0;resolveOnlineParryWaveFrom(defender,attackerId);
 const attacker=players.get(attackerId);if(attacker){const push=attacker.pos.clone().sub(defender.pos);if(push.lengthSq()<.001)push.set(0,0,1);push.normalize();attacker.pos.addScaledVector(push,5.8);attacker.pos.x=clamp(attacker.pos.x,-ARENA_LIMIT,ARENA_LIMIT);attacker.pos.z=clamp(attacker.pos.z,-ARENA_LIMIT,ARENA_LIMIT);attacker.mesh.position.copy(attacker.pos)}
 const gain=38*(defender.skinStats?.zGain||1);if(defender.id===myId){local.super=clamp(local.super+gain,0,100);showToast('ジャストガード！ 衝撃波で弾き返した ／ Z +'+Math.round(gain));showParryVisual()}
 broadcast({type:'parryFx',target:defender.id,attacker:attackerId,attackerX:attacker?.pos.x,attackerZ:attacker?.pos.z,defenderX:defender.pos.x,defenderZ:defender.pos.z,gain});updateHUD();return true;
}
function resolveLocalParryKnockback(origin,forward){
 if(!isHost)return;const moved=[];
 for(const p of players.values()){if(p.id===myId||p.hp<=0)continue;if(isTeamBattle()&&p.team===local.team)continue;const delta=new THREE.Vector3(p.pos.x-origin.x,0,p.pos.z-origin.z),dist=delta.length();if(dist>9||dist<.001)continue;const dir=delta.normalize();if(forward.dot(dir)<-.15)continue;p.pos.addScaledVector(dir,Math.max(3.5,6.5-dist*.22));p.pos.x=clamp(p.pos.x,-ARENA_LIMIT,ARENA_LIMIT);p.pos.z=clamp(p.pos.z,-ARENA_LIMIT,ARENA_LIMIT);p.mesh.position.copy(p.pos);moved.push({id:p.id,x:p.pos.x,z:p.pos.z})}
 if(moved.length)broadcast({type:'parryKnockback',players:moved,owner:myId});
}
function receiveParryFx(d){
 if(d.target===myId){const gain=Math.max(0,Number(d.gain)||38);local.super=clamp(local.super+gain,0,100);showToast('⚡ ジャストガード成功！ Zゲージ +'+Math.round(gain),1800);showParryVisual();updateHUD()}
 if(d.attacker===myId&&Number.isFinite(d.attackerX)&&Number.isFinite(d.attackerZ)){local.pos.set(d.attackerX,local.pos.y,d.attackerZ);camera.position.set(local.pos.x,1.72+local.pos.y,local.pos.z)}
 const attacker=players.get(d.attacker);if(attacker&&Number.isFinite(d.attackerX)&&Number.isFinite(d.attackerZ)){attacker.pos.set(d.attackerX,0,d.attackerZ);attacker.mesh.position.copy(attacker.pos)}
 const defender=players.get(d.target);if(defender&&Number.isFinite(d.defenderX)&&Number.isFinite(d.defenderZ)){defender.pos.set(d.defenderX,0,d.defenderZ);defender.mesh.position.copy(defender.pos)}
}
function activateOverdrive(broadcastStart=true){
 if(overdriveTriggered||matchEnded)return;overdriveTriggered=true;overdriveActive=true;
 const hud=$('overdriveHud'),banner=$('overdriveBanner'),time=$('timeText');if(hud)hud.classList.add('active');if(time)time.classList.add('overdrive-time');
 if(banner){banner.classList.remove('show');void banner.offsetWidth;banner.classList.add('show');setTimeout(()=>banner.classList.remove('show'),3500)}
 showEvent('⚠ オーバードライブ・コア暴走');showToast('残り30秒！ オーバードライブ突入！ 全員の攻撃力1.3倍',3600);
 tone(180,.24,'sawtooth',.085);setTimeout(()=>tone(260,.22,'sawtooth',.075),190);setTimeout(()=>tone(390,.28,'triangle',.08),390);
 if(scene?.userData?.core){const core=scene.userData.core;if(core.material?.emissive?.setHex){core.material.emissive.setHex(0xff174e);core.material.emissiveIntensity=3.2}}
 if(broadcastStart&&mode==='online'&&isHost)broadcast({type:'overdriveStart'});
 updateHUD();
}
function resetAdvancedCombatState(){
 parryPressedAt=-100000;parryCooldownUntil=0;overdriveActive=false;overdriveTriggered=false;
 const hud=$('overdriveHud'),time=$('timeText'),banner=$('overdriveBanner'),parry=$('parryBanner');if(hud)hud.classList.remove('active');if(time)time.classList.remove('overdrive-time');if(banner)banner.classList.remove('show');if(parry)parry.classList.remove('show');
 if(worldReady&&scene?.userData?.core){scene.userData.core.scale.setScalar(1);if(scene.userData.core.material)scene.userData.core.material.emissiveIntensity=1}
}
function updateCombatMiniStatus(){
 const root=$('combatMiniStatus');if(!root)return;
 const skin=getEquippedSkinStats(),name=getEquippedSkin().name,color='#'+getEquippedSkin().color.toString(16).padStart(6,'0');
 const pct=v=>{const n=Math.round((v-1)*100);return (n>0?'+':'')+n+'%'};
 const rows=[['speed','加速中',12,'#62eaff'],['rapid','連射強化',10,'#f47bff'],['damage','攻撃強化',10,'#ff9c65']].filter(([k])=>(Number(boosts[k])||0)>0);
 const buffsHtml=rows.length?rows.map(([k,label,max,c])=>{const seconds=Math.max(0,boosts[k]);return `<div class="buff-line"><b style="color:${c}">${label}</b><span>${seconds.toFixed(1)}秒</span><div class="buff-track"><i style="width:${clamp(seconds/max*100,0,100)}%;background:${c}"></i></div></div>`}).join(''):'<div class="buff-empty">一時強化なし</div>';
 root.innerHTML=`<div class="skin-line"><i class="skin-dot" style="background:${color};color:${color}"></i><b>${escapeHTML(name)}</b></div><div class="skin-bonuses">攻撃 ${pct(skin.attack)} ／ 防御 ${pct(skin.defense)} ／ 速度 ${pct(skin.speed)}${skin.zGain!==1?' ／ Z +'+Math.round((skin.zGain-1)*100)+'%':''}</div>${buffsHtml}${overdriveActive?'<div class="overdrive-mini">⚡ オーバードライブ ×1.3</div>':''}`;
}
// Eを押した瞬間だけを記録し、0.25秒以内に受けた攻撃をパリィ判定する。
document.addEventListener('keydown',e=>{if(e.code==='KeyE'&&!e.repeat&&gameStarted&&!paused){parryPressedAt=performance.now()}},true);
const __sendGuardStateBeforeParry=sendGuardState;
sendGuardState=function(value){if(value){parryPressedAt=performance.now();const p=players.get(myId);if(p)p.parryUntil=Date.now()+250;}return __sendGuardStateBeforeParry(value)};
const __hitLocalBeforeParry=hitLocal;
hitLocal=function(amount,attacker=null){
 if(performLocalParry(attacker))return;
 return __hitLocalBeforeParry(amount,attacker);
};
const __damageBotBeforeOverdrive=damageBot;
damageBot=function(bot,amount,attacker=null){return __damageBotBeforeOverdrive(bot,amount,attacker)};
const __resolveOnlineShotBeforeAdvanced=resolveOnlineShot;
resolveOnlineShot=function(d){
 if(!isHost||!d)return;
 const origin=new THREE.Vector3(d.x,d.y,d.z),dir=new THREE.Vector3(d.dx,d.dy,d.dz).normalize();let best=null,bestT=Infinity;
 for(const p of players.values()){if(p.id===d.shooter||p.hp<=0)continue;const center=p.pos.clone().add(new THREE.Vector3(0,1.05,0)),to=center.sub(origin),t=to.dot(dir);if(t<0||t>85)continue;const closest=origin.clone().addScaledVector(dir,t),dist=closest.distanceTo(center);if(dist<.95&&t<bestT){best=p;bestT=t}}
 if(!best)return;
 if(best.parryUntil&&Date.now()<=best.parryUntil){best.parryUntil=0;resolveOnlineParryWaveFrom(best,d.shooter);const shooter=players.get(d.shooter);if(shooter){const push=shooter.pos.clone().sub(best.pos);if(push.lengthSq()<.001)push.set(0,0,1);push.normalize();shooter.pos.addScaledVector(push,5.5);shooter.pos.x=clamp(shooter.pos.x,-ARENA_LIMIT,ARENA_LIMIT);shooter.pos.z=clamp(shooter.pos.z,-ARENA_LIMIT,ARENA_LIMIT);shooter.mesh.position.copy(shooter.pos)}const gain=38*(best.skinStats?.zGain||1);if(best.id===myId){local.super=clamp(local.super+gain,0,100);showToast('ジャストガード！ 弾き返し成功 ／ Z +'+Math.round(gain));showParryVisual()}broadcast({type:'parryFx',target:best.id,attacker:d.shooter,attackerX:shooter?.pos.x,attackerZ:shooter?.pos.z,defenderX:best.pos.x,defenderZ:best.pos.z,gain});updateHUD();return}
 const amount=calculateBattleDamage(Number(d.damage)||20,players.get(d.shooter),best,{attackIncluded:true});best.hp=Math.max(0,best.hp-amount);const dead=best.hp<=0;const msg={type:'damage',target:best.id,amount,shooter:d.shooter,dead};if(dead&&players.has(d.shooter)){const sh=players.get(d.shooter);sh.score+=100;sh.kills+=1;if(d.shooter===myId){local.score=sh.score;local.kills=sh.kills;local.super=clamp(local.super+18*getEquippedSkinStats().zGain,0,100)}}broadcast(msg);if(best.id===myId){local.hp=best.hp;damageEffect();if(dead)respawnLocal()}if(dead){best.hp=100;best.pos.set(rand(-25,25),0,rand(-25,25));best.mesh.position.copy(best.pos)}updateHUD();
};
const __resolveOnlineExplosionBeforeOverdrive=resolveOnlineExplosion;
resolveOnlineExplosion=function(d){if(!isHost||!d)return;return __resolveOnlineExplosionBeforeOverdrive(d)};
// 既存のオンライン必殺技ダメージも、全員共通の1.3倍補正を受ける。
const __resolveOnlineSuperBeforeOverdrive=resolveOnlineSuper;
resolveOnlineSuper=function(d){if(!isHost||!d)return;const center=new THREE.Vector3(d.x,0,d.z),attacker=players.get(d.shooter);for(const p of players.values()){if(p.id===d.shooter||p.hp<=0)continue;if(p.pos.distanceTo(center)<13){if(resolveOnlineParryImpact(p,d.shooter))continue;const amount=calculateBattleDamage(65,attacker,p,{attackIncluded:false}),msg={type:'damage',target:p.id,amount,shooter:d.shooter,dead:p.hp-amount<=0};p.hp=Math.max(0,p.hp-amount);if(p.id===myId){local.hp=p.hp;damageEffect();if(p.hp<=0)respawnLocal()}if(p.hp<=0&&attacker){attacker.score=(attacker.score||0)+100;attacker.kills=(attacker.kills||0)+1;if(attacker.id===myId){local.score=attacker.score;local.kills=attacker.kills;showKillConfirm()}}broadcast(msg);if(p.hp<=0&&p.id!==myId){p.hp=100;p.pos.copy(findOpenPosition(-25,25,.9));p.mesh.position.copy(p.pos)}}}broadcast({type:'superFx',x:d.x,z:d.z});updateHUD()};
// CPU・自分・他プレイヤーすべての攻撃をオーバードライブ倍率へ統一。
const __botAIBeforeOverdrive=botAI;
botAI=function(dt){__botAIBeforeOverdrive(dt)};
const __updateTimerBeforeOverdrive=updateTimer;
updateTimer=function(dt){
 if(matchSeconds>0&&!overdriveTriggered&&!matchEnded&&['single','boss','online'].includes(mode)){
  const projectedLeft=matchSeconds-(matchElapsed+dt);
  if(projectedLeft<=30&&projectedLeft>0)activateOverdrive(true);
 }
 __updateTimerBeforeOverdrive(dt);
};
const __updateEventsBeforeOverdrive=updateEvents;
updateEvents=function(dt){
 __updateEventsBeforeOverdrive(dt);
 const core=scene?.userData?.core;if(core&&overdriveActive){const pulse=1+Math.sin(performance.now()*.012)*.12;core.scale.setScalar(pulse);if(core.material?.emissive?.setHex){core.material.emissive.setHex(0xff174e);core.material.emissiveIntensity=2.8+Math.sin(performance.now()*.01)*.8}}
};
const __updateHUDBeforeAdvanced=updateHUD;
updateHUD=function(){__updateHUDBeforeAdvanced();updateCombatMiniStatus()};
const __setupMatchBeforeAdvanced=setupMatch;
setupMatch=function(){resetAdvancedCombatState();__setupMatchBeforeAdvanced();if(scene?.userData?.core){scene.userData.core.scale.setScalar(1);if(scene.userData.core.material)scene.userData.core.material.emissiveIntensity=1}updateCombatMiniStatus()};
const __endMatchBeforeAdvanced=endMatch;
endMatch=function(){const r=__endMatchBeforeAdvanced();overdriveActive=false;const hud=$('overdriveHud'),time=$('timeText');if(hud)hud.classList.remove('active');if(time)time.classList.remove('overdrive-time');return r};
const __handleNetworkBeforeAdvancedCombat=handleNetwork;
handleNetwork=function(d,conn){
 if(d?.type==='guardState'&&isHost){const p=players.get(d.id);if(p){p.guard=!!d.guard;if(d.guard)p.parryUntil=Date.now()+250}}
 if(d?.type==='parryShockwaveRequest'&&isHost){const defender=players.get(d.id);if(defender){const origin=defender.pos.clone(),forward=new THREE.Vector3(-Math.sin(Number(d.yaw)||0),0,-Math.cos(Number(d.yaw)||0)),moved=[];for(const p of players.values()){if(p.id===defender.id||p.hp<=0)continue;if(isTeamBattle()&&p.team===defender.team)continue;const delta=new THREE.Vector3(p.pos.x-origin.x,0,p.pos.z-origin.z),dist=delta.length();if(dist>9||dist<.001)continue;const dir=delta.normalize();if(forward.dot(dir)<-.15)continue;p.pos.addScaledVector(dir,Math.max(3.5,6.5-dist*.22));p.pos.x=clamp(p.pos.x,-ARENA_LIMIT,ARENA_LIMIT);p.pos.z=clamp(p.pos.z,-ARENA_LIMIT,ARENA_LIMIT);p.mesh.position.copy(p.pos);moved.push({id:p.id,x:p.pos.x,z:p.pos.z})}if(moved.length)broadcast({type:'parryKnockback',players:moved,owner:defender.id});}}
 if(d?.type==='parryKnockback'){for(const q of d.players||[]){if(q.id===myId&&local.pos){local.pos.x=q.x;local.pos.z=q.z;camera.position.set(local.pos.x,1.72+local.pos.y,local.pos.z)}const p=players.get(q.id);if(p){p.pos.set(q.x,0,q.z);p.mesh.position.copy(p.pos)}}return}
 if(d?.type==='parryFx'){if(d.target!==myId&&Number.isFinite(d.defenderX)&&Number.isFinite(d.defenderZ))spawnBurst(new THREE.Vector3(d.defenderX,1,d.defenderZ),0x66fff1,20,1.1);receiveParryFx(d);return}
 if(d?.type==='overdriveStart'){activateOverdrive(false);return}
 return __handleNetworkBeforeAdvancedCombat(d,conn);
};
// ===== STABILITY PATCH: unified damage, bot navigation, tutorial rescue, GPU cleanup, lobby roster and touch-look =====
function calculateBattleDamage(base,attacker=null,defender=null,options={}){
 let amount=Math.max(0,Number(base)||0);
 if(!options.attackIncluded){const atk=attacker?.skinStats||(attacker?.id===myId?getEquippedSkinStats():null);amount*=Number(atk?.attack)||1;}
 if(options.overdrive!==false)amount*=overdriveMultiplier();
 if(options.defense!==false){const def=defender?.isLocal?getEquippedSkinStats():defender?.skinStats;amount/=Number(def?.defense)||1;}
 return amount;
}

// CPU team is communicated by the colored floor ring; its nameplate retains its skin role.
// (assignBotTeam above deliberately does not replace the nameplate.)

// CPU obstacle navigation: resolve the proposed movement against expanded obstacle bounds and choose a sidestep.
function resolveBotObstacleCollisions(bot,previous){
 if(!bot?.mesh||!previous)return;
 const pos=bot.mesh.position, radius=.62;
 for(const o of obstacles){
  if(pos.y>o.top+.15)continue;
  const minX=o.x-o.hx-radius,maxX=o.x+o.hx+radius,minZ=o.z-o.hz-radius,maxZ=o.z+o.hz+radius;
  if(pos.x<=minX||pos.x>=maxX||pos.z<=minZ||pos.z>=maxZ)continue;
  const cameFromLeft=previous.x<=minX,cameFromRight=previous.x>=maxX,cameFromFront=previous.z<=minZ,cameFromBack=previous.z>=maxZ;
  if(cameFromLeft)pos.x=minX;else if(cameFromRight)pos.x=maxX;else if(cameFromFront)pos.z=minZ;else if(cameFromBack)pos.z=maxZ;
  else{const pushes=[{v:pos.x-minX,axis:'x',value:minX},{v:maxX-pos.x,axis:'x',value:maxX},{v:pos.z-minZ,axis:'z',value:minZ},{v:maxZ-pos.z,axis:'z',value:maxZ}].sort((a,b)=>a.v-b.v);pos[pushes[0].axis]=pushes[0].value;}
  bot.strafe=(bot.strafe||1)*-1;bot.move=Math.min(Number(bot.move)||.3,.35);
  const dx=pos.x-(bot.target?.x??pos.x),dz=pos.z-(bot.target?.z??pos.z),len=Math.hypot(dx,dz)||1;
  if(bot.target?.set)bot.target.set(clamp(pos.x+(-dz/len)*bot.strafe*6,-ARENA_LIMIT,ARENA_LIMIT),0,clamp(pos.z+(dx/len)*bot.strafe*6,-ARENA_LIMIT,ARENA_LIMIT));
 }
}
const __botAIBeforeNavigationFix=botAI;
botAI=function(dt){
 const previous=new Map();for(const b of bots)if(b.alive&&!b.dummy)previous.set(b,{x:b.mesh.position.x,z:b.mesh.position.z});
 __botAIBeforeNavigationFix(dt);
 for(const [b,p] of previous){if(b.alive)resolveBotObstacleCollisions(b,p)}
};

// Tutorial grenade rescue: when the grenade step has no grenade and no crate remains, respawn a supply crate nearby.
let tutorialSupplyRescueTimer=0,tutorialSupplyRescueSerial=0;
updateTutorial=function(dt=0){
 if(mode!=='tutorial'){tutorialSupplyRescueTimer=0;return}
 if(tutorialStep===6&&local.grenades<=0){
  const hasCrate=items.some(it=>it.kind==='grenadeBox');
  if(hasCrate){tutorialSupplyRescueTimer=0;return}
  if(tutorialSupplyRescueTimer<=0){tutorialSupplyRescueTimer=3.2;showToast('手榴弾がありません。補給箱を再配置します…',1800);return}
  tutorialSupplyRescueTimer=Math.max(0,tutorialSupplyRescueTimer-dt);
  if(tutorialSupplyRescueTimer===0&&!items.some(it=>it.kind==='grenadeBox')){
   const a=local.pos||new THREE.Vector3(0,0,0);let x=clamp(a.x+3.2,-ARENA_LIMIT,ARENA_LIMIT),z=clamp(a.z-2.2,-ARENA_LIMIT,ARENA_LIMIT);
   const blocked=obstacles.some(o=>Math.abs(x-o.x)<o.hx+1.2&&Math.abs(z-o.z)<o.hz+1.2);
   if(blocked){x=clamp(a.x-3.2,-ARENA_LIMIT,ARENA_LIMIT);z=clamp(a.z+2.2,-ARENA_LIMIT,ARENA_LIMIT)}
   createItem({id:'tutorial_rescue_'+(++tutorialSupplyRescueSerial),kind:'grenadeBox',x,z},true);showToast('救済補給箱が再出現！ 緑色の箱を拾おう',2600);tone(640,.12,'triangle');
  }
 }else tutorialSupplyRescueTimer=0;
};

// Kill confirmation: red expanding marker and a dedicated high-pitched confirmation sound.
let killConfirmTimerId=0;
function showKillConfirm(){
 const cross=$('crosshair'),label=$('killMarkerText');if(!cross)return;
 cross.classList.remove('kill-confirm');void cross.offsetWidth;cross.classList.add('kill-confirm');if(label)label.classList.add('show');
 if(killConfirmTimerId)clearTimeout(killConfirmTimerId);
 killConfirmTimerId=setTimeout(()=>{cross.classList.remove('kill-confirm');if(label)label.classList.remove('show')},430);
 tone(1180,.055,'triangle',.09);setTimeout(()=>tone(1540,.075,'sine',.055),55);
}
const __damageBotBeforeKillMarker=damageBot;
damageBot=function(bot,amount,attacker=null){const before=local.kills||0;const result=__damageBotBeforeKillMarker(bot,amount,attacker);if((local.kills||0)>before)showKillConfirm();return result};
const __resolveShotBeforeKillMarker=resolveOnlineShot;
resolveOnlineShot=function(d){const before=local.kills||0;const result=__resolveShotBeforeKillMarker(d);if((local.kills||0)>before)showKillConfirm();return result};
const __resolveExplosionBeforeKillMarker=resolveOnlineExplosion;
resolveOnlineExplosion=function(d){const before=local.kills||0;const result=__resolveExplosionBeforeKillMarker(d);if((local.kills||0)>before)showKillConfirm();return result};

// Compact online lobby roster showing each connected player and their equipped skin.
function renderOnlineLobbyRoster(){
 const root=$('onlineLobbyPlayers'),count=$('onlineLobbyCount');if(!root||typeof players==='undefined')return;
 const roster=[...players.values()];if(count)count.textContent=roster.length+' / '+MAX_PLAYERS+' 人';
 if(!roster.length){root.innerHTML='<div class="online-lobby-empty">ルームを作成、または参加すると一覧が表示されます。</div>';return}
 root.innerHTML=roster.map(p=>{
  const skin=PROFILE_SKINS.find(x=>x.id===p.skinId)||PROFILE_SKINS.find(x=>x.color===Number(p.color))||PROFILE_SKINS[0];
  const color='#'+Number(skin.color||p.color||0x55ddff).toString(16).padStart(6,'0').slice(-6);
  const host=(isHost&&p.id===myId)||(!isHost&&p.id===hostId);
  return `<div class="online-player-row"><i style="--player-color:${color}"></i><span class="online-player-name">${escapeHTML(p.name||'プレイヤー')}</span><small>${escapeHTML(skin.name)}</small><b>${host?'主催者':'参加済み'}</b></div>`;
 }).join('');
}
const __spawnPlayerBeforeLobbyRoster=spawnPlayer;
spawnPlayer=function(id,name,color,isLocal=false,skinId=null){const p=__spawnPlayerBeforeLobbyRoster(id,name,color,isLocal,skinId);renderOnlineLobbyRoster();return p};
const __wireConnectionBeforeLobbyRoster=wireConnection;
wireConnection=function(conn){__wireConnectionBeforeLobbyRoster(conn);conn.on('close',renderOnlineLobbyRoster)};
const __handleNetworkBeforeLobbyRoster=handleNetwork;
handleNetwork=function(d,conn){const before=local.kills||0;const result=__handleNetworkBeforeLobbyRoster(d,conn);if((local.kills||0)>before)showKillConfirm();renderOnlineLobbyRoster();return result};

// Mobile touch-look: swipe on the right half of the actual 3D canvas; left-side movement pad remains untouched.
let touchLookIdentifier=null,touchLookX=0,touchLookY=0;
function bindMobileTouchLook(){
 if(!renderer?.domElement||renderer.domElement.dataset.touchLookBound==='1')return;
 const canvas=renderer.domElement;canvas.dataset.touchLookBound='1';canvas.style.touchAction='none';
 canvas.addEventListener('touchstart',e=>{
  if(!gameStarted||paused||touchLookIdentifier!==null)return;
  if(e.target?.closest?.('#touchControls'))return;const t=[...e.changedTouches].find(q=>q.clientX>=innerWidth*.48&&q.clientY<innerHeight*.82);if(!t)return;
  touchLookIdentifier=t.identifier;touchLookX=t.clientX;touchLookY=t.clientY;e.preventDefault();
 },{passive:false});
 canvas.addEventListener('touchmove',e=>{
  if(touchLookIdentifier===null||!gameStarted||paused)return;
  const t=[...e.changedTouches].find(q=>q.identifier===touchLookIdentifier);if(!t)return;
  const dx=t.clientX-touchLookX,dy=t.clientY-touchLookY;touchLookX=t.clientX;touchLookY=t.clientY;
  local.yaw-=dx*.0042;local.pitch=clamp(local.pitch-dy*.0036,-1.42,1.42);if(camera)camera.rotation.set(local.pitch,local.yaw,0,'YXZ');e.preventDefault();
 },{passive:false});
 const clearTouch=e=>{if([...e.changedTouches].some(t=>t.identifier===touchLookIdentifier))touchLookIdentifier=null};
 canvas.addEventListener('touchend',clearTouch,{passive:true});canvas.addEventListener('touchcancel',clearTouch,{passive:true});
}
const __initWorldBeforeTouchLook=initWorld;
initWorld=function(){__initWorldBeforeTouchLook();bindMobileTouchLook()};

// Per-match cleanup and roster refresh; profile, stages, Z command and online systems are unchanged.
const __setupMatchBeforeStabilityPatch=setupMatch;
setupMatch=function(){tutorialSupplyRescueTimer=0;touchLookIdentifier=null;__setupMatchBeforeStabilityPatch();renderOnlineLobbyRoster()};
renderOnlineLobbyRoster();

// end stability patch


// ===== 最終安定化パッチ：タッチ競合・ボス衝突・切断復帰・描画共有・導線 =====

// Bosses use a larger collision radius to match their 1.9x body scale.
function resolveBotObstacleCollisions(bot, previous) {
 if (!bot?.mesh || !previous) return;
 const pos = bot.mesh.position;
 const radius = bot.isBoss ? 1.15 : 0.62;
 for (const o of obstacles) {
  if (pos.y > o.top + 0.15) continue;
  const minX=o.x-o.hx-radius, maxX=o.x+o.hx+radius;
  const minZ=o.z-o.hz-radius, maxZ=o.z+o.hz+radius;
  if (pos.x<=minX || pos.x>=maxX || pos.z<=minZ || pos.z>=maxZ) continue;
  const cameFromLeft=previous.x<=minX, cameFromRight=previous.x>=maxX;
  const cameFromFront=previous.z<=minZ, cameFromBack=previous.z>=maxZ;
  if (cameFromLeft) pos.x=minX;
  else if (cameFromRight) pos.x=maxX;
  else if (cameFromFront) pos.z=minZ;
  else if (cameFromBack) pos.z=maxZ;
  else {
   const pushes=[
    {v:pos.x-minX,axis:'x',value:minX},
    {v:maxX-pos.x,axis:'x',value:maxX},
    {v:pos.z-minZ,axis:'z',value:minZ},
    {v:maxZ-pos.z,axis:'z',value:maxZ}
   ].sort((a,b)=>a.v-b.v);
   pos[pushes[0].axis]=pushes[0].value;
  }
  bot.strafe=(bot.strafe||1)*-1;
  bot.move=Math.min(Number(bot.move)||0.3,0.35);
  const dx=pos.x-(bot.target?.x??pos.x), dz=pos.z-(bot.target?.z??pos.z), len=Math.hypot(dx,dz)||1;
  if(bot.target?.set) bot.target.set(
   clamp(pos.x+(-dz/len)*bot.strafe*6,-ARENA_LIMIT,ARENA_LIMIT),0,
   clamp(pos.z+(dx/len)*bot.strafe*6,-ARENA_LIMIT,ARENA_LIMIT)
  );
 }
}

// Reduce the active setupMatch wrapper depth: call the original setup implementation
// once, then apply the accumulated setup stages in one explicit, ordered function.
setupMatch = function() {
 tutorialSupplyRescueTimer=0;
 touchLookIdentifier=null;
 resetAdvancedCombatState();
 __setupMatchExpanded();
 targetScore=Number($('scoreLimit')?.value??1000);
 killStreak=0; lastSupplyDropAt=0; killFeedQueue=[];
 const feed=$('killFeed'); if(feed) feed.innerHTML='';
 tutorialLook=0; tutorialHit=0; tutorialWeaponChanged=false; local.supplyCharges=0;
 if(mode==='tutorial') {
  local.grenades=0; local.super=0;
  for(const it of [...items]) if(it.kind==='grenadeBox') removeItemById(it.id);
  createItem({id:'tutorial_grenade_supply',kind:'grenadeBox',x:5,z:-9},true);
 }
 renderTutorialGuide();
 profileComboCount=0; profileComboAt=0; combatStyle='melee';
 meleePunchCooldown=meleeKickCooldown=meleeComboStep=meleeComboWindow=0;
 meleeViewKind=''; meleeViewTimer=0; meleeGuardProgress=0; grenadeCrateTimer=rand(22,34);
 if(meleeView) meleeView.visible=true;
 if(worldReady) applyArenaStage();
 if(scene?.userData?.core) {
  scene.userData.core.scale.setScalar(1);
  if(scene.userData.core.material) scene.userData.core.material.emissiveIntensity=1;
 }
 updateCombatHUD(); updateCombatMiniStatus(); updateHUD(); renderOnlineLobbyRoster();
};

// Flatten updateHUD to the core HUD plus its score, combat, and mini-status extensions.
updateHUD = function() {
 __updateHUDExtended();
 const goal=$('targetScoreHud');
 if(goal) {
  if(targetScore<=0) goal.textContent='得点目標なし';
  else {
   let current=0;
   if(isTeamBattle()) current=getTeamTotals()[local.team]||0;
   else current=Math.max(local.score,...bots.filter(b=>!b.dummy).map(b=>b.score||0),...[...players.values()].map(p=>p.score||0));
   goal.textContent='目標 '+targetScore.toLocaleString()+'点 ／ 首位 '+current.toLocaleString()+'点';
  }
 }
 updateCombatHUD(); updateCombatMiniStatus();
};

// Keep the full grenade-drop / streak / tutorial behavior but remove the no-op
// overdrive pass-through wrapper from the active damageBot call chain.
damageBot = function(bot, amount, attacker=null) {
 const before=local.kills||0;
 const result=__damageBotBeforeOverdrive(bot,amount,attacker);
 if((local.kills||0)>before) showKillConfirm();
 return result;
};

// Shared spark geometry: one unit sphere is reused, each particle only changes scale.
const pooledSparkGeometry = new THREE.SphereGeometry(1,6,6);
pooledSparkGeometry.userData = pooledSparkGeometry.userData || {};
pooledSparkGeometry.userData.neonSharedSparkGeometry = true;
const __disposeObjectResourcesBeforeSparkPool = disposeObjectResources;
disposeObjectResources = function(root) {
 if(!root) return;
 const pooledMeshes=[];
 root.traverse?.(o=>{
  if(o.geometry===pooledSparkGeometry) { pooledMeshes.push(o); o.geometry=null; }
 });
 __disposeObjectResourcesBeforeSparkPool(root);
 for(const mesh of pooledMeshes) mesh.geometry=pooledSparkGeometry;
};
spawnBurst = function(pos,color,count=12,size=1) {
 if(!scene || !pos) return;
 for(let i=0;i<count;i++) {
  const particleSize=rand(.035,.12)*size;
  const material=new THREE.MeshBasicMaterial({color,transparent:true,depthWrite:false});
  const mesh=new THREE.Mesh(pooledSparkGeometry,material);
  mesh.scale.setScalar(particleSize);
  mesh.position.copy(pos);
  scene.add(mesh);
  particles.push({mesh,vel:new THREE.Vector3(rand(-1,1),rand(-.2,1.4),rand(-1,1)).multiplyScalar(rand(3,9)),life:rand(.25,.8),max:.8,kind:'spark',pooledGeometry:true});
 }
};

// Host disconnect: stop the frozen match and give the client a clear route back to title.
let hostDisconnectOverlayShown=false;
function leaveAfterHostDisconnect() {
 hostDisconnectOverlayShown=false;
 gameStarted=false; paused=false; keys={}; touchLookIdentifier=null;
 try { document.exitPointerLock?.(); } catch(_) {}
 try { connections.forEach(c=>{try{c.close()}catch(_){}}); } catch(_) {}
 connections.clear();
 if(peer) { try{peer.destroy()}catch(_){} peer=null; }
 for(const p of players.values()) if(p.mesh) { scene?.remove(p.mesh); disposeObjectResources(p.mesh); }
 players.clear(); isHost=false; hostId=null; myId='local';
 $('overlay')?.classList.remove('show');
 setMode('single');
 returnToMenu();
 if($('onlineStatus')) status('ホストとの接続が終了しました。タイトル画面に戻りました。');
 renderOnlineLobbyRoster();
}
function showHostDisconnectedOverlay() {
 if(hostDisconnectOverlayShown) return;
 hostDisconnectOverlayShown=true; paused=true;
 try { document.exitPointerLock?.(); } catch(_) {}
 const card=$('overlayCard');
 if(card) card.innerHTML=`<div class="host-lost-mark">⚡</div><h2>ホストとの接続が切断されました</h2><p>通信が終了したため、この試合を続けることはできません。タイトル画面へ戻り、別のルームへ参加してください。</p><div class="overlay-actions"><button class="primary" id="hostLostReturn">タイトルへ戻る</button></div>`;
 $('overlay')?.classList.add('show');
 const button=$('hostLostReturn'); if(button) button.onclick=leaveAfterHostDisconnect;
 if($('onlineStatus')) status('ホストとの接続が切断されました。タイトルへ戻ってください。');
}
const __wireConnectionBeforeHostDisconnect=wireConnection;
wireConnection=function(conn) {
 __wireConnectionBeforeHostDisconnect(conn);
 conn.on('close',()=>{
  if(!isHost && mode==='online' && hostId && conn.peer===hostId && gameStarted) showHostDisconnectedOverlay();
 });
};

// Flatten the active handleNetwork stack into one dispatcher. The original core handler
// remains the fallback for standard room, pose, damage, item and game-start messages.
handleNetwork = function(d,conn) {
 const beforeKills=local.kills||0;
 const finish=result=>{
  if((local.kills||0)>beforeKills) showKillConfirm();
  renderOnlineLobbyRoster();
  return result;
 };
 if(!d || typeof d!=='object') return finish();
 if(d.type==='explosionRequest' && isHost) return finish(resolveOnlineExplosion(d));
 if(d.type==='explosionFx') {
  spawnBurst(new THREE.Vector3(Number(d.x)||0,0,Number(d.z)||0),0xff873c,24,1.5);
  return finish();
 }
 if(d.type==='meleeFx' && d.hit && d.shooter===myId) recordProfileComboHit();
 if(d.type==='meleeRequest' && isHost) return finish(resolveOnlineMelee(d));
 if(d.type==='meleeDamage') return finish(__handleNetworkExpanded({...d,type:'damage'},conn));
 if(d.type==='meleeFx') {
  spawnBurst(new THREE.Vector3(Number(d.x)||0,1,Number(d.z)||0),Number(d.color)||0xffbd63,d.hit?15:6,d.hit?1.05:.55);
  if(d.hit && d.shooter===myId) triggerHitFeedback(Number(d.amount)||20,d.kind||'punch');
  return finish();
 }
 if(d.type==='guardState') {
  const p=players.get(d.id);
  if(p) { p.guard=!!d.guard; if(isHost && d.guard) p.parryUntil=Date.now()+250; }
  return finish();
 }
 if(d.type==='pose') { const p=players.get(d.id); if(p) p.yaw=Number(d.yaw)||0; }
 if(d.type==='gameStart' && d.stageId && ARENA_STAGES.some(st=>st.id===d.stageId)) {
  selectedStageId=d.stageId; applyArenaStage();
 }
 if(d.type==='parryShockwaveRequest' && isHost) {
  const defender=players.get(d.id);
  if(defender) {
   const origin=defender.pos.clone();
   const forward=new THREE.Vector3(-Math.sin(Number(d.yaw)||0),0,-Math.cos(Number(d.yaw)||0));
   const moved=[];
   for(const p of players.values()) {
    if(p.id===defender.id || p.hp<=0) continue;
    if(isTeamBattle() && p.team===defender.team) continue;
    const delta=new THREE.Vector3(p.pos.x-origin.x,0,p.pos.z-origin.z),dist=delta.length();
    if(dist>9 || dist<.001) continue;
    const dir=delta.normalize(); if(forward.dot(dir)<-.15) continue;
    p.pos.addScaledVector(dir,Math.max(3.5,6.5-dist*.22));
    p.pos.x=clamp(p.pos.x,-ARENA_LIMIT,ARENA_LIMIT); p.pos.z=clamp(p.pos.z,-ARENA_LIMIT,ARENA_LIMIT);
    p.mesh.position.copy(p.pos); moved.push({id:p.id,x:p.pos.x,z:p.pos.z});
   }
   if(moved.length) broadcast({type:'parryKnockback',players:moved,owner:defender.id});
  }
  return finish();
 }
 if(d.type==='parryKnockback') {
  for(const q of d.players||[]) {
   if(q.id===myId && local.pos) { local.pos.x=q.x; local.pos.z=q.z; camera.position.set(local.pos.x,1.72+local.pos.y,local.pos.z); }
   const p=players.get(q.id); if(p) { p.pos.set(q.x,0,q.z); p.mesh.position.copy(p.pos); }
  }
  return finish();
 }
 if(d.type==='parryFx') {
  if(d.target!==myId && Number.isFinite(d.defenderX) && Number.isFinite(d.defenderZ)) spawnBurst(new THREE.Vector3(d.defenderX,1,d.defenderZ),0x66fff1,20,1.1);
  receiveParryFx(d); return finish();
 }
 if(d.type==='overdriveStart') { activateOverdrive(false); return finish(); }
 return finish(__handleNetworkExpanded(d,conn));
};

// Parry input window feedback: cyan glow for the 0.25-second perfect-guard window.
let parryGuideTimer=0,parryGuideUntil=0;
function showParryWindowGuide() {
 const banner=$('combatModeBanner'); if(!banner) return;
 parryGuideUntil=performance.now()+250;
 banner.classList.remove('parry-window'); void banner.offsetWidth; banner.classList.add('parry-window');
 if(parryGuideTimer) clearTimeout(parryGuideTimer);
 parryGuideTimer=setTimeout(()=>banner.classList.remove('parry-window'),265);
}
const __sendGuardStateBeforeGuide=sendGuardState;
sendGuardState=function(value) {
 if(value && gameStarted && !paused) showParryWindowGuide();
 return __sendGuardStateBeforeGuide(value);
};
const __updateCombatHUDBeforeParryGuide=updateCombatHUD;
updateCombatHUD=function() {
 __updateCombatHUDBeforeParryGuide();
 const banner=$('combatModeBanner');
 if(banner && performance.now()<parryGuideUntil) banner.classList.add('parry-window');
};

// Tutorial completion actions are inserted into the existing guide only at step 8.
function syncTutorialCompletionActions() {
 const panel=$('tutorialGuide'); if(!panel) return;
 let actions=$('tutorialFinishActions');
 if(mode!=='tutorial' || tutorialStep!==8) { if(actions) actions.remove(); return; }
 if(!actions) {
  actions=document.createElement('div'); actions.id='tutorialFinishActions'; actions.className='tutorial-finish-actions';
  actions.innerHTML='<button type="button" class="primary" id="tutorialToCpu">▶ CPU対戦へ進む</button><button type="button" id="tutorialToTitle">タイトルへ戻る</button>';
  const collapse=$('tutorialCollapse');
  if(collapse?.parentNode) collapse.parentNode.insertBefore(actions,collapse); else panel.appendChild(actions);
 }
 const cpu=$('tutorialToCpu'), title=$('tutorialToTitle');
 if(cpu && cpu.dataset.bound!=='1') {
  cpu.dataset.bound='1'; cpu.addEventListener('click',()=>{
   $('tutorialGuide').style.display='none'; $('overlay')?.classList.remove('show');
   gameStarted=false; paused=false; document.exitPointerLock?.(); setMode('single');
   requestAnimationFrame(()=>{ if(!gameStarted) beginGame(false); });
  });
 }
 if(title && title.dataset.bound!=='1') {
  title.dataset.bound='1'; title.addEventListener('click',()=>{
   $('tutorialGuide').style.display='none'; setMode('single'); returnToMenu();
  });
 }
}
const __renderTutorialGuideBeforeFinishButtons=renderTutorialGuide;
renderTutorialGuide=function() { __renderTutorialGuideBeforeFinishButtons(); syncTutorialCompletionActions(); };
const __setTutorialStepBeforeFinishButtons=setTutorialStep;
setTutorialStep=function(step) { __setTutorialStepBeforeFinishButtons(step); syncTutorialCompletionActions(); };
const __updateTutorialBeforeFinishButtons=updateTutorial;
updateTutorial=function(dt=0) { __updateTutorialBeforeFinishButtons(dt); if(mode==='tutorial' && tutorialStep===8) syncTutorialCompletionActions(); };

// AudioContext recovery for Safari / throttled tabs. Resume on sound use and user gestures.
function resumeAudioContextIfSuspended() {
 try {
  if(!soundOn) return;
  if(!audioCtx) { const AC=window.AudioContext||window.webkitAudioContext; if(AC) audioCtx=new AC(); }
  if(audioCtx?.state==='suspended') { const p=audioCtx.resume(); if(p?.catch) p.catch(()=>{}); }
 } catch(_) {}
}
const __toneBeforeAudioRecovery=tone;
tone=function(...args) { resumeAudioContextIfSuspended(); return __toneBeforeAudioRecovery(...args); };
for(const eventName of ['pointerdown','touchstart','keydown']) {
 document.addEventListener(eventName,resumeAudioContextIfSuspended,{capture:true,passive:true});
}

// Visual polish for the short parry input window and tutorial / disconnect actions.
if(!$('neon-final-hardening-style')) {
 const style=document.createElement('style'); style.id='neon-final-hardening-style';
 style.textContent=`
 #combatModeBanner.parry-window{border-color:#b7fff7!important;color:#eaffff!important;background:linear-gradient(135deg,#063b42f5,#071d35f5)!important;box-shadow:0 0 10px #52fff7,0 0 26px #19e6e0,0 0 48px #11c9ff88,inset 0 0 18px #8fffff44!important;animation:parryWindowPulse .12s alternate infinite}
 #combatModeBanner.parry-window:after{content:'PARRY WINDOW 0.25s';display:inline-block;margin-left:10px;padding:2px 7px;border:1px solid #aafff5;border-radius:999px;background:#063c42;color:#cffffa;font-size:9px;letter-spacing:.1em;vertical-align:middle}
 @keyframes parryWindowPulse{from{filter:brightness(1)}to{filter:brightness(1.55)}}
 .tutorial-finish-actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}
 .tutorial-finish-actions button{flex:1;min-width:125px;padding:9px 10px;border-radius:9px;border:1px solid #d5b85d88;background:#131a25;color:#f5e7bd;font-weight:900;cursor:pointer}
 .tutorial-finish-actions button.primary{background:linear-gradient(110deg,#a87924,#e4c66e 52%,#176b7d);color:#08121a;border-color:#ffe08a;box-shadow:0 0 18px #eac75a55}
 .host-lost-mark{font-size:42px;color:#ffcf67;text-shadow:0 0 24px #ffc85d88;text-align:center;margin-bottom:8px}
 `;
 document.head.appendChild(style);
}

// end final hardening patch


// ===== PERFORMANCE / FAIR-PLAY / UX UPDATE =====
// Data-driven read-only snapshots for easier balance tuning without changing live gameplay arrays.
const NEON_GAME_DATA = Object.freeze({
  WEAPONS: Object.freeze(weapons.map(w => Object.freeze({...w}))),
  SKINS: Object.freeze((PROFILE_SKINS || []).map(x => Object.freeze({...x}))),
  STAGES: Object.freeze((ARENA_STAGES || []).map(x => Object.freeze({...x})))
});
window.NEON_STRIKE_DATA = NEON_GAME_DATA;

// Explicit state machine; legacy booleans remain synchronized for compatibility with the original game.
let gameState = 'TITLE';
let simAccumulator = 0;
let radarUpdateTimer = 0, hudUpdateTimer = 0;
const FIXED_STEP = 1 / 60;
const MAX_FIXED_STEPS = 8;
const STATE_TRANSITIONS = Object.freeze({
  TITLE: ['PLAYING'],
  PLAYING: ['PAUSED', 'RESULT', 'TITLE'],
  PAUSED: ['PLAYING', 'RESULT', 'TITLE'],
  RESULT: ['PLAYING', 'TITLE']
});
function setGameState(next, force = false) {
  if (!['TITLE','PLAYING','PAUSED','RESULT'].includes(next)) return false;
  if (!force && next !== gameState && !(STATE_TRANSITIONS[gameState] || []).includes(next)) return false;
  gameState = next;
  document.documentElement.dataset.gameState = next;
  if (next === 'TITLE' || next === 'RESULT') simAccumulator = 0;
  return true;
}
window.getNeonStrikeGameState = () => gameState;

// Shared geometry pool for repeated projectile / muzzle / tracer primitives.
const sharedProjectileGeometry = new THREE.SphereGeometry(1, 8, 8);
const sharedTracerGeometry = new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)
]);
const sharedGeometrySet = new Set([pooledSparkGeometry, sharedProjectileGeometry, sharedTracerGeometry]);
const __disposeBeforeSharedGeometryPool = disposeObjectResources;
disposeObjectResources = function(root) {
  if (!root) return;
  const restore = [];
  root.traverse?.(obj => {
    if (obj.geometry && sharedGeometrySet.has(obj.geometry)) {
      restore.push([obj, obj.geometry]);
      obj.geometry = null;
    }
  });
  __disposeBeforeSharedGeometryPool(root);
  for (const [obj, geometry] of restore) obj.geometry = geometry;
};
function replaceMeshGeometryWithShared(mesh, scale) {
  if (!mesh || mesh.geometry === sharedProjectileGeometry) return;
  mesh.geometry?.dispose?.();
  mesh.geometry = sharedProjectileGeometry;
  mesh.scale.setScalar(scale);
}
const __launchRocketBeforeGeometryPool = launchRocket;
launchRocket = function(from, dir, damage) {
  const before = projectiles.length;
  __launchRocketBeforeGeometryPool(from, dir, damage);
  if (projectiles.length > before) replaceMeshGeometryWithShared(projectiles[projectiles.length - 1].mesh, .22);
};
const __spawnEnemyShotBeforeGeometryPool = spawnEnemyShot;
spawnEnemyShot = function(from, to, color) {
  const before = projectiles.length;
  __spawnEnemyShotBeforeGeometryPool(from, to, color);
  if (projectiles.length > before) replaceMeshGeometryWithShared(projectiles[projectiles.length - 1].mesh, .12);
};
const __throwGrenadeBeforeGeometryPool = throwGrenade;
throwGrenade = function() {
  const before = projectiles.length;
  __throwGrenadeBeforeGeometryPool();
  if (projectiles.length > before) replaceMeshGeometryWithShared(projectiles[projectiles.length - 1].mesh, .22);
};
const __spawnMuzzleBeforeGeometryPool = spawnMuzzle;
spawnMuzzle = function() {
  const before = particles.length;
  __spawnMuzzleBeforeGeometryPool();
  if (particles.length > before) replaceMeshGeometryWithShared(particles[particles.length - 1].mesh, .17);
};
// Tracer lines share a unit line geometry; only their disposable material is unique.
spawnShotFx = function(origin, dir, rocket = false) {
  if (!scene || !origin || !dir) return;
  const direction = dir.clone().normalize();
  const length = rocket ? 5 : 2.4;
  const line = new THREE.Line(sharedTracerGeometry, new THREE.LineBasicMaterial({
    color: rocket ? 0xff8b42 : 0x8beeff, transparent: true, opacity: .9
  }));
  line.position.copy(origin);
  line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), direction);
  line.scale.set(1, 1, length);
  scene.add(line);
  particles.push({mesh: line, life: .09, max: .09, kind: 'flash', sharedGeometry: true});
};

// Frame-rate-independent fixed simulation: all gameplay movement/cooldowns receive 1/60-second steps.
function simulateFixedStep(dt) {
  if (!gameStarted || paused || gameState === 'PAUSED' || gameState === 'RESULT') return;
  if (fireCooldown > 0) fireCooldown = Math.max(0, fireCooldown - dt);
  if (reloadTimer > 0) {
    reloadTimer = Math.max(0, reloadTimer - dt);
    if (reloadTimer <= 0) finishReload();
  }
  for (const key of Object.keys(boosts)) boosts[key] = Math.max(0, (Number(boosts[key]) || 0) - dt);
  moveLocal(dt);
  botAI(dt);
  updateItems(dt);
  updateProjectiles(dt);
  updateParticles(dt);
  updateEvents(dt);
  updateTimer(dt);
  updateTutorial(dt);
  if (mode === 'online') {
    lastNet += dt;
    if (lastNet >= .075) {
      lastNet %= .075;
      if (!isHost) {
        const hostConn = connections.get(hostId);
        if (hostConn?.open) hostConn.send({type:'pose',id:myId,x:local.pos.x,z:local.pos.z,yaw:local.yaw,hp:local.hp});
      } else broadcast({type:'pose',id:myId,x:local.pos.x,z:local.pos.z,yaw:local.yaw,hp:local.hp});
    }
  }
  if (toastTimer > 0) {
    toastTimer = Math.max(0, toastTimer - dt);
    if (toastTimer <= 0) $('toast').classList.remove('show');
  }
  hudUpdateTimer -= dt;
  if (hudUpdateTimer <= 0) { hudUpdateTimer = .08; updateHUD(); }
  radarUpdateTimer -= dt;
  if (radarUpdateTimer <= 0) { radarUpdateTimer = .15; updateRadar(); }
}
function updateRemoteInterpolation(dt) {
  if (!players?.size || !THREE) return;
  const alpha = 1 - Math.exp(-14 * Math.max(0, Math.min(dt, .1)));
  for (const p of players.values()) {
    if (!p || p.id === myId || !p.mesh || !p._netTarget) continue;
    p.mesh.position.lerp(p._netTarget, alpha);
    if (Number.isFinite(p._netYaw)) {
      let delta = p._netYaw - p.mesh.rotation.y;
      delta = Math.atan2(Math.sin(delta), Math.cos(delta));
      p.mesh.rotation.y += delta * alpha;
    }
  }
}
animate = function neonFixedAnimate() {
  if (!gameStarted) return;
  requestAnimationFrame(animate);
  const rawDt = Math.min(Math.max(clock?.getDelta?.() || 0, 0), .12);
  let effectiveDt = rawDt;
  if (!paused && hitStopRemaining > 0) {
    const frozen = Math.min(hitStopRemaining, effectiveDt);
    hitStopRemaining = Math.max(0, hitStopRemaining - frozen);
    effectiveDt = Math.max(0, effectiveDt - frozen);
  }
  if (!paused && gameStarted) {
    simAccumulator += effectiveDt;
    let steps = 0;
    while (simAccumulator + 1e-9 >= FIXED_STEP && steps < MAX_FIXED_STEPS && gameStarted && !paused) {
      if (hitStopRemaining > 0) {
        hitStopRemaining = Math.max(0, hitStopRemaining - FIXED_STEP);
        simAccumulator -= FIXED_STEP;
        steps++;
        continue;
      }
      simulateFixedStep(FIXED_STEP);
      simAccumulator -= FIXED_STEP;
      steps++;
    }
    // Avoid the spiral of death after a heavily throttled/background tab.
    if (steps === MAX_FIXED_STEPS && simAccumulator > FIXED_STEP * 2) simAccumulator = FIXED_STEP * 2;
    updateRemoteInterpolation(rawDt);
  } else {
    simAccumulator = 0;
  }
  if (!paused && cameraShakeRemaining > 0 && local.pos) {
    cameraShakeRemaining = Math.max(0, cameraShakeRemaining - rawDt);
    const shake = cameraShakeStrength * (cameraShakeRemaining / .24);
    camera.position.x = local.pos.x + (Math.random() - .5) * shake;
    camera.position.y = 1.72 + local.pos.y + (Math.random() - .5) * shake * .45;
    camera.position.z = local.pos.z + (Math.random() - .5) * shake;
  } else if (!paused && local.pos) {
    camera.position.set(local.pos.x, 1.72 + local.pos.y, local.pos.z);
  }
  if (renderer && scene && camera) renderer.render(scene, camera);
};

// A small data-validation layer for P2P input. The host remains authoritative for remote positions and hits.
const MAX_REMOTE_SPEED = 18;
const MAX_REMOTE_SHOT_DAMAGE = 230;
function finiteNumber(value, fallback = NaN) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
function validRemotePosition(x, z) {
  return Number.isFinite(x) && Number.isFinite(z) && Math.abs(x) <= ARENA_LIMIT + 2 && Math.abs(z) <= ARENA_LIMIT + 2;
}
function sanitizeRemotePose(d, conn) {
  if (!d || !conn || !isHost || d.id !== conn.peer) return null;
  const x = finiteNumber(d.x), z = finiteNumber(d.z), yaw = finiteNumber(d.yaw);
  if (!validRemotePosition(x, z) || !Number.isFinite(yaw)) return null;
  const p = players.get(d.id);
  if (!p) return null;
  const now = performance.now();
  const elapsed = clamp((now - (p._poseAcceptedAt || now - .075)) / 1000, .025, .5);
  const dx = x - p.pos.x, dz = z - p.pos.z, distance = Math.hypot(dx, dz);
  const maxDistance = MAX_REMOTE_SPEED * elapsed + 1.4;
  let safeX = clamp(x, -ARENA_LIMIT, ARENA_LIMIT), safeZ = clamp(z, -ARENA_LIMIT, ARENA_LIMIT);
  if (distance > maxDistance && distance > .001) {
    const ratio = maxDistance / distance;
    safeX = clamp(p.pos.x + dx * ratio, -ARENA_LIMIT, ARENA_LIMIT);
    safeZ = clamp(p.pos.z + dz * ratio, -ARENA_LIMIT, ARENA_LIMIT);
  }
  p._poseAcceptedAt = now;
  p.pos.set(safeX, 0, safeZ);
  p._netTarget ||= new THREE.Vector3(safeX, 0, safeZ);
  p._netTarget.set(safeX, 0, safeZ);
  p._netYaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  p.yaw = p._netYaw;
  // Never trust client-reported HP; HP is written by host damage resolution only.
  return {type:'pose',id:p.id,x:safeX,z:safeZ,yaw:p._netYaw,hp:p.hp};
}
const __handleNetworkBeforeFairPlay = handleNetwork;
handleNetwork = function(d, conn) {
  if (!d || typeof d !== 'object') return;
  if (conn) conn._neonLastSeen = Date.now();
  if (d.type === 'heartbeat') {
    if (conn && d.reply !== true && conn.open) {
      try { conn.send({type:'heartbeat',reply:true,ts:d.ts || Date.now()}); } catch (_) {}
    }
    return;
  }
  if (d.type === 'damage' || d.type === 'meleeDamage') {
    const targetId = d.target;
    const attacker = d.shooter ? players.get(d.shooter) : null;
    const result = __handleNetworkBeforeFairPlay(d, conn);
    if (targetId === myId) { if (attacker) showDamageDirection(attacker); showHitMarker(false); }
    return result;
  }
  if (d.type === 'pose') {
    if (isHost) {
      const safe = sanitizeRemotePose(d, conn);
      if (safe) broadcast(safe, conn.peer);
    } else {
      if (hostId && conn?.peer !== hostId) return;
      const p = players.get(d.id);
      const x = finiteNumber(d.x), z = finiteNumber(d.z), yaw = finiteNumber(d.yaw);
      if (!p || p.id === myId || !validRemotePosition(x, z) || !Number.isFinite(yaw)) return;
      p.pos.set(clamp(x,-ARENA_LIMIT,ARENA_LIMIT),0,clamp(z,-ARENA_LIMIT,ARENA_LIMIT));
      p._netTarget ||= new THREE.Vector3();
      p._netTarget.set(p.pos.x,0,p.pos.z);
      p._netYaw = Math.atan2(Math.sin(yaw),Math.cos(yaw));
      p.yaw = p._netYaw;
      if (conn?.peer === hostId && Number.isFinite(Number(d.hp))) p.hp = clamp(Number(d.hp),0,100);
    }
    return;
  }
  if (isHost && conn) {
    if (d.type === 'shotRequest') {
      if (d.shooter !== conn.peer) return;
      const shooter = players.get(conn.peer);
      const x=finiteNumber(d.x), y=finiteNumber(d.y), z=finiteNumber(d.z);
      let dx=finiteNumber(d.dx), dy=finiteNumber(d.dy), dz=finiteNumber(d.dz);
      if (!shooter || !validRemotePosition(x,z) || !Number.isFinite(y) || y < .1 || y > 5.5) return;
      if (Math.hypot(x-shooter.pos.x,z-shooter.pos.z) > 4.5) return;
      const len=Math.hypot(dx,dy,dz); if(!Number.isFinite(len)||len<.2) return;
      const wi=clamp(Math.floor(finiteNumber(d.weapon,0)),0,weapons.length-1);
      const now=performance.now(), last=shooter._lastShotByWeapon?.[wi]||0;
      if(now-last < Math.max(.06,weapons[wi].rate*.82)) return;
      shooter._lastShotByWeapon ||= [];
      shooter._lastShotByWeapon[wi]=now;
      const clean={...d,x,y,z,dx:dx/len,dy:dy/len,dz:dz/len,weapon:wi,damage:clamp(finiteNumber(d.damage,weapons[wi].damage),1,MAX_REMOTE_SHOT_DAMAGE)};
      return __handleNetworkBeforeFairPlay(clean,conn);
    }
    if (d.type === 'explosionRequest') {
      if (d.shooter !== conn.peer) return;
      const shooter=players.get(conn.peer),x=finiteNumber(d.x),z=finiteNumber(d.z);
      if(!shooter||!validRemotePosition(x,z)||Math.hypot(x-shooter.pos.x,z-shooter.pos.z)>18) return;
      const clean={...d,x,z,damage:clamp(finiteNumber(d.damage,85),1,240),radius:clamp(finiteNumber(d.radius,8),2,14)};
      return __handleNetworkBeforeFairPlay(clean,conn);
    }
    if (d.type === 'meleeRequest') {
      if (d.shooter !== conn.peer) return;
      const attacker=players.get(conn.peer); if(!attacker) return;
      const now=performance.now(),kind=d.kind==='kick'?'kick':'punch',minGap=kind==='kick'?.32:.14;
      if(now-(attacker._lastMeleeAt||0)<minGap) return;
      attacker._lastMeleeAt=now;
      return __handleNetworkBeforeFairPlay({...d,kind,combo:clamp(Math.floor(finiteNumber(d.combo,1)),1,3),yaw:attacker.yaw||0},conn);
    }
    if (d.type === 'superRequest') {
      if (d.shooter !== conn.peer) return;
      const attacker=players.get(conn.peer),x=finiteNumber(d.x),z=finiteNumber(d.z);
      if(!attacker||!validRemotePosition(x,z)||Math.hypot(x-attacker.pos.x,z-attacker.pos.z)>5) return;
      return __handleNetworkBeforeFairPlay({...d,x,z},conn);
    }
  }
  return __handleNetworkBeforeFairPlay(d,conn);
};

// Heartbeats keep empty lobbies healthy too; stale host connections never leave a frozen game behind.
const __wireConnectionBeforeHeartbeat = wireConnection;
wireConnection = function(conn) {
  conn._neonLastSeen = Date.now();
  __wireConnectionBeforeHeartbeat(conn);
  conn.on('data', () => { conn._neonLastSeen = Date.now(); });
};
let heartbeatIntervalId = null;
if (!heartbeatIntervalId) {
  heartbeatIntervalId = setInterval(() => {
    if (mode !== 'online' || !connections.size) return;
    const now = Date.now();
    for (const [id, conn] of [...connections.entries()]) {
      if (!conn) continue;
      const last = conn._neonLastSeen || now;
      if (now - last > 14000) {
        if (!isHost && id === hostId) showHostDisconnectedOverlay();
        try { conn.close(); } catch (_) {}
        connections.delete(id);
        if (isHost && players.has(id)) {
          const p=players.get(id); if(p.mesh){scene?.remove(p.mesh);disposeObjectResources(p.mesh)}
          players.delete(id); updateHUD(); renderOnlineLobbyRoster();
        }
        continue;
      }
      if (conn.open) { try { conn.send({type:'heartbeat',ts:now}); } catch (_) {} }
    }
  }, 2800);
}

// Expanded effects: a small hit-stop, hit marker and a directional damage cue.
let hitMarkerTimerId = 0, damageDirectionTimerId = 0;
let damageDirectionLayer = $('damageDirectionLayer');
if (!damageDirectionLayer) {
  damageDirectionLayer = document.createElement('div');
  damageDirectionLayer.id = 'damageDirectionLayer';
  damageDirectionLayer.setAttribute('aria-hidden','true');
  $('hud').appendChild(damageDirectionLayer);
}
function showHitMarker(kill = false) {
  const cross=$('crosshair'); if(!cross)return;
  cross.classList.remove('hit-confirm','kill-confirm');
  void cross.offsetWidth;
  cross.classList.add(kill?'kill-confirm':'hit-confirm');
  if(hitMarkerTimerId) clearTimeout(hitMarkerTimerId);
  hitMarkerTimerId=setTimeout(()=>cross.classList.remove('hit-confirm','kill-confirm'),kill?440:180);
  if(!kill) hitStopRemaining=Math.max(hitStopRemaining,.025);
}
function showDamageDirection(attacker) {
  if(!attacker || !local.pos || !damageDirectionLayer) return;
  const p=attacker.pos || attacker.mesh?.position;
  if(!p) return;
  const dx=Number(p.x)-local.pos.x,dz=Number(p.z)-local.pos.z;
  if(!Number.isFinite(dx)||!Number.isFinite(dz)||Math.hypot(dx,dz)<.01)return;
  const rel=Math.atan2(dx,-dz)-local.yaw;
  const nx=Math.sin(rel),ny=-Math.cos(rel),scale=44/Math.max(Math.abs(nx),Math.abs(ny),.001);
  damageDirectionLayer.innerHTML='';
  const arrow=document.createElement('div');arrow.className='damage-direction-arrow';arrow.textContent='▲';
  arrow.style.left=(50+nx*scale)+'%';arrow.style.top=(50+ny*scale)+'%';arrow.style.transform='translate(-50%,-50%) rotate('+rel+'rad)';
  damageDirectionLayer.appendChild(arrow);damageDirectionLayer.classList.add('show');
  if(damageDirectionTimerId)clearTimeout(damageDirectionTimerId);
  damageDirectionTimerId=setTimeout(()=>{damageDirectionLayer.classList.remove('show');damageDirectionLayer.innerHTML=''},720);
}
const __hitLocalBeforeDirectionalCue=hitLocal;
hitLocal=function(amount,attacker=null) {
  const before=local.hp;
  const result=__hitLocalBeforeDirectionalCue(amount,attacker);
  if(attacker && mode!=='practice' && mode!=='tutorial') showDamageDirection(attacker);
  if(local.hp<before) showHitMarker(false);
  return result;
};
const __damageBotBeforeImpactCue=damageBot;
damageBot=function(bot,amount,attacker=null) {
  const before=bot?.hp;
  const result=__damageBotBeforeImpactCue(bot,amount,attacker);
  if(bot && Number.isFinite(before) && bot.hp<before && (attacker==null || attacker.id===myId)) {
    showHitMarker(!bot.alive);
    if(triggerHitFeedback) triggerHitFeedback(Math.max(1,before-Math.max(0,bot.hp)), 'punch');
  }
  return result;
};

// Mobile touch layout settings: size, opacity and independent pad/action group placement are saved locally.
const TOUCH_SETTINGS_KEY='neon_strike_touch_controls_v1';
const TOUCH_DEFAULTS=Object.freeze({size:100,opacity:88,padLeft:7,padBottom:9,actionRight:7,actionBottom:9});
function readTouchSettings(){
  try {
    const v=JSON.parse(localStorage.getItem(TOUCH_SETTINGS_KEY)||'{}');
    return {
      size:clamp(finiteNumber(v.size,TOUCH_DEFAULTS.size),80,125),
      opacity:clamp(finiteNumber(v.opacity,TOUCH_DEFAULTS.opacity),45,100),
      padLeft:clamp(finiteNumber(v.padLeft,TOUCH_DEFAULTS.padLeft),0,40),
      padBottom:clamp(finiteNumber(v.padBottom,TOUCH_DEFAULTS.padBottom),0,40),
      actionRight:clamp(finiteNumber(v.actionRight,TOUCH_DEFAULTS.actionRight),0,40),
      actionBottom:clamp(finiteNumber(v.actionBottom,TOUCH_DEFAULTS.actionBottom),0,40)
    };
  } catch (_) { return {...TOUCH_DEFAULTS}; }
}
let touchSettings=readTouchSettings();
function applyTouchSettings(){
  const root=document.documentElement.style;
  root.setProperty('--touch-user-scale',String(touchSettings.size/100));
  root.setProperty('--touch-user-opacity',String(touchSettings.opacity/100));
  root.setProperty('--touch-pad-left',touchSettings.padLeft+'px');
  root.setProperty('--touch-pad-bottom',touchSettings.padBottom+'px');
  root.setProperty('--touch-action-right',touchSettings.actionRight+'px');
  root.setProperty('--touch-action-bottom',touchSettings.actionBottom+'px');
}
function saveTouchSettings(){try{localStorage.setItem(TOUCH_SETTINGS_KEY,JSON.stringify(touchSettings))}catch(_){showToast('タッチ設定を保存できませんでした')}applyTouchSettings();}
function buildTouchSettingsPanel(){
  if($('touchSettingsModal'))return;
  const actions=document.querySelector('.sub-actions');
  if(actions&&!$('touchSettingsBtn')){
    const btn=document.createElement('button');btn.id='touchSettingsBtn';btn.type='button';btn.textContent='📱 タッチ操作設定';actions.appendChild(btn);
    btn.addEventListener('click',()=>{$('touchSettingsModal').classList.add('show');syncTouchSettingsInputs()});
  }
  const modal=document.createElement('div');modal.id='touchSettingsModal';modal.className='touch-settings-modal';
  modal.innerHTML=`<section class="touch-settings-card" role="dialog" aria-modal="true" aria-labelledby="touchSettingsTitle"><header><b id="touchSettingsTitle">📱 タッチ操作カスタマイズ</b><button type="button" id="touchSettingsClose" aria-label="閉じる">×</button></header><p>移動パッドと攻撃ボタンを、指の大きさや持ち方に合わせて調整できます。</p><label>ボタンの大きさ <output id="touchSizeOut"></output><input id="touchSize" type="range" min="80" max="125" step="5"></label><label>ボタンの透明度 <output id="touchOpacityOut"></output><input id="touchOpacity" type="range" min="45" max="100" step="5"></label><div class="touch-settings-columns"><label>移動パッド 左余白 <output id="touchPadLeftOut"></output><input id="touchPadLeft" type="range" min="0" max="40" step="1"></label><label>移動パッド 下余白 <output id="touchPadBottomOut"></output><input id="touchPadBottom" type="range" min="0" max="40" step="1"></label><label>操作ボタン 右余白 <output id="touchActionRightOut"></output><input id="touchActionRight" type="range" min="0" max="40" step="1"></label><label>操作ボタン 下余白 <output id="touchActionBottomOut"></output><input id="touchActionBottom" type="range" min="0" max="40" step="1"></label></div><footer><button type="button" id="touchSettingsReset">初期設定に戻す</button><button type="button" class="primary" id="touchSettingsDone">保存して閉じる</button></footer></section>`;
  document.body.appendChild(modal);
  const fields=[['touchSize','size','touchSizeOut','%'],['touchOpacity','opacity','touchOpacityOut','%'],['touchPadLeft','padLeft','touchPadLeftOut','px'],['touchPadBottom','padBottom','touchPadBottomOut','px'],['touchActionRight','actionRight','touchActionRightOut','px'],['touchActionBottom','actionBottom','touchActionBottomOut','px']];
  fields.forEach(([id,key,out,suffix])=>$(id).addEventListener('input',()=>{
    touchSettings[key]=Number($(id).value);$(out).textContent=$(id).value+suffix;saveTouchSettings();
  }));
  const close=()=>modal.classList.remove('show');$('touchSettingsClose').onclick=close;$('touchSettingsDone').onclick=close;
  $('touchSettingsReset').onclick=()=>{touchSettings={...TOUCH_DEFAULTS};saveTouchSettings();syncTouchSettingsInputs()};
  modal.addEventListener('click',e=>{if(e.target===modal)close()});
  syncTouchSettingsInputs();
}
function syncTouchSettingsInputs(){
  const fields=[['touchSize','size','touchSizeOut','%'],['touchOpacity','opacity','touchOpacityOut','%'],['touchPadLeft','padLeft','touchPadLeftOut','px'],['touchPadBottom','padBottom','touchPadBottomOut','px'],['touchActionRight','actionRight','touchActionRightOut','px'],['touchActionBottom','actionBottom','touchActionBottomOut','px']];
  fields.forEach(([id,key,out,suffix])=>{if($(id)){$(id).value=touchSettings[key];$(out).textContent=touchSettings[key]+suffix}});
}
applyTouchSettings();buildTouchSettingsPanel();

// Small pitch variation makes repeated synthetic shots and steps less mechanical.
const __toneBeforePitchVariation=tone;
tone=function(freq=440,dur=.08,type='sine',vol=.04){
  const varied=Number(freq)*(1+rand(-.018,.018));
  return __toneBeforePitchVariation(varied,dur,type,vol);
};
let footstepDistance=0,footstepCooldown=0;
const __moveLocalBeforeFootsteps=moveLocal;
moveLocal=function(dt){
  const before=local.pos?.clone?.();
  __moveLocalBeforeFootsteps(dt);
  if(before && local.pos && (keys.KeyW||keys.KeyA||keys.KeyS||keys.KeyD)) {
    footstepDistance += Math.hypot(local.pos.x-before.x,local.pos.z-before.z);
    footstepCooldown=Math.max(0,footstepCooldown-dt);
    if(footstepDistance>=2.8 && footstepCooldown<=0) {
      footstepDistance=0;footstepCooldown=.19;
      if(local.pos.y<.08) tone(72+rand(-5,8),.035,'triangle',.008);
    }
  }
};

// State-transition hooks preserve the legacy UI while preventing duplicate starts/results.
const __beginGameBeforeStateMachine=beginGame;
beginGame=function(fromHost=false){
  if(gameState==='PLAYING' && gameStarted && !paused) return;
  simAccumulator=0; hudUpdateTimer=0; radarUpdateTimer=0;
  const result=__beginGameBeforeStateMachine(fromHost);
  if(gameStarted&&!matchEnded)setGameState('PLAYING',true);
  return result;
};
const __pauseGameBeforeStateMachine=pauseGame;
pauseGame=function(){const result=__pauseGameBeforeStateMachine();if(paused&&gameStarted)setGameState('PAUSED',true);return result};
const __endMatchBeforeStateMachine=endMatch;
endMatch=function(){if(matchEnded)return;const result=__endMatchBeforeStateMachine();if(matchEnded)setGameState('RESULT',true);return result};
const __returnToMenuBeforeStateMachine=returnToMenu;
returnToMenu=function(){const result=__returnToMenuBeforeStateMachine();setGameState('TITLE',true);simAccumulator=0;return result};
document.addEventListener('click',e=>{
  const id=e.target?.closest?.('button')?.id;
  if(id==='resumeBtn'||id==='commandResume'){setGameState('PLAYING',true);simAccumulator=0;}
},true);

// Touch-safe, robust simulation reset when the tab is backgrounded or the browser is restored.
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){simAccumulator=0;}
  else {try{clock?.getDelta?.()}catch(_){};resumeAudioContextIfSuspended();}
});

// Add a restrained, premium HUD skin for hit feedback and the touch settings sheet.
if(!$('neon-performance-ux-style')) {
  const style=document.createElement('style');style.id='neon-performance-ux-style';
  style.textContent=`
  .crosshair.hit-confirm{border-color:#ff526b!important;color:#ff526b!important;filter:drop-shadow(0 0 8px #ff3355);transform:translate(-50%,-50%) scale(1.28);transition:transform .07s ease,border-color .07s ease}
  .crosshair.kill-confirm{border-color:#ffdf85!important;color:#ffdf85!important;filter:drop-shadow(0 0 13px #ffb72f);transform:translate(-50%,-50%) scale(1.55)}
  #damageDirectionLayer{position:absolute;inset:0;z-index:13;pointer-events:none;opacity:0;transition:opacity .1s ease}
  #damageDirectionLayer.show{opacity:1}
  .damage-direction-arrow{position:absolute;color:#ff405f;font:1000 31px/1 Arial,sans-serif;text-shadow:0 0 8px #ff173d,0 0 20px #ff173d,0 0 34px #ff173d;filter:drop-shadow(0 0 7px #ff173d)}
  .touch-settings-modal{display:none;position:fixed;inset:0;z-index:12000;background:#02050bdc;backdrop-filter:blur(10px);align-items:center;justify-content:center;padding:14px}
  .touch-settings-modal.show{display:flex}
  .touch-settings-card{width:min(520px,100%);max-height:90vh;overflow:auto;background:linear-gradient(145deg,#101a27f5,#050b14f7);border:1px solid #f5c84c88;border-top-color:#ffdf85;border-radius:17px;box-shadow:0 22px 80px #000c,0 0 26px #4ce8ff22;padding:17px;color:#e8f1f8}
  .touch-settings-card header,.touch-settings-card footer{display:flex;align-items:center;justify-content:space-between;gap:9px}
  .touch-settings-card header{font-size:16px;color:#ffdf85}
  .touch-settings-card header button{width:31px;height:31px;border-radius:8px;border:1px solid #ffffff35;background:#131d2b;color:#fff;font-size:19px}
  .touch-settings-card p{color:#a9bbca;font-size:12px;margin:8px 0 13px}
  .touch-settings-card label{display:block;margin:10px 0;color:#e8f1f8;font-size:12px;font-weight:800}
  .touch-settings-card output{float:right;color:#ffdf85;font-variant-numeric:tabular-nums}
  .touch-settings-card input[type=range]{display:block;width:100%;accent-color:#f5c84c;margin-top:7px}
  .touch-settings-columns{display:grid;grid-template-columns:1fr 1fr;gap:0 14px}
  .touch-settings-card footer{margin-top:13px;flex-wrap:wrap}
  .touch-settings-card footer button{flex:1;min-width:130px;padding:10px;border-radius:9px;background:#142234;border:1px solid #ffffff30;color:#e8f1f8;font-weight:900}
  .touch-settings-card footer button.primary{background:linear-gradient(110deg,#e9bf4b,#ffdf85 52%,#4ce8ff);color:#09111b;border-color:#ffdf85}
  #touchControls .touch-pad{left:var(--touch-pad-left,7px)!important;bottom:var(--touch-pad-bottom,9px)!important;transform:scale(var(--touch-user-scale,1))!important;transform-origin:bottom left!important;opacity:var(--touch-user-opacity,.88)}
  #touchControls .touch-actions{right:var(--touch-action-right,7px)!important;bottom:var(--touch-action-bottom,9px)!important;transform:scale(var(--touch-user-scale,1))!important;transform-origin:bottom right!important;opacity:var(--touch-user-opacity,.88)}
  @media(max-width:420px){.touch-settings-columns{grid-template-columns:1fr}}
  `;
  document.head.appendChild(style);
}

// Initial state and the per-match render continue to use the original UI / profile / stage data.
setGameState('TITLE',true);
// ===== END PERFORMANCE / FAIR-PLAY / UX UPDATE =====

// Initial render and per-match resets include the new combat HUD.
updateCombatMiniStatus();

syncStageProgressStores();evaluateStageUnlocks();evaluateProfileAchievements(true);evaluateBattleSkinUnlocks(true);savePlayerProfile();renderPlayerProfile();renderQuickSkinPanel();applyEquippedNeonSkin();syncCpuSkinPreferenceUI();
renderStageCards();
}
function startBoot(){
 if(window.THREE){boot();return}
 const fallback=document.createElement('script');
 fallback.src='https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js';
 fallback.onload=()=>{if(window.THREE)boot();else showThreeDependencyFailure()};
 fallback.onerror=showThreeDependencyFailure;
 document.head.appendChild(fallback);
}
startBoot();
})();
