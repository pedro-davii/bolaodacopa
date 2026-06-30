import { auth, db } from "./firebase.js";  
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";  
import { collection, addDoc, getDocs, doc, updateDoc, getDoc, deleteDoc, query, orderBy, where, writeBatch } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js"; 

onAuthStateChanged(auth, async user => {      
    if (!user) {          
        window.location.href = "index.html";          
        return;     
    }           
    try {         
        const adminDoc = await getDoc(doc(db, "admins", user.uid));                  
        if (!adminDoc.exists()) {             
            alert("Acesso Negado! Área restrita para administradores.");              
            window.location.href = "index.html";          
        } else {              
            document.body.style.display = "flex";              
            carregarJogosLista();              
            carregarUsuariosLista();          
        }     
    } catch (error) {         
        alert("Acesso Negado! Falha na verificação de segurança.");         
        window.location.href = "index.html";     
    } 
});

window.mudarTab = function(tabName) {      
    document.querySelectorAll('.admin-sec').forEach(el => el.style.display = 'none');      
    document.querySelectorAll('.tab-btn').forEach(el => el.className = 'tab-btn tab-inactive');           
    document.getElementById(`sec-${tabName}`).style.display = 'flex';      
    document.getElementById(`tab-btn-${tabName}`).className = 'tab-btn tab-active';  
};

window.fecharModais = function() {      
    document.getElementById('modal-encerrar').style.display = 'none';      
    document.getElementById('modal-editar').style.display = 'none';  
};

function showMensagem(idErro, idSucesso, msg, isSuccess = false) {      
    const elErro = document.getElementById(idErro);      
    const elSucesso = document.getElementById(idSucesso);      
    elErro.style.display = 'none'; elSucesso.style.display = 'none';           
    if (!msg) return;      
    if (isSuccess) {          
        elSucesso.textContent = msg; elSucesso.style.display = 'block';      
    } else {          
        elErro.textContent = msg; elErro.style.display = 'block';      
    }  
}

// ==========================================
// MOTOR DE CÁLCULO DE STREAKS
// ==========================================
async function atualizarStreaksGlobais() {
    try {
        // Pega apenas jogos encerrados
        const snapJogos = await getDocs(query(collection(db, "jogos"), where("encerrado", "==", true)));
        let jogos = [];
        snapJogos.forEach(d => jogos.push({ id: d.id, ...d.data() }));

        // Ordena do mais recente (último que acabou) para o mais antigo
        jogos.sort((a, b) => {
            const dataA = a.timestamp && a.timestamp.toDate ? a.timestamp.toDate() : new Date(`${a.dataIso}T${a.horario}:00-03:00`);
            const dataB = b.timestamp && b.timestamp.toDate ? b.timestamp.toDate() : new Date(`${b.dataIso}T${b.horario}:00-03:00`);
            return dataB - dataA;
        });

        // Pega todos os palpites
        const snapPalpites = await getDocs(collection(db, "palpites"));
        let palpitesPorUser = {};
        snapPalpites.forEach(d => {
            const p = d.data();
            if (!palpitesPorUser[p.userId]) palpitesPorUser[p.userId] = {};
            palpitesPorUser[p.userId][p.jogoId] = p.pontosObtidos;
        });

        const snapUsers = await getDocs(collection(db, "usuarios"));
        const batch = writeBatch(db);

        // Calcula o streak para cada utilizador
        snapUsers.forEach(uDoc => {
            const uid = uDoc.id;
            const palpites = palpitesPorUser[uid] || {};
            let streak = 0;

            for (const jogo of jogos) {
                const pts = palpites[jogo.id];
                if (pts === 3) {
                    streak++;
                } else {
                    // Errou o placar, fez apenas 1 ponto, ou nem sequer apostou: a sequência acaba
                    break; 
                }
            }
            batch.update(uDoc.ref, { streak: streak });
        });

        await batch.commit();
    } catch (e) {
        console.error("Erro ao atualizar o fogo das streaks:", e);
    }
}

