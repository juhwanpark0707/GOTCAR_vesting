export type AdminSession={ready:boolean;authenticated:boolean;address?:`0x${string}`;expires?:number;factory?:{address:`0x${string}`;transaction:`0x${string}`}|null};
export async function adminApi<T=AdminSession>(action?:string,body?:Record<string,unknown>):Promise<T>{
 const response=await fetch('/api/admin'+(!body&&action?'?action='+encodeURIComponent(action):''),{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify({action,...body}):undefined,signal:AbortSignal.timeout(55000)});
 const data=await response.json();if(!response.ok)throw Error(data.error==='ADMIN_DENIED'?'관리자 인증이 필요합니다. 다시 로그인해주세요.':data.error==='ADMIN_NOT_CONFIGURED'?'관리자 지갑이 아직 등록되지 않았습니다.':'요청을 완료하지 못했습니다. 거래를 이미 보냈다면 다시 전송하지 말고 등록 복구를 이용해주세요.');return data;
}
