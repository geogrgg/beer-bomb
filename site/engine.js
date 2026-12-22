// The rules. Runs in the page for one-phone games and in the Worker for online ones.
import {PACKS,AFTER} from "./cards.js";
export const FUSES={short:["Short",15,35],normal:["Normal",30,75],long:["Long",60,130],chaos:["No idea",8,130]};
export const TWISTS={off:["Off",0],some:["Some",.3],mayhem:["Mayhem",.7]};
export const STAKES={sips:"Sips",points:"Points",dare:"A dare"};
export const DEFAULTS={packs:Object.keys(PACKS),fuse:"normal",twists:"some",stake:"sips"};
export {PACKS};
const rnd=(a,b)=>a+Math.random()*(b-a), pickOne=a=>a[Math.random()*a.length|0];
export const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
const SPOKEN=["talk","chain"],MOVES=["talk","chain","duel","mini"];
// only: card types it fits. need: fewest players. anon: for one-phone games without names.
const TWIST_LIST=[
 {text:"Reverse! The bomb goes back the other way",need:3,only:MOVES,run(g){g.dir=-g.dir}},
 {text:"Reverse! Pass it back the other way",anon:true,only:MOVES},
 {text:"Double up: give two answers",only:SPOKEN},
 {text:"Free pass: say nothing, just go",only:SPOKEN},
 {text:"Short fuse! Time just got cut",run(g){g.left*=.55}},
 {text:"Beer on the fuse! A bit more time",run(g){g.left+=rnd(5,12)*1000}},
 {text:"High stakes: double penalty if it blows now",run(g){g.mult=2}},
 {text:"Trapped! You do two cards before you pass",only:["talk","duel","mini"],run(g){g.stay=true}},
 {text:"Shared fate",need:3,run(g){const p=g.someone();g.buddy=p.id;return `Shared fate: if it blows now, ${p.name} loses too`}},
 {text:"Shared fate: if it blows now, the person on your left loses too",anon:true},
 {text:"Wild throw",need:3,only:SPOKEN,run(g){const p=g.someone();g.jump=p.id;return `Wild throw! This one goes to ${p.name}`}},
 {text:"Wild throw! Pass it to anyone you like",anon:true,only:SPOKEN}
];
export function cleanSettings(o){const d=DEFAULTS,packs=Array.isArray(o?.packs)?Object.keys(PACKS).filter(p=>o.packs.includes(p)):[];
  const has=(m,k)=>typeof k==="string"&&Object.hasOwn(m,k);
  return {packs:packs.length?packs:d.packs,fuse:has(FUSES,o?.fuse)?o.fuse:d.fuse,twists:has(TWISTS,o?.twists)?o.twists:d.twists,stake:has(STAKES,o?.stake)?o.stake:d.stake}}

