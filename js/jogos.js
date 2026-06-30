import { iniciarAuthUI } from "./auth-ui.js";
import { db, auth } from "./firebase.js";
import { collection, getDocs, query, orderBy, doc, setDoc, getDoc, where, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { sincronizarTempoServer, obterDataReal } from "./tempo.js";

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

const RODADAS = {
    '1': { inicio: "2026-06-11", fim: "2026-06-17" },
    '2': { inicio: "2026-06-18", fim: "2026-06-23" },
    '3': { inicio: "2026-06-24", fim: "2026-06-27" },
};

let todosJogos = [];
let faseAtiva = '1';
let gruposSelecionados = [];
let datasSelecionadas = [];
let ocultarEncerrados = false;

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

async function fetchTodosJogos() {
    if (!db) return [];
    try {
        const q = query(collection(db, "jogos"), orderBy("dataIso", "asc"));
        const snapshot = await getDocs(q);
        const jogos = [];
        snapshot.forEach(doc => jogos.push({ id: doc.id, ...doc.data() }));
        return jogos;
    } catch (error) {
        console.error("Erro ao buscar jogos:", error);
        return [];
    }
}

function jogosDaFase(fase) {
    return todosJogos.filter(j => {
        if (!j.fase) {
            const range = RODADAS[fase];
            if (range) return j.dataIso >= range.inicio && j.dataIso <= range.fim;
            return false;
        }
        return j.fase === fase;
    });
}

function agruparPorGrupo(jogos) {
    return jogos.reduce((acc, jogo) => {
        const g = jogo.grupo ? jogo.grupo.trim() : "";
        const key = g === "" ? "Fase Final" : g;
        if (!acc[key]) acc[key] = [];
        acc[key].push(jogo);
        return acc;
    }, {});
}

function formatarData(iso) {
    if (!iso) return "";
    const [, mes, dia] = iso.split('-');
    return `${dia}/${mes}`;
}

function atualizarOpcoesDeFiltro() {
    const jogos = jogosDaFase(faseAtiva);
    const gruposSet = new Set();
    const datasSet = new Set();
    
    jogos.forEach(j => {
        if(j.grupo) gruposSet.add(j.grupo);
        datasSet.add(j.dataIso);
    });
    
    const containerGrupos = document.getElementById('lista-filtros-grupos');
    const containerDatas = document.getElementById('lista-filtros-datas');
    
    let htmlGrupos = '';
    Array.from(gruposSet).sort().forEach(g => {
        htmlGrupos += `
            <label class="chk-label">
                <input type="checkbox" class="chk-grupo" value="${g}" checked onchange="aplicarFiltrosUI()" style="width:16px; height:16px; accent-color:var(--accent); cursor:pointer;">
                <span style="font-size:0.95rem; font-weight:500; color:var(--text);">Grupo ${g}</span>
            </label>
        `;
    });
    
    if (htmlGrupos === '') htmlGrupos = '<span style="font-size: 0.85rem; color: var(--muted);">Sem grupos nesta fase</span>';
    containerGrupos.innerHTML = htmlGrupos;
    
    let htmlDatas = '';
    Array.from(datasSet).sort().forEach(d => {
        htmlDatas += `
            <label class="chk-label">
                <input type="checkbox" class="chk-data" value="${d}" checked onchange="aplicarFiltrosUI()" style="width:16px; height:16px; accent-color:var(--accent); cursor:pointer;">
                <span style="font-size:0.95rem; font-weight:500; color:var(--text);">${formatarData(d)}</span>
            </label>
        `;
    });
    
    containerDatas.innerHTML = htmlDatas;
    
    // Reseta visualmente para "Todos" ao mudar de fase
    const chkTodosGrupos = document.getElementById('chk-todos-grupos');
    if (chkTodosGrupos) chkTodosGrupos.checked = true;
    document.getElementById('lbl-grupo-sel').textContent = 'Todos os Grupos';
    
    const chkTodosDatas = document.getElementById('chk-todos-datas');
    if (chkTodosDatas) chkTodosDatas.checked = true;
    document.getElementById('lbl-data-sel').textContent = 'Todas as Datas';
}

window.aplicarFiltrosUI = function() {
    const chkDatas = document.querySelectorAll('.chk-data');
    datasSelecionadas = Array.from(chkDatas).filter(el => el.checked).map(el => el.value);
    
    const isTodasDatas = (datasSelecionadas.length === chkDatas.length || datasSelecionadas.length === 0);

    // INTERLIGAÇÃO: Esconde grupos que não jogam nas datas selecionadas
    const chkLabelsGrupos = document.querySelectorAll('#lista-filtros-grupos .chk-label');
    chkLabelsGrupos.forEach(label => {
        const chk = label.querySelector('.chk-grupo');
        const grupoVal = chk.value;
        
        const jogosDoGrupo = jogosDaFase(faseAtiva).filter(j => j.grupo === grupoVal);
        const hasGame = jogosDoGrupo.some(j => isTodasDatas || datasSelecionadas.includes(j.dataIso));

        if (hasGame) {
            label.style.display = 'flex';
        } else {
            label.style.display = 'none';
        }
    });

    // Filtra considerando apenas os grupos que continuaram visíveis
    const chkGrupos = document.querySelectorAll('.chk-grupo');
    gruposSelecionados = Array.from(chkGrupos).filter(el => {
        return el.checked && el.closest('.chk-label').style.display !== 'none';
    }).map(el => el.value);

    // Atualiza checkbox "Todos"
    const chkTodosDatas = document.getElementById('chk-todos-datas');
    if (chkTodosDatas) chkTodosDatas.checked = isTodasDatas;

    const chkTodosGrupos = document.getElementById('chk-todos-grupos');
    const visiveisGrupos = Array.from(chkGrupos).filter(el => el.closest('.chk-label').style.display !== 'none');
    if (chkTodosGrupos) chkTodosGrupos.checked = (visiveisGrupos.length === 0) || (gruposSelecionados.length === visiveisGrupos.length);

    // Atualiza os rótulos textuais
    const lblDatas = document.getElementById('lbl-data-sel');
    if (lblDatas && chkDatas.length > 0) {
        lblDatas.textContent = isTodasDatas ? 'Todas as Datas' : `${datasSelecionadas.length} Selecionadas`;
    }

    const lblGrupos = document.getElementById('lbl-grupo-sel');
    if (lblGrupos && chkGrupos.length > 0) {
        lblGrupos.textContent = gruposSelecionados.length === visiveisGrupos.length ? 'Todos os Grupos' : `${gruposSelecionados.length} Selecionados`;
    }

    ocultarEncerrados = document.getElementById('toggle-encerrados').checked;
    renderFase();
}

window.toggleTodosGrupos = function(estado) {
    // Marca apenas os que estão visíveis
    document.querySelectorAll('.chk-grupo').forEach(cb => {
        if (cb.closest('.chk-label').style.display !== 'none') {
            cb.checked = estado;
        }
    });
    aplicarFiltrosUI();
}

window.toggleTodasDatas = function(estado) {
    document.querySelectorAll('.chk-data').forEach(cb => cb.checked = estado);
    aplicarFiltrosUI();
}

async function renderFase() {
    const container = document.getElementById('container-jogos');
    
    let jogos = jogosDaFase(faseAtiva).filter(j => {
        const isTodosGrupos = document.getElementById('chk-todos-grupos') ? document.getElementById('chk-todos-grupos').checked : true;
        const matchGrupo = isTodosGrupos || gruposSelecionados.includes(j.grupo);
        
        const isTodasDatas = document.getElementById('chk-todos-datas') ? document.getElementById('chk-todos-datas').checked : true;
        const matchData = isTodasDatas || datasSelecionadas.includes(j.dataIso);
        
        const matchEncerrado = (!ocultarEncerrados || !j.encerrado);
        return matchGrupo && matchData && matchEncerrado;
    });

    if (jogos.length === 0) {
        container.innerHTML = `
            <div class="empty-state fade-in" style="border: none; background: transparent;">
                <div class="empty-state-ill">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="11" cy="11" r="8"/>
                        <line x1="21" y1="21" x2="16.65" y2="16.65"/>
                    </svg>
                </div>
                <h3 class="empty-state-title">Nada encontrado</h3>
                <p class="empty-state-desc">Nenhum jogo bate com os filtros. Tenta limpar algum filtro pra ver mais resultados.</p>
            </div>`;
        return;
    }

    container.innerHTML = '<div class="jogos-grid">' + skeletonHTML.repeat(jogos.length) + '</div>';

    // OTIMIZAÇÃO: Cria um Mapa de palpites do usuário antes do loop
    let palpitesMap = {};
    if (auth && auth.currentUser) {
        try {
            const qPalpites = query(collection(db, "palpites"), where("userId", "==", auth.currentUser.uid));
            const snapPalpites = await getDocs(qPalpites);
            snapPalpites.forEach(doc => {
                const data = doc.data();
                palpitesMap[data.jogoId] = data; // Acesso O(1)
            });
        } catch (e) {
            console.error("Erro ao buscar os palpites:", e);
        }
    }

    const porGrupo = agruparPorGrupo(jogos);
    const grupos = Object.keys(porGrupo).sort();

    container.innerHTML = '';
    let globalIndex = 0; 

    grupos.forEach(grupo => {
        const header = document.createElement('div');
        header.className = 'grupo-header fade-in';
        
        const nomeTitulo = grupo === 'Fase Final' ? grupo : `Grupo ${grupo}`;
        header.innerHTML = `<span>${nomeTitulo}</span><div></div>`;
        container.appendChild(header);

        const grid = document.createElement('div');
        grid.className = 'jogos-grid';

        porGrupo[grupo].forEach(jogo => {
            const card = document.createElement('div');
            
            // OTIMIZAÇÃO: Acesso direto ao mapa, sem percorrer arrays
            const palpiteExistente = palpitesMap[jogo.id];
            const valA = palpiteExistente ? palpiteExistente.placarA : '';
            const valB = palpiteExistente ? palpiteExistente.placarB : '';
            
            let bloqueado = verificarBloqueio(jogo.dataIso, jogo.horario);
            if (jogo.encerrado) bloqueado = true;

            let cardClass = 'jogo-card fade-in'; 
            let headerHtml = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> ${formatarData(jogo.dataIso)} às ${jogo.horario}`;
            let btnText = bloqueado ? 'TEMPO ESGOTADO' : (palpiteExistente ? 'EDITAR PALPITE' : 'SALVAR PALPITE');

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
            card.style.animationDelay = `${globalIndex * 0.05}s`; 
            globalIndex++;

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
                        <span class="vs"> </span>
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
                <button class="btn-ghost" onclick="verEstatisticas('${jogo.id}', '${jogo.timeA}', '${jogo.timeB}')" ${btnPalpitesDisable} style="${btnPalpitesStyle}">
                    ${btnPalpitesText}
                </button>
                <div id="stats-${jogo.id}" style="display: none; margin-top: 12px; padding: 16px; background: var(--surface2); border-radius: 12px; font-size: 0.9rem; border: 1px solid var(--border);"></div>
            `;
            grid.appendChild(card);
        });

        container.appendChild(grid);
    });
}

function updateTabs() {
    document.querySelectorAll('[data-fase]').forEach(btn => {
        const f = btn.dataset.fase;
        btn.className = `tab-btn ${f === faseAtiva ? 'tab-active' : 'tab-inactive'}`;
    });
}

window.scrollTabs = function(direction) {
    const scrollArea = document.getElementById('tabs-scroll');
    const scrollAmount = 140 * direction;
    scrollArea.scrollBy({ left: scrollAmount, behavior: 'smooth' });
}

window.selecionarFase = function (fase) {
    faseAtiva = fase;
    gruposSelecionados = [];
    datasSelecionadas = [];
    ocultarEncerrados = false;
    
    document.getElementById('toggle-encerrados').checked = false;
    
    updateTabs();
    atualizarOpcoesDeFiltro();
    aplicarFiltrosUI(); // Aplica e renderiza
    
    const btnClicado = document.querySelector(`[data-fase="${fase}"]`);
    if (btnClicado) {
        btnClicado.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
}

window.salvarPalpite = async function(idJogo, dataIso, horario) {
     const inputA = document.getElementById(`input-${idJogo}-A`);
     const inputB = document.getElementById(`input-${idJogo}-B`);
     
     if (!inputA.value || !inputB.value || isNaN(inputA.value) || isNaN(inputB.value)) {
         return alert("Preencha ambos os placares com números válidos.");
     }

     if (verificarBloqueio(dataIso, horario)) {
         alert("Não é mais possível salvar: o jogo já começou ou o tempo esgotou.");
         renderFase();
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
         
         await setDoc(palpiteRef, {
             userId: user.uid,
             jogoId: idJogo,
             placarA: parseInt(inputA.value),
             placarB: parseInt(inputB.value),
             atualizadoEm: serverTimestamp()
         }, { merge: true });
         
         btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 6px;"><polyline points="20 6 9 17 4 12"></polyline></svg> SALVO!`;
        btn.classList.add('sucesso');
         
         setTimeout(() => {
             btn.textContent = "EDITAR PALPITE";
             btn.disabled = false;
             btn.classList.remove('sucesso');
         }, 2000);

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
}

window.onload = async () => {
    const container = document.getElementById('container-jogos');
    
    if (container) container.innerHTML = '<div class="jogos-grid">' + skeletonHTML.repeat(4) + '</div>'; 
    
    await sincronizarTempoServer();
    iniciarAuthUI();
    
    let jaCarregou = false;
    onAuthStateChanged(auth, async () => {
        if (jaCarregou) return;
        jaCarregou = true;
        todosJogos = await fetchTodosJogos();

        if (todosJogos.length === 0) {
            container.innerHTML = `
                <div class="empty-state fade-in">
                    <div class="empty-state-ill">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <rect x="3" y="4" width="18" height="18" rx="2"/>
                            <line x1="16" y1="2" x2="16" y2="6"/>
                            <line x1="8" y1="2" x2="8" y2="6"/>
                            <line x1="3" y1="10" x2="21" y2="10"/>
                        </svg>
                    </div>
                    <h3 class="empty-state-title">Sem jogos cadastrados</h3>
                    <p class="empty-state-desc">O administrador ainda não cadastrou nenhuma partida.</p>
                </div>`;
            return;
        }

        // --- LÓGICA ATUALIZADA: Detectar fase atual ---
        // --- LÓGICA ATUALIZADA: Detectar fase atual ---
        const agora = obterDataReal();
        const hoje = new Date(agora.getTime() - (3 * 60 * 60 * 1000)).toISOString().split('T')[0];
        
        let faseEncontrada = '1'; // Default
        
        // 1. Verifica se estamos em alguma Rodada (Fase de Grupos)
        let emRodada = false;
        for (const [fase, range] of Object.entries(RODADAS)) {
            if (hoje >= range.inicio && hoje <= range.fim) {
                faseEncontrada = fase;
                emRodada = true;
                break;
            }
        }

        // 2. Se não estiver em rodada, define a fase de mata-mata baseada na data
        if (!emRodada) {
            const ultimaRodada = RODADAS['3'].fim;
            
            if (hoje > ultimaRodada) {
                // Lógica de progressão simples:
                // Se o banco tiver jogos dessas fases, o filtro funcionará automaticamente
                if (hoje < "2026-07-04") faseEncontrada = '16avos';
                else if (hoje < "2026-07-08") faseEncontrada = 'oitavas';
                else if (hoje < "2026-07-12") faseEncontrada = 'quartas';
                else if (hoje < "2026-07-16") faseEncontrada = 'semis';
                else faseEncontrada = 'final';
            }
        }
        
        faseAtiva = faseEncontrada;

        updateTabs();
        atualizarOpcoesDeFiltro();
        aplicarFiltrosUI(); 
        
        // Centraliza o menu na fase ativa
        setTimeout(() => {
            const btnClicado = document.querySelector(`[data-fase="${faseAtiva}"]`);
            if (btnClicado) {
                btnClicado.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
            }
        }, 100);
    });
};