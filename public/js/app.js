import { db, collection, doc, setDoc, onSnapshot, serverTimestamp } from "./firebase.js";

let PRODUTOS = [], carregado = false, avisos = [];
const $ = (s) => document.querySelector(s);
const brl = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const CORES = { bijuteria: ["#7a1a30", "#4a0e1b"], semijoia: ["#5a1226", "#2e0710"], inox: ["#4a3a40", "#26181d"], prata: ["#5c4b52", "#33242a"], cosmeticos: ["#8a3a4d", "#4a0e1b"] };
const ICONE = '<svg viewBox="0 0 48 48"><circle cx="24" cy="30" r="12"/><path d="M18 14l6-6 6 6-6 6z"/></svg>';
const FILTROS = [["todos", "Tudo"], ["novo", "Novidades"], ["bijuteria", "Bijuterias"], ["folheados", "Folheados"], ["inox", "Aço inox"], ["prata", "Prata 925"], ["cosmeticos", "Cosméticos"], ["top", "Mais vendidos"], ["promo", "Promoções"]];

let filtro = "todos", termo = "";
let carrinho = [];
try { carrinho = JSON.parse(localStorage.getItem("cdn_carrinho")) || []; } catch (e) {}

const salvar = () => { try { localStorage.setItem("cdn_carrinho", JSON.stringify(carrinho)); } catch (e) {} };
const achar = (id) => PRODUTOS.find((p) => p.id === id);
const subtotal = () => carrinho.reduce((s, i) => s + (achar(i.id)?.preco || 0) * i.q, 0);
const passa = (p) => {
  const okF = filtro === "todos" || p.cat === filtro || (filtro === "novo" && p.novo) || (filtro === "top" && p.top) || (filtro === "promo" && p.precoAntigo);
  return okF && ((p.nome + " " + p.desc + " " + (p.cor || ""))).toLowerCase().includes(termo.toLowerCase());
};


const EXTENSOES_IMAGEM = ["png", "jpg", "jpeg", "webp"];

function foto(p) {
  const [c1, c2] = CORES[p.cat] || CORES.bijuteria;

  const selo = p.estoque === 0
    ? "Esgotado"
    : p.precoAntigo
      ? "-" + Math.round((1 - p.preco / p.precoAntigo) * 100) + "%"
      : p.novo ? "Novo" : "";

  const referencia = String(p.ref || "").trim().toUpperCase();

  const nomes = referencia
    ? [
        referencia,
        ...Array.from({ length: 5 }, (_, i) => `${referencia}-${i + 1}`)
      ]
    : [];

  const candidatos = nomes.flatMap(nome =>
    EXTENSOES_IMAGEM.map(ext => `img/produtos/${nome}.${ext}`)
  );

  const caminhos = [...new Set([
    ...(p.foto ? [p.foto] : []),
    ...candidatos
  ])];

  const imagem = caminhos.length
    ? `<img
        src="${caminhos[0]}"
        alt="${p.nome}"
        data-imagens="${encodeURIComponent(JSON.stringify(caminhos))}"
        data-tentativa="0"
      >`
    : ICONE;

    return `
    
    <div class="foto${p.estoque === 0 ? " esgotado" : ""}" style="--c1:${c1};--c2:${c2}">
      ${imagem}
      ${selo ? `<span class="selo">${selo}</span>` : ""}
    </div>
  `;
}

// Procura automaticamente a próxima imagem quando uma não existe.
document.addEventListener("error", (e) => {
  const img = e.target;

  if (!(img instanceof HTMLImageElement) || !img.dataset.imagens) {
    return;
  }

  let caminhos;

  try {
    caminhos = JSON.parse(decodeURIComponent(img.dataset.imagens));
  } catch (erro) {
    img.outerHTML = ICONE;
    return;
  }

  const proxima = Number(img.dataset.tentativa || 0) + 1;

  if (proxima < caminhos.length) {
    img.dataset.tentativa = String(proxima);
    img.src = caminhos[proxima];
  } else {
    img.outerHTML = ICONE;
  }
}, true);

function aplicarPromo(p) {
  const hoje = new Date().toLocaleDateString("sv-SE");
  if (p.precoPromo && p.promoFim >= hoje) return { ...p, precoAntigo: p.preco, preco: p.precoPromo };
  return p;
}