// ==========================================  
// JOGOS E ENCERRAMENTOS
// ==========================================  
window.inserirJogo = async function () {      
    const dataIso = document.getElementById('jogo-data').value;     
    const horario = document.getElementById('jogo-hora').value;          
    showMensagem('erro-admin', 'sucesso-admin', '');      
    if (!dataIso || !horario || !document.getElementById('jogo-timeA').value || !document.getElementById('jogo-timeB').value) {          
        return showMensagem('erro-admin', 'sucesso-admin', 'Preencha todos os campos obrigatórios!');      
    }      
    const timestampDataHora = new Date(`${dataIso}T${horario}:00-03:00`);     
    const obj = {          
        fase: document.getElementById('jogo-fase').value,          
        grupo: document.getElementById('jogo-grupo').value.trim().toUpperCase(),          
        dataIso: dataIso,          
        horario: horario,          
        timestamp: timestampDataHora, 
        timeA: document.getElementById('jogo-timeA').value.trim(),          
        bandeiraA: document.getElementById('jogo-bandeiraA').value.trim(),          
        timeB: document.getElementById('jogo-timeB').value.trim(),          
        bandeiraB: document.getElementById('jogo-bandeiraB').value.trim(),          
        criadoEm: new Date().toISOString()      
    };           
    const btn = document.getElementById('btn-inserir');      
    btn.textContent = 'Salvando...'; btn.disabled = true;           
    try {          
        await addDoc(collection(db, "jogos"), obj);          
        showMensagem('erro-admin', 'sucesso-admin', `Jogo cadastrado com sucesso!`, true);          
        ['timeA', 'bandeiraA', 'timeB', 'bandeiraB'].forEach(id => document.getElementById('jogo-'+id).value = '');          
        carregarJogosLista();      
    } catch (e) {          
        showMensagem('erro-admin', 'sucesso-admin', 'Erro ao salvar. Verifique o console.');      
    } finally {          
        btn.textContent = 'SALVAR JOGO NO BANCO'; btn.disabled = false;      
    }  
};

async function carregarJogosLista() {      
    const container = document.getElementById('admin-lista-jogos');      
    try {          
        const q = query(collection(db, "jogos"), orderBy("dataIso", "desc"));          
        const snap = await getDocs(q);          
        container.innerHTML = '';                   
        const gruposSet = new Set();          
        const datasSet = new Set();                   
        snap.forEach(doc => {              
            const j = { id: doc.id, ...doc.data() };                           
            if(j.grupo) gruposSet.add(j.grupo);              
            datasSet.add(j.dataIso);                           
            const status = j.encerrado ? `<span style="color:var(--danger); font-weight:bold; font-size:0.8rem;">ENCERRADO (${j.placarRealA}x${j.placarRealB})</span>` : `<span style="color:var(--success); font-weight:bold; font-size:0.8rem;">EM ABERTO</span>`;                           
            const card = document.createElement('div');              
            card.className = 'jogo-card filtro-item';              
            card.style.maxWidth = '100%';                           
            card.setAttribute('data-grupo', j.grupo || '');              
            card.setAttribute('data-data', j.dataIso);              
            card.setAttribute('data-status', j.encerrado ? 'encerrado' : 'aberto');                           
            const legendaGrupo = j.grupo ? `Grupo ${j.grupo}` : `Fase Final`;              
            card.innerHTML = `                  
                <div style="display:flex; justify-content:space-between; align-items:center;">                      
                    <span class="hora-tag">${legendaGrupo} - ${j.dataIso.split('-').reverse().join('/')} às ${j.horario}</span>                      
                    ${status}                  
                </div>                  
                <div style="display:flex; justify-content:space-between; align-items:center; font-weight:bold; font-size:1.2rem; margin:16px 0;">                      
                    <div style="display:flex; align-items:center; gap:8px;"><img src="${j.bandeiraA}" style="width:30px; border-radius:4px;"> ${j.timeA}</div>                      
                    <span style="color:var(--muted)">X</span>                      
                    <div style="display:flex; align-items:center; gap:8px;">${j.timeB} <img src="${j.bandeiraB}" style="width:30px; border-radius:4px;"></div>                  
                </div>                  
                <div style="display:flex; gap:8px; flex-wrap:wrap;">                      
                    ${!j.encerrado ? `<button class="btn-primary" onclick="prepararEncerrar('${j.id}', '${j.timeA}', '${j.timeB}')" style="flex:1; padding:10px;">PONTUAR</button>` : ''}                      
                    <button class="btn-ghost" onclick="prepararEditarJogo('${j.id}')" style="flex:1; padding:10px;">Editar</button>                      
                    <button class="btn-danger" onclick="deletarJogoCompleto('${j.id}')" style="flex:1; padding:10px;">Excluir Jogo</button>                  
                </div>              `;              
            container.appendChild(card);          
        });                   
        const selectGrupo = document.getElementById('filtro-grupo');          
        const selectData = document.getElementById('filtro-data');          
        const valGrupo = selectGrupo.value;          
        const valData = selectData.value;                   
        selectGrupo.innerHTML = '<option value="todos">Todos os Grupos</option>';          
        Array.from(gruposSet).sort().forEach(g => { selectGrupo.innerHTML += `<option value="${g}">Grupo ${g}</option>`; });                   
        selectData.innerHTML = '<option value="todos">Todas as Datas</option>';          
        Array.from(datasSet).sort().forEach(d => { const dataFormatada = d.split('-').reverse().join('/'); selectData.innerHTML += `<option value="${d}">${dataFormatada}</option>`; });                   
        selectGrupo.value = valGrupo || 'todos';          
        selectData.value = valData || 'todos';          
        filtrarJogos();      
    } catch (e) { console.error(e); }  
}

