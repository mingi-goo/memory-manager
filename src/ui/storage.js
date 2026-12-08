let db;
function database() {
    if (!db) db = new Promise((resolve, reject)=>{
        const req = indexedDB.open('memory-manager-ceo-v1', 1);
        req.onupgradeneeded = ()=>req.result.createObjectStore('campaign');
        req.onsuccess = ()=>resolve(req.result);
        req.onerror = ()=>{
            db = undefined;
            reject(req.error);
        };
        req.onblocked = ()=>{
            db = undefined;
            reject(Error('다른 탭을 닫고 저장소를 다시 열어 주세요.'));
        };
    });
    return db;
}
async function read(key) {
    const store = (await database()).transaction('campaign').objectStore('campaign');
    return new Promise((resolve, reject)=>{
        const req = store.get(key);
        req.onsuccess = ()=>resolve(req.result);
        req.onerror = ()=>reject(req.error);
    });
}
function isSlot(value) {
    const item = value;
    return !!item && typeof item.payload === 'string' && Number.isSafeInteger(item.revision) && item.revision >= 0;
}
function originalText(value) {
    if (typeof value === 'string') return value;
    if (value && typeof value.payload === 'string') return value.payload;
    return JSON.stringify(value) ?? 'null';
}
let revision = null;
let guard = 'unread';
let observed;
export async function getSave() {
    guard = 'unread';
    revision = null;
    observed = await read('current');
    revision = isSlot(observed) ? observed.revision : 0;
    guard = observed === undefined ? 'ready' : 'verify';
    return observed === undefined ? null : originalText(observed);
}
export function verifySlot(archiveOriginal) {
    if (guard !== 'verify') return;
    if (!isSlot(observed)) throw Error('자동 저장의 파일 정보가 손상되었습니다.');
    guard = archiveOriginal ? 'archive' : 'ready';
}
const BACKUP = 'original/';
export async function originalBackups() {
    const store = (await database()).transaction('campaign').objectStore('campaign');
    return new Promise((resolve, reject)=>{
        const req = store.getAllKeys(IDBKeyRange.bound(BACKUP, BACKUP + '\uffff'));
        req.onerror = ()=>reject(req.error);
        req.onsuccess = ()=>resolve(req.result.map(String).sort().reverse().map((key)=>({
                    key,
                    time: Number(key.split('/')[1])
                })));
    });
}
export async function readBackup(key) {
    if (!key.startsWith(BACKUP)) throw Error('원본 보관 항목을 찾을 수 없습니다.');
    const value = await read(key);
    if (value === undefined) throw Error('원본 보관 항목을 찾을 수 없습니다.');
    return originalText(value);
}
export async function putSave(payload, replaceProtected = false) {
    if (guard === 'unread' || revision === null) throw Error('자동 저장 상태를 확인할 수 없습니다. 새로고침하거나 진행 내용을 파일로 보관하세요.');
    if (guard === 'verify' && !replaceProtected) throw Error('기존 자동 저장 원본이 복구를 기다리고 있습니다.');
    const tx = (await database()).transaction('campaign', 'readwrite');
    const next = revision + 1;
    return new Promise((resolve, reject)=>{
        const store = tx.objectStore('campaign');
        const get = store.get('current');
        let conflict = false;
        get.onsuccess = ()=>{
            const slot = get.result;
            const same = slot === undefined ? observed === undefined : isSlot(slot) && isSlot(observed) ? slot.revision === revision && slot.payload === observed.payload : originalText(slot) === originalText(observed);
            if (!same) {
                conflict = true;
                tx.abort();
                return;
            }
            if (slot !== undefined && (replaceProtected || guard === 'archive')) {
                store.add(slot, BACKUP + Date.now() + '/' + crypto.randomUUID());
            }
            store.put({
                revision: next,
                payload
            }, 'current');
        };
        tx.oncomplete = ()=>{
            revision = next;
            observed = {
                revision: next,
                payload
            };
            guard = 'ready';
            resolve();
        };
        tx.onabort = ()=>reject(conflict ? Error('다른 탭에서 자동 저장이 변경되었습니다. 현재 진행은 JSON으로 내려받고 새로고침해 주세요.') : tx.error ?? Error('자동 저장 공간을 사용할 수 없습니다.'));
    });
}
