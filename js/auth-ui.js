import { auth } from "./firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { getDocCached } from "./cache.js";

const HEADER_KEY = 'header:user';

function aplicarHeader(apelido, pontos) {
    const elApelido = document.getElementById('header-apelido');
    const elPontos  = document.getElementById('header-pontos');
    if (elApelido && apelido != null) elApelido.textContent = apelido;
    if (elPontos && pontos != null)   elPontos.textContent  = `${pontos} pts`;
}

function lerHeaderCache() {
    try {
        const raw = sessionStorage.getItem(HEADER_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch { return null; }
}

function gravarHeaderCache(apelido, pontos) {
    try { sessionStorage.setItem(HEADER_KEY, JSON.stringify({ apelido, pontos })); } catch {}
}

// Aplica imediatamente o cache da sessão (evita flash de "Visitante" entre páginas)
const cacheInicial = lerHeaderCache();
if (cacheInicial) {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded',
            () => aplicarHeader(cacheInicial.apelido, cacheInicial.pontos), { once: true });
    } else {
        aplicarHeader(cacheInicial.apelido, cacheInicial.pontos);
    }
}

export function iniciarAuthUI() {
    onAuthStateChanged(auth, async (user) => {
        if (!user) {
            // Só mostra "Visitante" se não havia sessão prévia
            if (!lerHeaderCache()) aplicarHeader('Visitante', '—');
            else {
                try { sessionStorage.removeItem(HEADER_KEY); } catch {}
                aplicarHeader('Visitante', '—');
            }
            return;
        }

        try {
            const dados = (await getDocCached("usuarios", user.uid)) || {};
            const apelido = dados.apelido || user.email;
            const pontos  = dados.pontos  ?? 0;
            aplicarHeader(apelido, pontos);
            gravarHeaderCache(apelido, pontos);
        } catch (e) {
            console.error("Erro ao carregar perfil no header:", e);
        }
    });
}