import { iniciarAuthUI } from "./auth-ui.js";
import { db, auth } from "./firebase.js";
import { collection, getDocs, query, doc, setDoc, where, serverTimestamp, onSnapshot } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { sincronizarTempoServer, obterDataReal } from "./tempo.js";
import { getCollectionCached, invalidarCache } from "./cache.js";
import { skExtrasGrid } from "./skeletons.js";
import { renderizarBannerPermissao, agendarLembretesJogos } from "./notificacoes.js";

const skeletonHTML = `
    <div class="jogo-card skeleton-card">
        <div class="card-header" style="justify-content: center;">
            <div class="skeleton skeleton-text" style="width: 150px; height: 14px; margin: 0;"></div>
        </div>
        <div class="card-body">
            <div class="time-col">
                <div class="skeleton skeleton-avatar" style="width: 56px; height: 56px;"></div>
                <div class="skeleton skeleton-text" style="width: 70px; height: 12px; margin: 0;"></div>
            </div>
            <div class="placar-area">
                <div class="skeleton skeleton-input" style="width: 56px; height: 56px;"></div>
                <span class="vs" style="color: transparent;">x</span>
                <div class="skeleton skeleton-input" style="width: 56px; height: 56px;"></div>
            </div>
            <div class="time-col">
                <div class="skeleton skeleton-avatar" style="width: 56px; height: 56px;"></div>
                <div class="skeleton skeleton-text" style="width: 70px; height: 12px; margin: 0;"></div>
            </div>
        </div>
        <div class="skeleton skeleton-btn" style="height: 48px; border-radius: 12px; margin-top: 0;"></div>
        <div class="skeleton skeleton-btn" style="height: 46px; border-radius: 12px; margin-top: 8px; background: transparent; border: 1px solid var(--border);"></div>
    </div>
`;

function verificarBloqueio(dataIso, horario) {
    if (!dataIso || !horario) return false;
    
    const agora = obterDataReal();
    
    // Força a extração da data e hora no fuso horário exato de Brasília
    const formatter = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false
    });
    
    const parts = formatter.formatToParts(agora);
    let ano, mes, dia, hora, minuto;
    
    parts.forEach(p => {
        if(p.type === 'year') ano = p.value;
        if(p.type === 'month') mes = p.value;
        if(p.type === 'day') dia = p.value;
        if(p.type === 'hour') hora = p.value === '24' ? '00' : p.value;
        if(p.type === 'minute') minuto = p.value;
    });

    const dataHoje = `${ano}-${mes}-${dia}`;
    const horaAtual = `${hora}:${minuto}`;
    
    if (dataIso < dataHoje) return true;
    if (dataIso === dataHoje && horaAtual >= horario) return true;
    return false;
}

function getDataHojeISO() {
    const agora = obterDataReal();
    const fmt = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric', month: '2-digit', day: '2-digit',
    });
    const p = {};
    fmt.formatToParts(agora).forEach(x => { p[x.type] = x.value; });
    return `${p.year}-${p.month}-${p.day}`;
}

let unsubJogos = null;
let unsubPalpites = null;
let unsubAuth = null;
let estadoJogos = [];
let estadoPalpites = {};
const animandoSalvar = new Set();
let renderPendente = false;

function valorPlacarInput(jogoId, lado, palpite) {
    const input = document.getElementById(`input-${jogoId}-${lado}`);
    if (input && document.activeElement === input) return input.value;
    if (palpite) {
        const v = lado === 'A' ? palpite.placarA : palpite.placarB;
        if (v != null) return v;
    }
    if (input && input.value !== '') return input.value;
    return '';
}

function textoBotaoSalvar(jogo, palpite) {
    const bloqueado = verificarBloqueio(jogo.dataIso, jogo.horario) || jogo.encerrado;
    if (jogo.encerrado && palpite) return 'JOGO ENCERRADO';
    if (bloqueado) return 'TEMPO ESGOTADO';
    return palpite ? 'EDITAR PALPITE' : 'SALVAR PALPITE';
}

function syncPalpitesUI() {
    estadoJogos.forEach(jogo => {
        if (animandoSalvar.has(jogo.id)) return;
        const palpite = estadoPalpites[jogo.id];
        const inputA = document.getElementById(`input-${jogo.id}-A`);
        const inputB = document.getElementById(`input-${jogo.id}-B`);
        const btn = document.getElementById(`btn-${jogo.id}`);
        if (!inputA || !inputB) return;

        if (palpite) {
            if (document.activeElement !== inputA) inputA.value = palpite.placarA ?? '';
            if (document.activeElement !== inputB) inputB.value = palpite.placarB ?? '';
        }
        if (btn && !btn.classList.contains('sucesso')) {
            btn.textContent = textoBotaoSalvar(jogo, palpite);
        }
    });
}

