const path=require('node:path'),fs=require('node:fs');
const {load,root}=require('./lib/load-typescript.cjs');
require('@next/env').loadEnvConfig(root,process.env.NODE_ENV==='development',{info(){},error(){}});
const {processCreemInbox}=load(path.join(root,'lib/creem-billing.ts'));
const {getIdentityPool}=load(path.join(root,'lib/db.ts'));
let stopped=false;process.on('SIGTERM',()=>{stopped=true;});process.on('SIGINT',()=>{stopped=true;});
(async()=>{try{do{
 if(!fs.existsSync(path.join(root,'.data','deploy-maintenance')))try{await processCreemInbox();}catch{console.error('Creem inbox unavailable; retrying.');if(process.argv.includes('--once'))process.exitCode=1;}
 if(process.argv.includes('--once'))break;await new Promise(r=>setTimeout(r,5000));
 }while(!stopped);}finally{await getIdentityPool().end();}})().catch(()=>{console.error('Creem worker stopped.');process.exitCode=1;});