export class Game{
  constructor(saved){Object.assign(this,{phase:"lobby",online:false,settings:{...DEFAULTS},players:[],turn:0,dir:1,jump:null,mult:1,stay:false,buddy:null,left:0,at:0,
    card:null,chain:null,decks:{},lastPack:"",lastTwist:"",twist:"",note:"",seq:0,losses:{},result:null,votes:null,voteUntil:0,sab:[],offSince:0},saved)}
  named(){return this.online||this.players.length>1}
  holder(){return this.named()?this.players[this.turn]:null}
  host(){return (this.players.find(p=>p.on)||this.players[0])?.id}
  someone(){const o=this.players.filter((p,i)=>p.on&&i!==this.turn);return pickOne(o.length?o:this.players)}
  add(id,name){this.players.push({id,name,on:true})}
  remove(id,now){const i=this.players.findIndex(p=>p.id===id);if(i<0)return;const held=i===this.turn;this.players.splice(i,1);delete this.losses[id];
    if(i<this.turn)this.turn--;if(this.turn>=this.players.length)this.turn=0;
    if(this.phase==="play"){if(this.players.filter(p=>p.on).length<2){this.phase="lobby";return}
      if(held){if(!this.players[this.turn].on)this.advance();this.next(now)}else if(this.votes)this.count(now)}}
  setOn(id,on,now){const p=this.players.find(p=>p.id===id);if(!p||p.on===on)return;p.on=on;if(this.holder()===p)this.offSince=on?0:now;if(!on&&this.votes)this.count(now)}
  start(now){Object.assign(this,{phase:"play",dir:1,jump:null,stay:false,chain:null,sab:[],result:null,at:now});const f=FUSES[this.settings.fuse];this.left=rnd(f[1],f[2])*1000;
    if(this.turn>=this.players.length)this.turn=0;if(this.named()&&!this.holder().on)this.advance();this.next(now)}
  draw(p){const d=this.decks[p]?.length?this.decks[p]:shuffle(PACKS[p][1].keys());const c=PACKS[p][1][d.pop()];this.decks[p]=d;return c}
  next(now,note=""){this.seq++;this.note=note;this.votes=null;this.offSince=0;
    if(this.chain&&this.chain.left>0){this.chain.left--;this.card=this.chain.card;this.note=note||"Same chain, keep it going"}
    else{this.chain=null;const packs=this.settings.packs,o=packs.filter(p=>p!==this.lastPack);this.lastPack=pickOne((o.length?o:packs).flatMap(p=>p==="chain"?[p]:[p,p]));
      this.card=this.draw(this.lastPack);if(this.card.t==="chain")this.chain={card:this.card,left:2+(Math.random()*3|0)}}
    if(this.card.t==="pick"&&this.online){this.votes={};this.voteUntil=now+12000}
    this.mult=1;this.jump=null;this.buddy=null;this.twist="";
    if(!this.stay&&Math.random()<TWISTS[this.settings.twists][1]){const n=this.players.filter(p=>p.on).length;
      const t=pickOne(TWIST_LIST.filter(t=>t.text!==this.lastTwist&&(t.anon?!this.named():!t.need||n>=t.need)&&(!t.only||t.only.includes(this.card.t))));
      this.lastTwist=t.text;this.twist=t.run?.(this)||t.text}}
  advance(){const n=this.players.length;if(!this.named())return;const j=this.players.findIndex(p=>p.id===this.jump&&p.on);this.jump=null;if(j>=0){this.turn=j;return}
    for(let i=1;i<=n;i++){const t=((this.turn+this.dir*i)%n+n)%n;if(this.players[t].on){this.turn=t;return}}}
  pass(now,to){if(this.stay){this.stay=false;this.next(now,"Second card. Then it moves on");return}if(to)this.jump=to;this.advance();this.next(now)}
  count(now,force){const on=this.players.filter(p=>p.on);if(!force&&on.some(p=>!this.votes[p.id]))return;
    const n={};for(const v of Object.values(this.votes))n[v]=(n[v]||0)+1;const top=Math.max(0,...Object.values(n)),best=Object.keys(n).filter(k=>n[k]===top&&this.players.some(p=>p.id===k&&p.on));
    if(!best.length){this.advance();this.next(now,"Nobody voted. It moves on");return}
    const id=pickOne(best);this.pass(now,id);this.note=`${this.players.find(p=>p.id===id).name} got the most votes`}
  tick(now){if(this.phase!=="play")return;this.left-=Math.max(0,now-this.at);this.at=now;if(this.left<=0)return this.boom();
    if(this.votes&&now>=this.voteUntil)this.count(now,true);
    else if(this.offSince&&now-this.offSince>=8000){this.advance();this.next(now,"They dropped off, so it moves on")}}
  wake(){if(this.phase!=="play")return null;return Math.min(this.at+this.left,this.votes?this.voteUntil:Infinity,this.offSince?this.offSince+8000:Infinity)}
  boom(){const who=this.holder(),two=this.mult;this.phase="boom";this.votes=null;
    this.result={who:who?.id||null,buddy:who?this.buddy:null,n:(1+(Math.random()*4|0))*two,mult:two,after:pickOne(AFTER)};
    for(const id of [this.result.who,this.result.buddy])if(id)this.losses[id]=(this.losses[id]||0)+(this.settings.stake==="points"?two:1)}
  // Returns true when something everyone should see has changed.
  act(pid,m,now){this.tick(now);if(this.phase!=="play")return true;if(m.seq!==this.seq)return false;
    const mine=!this.online||pid===this.holder().id,t=this.card.t;
    if(m.a==="vote"){if(!this.votes||!this.players.some(p=>p.id===m.to&&p.on))return false;this.votes[pid]=m.to;this.count(now);return true}
    if(m.a==="sab"){if(!this.online||mine||this.sab.includes(pid))return false;this.sab.push(pid);this.left-=3000;this.note=`${this.players.find(p=>p.id===pid).name} burned 3 seconds`}
    else if(!mine)return false;
    else if(m.a==="done"&&!this.votes)this.pass(now);
    else if(m.a==="give"&&t==="pick"&&!this.online&&this.players.some(p=>p.id===m.to))this.pass(now,m.to);
    else if(m.a==="lost"&&t==="duel"){this.stay=false;this.next(now,"Lost it, so the bomb stays. Try this one")}
    else if(m.a==="burn"&&t==="mini")this.left-=Math.min(5,Math.max(1,+m.sec||1))*1000;
    else if(m.a==="skip"){this.left-=4000;this.chain=null;this.stay=false;this.next(now,"Skipped. 4 seconds burned")}
    else return false;
    if(this.left<=0)this.boom();return true}
  // What phones may see. The time left is never in here.
  view(){const {phase,online,settings,players,card,twist,note,seq,losses,result,sab}=this;
    return {phase,online,settings,players,card,twist,note,seq,losses,result,sab,turn:this.holder()?.id||null,host:this.host(),voting:!!this.votes,voted:Object.keys(this.votes||{})}}
}
export function verdict(r,players,stake,me){const nm=id=>id===me?"You":players.find(p=>p.id===id)?.name||"Someone",n=r.n,two=r.mult>1,s=`${n} sip${n>1?"s":""}`;
  if(!r.who)return "If you're holding it, "+{sips:"take "+s,points:two?"you get two strikes":"you get a strike",dare:(two?"you do two dares":"you do a dare")+". The table picks"}[stake];
  if(r.buddy){const a=[r.who,r.buddy].sort((x,y)=>(y===me)-(x===me)).map(nm);return `${a[0]} and ${a[1]==="You"?"you":a[1]} `+{sips:`take ${s} each`,points:two?"get two strikes each":"get a strike each",dare:"do a dare together. The table picks"}[stake]}
  const you=r.who===me;return nm(r.who)+" "+{sips:(you?"take ":"takes ")+s,points:(you?"get ":"gets ")+(two?"two strikes":"a strike"),dare:(you?"do ":"does ")+(two?"two dares":"a dare")+". The table picks"}[stake]}
