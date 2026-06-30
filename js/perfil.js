import { auth, db } from "./firebase.js";
import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut,
    deleteUser,
    onAuthStateChanged,
    EmailAuthProvider,
    reauthenticateWithCredential
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { doc, setDoc, getDoc, updateDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import { invalidarCache } from "./cache.js";

// Paleta de cores disponíveis para o card no ranking
export const CORES_CARD = [
    { id: 'azul',    nome: 'Azul',    cor: '#3b82f6' },
    { id: 'verde',   nome: 'Verde',   cor: '#10b981' },
    { id: 'roxo',    nome: 'Roxo',    cor: '#8b5cf6' },
    { id: 'rosa',    nome: 'Rosa',    cor: '#ec4899' },
    { id: 'laranja', nome: 'Laranja', cor: '#f97316' },
    { id: 'amarelo', nome: 'Amarelo', cor: '#eab308' },
    { id: 'vermelho',nome: 'Vermelho',cor: '#ef4444' },
    { id: 'ciano',   nome: 'Ciano',   cor: '#06b6d4' },
    { id: 'esmeralda',nome: 'Esmeralda', cor: '#059669' },
    { id: 'indigo',  nome: 'Índigo',  cor: '#6366f1' }
];

let telaAtiva = 'login';
let cadastroEmAndamento = false;
let perfilAtual = null;

function showErro(id, msg) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = msg;
    el.style.display = msg ? 'block' : 'none';
}

function setLoading(btnId, loading) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    btn.disabled = loading;
    btn.dataset.original = btn.dataset.original || btn.textContent;
    btn.textContent = loading ? 'Aguarde...' : btn.dataset.original;
}

function mostrarTela(tela) {
    telaAtiva = tela;
    ['tela-login','tela-cadastro','tela-logado'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.setProperty('display', 'none', 'important');
    });
    const alvo = document.getElementById(`tela-${tela}`);
    if (alvo) alvo.style.setProperty('display', 'flex', 'important');
    ['erro-login', 'erro-cadastro'].forEach(id => showErro(id, ''));
}

function aplicarAvatar(elInicial, dados) {
    if (!elInicial) return;
    const apelido = dados.apelido || '?';
    if (dados.foto) {
        elInicial.innerHTML = `<img src="${dados.foto}" alt="${apelido}" style="width:100%; height:100%; object-fit:cover; border-radius:50%;">`;
    } else {
        elInicial.textContent = apelido.charAt(0).toUpperCase();
    }
}

function renderizarCores(corSelecionada) {
    const grid = document.getElementById('cor-grid');
    if (!grid) return;
    grid.innerHTML = CORES_CARD.map(c => `
        <button type="button" class="cor-opcao ${c.id === corSelecionada ? 'sel' : ''}"
                style="--c: ${c.cor};"
                onclick="escolherCor('${c.id}')"
                aria-label="${c.nome}">
            <span class="cor-bola"></span>
            <span class="cor-nome">${c.nome}</span>
        </button>
    `).join('');
}

async function preencherPerfilLogado(user) {
    document.getElementById('perfil-email').textContent = user.email;
    document.getElementById('perfil-apelido').textContent = "Carregando...";
    const elInicial = document.getElementById('perfil-inicial');
    elInicial.textContent = user.email.charAt(0).toUpperCase();
    mostrarTela('logado');

    try {
        const snap = await getDoc(doc(db, "usuarios", user.uid));
        if (snap.exists()) {
            const dados = snap.data();
            perfilAtual = dados;
            const apelido = dados.apelido || user.email.split('@')[0];
            document.getElementById('perfil-apelido').textContent = apelido;
            aplicarAvatar(elInicial, dados);

            const elPontos = document.querySelector('.pontos-valor');
            if (elPontos) elPontos.textContent = dados.pontos || 0;

            const elEditarApelido = document.getElementById('editar-apelido');
            if (elEditarApelido) elEditarApelido.value = apelido;

            renderizarCores(dados.corCard || 'azul');
        } else {
            const apelido = user.email.split('@')[0];
            document.getElementById('perfil-apelido').textContent = apelido;
            const elEditarApelido = document.getElementById('editar-apelido');
            if (elEditarApelido) elEditarApelido.value = apelido;
            renderizarCores('azul');
        }
    } catch (e) {
        console.error("Erro ao carregar perfil:", e);
        const apelido = user.email.split('@')[0];
        document.getElementById('perfil-apelido').textContent = apelido;
        renderizarCores('azul');
    }
}

