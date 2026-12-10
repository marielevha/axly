// Read-only availability test: only a private TCP forwarding port is interrupted.
const assert=require('node:assert/strict'),net=require('node:net'),path=require('node:path');
const {load,root}=require('./lib/load-typescript.cjs');require('@next/env').loadEnvConfig(root,true,{info(){},error(){}});
async function main(){
 if(process.env.DB_PROVIDER!=='postgres')throw Error('PostgreSQL required.');
 const original=new URL(process.env.DATABASE_URL),connections=new Set();let server,pool;
 function forward(){server=net.createServer(client=>{const upstream=net.connect(Number(original.port||5432),original.hostname);connections.add(client);connections.add(upstream);client.pipe(upstream);upstream.pipe(client);for(const socket of [client,upstream]){socket.on('error',()=>{client.destroy();upstream.destroy();});socket.on('close',()=>connections.delete(socket));}});}
 async function stop(){for(const socket of connections)socket.destroy();connections.clear();if(server?.listening)await new Promise(r=>server.close(r));}
 try{
 forward();await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;const target=new URL(original);target.hostname='127.0.0.1';target.port=String(port);process.env.DATABASE_URL=target.toString();
 pool=load(path.join(root,'lib/db.ts')).getIdentityPool();assert.equal((await pool.query('SELECT 1 AS ok')).rows[0].ok,1);
 await stop();await new Promise(r=>setTimeout(r,100));const start=Date.now();await assert.rejects(pool.query('SELECT 1'));assert.ok(Date.now()-start<7000,'Connection failure must be bounded');
 forward();await new Promise(r=>server.listen(port,'127.0.0.1',r));assert.equal((await pool.query('SELECT 1 AS ok')).rows[0].ok,1);
 console.log('PASS PostgreSQL: private proxy interrupted, bounded failure, idle client errors handled, successful reconnection; real tunnel untouched, no writes.');
 }finally{if(pool)await pool.end();await stop();}
}
main().catch(e=>{console.error('Database recovery check failed:',e.code??e.message);process.exitCode=1;});
