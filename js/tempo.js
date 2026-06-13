// js/tempo.js
export let offsetTempo = 0;

export async function sincronizarTempoServer() {
    try {
        // Busca a hora atual oficial de Brasília (pode trocar a API se desejar)
        const response = await fetch("https://worldtimeapi.org/api/timezone/America/Sao_Paulo");
        const data = await response.json();
        
        const tempoReal = new Date(data.datetime).getTime();
        const tempoLocal = new Date().getTime();
        
        // Calcula a diferença entre a hora real e a hora do celular do usuário
        offsetTempo = tempoReal - tempoLocal;
        console.log("Tempo sincronizado com o servidor confiável.");
    } catch (error) {
        console.warn("Erro ao buscar hora real, usando hora do dispositivo como fallback.", error);
    }
}

export function obterDataReal() {
    // Retorna a data local corrigida com a diferença do servidor
    return new Date(new Date().getTime() + offsetTempo);
}