const decimal = new Intl.NumberFormat("en-US",{maximumFractionDigits:10});
const money = new Intl.NumberFormat("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
export const latn = value => String(value ?? "").replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0) & 15)).replace(/٫/g,".").replace(/٬/g,",");
export const num = value => value==null ? "غير متاح" : decimal.format(value);
export const amount = (value,currency) => value==null ? "غير متاح" : money.format(value)+" "+(currency==="SAR"?"ر.س":currency==="USD"?"دولار":currency);
export const date = day => day ? day.split("-").reverse().join("/") : "غير متاح";
const timestamp = new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Riyadh",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
export const stamp = value => !value || !Number.isFinite(Date.parse(value)) ? "غير متاح" : timestamp.format(new Date(value));
export function parseDate(value){
 const match=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(latn(value).trim());
 if(!match) return null;
 const day=`${match[3]}-${match[2]}-${match[1]}`;
 const timestamp=Date.parse(day);
 return Number.isFinite(timestamp)&&new Date(timestamp).toISOString().slice(0,10)===day ? day : null;
}
export function shift(day,delta){return new Date(Date.parse(day)+delta*86400000).toISOString().slice(0,10);}
export const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Riyadh",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