const precoHtml = (p) => `<p class="preco">${p.precoAntigo ? `<s>${brl(p.precoAntigo)}</s>` : ""}${brl(p.preco)}${p.precoAntigo && p.promoFim ? `<br><small>Válido até ${p.promoFim.split("-").reverse().join("/")}</small>` : ""}</p>`;

function menu() {
  $("#menu").innerHTML = FILTROS.map(([k, n]) => `<button data-f="${k}" class="${k === filtro ? "ativo" : ""}">${n}</button>`).join("");
}
function vitrine() {
  if (!carregado) { $("#grade").innerHTML = '<p class="vazio">Carregando peças…</p>'; return; }
  const lista = PRODUTOS.filter(passa);
  const nome = FILTROS.find((f) => f[0] === filtro)[1];
  $("#tituloLista").textContent = filtro === "todos" ? "Todas as peças" : nome;
  $("#grade").innerHTML = lista.length
    ? lista.map((p) => `<button class="card" data-id="${p.id}">${foto(p)}<div class="card-info"><small>${CATEGORIAS[p.cat]}</small><h3>${p.nome}</h3>${precoHtml(p)}<span class="card-cta">${p.estoque === 0 ? "Esgotado" : "Comprar"}</span></div></button>`).join("")
    : '<p class="vazio">Nenhuma peça encontrada. Tente outra busca ou categoria.</p>';
}
function aplicarFiltro(f) { filtro = f; menu(); vitrine(); $("#vitrine").scrollIntoView({ behavior: "smooth" }); }

function abrirProduto(id) {
  const p = achar(id), m = $("#modalProduto");
  const situacao = p.estoque === 0 ? "Esgotado" : p.estoque === 1 ? "Resta 1 unidade" : p.estoque <= 3 ? `Restam ${p.estoque} unidades` : "Disponível";
  const textoZap = encodeURIComponent(`Olha essa peça da Coisas da Nega: ${p.nome} ${linkProduto(p)}`);
  m.innerHTML = `<div class="modal">${foto(p)}<div class="modal-info"><button class="fechar" aria-label="Fechar">✕</button>
    <small>${CATEGORIAS[p.cat]} · Ref. ${p.ref}</small><h2>${p.nome}</h2>${precoHtml(p)}<p>${p.desc}</p>
    ${p.cor ? `<p><b>Cor:</b> ${p.cor}</p>` : ""}<p>${situacao}</p>
    <button class="btn" data-add="${p.id}" ${p.estoque === 0 ? "disabled" : ""}>Adicionar à sacola</button>
    <div class="compartilhar">
      <button type="button" data-share="${p.id}">Compartilhar</button>
      <a href="https://wa.me/?text=${textoZap}" target="_blank" rel="noopener">Enviar no WhatsApp</a>
    </div></div></div>`;
  m.showModal();
  montarCarrossel(p);
}

// ===== CARROSSEL =====
const testarImagem = (url) => new Promise((ok) => {
  const i = new Image();
  i.onload = () => ok(url);
  i.onerror = () => ok(null);
  i.src = url;
});

async function montarCarrossel(p) {
  const area = $("#modalProduto .foto"), img = area?.querySelector("img");
  const ref = String(p.ref || "").trim().toUpperCase();
  if (!img || !ref) return;

  // Fotos extras: REF_2, REF_3 ... REF_6
  const achadas = await Promise.all([2, 3, 4, 5, 6].map(async (n) => {
    const testes = await Promise.all(EXTENSOES_IMAGEM.map((ext) => testarImagem(`img/produtos/${ref}_${n}.${ext}`)));
    return testes.find(Boolean);
  }));
  const extras = achadas.filter(Boolean);
  if (!extras.length || !area.isConnected) return;

  let atual = 0, principal = "";
  area.insertAdjacentHTML("beforeend", `<button type="button" class="seta ant" aria-label="Foto anterior">‹</button><button type="button" class="seta prox" aria-label="Próxima foto">›</button><span class="contador">1 / ${extras.length + 1}</span>`);

  const mostrar = (n) => {
    principal ||= img.getAttribute("src");
    const fotos = [principal, ...extras];
    atual = (n + fotos.length) % fotos.length;
    img.src = fotos[atual];
    area.querySelector(".contador").textContent = `${atual + 1} / ${fotos.length}`;
  };
  area.querySelector(".ant").onclick = () => mostrar(atual - 1);
  area.querySelector(".prox").onclick = () => mostrar(atual + 1);

  // Arrastar com o dedo no celular
  let inicioX = 0;
  area.ontouchstart = (e) => (inicioX = e.touches[0].clientX);
  area.ontouchend = (e) => {
    const dx = e.changedTouches[0].clientX - inicioX;
    if (Math.abs(dx) > 40) mostrar(atual + (dx < 0 ? 1 : -1));
  };
}

