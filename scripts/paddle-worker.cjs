require('@next/env').loadEnvConfig(process.cwd(),false,{info(){},error(){}});
const {load,root}=require('./lib/load-typescript.cjs');
const {processPaddleInbox}=load(require('node:path').join(root,'lib/paddle-billing.ts'));
let stopped=false;process.on('SIGTERM',()=>{stopped=true;});process.on('SIGINT',()=>{stopped=true;});
(async()=>{do{try{if(!require('node:fs').existsSync(require('node:path').join(root,'.data','deploy-maintenance')))await processPaddleInbox();}catch{console.error('Paddle inbox unavailable; retrying.');}
 if(process.argv.includes('--once'))break;await new Promise(r=>setTimeout(r,5000));}while(!stopped);process.exit(0);})().catch(()=>process.exit(1));