window.filtrarJogos = function() {      
    const fGrupo = document.getElementById('filtro-grupo').value;      
    const fData = document.getElementById('filtro-data').value;      
    const fStatus = document.getElementById('filtro-status').value;           
    document.querySelectorAll('.filtro-item').forEach(card => {          
        const g = card.getAttribute('data-grupo');          
        const d = card.getAttribute('data-data');          
        const s = card.getAttribute('data-status');                   
        const matchG = (fGrupo === 'todos' || g === fGrupo);          
        const matchD = (fData === 'todos' || d === fData);          
        const matchS = (fStatus === 'todos' || s === fStatus);                   
        if (matchG && matchD && matchS) card.style.display = 'flex';          
        else card.style.display = 'none';          
    });  
};

window.prepararEncerrar = function(id, timeA, timeB) {      
    document.getElementById('encerrar-id').value = id;      
    document.getElementById('lbl-timeA').textContent = timeA;      
    document.getElementById('lbl-timeB').textContent = timeB;      
    document.getElementById('real-A').value = '';      
    document.getElementById('real-B').value = '';      
    document.getElementById('modal-encerrar').style.display = 'flex';  
};

window.confirmarEncerramento = async function() {      
    const id = document.getElementById('encerrar-id').value;      
    const realA = parseInt(document.getElementById('real-A').value);      
    const realB = parseInt(document.getElementById('real-B').value);      
    const btn = document.getElementById('btn-confirmar-encerrar');           
    if (isNaN(realA) || isNaN(realB)) return alert("Preencha o placar corretamente.");           
    btn.textContent = 'Processando com Segurança...'; btn.disabled = true;      
    try {          
        const batch = writeBatch(db);         
        const jogoRef = doc(db, "jogos", id);         
        batch.update(jogoRef, { encerrado: true, placarRealA: realA, placarRealB: realB });                   
        const snapPalpites = await getDocs(query(collection(db, "palpites"), where("jogoId", "==", id)));          
        const pontosPorUser = {};          
        snapPalpites.forEach(docPalp => {              
            const p = docPalp.data();              
            let pontos = 0;              
            if (p.placarA === realA && p.placarB === realB) pontos = 3;              
            else if (Math.sign(p.placarA - p.placarB) === Math.sign(realA - realB)) pontos = 1;                           
            pontosPorUser[p.userId] = pontos;              
            batch.update(docPalp.ref, { pontosObtidos: pontos });          
        });                   
        for (const userId in pontosPorUser) {              
            const pts = pontosPorUser[userId];              
            if (pts > 0) {                  
                const userRef = doc(db, "usuarios", userId);                  
                const userSnap = await getDoc(userRef);                  
                if (userSnap.exists()) {                      
                    const data = userSnap.data();                      
                    batch.update(userRef, {                          
                        pontos: (data.pontos || 0) + pts,                          
                        cravadas: (data.cravadas || 0) + (pts === 3 ? 1 : 0),                          
                        parciais: (data.parciais || 0) + (pts === 1 ? 1 : 0)                      
                    });                  
                }              
            }          
        }          
        await batch.commit(); 
        await atualizarStreaksGlobais(); // RECALCULA O FOGO AQUI!
        
        fecharModais();          
        carregarJogosLista();          
        carregarUsuariosLista();          
        alert("Pontos distribuídos com sucesso e streaks atualizadas!");      
    } catch (e) {          
        console.error(e); alert("Erro ao pontuar os usuários.");      
    } finally {          
        btn.textContent = 'DISTRIBUIR PONTOS'; btn.disabled = false;      
    }  
};