// ===== COMPARTILHAR =====
function linkProduto(p) {
  return `${location.origin}/?p=${encodeURIComponent(p.ref)}`;
}

async function compartilhar(id, botao) {
  const p = achar(id), url = linkProduto(p);
  try {
    if (navigator.share) return await navigator.share({ title: p.nome, text: `Olha essa peça da Coisas da Nega: ${p.nome}`, url });
    await navigator.clipboard.writeText(url);
    botao.textContent = "Link copiado!";
  } catch (e) { console.error(e); }
}

// Abre a peça quando a pessoa chega por um link compartilhado.
let linkAberto = false;
function abrirPeloLink() {
  if (linkAberto) return;
  linkAberto = true;
  const ref = new URLSearchParams(location.search).get("p");
  const p = ref && PRODUTOS.find((x) => String(x.ref).toUpperCase() === ref.toUpperCase());
  if (p) abrirProduto(p.id);
}

function add(id) {
  const p = achar(id), it = carrinho.find((i) => i.id === id);
  if (!p || p.estoque < 1) return;
  if (it) { if (it.q < p.estoque) it.q++; } else carrinho.push({ id, q: 1 });
  salvar(); desenhar(); abrirGaveta();
}
function desenhar() {
  $("#qtdCarrinho").textContent = carrinho.reduce((s, i) => s + i.q, 0);
  $("#total").textContent = brl(subtotal());
  $("#itens").innerHTML = avisos.map((t) => `<p role="alert"><b>${t}</b></p>`).join("") + (carrinho.length ? carrinho.filter((i) => achar(i.id)).map((i) => {
    const p = achar(i.id);
    return `<div class="item"><div><b>${p.nome}</b><br><small>${brl(p.preco)}</small><div class="qtd"><button data-q="${p.id}" data-d="-1" aria-label="Diminuir">−</button>${i.q}<button data-q="${p.id}" data-d="1" aria-label="Aumentar">+</button></div></div><div><b>${brl(p.preco * i.q)}</b><br><button class="remover" data-rm="${p.id}">Remover</button></div></div>`;
  }).join("") : '<p class="vazio">Sua sacola está vazia. Escolha uma peça para começar.</p>');
}
const abrirGaveta = () => { $("#gaveta").hidden = false; $("#fundo").hidden = false; };
const fecharGaveta = () => { $("#gaveta").hidden = true; $("#fundo").hidden = true; };

// Tira esgotados e reduz o que passou do estoque atual. Retorna true se mudou algo.
function ajustarSacola() {
  if (!carregado) return false;
  const novos = [];
  carrinho = carrinho.filter((i) => {
    const p = achar(i.id);
    if (!p || p.estoque < 1) { novos.push(`${p ? p.nome : "Uma peça"} esgotou e saiu da sacola.`); return false; }
    if (i.q > p.estoque) { i.q = p.estoque; novos.push(`${p.nome}: ajustamos para ${p.estoque}, o que há em estoque.`); }
    return true;
  });
  if (novos.length) { avisos = novos; salvar(); }
  return novos.length > 0;
}

