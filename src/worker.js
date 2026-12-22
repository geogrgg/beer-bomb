// Online games. Each four-letter code is one Room (a Durable Object) that owns the game and its hidden fuse.
import {DurableObject} from "cloudflare:workers";
import {Game,cleanSettings} from "../site/engine.js";
const HOUR=3600e3, LETTERS="BCDFGHJKLMNPQRSTVWXZ";

export class Room extends DurableObject{
  constructor(ctx,env){super(ctx,env);this.g=null;this.keys={};this.seen=0;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping","pong"));
    ctx.blockConcurrencyWhile(async()=>{const s=await ctx.storage.get("room");if(s){this.g=new Game(s.g);this.keys=s.keys;this.seen=s.seen}})}
  async claim(){if(this.g)return false;this.g=new Game({online:true});this.keys={};await this.save();return true}
  async fetch(){const [client,server]=Object.values(new WebSocketPair());
    if(!this.g){server.accept();server.send('{"err":"nogame"}');server.close(4004,"no game")}
    else this.ctx.acceptWebSocket(server);
    return new Response(null,{status:101,webSocket:client})}
  sockets(pid,except){return this.ctx.getWebSockets().filter(w=>w!==except&&w.readyState===1&&(!pid||w.deserializeAttachment()?.pid===pid))}
  async save(){const now=Date.now();if(this.sockets().length||!this.seen)this.seen=now;
    await this.ctx.storage.put("room",{g:{...this.g},keys:this.keys,seen:this.seen});
    await this.ctx.storage.setAlarm(Math.max(now+10,Math.min(this.g.wake()??Infinity,now+HOUR)));
    const v=this.g.view();for(const w of this.sockets()){const pid=w.deserializeAttachment()?.pid;if(pid)try{w.send(JSON.stringify({v,me:pid}))}catch{}}}
  async alarm(){if(!this.g)return;const now=Date.now();
    if(!this.sockets().length&&now-this.seen>=HOUR-1000){this.g=null;await this.ctx.storage.deleteAll();return}
    this.g.tick(now);await this.save()}
  async webSocketMessage(ws,raw){if(!this.g||typeof raw!=="string"||raw.length>1000)return;
    let m;try{m=JSON.parse(raw)}catch{return}if(!m||typeof m!=="object")return;
    const g=this.g,now=Date.now(),pid=ws.deserializeAttachment()?.pid;
    if(m.a==="join")return this.join(ws,m,now);
    if(!pid||!g.players.some(p=>p.id===pid))return;
    const host=g.host()===pid;
    if(m.a==="set"){if(!host||g.phase==="play")return;g.settings=cleanSettings(m.settings)}
    else if(m.a==="start"){if(g.phase==="play"||(g.phase==="lobby"&&!host)||g.players.filter(p=>p.on).length<2)return;g.start(now)}
    else if(m.a==="lobby"){if(!host)return;g.phase="lobby"}
    else if(m.a==="leave"||(m.a==="kick"&&host&&m.id!==pid)){const id=m.a==="kick"?m.id:pid;if(!g.players.some(p=>p.id===id))return;
      g.tick(now);g.remove(id,now);for(const k in this.keys)if(this.keys[k]===id)delete this.keys[k];
      for(const w of this.sockets(id)){try{w.send('{"err":"left"}');w.close(4001,"left")}catch{}}}
    else if(!g.act(pid,m,now))return;
    await this.save()}
  async join(ws,m,now){const g=this.g,key=m.key;if(typeof key!=="string"||!/^[\w-]{20,64}$/.test(key))return;
    let pid=Object.hasOwn(this.keys,key)?this.keys[key]:null;g.tick(now);
    if(!pid){if(g.players.length>=20){ws.send('{"err":"full"}');ws.close(4003,"full");return}
      const base=String(m.name||"").replace(/\s+/g," ").trim().slice(0,18)||"Player";let name=base,i=2;while(g.players.some(p=>p.name.toLowerCase()===name.toLowerCase()))name=base.slice(0,15)+" "+i++;
      pid=crypto.randomUUID().slice(0,8);this.keys[key]=pid;g.add(pid,name)}
    ws.serializeAttachment({pid});for(const w of this.sockets(pid,ws)){try{w.close(4002,"replaced")}catch{}}
    g.setOn(pid,true,now);await this.save()}
  async webSocketClose(ws){const pid=ws.deserializeAttachment()?.pid;if(!pid||!this.g||this.sockets(pid,ws).length)return;const now=Date.now();this.g.tick(now);this.g.setOn(pid,false,now);await this.save()}
  async webSocketError(ws){return this.webSocketClose(ws)}
}

export default{async fetch(req,env){const url=new URL(req.url),room=url.pathname.match(/^\/ws\/([A-Z]{4})$/);
  if(url.pathname.startsWith("/ws/")||url.pathname.startsWith("/api/")){
    if(req.headers.get("Origin")!==url.origin)return new Response("Not allowed",{status:403});
    if(url.pathname==="/api/new"&&req.method==="POST"){
      for(let i=0;i<8;i++){const code=Array.from(crypto.getRandomValues(new Uint8Array(4)),b=>LETTERS[b%20]).join("");if(await env.ROOMS.getByName(code).claim())return Response.json({code})}
      return new Response("Busy",{status:503})}
    if(room&&req.headers.get("Upgrade")==="websocket")return env.ROOMS.getByName(room[1]).fetch(req);
    return new Response("Not found",{status:404})}
  return env.ASSETS.fetch(req)}};