window.deletarJogoCompleto = async function(jogoId) {      
    if (!confirm("ATENÇÃO: Excluir este jogo removerá todos os palpites feitos nele. Se ele já foi encerrado, os pontos dados aos usuários serão DESCONTADOS. Deseja continuar?")) return;           
    try {          
        const batch = writeBatch(db);         
        const snapPalpites = await getDocs(query(collection(db, "palpites"), where("jogoId", "==", jogoId)));                   
        for (const d of snapPalpites.docs) {              
            const palpite = d.data();              
            if (palpite.pontosObtidos > 0) {                  
                const userRef = doc(db, "usuarios", palpite.userId);                  
                const uSnap = await getDoc(userRef);                                   
                if (uSnap.exists()) {                      
                    const data = uSnap.data();                      
                    let ptsAtuais = data.pontos || 0;                      
                    let cravadasAtuais = data.cravadas || 0;                      
                    let parciaisAtuais = data.parciais || 0;                                           
                    batch.update(userRef, {                          
                        pontos: Math.max(0, ptsAtuais - palpite.pontosObtidos),                          
                        cravadas: Math.max(0, cravadasAtuais - (palpite.pontosObtidos === 3 ? 1 : 0)),                          
                        parciais: Math.max(0, parciaisAtuais - (palpite.pontosObtidos === 1 ? 1 : 0))                      
                    });                  
                }              
            }              
            batch.delete(d.ref);          
        }                   
        batch.delete(doc(db, "jogos", jogoId));                   
        await batch.commit();         
        await atualizarStreaksGlobais(); // RECALCULA O FOGO AQUI TAMBÉM!

        alert("Jogo excluído com sucesso e streaks corrigidas!");          
        carregarJogosLista();          
        carregarUsuariosLista();      
    } catch(e) {          
        console.error(e); alert("Erro ao excluir jogo.");      
    }  
};

window.prepararEditarJogo = async function(id) {      
    const docSnap = await getDoc(doc(db, "jogos", id));      
    if (!docSnap.exists()) return;      
    const j = docSnap.data();           
    document.getElementById('edit-id').value = id;      
    document.getElementById('edit-fase').value = j.fase || '1';      
    document.getElementById('edit-grupo').value = j.grupo || '';      
    document.getElementById('edit-data').value = j.dataIso;      
    document.getElementById('edit-hora').value = j.horario;      
    document.getElementById('edit-timeA').value = j.timeA;      
    document.getElementById('edit-bandeiraA').value = j.bandeiraA;      
    document.getElementById('edit-timeB').value = j.timeB;      
    document.getElementById('edit-bandeiraB').value = j.bandeiraB;           
    document.getElementById('modal-editar').style.display = 'flex';  
};