function onJogosChange() {
    if (animandoSalvar.size > 0) {
        renderPendente = true;
        return;
    }
    renderJogos();
}

function onPalpitesChange() {
    if (!estadoJogos.length) return;
    const temCards = !!document.querySelector('#container-jogos .jogo-card:not(.skeleton-card)');
    if (temCards) syncPalpitesUI();
    else if (!animandoSalvar.size) renderJogos();
}

function inscreverPalpites(user) {
    if (unsubPalpites) { unsubPalpites(); unsubPalpites = null; }
    if (!user) {
        estadoPalpites = {};
        if (estadoJogos.length) onPalpitesChange();
        return;
    }
    const qP = query(collection(db, "palpites"), where("userId", "==", user.uid));
    unsubPalpites = onSnapshot(qP, snap => {
        const m = {};
        snap.forEach(d => { const data = d.data(); m[data.jogoId] = data; });
        estadoPalpites = m;
        onPalpitesChange();
    }, e => console.warn("Listener palpites:", e));
}

function inscreverJogos() {
    if (!db) return;
    const dataHoje = getDataHojeISO();

    if (unsubJogos) { unsubJogos(); unsubJogos = null; }

    const qJogos = query(collection(db, "jogos"), where("dataIso", "==", dataHoje));
    unsubJogos = onSnapshot(qJogos, snap => {
        const jogos = [];
        snap.forEach(d => jogos.push({ id: d.id, ...d.data() }));
        jogos.sort((a, b) => (a.horario > b.horario) ? 1 : -1);
        estadoJogos = jogos;
        onJogosChange();
    }, e => console.warn("Listener jogos:", e));
}

function iniciarListenersHome() {
    inscreverJogos();
    inscreverPalpites(auth?.currentUser || null);
}

let renderizouUmaVez = false;

