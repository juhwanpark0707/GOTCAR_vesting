import { getAddress, isAddress, parseUnits, formatUnits, encodeAbiParameters, keccak256, type Address, type Hex } from 'viem';
import { wallTimeToUnix } from '../time';
export type Mode = 'lock' | 'linear' | 'after-lock' | 'cliff';
export type DraftRow = { recipient: string; amount: string; name: string; note: string; schedule?: ScheduleInput };
export type ScheduleInput = { mode: Mode; start: string; unlock: string; end: string; zone: string };
export type Entry = { beneficiary: Address; amount: bigint; start: bigint; duration: bigint; cliff: bigint; mode: number };
export const entryTuple = {type:'tuple[]',components:[{name:'beneficiary',type:'address'},{name:'amount',type:'uint256'},{name:'start',type:'uint64'},{name:'duration',type:'uint64'},{name:'cliff',type:'uint64'},{name:'mode',type:'uint8'}]} as const;
export const modeNames = {lock:'일괄 락업',linear:'선형 베스팅','after-lock':'락업 후 선형 베스팅',cliff:'클리프 후 누적분 해제'};
export function makeEntries(rows: DraftRow[], schedule: ScheduleInput, now=BigInt(Math.floor(Date.now()/1000))):{entries:Entry[];total:bigint;pastStart:boolean} {
  if(!rows.length || rows.length>100) throw Error('한 번에 1~100명을 입력해주세요.');
  const start=wallTimeToUnix(schedule.mode==='lock'||schedule.mode==='after-lock'?schedule.unlock:schedule.start,schedule.zone);
  const end=schedule.mode==='lock'?start:wallTimeToUnix(schedule.end,schedule.zone);
  const unlock=schedule.mode==='cliff'?wallTimeToUnix(schedule.unlock,schedule.zone):start;
  if(start<0n || end<start || (schedule.mode!=='lock'&&end===start) || unlock<start || unlock>end) throw Error('시작일·해제일·종료일 순서를 확인해주세요.');
  if(end>BigInt(Date.parse('2100-01-01T00:00:00Z')/1000))throw Error('종료일은 2100년 이전으로 입력해주세요.');
  if(end<=now)throw Error('이미 종료된 일정은 등록할 수 없습니다.');
  const seen=new Set<string>();
  const entries=rows.map((row,i)=>{
    if(!isAddress(row.recipient,{strict:false}) || /^0x0{40}$/i.test(row.recipient))throw Error(`${i+1}행의 지갑 주소를 확인해주세요.`);
    const beneficiary=getAddress(row.recipient);if(seen.has(beneficiary))throw Error(`${i+1}행에 중복 지갑이 있습니다.`);seen.add(beneficiary);
    if(!/^\d+(?:\.\d{1,18})?$/.test(row.amount)||row.amount.length>70)throw Error(`${i+1}행의 수량을 확인해주세요. 소수점은 18자리까지 입력할 수 있습니다.`);
    const amount=parseUnits(row.amount,18);if(amount<=0n||amount>10_000_000_000n*10n**18n)throw Error(`${i+1}행의 수량이 범위를 벗어났습니다.`);
    if(row.schedule)return makeEntries([{...row,schedule:undefined}],{...row.schedule,zone:schedule.zone},now).entries[0];
    return {beneficiary,amount,start,duration:end-start,cliff:unlock-start,mode:{lock:0,linear:1,'after-lock':2,cliff:3}[schedule.mode]};
  });
  const total=entries.reduce((s,e)=>s+e.amount,0n);
  if(total>10_000_000_000n*10n**18n)throw Error('총 수량이 GOTCAR 발행량을 초과합니다.');
  return {entries,total,pastStart:entries.some(e=>e.start<now)};
}
export function vestedAt(e:Entry,time:bigint){if(time<e.start+e.cliff)return 0n;if(time>=e.start+e.duration)return e.amount;return e.amount*(time-e.start)/e.duration;}
export const digestEntries=(entries:Entry[])=>keccak256(encodeAbiParameters([entryTuple],[entries]));
export const showAmount=(value:bigint)=>formatUnits(value,18);
export function addMonths(input:string,months:number){if(!Number.isInteger(months)||months<1||months>120)throw Error('기간은 1~120개월로 입력해주세요.');const d=new Date(input+'Z');if(!Number.isFinite(d.getTime()))throw Error('시작 날짜를 먼저 입력해주세요.');const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return d.toISOString().slice(0,19);}
export function parseCsv(text:string):DraftRow[]{
 if(text.length>100000)throw Error('CSV 파일이 너무 큽니다.');
 const records:string[][]=[];let row:string[]=[],cell='',quoted=false;
 text=text.replace(/^\uFEFF/,'');
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else quoted=!quoted;}else if(!quoted&&(c===','||c==='\n')){row.push(cell.trim());cell='';if(c==='\n'){if(row.some(Boolean))records.push(row);row=[]}}else if(c!=='\r')cell+=c;}
 if(quoted)throw Error('CSV의 따옴표를 확인해주세요.');row.push(cell.trim());if(row.some(Boolean))records.push(row);
 if(!records.length)return [];if(/address|recipient|주소/i.test(records[0][0]))records.shift();
 if(records.length>100)throw Error('CSV는 100행까지 지원합니다.');
 return records.map(r=>{if(r.length<2||r.length>4)throw Error('CSV 열은 address,amount,name,note 순서입니다.');return{recipient:r[0],amount:r[1],name:(r[2]||'').slice(0,80),note:(r[3]||'').slice(0,200)}});
}
export type SavedBatch={id:Hex;entries:Entry[];rows:DraftRow[];txHash?:Hex;state:'draft'|'unknown'|'pending'|'confirmed'|'registered'};
