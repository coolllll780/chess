const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","access-control-allow-origin":"*"}});
const code=()=>Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[n%32]).join("");
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(request.method==="OPTIONS")return new Response(null,{headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type"}});
  if(url.pathname==="/api/rooms"&&request.method==="POST"){
   const body=await request.json();const room=code();const id=env.ROOMS.idFromName(room);await env.ROOMS.get(id).fetch("https://room/init",{method:"POST",body:JSON.stringify({room,host:body})});return json({code:room});
  }
  if(url.pathname==="/api/quickmatch"&&request.method==="POST")return json({error:"Quick matchmaking is coming soon. Create or join a room instead."},501);
  if(url.pathname.startsWith("/api/profile/")){const id=decodeURIComponent(url.pathname.split("/").pop());const row=await env.DB.prepare("SELECT player_id,name,rating,wins,losses,draws FROM players WHERE player_id=?").bind(id).first();return json(row?{...row}:{rating:1000,stats:{wins:0,losses:0,draws:0}})}
  if(url.pathname==="/api/leaderboard"){const {results}=await env.DB.prepare("SELECT player_id,name,rating,wins,losses,draws FROM players ORDER BY rating DESC LIMIT 10").all();return json({players:results||[]})}
  if(url.pathname.startsWith("/ws/")){const room=url.pathname.split("/").pop().toUpperCase();if(!/^[A-Z0-9]{6}$/.test(room))return new Response("Invalid room",{status:400});return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(request)}
  return env.ASSETS.fetch(request);
 }
};
export class ChessRoom {
 constructor(ctx,env){this.ctx=ctx;this.env=env;this.state={room:"",fen:"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",moves:[],players:[],finished:false};this.sockets=new Map();this.ctx.blockConcurrencyWhile(async()=>{this.state={...this.state,...(await this.ctx.storage.get("state")||{})}})}
 async fetch(request){
  const url=new URL(request.url);
  if(url.pathname==="/init"&&request.method==="POST"){const data=await request.json();this.state.room=data.room;await this.save();return json({ok:true})}
  if(request.headers.get("Upgrade")!=="websocket")return new Response("WebSocket required",{status:426});
  const pair=new WebSocketPair(),client=pair[0],server=pair[1];server.accept();this.sockets.set(server,{playerId:"",name:"Player",color:""});
  server.addEventListener("message",e=>this.message(server,e.data));server.addEventListener("close",()=>this.leave(server));server.addEventListener("error",()=>this.leave(server));
  return new Response(null,{status:101,webSocket:client});
 }
 async message(ws,raw){
  let msg;try{msg=JSON.parse(raw)}catch{return}const player=this.sockets.get(ws);if(!player)return;
  if(msg.type==="join"){
   if(this.state.players.some(p=>p.playerId===msg.playerId)){player.playerId=msg.playerId;player.name=msg.name||"Player";player.color=this.state.players.find(p=>p.playerId===msg.playerId).color}
   else if(this.state.players.length<2){player.playerId=String(msg.playerId||crypto.randomUUID());player.name=String(msg.name||"Player").slice(0,18);player.color=this.state.players.length===0?"w":"b";this.state.players.push({playerId:player.playerId,name:player.name,rating:Number(msg.rating)||1000,color:player.color})}
   else{ws.send(JSON.stringify({type:"error",message:"This room is full"}));ws.close();return}
   await this.save();ws.send(JSON.stringify({type:"joined",color:player.color,players:this.state.players.length,opponent:this.state.players.find(p=>p.playerId!==player.playerId)||null,fen:this.state.fen,moves:this.state.moves}));this.broadcast({type:"opponent-joined",opponent:{playerId:player.playerId,name:player.name,rating:this.state.players.find(p=>p.playerId===player.playerId)?.rating??1000,color:player.color},players:this.state.players.length});this.broadcast({type:"state",fen:this.state.fen,moves:this.state.moves,players:this.state.players.length});return;
  }
  if(!player.playerId)return;
  if(msg.type==="chat"){const text=String(msg.text||"").slice(0,180);if(text)this.broadcast({type:"chat",name:player.name,text});return}
  if(msg.type==="move"){
   if(this.state.finished||this.state.players.length!==2)return;
   const fields=String(this.state.fen).split(" ");const turn=fields[1];if(player.color!==turn){ws.send(JSON.stringify({type:"error",message:"It is not your turn"}));return}
   if(!/^[a-h][1-8]$/.test(String(msg.from))||!/^[a-h][1-8]$/.test(String(msg.to))){ws.send(JSON.stringify({type:"error",message:"Invalid square"}));return}
   const nextFen=String(msg.fen||"");const nextFields=nextFen.split(" ");if(nextFields.length<6||!/^[rnbqkpRNBQKP1-8/]+$/.test(nextFields[0])||nextFields[1]!== (turn==="w"?"b":"w")){ws.send(JSON.stringify({type:"error",message:"Invalid move update"}));return}
   this.state.fen=nextFen;this.state.moves.push({from:msg.from,to:msg.to,san:String(msg.san||"").slice(0,20)});await this.save();this.broadcast({type:"state",fen:this.state.fen,moves:this.state.moves,players:this.state.players.length});return;
  }
  if(msg.type==="resign"){await this.finish(player.color==="w"?"b":"w");return}
  if(msg.type==="finish"){await this.finish(msg.result)}
 }
 async finish(winner){
  if(this.state.finished)return;this.state.finished=true;const [a,b]=this.state.players;if(!a||!b)return;
  let ratings={};const scoreA=winner==="draw"?.5:winner===a.color?1:0;
  const ra=await this.getRating(a),rb=await this.getRating(b),expectedA=1/(1+10**((rb-ra)/400)),change=Math.round(24*(scoreA-expectedA));
  const nextA=Math.max(100,ra+change),nextB=Math.max(100,rb-change);ratings[a.playerId]=nextA;ratings[b.playerId]=nextB;
  await this.env.DB.batch([
   this.env.DB.prepare("INSERT INTO players(player_id,name,rating,wins,losses,draws) VALUES(?,?,?,0,0,0) ON CONFLICT(player_id) DO UPDATE SET name=excluded.name,rating=?").bind(a.playerId,a.name,nextA,nextA),
   this.env.DB.prepare("INSERT INTO players(player_id,name,rating,wins,losses,draws) VALUES(?,?,?,0,0,0) ON CONFLICT(player_id) DO UPDATE SET name=excluded.name,rating=?").bind(b.playerId,b.name,nextB,nextB),
   this.env.DB.prepare("UPDATE players SET wins=wins+? ,losses=losses+?,draws=draws+? WHERE player_id=?").bind(scoreA===1?1:0,scoreA===0?1:0,scoreA===.5?1:0,a.playerId),
   this.env.DB.prepare("UPDATE players SET wins=wins+? ,losses=losses+?,draws=draws+? WHERE player_id=?").bind(scoreA===0?1:0,scoreA===1?1:0,scoreA===.5?1:0,b.playerId)
  ]);
  this.broadcast({type:"result",result:winner==="draw"?"draw":"win",winner,ratings,message:winner==="draw"?"Game drawn. ELO updated.":(winner===a.color?a.name:b.name)+" wins. ELO updated."});await this.save();
 }
 async getRating(p){const row=await this.env.DB.prepare("SELECT rating FROM players WHERE player_id=?").bind(p.playerId).first();return row?.rating??p.rating??1000}
 async leave(ws){const p=this.sockets.get(ws);if(!p)return;this.sockets.delete(ws);this.broadcast({type:"opponent-left"})}
 broadcast(data){const text=JSON.stringify(data);for(const ws of this.sockets.keys())try{ws.send(text)}catch{}}
 async save(){await this.ctx.storage.put("state",this.state)}
}
