import {Game,PACKS,FUSES,TWISTS,STAKES,cleanSettings,shuffle,verdict} from "./engine.js";
const $=id=>document.getElementById(id), pickOne=a=>a[Math.random()*a.length|0];
const load=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}}, store=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};

// V is what this phone shows. In a one-phone game `game` runs here, online it runs in the Worker and V arrives over `ws`.
let V=null,me=null,game=null,ws=null,room=null,key=null,retry=0,seen={phase:"",seq:-1,turn:null},lockUntil=0,timers=[],answer=null,nextTick=0,last=0,ac=null,wake=null;
const saved=load("beerbomb1")||{};
const local={players:Array.isArray(saved.players)?saved.players.filter(n=>typeof n==="string").slice(0,20):[],settings:cleanSettings(load("beerbomb-set"))};
const saveLocal=()=>{store("beerbomb1",{players:local.players});store("beerbomb-set",local.settings)};
const online=()=>!!room, amHost=()=>!online()||V?.host===me, myTurn=()=>!online()||V.turn===me;
const nameOf=id=>V.players.find(p=>p.id===id)?.name||"Someone";
const ready=()=>performance.now()>=lockUntil, later=(f,ms)=>timers.push(setTimeout(f,ms));

// ---- sound, vibration, screen ----
function sound(){try{if(navigator.audioSession)navigator.audioSession.type="playback";ac=ac||new (window.AudioContext||window.webkitAudioContext)();if(ac.state!=="running")ac.resume()}catch(e){}}
addEventListener("pointerdown",sound,true);
function tickSound(){if(!ac)return;const t=ac.currentTime,o=ac.createOscillator(),g=ac.createGain();o.type="square";o.frequency.value=950;
  g.gain.setValueAtTime(.12,t);g.gain.exponentialRampToValueAtTime(.001,t+.05);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+.06)}
function boomSound(){if(!ac)return;const t=ac.currentTime,n=ac.sampleRate*1.6|0,buf=ac.createBuffer(1,n,ac.sampleRate),d=buf.getChannelData(0);
  for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,2.4);
  const src=ac.createBufferSource(),f=ac.createBiquadFilter(),g=ac.createGain();src.buffer=buf;f.type="lowpass";f.frequency.setValueAtTime(2600,t);f.frequency.exponentialRampToValueAtTime(90,t+1.3);g.gain.value=1;src.connect(f).connect(g).connect(ac.destination);src.start(t);
  const o=ac.createOscillator(),h=ac.createGain();o.frequency.setValueAtTime(130,t);o.frequency.exponentialRampToValueAtTime(32,t+.7);h.gain.setValueAtTime(.8,t);h.gain.exponentialRampToValueAtTime(.001,t+.9);o.connect(h).connect(ac.destination);o.start(t);o.stop(t+1)}

function turnSound(){if(!ac)return;[660,990,1320].forEach((f,i)=>{const t=ac.currentTime+i*.13,o=ac.createOscillator(),g=ac.createGain();o.type="triangle";o.frequency.value=f;g.gain.setValueAtTime(.55,t);g.gain.exponentialRampToValueAtTime(.001,t+.2);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+.21)})}
// iPhones have no vibration for websites. A hidden switch gives a small tap on some iOS versions, only right after a touch.
const haptic=document.createElement("label");haptic.innerHTML='<input type="checkbox" switch tabindex="-1">';haptic.setAttribute("aria-hidden","true");haptic.style.cssText="position:fixed;left:-99px;opacity:0;pointer-events:none";document.body.append(haptic);
const buzz=p=>{try{navigator.vibrate?navigator.vibrate(p):haptic.click()}catch(e){}};
async function stayAwake(){if(wake)return;try{wake=await navigator.wakeLock.request("screen");wake.addEventListener("release",()=>wake=null)}catch(e){}}
function letSleep(){try{wake?.release()}catch(e){}wake=null}

