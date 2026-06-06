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
import { doc, setDoc, getDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

let telaAtiva = 'login'; 
let cadastroEmAndamento = false;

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
    
    const login = document.getElementById('tela-login');
    const cadastro = document.getElementById('tela-cadastro');
    const logado = document.getElementById('tela-logado');

    // Forçamos todas as telas a sumirem primeiro
    login.style.setProperty('display', 'none', 'important');
    cadastro.style.setProperty('display', 'none', 'important');
    logado.style.setProperty('display', 'none', 'important');

    // Mostramos como Flexbox apenas a tela que o usuário precisa ver
    if (tela === 'login') login.style.setProperty('display', 'flex', 'important');
    if (tela === 'cadastro') cadastro.style.setProperty('display', 'flex', 'important');
    if (tela === 'logado') logado.style.setProperty('display', 'flex', 'important');

    ['erro-login', 'erro-cadastro'].forEach(id => showErro(id, ''));
}

async function preencherPerfilLogado(user) {
    // 1. Mostra a tela IMEDIATAMENTE com os dados básicos de login (zero delay)
    document.getElementById('perfil-email').textContent = user.email;
    document.getElementById('perfil-apelido').textContent = "Carregando...";
    document.getElementById('perfil-inicial').textContent = user.email.charAt(0).toUpperCase();
    mostrarTela('logado');

    // 2. Busca o apelido e pontos no banco de dados em segundo plano
    try {
        const snap = await getDoc(doc(db, "usuarios", user.uid));
        
        if (snap.exists()) {
            const dados = snap.data();
            document.getElementById('perfil-apelido').textContent = dados.apelido;
            document.getElementById('perfil-inicial').textContent = dados.apelido.charAt(0).toUpperCase();
            
            // Atualiza o card de pontos dinamicamente
            const elPontos = document.querySelector('.pontos-valor');
            if (elPontos) elPontos.textContent = dados.pontos || 0;
            
        } else {
            // Se falhar, usa a parte antes do @ do e-mail como apelido
            document.getElementById('perfil-apelido').textContent = user.email.split('@')[0];
        }
    } catch (e) {
        document.getElementById('perfil-apelido').textContent = user.email.split('@')[0];
    }
}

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
            apelido,
            email,
            pontos: 0,
            criadoEm: new Date().toISOString()
        });

        document.getElementById('perfil-apelido').textContent = apelido;
        document.getElementById('perfil-inicial').textContent = apelido.charAt(0).toUpperCase();
        document.getElementById('perfil-email').textContent = email;
        
        mostrarTela('logado');

    } catch (e) {
        showErro('erro-cadastro', traduzirErro(e.code));
    } finally {
        setLoading('btn-cadastro', false);
        cadastroEmAndamento = false;
        
        document.getElementById('cadastro-senha').value = '';
        document.getElementById('cadastro-confirma').value = '';
    }
}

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
}

window.fazerLogout = async function () {
    await signOut(auth);
}

window.excluirConta = async function () {
    const modal = document.getElementById('modal-excluir');
    modal.style.display = 'flex';
}

window.cancelarExclusao = function () {
    document.getElementById('modal-excluir').style.display = 'none';
    showErro('erro-excluir', '');
    document.getElementById('excluir-senha').value = '';
}

window.confirmarExclusao = async function () {
    const senha = document.getElementById('excluir-senha').value;
    if (!senha) return showErro('erro-excluir', 'Digite sua senha para confirmar.');
    setLoading('btn-confirmar-excluir', true);

    try {
        const user = auth.currentUser;
        const credential = EmailAuthProvider.credential(user.email, senha);
        await reauthenticateWithCredential(user, credential);
        await deleteDoc(doc(db, "usuarios", user.uid));
        await deleteUser(user);
        document.getElementById('modal-excluir').style.display = 'none';
    } catch (e) {
        showErro('erro-excluir', traduzirErro(e.code));
        setLoading('btn-confirmar-excluir', false);
    }
}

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
    };
    return erros[code] || 'Ocorreu um erro. Tente novamente.';
}

window.onload = function () {
    onAuthStateChanged(auth, user => {
        if (user) {
            if (!cadastroEmAndamento) {
                preencherPerfilLogado(user);
            }
        } else {
            mostrarTela('login');
        }
    });
}

window.irParaCadastro = () => mostrarTela('cadastro');
window.irParaLogin    = () => mostrarTela('login');