import { iniciarAuthUI } from "./auth-ui.js";
import { db, auth } from "./firebase.js";
import { collection, getDocs, query, orderBy } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { sincronizarTempoServer, obterDataReal } from "./tempo.js";
import { skPalpitesGeral } from "./skeletons.js";

let todosJogos = [];
let todosPalpites = [];
let todosUsuarios = []; 

// Novos Dicionários para Otimização Extrema (Busca O(1))
let usuariosMap = {};
let palpitesMap = {};

let dataAtiva = null;
let datasSelecionadas = [];
let jogosSelecionados = [];
let usuariosSelecionados = [];

function formatarData(iso) {
    if (!iso) return "";
    const [ano, mes, dia] = iso.split('-');
    return `${dia}/${mes}`;
}

// Verifica se a data e hora atual já ultrapassaram o início do jogo
function jogoJaComecou(dataIso, horario) {
    if (!dataIso || !horario) return false;
    
    const agora = obterDataReal();
    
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

async function loadData() {
    const container = document.getElementById('lista-palpites-geral');
    container.innerHTML = skPalpitesGeral(3);

    try {
        const qJogos = query(collection(db, "jogos"), orderBy("dataIso", "asc"));
        
        // O PULO DO GATO: Baixamos as 3 coleções ao mesmo tempo (Em paralelo)
        const [snapJogos, snapUsuarios, snapPalpites] = await Promise.all([
            getDocs(qJogos),
            getDocs(collection(db, "usuarios")),
            getDocs(collection(db, "palpites"))
        ]);

        // 1. Processa Jogos
        todosJogos = [];
        snapJogos.forEach(doc => todosJogos.push({ id: doc.id, ...doc.data() }));

        // 2. Processa Usuários (Map O(1))
        todosUsuarios = [];
        usuariosMap = {}; 
        snapUsuarios.forEach(doc => {
            const u = { uid: doc.id, ...doc.data() };
            todosUsuarios.push(u);
            usuariosMap[u.uid] = u; 
        });

        // 3. Processa Palpites (Map O(1))
        todosPalpites = [];
        palpitesMap = {}; 
        snapPalpites.forEach(doc => {
            const p = doc.data();
            todosPalpites.push(p);
            
            if (!palpitesMap[p.jogoId]) palpitesMap[p.jogoId] = [];
            palpitesMap[p.jogoId].push(p);
        });

        // Constrói a tela
        buildFilters();
        aplicarFiltrosPalpites();

        // Tudo carregado: exibe a div de filtros
        const areaFiltros = document.getElementById('area-filtros-container');
        if (areaFiltros) {
            areaFiltros.style.display = 'flex';
        }

    } catch (e) {
        console.error("Erro ao carregar dados:", e);
        container.innerHTML = `<div class="empty-state fade-in"><p style="color: var(--danger);">Erro ao carregar os dados. Verifique a conexão e as regras do Firebase.</p></div>`;
    }
}

function buildFilters() {
    const datasSet = new Set();
    todosJogos.forEach(j => { if(j.dataIso) datasSet.add(j.dataIso); });
    const datasArray = Array.from(datasSet).sort();

    // Define a data de HOJE como ativa por padrão
    if (datasArray.length > 0 && !dataAtiva) {
        const agora = obterDataReal();
        const formatter = new Intl.DateTimeFormat('pt-BR', {
            timeZone: 'America/Sao_Paulo',
            year: 'numeric', month: '2-digit', day: '2-digit'
        });
        const parts = formatter.formatToParts(agora);
        let ano, mes, dia;
        parts.forEach(p => {
            if(p.type === 'year') ano = p.value;
            if(p.type === 'month') mes = p.value;
            if(p.type === 'day') dia = p.value;
        });
        const dataHoje = `${ano}-${mes}-${dia}`;
        
        // Se a data de hoje existe nos jogos, seleciona ela. 
        // Se não, seleciona a próxima data futura (ou a última data se a copa acabou).
        if (datasArray.includes(dataHoje)) {
            dataAtiva = dataHoje;
        } else {
            const proximaData = datasArray.find(d => d >= dataHoje);
            dataAtiva = proximaData ? proximaData : datasArray[datasArray.length - 1];
        }
    }

    // Constrói o Menu de Datas (Tabs)
    let htmlTabs = '';
    datasArray.forEach(d => {
        const isAtiva = d === dataAtiva;
        htmlTabs += `<button class="tab-btn ${isAtiva ? 'tab-active' : 'tab-inactive'}" data-date="${d}" onclick="selecionarData('${d}')">${formatarData(d)}</button>`;
    });
    
    const tabsContainer = document.getElementById('tabs-datas-inner');
    if (tabsContainer) {
        tabsContainer.innerHTML = htmlTabs;
        document.getElementById('tabs-datas-wrapper').style.display = 'flex';
        
        // Rola o menu horizontal para a data de hoje assim que ele carrega
        setTimeout(() => {
            const btnClicado = document.querySelector(`#tabs-datas-inner [data-date="${dataAtiva}"]`);
            if (btnClicado) {
                btnClicado.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
            }
        }, 100);
    }

    let htmlJogos = '';
    todosJogos.forEach(j => {
        htmlJogos += `
            <label class="chk-label" data-date="${j.dataIso}">
                <input type="checkbox" class="chk-jogo" value="${j.id}" checked onchange="aplicarFiltrosPalpites()" style="width:16px; height:16px; accent-color:var(--accent); cursor:pointer;">
                <span style="font-size:0.95rem; font-weight:500; color:var(--text);">${j.timeA} x ${j.timeB}</span>
            </label>
        `;
    });
    document.getElementById('lista-filtros-jogos').innerHTML = htmlJogos || '<span style="font-size: 0.85rem; color: var(--muted);">Nenhum jogo cadastrado</span>';

    let htmlUsers = '';
    todosUsuarios.sort((a, b) => a.apelido.localeCompare(b.apelido)).forEach(u => {
        htmlUsers += `
            <label class="chk-label">
                <input type="checkbox" class="chk-user" value="${u.uid}" checked onchange="aplicarFiltrosPalpites()" style="width:16px; height:16px; accent-color:var(--accent); cursor:pointer;">
                <span style="font-size:0.95rem; font-weight:500; color:var(--text);">${u.apelido}</span>
            </label>
        `;
    });
    document.getElementById('lista-filtros-usuarios').innerHTML = htmlUsers || '<span style="font-size: 0.85rem; color: var(--muted);">Nenhum participante</span>';
}

window.selecionarData = function(data) {
    dataAtiva = data;
    
    // Atualiza o visual das abas
    document.querySelectorAll('#tabs-datas-inner .tab-btn').forEach(btn => {
        btn.className = `tab-btn ${btn.dataset.date === dataAtiva ? 'tab-active' : 'tab-inactive'}`;
    });
    
    // Centraliza a aba clicada no scroll
    const btnClicado = document.querySelector(`#tabs-datas-inner [data-date="${data}"]`);
    if (btnClicado) {
        btnClicado.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
    
    aplicarFiltrosPalpites();
}

window.scrollTabsPalpites = function(direction) {
    const scrollArea = document.getElementById('tabs-scroll-palpites');
    const scrollAmount = 140 * direction;
    scrollArea.scrollBy({ left: scrollAmount, behavior: 'smooth' });
}

window.aplicarFiltrosPalpites = function() {
    datasSelecionadas = [dataAtiva]; // Fixa o filtro sempre na data do menu atual

    // INTERLIGAÇÃO: Esconde os jogos que não pertencem à data da aba selecionada
    const chkLabelsJogos = document.querySelectorAll('#lista-filtros-jogos .chk-label');
    chkLabelsJogos.forEach(label => {
        const dateDoJogo = label.getAttribute('data-date');
        if (dateDoJogo === dataAtiva) {
            label.style.display = 'flex';
        } else {
            label.style.display = 'none';
        }
    });

    const chkJogos = document.querySelectorAll('.chk-jogo');
    jogosSelecionados = Array.from(chkJogos).filter(el => {
        return el.checked && el.closest('.chk-label').style.display !== 'none';
    }).map(el => el.value);

    const chkUsers = document.querySelectorAll('.chk-user');
    usuariosSelecionados = Array.from(chkUsers).filter(el => el.checked).map(el => el.value);

    // Atualiza checkbox "Todos" considerando o novo formato
    const chkTodosJogos = document.getElementById('chk-todos-jogos');
    const visiveisJogos = Array.from(chkJogos).filter(el => el.closest('.chk-label').style.display !== 'none');
    if (chkTodosJogos) chkTodosJogos.checked = (visiveisJogos.length === 0) || (jogosSelecionados.length === visiveisJogos.length);

    const chkTodosUsers = document.getElementById('chk-todos-users');
    if (chkTodosUsers) chkTodosUsers.checked = (usuariosSelecionados.length === chkUsers.length && chkUsers.length > 0);

    const lblJogos = document.getElementById('lbl-jogos-sel');
    if (lblJogos && chkJogos.length > 0) lblJogos.textContent = jogosSelecionados.length === visiveisJogos.length ? 'Todos os Jogos' : `${jogosSelecionados.length} Selecionados`;

    const lblUsers = document.getElementById('lbl-users-sel');
    if (lblUsers && chkUsers.length > 0) lblUsers.textContent = usuariosSelecionados.length === chkUsers.length ? 'Todos os Participantes' : `${usuariosSelecionados.length} Selecionados`;

    renderPalpites();
}

window.toggleTodosJogos = function(estado) { 
    // Marca apenas os jogos que estão visíveis após o filtro de data
    document.querySelectorAll('.chk-jogo').forEach(cb => {
        if (cb.closest('.chk-label').style.display !== 'none') {
            cb.checked = estado;
        }
    });
    aplicarFiltrosPalpites(); 
}

window.toggleTodosUsuarios = function(estado) { 
    document.querySelectorAll('.chk-user').forEach(cb => cb.checked = estado); 
    aplicarFiltrosPalpites(); 
}

function renderPalpites() {
    const container = document.getElementById('lista-palpites-geral');
    
    const isTodosJogos = document.getElementById('chk-todos-jogos') ? document.getElementById('chk-todos-jogos').checked : true;
    
    // Filtra mostrando apenas a data ativa
    const jogosFiltrados = todosJogos.filter(j => {
        const matchData = j.dataIso === dataAtiva;
        const matchJogo = isTodosJogos || jogosSelecionados.includes(j.id);
        return matchData && matchJogo;
    });

    if (jogosFiltrados.length === 0) {
        container.innerHTML = `
            <div class="empty-state fade-in">
                <div class="empty-state-ill">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                        <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>
                    </svg>
                </div>
                <h3 class="empty-state-title">Sem resultados</h3>
                <p class="empty-state-desc">Nenhum jogo corresponde aos filtros nessa data. Tenta ajustar os filtros ou trocar a data.</p>
            </div>`;
        return;
    }

    let html = `<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 560px)); justify-content: center; gap: 24px; width: 100%; margin-top: 16px;">`;
    
    const isTodosUsers = document.getElementById('chk-todos-users') ? document.getElementById('chk-todos-users').checked : true;
    let globalIndex = 0;

    jogosFiltrados.forEach(jogo => {
        const comecou = jogo.encerrado || jogoJaComecou(jogo.dataIso, jogo.horario);
        
        let headerHtml = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> ${jogo.horario}`;
        let placarAreaHtml = `<span class="vs" style="font-size: 1.4rem;">vs</span>`;
        
        if (jogo.encerrado) {
            headerHtml += ` • ENCERRADO`;
            placarAreaHtml = `
                <div style="display: flex; flex-direction: column; align-items: center; gap: 2px;">
                    <span style="font-family: 'Bebas Neue', sans-serif; font-size: 1.8rem; color: var(--accent); font-weight: bold; letter-spacing: 0.05em;">
                        ${jogo.placarRealA} × ${jogo.placarRealB}
                    </span>
                </div>
            `;
        }
        
        html += `
            <div class="jogo-card fade-in" style="animation-delay: ${globalIndex * 0.05}s; align-self: start;">
                <div class="card-header" style="justify-content: center;">
                    <span class="hora-tag">
                        ${headerHtml}
                    </span>
                </div>
                <div class="card-body">
                    <div class="time-col">
                        <img class="bandeira" src="${jogo.bandeiraA}" alt="${jogo.timeA}">
                        <span class="time-nome">${jogo.timeA}</span>
                    </div>
                    <div class="placar-area">
                        ${placarAreaHtml}
                    </div>
                    <div class="time-col">
                        <img class="bandeira" src="${jogo.bandeiraB}" alt="${jogo.timeB}">
                        <span class="time-nome">${jogo.timeB}</span>
                    </div>
                </div>
        `;
        globalIndex++;

        if (!comecou) {
            html += `
                <div style="margin-top: 16px; border-top: 1px dashed var(--border); padding-top: 24px; padding-bottom: 8px; text-align: center; color: var(--muted); font-size: 0.9rem; display: flex; flex-direction: column; align-items: center; gap: 8px;">
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                    <span style="font-weight: 500;">Os palpites da galera serão revelados<br>no apito inicial (${jogo.horario}).</span>
                </div>
            </div>`; 
            return; 
        }

        // USO DO MAPA PARA ACESSO RÁPIDO O(1)
        const palpitesDoJogo = palpitesMap[jogo.id] || [];
        
        let unicoCravadorId = null;
        if (jogo.encerrado) {
            const cravadores = palpitesDoJogo.filter(p => p.pontosObtidos === 3);
            if (cravadores.length === 1) unicoCravadorId = cravadores[0].userId;
        }

        const palpitesFiltrados = palpitesDoJogo.filter(p => isTodosUsers || usuariosSelecionados.includes(p.userId));

        if (palpitesFiltrados.length === 0) {
            html += `<div style="margin-top: 16px; border-top: 1px dashed var(--border); padding-top: 16px; text-align: center; color: var(--muted); font-size: 0.85rem;">Nenhum participante selecionado palpitou neste jogo.</div>`;
        } else {
            html += `<div style="margin-top: 16px; border-top: 1px solid var(--border); padding-top: 16px; display: flex; flex-direction: column; gap: 8px;">`;
            
            palpitesFiltrados.forEach(p => {
                // USO DO MAPA PARA ACESSO RÁPIDO O(1)
                const user = usuariosMap[p.userId];
                const nomeUser = user ? user.apelido : 'Desconhecido';
                
                const isCurrentUser = (auth.currentUser && auth.currentUser.uid === p.userId);
                const isUnicoCravador = (p.userId === unicoCravadorId);
                
                let bgClass = isCurrentUser ? 'background: var(--accent-light); border: 1px solid var(--accent);' : 'background: var(--surface2); border: 1px solid transparent;';
                if (isUnicoCravador) bgClass = 'background: rgba(251,191,36,0.08); border: 1px solid rgba(251,191,36,0.4);';

                let ptsBadge = '';
                if (isUnicoCravador) {
                    ptsBadge = `<span style="font-size: 0.7rem; font-weight: 800; color: #b45309; background: #fde68a; padding: 2px 6px; border-radius: 6px; margin-left: 8px; text-transform: uppercase;">👑 Único Cravador (+3)</span>`;
                } else if (jogo.encerrado && p.pontosObtidos !== undefined) {
                    const corPts = p.pontosObtidos === 3 ? 'color: var(--success);' : (p.pontosObtidos === 1 ? 'color: #f59e0b;' : 'color: var(--danger);');
                    ptsBadge = `<span style="font-size: 0.75rem; font-weight: 800; ${corPts} margin-left: 8px;">+${p.pontosObtidos} PTS</span>`;
                }

                let placarColor = 'color: var(--accent);';
                if (isUnicoCravador) placarColor = 'color: #d97706; text-shadow: 0 1px 2px rgba(251,191,36,0.2);';
                else if (jogo.encerrado && p.pontosObtidos === 3) placarColor = 'color: var(--success);';
                else if (jogo.encerrado && p.pontosObtidos === 0) placarColor = 'color: var(--danger); opacity: 0.8;';

                html += `
                    <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; border-radius: 12px; transition: 0.2s; ${bgClass}">
                        <span style="font-weight: 700; font-size: 0.95rem; color: var(--text); display: flex; align-items: center; flex-wrap: wrap; gap: 4px;">
                            ${nomeUser} ${ptsBadge}
                        </span>
                        <span style="font-family: 'Bebas Neue', sans-serif; font-size: 1.4rem; ${placarColor} letter-spacing: 0.05em; background: var(--surface); padding: 4px 12px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.05);">
                            ${p.placarA} x ${p.placarB}
                        </span>
                    </div>
                `;
            });
            html += `</div>`;
        }
        html += `</div>`; 
    });

    html += `</div>`; 
    container.innerHTML = html;
}
window.onload = async () => {
    await sincronizarTempoServer();
    iniciarAuthUI();
    let jaCarregou = false;
    onAuthStateChanged(auth, () => {
        if (jaCarregou) return;
        jaCarregou = true;
        loadData();
    });
};