// ---- sending moves ----
function send(m){if(online()){if(ws?.readyState===1)ws.send(JSON.stringify(m));return}
  const now=performance.now();if(m.a==="start")game.start(now);else if(m.a==="lobby")game.phase="lobby";else game.act(null,m,now);update(game.view())}
const move=(a,x)=>send({a,seq:V.seq,...x});
const go=()=>{buzz(25);move("done")};
function burn(sec){buzz(120);note("Wrong! "+sec+" seconds burned");const c=$("card");c.classList.remove("bad");void c.offsetWidth;c.classList.add("bad");move("burn",{sec})}

// ---- online ----
function connect(code,k){room=code;key=k;let mine=ws=new WebSocket(`${location.protocol==="https:"?"wss":"ws"}://${location.host}/ws/${code}`);
  mine.onopen=()=>mine.send(JSON.stringify({a:"join",key,name:$("me").value}));
  mine.onmessage=e=>{if(mine!==ws)return;mine.heard=Date.now();if(e.data==="pong")return;const d=JSON.parse(e.data);
    if(d.err)return leave({nogame:"There's no game with that code. Check it and try again.",full:"That game is full.",left:"You're out of the game."}[d.err]);
    retry=0;$("net").hidden=true;me=d.me;store("beerbomb-room",{room,key,at:Date.now()});if(location.hash!=="#"+room)history.replaceState(null,"","#"+room);update(d.v)};
  mine.onclose=e=>{if(mine!==ws)return;if(e.code===4002)return leave("This game is open in another tab.");
    if(!V&&retry>3)return leave("Couldn't connect. Check your internet and try again.");
    $("net").hidden=!V;setTimeout(()=>{if(mine===ws&&room)connect(room,key)},Math.min(4000,300*2**retry++))}}
setInterval(()=>{if(!online()||ws?.readyState!==1)return;if(Date.now()-(ws.heard||Date.now())>25000){const w=ws;w.close();w.onclose?.({code:0});return}ws.heard??=Date.now();ws.send("ping")},10000);
function leave(msg=""){const w=ws;ws=null;room=null;me=null;V=null;game=null;retry=0;try{w?.close()}catch(e){}
  try{localStorage.removeItem("beerbomb-room")}catch(e){}
  history.replaceState(null,"",location.pathname);clearCard();letSleep();seen={phase:"",seq:-1,turn:null};$("net").hidden=true;$("homemsg").textContent=msg;$("homemsg").hidden=!msg;busyHome(false);show("home")}
const newKey=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
function busyHome(b){for(const x of document.querySelectorAll("#home button"))x.disabled=b}
function needName(){const n=$("me").value.trim();if(n){store("beerbomb-name",n);$("homemsg").hidden=true;return true}$("homemsg").textContent="Type your name first.";$("homemsg").hidden=false;$("me").focus();return false}
function join(code){const r=load("beerbomb-room");connect(code,r?.room===code&&r.key?r.key:newKey())}
$("nameform").onsubmit=async e=>{e.preventDefault();if(!needName())return;if(/^[A-Z]{4}$/.test($("codein").value)){busyHome(true);return join($("codein").value)}
  busyHome(true);try{const r=await fetch("/api/new",{method:"POST"});if(!r.ok)throw 0;const {code}=await r.json();join(code)}catch(x){leave("Couldn't start a game. Check your internet and try again.")}};
