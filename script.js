// Configuração para PDF.js
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.11.338/pdf.worker.min.js`;

// Mapeamento dos elementos do DOM
const pdfInput = document.getElementById('pdf-input');
const statusDiv = document.getElementById('status');
const listaArquivosUl = document.getElementById('lista-arquivos');
const filtroArquivosInput = document.getElementById('filtro-arquivos');
const nomeArquivoAtivoDiv = document.getElementById('nome-arquivo-ativo');
const textoExtraidoDiv = document.getElementById('texto-extraido');
const btnLimparLista = document.getElementById('btn-limpar-lista');

// Elementos da Tabela Manual
const tabelaDadosManual = document.getElementById('tabela-dados-manual');
const btnCopiarTabelaManual = document.getElementById('btn-copiar-tabela-manual');
const btnLimparTabelaManual = document.getElementById('btn-limpar-tabela-manual');
const btnAddLinhaManual = document.getElementById('btn-add-linha-manual');
const btnAddColunaManual = document.getElementById('btn-add-coluna-manual');

// Elementos da Ferramenta Pescador
const buscaInput = document.getElementById('busca-input-inteligente');
const btnBuscaAnterior = document.getElementById('btn-busca-anterior');
const btnBuscaProximo = document.getElementById('btn-busca-proximo');
const btnPescar = document.getElementById('btn-pescar'); 
const painelContexto = document.getElementById('painel-contexto'); // <-- O PAINELZINHO
const btnBuscaGlobal = document.getElementById('btn-busca-global'); // <-- NOVO BOTÃO
const painelReview = document.getElementById('painel-review'); // <-- NOVO PAINEL DE REVISÃO

// Elementos da Tabela Pescador
const tabelaPescador = document.getElementById('tabela-pescador');
const btnCopiarTabelaPescador = document.getElementById('btn-copiar-tabela-pescador');
const btnLimparTabelaPescador = document.getElementById('btn-limpar-tabela-pescador');
const btnAddLinhaPescador = document.getElementById('btn-add-linha-pescador');
const btnAddColunaPescador = document.getElementById('btn-add-coluna-pescador');


let arquivosProcessados = {}; 
let arquivoAtivoId = null; 
let textoOriginalSemHTML = ""; // Armazena o texto puro
let textoSelecionadoManual = ''; // Armazena a seleção do mouse
let resultadosBusca = []; // Armazena os resultados da busca inteligente
let indiceBuscaAtual = -1; // Controla qual resultado está destacado


// --- 1. LÓGICA DE UPLOAD E PROCESSAMENTO OCR ---

pdfInput.addEventListener('change', async (event) => {
    const files = event.target.files;
    if (files.length === 0) return;
    if (files.length > 50) {
        alert("Você pode carregar no máximo 50 arquivos por vez.");
        return;
    }
    const psmMode = document.getElementById('psm-select').value;
    statusDiv.textContent = `Carregando ${files.length} arquivo(s) com modo PSM ${psmMode}...`;

    for (const file of files) {
        const fileId = `file-${Date.now()}-${Math.random()}`;
        arquivosProcessados[fileId] = {
            nome: file.name,
            texto: '',
            status: 'processando'
        };
        adicionarArquivoNaLista(fileId);
        processarArquivoPDF(file, fileId, psmMode);
    }
    statusDiv.textContent = `Processamento iniciado para ${files.length} arquivo(s).`;
});

async function processarArquivoPDF(file, fileId, psmMode) {
    try {
        const fileReader = new FileReader();
        fileReader.onload = async (e) => {
            const typedarray = new Uint8Array(e.target.result);
            const pdf = await pdfjsLib.getDocument(typedarray).promise;
            let textoCompleto = '';
            
            for (let i = 1; i <= pdf.numPages; i++) {
                atualizarStatusArquivo(fileId, `Processando pág. ${i}/${pdf.numPages}`, false, false);
                const page = await pdf.getPage(i);
                const viewport = page.getViewport({ scale: 3.0 }); 
                const canvas = document.createElement('canvas');
                
                // ================================================================
                // CORREÇÃO DO BUG DE CARREGAMENTO (ESTAVA 'd' em vez de '2d')
                // ================================================================
                const context = canvas.getContext('2d'); 
                
                canvas.height = viewport.height;
                canvas.width = viewport.width;
                await page.render({ canvasContext: context, viewport: viewport }).promise;
                
                const { data: { text } } = await Tesseract.recognize(canvas, 'por', { 
                    logger: m => console.log(m),
                    tessedit_pageseg_mode: psmMode 
                });
                textoCompleto += text + '\n\n';
            }
            
            arquivosProcessados[fileId].texto = textoCompleto;
            arquivosProcessados[fileId].status = 'concluido';
            atualizarStatusArquivo(fileId, 'Concluído', true, false); 
        };
        fileReader.readAsArrayBuffer(file);
    } catch (error) {
        console.error(`Erro ao processar ${file.name}:`, error);
        arquivosProcessados[fileId].status = 'erro';
        atualizarStatusArquivo(fileId, 'Erro', false, true); 
    }
}

// --- 2. GERENCIAMENTO DA INTERFACE (UI) ---
// (Sem mudança)

btnLimparLista.addEventListener('click', () => {
    if (confirm("Tem certeza que deseja limpar TODOS os arquivos da lista?")) {
        arquivosProcessados = {};
        listaArquivosUl.innerHTML = '';
        arquivoAtivoId = null;
        nomeArquivoAtivoDiv.textContent = 'Selecione um arquivo para ver o texto.';
        textoExtraidoDiv.innerHTML = '<p class="placeholder">O texto do documento selecionado aparecerá aqui...</p>';
        statusDiv.textContent = "Nenhum arquivo selecionado.";
        pdfInput.value = null; 
        limparDestaques(); 
        painelReview.innerHTML = ''; // Limpa o painel de revisão
    }
});

function adicionarArquivoNaLista(fileId) {
    const arquivo = arquivosProcessados[fileId];
    const li = document.createElement('li');
    li.dataset.fileId = fileId;
    li.innerHTML = `
        <span class="nome-arquivo">
            <span class="icon-status">🔄</span>
            ${arquivo.nome}
        </span>
        <span class="status-ocr processando">Pendente</span>
    `;
    li.addEventListener('click', () => exibirTextoDoArquivo(fileId));
    listaArquivosUl.appendChild(li);
}

function atualizarStatusArquivo(fileId, mensagem, concluido = false, erro = false) {
    const li = listaArquivosUl.querySelector(`[data-file-id="${fileId}"]`);
    if (!li) return;
    const statusSpan = li.querySelector('.status-ocr');
    const iconSpan = li.querySelector('.icon-status'); 
    statusSpan.textContent = mensagem;

    if (concluido) {
        statusSpan.classList.remove('processando');
        statusSpan.classList.add('concluido');
        iconSpan.textContent = '😊'; 
    } else if (erro) {
        statusSpan.classList.remove('processando');
        statusSpan.classList.add('erro');
        iconSpan.textContent = '❌'; 
    } else {
        iconSpan.textContent = '🔄';
    }
}

function exibirTextoDoArquivo(fileId) {
    arquivoAtivoId = fileId; 
    const arquivo = arquivosProcessados[fileId];
    document.querySelectorAll('#lista-arquivos li').forEach(item => item.classList.remove('active'));
    listaArquivosUl.querySelector(`[data-file-id="${fileId}"]`).classList.add('active');
    
    nomeArquivoAtivoDiv.textContent = arquivo.nome;
    if (arquivo.status === 'concluido') {
        textoExtraidoDiv.textContent = arquivo.texto;
        textoOriginalSemHTML = arquivo.texto; 
    } else if (arquivo.status === 'processando') {
        textoExtraidoDiv.innerHTML = `<p class="placeholder">O arquivo ainda está sendo processado...</p>`;
        textoOriginalSemHTML = "";
    } else {
        textoExtraidoDiv.innerHTML = `<p class="placeholder">Ocorreu um erro ao processar este arquivo.</p>`;
        textoOriginalSemHTML = "";
    }
    limparDestaques(); 
    // Limpa o painel de revisão em lote ao selecionar um novo arquivo
    painelReview.innerHTML = ''; 
}

filtroArquivosInput.addEventListener('keyup', () => {
    const filtro = filtroArquivosInput.value.toLowerCase();
    document.querySelectorAll('#lista-arquivos li').forEach(li => {
        const nomeArquivo = li.querySelector('.nome-arquivo').textContent.toLowerCase();
        li.style.display = nomeArquivo.includes(filtro) ? 'flex' : 'none';
    });
});

// --- 3. LÓGICA DA TABELA MANUAL ---
// (Intocada, funciona como pedido)

// 1. Armazena o texto selecionado (para a Tabela Manual)
textoExtraidoDiv.addEventListener('mouseup', () => {
    const selecao = window.getSelection().toString().trim();
    // Só armazena se não for o texto destacado (para não confundir as duas tabelas)
    const highlight = textoExtraidoDiv.querySelector('.highlight-pesca');
    if ((!highlight || highlight.textContent !== selecao) && selecao) {
        textoSelecionadoManual = selecao;
    }
});

// 2. Funcionalidade "Selecionar e Colar"
tabelaDadosManual.addEventListener('click', (event) => {
    const cell = event.target;
    if (cell.tagName === 'TD' && cell.isContentEditable && textoSelecionadoManual) {
        cell.textContent = textoSelecionadoManual;
        textoSelecionadoManual = ''; 
        window.getSelection().removeAllRanges(); 
    }
});

// (Botões da Tabela Manual - Sem Mudança)
btnLimparTabelaManual.addEventListener('click', () => {
    if (confirm("Limpar todos os dados da TABELA MANUAL?")) {
        tabelaDadosManual.querySelectorAll('td').forEach(cell => { cell.textContent = ''; });
    }
});
btnCopiarTabelaManual.addEventListener('click', () => {
    let csvContent = '';
    tabelaDadosManual.querySelectorAll('tr').forEach(row => {
        const cols = row.querySelectorAll('th, td');
        const rowData = Array.from(cols).map(col => `"${col.textContent.replace(/"/g, '""')}"`).join(',');
        csvContent += rowData + '\r\n';
    });
    navigator.clipboard.writeText(csvContent).then(() => alert("Tabela MANUAL copiada (CSV)!"));
});
btnAddLinhaManual.addEventListener('click', () => {
    const tbody = tabelaDadosManual.querySelector('tbody');
    const novaLinha = tbody.insertRow(); 
    const numColunas = tabelaDadosManual.querySelector('thead tr').childElementCount;
    for(let i = 0; i < numColunas; i++) {
        novaLinha.insertCell().contentEditable = "true";
    }
});
btnAddColunaManual.addEventListener('click', () => {
    const theadRow = tabelaDadosManual.querySelector('thead tr');
    const novoTh = document.createElement('th');
    novoTh.contentEditable = "true";
    novoTh.textContent = "Nova Coluna";
    theadRow.appendChild(novoTh);
    tabelaDadosManual.querySelectorAll('tbody tr').forEach(row => {
        row.insertCell().contentEditable = "true";
    });
});

