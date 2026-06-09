import { auth, db } from "./firebase.js";  
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";  
import { collection, getDocs, query, orderBy } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js"; 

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

let todosUsuarios = {};
let todosJogos = {};
let todosPalpites = [];

// Injeta os esqueletos assim que o HTML carregar, evitando o "delay" inicial da tela em branco
document.addEventListener("DOMContentLoaded", () => {
    const container = document.getElementById('lista-palpites-geral');
    if (container) container.innerHTML = skeletonHTML.repeat(6);
});

onAuthStateChanged(auth, async user => {      
    if (!user) {          
        alert("Você precisa fazer login para ver os palpites da galera!");
        window.location.href = "perfil.html";         
        return;     
    }           
    document.body.style.display = "flex";              
    await carregarDadosPalpites();
});

async function carregarDadosPalpites() {
    const container = document.getElementById('lista-palpites-geral');
    
    try {
        const snapUsers = await getDocs(collection(db, "usuarios"));
        const containerUsers = document.getElementById('lista-filtros-usuarios');
        let usersArray = [];
        
        snapUsers.forEach(d => usersArray.push({ id: d.id, ...d.data() }));
        usersArray.sort((a, b) => (a.apelido || '').localeCompare(b.apelido || ''));
        
        let htmlUsers = '';
        usersArray.forEach(u => {
            todosUsuarios[u.id] = u;
            htmlUsers += `
                <label class="chk-label">
                    <input type="checkbox" class="chk-user" value="${u.id}" checked onchange="filtrarPalpites()" style="width:18px; height:18px; accent-color:var(--primary); cursor:pointer;">
                    <span style="font-size:0.95rem; font-weight:500; color:var(--text);">${u.apelido || 'Usuário Sem Nome'}</span>
                </label>
            `;
        });
        containerUsers.innerHTML = htmlUsers;

        const snapJogos = await getDocs(query(collection(db, "jogos"), orderBy("dataIso", "asc")));
        const containerJogos = document.getElementById('lista-filtros-jogos');
        let jogosAgrupados = {};
        
        snapJogos.forEach(d => {
            const j = d.data();
            const jogoDataHora = j.timestamp ? j.timestamp.toDate() : new Date(`${j.dataIso}T${j.horario}:00-03:00`);
            todosJogos[d.id] = { id: d.id, ...j, dataObjeto: jogoDataHora };
            
            const nomeGrupo = j.grupo ? `Grupo ${j.grupo}` : `Fase: ${j.fase}`;
            if (!jogosAgrupados[nomeGrupo]) jogosAgrupados[nomeGrupo] = [];
            jogosAgrupados[nomeGrupo].push(todosJogos[d.id]);
        });

        let htmlJogos = '';
        for (const [grupo, jogos] of Object.entries(jogosAgrupados)) {
            htmlJogos += `<div style="font-size:0.8rem; font-weight:700; color:var(--muted); margin:12px 0 4px 8px; text-transform:uppercase; letter-spacing:0.05em;">${grupo}</div>`;
            jogos.forEach(j => {
                htmlJogos += `
                    <label class="chk-label">
                        <input type="checkbox" class="chk-jogo" value="${j.id}" checked onchange="filtrarPalpites()" style="width:18px; height:18px; accent-color:var(--primary); cursor:pointer;">
                        <span style="font-size:0.95rem; font-weight:500; color:var(--text); display:flex; flex-direction:column;">
                            ${j.timeA} x ${j.timeB}
                            <span style="font-size:0.75rem; color:var(--muted);">${j.dataIso.split('-').reverse().join('/')} às ${j.horario}</span>
                        </span>
                    </label>
                `;
            });
        }
        containerJogos.innerHTML = htmlJogos;

        const snapPalpites = await getDocs(collection(db, "palpites"));
        snapPalpites.forEach(d => {
            todosPalpites.push({ id: d.id, ...d.data() });
        });

        renderizarGradePalpites();
    } catch (e) {
        console.error("Falha ao processar coleções:", e);
        container.innerHTML = '<div class="empty-state fade-in" style="grid-column: 1/-1;"><p style="color:var(--danger);">Erro crítico ao recuperar dados.</p></div>';
    }
}

