import { iniciarAuthUI } from "./auth-ui.js";
import { auth } from "./firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { getCollectionCached } from "./cache.js";
import { skRetrospectiva } from "./skeletons.js";

const RODADAS = {
    '1': { inicio: "2026-06-11", fim: "2026-06-17" },
    '2': { inicio: "2026-06-18", fim: "2026-06-23" },
    '3': { inicio: "2026-06-24", fim: "2026-06-27" },
};

const PALETA = [
    '#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6',
    '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#84cc16',
    '#06b6d4', '#d946ef', '#eab308', '#22c55e', '#a855f7'
];

let charts = {};

function rodadaDoJogo(dataIso) {
    if (!dataIso) return null;
    for (const [num, r] of Object.entries(RODADAS)) {
        if (dataIso >= r.inicio && dataIso <= r.fim) return num;
    }
    return null;
}

function formatarDataCurta(iso) {
    if (!iso) return '';
    const [a, m, d] = iso.split('-');
    return `${d}/${m}`;
}

function cssVar(name, fallback) {
    const v = getComputedStyle(document.body).getPropertyValue(name).trim();
    return v || fallback;
}

async function carregarRetrospectiva() {
    const container = document.getElementById('container-retro');
    if (!container) return;

    if (!container.children.length || container.querySelector('.spinner')) {
        container.innerHTML = skRetrospectiva();
    }

    try {
        const [arrUsuarios, arrJogos, arrPalpites] = await Promise.all([
            getCollectionCached("usuarios"),
            getCollectionCached("jogos"),
            getCollectionCached("palpites")
        ]);

        const usuarios = {};
        arrUsuarios.forEach(d => {
            usuarios[d.id] = {
                uid: d.id,
                apelido: d.apelido || 'Desconhecido',
                pontos: d.pontos || 0
            };
        });

        const jogos = {};
        arrJogos.forEach(d => { jogos[d.id] = d; });

        const palpites = arrPalpites;

        const dados = computar(usuarios, jogos, palpites);
        renderizar(container, dados);
    } catch (error) {
        console.error("Erro ao carregar retrospectiva:", error);
        container.innerHTML = `<div class="empty-state fade-in"><p style="color: var(--danger);">Erro ao carregar a retrospectiva. Verifique sua conexão.</p></div>`;
    }
}