function renderJogos() {
    const container = document.getElementById('container-jogos');
    if (!container) return;
    const jogos = estadoJogos;
    const palpitesUsuario = estadoPalpites;

    if (jogos.length === 0) {
        container.innerHTML = `
            <div class="empty-state fade-in">
                <div class="empty-state-ill">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="12" cy="12" r="10"/>
                        <path d="m12 2 2.5 5 5.5.8-4 3.9.9 5.5L12 14.7 7.1 17.2 8 11.7 4 7.8 9.5 7Z"/>
                    </svg>
                </div>
                <h3 class="empty-state-title">Nenhum jogo hoje</h3>
                <p class="empty-state-desc">Aproveita pra ver os palpites da galera e revisar a estratégia. Toca em <strong style="color:var(--text)">Jogos</strong> pra explorar todas as partidas.</p>
            </div>`;
        renderizouUmaVez = true;
        return;
    }

    if (!renderizouUmaVez) {
        agendarLembretesJogos(jogos);
        renderizouUmaVez = true;
    }

    container.innerHTML = '';
    jogos.forEach((jogo, index) => {
        const card = document.createElement('div');
        const palpiteExistente = palpitesUsuario[jogo.id];
        const valA = valorPlacarInput(jogo.id, 'A', palpiteExistente);
        const valB = valorPlacarInput(jogo.id, 'B', palpiteExistente);

        let bloqueado = verificarBloqueio(jogo.dataIso, jogo.horario);
        if (jogo.encerrado) bloqueado = true;

        let cardClass = 'jogo-card fade-in';
        let headerHtml;
        if (jogo.aoVivo) {
            cardClass += ' ao-vivo';
            const pa = jogo.placarRealA ?? 0;
            const pb = jogo.placarRealB ?? 0;
            headerHtml = `<span class="live-dot"></span> AO VIVO • ${pa} × ${pb}`;
        } else {
            headerHtml = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg> Hoje • ${jogo.horario}`;
        }
        let btnText = textoBotaoSalvar(jogo, palpiteExistente);

        if (jogo.encerrado && palpiteExistente) {
            btnText = "JOGO ENCERRADO";
            const pts = palpiteExistente.pontosObtidos;
            
            if (pts === 3) {
                cardClass += ' acerto-total';
                headerHtml = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg> CRAVOU (+3 PTS)`;
            } else if (pts === 1) {
                cardClass += ' acerto-parcial';
                headerHtml = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg> ACERTOU PARCIALMENTE (+1 PT)`;
            } else {
                cardClass += ' erro-total';
                headerHtml = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg> ERROU TOTALMENTE (0 PTS)`;
            }
        } else if (jogo.encerrado) {
            btnText = "JOGO ENCERRADO";
            headerHtml = `FINALIZADO (Placar real: ${jogo.placarRealA} x ${jogo.placarRealB})`;
        }
        
        card.className = cardClass;
        card.style.animationDelay = `${index * 0.05}s`; 
        
        const disableAttr = bloqueado ? 'disabled' : '';
        const btnStyle = bloqueado ? 'background: var(--surface2); color: var(--muted); box-shadow: none; cursor: not-allowed;' : '';
        const opacityStyle = (bloqueado && !jogo.encerrado) ? 'opacity: 0.6;' : '';
        
        const btnPalpitesDisable = !bloqueado ? 'disabled' : '';
        const btnPalpitesStyle = !bloqueado 
            ? 'display: flex; align-items: center; justify-content: center; width: 100%; margin-top: 8px; padding: 12px; border-radius: 12px; background: var(--surface2); border: 1px dashed var(--border); color: var(--muted); cursor: not-allowed; font-weight: bold; font-size: 0.85rem;'
            : 'display: flex; align-items: center; justify-content: center; width: 100%; margin-top: 8px; padding: 12px; border-radius: 12px; background: transparent; border: 1px solid var(--border); color: var(--text); cursor: pointer; font-weight: bold; transition: 0.2s; font-size: 0.85rem;';
            
        const iconLock = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 6px;"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>`;
        const iconChart = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 6px;"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>`;
        
        const btnPalpitesText = !bloqueado ? `${iconLock} Palpites (Liberados no apito inicial)` : `${iconChart} Ver Palpites`;

        card.innerHTML = `
            <div class="card-header" style="justify-content: center;">
                <span class="hora-tag">
                    ${headerHtml}
                </span>
            </div>
            <div class="card-body" style="${opacityStyle}">
                <div class="time-col">
                    <img class="bandeira" src="${jogo.bandeiraA}" alt="${jogo.timeA}">
                    <span class="time-nome">${jogo.timeA}</span>
                </div>
                <div class="placar-area">
                    <input type="number" id="input-${jogo.id}-A" min="0" class="placar-input" placeholder="0" value="${valA}" ${disableAttr}>
                    <span class="vs">×</span>
                    <input type="number" id="input-${jogo.id}-B" min="0" class="placar-input" placeholder="0" value="${valB}" ${disableAttr}>
                </div>
                <div class="time-col">
                    <img class="bandeira" src="${jogo.bandeiraB}" alt="${jogo.timeB}">
                    <span class="time-nome">${jogo.timeB}</span>
                </div>
            </div>
            <button class="btn-salvar" id="btn-${jogo.id}" onclick="salvarPalpite('${jogo.id}', '${jogo.dataIso}', '${jogo.horario}')" ${disableAttr} style="${btnStyle}">
                ${btnText}
            </button>
            <button class="btn-ghost btn-palpites" onclick="verEstatisticas('${jogo.id}', '${jogo.timeA}', '${jogo.timeB}')" ${btnPalpitesDisable} style="${btnPalpitesStyle}">
                ${btnPalpitesText}
            </button>
            <div id="stats-${jogo.id}" style="display: none; margin-top: 12px; padding: 16px; background: var(--surface2); border-radius: 12px; font-size: 0.9rem; border: 1px solid var(--border);"></div>
        `;
        container.appendChild(card);
    });
}

window.carregarJogos = function () {
    const container = document.getElementById('container-jogos');
    if (!container) return;
    if (!estadoJogos.length) container.innerHTML = skeletonHTML.repeat(2);
    iniciarListenersHome();
};

function mostrarAnimacaoSucesso(btn, idJogo) {
    animandoSalvar.add(idJogo);
    btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 6px;"><polyline points="20 6 9 17 4 12"></polyline></svg> SALVO!`;
    btn.classList.add('sucesso');
    btn.disabled = true;

    setTimeout(() => {
        animandoSalvar.delete(idJogo);
        btn.classList.remove('sucesso');
        btn.disabled = false;
        btn.textContent = 'EDITAR PALPITE';
        if (renderPendente) {
            renderPendente = false;
            renderJogos();
        }
    }, 2000);
}