async function finalizar() {
  if (!carregado || ajustarSacola() || !carrinho.length) return desenhar();
  const botao = $("#finalizar"), nome = $("#nomeCliente").value.trim().slice(0, 60);
  const ref = doc(collection(db, "pedidos"));
  const pagamento = $("#pagamento");
    if (!pagamento.reportValidity()) return;
  const MONO = "```"; // no WhatsApp, deixa as letras com a mesma largura
  const traco = "-".repeat(26);
  const colunas = (esq, dir) => esq + " ".repeat(Math.max(1, 26 - esq.length - dir.length)) + dir;
  const linhas = carrinho.map((i) => {
    const p = achar(i.id);
    return `${i.q}x ${p.nome}\n${colunas(`   Ref: ${p.ref}`, brl(p.preco * i.q))}`;
  });
const msg = [
  "Oi, Nega! Me apaixonei por umas coisinhas aqui 😍 Separa pra mim?",
  "",
  "🛍️ *NOVO PEDIDO | Coisas da Nega*",
  "",
  `👤 *Cliente:* ${nome || "não informado"}`,
  `🧾 *Pedido:* #${ref.id.slice(0, 5)}`,
  `📅 *Data:* ${new Date().toLocaleDateString("pt-BR")}`,
  "",
  "💎 *ITENS*",
  MONO,
  traco,
  ...linhas,
  traco,
  colunas("SUBTOTAL", brl(subtotal())),
  traco,
  MONO,
  "🚚 *Frete:* a combinar",
  `💳 *Pagamento:* ${pagamento.value}`
].join("\n");

  // Salva o pedido como pendente no painel antes de abrir o WhatsApp.
  botao.disabled = true;
  try {
    // Espera no máximo 4s, para a venda nunca ficar travada pelo banco.
    await Promise.race([
      setDoc(ref, {
        cliente: nome,
        pagamento: pagamento.value,
        itens: carrinho.map(({ id, q }) => ({ id, q })),
        status: "pendente",
        criadoEm: serverTimestamp()
      }),
      new Promise((ok) => setTimeout(ok, 4000))
    ]);
  } catch (e) { console.error(e); }
  botao.disabled = false;

  // Mesma aba, para o navegador não bloquear como pop-up.
  location.href = `https://api.whatsapp.com/send?phone=${CONFIG.whatsapp}&text=${encodeURIComponent(msg)}`;
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("button"); if (!t) return;
  if (t.dataset.f) aplicarFiltro(t.dataset.f);
  else if (t.dataset.id) abrirProduto(t.dataset.id);
  else if (t.dataset.add) { $("#modalProduto").close(); add(t.dataset.add);}
  else if (t.dataset.share) compartilhar(t.dataset.share, t);
  else if (t.classList.contains("fechar")) $("#modalProduto").close();
  else if (t.dataset.q) {
    const it = carrinho.find((i) => i.id === t.dataset.q), p = achar(it.id);
    it.q = Math.max(0, Math.min(p.estoque, it.q + Number(t.dataset.d)));
    carrinho = carrinho.filter((i) => i.q > 0); salvar(); desenhar();
  } else if (t.dataset.rm) { carrinho = carrinho.filter((i) => i.id !== t.dataset.rm); salvar(); desenhar(); }
});
$("#abrirCarrinho").onclick = () => { ajustarSacola(); desenhar(); abrirGaveta(); };
$("#fecharCarrinho").onclick = $("#fundo").onclick = fecharGaveta;
$("#finalizar").onclick = finalizar;
$("#busca").oninput = (e) => { termo = e.target.value; vitrine(); };
$("#modalProduto").addEventListener("click", (e) => { if (e.target.id === "modalProduto") e.target.close(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") fecharGaveta(); });
document.querySelectorAll(".js-zap").forEach((a) => (a.href = `https://wa.me/${CONFIG.whatsapp}`));

menu(); vitrine(); desenhar();

// Tempo real: qualquer baixa feita no painel aparece aqui na hora.
onSnapshot(collection(db, "produtos"), (snap) => {
  PRODUTOS = snap.docs.map((d) => aplicarPromo({ ...d.data(), id: d.id })).sort((a, b) => a.ref.localeCompare(b.ref));
  carregado = true;
  ajustarSacola(); vitrine(); desenhar(); abrirPeloLink();
}, (e) => {
  console.error(e);
  $("#grade").innerHTML = '<p class="vazio">Não foi possível carregar as peças. Recarregue a página.</p>';
});

// Menu do celular: o ☰ abre/fecha; escolher uma opção fecha.
$("#abrirMenu").onclick = () => $("#abrirMenu").setAttribute("aria-expanded", $("#menu").classList.toggle("aberto"));
$("#menu").addEventListener("click", (e) => {
  if (!e.target.closest("button")) return;
  $("#menu").classList.remove("aberto");
  $("#abrirMenu").setAttribute("aria-expanded", "false");
});