$("codein").oninput=()=>{$("codein").value=$("codein").value.toUpperCase().replace(/[^A-Z]/g,"");homeButton()};
function homeButton(){$("host").textContent=/^[A-Z]{4}$/.test($("codein").value)?"Join "+$("codein").value:"Start a new game"}
$("joinform").onsubmit=e=>{e.preventDefault();const c=$("codein").value;if(!/^[A-Z]{4}$/.test(c)){$("homemsg").textContent="The code is four letters.";$("homemsg").hidden=false;return}if(needName()){busyHome(true);join(c)}};
$("share").onclick=async()=>{const url=location.origin+"/#"+room;try{if(navigator.share)await navigator.share({title:"Beer Bomb",text:"Join my Beer Bomb game: "+room,url});else{await navigator.clipboard.writeText(url);$("share").textContent="Link copied"}}catch(e){}};
async function drawQr(){if($("qr").dataset.room===room)return;$("qr").dataset.room=room;try{const {default:qrcode}=await import("./qr.js"),q=qrcode(0,"M");q.addData(location.origin+"/#"+room);q.make();
  const n=q.getModuleCount();let d="";for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))d+=`M${x} ${y}h1v1h-1z`;$("qr").innerHTML=`<svg viewBox="-2 -2 ${n+4} ${n+4}" role="img" aria-label="QR code to join" shape-rendering="crispEdges"><path fill="#1D1206" d="${d}"/></svg>`}catch(e){$("qr").replaceChildren()}}

// ---- screens ----
function show(id){for(const m of ["home","setup","play","boom"])$(m).hidden=m!==id;document.body.classList.toggle("boomed",id==="boom");if(id!=="play")document.body.classList.remove("busy","watch");
  document.querySelector("meta[name=theme-color]").content=id==="boom"?"#E2301C":document.body.classList.contains("watch")?"#FFF5DC":"#F6A609"}
function update(v){V=v;const was=seen;seen={phase:v.phase,seq:v.seq,turn:v.turn};
  if(v.phase==="lobby"){clearCard();lobby();if(was.phase!=="lobby")scrollTo(0,0);if(!online())letSleep();else stayAwake();return}
  if(v.phase==="boom"){if(was.phase!=="boom"){clearCard();boom(was.phase==="play")}drawScore();return}
  stayAwake();const fresh=was.phase!=="play"||was.seq!==v.seq;if(fresh){lockUntil=performance.now()+450;card()}else if(v.note)note(v.note);
  live();if(fresh&&was.phase!=="play")scrollTo(0,0);
  if(online()&&v.turn===me&&(was.phase!=="play"||was.turn!==me)){turnSound();buzz([250,90,250]);const b=document.body;b.classList.remove("flash");void b.offsetWidth;b.classList.add("flash")}}
document.body.addEventListener("animationend",e=>{if(e.animationName==="flash")document.body.classList.remove("flash")});

function options(box,type,items,isOn,change){$(box).replaceChildren(...items.map(([k,t])=>{const l=document.createElement("label"),i=document.createElement("input"),b=document.createElement("b");
  i.type=type;i.name=box;i.checked=isOn(k);b.textContent=t;i.onchange=()=>change(k,i);l.append(i,b);return l}))}
function lobby(){show("setup");const on=online(),s=V.settings;$("invite").hidden=!on;$("addrow").hidden=on;$("code").textContent=room||"";if(on)drawQr();
  $("wholabel").textContent=on?`Playing (${V.players.length})`:"Who's playing?";$("whohint").textContent=on?(amHost()?"The bomb goes round in this order. Tap someone to remove them.":nameOf(V.host)+" picks the settings and starts the game."):"Add names in seating order, or leave it empty and just play.";
  $("players").replaceChildren(...V.players.map(p=>{const li=document.createElement("li"),can=!on||(amHost()&&p.id!==me),b=document.createElement(can?"button":"div");b.textContent=p.name+(p.id===me?" (you)":"");if(!can)b.className="tag";if(!p.on)b.classList.add("off");
    if(can){b.type="button";const x=document.createElement("span");x.textContent="×";x.setAttribute("aria-hidden","true");b.append(x);b.setAttribute("aria-label","Remove "+p.name);b.onclick=()=>on?send({a:"kick",id:p.id}):(local.players.splice(V.players.indexOf(p),1),localLobby())}li.append(b);return li}));
  const set=(k,v)=>{const n={...V.settings,[k]:v};if(on){V.settings=n;send({a:"set",settings:n})}else{local.settings=game.settings=n;V.settings=n;saveLocal()}};
  options("packs","checkbox",Object.entries(PACKS).map(([k,v])=>[k,v[0]]),k=>s.packs.includes(k),(k,i)=>{const p=V.settings.packs;if(i.checked)set("packs",[...p,k]);else if(p.length>1)set("packs",p.filter(x=>x!==k));else i.checked=true});
  options("fuses","radio",Object.entries(FUSES).map(([k,v])=>[k,v[0]]),k=>s.fuse===k,k=>set("fuse",k));
  options("twists","radio",Object.entries(TWISTS).map(([k,v])=>[k,v[0]]),k=>s.twists===k,k=>set("twists",k));
  options("stakes","radio",Object.entries(STAKES),k=>s.stake===k,k=>set("stake",k));
  for(const f of document.querySelectorAll("#setup fieldset"))f.disabled=!amHost();
  const few=on&&V.players.filter(p=>p.on).length<2;$("start").disabled=few||!amHost();$("start").textContent=few?"Waiting for players":amHost()?"Light the fuse":"Waiting for "+nameOf(V.host)}
