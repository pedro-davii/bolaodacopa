import { auth, db } from "./firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

export function iniciarAuthUI() {
    onAuthStateChanged(auth, async (user) => {
        const elApelido = document.getElementById('header-apelido');
        const elPontos  = document.getElementById('header-pontos');

        if (!user) {
            if (elApelido) elApelido.textContent = 'Visitante';
            if (elPontos)  elPontos.textContent  = '— pts';
            return;
        }

        try {
            const snap = await getDoc(doc(db, "usuarios", user.uid));
            const dados = snap.exists() ? snap.data() : {};
            const apelido = dados.apelido || user.email;
            const pontos  = dados.pontos  ?? 0;

            if (elApelido) elApelido.textContent = apelido;
            if (elPontos)  elPontos.textContent  = `${pontos} pts`;
        } catch (e) {
            console.error("Erro ao carregar perfil no header:", e);
        }
    });
}