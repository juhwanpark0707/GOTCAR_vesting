import solc from 'solc';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
const file='contracts/GotcarDistributionFactory.sol';
const input={language:'Solidity',sources:{[file]:{content:await readFile(file,'utf8')}},settings:{optimizer:{enabled:true,runs:200},evmVersion:'paris',outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object','evm.deployedBytecode.immutableReferences'],'':['ast']}}}};
const output=JSON.parse(solc.compile(JSON.stringify(input),{import:name=>{try{return{contents:readFileSync('node_modules/'+name,'utf8')}}catch{return{error:'Missing dependency '+name}}}}));
const errors=(output.errors||[]).filter(e=>e.severity==='error');if(errors.length)throw Error(errors.map(e=>e.formattedMessage).join('\n'));
const names={};function walk(x){if(!x||typeof x!=='object')return;if(x.nodeType==='VariableDeclaration')names[x.id]=x.name;for(const v of Object.values(x))if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v)}
Object.values(output.sources).forEach(s=>walk(s.ast));
const artifact={compiler:solc.version(),settings:input.settings,contracts:{}};
for(const name of ['GotcarDistributionFactory','GotcarVestingWallet']){const c=output.contracts[file][name];artifact.contracts[name]={abi:c.abi,bytecode:'0x'+c.evm.bytecode.object,runtime:'0x'+c.evm.deployedBytecode.object,immutables:Object.fromEntries(Object.entries(c.evm.deployedBytecode.immutableReferences).map(([id,refs])=>[names[id],refs]))};}
await mkdir('src/admin',{recursive:true});await writeFile('src/admin/distribution-artifact.json',JSON.stringify(artifact));
await writeFile('artifacts/verification/distribution-standard-input.json',JSON.stringify({...input,sources:Object.fromEntries(Object.entries(output.sources).map(([name])=>[name,{content:name===file?input.sources[file].content:readFileSync('node_modules/'+name,'utf8')}]))},null,2));
console.log('Compiled factory and wallet with '+solc.version());