function localLobby(){saveLocal();const old=game;game=new Game({settings:local.settings,players:local.players.map((n,i)=>({id:"p"+n,name:n,on:true}))});if(old)game.losses=old.losses;update(game.view())}
function addName(){const n=$("name").value.trim();if(online()||!n)return;if(!local.players.includes(n)&&local.players.length<20)local.players.push(n);$("name").value="";localLobby()}

function note(t){$("note").textContent=t;$("note").hidden=!t}
function btn(box,text,f){const b=document.createElement("button");b.textContent=text;if(f)b.onclick=()=>f(b);box.append(b);return b}
function clearCard(){timers.forEach(clearTimeout);timers=[];$("game").replaceChildren()}
const WATCH={wires:"Cutting one of four wires",ink:"Reading the ink, not the word",order:"Tapping 1 to 9 in order",memory:"Repeating a sequence from memory",mash:"Hitting the bomb 30 times",sum:"Doing maths under pressure",odd:"Hunting for the odd one out",hold:"Counting three seconds in their head"};
function card(){clearCard();const c=V.card,g=$("game"),mine=myTurn(),choose=c.t==="pick"&&!online()&&V.players.length>2;g.className="";
  document.body.classList.toggle("watch",!mine);document.body.classList.toggle("busy",mine&&c.t==="mini"||choose||V.voting);show("play");
  $("turn").textContent=!V.turn?"Don't drop it":V.turn===me?"You have the bomb!":online()?nameOf(V.turn)+" has the bomb":nameOf(V.turn)+"'s turn";
  $("twist").textContent=V.twist;$("twist").hidden=!V.twist;note(V.note);
  if(c.t==="mini"){if(mine)MINI[c.g](g);else $("q").textContent=WATCH[c.g]}else $("q").textContent=c.q;
  if(choose){if(!V.note)note("Tap who got the most fingers. They get the bomb");g.className="names";V.players.forEach(p=>btn(g,p.name,()=>{if(ready()){buzz(25);move("give",{to:p.id})}}))}
  if(V.voting){$("q").textContent=c.q.replace("On three, everyone points: who","Vote: who");if(!V.note)note("Most votes gets the bomb");g.className="names";V.players.filter(p=>p.on).forEach(p=>btn(g,p.id===me?p.name+" (you)":p.name,b=>{if(!ready())return;for(const x of g.children)x.disabled=x!==b;b.classList.add("on");buzz(25);move("vote",{to:p.id})}))}
  if(c.t==="duel"&&mine){g.className="duel";btn(g,"Won, pass it!",()=>{if(ready())go()});btn(g,"Lost, I keep it",()=>{if(ready())move("lost")}).className="alt"}
  $("pass").hidden=!mine||c.t==="mini"||c.t==="duel"||choose||V.voting;$("pass").textContent=c.t==="pick"?"Hand it to them!":online()?"Done, throw it!":"Done, pass it!";$("skip").hidden=!mine||V.voting;
  const k=$("card");k.classList.remove("in");void k.offsetWidth;k.classList.add("in")}