// --- 4. LÓGICA DA BUSCA INTELIGENTE (PESCADOR) ---

// Limpa todos os destaques amarelos
function limparDestaques() {
    textoExtraidoDiv.innerHTML = textoOriginalSemHTML.replace(/\n/g, '<br>'); // Restaura o texto original
    painelContexto.textContent = 'Resultado da busca no arquivo ativo...'; // Limpa o painelzinho
    resultadosBusca = [];
    indiceBuscaAtual = -1;
}

// Destaca o resultado atual E ATUALIZA O PAINELZINHO
function destacarResultado(scroll = false) { // scroll é opcional
    if (indiceBuscaAtual < 0 || indiceBuscaAtual >= resultadosBusca.length) return;

    const match = resultadosBusca[indiceBuscaAtual];
    
    const antes = textoOriginalSemHTML.substring(0, match.index);
    const destacado = textoOriginalSemHTML.substring(match.index, match.index + match.valor.length);
    const depois = textoOriginalSemHTML.substring(match.index + match.valor.length);

    textoExtraidoDiv.innerHTML = 
        `${antes.replace(/\n/g, '<br>')}` +
        `<span class="highlight-pesca">${destacado.replace(/\n/g, '<br>')}</span>` +
        `${depois.replace(/\n/g, '<br>')}`;
    
    // ATUALIZA O PAINELZINHO
    painelContexto.innerHTML = `<strong>${match.etiqueta}:</strong> ${match.valor}`;
    
    // CORREÇÃO: SÓ ROLA A TELA SE 'scroll' for 'true'
    if (scroll) {
        const highlight = textoExtraidoDiv.querySelector('.highlight-pesca');
        if (highlight) {
            highlight.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }
}

// Botão "Buscar ❯" (Inicia a Busca Inteligente)
btnBuscaProximo.addEventListener('click', () => {
    const termoBusca = buscaInput.value.trim();
    if (termoBusca === '') {
        alert("Digite uma etiqueta (ex: Nome) para buscar.");
        return;
    }
    
    // Limpa o painel de revisão em LOTE
    painelReview.innerHTML = '';

    // Se a busca for nova, limpa os resultados antigos
    if (termoBusca.toLowerCase() !== (resultadosBusca[0]?.etiqueta.toLowerCase() || '')) {
        limparDestaques();
        
        // CORREÇÃO DAS SETAS: O ":?" torna os dois-pontos OPCIONAIS
        const regex = new RegExp(termoBusca + "\\s*:?\\s*(.*)", "ig");
        let match;
        
        while ((match = regex.exec(textoOriginalSemHTML)) !== null) {
            let valor = match[1].split('\n')[0].trim();
            if (valor) {
                resultadosBusca.push({
                    etiqueta: termoBusca,
                    valor: valor, 
                    index: match.index + match[0].lastIndexOf(match[1]) 
                });
            }
        }
        
        if (resultadosBusca.length === 0) {
            alert("Nenhum resultado encontrado para a etiqueta: " + termoBusca);
            return;
        }
        indiceBuscaAtual = 0; // Vai para o primeiro resultado
    } else {
        // Se for a mesma busca, apenas avança o índice
        indiceBuscaAtual = (indiceBuscaAtual + 1) % resultadosBusca.length; // Dá a volta
    }
    
    // CORREÇÃO "NÃO PULAR": false = não rolar a tela
    destacarResultado(false); 
});

// Botão "❮ Anterior"
btnBuscaAnterior.addEventListener('click', () => {
    if (resultadosBusca.length === 0) {
        alert("Faça uma busca primeiro.");
        return;
    }
    
    indiceBuscaAtual--;
    if (indiceBuscaAtual < 0) {
        indiceBuscaAtual = resultadosBusca.length - 1; // Dá a volta para o final
    }
    
    // CORREÇÃO "NÃO PULAR": false = não rolar a tela
    destacarResultado(false);
});

// ================================================================
// LÓGICA DE PESCAR (Refatorada para ser USADA PELO BOTÃO)
// ================================================================
function pescarValor(valorPescado) {
    
    // ACHA A PRIMEIRA CÉLULA VAZIA na Tabela Pescador
    let celulaAlvo = null;
    const celulas = tabelaPescador.querySelectorAll('tbody td');
    
    for (const celula of celulas) {
        if (celula.textContent.trim() === '') {
            celulaAlvo = celula;
            break; // Para na primeira célula vazia que encontrar
        }
    }

    // Se não achar célula vazia, avisa o usuário
    if (!celulaAlvo) {
        alert("A Tabela Pescador está cheia! Adicione uma nova linha com o botão '+ Adicionar Linha' e tente pescar novamente.");
        return;
    }

    // Achou uma célula! Coloca o texto lá.
    celulaAlvo.textContent = valorPescado;

    // --- A ANIMAÇÃO ---
    celulaAlvo.scrollIntoView({ behavior: 'smooth', block: 'center' });
    celulaAlvo.classList.add('celula-pescada');
    setTimeout(() => {
        celulaAlvo.classList.remove('celula-pescada');
    }, 800); 

    // Limpa a seleção do mouse
    window.getSelection().removeAllRanges();
}


// Botão "🐟 Pescar"
btnPescar.addEventListener('click', () => {
    let textoPescado = '';
    
    // 1. Verifica se tem item selecionado no PAINEL DE REVISÃO (Lote)
    const itemRevisao = painelReview.querySelector('.item-review.selecionado');
    if(itemRevisao) {
        textoPescado = itemRevisao.dataset.valor;
        // Remove a seleção após pescar
        itemRevisao.classList.remove('selecionado');
    } 
    // 2. Se não, verifica se tem texto no PAINEL DE CONTEXTO (Busca única)
    else if (resultadosBusca.length > 0 && indiceBuscaAtual > -1) {
        textoPescado = resultadosBusca[indiceBuscaAtual].valor;
    } 
    // 3. Se não, pega a seleção manual (backup)
    else {
        textoPescado = window.getSelection().toString().trim();
    }

    if (textoPescado === '') {
        alert("Nenhum valor destacado, selecionado ou em revisão para 'Pescar'.");
        return;
    }
    
    // Chama a função de pescar
    pescarValor(textoPescado);
});


// ================================================================
// NOVA LÓGICA: Botão "Buscar em TODOS os PDFs"
// ================================================================
btnBuscaGlobal.addEventListener('click', () => {
    const termoBusca = buscaInput.value.trim();
    if (termoBusca === '') {
        alert("Digite uma etiqueta (ex: Nome) para buscar em todos os PDFs.");
        return;
    }

    if (!confirm(`Isso irá buscar "${termoBusca}" em TODOS os ${Object.keys(arquivosProcessados).length} PDFs carregados e listá-los no "Painel de Revisão". Deseja continuar?`)) {
        return;
    }
    
    // Limpa os painéis antigos
    limparDestaques();
    painelReview.innerHTML = '';
    let totalEncontrado = 0;
    
    // Loop em TODOS os arquivos carregados
    for (const fileId in arquivosProcessados) {
        const arquivo = arquivosProcessados[fileId];
        if (arquivo.status !== 'concluido') continue; // Pula se não foi processado

        const textoDoArquivo = arquivo.texto;

        // A mesma lógica da busca inteligente
        const regex = new RegExp(termoBusca + "\\s*:?\\s*(.*)", "ig");
        let match;

        while ((match = regex.exec(textoDoArquivo)) !== null) {
            let valor = match[1].split('\n')[0].trim();
            if (valor) {
                // ADICIONA O ITEM AO PAINEL DE REVISÃO
                const li = document.createElement('li');
                li.className = 'item-review';
                // Armazena o valor no dataset para o Pescador
                li.dataset.valor = valor; 
                li.innerHTML = `<strong>${arquivo.nome}:</strong> ${valor}`;
                painelReview.appendChild(li);
                
                totalEncontrado++;
            }
        }
    }
    
    if(totalEncontrado > 0) {
        alert(`Busca global concluída! ${totalEncontrado} resultados estão no "Painel de Revisão". Clique em um item e depois em "Pescar".`);
    } else {
        alert(`Busca global concluída. Nenhum resultado encontrado para a etiqueta: ${termoBusca}`);
    }
});

// Lógica para selecionar item no Painel de Revisão
painelReview.addEventListener('click', (event) => {
    const targetLi = event.target.closest('li');
    if (!targetLi) return;

    // Limpa destaques do texto principal
    limparDestaques();
    
    // Limpa seleção de outros itens
    painelReview.querySelectorAll('li').forEach(li => li.classList.remove('selecionado'));
    
    // Seleciona o item clicado
    targetLi.classList.add('selecionado');
    
    // Coloca no painelzinho também, para consistência
    painelContexto.innerHTML = targetLi.innerHTML;
});


// (Botões da Tabela Pescador)
btnLimparTabelaPescador.addEventListener('click', () => {
    if (confirm("Limpar todos os dados da TABELA PESCADOR?")) {
        // NÃO apaga o cabeçalho, apenas os dados
        tabelaPescador.querySelector('tbody').innerHTML = '';
        limparDestaques(); 
        painelReview.innerHTML = '';
    }
});

btnCopiarTabelaPescador.addEventListener('click', () => {
    let csvContent = '';
    tabelaPescador.querySelectorAll('tr').forEach(row => {
        const cols = row.querySelectorAll('th, td');
        const rowData = Array.from(cols).map(col => `"${col.textContent.replace(/"/g, '""')}"`).join(',');
        csvContent += rowData + '\r\n';
    });
    navigator.clipboard.writeText(csvContent).then(() => alert("Tabela PESCADOR copiada (CSV)!"));
});

// Adiciona linha/coluna na Tabela Pescador (você pediu para manter os botões)
btnAddLinhaPescador.addEventListener('click', () => {
    const tbody = tabelaPescador.querySelector('tbody');
    const novaLinha = tbody.insertRow(); 
    const numColunas = tabelaPescador.querySelector('thead tr').childElementCount;
    // Adiciona o número correto de células, mesmo se o cabeçalho estiver vazio
    const colunas = (numColunas > 0) ? numColunas : 2; // Padrão de 2 colunas se vazio
    for(let i = 0; i < colunas; i++) {
        novaLinha.insertCell().contentEditable = "true";
    }
});

btnAddColunaPescador.addEventListener('click', () => {
    const theadRow = tabelaPescador.querySelector('thead tr');
    const novoTh = document.createElement('th');
    novoTh.contentEditable = "true";
    novoTh.textContent = "Nova Coluna";
    theadRow.appendChild(novoTh);
    tabelaPescador.querySelectorAll('tbody tr').forEach(row => {
        row.insertCell().contentEditable = "true";
    });
});