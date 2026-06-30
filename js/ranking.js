import { iniciarAuthUI } from "./auth-ui.js";
import { auth, db } from "./firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { collection, onSnapshot } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import { getCollectionCached, invalidarCache } from "./cache.js";
import { skRanking } from "./skeletons.js";

// Variáveis globais para armazenar os dados e usar no modal
let listaGlobalUsuarios = [];
let listaGlobalJogos = [];
let listaGlobalPalpites = [];

// Injeta o CSS para os itens clicáveis e modal dinamicamente
const style = document.createElement('style');
style.innerHTML = `
    .badge-clicavel { cursor: pointer; border-bottom: 1px dashed var(--muted); transition: color 0.2s, border-color 0.2s; padding-bottom: 1px; }
    .badge-clicavel:hover { color: var(--accent); border-color: var(--accent); }
`;
document.head.appendChild(style);

async function carregarRanking() {
    const container = document.getElementById('container-ranking') || document.getElementById('lista-ranking') || document.querySelector('.ranking-list');
    if (!container) return;

    container.innerHTML = skRanking(6);

    try {
        // 1, 2, 3: tudo em paralelo, com cache compartilhado
        const [arrUsuarios, arrJogos, arrPalpites] = await Promise.all([
            getCollectionCached("usuarios"),
            getCollectionCached("jogos"),
            getCollectionCached("palpites")
        ]);

        listaGlobalUsuarios = arrUsuarios.map(d => ({
            uid: d.id,
            apelido: d.apelido || 'Desconhecido',
            pontos: d.pontos || 0,
            cravadas: d.cravadas || 0,
            parciais: d.parciais || 0,
            foto: d.foto || null,
            corCard: d.corCard || null,
            emChamas: false
        }));

        listaGlobalJogos = arrJogos.slice();
        const jogosEncerrados = arrJogos.filter(j => j.encerrado);

        listaGlobalPalpites = arrPalpites;

        // 4. CÁLCULO DINÂMICO DO "EM CHAMAS"
        listaGlobalUsuarios.forEach(u => {
            let palpitesDoUser = listaGlobalPalpites.filter(p => p.userId === u.uid && jogosEncerrados.some(j => j.id === p.jogoId));

            palpitesDoUser.sort((a, b) => {
                const jogoA = jogosEncerrados.find(j => j.id === a.jogoId);
                const jogoB = jogosEncerrados.find(j => j.id === b.jogoId);
                const stringA = jogoA.dataIso + "T" + jogoA.horario;
                const stringB = jogoB.dataIso + "T" + jogoB.horario;
                return stringB.localeCompare(stringA); 
            });

            if (palpitesDoUser.length >= 2) {
                if (palpitesDoUser[0].pontosObtidos === 3 && palpitesDoUser[1].pontosObtidos === 3) {
                    u.emChamas = true;
                }
            }
        });

        // 5. ORDENAÇÃO GERAL
        listaGlobalUsuarios.sort((a, b) => {
            if (b.pontos !== a.pontos) return b.pontos - a.pontos;
            if (b.cravadas !== a.cravadas) return b.cravadas - a.cravadas;
            if (b.parciais !== a.parciais) return b.parciais - a.parciais;
            return a.apelido.localeCompare(b.apelido); 
        });

        // 6. ATRIBUIÇÃO DE POSIÇÃO
        let currentRank = 1;
        for (let i = 0; i < listaGlobalUsuarios.length; i++) {
            if (i > 0) {
                const prev = listaGlobalUsuarios[i - 1];
                const curr = listaGlobalUsuarios[i];
                if (curr.pontos !== prev.pontos || curr.cravadas !== prev.cravadas || curr.parciais !== prev.parciais) {
                    currentRank = i + 1; 
                }
            }
            listaGlobalUsuarios[i].posicao = currentRank;
        }

        const maxPosicao = listaGlobalUsuarios.length > 0 ? listaGlobalUsuarios[listaGlobalUsuarios.length - 1].posicao : -1;
        const ptsLider = listaGlobalUsuarios.length > 0 ? listaGlobalUsuarios[0].pontos : 0;

        const svgMedalha = `<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>`;
        const svgFogo = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`;
        const svgLanterna = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2h8l1 4H7l1-4z"/><path d="M7 6v12h10V6"/><path d="M8 18h8v2H8z"/><line x1="12" y1="6" x2="12" y2="18"/></svg>`;

        // ===== PÓDIO TOP 3 =====
        const top3 = listaGlobalUsuarios.filter(u => u.posicao <= 3).slice(0, 3);
        const restantes = listaGlobalUsuarios.filter(u => u.posicao > 3);

        const medalSvgInline = (fill, stroke) =>
            `<svg width="18" height="18" viewBox="0 0 24 24" fill="${fill}" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${svgMedalha}</svg>`;

        let podiumHtml = '';
        if (top3.length > 0) {
            // ordem visual: 2, 1, 3
            const ordemVisual = [top3[1], top3[0], top3[2]];
            const classes = ['p2', 'p1', 'p3'];
            const medals = [
                medalSvgInline('#f3f4f6', '#9ca3af'),
                medalSvgInline('#fef08a', '#ca8a04'),
                medalSvgInline('#fed7aa', '#c2410c')
            ];
            podiumHtml = `
                <div class="retro-podium" style="max-width: 600px; margin: 0 auto;">
                    ${ordemVisual.map((u, i) => {
                        if (!u) return `<div></div>`;
                        const isCurrentUser = auth.currentUser && auth.currentUser.uid === u.uid;
                        const inicial = u.apelido.charAt(0).toUpperCase();
                        const avContent = u.foto
                            ? `<img src="${u.foto}" alt="${u.apelido}" style="width:100%; height:100%; object-fit:cover; border-radius:50%;">`
                            : inicial;
                        const corAttr = u.corCard ? ` data-cor="${u.corCard}"` : '';
                        return `
                            <div class="retro-podium-spot ${classes[i]} ${isCurrentUser ? 'is-me' : ''} ${u.emChamas ? 'em-chamas' : ''}"${corAttr}>
                                <div class="medal">${medals[i]}</div>
                                <div class="av">${avContent}</div>
                                <div class="nome">${u.apelido}${isCurrentUser ? ` <span class="podium-tag-voce">VOCÊ</span>` : ''}</div>
                                <div class="pts">${u.pontos} pts</div>
                                <div style="display:flex; gap:4px; flex-wrap:wrap; justify-content:center; margin-top:4px;">
                                    <span class="badge-clicavel" style="font-size:0.7rem; color:var(--muted);" onclick="abrirDetalhesRanking('${u.uid}', 'cravadas')">${u.cravadas} crav.</span>
                                    <span style="font-size:0.7rem; color:var(--muted);">•</span>
                                    <span class="badge-clicavel" style="font-size:0.7rem; color:var(--muted);" onclick="abrirDetalhesRanking('${u.uid}', 'parciais')">${u.parciais} parc.</span>
                                </div>
                                ${u.emChamas ? `<span class="chamas-tag" style="margin-top:6px;">${svgFogo} Em Chamas</span>` : ''}
                            </div>
                        `;
                    }).join('')}
                </div>
            `;
        }

        // ===== LISTA RESTANTE (a partir da 4ª posição) =====
        let listaHtml = '';
        restantes.forEach((u, index) => {
            const isCurrentUser = auth.currentUser && auth.currentUser.uid === u.uid;
            const isLanterna = (u.posicao === maxPosicao && listaGlobalUsuarios.length > 1 && u.pontos < ptsLider);

            const medalhaOuPos = `<span style="font-size: 1.2rem; font-weight: bold; color: var(--muted);">${u.posicao}º</span>`;

            let rowClass = `ranking-item fade-in`;
            if (isCurrentUser) rowClass += ' is-me';

            let badgeHtml = '';
            if (isLanterna) {
                rowClass += ' lanterna';
                badgeHtml = `<span class="lanterna-tag">${svgLanterna} Lanterna</span>`;
            } else if (u.emChamas) {
                rowClass += ' em-chamas';
                badgeHtml = `<span class="chamas-tag">${svgFogo} Em Chamas</span>`;
            }

            if (isCurrentUser) {
                badgeHtml += `<span style="font-size: 0.65rem; font-weight: 800; background: var(--text); color: var(--surface); padding: 4px 8px; border-radius: 6px; margin-left: 6px;">VOCÊ</span>`;
            }

            const inicial = u.apelido.charAt(0).toUpperCase();
            const avatarContent = u.foto
                ? `<img src="${u.foto}" alt="${u.apelido}" style="width:100%; height:100%; object-fit:cover; border-radius:50%;">`
                : inicial;
            const corAttr = u.corCard ? ` data-cor="${u.corCard}"` : '';

            listaHtml += `
                <div class="${rowClass}" style="animation-delay: ${index * 0.04}s;"${corAttr}>
                    <div class="posicao-badge" style="display: flex; justify-content: center;">${medalhaOuPos}</div>
                    <div class="avatar-pequeno">${avatarContent}</div>
                    <div class="ranking-info">
                        <h3 class="ranking-nome">
                            ${u.apelido}
                            ${badgeHtml}
                        </h3>
                        <span style="font-size: 0.8rem; color: var(--muted); font-weight: 500;">
                            <span class="badge-clicavel" onclick="abrirDetalhesRanking('${u.uid}', 'cravadas')">${u.cravadas} cravadas</span> |
                            <span class="badge-clicavel" onclick="abrirDetalhesRanking('${u.uid}', 'parciais')">${u.parciais} parciais</span>
                        </span>
                    </div>
                    <div class="ranking-pts">${u.pontos}</div>
                </div>
            `;
        });

        const listaWrap = listaHtml
            ? `<div class="ranking-list" style="width: 100%; max-width: 600px; margin: 16px auto 0; display: flex; flex-direction: column; gap: 12px;">${listaHtml}</div>`
            : '';

        container.innerHTML = `${podiumHtml}${listaWrap}`;

        // Cria o container do modal no body se não existir
        if (!document.getElementById('modal-detalhes-ranking')) {
            const modalDiv = document.createElement('div');
            modalDiv.id = 'modal-detalhes-ranking';
            modalDiv.className = 'modal-overlay';
            modalDiv.innerHTML = `
                <div class="modal-box" style="display: flex; flex-direction: column; max-height: 85vh; padding: 24px;">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid var(--border); padding-bottom: 16px; margin-bottom: 16px;">
                        <h3 class="modal-titulo" id="modal-ranking-titulo" style="margin: 0; font-size: 1.3rem; line-height: 1.4;"></h3>
                        <button onclick="fecharModalRanking()" style="background: var(--surface2); border: none; cursor: pointer; color: var(--text); padding: 6px; border-radius: 50%; display: flex; align-items: center; justify-content: center;">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                        </button>
                    </div>
                    <div id="modal-ranking-conteudo" style="overflow-y: auto; padding-right: 4px; display: flex; flex-direction: column; gap: 10px;"></div>
                </div>
            `;
            document.body.appendChild(modalDiv);

            // Fechar modal ao clicar fora da caixa
            modalDiv.addEventListener('click', function(event) {
                if (event.target === modalDiv) fecharModalRanking();
            });
        }

    } catch (error) {
        console.error("Erro ao carregar ranking:", error);
        container.innerHTML = `<div class="empty-state fade-in"><p style="color: var(--danger);">Erro ao carregar ranking. Verifique sua conexão.</p></div>`;
    }
}