function computar(usuarios, jogos, palpites) {
    const stats = {};
    Object.values(usuarios).forEach(u => {
        stats[u.uid] = {
            uid: u.uid,
            apelido: u.apelido,
            pontos: u.pontos,
            totalPalpites: 0,
            cravadas: 0,
            cravadasUnicas: 0,
            parciais: 0,
            zeros: 0,
            somaGolsPalpite: 0,
            jogosComPalpite: 0,
            maxGolsPalpite: -1,
            empates: 0,
            maiorPontosNumaRodada: 0
        };
    });

    // Cravadores por jogo (para cravadas únicas)
    const cravadoresPorJogo = {};
    palpites.forEach(p => {
        if (p.pontosObtidos === 3) {
            (cravadoresPorJogo[p.jogoId] = cravadoresPorJogo[p.jogoId] || []).push(p.userId);
        }
    });

    // Acertos por jogo (para descobrir mais fácil/difícil)
    const acertosPorJogo = {}; // jogoId -> {cravadas, parciais, total}
    // Distribuição de placares palpitados
    const placaresPalpitados = {}; // "AxB" -> count

    let totalPalpites = 0;
    let totalCravadas = 0;
    let totalParciais = 0;
    let totalEmpatesPalpitados = 0;

    palpites.forEach(p => {
        const s = stats[p.userId];
        if (!s) return;

        s.totalPalpites++;
        totalPalpites++;

        const a = typeof p.placarA === 'number' ? p.placarA : null;
        const b = typeof p.placarB === 'number' ? p.placarB : null;
        if (a !== null && b !== null) {
            const soma = a + b;
            s.somaGolsPalpite += soma;
            s.jogosComPalpite++;
            if (soma > s.maxGolsPalpite) s.maxGolsPalpite = soma;
            if (a === b) { s.empates++; totalEmpatesPalpitados++; }
            const chave = `${a}x${b}`;
            placaresPalpitados[chave] = (placaresPalpitados[chave] || 0) + 1;
        }

        const jogo = jogos[p.jogoId];
        if (jogo && jogo.encerrado) {
            const acc = acertosPorJogo[p.jogoId] = acertosPorJogo[p.jogoId] || { cravadas: 0, parciais: 0, total: 0, jogo };
            acc.total++;
            if (p.pontosObtidos === 3) {
                acc.cravadas++;
                s.cravadas++;
                totalCravadas++;
                if (cravadoresPorJogo[p.jogoId] && cravadoresPorJogo[p.jogoId].length === 1) {
                    s.cravadasUnicas++;
                }
            } else if (p.pontosObtidos === 1) {
                acc.parciais++;
                s.parciais++;
                totalParciais++;
            } else {
                s.zeros++;
            }
        }
    });

    // Pontos por rodada (para "maior pontuação numa única rodada")
    const pontosPorRodada = {}; // uid -> rodada -> pontos
    Object.keys(stats).forEach(uid => { pontosPorRodada[uid] = {}; });
    palpites.forEach(p => {
        const jogo = jogos[p.jogoId];
        if (!jogo || !jogo.encerrado) return;
        const r = rodadaDoJogo(jogo.dataIso);
        if (!r || !stats[p.userId]) return;
        pontosPorRodada[p.userId][r] = (pontosPorRodada[p.userId][r] || 0) + (p.pontosObtidos || 0);
    });
    Object.values(stats).forEach(s => {
        let mx = 0, rd = null;
        for (const [r, pts] of Object.entries(pontosPorRodada[s.uid] || {})) {
            if (pts > mx) { mx = pts; rd = r; }
        }
        s.maiorPontosNumaRodada = mx;
        s.rodadaMaisRendosa = rd;
    });

    Object.values(stats).forEach(s => {
        s.mediaGols = s.jogosComPalpite > 0 ? (s.somaGolsPalpite / s.jogosComPalpite) : 0;
    });

    const comPalpites = Object.values(stats).filter(s => s.totalPalpites > 0);
    const extremos = (arr, key) => {
        if (!arr.length) return { max: [], min: [], maxVal: null, minVal: null };
        const valores = arr.map(s => s[key]);
        const maxVal = Math.max(...valores);
        const minVal = Math.min(...valores);
        const iguais = (a, b) => key === 'mediaGols' ? Math.abs(a - b) < 0.001 : a === b;
        return {
            max: arr.filter(s => iguais(s[key], maxVal)),
            min: arr.filter(s => iguais(s[key], minVal)),
            maxVal,
            minVal
        };
    };

    // ----- Liderança por DIA (pontos acumulados por dia com jogo encerrado) -----
    // Coleta dias únicos de jogos encerrados ordenados
    const diasSet = new Set();
    Object.values(jogos).forEach(j => {
        if (j.encerrado && j.dataIso) diasSet.add(j.dataIso);
    });
    const diasOrdenados = [...diasSet].sort();

    // pontos por dia por usuário
    const pontosPorDia = {}; // uid -> dia -> pontos
    Object.keys(stats).forEach(uid => { pontosPorDia[uid] = {}; });
    palpites.forEach(p => {
        const jogo = jogos[p.jogoId];
        if (!jogo || !jogo.encerrado || !jogo.dataIso) return;
        if (!stats[p.userId]) return;
        pontosPorDia[p.userId][jogo.dataIso] = (pontosPorDia[p.userId][jogo.dataIso] || 0) + (p.pontosObtidos || 0);
    });

    const datasetsDia = comPalpites.map((s, i) => {
        let acc = 0;
        const data = diasOrdenados.map(d => {
            acc += (pontosPorDia[s.uid][d] || 0);
            return acc;
        });
        const cor = PALETA[i % PALETA.length];
        return {
            label: s.apelido, data,
            borderColor: cor, backgroundColor: cor + '22',
            tension: 0.35, borderWidth: 2.5, pointRadius: 3, pointHoverRadius: 6,
            totalFinal: data[data.length - 1] || 0
        };
    }).sort((a, b) => b.totalFinal - a.totalFinal);

    // ----- Curiosidades -----
    // 1. Jogo mais fácil/difícil (com pelo menos 2 palpites)
    let jogoMaisFacil = null, jogoMaisDificil = null;
    let maxAcerto = -1, minAcerto = 2;
    Object.values(acertosPorJogo).forEach(acc => {
        if (acc.total < 2) return;
        const taxa = (acc.cravadas + acc.parciais * 0.5) / acc.total; // taxa ponderada
        if (taxa > maxAcerto) { maxAcerto = taxa; jogoMaisFacil = { ...acc, taxa }; }
        if (taxa < minAcerto) { minAcerto = taxa; jogoMaisDificil = { ...acc, taxa }; }
    });

    // 2. Dia mais cravado (em valor absoluto)
    const cravadasPorDia = {};
    palpites.forEach(p => {
        if (p.pontosObtidos !== 3) return;
        const jogo = jogos[p.jogoId];
        if (!jogo || !jogo.dataIso) return;
        cravadasPorDia[jogo.dataIso] = (cravadasPorDia[jogo.dataIso] || 0) + 1;
    });
    let diaMaisCravado = null, qtdDia = 0;
    Object.entries(cravadasPorDia).forEach(([d, q]) => { if (q > qtdDia) { qtdDia = q; diaMaisCravado = d; } });

    // 3. Placar mais palpitado
    let placarTop = null, placarTopQtd = 0;
    Object.entries(placaresPalpitados).forEach(([k, v]) => { if (v > placarTopQtd) { placarTopQtd = v; placarTop = k; } });

    // 4. Maior pontuação em uma única rodada (entre todos)
    let maxPtsRodada = 0;
    Object.values(stats).forEach(s => {
        if (s.maiorPontosNumaRodada > maxPtsRodada) maxPtsRodada = s.maiorPontosNumaRodada;
    });
    const recordeRodadaUsuarios = Object.values(stats)
        .filter(s => s.maiorPontosNumaRodada === maxPtsRodada && maxPtsRodada > 0)
        .map(s => ({ apelido: s.apelido, rodada: s.rodadaMaisRendosa }));
    const recordeRodada = { pts: maxPtsRodada, usuarios: recordeRodadaUsuarios };

    // 5. Palpite mais ousado (maior soma de gols num único palpite)
    let maxSomaPalpite = -1;
    palpites.forEach(p => {
        const a = p.placarA, b = p.placarB;
        if (typeof a !== 'number' || typeof b !== 'number') return;
        const soma = a + b;
        if (soma > maxSomaPalpite) maxSomaPalpite = soma;
    });
    const palpitesOusados = [];
    if (maxSomaPalpite >= 0) {
        palpites.forEach(p => {
            const a = p.placarA, b = p.placarB;
            if (typeof a !== 'number' || typeof b !== 'number') return;
            if (a + b !== maxSomaPalpite) return;
            const u = usuarios[p.userId];
            palpitesOusados.push({
                apelido: u ? u.apelido : '-',
                a, b,
                jogo: jogos[p.jogoId] || null
            });
        });
    }
    const palpiteOusado = { soma: maxSomaPalpite, palpites: palpitesOusados };

    // 6. Pódio top-3 (por pontos do user)
    const listaRanking = comPalpites
        .map(s => ({
            uid: s.uid,
            apelido: s.apelido,
            pontos: s.pontos,
            cravadas: s.cravadas,
            parciais: s.parciais
        }))
        .sort((a, b) => {
            if (b.pontos !== a.pontos) return b.pontos - a.pontos;
            if (b.cravadas !== a.cravadas) return b.cravadas - a.cravadas;
            if (b.parciais !== a.parciais) return b.parciais - a.parciais;
            return a.apelido.localeCompare(b.apelido);
        });

    let currentRank = 1;
    for (let i = 0; i < listaRanking.length; i++) {
        if (i > 0) {
            const prev = listaRanking[i - 1];
            const curr = listaRanking[i];
            if (curr.pontos !== prev.pontos || curr.cravadas !== prev.cravadas || curr.parciais !== prev.parciais) {
                currentRank = i + 1;
            }
        }
        listaRanking[i].posicao = currentRank;
    }

    const podio = listaRanking.slice(0, 3);
    const rankingRestante = listaRanking.filter(u => u.posicao > 3);

    // ----- Maior sequência de streak (cravadas consecutivas) -----
    const jogosEncerradosOrd = Object.values(jogos)
        .filter(j => j.encerrado)
        .sort((a, b) => (a.dataIso + 'T' + a.horario).localeCompare(b.dataIso + 'T' + b.horario));

    const palpitesMap = {};
    palpites.forEach(p => {
        if (!palpitesMap[p.userId]) palpitesMap[p.userId] = {};
        palpitesMap[p.userId][p.jogoId] = p.pontosObtidos;
    });

    let maiorStreakValor = 0;
    Object.values(stats).forEach(s => {
        let atual = 0;
        let max = 0;
        jogosEncerradosOrd.forEach(jogo => {
            const pts = palpitesMap[s.uid]?.[jogo.id];
            if (pts === 3) {
                atual++;
                if (atual > max) max = atual;
            } else {
                atual = 0;
            }
        });
        s.maiorStreak = max;
        if (max > maiorStreakValor) maiorStreakValor = max;
    });

    const usuariosMaiorStreak = Object.values(stats)
        .filter(s => s.maiorStreak === maiorStreakValor && maiorStreakValor > 0)
        .map(s => s.apelido);

    const maiorStreak = {
        valor: maiorStreakValor,
        apelidos: usuariosMaiorStreak
    };

    // ----- Extremos das métricas pedidas -----
    const exCravadas = extremos(comPalpites, 'cravadas');
    const exCravadasUnicas = extremos(comPalpites, 'cravadasUnicas');
    const exParciais = extremos(comPalpites, 'parciais');
    const exMedia = extremos(comPalpites, 'mediaGols');

    // Jogos encerrados (para o hero)
    const jogosEncerrados = Object.values(jogos).filter(j => j.encerrado).length;
    const taxaCravada = totalPalpites > 0 ? Math.round((totalCravadas / totalPalpites) * 100) : 0;
    const taxaEmpates = totalPalpites > 0 ? Math.round((totalEmpatesPalpitados / totalPalpites) * 100) : 0;

    return {
        hero: { totalPalpites, totalCravadas, jogosEncerrados, taxaCravada },
        podio,
        rankingRestante,
        maxPosicaoRanking: listaRanking.length > 0 ? listaRanking[listaRanking.length - 1].posicao : -1,
        ptsLider: listaRanking.length > 0 ? listaRanking[0].pontos : 0,
        maiorStreak,
        dias: diasOrdenados.map(formatarDataCurta),
        datasetsDia,
        exCravadas, exCravadasUnicas, exParciais, exMedia,
        totalParciais,
        curiosidades: {
            jogoMaisFacil, jogoMaisDificil,
            diaMaisCravado, qtdDia,
            placarTop, placarTopQtd,
            recordeRodada,
            palpiteOusado,
            taxaEmpates
        }
    };
}