function live(){const left=V.sab.includes(me);$("sab").hidden=myTurn()||V.voting;$("sab").disabled=left;$("sab").textContent=left?"You've used your burn":"Burn 3 seconds off the fuse";
  $("quit").textContent=online()?(amHost()?"Stop":"Leave"):"Stop";
  if(V.voting&&V.voted.includes(me))note(`Voted. ${V.voted.length} of ${V.players.filter(p=>p.on).length} are in`)}
const MINI={
 wires(g){const c=shuffle(["Red","Blue","White","Yellow"]),down=Math.random()<.5,i=down?Math.random()*3|0:1+(Math.random()*3|0);answer=c[down?i+1:i-1];
  $("q").textContent=`Cut the wire just ${down?"below":"above"} ${c[i].toLowerCase()}`;g.className="wires";
  c.forEach(n=>{const b=btn(g,n,()=>{if(!ready())return;if(n===answer)go();else{burn(4);b.disabled=true}});b.dataset.c=n})},
 ink(g){const C={Red:"#C4200F",Blue:"#1450C8",Green:"#137A2B",Black:"#1D1206"},K=Object.keys(C);let n=0,prev="";g.className="four";$("q").textContent="What colour is the ink? Ignore the word";
  const w=document.createElement("p");w.className="ink";g.append(w);
  const roll=()=>{do answer=pickOne(K);while(answer===prev);prev=answer;w.textContent=pickOne(K.filter(k=>k!==answer));w.style.color=C[answer]};
  K.forEach(k=>btn(g,k,()=>{if(!ready())return;if(k===answer){if(++n===4)return go()}else burn(3);roll()}));roll()},
 order(g){let n=1;g.className="nine";$("q").textContent="Tap 1 to 9 in order";
  shuffle([1,2,3,4,5,6,7,8,9]).forEach(v=>btn(g,v,b=>{if(!ready())return;if(v===n){b.disabled=true;if(++n>9)go()}else burn(2)}))},
 memory(g){g.className="four";$("q").textContent="Watch, then repeat";let seq=[],at=-1;const show=btn(g,"Show me");show.className="wide";
  const pads=["A","B","C","D"].map((l,i)=>btn(g,l,()=>{if(at<0)return;if(seq[at]===i){flash(i);if(++at===seq.length)go()}else{burn(3);at=-1;show.disabled=false;show.textContent="Show me again"}}));
  const flash=i=>{pads[i].classList.add("on");later(()=>pads[i].classList.remove("on"),260)};
  show.onclick=()=>{if(!ready())return;show.disabled=true;show.textContent="Watch";at=-1;seq=answer=Array.from({length:4},()=>Math.random()*4|0);
   seq.forEach((v,k)=>later(()=>flash(v),350+k*480));later(()=>{at=0;show.textContent="Your turn"},350+4*480)}},
 mash(g){let n=30;g.className="one";$("q").textContent="Hit it 30 times";btn(g,n,b=>{b.textContent=--n;if(n<=0)go()})},
 sum(g){let n=0;g.className="four";const roll=()=>{const a=12+(Math.random()*37|0),b=13+(Math.random()*36|0),r=a+b;answer=r;$("q").textContent=`${a} + ${b} = ?`;
   g.replaceChildren();shuffle([r,r+10,r-10,r+pickOne([-2,-1,1,2])]).forEach(v=>btn(g,v,()=>{if(!ready())return;if(v===answer){if(++n===2)return go()}else burn(3);roll()}))};roll()},
 odd(g){const [a,b]=pickOne([["O","Q"],["E","F"],["8","B"],["M","N"],["b","d"],["I","J"],["C","G"]]),hit=Math.random()*24|0;answer=hit;g.className="many";$("q").textContent="Find the odd one out";
  for(let i=0;i<24;i++)btn(g,i===hit?b:a,()=>{if(!ready())return;i===hit?go():burn(3)})},
 hold(g){g.className="one";$("q").textContent="Hold for exactly 3 seconds. Count in your head";let t=0;const b=btn(g,"Hold");
  b.onpointerdown=e=>{if(!ready())return;t=performance.now();b.classList.add("on");b.textContent="Let go at 3";try{b.setPointerCapture(e.pointerId)}catch(x){}};
  b.onpointerup=()=>{if(!t)return;const d=(performance.now()-t)/1000;t=0;b.classList.remove("on");b.textContent="Hold";if(Math.abs(d-3)<=.5)go();else{burn(2);note(`That was ${d.toFixed(1)} seconds. Try again`)}};
  b.onpointercancel=()=>{t=0;b.classList.remove("on");b.textContent="Hold"};b.oncontextmenu=e=>e.preventDefault()}
};
function boom(loud){const r=V.result,hit=online()&&(r.who===me||r.buddy===me);if(loud){boomSound();buzz(!online()||hit?[400,80,700]:200)}
  $("boomword").textContent=online()&&!hit?"Safe!":"Boom!";$("verdict").textContent=verdict(r,V.players,V.settings.stake,me);$("after").textContent=r.after;
  // Ignore taps for a moment: the loser was probably mid-tap.
  $("again").disabled=$("menu").disabled=true;setTimeout(()=>{$("again").disabled=$("menu").disabled=false},900);
  $("menu").textContent=!amHost()?"Leave the game":"Change players or settings";show("boom");scrollTo(0,0)}