window.renderizarGradePalpites = function() {
    const container = document.getElementById('lista-palpites-geral');
    container.innerHTML = '';

    const chkJogos = document.querySelectorAll('.chk-jogo');
    const chkUsers = document.querySelectorAll('.chk-user');
    
    const jogosSelecionados = Array.from(chkJogos).filter(el => el.checked).map(el => el.value);
    const usersSelecionados = Array.from(chkUsers).filter(el => el.checked).map(el => el.value);

    const chkTodosJogos = document.getElementById('chk-todos-jogos');
    if (chkTodosJogos) {
        chkTodosJogos.checked = (jogosSelecionados.length === chkJogos.length && chkJogos.length > 0);
    }
    
    const chkTodosUsers = document.getElementById('chk-todos-users');
    if (chkTodosUsers) {
        chkTodosUsers.checked = (usersSelecionados.length === chkUsers.length && chkUsers.length > 0);
    }

    const lblJogos = document.getElementById('lbl-jogos-sel');
    if (lblJogos && chkJogos.length > 0) {
        lblJogos.textContent = jogosSelecionados.length === chkJogos.length ? 'Todos os Jogos' : `${jogosSelecionados.length} Selecionados`;
    }
    
    const lblUsers = document.getElementById('lbl-users-sel');
    if (lblUsers && chkUsers.length > 0) {
        lblUsers.textContent = usersSelecionados.length === chkUsers.length ? 'Todos os Participantes' : `${usersSelecionados.length} Selecionados`;
    }

    if (jogosSelecionados.length === 0 || usersSelecionados.length === 0) {
        container.innerHTML = '<div class="empty-state fade-in" style="grid-column: 1/-1;"><p>Selecione ao menos um jogo e um participante nos filtros para ver os resultados.</p></div>';
        return;
    }

    const agora = new Date();

    const cravadoresPorJogo = {};
    todosPalpites.forEach(p => {
        if (p.pontosObtidos === 3) {
            if (!cravadoresPorJogo[p.jogoId]) cravadoresPorJogo[p.jogoId] = [];
            cravadoresPorJogo[p.jogoId].push(p.userId);
        }
    });

    const unicosCravadores = new Set();
    Object.entries(cravadoresPorJogo).forEach(([jogoId, userIds]) => {
        if (userIds.length === 1) {
            unicosCravadores.add(`${jogoId}_${userIds[0]}`);
        }
    });

    let palpitesFiltrados = todosPalpites.filter(p => {
        return jogosSelecionados.includes(p.jogoId) && usersSelecionados.includes(p.userId);
    });

    palpitesFiltrados.sort((a, b) => {
        const jogoA = todosJogos[a.jogoId];
        const jogoB = todosJogos[b.jogoId];
        if (!jogoA || !jogoB) return 0;
        return jogoA.dataObjeto - jogoB.dataObjeto;
    });

    if (palpitesFiltrados.length === 0) {
        container.innerHTML = '<div class="empty-state fade-in" style="grid-column: 1/-1;"><p>Nenhum palpite foi feito para essa combinação de filtros.</p></div>';
        return;
    }

    palpitesFiltrados.forEach((p, index) => {
        const jogo = todosJogos[p.jogoId];
        const usuario = todosUsuarios[p.userId];

        if (!jogo || !usuario) return;

        const jogoJaComecou = agora >= jogo.dataObjeto;
        const exibicaoPlacarA = jogoJaComecou ? p.placarA : "?";
        const exibicaoPlacarB = jogoJaComecou ? p.placarB : "?";

        const eUnicoCravador = unicosCravadores.has(`${p.jogoId}_${p.userId}`);
        
        let cardClass = 'jogo-card fade-in';
        let headerStatus = '';

        if (jogo.encerrado && jogoJaComecou) {
            if (p.pontosObtidos === 3) {
                cardClass += ' acerto-total';
                headerStatus = `<span style="color: var(--success); font-weight: bold; font-size: 0.75rem;">+3 PTS</span>`;
            } else if (p.pontosObtidos === 1) {
                cardClass += ' acerto-parcial';
                headerStatus = `<span style="color: #f59e0b; font-weight: bold; font-size: 0.75rem;">+1 PT</span>`;
            } else {
                cardClass += ' erro-total';
                headerStatus = `<span style="color: var(--danger); font-weight: bold; font-size: 0.75rem;">0 PTS</span>`;
            }
        } else if (jogoJaComecou && !jogo.encerrado) {
            headerStatus = `<span style="color: var(--accent); font-weight: bold; font-size: 0.75rem;">EM ANDAMENTO</span>`;
        }

        if (eUnicoCravador) {
            cardClass = 'jogo-card unico-cravador fade-in';
            headerStatus = `<span style="color: #b45309; font-weight: bold; font-size: 0.75rem; display:flex; align-items:center; gap:4px;">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="#b45309"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                ÚNICO CRAVADOR
            </span>`;
        }

        const card = document.createElement('div');
        card.className = cardClass;
        card.style.animationDelay = `${index * 0.05}s`; 

        let bgPlacar = 'var(--surface2)';
        if (jogoJaComecou) {
            if (eUnicoCravador) bgPlacar = 'rgba(251,191,36,0.15)';
            else bgPlacar = '#fff';
        }

        card.innerHTML = `
            <div class="card-header" style="justify-content: space-between; border-bottom: 1px solid ${eUnicoCravador ? 'rgba(251,191,36,0.4)' : 'var(--border)'}; padding-bottom: 12px; margin-bottom: 4px;">
                <div style="display: flex; align-items: center; gap: 8px;">
                    <div class="perfil-avatar-grande" style="width: 28px; height: 28px; font-size: 0.85rem; margin: 0; display: flex; align-items: center; justify-content: center; background: ${eUnicoCravador ? 'rgba(251,191,36,0.2)' : 'var(--surface2)'}; color: ${eUnicoCravador ? '#b45309' : 'var(--text)'};">
                        ${usuario.apelido ? usuario.apelido.charAt(0).toUpperCase() : '?'}
                    </div>
                    <span style="font-weight: 700; color: var(--text); font-size: 0.95rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 130px;">
                        ${usuario.apelido || 'Usuário'}
                    </span>
                </div>
                <span class="hora-tag" style="display: flex; align-items: center; gap: 6px;">
                    ${jogo.grupo ? 'Grupo ' + jogo.grupo : 'Fase Final'} 
                    ${headerStatus ? `• ${headerStatus}` : ''}
                </span>
            </div>

            <div class="card-body" style="${!jogoJaComecou ? 'opacity: 0.8; filter: grayscale(0.5);' : ''}">
                <div class="time-col">
                    <img class="bandeira" src="${jogo.bandeiraA}" alt="${jogo.timeA}">
                    <span class="time-nome">${jogo.timeA}</span>
                </div>
                <div class="placar-area">
                    <div class="placar-input" style="display:flex; align-items:center; justify-content:center; background: ${bgPlacar}; font-size: 1.6rem; ${eUnicoCravador ? 'border-color: #fbbf24; color: #b45309;' : ''}">
                        ${exibicaoPlacarA}
                    </div>
                    <span class="vs">×</span>
                    <div class="placar-input" style="display:flex; align-items:center; justify-content:center; background: ${bgPlacar}; font-size: 1.6rem; ${eUnicoCravador ? 'border-color: #fbbf24; color: #b45309;' : ''}">
                        ${exibicaoPlacarB}
                    </div>
                </div>
                <div class="time-col">
                    <img class="bandeira" src="${jogo.bandeiraB}" alt="${jogo.timeB}">
                    <span class="time-nome">${jogo.timeB}</span>
                </div>
            </div>
            
            ${!jogoJaComecou ? `
            <div style="text-align: center; font-size: 0.75rem; font-weight: 700; margin-top: 12px; color: var(--muted); display: flex; align-items: center; justify-content: center; gap: 6px;">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                Oculto até ${jogo.dataIso.split('-').reverse().join('/')} às ${jogo.horario}
            </div>` : ''}
        `;
        container.appendChild(card);
    });
}

window.filtrarPalpites = function() {
    renderizarGradePalpites();
};

window.toggleTodosJogos = function(estado) {
    document.querySelectorAll('.chk-jogo').forEach(cb => cb.checked = estado);
    renderizarGradePalpites();
};

window.toggleTodosUsuarios = function(estado) {
    document.querySelectorAll('.chk-user').forEach(cb => cb.checked = estado);
    renderizarGradePalpites();
};