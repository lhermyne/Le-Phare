import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const hash=data=>createHash('sha256').update(data).digest('hex');

export async function verifySite(file,expected,{attempts=8,delay=5000,read=fetch,sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}) {
 if(!/^(brief|update)\.json$/.test(file)||!/^[a-f0-9]{64}$/.test(expected))throw new Error('Cible de vérification invalide');
 for(let i=0;i<attempts;i++){
   try{
     const response=await read('https://lhermyne.github.io/Le-Phare/'+file+'?verification='+Date.now(),{signal:AbortSignal.timeout(10000),cache:'no-store'});
     const bytes = Buffer.from(await response.arrayBuffer());
     if (response.ok && hash(bytes) === expected) {
       console.log('Édition publique identique à celle déployée.');
       return bytes;
     }
   }catch(error){console.log('Contrôle public en attente : '+error.message);}
   if(i<attempts-1)await sleep(delay);
 }
 throw new Error('Le fichier public ne correspond pas à cette édition après déploiement.');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const bytes = await verifySite(process.env.SITE_FILE, process.env.SITE_SHA256);
  if (process.env.RUNNER_TEMP) {
    const {writeFileSync} = await import('node:fs');
    writeFileSync(resolve(process.env.RUNNER_TEMP, 'parution.json'), bytes);
  }
}