function drawScore(){const L=V.losses,rows=V.players.filter(p=>L[p.id]).sort((a,b)=>L[b.id]-L[a.id]).slice(0,6);$("menu").textContent=!amHost()?"Leave the game":"Change players or settings";
  $("score").replaceChildren(...rows.map(p=>{const li=document.createElement("li"),a=document.createElement("span"),b=document.createElement("span");a.textContent=p.name;b.textContent=`${L[p.id]} ${L[p.id]>1?"strikes":"strike"}`;b.style.whiteSpace="nowrap";li.append(a,b);return li}))}

// ---- buttons ----
$("addform").onsubmit=e=>{e.preventDefault();addName();$("name").focus()};
$("onephone").onclick=()=>{game=null;localLobby()};
const quit=()=>{if(!online())return leave();send({a:"leave"});leave()};
$("leave").onclick=quit;
$("start").onclick=()=>{addName();send({a:"start"})};$("again").onclick=()=>send({a:"start"});
$("pass").onclick=()=>{if(ready())go()};$("skip").onclick=()=>{if(ready())move("skip")};
$("sab").onclick=()=>{if(!ready())return;buzz(25);move("sab")};
$("quit").onclick=$("menu").onclick=()=>amHost()?send({a:"lobby"}):quit();

// The tick rhythm is random on purpose, so it never gives the fuse away. Only the phone with the bomb makes the sound.
setInterval(()=>{const now=performance.now(),d=now-last;last=now;if(V?.phase!=="play"||document.hidden){if(game)game.at=now;return}
  nextTick-=d;if(nextTick<=0){nextTick=280+Math.random()*770;if(myTurn())tickSound();const b=$("bomb");b.classList.remove("tick");void b.offsetWidth;b.classList.add("tick")}
  if(game){game.tick(now);if(game.phase!=="play")update(game.view())}},50);
document.addEventListener("visibilitychange",()=>{if(document.hidden)return;last=performance.now();if(game)game.at=last;sound();if(V?.phase==="play"||online())stayAwake();
  if(online()){if(ws?.readyState===1)ws.send("ping");else if(ws?.readyState===3){const w=ws;w.onclose=null;connect(room,key)}}});

// ---- opening the page ----
$("me").value=load("beerbomb-name")||"";
function fromLink(){const c=location.hash.slice(1).toUpperCase();if(!/^[A-Z]{4}$/.test(c)||c===room)return;$("codein").value=c;homeButton();
  const r=load("beerbomb-room");if(r?.room===c&&r.key&&Date.now()-r.at<3*3600e3){busyHome(true);connect(c,r.key)}}
addEventListener("hashchange",fromLink);fromLink();