// Funções globais para abrir e fechar o modal
window.abrirDetalhesRanking = function(uid, tipo) {
    const usuario = listaGlobalUsuarios.find(u => u.uid === uid);
    if (!usuario) return;

    const ptsFilter = tipo === 'cravadas' ? 3 : 1;
    const corDestaque = tipo === 'cravadas' ? 'var(--success)' : '#f59e0b';

    const svgAlvo = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: middle; margin-right: 5px;"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>`;
    const svgCheck = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: middle; margin-right: 5px;"><polyline points="20 6 9 17 4 12"/></svg>`;

    const tituloTipo = tipo === 'cravadas'
        ? `${svgAlvo} Cravadas (+3 pts)`
        : `${svgCheck} Acertos Parciais (+1 pt)`;
    
    // Filtra os palpites deste usuário que deram essa pontuação
    const palpitesDoUser = listaGlobalPalpites.filter(p => p.userId === uid && p.pontosObtidos === ptsFilter);
    
    let htmlLista = '';
    if (palpitesDoUser.length === 0) {
        htmlLista = `<p style="text-align: center; color: var(--muted); font-size: 0.95rem; margin-top: 16px;">Nenhum acerto deste tipo.</p>`;
    } else {
        palpitesDoUser.forEach(p => {
            const jogo = listaGlobalJogos.find(j => j.id === p.jogoId);
            if (jogo && jogo.encerrado) {
                htmlLista += `
                    <div style="background: var(--surface2); padding: 12px 16px; border-radius: 12px; border: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center;">
                        <div style="display: flex; flex-direction: column; gap: 4px;">
                            <span style="font-size: 0.8rem; color: var(--muted); font-weight: 700; text-transform: uppercase;">${jogo.timeA} x ${jogo.timeB}</span>
                            <span style="font-size: 0.85rem; color: var(--text);">Placar Real: <strong>${jogo.placarRealA} x ${jogo.placarRealB}</strong></span>
                        </div>
                        <div style="text-align: right; display: flex; flex-direction: column; align-items: flex-end;">
                            <span style="font-size: 0.7rem; color: var(--muted); font-weight: 700; text-transform: uppercase; margin-bottom: 2px;">Palpite</span>
                            <span style="font-family: 'Bebas Neue', sans-serif; font-size: 1.4rem; color: ${corDestaque}; letter-spacing: 0.05em; background: var(--surface); padding: 2px 10px; border-radius: 6px; box-shadow: 0 2px 4px rgba(0,0,0,0.05);">
                                ${p.placarA} x ${p.placarB}
                            </span>
                        </div>
                    </div>
                `;
            }
        });
    }

    document.getElementById('modal-ranking-titulo').innerHTML = `
        <span style="color: var(--text);">${usuario.apelido}</span> <br>
        <span style="font-size: 0.9rem; color: ${corDestaque}; font-weight: 800; display: inline-flex; align-items: center;">${tituloTipo}</span>
    `;
    document.getElementById('modal-ranking-conteudo').innerHTML = htmlLista;
    document.getElementById('modal-detalhes-ranking').style.display = 'flex';
}

window.fecharModalRanking = function() {
    const modal = document.getElementById('modal-detalhes-ranking');
    if (modal) modal.style.display = 'none';
}

window.onload = () => {
    iniciarAuthUI();
    let jaCarregou = false;
    onAuthStateChanged(auth, () => {
        if (jaCarregou) return;
        jaCarregou = true;
        carregarRanking();

        // Listener em tempo real: re-renderiza o ranking quando qualquer usuário/jogo mudar
        if (db) {
            onSnapshot(collection(db, "usuarios"), () => {
                invalidarCache("usuarios");
                carregarRanking();
            }, e => console.warn("Listener ranking:", e));
        }
    });
};