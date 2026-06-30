import { db } from "./firebase.js";
import { collection, getDocs, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

const TTL_MS = 45_000; // 45 segundos
const memCache = new Map();
const inflight = new Map();

function lerSession(key) {
    try {
        const raw = sessionStorage.getItem(key);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (Date.now() - parsed.ts > TTL_MS) return null;
        return parsed.data;
    } catch { return null; }
}

function gravarSession(key, data) {
    try {
        sessionStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
    } catch {}
}

export async function getCollectionCached(nome) {
    const key = `col:${nome}`;
    if (memCache.has(key)) {
        const e = memCache.get(key);
        if (Date.now() - e.ts < TTL_MS) return e.data;
    }
    const fromSession = lerSession(key);
    if (fromSession) {
        memCache.set(key, { ts: Date.now(), data: fromSession });
        return fromSession;
    }
    if (inflight.has(key)) return inflight.get(key);

    const promise = (async () => {
        const snap = await getDocs(collection(db, nome));
        const arr = [];
        snap.forEach(d => arr.push({ id: d.id, ...d.data() }));
        memCache.set(key, { ts: Date.now(), data: arr });
        gravarSession(key, arr);
        inflight.delete(key);
        return arr;
    })();
    inflight.set(key, promise);
    return promise;
}

export async function getDocCached(coll, id) {
    const key = `doc:${coll}:${id}`;
    if (memCache.has(key)) {
        const e = memCache.get(key);
        if (Date.now() - e.ts < TTL_MS) return e.data;
    }
    const fromSession = lerSession(key);
    if (fromSession !== null) {
        memCache.set(key, { ts: Date.now(), data: fromSession });
        return fromSession;
    }
    if (inflight.has(key)) return inflight.get(key);

    const promise = (async () => {
        const ref = doc(db, coll, id);
        const snap = await getDoc(ref);
        const data = snap.exists() ? { id: snap.id, ...snap.data() } : null;
        memCache.set(key, { ts: Date.now(), data });
        gravarSession(key, data);
        inflight.delete(key);
        return data;
    })();
    inflight.set(key, promise);
    return promise;
}

export function invalidarCache(nome) {
    if (nome) {
        memCache.delete(`col:${nome}`);
        try { sessionStorage.removeItem(`col:${nome}`); } catch {}
    } else {
        memCache.clear();
        try { sessionStorage.clear(); } catch {}
    }
}