window.salvarPalpite = async function(idJogo, dataIso, horario) { 
    const inputA = document.getElementById(`input-${idJogo}-A`); 
    const inputB = document.getElementById(`input-${idJogo}-B`); 
    
    if (!inputA.value || !inputB.value || isNaN(inputA.value) || isNaN(inputB.value)) { 
        return alert("Preencha ambos os placares com números válidos."); 
    } 

    // RE-CONFERE O BLOQUEIO NO MOMENTO DE SALVAR (não confiar só no estado da tela).
    // Impede que alguém chame salvarPalpite() direto pelo console do navegador
    // para contornar os inputs/botões desabilitados.
    if (verificarBloqueio(dataIso, horario)) {
        alert("Não é mais possível salvar: o jogo já começou ou o tempo esgotou.");
        carregarJogos();
        return;
    }

    const btn = document.getElementById(`btn-${idJogo}`); 
    const originalText = btn.textContent; 
    btn.innerHTML = `<svg class="spinner" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:8px;"><circle cx="12" cy="12" r="10" stroke-opacity="0.2"/><path d="M12 2a10 10 0 0 1 10 10" stroke-linecap="round"/></svg> Salvando...`; 
    btn.disabled = true; 
    
    try { 
        const user = auth.currentUser; 
        if (!user) throw new Error("Usuário não autenticado"); 
        
        const palpiteRef = doc(db, "palpites", `${user.uid}_${idJogo}`); 
        
        const placarA = parseInt(inputA.value, 10);
        const placarB = parseInt(inputB.value, 10);

        await setDoc(palpiteRef, { 
            userId: user.uid, 
            jogoId: idJogo, 
            placarA,
            placarB,
            atualizadoEm: serverTimestamp() 
        }, { merge: true }); 
        
        invalidarCache("palpites");
        estadoPalpites[idJogo] = { userId: user.uid, jogoId: idJogo, placarA, placarB };
        inputA.value = placarA;
        inputB.value = placarB;
        mostrarAnimacaoSucesso(btn, idJogo);

    } catch (error) { 
        console.error("Erro ao salvar:", error); 
        if (error.code === 'permission-denied') {
            alert("Não é mais possível alterar o palpite. O jogo já começou ou os dados são inválidos.");
        } else {
            alert("Erro ao salvar palpite. Tente novamente."); 
        }
        btn.textContent = originalText; 
        btn.disabled = false; 
    } 
}

window.verEstatisticas = async function(idJogo, timeA, timeB) {
    const divStats = document.getElementById(`stats-${idJogo}`);
    
    if (divStats.style.display === 'block') {
        divStats.style.display = 'none';
        return;
    }

    divStats.style.display = 'block';
    divStats.innerHTML = '<div style="text-align: center; color: var(--muted); font-weight: bold;">Calculando estatísticas...</div>';

    try {
        const q = query(collection(db, "palpites"), where("jogoId", "==", idJogo));
        const snap = await getDocs(q);

        let total = 0;
        let vitoriasA = 0;
        let vitoriasB = 0;
        let empates = 0;

        snap.forEach(doc => {
            const p = doc.data();
            total++;
            if (p.placarA > p.placarB) vitoriasA++;
            else if (p.placarB > p.placarA) vitoriasB++;
            else empates++;
        });

        if (total === 0) {
            divStats.innerHTML = '<div style="text-align: center; font-weight: bold; color: var(--muted);">Ninguém palpitou neste jogo ainda!</div>';
            return;
        }

        const percA = Math.round((vitoriasA / total) * 100);
        const percB = Math.round((vitoriasB / total) * 100);
        const percEmp = Math.round((empates / total) * 100);

        divStats.innerHTML = `
            <div style="text-align: center; font-weight: 700; margin-bottom: 16px; color: var(--text);">Baseado em ${total} palpites:</div>
            
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                <span>Vitória: <strong>${timeA}</strong></span>
                <span style="font-weight: bold; color: #10B981;">${percA}%</span>
            </div>
            <div style="width: 100%; background: var(--surface); border-radius: 4px; height: 8px; margin-bottom: 12px; overflow: hidden;">
                <div style="width: ${percA}%; background: #10B981; height: 100%; border-radius: 4px;"></div>
            </div>

            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                <span>Vitória: <strong>${timeB}</strong></span>
                <span style="font-weight: bold; color: #3B82F6;">${percB}%</span>
            </div>
            <div style="width: 100%; background: var(--surface); border-radius: 4px; height: 8px; margin-bottom: 12px; overflow: hidden;">
                <div style="width: ${percB}%; background: #3B82F6; height: 100%; border-radius: 4px;"></div>
            </div>

            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                <span><strong>Empate</strong></span>
                <span style="font-weight: bold; color: var(--muted);">${percEmp}%</span>
            </div>
            <div style="width: 100%; background: var(--surface); border-radius: 4px; height: 8px; overflow: hidden;">
                <div style="width: ${percEmp}%; background: #9CA3AF; height: 100%; border-radius: 4px;"></div>
            </div>
        `;
    } catch (e) {
        console.error("Erro ao puxar estatísticas:", e);
        divStats.innerHTML = '<div style="text-align: center; color: #EF4444; font-weight: bold;">Erro ao carregar os dados.</div>';
    }
};