window.confirmarEdicaoJogo = async function() {      
    const id = document.getElementById('edit-id').value;      
    const btn = document.getElementById('btn-confirmar-editar');      
    const dataIso = document.getElementById('edit-data').value;     
    const horario = document.getElementById('edit-hora').value;     
    const timestampDataHora = new Date(`${dataIso}T${horario}:00-03:00`);     
    btn.textContent = 'Salvando...'; btn.disabled = true;      
    try {          
        await updateDoc(doc(db, "jogos", id), {              
            fase: document.getElementById('edit-fase').value,              
            grupo: document.getElementById('edit-grupo').value.trim().toUpperCase(),              
            dataIso: dataIso,              
            horario: horario,              
            timestamp: timestampDataHora, 
            timeA: document.getElementById('edit-timeA').value.trim(),              
            bandeiraA: document.getElementById('edit-bandeiraA').value.trim(),              
            timeB: document.getElementById('edit-timeB').value.trim(),              
            bandeiraB: document.getElementById('edit-bandeiraB').value.trim()          
        });          
        fecharModais();          
        carregarJogosLista();      
    } catch(e) { alert("Erro ao atualizar."); }      
    finally { btn.textContent = 'SALVAR ALTERAÇÕES'; btn.disabled = false; }  
};

// ==========================================  
// USUÁRIOS
// ==========================================  
async function carregarUsuariosLista() {      
    const container = document.getElementById('admin-lista-usuarios');      
    try {          
        const snap = await getDocs(query(collection(db, "usuarios"), orderBy("pontos", "desc")));          
        container.innerHTML = '';          
        snap.forEach(d => {              
            const u = { id: d.id, ...d.data() };              
            const card = document.createElement('div');              
            card.style.cssText = "display:flex; flex-direction:column; align-items:center; background:var(--surface); border:1px solid var(--border); padding:24px; border-radius:24px; gap:16px; box-shadow: 0 4px 12px rgba(0,0,0,0.02);";                           
            card.innerHTML = `                  
                <div style="display:flex; flex-direction:column; align-items:center; gap:8px;">                      
                    <div class="perfil-avatar-grande" style="width: 56px; height: 56px; font-size: 2rem;">${u.apelido ? u.apelido.charAt(0).toUpperCase() : '?'}</div>                      
                    <div style="text-align: center;">                          
                        <p style="font-weight:700; color:var(--text); font-size:1.2rem; margin:0;">${u.apelido || 'Sem Apelido'}</p>                          
                        <p style="font-size:0.85rem; color:var(--muted); margin:0;">${u.email}</p>                      
                    </div>                  
                </div>                  
                <div style="display:flex; align-items:center; justify-content:center; gap:8px; width:100%; margin-top:8px;">                      
                    <input type="number" id="pts-${u.id}" value="${u.pontos || 0}" style="width:80px; padding:12px; border-radius:12px; border:1px solid var(--border); text-align:center; font-weight:bold; font-size:1.2rem;">                      
                    <button class="btn-primary" onclick="atualizarPontosUsuario('${u.id}')" style="padding:12px 20px; width:auto; border-radius:12px;">Salvar</button>                      
                    <button class="btn-danger" onclick="excluirUsuarioAdmin('${u.id}')" style="padding:12px; width:auto; border-radius:12px;" title="Excluir Usuário">                          
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>                      
                    </button>                  
                </div>              `;              
            container.appendChild(card);          
        });      
    } catch(e) { console.error(e); }  
}

window.atualizarPontosUsuario = async function(uid) {      
    const pts = parseInt(document.getElementById(`pts-${uid}`).value);      
    if (isNaN(pts)) return alert("Digite um número válido.");           
    try {          
        await updateDoc(doc(db, "usuarios", uid), { pontos: pts });          
        alert("Pontuação atualizada com sucesso!");          
        carregarUsuariosLista();      
    } catch(e) { alert("Erro ao atualizar pontos."); }  
};

window.excluirUsuarioAdmin = async function(uid) {      
    if (!confirm("Tem certeza que deseja banir/excluir este usuário?")) return;      
    try {          
        await deleteDoc(doc(db, "usuarios", uid));          
        const snapPalpites = await getDocs(query(collection(db, "palpites"), where("userId", "==", uid)));          
        for (const d of snapPalpites.docs) await deleteDoc(d.ref);          
        alert("Usuário excluído do ranking.");          
        carregarUsuariosLista();      
    } catch(e) { alert("Erro ao excluir usuário."); }  
};