function renderizar(container, d) {
    const svg = {
        chart: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>`,
        target: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>`,
        unique: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15 8.5 22 9.3 17 14 18.2 21 12 17.8 5.8 21 7 14 2 9.3 9 8.5 12 2"/></svg>`,
        half: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
        ball: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m12 2 2.5 5 5.5.8-4 3.9.9 5.5L12 14.7 7.1 17.2 8 11.7 4 7.8 9.5 7Z"/></svg>`,
        rocket: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/></svg>`,
        flame: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`,
        zap: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
        smile: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>`,
        snow: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="12" x2="22" y2="12"/><line x1="12" y1="2" x2="12" y2="22"/><path d="m20 16-4-4 4-4"/><path d="m4 8 4 4-4 4"/><path d="m16 4-4 4-4-4"/><path d="m8 20 4-4 4 4"/></svg>`,
        handshake: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/></svg>`,
        check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`
    };

    const medalSvg = (fill, stroke) =>
        `<svg width="18" height="18" viewBox="0 0 24 24" fill="${fill}" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>`;

    const curioIcon = (icon) => `<span class="retro-curio-icon">${icon}</span>`;

    const rankingRestanteHtml = (() => {
        if (!d.rankingRestante || d.rankingRestante.length === 0) return '';
        const svgLanterna = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2h8l1 4H7l1-4z"/><path d="M7 6v12h10V6"/><path d="M8 18h8v2H8z"/><line x1="12" y1="6" x2="12" y2="18"/></svg>`;

        const itens = d.rankingRestante.map((u, index) => {
            const isCurrentUser = auth.currentUser && auth.currentUser.uid === u.uid;
            const isLanterna = u.posicao === d.maxPosicaoRanking && d.rankingRestante.length > 0 && u.pontos < d.ptsLider;

            let rowClass = 'ranking-item fade-in';
            if (isCurrentUser) rowClass += ' is-me';
            if (isLanterna) rowClass += ' lanterna';

            let badgeHtml = '';
            if (isLanterna) badgeHtml = `<span class="lanterna-tag">${svgLanterna} Lanterna</span>`;
            if (isCurrentUser) {
                badgeHtml += `<span style="font-size: 0.65rem; font-weight: 800; background: var(--text); color: var(--surface); padding: 4px 8px; border-radius: 6px; margin-left: 6px;">VOCÊ</span>`;
            }

            const inicial = u.apelido.charAt(0).toUpperCase();

            return `
                <div class="${rowClass}" style="animation-delay: ${index * 0.04}s;">
                    <div class="posicao-badge" style="display: flex; justify-content: center;">
                        <span style="font-size: 1.2rem; font-weight: bold; color: var(--muted);">${u.posicao}º</span>
                    </div>
                    <div class="avatar-pequeno">${inicial}</div>
                    <div class="ranking-info">
                        <h3 class="ranking-nome">${u.apelido} ${badgeHtml}</h3>
                        <span style="font-size: 0.8rem; color: var(--muted); font-weight: 500;">
                            ${u.cravadas} cravadas | ${u.parciais} parciais
                        </span>
                    </div>
                    <div class="ranking-pts">${u.pontos}</div>
                </div>
            `;
        }).join('');

        return `<div class="ranking-list retro-ranking-restante">${itens}</div>`;
    })();

    // Pódio
    const podiumHtml = (() => {
        if (d.podio.length === 0) return '';
        const order = [d.podio[1], d.podio[0], d.podio[2]];
        const classes = ['p2', 'p1', 'p3'];
        const medals = [
            medalSvg('#f3f4f6', '#9ca3af'),
            medalSvg('#fef08a', '#ca8a04'),
            medalSvg('#fed7aa', '#c2410c')
        ];
        return `
            <div class="retro-podium">
                ${order.map((u, i) => {
                    if (!u) return `<div></div>`;
                    return `
                        <div class="retro-podium-spot ${classes[i]}">
                            <div class="medal">${medals[i]}</div>
                            <div class="av">${u.apelido.charAt(0).toUpperCase()}</div>
                            <div class="nome">${u.apelido}</div>
                            <div class="pts">${u.pontos} pts</div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    })();

    const heroHtml = `
        <div class="retro-hero">
            <h2 class="retro-hero-titulo">Retrospectiva</h2>
            <p class="retro-hero-sub">Tudo o que rolou no nosso bolão até agora</p>
            <div class="retro-hero-stats">
                <div class="retro-hero-stat"><span class="v" data-count="${d.hero.totalPalpites}">0</span><span class="l">Palpites</span></div>
                <div class="retro-hero-stat"><span class="v" data-count="${d.hero.totalCravadas}">0</span><span class="l">Cravadas</span></div>
                <div class="retro-hero-stat"><span class="v" data-count="${d.hero.jogosEncerrados}">0</span><span class="l">Jogos</span></div>
                <div class="retro-hero-stat"><span class="v" data-count="${d.hero.taxaCravada}" data-suffix="%">0%</span><span class="l">Cravada</span></div>
            </div>
        </div>
    `;

    const extremoCard = (titulo, icone, ex, fmt, tema = '', fx = '') => {
        if (!ex.max || ex.max.length === 0) {
            return `
            <div class="retro-card ${tema}">
                <div class="retro-card-header">
                    <div class="retro-card-icon">${icone}</div>
                    <span class="retro-card-titulo">${titulo}</span>
                </div>
                <p style="font-size:0.9rem;color:var(--muted);margin:0;">Sem dados ainda.</p>
            </div>`;
        }

        const renderRow = (tipo, users) => {
            const cls = tipo === 'max' ? 'max' : 'min';
            return `
            <div class="retro-extremo-row ${cls}">
                <div class="retro-extremo-lado">
                    <div class="retro-extremo-nomes">
                        ${users.map(u => `<span class="retro-extremo-nome">${u.apelido}</span>`).join('')}
                    </div>
                </div>
                <span class="retro-extremo-valor">${fmt(users[0])}</span>
            </div>`;
        };

        const iguaisValores = ex.maxVal === ex.minVal ||
            (typeof ex.maxVal === 'number' && Math.abs(ex.maxVal - ex.minVal) < 0.001);

        return `
        <div class="retro-card ${tema}">
            ${fx}
            <div class="retro-card-header">
                <div class="retro-card-icon">${icone}</div>
                <span class="retro-card-titulo">${titulo}</span>
            </div>
            ${renderRow('max', ex.max)}
            ${iguaisValores ? '' : renderRow('min', ex.min)}
        </div>`;
    };

    const formatarPalpiteOusado = (p) => {
        if (p.jogo) return `${p.apelido}: ${p.jogo.timeA} ${p.a} x ${p.b} ${p.jogo.timeB}`;
        return `${p.apelido}: ${p.a} x ${p.b}`;
    };

    // Curiosidades
    const c = d.curiosidades;
    const jogoFacilTxt = c.jogoMaisFacil ? `${c.jogoMaisFacil.jogo.timeA} x ${c.jogoMaisFacil.jogo.timeB}` : '—';
    const jogoDifTxt = c.jogoMaisDificil ? `${c.jogoMaisDificil.jogo.timeA} x ${c.jogoMaisDificil.jogo.timeB}` : '—';

    const recordeRodadaSub = c.recordeRodada.usuarios.length
        ? c.recordeRodada.usuarios.map(u => `${u.apelido} (Rod. ${u.rodada ?? '-'})`).join(' • ')
        : 'sem recorde ainda';

    const palpiteOusadoSub = c.palpiteOusado.palpites.length
        ? c.palpiteOusado.palpites.map(formatarPalpiteOusado).join(' • ')
        : 'sem dados';

    const curiosidadesHtml = `
        <div class="retro-curiosidades">
            <div class="retro-curio theme-fire">
                <span class="retro-curio-fx fx-fire"><span class="flame f1"></span><span class="flame f2"></span><span class="flame f3"></span></span>
                ${curioIcon(svg.flame)}
                <span class="retro-curio-label">Maior sequência de streak</span>
                <span class="retro-curio-valor">${d.maiorStreak.valor > 0 ? d.maiorStreak.valor + ' cravadas' : '—'}</span>
                <span class="retro-curio-sub">${d.maiorStreak.apelidos.length ? d.maiorStreak.apelidos.join(', ') : 'sem sequência ainda'}</span>
            </div>
            <div class="retro-curio theme-rocket">
                <span class="retro-curio-fx fx-rocket"><span class="trail"></span></span>
                ${curioIcon(svg.rocket)}
                <span class="retro-curio-label">Recorde de rodada</span>
                <span class="retro-curio-valor">${c.recordeRodada.pts} pts</span>
                <span class="retro-curio-sub">${recordeRodadaSub}</span>
            </div>
            <div class="retro-curio theme-flame">
                <span class="retro-curio-fx fx-spark"><span class="sp s1"></span><span class="sp s2"></span><span class="sp s3"></span></span>
                ${curioIcon(svg.flame)}
                <span class="retro-curio-label">Dia de mais cravadas</span>
                <span class="retro-curio-valor">${c.qtdDia}</span>
                <span class="retro-curio-sub">${c.diaMaisCravado ? formatarDataCurta(c.diaMaisCravado) : 'sem dados'}</span>
            </div>
            <div class="retro-curio theme-target">
                <span class="retro-curio-fx fx-target"><span class="ring"></span><span class="ring r2"></span></span>
                ${curioIcon(svg.target)}
                <span class="retro-curio-label">Placar mais palpitado</span>
                <span class="retro-curio-valor">${c.placarTop || '—'}</span>
                <span class="retro-curio-sub">${c.placarTopQtd} vezes</span>
            </div>
            <div class="retro-curio theme-zap">
                <span class="retro-curio-fx fx-zap"><span class="bolt"></span><span class="flash"></span></span>
                ${curioIcon(svg.zap)}
                <span class="retro-curio-label">Palpite mais ousado</span>
                <span class="retro-curio-valor">${c.palpiteOusado.soma >= 0 ? c.palpiteOusado.soma + ' gols' : '—'}</span>
                <span class="retro-curio-sub">${palpiteOusadoSub}</span>
            </div>
            <div class="retro-curio theme-smile">
                ${curioIcon(svg.smile)}
                <span class="retro-curio-label">Jogo mais "fácil"</span>
                <span class="retro-curio-valor">${jogoFacilTxt}</span>
                <span class="retro-curio-sub">${c.jogoMaisFacil ? c.jogoMaisFacil.cravadas + ' cravadas / ' + c.jogoMaisFacil.total + ' palpites' : ''}</span>
            </div>
            <div class="retro-curio theme-snow">
                <span class="retro-curio-fx fx-snow"><span class="flake fk1"></span><span class="flake fk2"></span><span class="flake fk3"></span></span>
                ${curioIcon(svg.snow)}
                <span class="retro-curio-label">Jogo mais difícil</span>
                <span class="retro-curio-valor">${jogoDifTxt}</span>
                <span class="retro-curio-sub">${c.jogoMaisDificil ? c.jogoMaisDificil.cravadas + ' cravadas / ' + c.jogoMaisDificil.total + ' palpites' : ''}</span>
            </div>
            <div class="retro-curio theme-handshake">
                ${curioIcon(svg.handshake)}
                <span class="retro-curio-label">Empate predileto</span>
                <span class="retro-curio-valor">${c.taxaEmpates}%</span>
                <span class="retro-curio-sub">dos palpites são empate</span>
            </div>
            <div class="retro-curio theme-check">
                ${curioIcon(svg.check)}
                <span class="retro-curio-label">Acertos parciais</span>
                <span class="retro-curio-valor">${d.totalParciais}</span>
                <span class="retro-curio-sub">no bolão inteiro</span>
            </div>
        </div>
    `;

    const html = `
        ${heroHtml}

        <h3 class="retro-section-title">Evolução</h3>

        <div class="retro-card theme-chart">
            <span class="retro-card-fx fx-chart"></span>
            <div class="retro-card-header">
                <div class="retro-card-icon">${svg.chart}</div>
                <span class="retro-card-titulo">Liderança por dia (pontos acumulados)</span>
            </div>
            <div class="retro-grafico-wrap"><canvas id="graf-dia"></canvas></div>
        </div>

        <h3 class="retro-section-title">Destaques individuais</h3>

        ${extremoCard('Cravadas', svg.target, d.exCravadas, s => `${s.cravadas}`, 'theme-bullseye', '<span class="retro-card-fx fx-bullseye"><span class="dart"></span><span class="bull-ring"></span><span class="bull-ring br2"></span></span>')}
        ${extremoCard('Cravadas únicas', svg.unique, d.exCravadasUnicas, s => `${s.cravadasUnicas}`, 'theme-star', '<span class="retro-card-fx fx-star"><span class="star-spark sp1"></span><span class="star-spark sp2"></span><span class="star-spark sp3"></span><span class="star-spark sp4"></span></span>')}
        ${extremoCard('Acertos parciais', svg.half, d.exParciais, s => `${s.parciais}`, 'theme-check-card', '<span class="retro-card-fx fx-check-card"></span>')}
        ${extremoCard('Média de gols nos palpites', svg.ball, d.exMedia, s => `${s.mediaGols.toFixed(2)}`, 'theme-ball', '<span class="retro-card-fx fx-ball"></span>')}

        <h3 class="retro-section-title">Curiosidades</h3>
        ${curiosidadesHtml}
    `;

    container.innerHTML = html;

    // Anima contadores do hero
    animarContadores(container);

    // Gráficos
    renderGraficos(d);
}