async function carregarPalpitesExtrasGlobal() {
    const container = document.getElementById('container-extras');
    if (!container) return;
    container.innerHTML = skExtrasGrid(4);

    try {
        const [arrUsers, arrExtras] = await Promise.all([
            getCollectionCached("usuarios"),
            getCollectionCached("palpitesExtras")
        ]);

        const usuarios = {};
        arrUsers.forEach(d => { usuarios[d.id] = d; });

        const extras = arrExtras
            .filter(d => d.campeao || d.artilheiro || d.assistente)
            .map(d => {
                const u = usuarios[d.id] || {};
                return {
                    uid: d.id,
                    apelido: u.apelido || d.userId || 'Desconhecido',
                    foto: u.foto || null,
                    corCard: u.corCard || null,
                    campeao: d.campeao || '',
                    artilheiro: d.artilheiro || '',
                    assistente: d.assistente || ''
                };
            });

        if (extras.length === 0) {
            container.innerHTML = `
                <div class="empty-state fade-in">
                    <div class="empty-state-ill">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/>
                            <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/>
                            <path d="M4 22h16"/>
                            <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/>
                            <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/>
                            <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>
                        </svg>
                    </div>
                    <h3 class="empty-state-title">Ninguém palpitou ainda</h3>
                    <p class="empty-state-desc">Seja o primeiro a chutar campeão, artilheiro e assistente do torneio.</p>
                </div>`;
            return;
        }

        extras.sort((a, b) => a.apelido.localeCompare(b.apelido));

        const svgCup = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>`;
        const svgBoot = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m12 2 2.5 5 5.5.8-4 3.9.9 5.5L12 14.7 7.1 17.2 8 11.7 4 7.8 9.5 7Z"/></svg>`;
        const svgAssist = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13"/><path d="m22 2-7 20-4-9-9-4z"/></svg>`;

        const uidAtual = auth && auth.currentUser ? auth.currentUser.uid : null;

        const cards = extras.map((e, idx) => {
            const inicial = e.apelido.charAt(0).toUpperCase();
            const isMe = uidAtual === e.uid;
            const avContent = e.foto
                ? `<img src="${e.foto}" alt="${e.apelido}" style="width:100%; height:100%; object-fit:cover; border-radius:50%;">`
                : inicial;
            const corAttr = e.corCard ? ` data-cor="${e.corCard}"` : '';
            return `
                <div class="extras-card pop-in ${isMe ? 'is-me' : ''}" style="animation-delay: ${idx * 0.05}s;"${corAttr}>
                    <div class="extras-card-header">
                        <div class="extras-avatar">${avContent}</div>
                        <div class="extras-nome">
                            ${e.apelido}
                            ${isMe ? `<span class="podium-tag-voce" style="margin-left:6px;">VOCÊ</span>` : ''}
                        </div>
                    </div>
                    <div class="extras-row"><span class="extras-row-icon" style="color:#d97706;">${svgCup}</span><div class="extras-row-text"><span class="extras-row-label">Campeão</span><span class="extras-row-value">${e.campeao || '—'}</span></div></div>
                    <div class="extras-row"><span class="extras-row-icon" style="color:#3b82f6;">${svgBoot}</span><div class="extras-row-text"><span class="extras-row-label">Artilheiro</span><span class="extras-row-value">${e.artilheiro || '—'}</span></div></div>
                    <div class="extras-row"><span class="extras-row-icon" style="color:#10b981;">${svgAssist}</span><div class="extras-row-text"><span class="extras-row-label">Assistente</span><span class="extras-row-value">${e.assistente || '—'}</span></div></div>
                </div>
            `;
        }).join('');

        container.innerHTML = `<div class="extras-grid">${cards}</div>`;
    } catch (e) {
        console.error("Erro ao carregar palpites extras globais:", e);
        container.innerHTML = `<div class="empty-state fade-in"><p style="color: var(--danger);">Erro ao carregar palpites extras.</p></div>`;
    }
}

window.onload = async () => {
    await sincronizarTempoServer();
    iniciarAuthUI();
    carregarPalpitesExtrasGlobal();
    carregarJogos();

    if (unsubAuth) unsubAuth();
    let bannerMostrado = false;
    unsubAuth = onAuthStateChanged(auth, (user) => {
        inscreverPalpites(user || null);
        if (user && !bannerMostrado) {
            bannerMostrado = true;
            setTimeout(() => renderizarBannerPermissao(), 1200);
        }
    });
};