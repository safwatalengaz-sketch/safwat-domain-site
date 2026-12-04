const encoder = new TextEncoder();
const database = "safwat-media-recovery-v1";
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
export async function fingerprint(file) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer())));
}

function transaction(db, mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("keys", mode);
    const request = action(tx.objectStore("keys"));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}

async function localKey() {
  return navigator.locks.request(database + ":key", async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(database, 1);
      request.onupgradeneeded = () => request.result.createObjectStore("keys");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const existing = await transaction(db, "readonly", store => store.get("device"));
      if (existing) return existing;
      const key = await crypto.subtle.generateKey({name:"AES-GCM",length:256}, false, ["encrypt","decrypt"]);
      await transaction(db, "readwrite", store => store.add(key, "device"));
      return key;
    } finally { db.close(); }
  });
}

export function recoveryScope(project, account, property) {
  return JSON.stringify([project, account, property]);
}
export function draftRecoveryIdentity(slug, reference) {
  return JSON.stringify(["unsaved", slug, reference.trim().normalize("NFC")]);
}

export class InvalidMediaCheckpoint extends Error {}

export async function openMediaJournal(scope, field, file) {
  const digest = await fingerprint(file);
  const identity = JSON.stringify([scope, field, digest, file.size, file.type]);
  const label = database + ":" + hex(new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(identity))));
  const aad = encoder.encode(label);
  const key = await localKey();
  const read = async () => {
    let stored;
    try { stored=localStorage.getItem(label); }
    catch { throw Error("تخزين الاسترجاع غير متاح. أعد فتح العقار في ملف المتصفح المخصص."); }
    if (!stored) return null;
    try {
      const parsed = JSON.parse(stored);
      const bytes = await crypto.subtle.decrypt({name:"AES-GCM",iv:Uint8Array.from(parsed.iv),additionalData:aad},key,Uint8Array.from(parsed.data));
      const record = JSON.parse(new TextDecoder().decode(bytes));
      if (record.identity !== identity || typeof record.path !== "string" ||
          (record.url !== null && typeof record.url !== "string") ||
          !Number.isSafeInteger(record.offset) || record.offset < 0 || record.offset > file.size ||
          typeof record.complete !== "boolean" || (record.complete && record.offset !== file.size)) throw Error("Invalid checkpoint");
      return record;
    } catch {
      throw new InvalidMediaCheckpoint("تعذر قراءة سجل الاسترجاع المحلي لهذا الملف.");
    }
  };
  const write = async transfer => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const payload = {identity,path:transfer.path,url:transfer.url ? String(transfer.url) : null,offset:transfer.offset ?? 0,complete:transfer.complete === true};
    const encrypted = await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad},key,encoder.encode(JSON.stringify(payload)));
    localStorage.setItem(label,JSON.stringify({iv:Array.from(iv),data:Array.from(new Uint8Array(encrypted))}));
  };
  return {digest,read,write,remove:()=>localStorage.removeItem(label)};
}