function animarContadores(container) {
    const els = container.querySelectorAll('.retro-hero-stat .v');
    els.forEach(el => {
        const final = parseFloat(el.dataset.count) || 0;
        const suffix = el.dataset.suffix || '';
        const dur = 1100;
        const start = performance.now();
        const ease = t => 1 - Math.pow(1 - t, 3);
        function step(now) {
            const t = Math.min(1, (now - start) / dur);
            const val = Math.round(final * ease(t));
            el.textContent = val + suffix;
            if (t < 1) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
    });
}

function destruirCharts() {
    Object.values(charts).forEach(c => { try { c.destroy(); } catch(e){} });
    charts = {};
}

function renderGraficos(d) {
    if (!window.Chart) return;
    destruirCharts();

    const corTexto = cssVar('--text', '#111827');
    const corMuted = cssVar('--muted', '#6b7280');
    const corGrid = cssVar('--border', '#e5e7eb');

    const ctxDia = document.getElementById('graf-dia');
    if (ctxDia && d.dias.length > 0) {
        const datasetsSemHover = d.datasetsDia.map(ds => ({
            ...ds,
            pointHoverRadius: 0,
            pointHitRadius: 0,
            hoverBorderWidth: 0
        }));

        charts.dia = new Chart(ctxDia, {
            type: 'line',
            data: { labels: d.dias, datasets: datasetsSemHover },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: { duration: 900, easing: 'easeOutQuart' },
                interaction: { mode: null, intersect: false },
                hover: { mode: null },
                events: ['mousemove', 'mouseout', 'click', 'touchstart', 'touchmove'],
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: {
                            color: corTexto,
                            boxWidth: 10, boxHeight: 10,
                            padding: 10,
                            usePointStyle: true,
                            font: { size: 11, family: "'DM Sans', sans-serif", weight: '600' }
                        }
                    },
                    tooltip: { enabled: false }
                },
                elements: {
                    line: { hoverBorderWidth: 0 },
                    point: { hoverRadius: 0, hitRadius: 0 }
                },
                scales: {
                    x: { ticks: { color: corMuted, font: { size: 11 } }, grid: { color: corGrid, drawBorder: false } },
                    y: {
                        beginAtZero: true,
                        ticks: { color: corMuted, font: { size: 11 }, precision: 0 },
                        grid: { color: corGrid, drawBorder: false },
                        title: { display: true, text: 'Pontos acumulados', color: corMuted, font: { size: 11, weight: '700' } }
                    }
                }
            }
        });
    }
}

window.onload = () => {
    iniciarAuthUI();
    let jaCarregou = false;
    onAuthStateChanged(auth, () => {
        if (jaCarregou) return;
        jaCarregou = true;
        carregarRetrospectiva();
    });
};