// ============ APELIDO ============
window.salvarApelido = async function () {
    const user = auth.currentUser;
    if (!user) return;
    const input = document.getElementById('editar-apelido');
    const btn = document.getElementById('btn-salvar-apelido');
    const novo = input.value.trim();
    if (!novo) return alert("O apelido não pode ficar vazio.");
    if (novo.length > 20) return alert("Apelido muito longo (máx 20 caracteres).");

    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = '...';

    try {
        await updateDoc(doc(db, "usuarios", user.uid), { apelido: novo });
        invalidarCache("usuarios");
        try { sessionStorage.removeItem('header:user'); } catch {}
        document.getElementById('perfil-apelido').textContent = novo;
        const elInicial = document.getElementById('perfil-inicial');
        if (perfilAtual && !perfilAtual.foto) aplicarAvatar(elInicial, { apelido: novo });
        if (perfilAtual) perfilAtual.apelido = novo;
        btn.textContent = '✓';
        setTimeout(() => { btn.textContent = original; btn.disabled = false; }, 1500);
    } catch (e) {
        console.error(e);
        btn.textContent = 'Erro';
        setTimeout(() => { btn.textContent = original; btn.disabled = false; }, 1500);
    }
};

// ============ FOTO ============
window.trocarFoto = async function (event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return alert("Selecione uma imagem.");
    if (file.size > 4 * 1024 * 1024) return alert("Imagem muito grande (máx 4MB).");

    const user = auth.currentUser;
    if (!user) return;

    try {
        const dataUrl = await redimensionarImagem(file, 256);
        const elInicial = document.getElementById('perfil-inicial');
        elInicial.innerHTML = `<img src="${dataUrl}" alt="foto" style="width:100%; height:100%; object-fit:cover; border-radius:50%;">`;
        await updateDoc(doc(db, "usuarios", user.uid), { foto: dataUrl });
        invalidarCache("usuarios");
        try { sessionStorage.removeItem('header:user'); } catch {}
        if (perfilAtual) perfilAtual.foto = dataUrl;
    } catch (e) {
        console.error("Erro ao salvar foto:", e);
        alert("Não foi possível salvar a foto. Tente uma imagem menor.");
    } finally {
        event.target.value = '';
    }
};

function redimensionarImagem(file, tamanho) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = e => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const min = Math.min(img.width, img.height);
                const sx = (img.width - min) / 2;
                const sy = (img.height - min) / 2;
                canvas.width = tamanho;
                canvas.height = tamanho;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, sx, sy, min, min, 0, 0, tamanho, tamanho);
                resolve(canvas.toDataURL('image/jpeg', 0.82));
            };
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// ============ COR DO CARD ============
window.escolherCor = async function (corId) {
    const user = auth.currentUser;
    if (!user) return;
    document.querySelectorAll('.cor-opcao').forEach(el => el.classList.remove('sel'));
    const alvo = document.querySelector(`.cor-opcao[onclick*="${corId}"]`);
    if (alvo) alvo.classList.add('sel');

    try {
        await updateDoc(doc(db, "usuarios", user.uid), { corCard: corId });
        invalidarCache("usuarios");
        if (perfilAtual) perfilAtual.corCard = corId;
    } catch (e) {
        console.error("Erro ao salvar cor:", e);
    }
};

// ============ AUTH ============
window.fazerCadastro = async function () {
    const apelido = document.getElementById('cadastro-apelido').value.trim();
    const email   = document.getElementById('cadastro-email').value.trim();
    const senha   = document.getElementById('cadastro-senha').value;
    const confirma = document.getElementById('cadastro-confirma').value;
    showErro('erro-cadastro', '');

    if (!apelido) return showErro('erro-cadastro', 'Escolha um apelido.');
    if (!email)   return showErro('erro-cadastro', 'Informe seu e-mail.');
    if (senha.length < 6) return showErro('erro-cadastro', 'Senha precisa ter ao menos 6 caracteres.');
    if (senha !== confirma) return showErro('erro-cadastro', 'As senhas não coincidem.');

    setLoading('btn-cadastro', true);
    cadastroEmAndamento = true;

    try {
        const cred = await createUserWithEmailAndPassword(auth, email, senha);
        await setDoc(doc(db, "usuarios", cred.user.uid), {
            apelido, email, pontos: 0, corCard: 'azul', criadoEm: new Date().toISOString()
        });
        invalidarCache("usuarios");
        preencherPerfilLogado(cred.user);
    } catch (e) {
        showErro('erro-cadastro', traduzirErro(e.code));
    } finally {
        setLoading('btn-cadastro', false);
        cadastroEmAndamento = false;
        document.getElementById('cadastro-senha').value = '';
        document.getElementById('cadastro-confirma').value = '';
    }
};

