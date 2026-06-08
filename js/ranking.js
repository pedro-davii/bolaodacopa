import { iniciarAuthUI } from "./auth-ui.js";
import { db, auth } from "./firebase.js";
import { collection, getDocs, query, where, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";

window.carregarRanking = async function () {
    const container = document.getElementById('container-ranking');
    container.innerHTML = `
        <div class="loading-state">
            <svg class="spinner" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" stroke-width="2">
                <circle cx="12" cy="12" r="10" stroke-opacity="0.2"/>
                <path d="M12 2a10 10 0 0 1 10 10" stroke-linecap="round"/>
            </svg>
            <span>A calcular posições...</span>
        </div>`;

    try {
        const snapshot = await getDocs(collection(db, "usuarios"));
        let jogadores = [];
        snapshot.forEach(doc => jogadores.push({ id: doc.id, ...doc.data() }));

        // Ordenação: 1º Pontos, 2º Cravadas (Desempate)
        jogadores.sort((a, b) => {
            const ptsA = a.pontos || 0;
            const ptsB = b.pontos || 0;
            if (ptsB !== ptsA) return ptsB - ptsA;
            const cravadasA = a.cravadas || 0;
            const cravadasB = b.cravadas || 0;
            return cravadasB - cravadasA;
        });

        container.innerHTML = '';
        let posicao = 1;

        if (jogadores.length === 0) {
            container.innerHTML = `<div class="empty-state"><p>Nenhum jogador no ranking ainda.</p></div>`;
            return;
        }

        const usuarioLogadoId = auth.currentUser ? auth.currentUser.uid : null;

        jogadores.forEach(user => {
            const isMe = user.id === usuarioLogadoId;
            const card = document.createElement('div');

            let classes = 'ranking-item';
            if (posicao === 1) classes += ' ouro';
            else if (posicao === 2) classes += ' prata';
            else if (posicao === 3) classes += ' bronze';
            if (isMe) classes += ' is-me';

            const emChamas = user.streak >= 3;
            if (emChamas) classes += ' em-chamas';

            card.className = classes;
            card.style.cursor = "pointer";
            card.style.position = 'relative';
            card.style.flexDirection = 'column';
            card.style.alignItems = 'stretch';
            card.style.padding = '0';
            card.style.gap = '0';
            card.style.overflow = 'hidden';

            const inicial = user.apelido ? user.apelido.charAt(0).toUpperCase() : "?";

            // Ícone SVG de fogo — só aparece quando em chamas
            const fireIcon = emChamas ? `
                <svg style="width:20px;height:20px;flex-shrink:0;animation:fireIconPulse 0.9s ease-in-out infinite alternate;" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" title="${user.streak} cravadas seguidas">
                    <path d="M12 2C12 2 9 6 9 10C9 10 7 8 7 6C7 6 4 9.5 4 13C4 17.418 7.582 21 12 21C16.418 21 20 17.418 20 13C20 8 15 4 12 2Z" fill="#ff6600" opacity="0.9"/>
                    <path d="M12 8C12 8 10 11 10 13C10 13 9 12 9 11C9 11 7.5 13 7.5 15C7.5 16.933 9.567 18.5 12 18.5C14.433 18.5 16.5 16.933 16.5 15C16.5 12 14 9 12 8Z" fill="#ffaa00"/>
                    <path d="M12 13C12 13 11 14.5 11 15.5C11 16.328 11.448 17 12 17C12.552 17 13 16.328 13 15.5C13 14.5 12 13 12 13Z" fill="#ffee88"/>
                </svg>` : '';

            // Barra lateral de fogo — só renderizada quando em chamas,
            // e fica dentro da row principal para não vazar na parte colapsável
            const fireBar = emChamas ? `
                <div style="position:absolute;left:0;top:0;width:5px;height:100%;z-index:3;pointer-events:none;overflow:hidden;">
                    <div style="position:absolute;left:0;right:0;bottom:0;height:100%;background:linear-gradient(to top,#ff2200,#ff6600,#ffaa00,rgba(255,220,0,0));background-size:100% 200%;animation:barGrad 1.4s ease-in-out infinite;"></div>
                </div>` : '';

            card.innerHTML = `
                ${fireBar}
                <div style="position:relative;display:flex;align-items:center;padding:16px 20px;gap:12px;width:100%;box-sizing:border-box;background:inherit;z-index:2;">
                    <div class="posicao-badge" style="flex-shrink:0;">${posicao}º</div>
                    <div class="avatar-pequeno" style="flex-shrink:0;">${inicial}</div>

                    <div class="ranking-info" style="flex:1;min-width:0;display:flex;flex-direction:column;">
                        <p class="ranking-nome" style="margin:0;font-weight:700;color:var(--text);font-size:1.05rem;display:flex;align-items:center;gap:8px;">
                            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block;">${user.apelido}</span>
                            ${isMe ? '<span style="font-size:0.6rem;background:var(--accent);color:white;padding:2px 6px;border-radius:8px;text-transform:uppercase;flex-shrink:0;">Você</span>' : ''}
                        </p>
                        ${emChamas ? `<span style="font-size:0.65rem;font-weight:800;text-transform:uppercase;letter-spacing:0.05em;background:linear-gradient(90deg,#ff6600,#ff2200);color:#fff;padding:2px 8px;border-radius:100px;margin-top:3px;width:fit-content;">${user.streak} cravadas seguidas</span>` : ''}
                    </div>

                    <div class="ranking-pts" style="font-family:'Bebas Neue',sans-serif;font-size:1.6rem;color:${emChamas ? '#ff6b00' : 'var(--accent)'};margin:0;flex-shrink:0;display:flex;align-items:center;gap:6px;">
                        ${fireIcon}${user.pontos || 0}
                    </div>
                    <svg id="icon-${user.id}" style="width:18px;height:18px;color:var(--muted);transition:transform 0.3s ease;flex-shrink:0;margin-left:8px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                </div>

                <div id="stats-${user.id}" style="max-height:0;opacity:0;overflow:hidden;transition:max-height 0.3s ease,opacity 0.3s ease,border-color 0.3s ease;border-top:1px solid transparent;background:rgba(0,0,0,0.02);">
                    <div style="display:flex;justify-content:space-evenly;align-items:center;padding:12px 10px;flex-wrap:wrap;gap:8px;">

                        <button onclick="event.stopPropagation();abrirJogosUsuario('${user.id}','${user.apelido}','cravadas')" style="display:flex;align-items:center;gap:6px;color:var(--success);flex-shrink:0;background:rgba(16,185,129,0.1);border:1px solid rgba(16,185,129,0.3);border-radius:100px;padding:6px 14px;cursor:pointer;transition:background 0.2s;">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                            <span style="font-size:0.75rem;font-weight:800;text-transform:uppercase;">Cravadas</span>
                            <span style="font-size:1.1rem;font-family:'Bebas Neue',sans-serif;margin-left:2px;">${user.cravadas || 0}</span>
                        </button>

                        <button onclick="event.stopPropagation();abrirJogosUsuario('${user.id}','${user.apelido}','parciais')" style="display:flex;align-items:center;gap:6px;color:#f59e0b;flex-shrink:0;background:rgba(245,158,11,0.1);border:1px solid rgba(245,158,11,0.3);border-radius:100px;padding:6px 14px;cursor:pointer;transition:background 0.2s;">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                            <span style="font-size:0.75rem;font-weight:800;text-transform:uppercase;">Parciais</span>
                            <span style="font-size:1.1rem;font-family:'Bebas Neue',sans-serif;margin-left:2px;">${user.parciais || 0}</span>
                        </button>

                    </div>
                </div>
            `;

            card.onclick = () => {
                const statsDiv = document.getElementById(`stats-${user.id}`);
                const icon = document.getElementById(`icon-${user.id}`);
                if (statsDiv.style.maxHeight === '0px' || statsDiv.style.maxHeight === '') {
                    statsDiv.style.maxHeight = emChamas ? '90px' : '60px';
                    statsDiv.style.opacity = '1';
                    statsDiv.style.borderTopColor = 'var(--border)';
                    icon.style.transform = 'rotate(180deg)';
                } else {
                    statsDiv.style.maxHeight = '0px';
                    statsDiv.style.opacity = '0';
                    statsDiv.style.borderTopColor = 'transparent';
                    icon.style.transform = 'rotate(0deg)';
                }
            };

            container.appendChild(card);
            posicao++;
        });
    } catch (error) {
        container.innerHTML = `<div class="empty-state"><p style="color:var(--danger);">Ocorreu um erro ao carregar a classificação.</p></div>`;
    }
};

window.abrirJogosUsuario = async function(userId, apelido, tipo) {
    const modal = document.getElementById('modal-jogos-usuario');
    const titulo = document.getElementById('modal-jogos-titulo');
    const conteudo = document.getElementById('modal-jogos-conteudo');

    const isCravada = tipo === 'cravadas';
    const pontosAlvo = isCravada ? 3 : 1;
    const cor = isCravada ? 'var(--success)' : '#f59e0b';
    const label = isCravada ? 'Cravadas' : 'Parciais';

    titulo.innerHTML = `<span style="font-family:'Bebas Neue',sans-serif;font-size:1.6rem;background:var(--gradient-accent);-webkit-background-clip:text;-webkit-text-fill-color:transparent;">${apelido}</span> — ${label}`;
    conteudo.innerHTML = `<div class="loading-state" style="padding:24px 0;"><svg class="spinner" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="${cor}" stroke-width="2"><circle cx="12" cy="12" r="10" stroke-opacity="0.2"/><path d="M12 2a10 10 0 0 1 10 10" stroke-linecap="round"/></svg><span>Buscando jogos...</span></div>`;
    modal.style.display = 'flex';

    try {
        const q = query(collection(db, "palpites"), where("userId", "==", userId), where("pontosObtidos", "==", pontosAlvo));
        const snap = await getDocs(q);

        if (snap.empty) {
            conteudo.innerHTML = `<div class="empty-state" style="padding:24px 0;"><p>Nenhum jogo ainda.</p></div>`;
            return;
        }

        const palpites = [];
        snap.forEach(d => palpites.push(d.data()));

        const jogosPromises = palpites.map(p => getDoc(doc(db, "jogos", p.jogoId)));
        const jogosDocs = await Promise.all(jogosPromises);

        let html = '';
        jogosDocs.forEach((jogoDoc, i) => {
            if (!jogoDoc.exists()) return;
            const j = jogoDoc.data();
            const p = palpites[i];
            const dataFormatada = j.dataIso ? j.dataIso.split('-').reverse().join('/') : '';

            html += `
            <div style="display:flex;align-items:center;gap:12px;padding:14px 0;border-bottom:1px solid var(--border);">
                <div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex:1;min-width:0;">
                    <img src="${j.bandeiraA}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;border:1px solid var(--border);">
                    <span style="font-size:0.75rem;font-weight:700;text-align:center;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:70px;">${j.timeA}</span>
                </div>
                <div style="display:flex;flex-direction:column;align-items:center;gap:6px;flex-shrink:0;">
                    <div style="display:flex;align-items:center;gap:6px;">
                        <span style="font-family:'Bebas Neue',sans-serif;font-size:1.5rem;color:${cor};">${p.placarA}</span>
                        <span style="color:var(--muted);font-weight:700;font-size:0.9rem;">x</span>
                        <span style="font-family:'Bebas Neue',sans-serif;font-size:1.5rem;color:${cor};">${p.placarB}</span>
                    </div>
                    <span style="font-size:0.65rem;color:var(--muted);font-weight:600;">${dataFormatada}</span>
                    <span style="font-size:0.65rem;color:var(--muted);">Real: ${j.placarRealA} x ${j.placarRealB}</span>
                </div>
                <div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex:1;min-width:0;">
                    <img src="${j.bandeiraB}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;border:1px solid var(--border);">
                    <span style="font-size:0.75rem;font-weight:700;text-align:center;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:70px;">${j.timeB}</span>
                </div>
            </div>`;
        });

        if (!html) {
            conteudo.innerHTML = `<div class="empty-state" style="padding:24px 0;"><p>Nenhum detalhe encontrado.</p></div>`;
        } else {
            conteudo.innerHTML = `<div style="display:flex;flex-direction:column;">${html}</div>`;
            const items = conteudo.querySelectorAll('[style*="border-bottom"]');
            if (items.length) items[items.length - 1].style.borderBottom = 'none';
        }
    } catch(e) {
        conteudo.innerHTML = `<div class="empty-state" style="padding:24px 0;"><p style="color:var(--danger);">Erro ao carregar jogos.</p></div>`;
    }
};

window.fecharModalJogos = function() {
    document.getElementById('modal-jogos-usuario').style.display = 'none';
};

window.onload = () => {
    iniciarAuthUI();
    if (!document.getElementById('modal-jogos-usuario')) {
        const modalHtml = `
        <div class="modal-overlay" id="modal-jogos-usuario" style="display:none;align-items:flex-end;">
            <div class="modal-box" style="margin-bottom:0;border-radius:24px 24px 0 0;padding:24px;padding-bottom:40px;max-height:80vh;display:flex;flex-direction:column;width:100%;max-width:480px;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
                    <p id="modal-jogos-titulo" style="font-size:1rem;font-weight:700;color:var(--text);margin:0;"></p>
                    <button onclick="fecharModalJogos()" style="background:var(--surface2);border:none;border-radius:50%;width:32px;height:32px;color:var(--text);cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>
                </div>
                <div id="modal-jogos-conteudo" style="flex:1;overflow-y:auto;"></div>
            </div>
        </div>`;
        document.body.insertAdjacentHTML('beforeend', modalHtml);
    }
    onAuthStateChanged(auth, () => carregarRanking());
};