window.fazerLogin = async function () {
    const email = document.getElementById('login-email').value.trim();
    const senha = document.getElementById('login-senha').value;
    showErro('erro-login', '');
    if (!email || !senha) return showErro('erro-login', 'Preencha e-mail e senha.');
    setLoading('btn-login', true);
    try {
        await signInWithEmailAndPassword(auth, email, senha);
        document.getElementById('login-email').value = '';
        document.getElementById('login-senha').value = '';
    } catch (e) {
        showErro('erro-login', traduzirErro(e.code));
    } finally {
        setLoading('btn-login', false);
    }
};

window.fazerLogout = async function () {
    try { sessionStorage.removeItem('header:user'); } catch {}
    invalidarCache();
    await signOut(auth);
};

window.excluirConta = function () {
    document.getElementById('modal-excluir').style.display = 'flex';
};

window.cancelarExclusao = function () {
    document.getElementById('modal-excluir').style.display = 'none';
    showErro('erro-excluir', '');
    document.getElementById('excluir-senha').value = '';
};

window.confirmarExclusao = async function () {
    const senha = document.getElementById('excluir-senha').value;
    if (!senha) return showErro('erro-excluir', 'Digite sua senha para confirmar.');
    setLoading('btn-confirmar-excluir', true);
    showErro('erro-excluir', '');

    try {
        const user = auth.currentUser;
        if (!user) throw new Error("Usuário não autenticado");
        const credential = EmailAuthProvider.credential(user.email, senha);
        await reauthenticateWithCredential(user, credential);

        // 1. Apaga doc do Firestore PRIMEIRO (enquanto ainda autenticado)
        try { await deleteDoc(doc(db, "usuarios", user.uid)); } catch (e) { console.warn("Falha ao apagar doc:", e); }

        // 2. Limpa cache e storage local
        invalidarCache();
        try { sessionStorage.clear(); } catch {}
        try { localStorage.removeItem('tema'); } catch {}

        // 3. Apaga conta de auth (vai disparar onAuthStateChanged -> mostrarTela('login'))
        await deleteUser(user);

        document.getElementById('modal-excluir').style.display = 'none';
        document.getElementById('excluir-senha').value = '';
        setLoading('btn-confirmar-excluir', false);
    } catch (e) {
        console.error("Erro ao excluir conta:", e);
        showErro('erro-excluir', traduzirErro(e.code) || 'Não foi possível excluir a conta.');
        setLoading('btn-confirmar-excluir', false);
    }
};

function traduzirErro(code) {
    const erros = {
        'auth/email-already-in-use':   'Este e-mail já está em uso.',
        'auth/invalid-email':          'E-mail inválido.',
        'auth/weak-password':          'Senha muito fraca.',
        'auth/user-not-found':         'Usuário não encontrado.',
        'auth/wrong-password':         'Senha incorreta.',
        'auth/invalid-credential':     'E-mail ou senha incorretos.',
        'auth/too-many-requests':      'Muitas tentativas. Tente mais tarde.',
        'auth/network-request-failed': 'Erro de conexão. Verifique a sua internet.',
        'auth/requires-recent-login':  'Faça login novamente para concluir.'
    };
    return erros[code] || '';
}

window.onload = function () {
    onAuthStateChanged(auth, user => {
        if (user) {
            if (!cadastroEmAndamento) preencherPerfilLogado(user);
        } else {
            perfilAtual = null;
            mostrarTela('login');
        }
    });
};

window.irParaCadastro = () => mostrarTela('cadastro');
window.irParaLogin    = () => mostrarTela('login');
