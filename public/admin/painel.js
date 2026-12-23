import {
  app, db, storage, collection, doc, addDoc,
  updateDoc, onSnapshot, runTransaction,
  writeBatch, increment, serverTimestamp, deleteField, deleteDoc
} from "./firebase.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { PRODUTOS } from "./produtos-iniciais.js";

const $ = (s) => document.querySelector(s);
const brl = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
// Nome e itens do pedido vêm do público: sempre escapar antes de mostrar.
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const mesDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
let relogio;
function avisar(texto, falha) {
  const el = $("#aviso"); el.textContent = texto; el.className = falha ? "falha" : ""; el.hidden = false;
  clearTimeout(relogio); relogio = setTimeout(() => (el.hidden = true), 4500);
}
const vazio = (t) => `<p class="vazio">${t}</p>`;
const erro = (e) => {
  console.error("Erro detalhado do Firebase:", e);

  avisar(
    `Erro: ${e.code || "desconhecido"} — ${e.message}`,
    true
  );
};
let produtos = [], pedidos = [];
const achar = (id) => produtos.find((p) => p.id === id);
$("#mes").value = mesDe(new Date());

const auth = getAuth(app);
$("#login").onsubmit = (e) => { e.preventDefault(); signInWithEmailAndPassword(auth, $("#email").value, $("#senha").value).catch(() => avisar("E-mail ou senha incorretos.", true)); };
$("#sair").onclick = () => signOut(auth).then(() => location.reload());
onAuthStateChanged(auth, (u) => {
  if (!u) return;
  $("#login").hidden = true; $("#painel").hidden = false;
  onSnapshot(collection(db, "produtos"), (s) => {
    produtos = s.docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => a.ref.localeCompare(b.ref));
    estoque(); vendas(); promocoes(); referencias(); listaEditar();
  }, erro);
  onSnapshot(collection(db, "pedidos"), (s) => {
    pedidos = s.docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => b.criadoEm?.seconds - a.criadoEm?.seconds);
    vendas();
  }, erro);
});

function estoque() {
  const termo = $("#busca").value.toLowerCase();
  $("#importar").hidden = produtos.length > 0;
  const linhas = produtos.filter((p) => `${p.ref} ${p.nome}`.toLowerCase().includes(termo)).map((p) => {
    const [classe, texto] = p.estoque === 0 ? ["zero", "Esgotado"] : p.estoque <= 3 ? ["baixo", "Últimas unidades"] : ["", "Em estoque"];
    return `<tr><td><b>${esc(p.nome)}</b><br><small>${esc(p.ref)}</small></td><td><span class="status ${classe}">${texto}</span></td><td>${p.estoque}</td><td><input type="number" step="0.01" value="${p.preco}" data-preco="${p.id}" aria-label="Preço"></td><td><input type="number" value="0" data-entrada="${p.id}" aria-label="Entrada ou saída"></td><td><button class="sec" data-salvar="${p.id}">Salvar</button></td></tr>`;
  }).join("");
  $("#estoque").innerHTML = linhas ? `<table><tr><th>Peça</th><th>Situação</th><th>Qtd.</th><th>Preço (R$)</th><th>Entrada (+/−)</th><th></th></tr>${linhas}</table>` : vazio("Nenhuma peça encontrada.");
  const repor = produtos.filter((p) => p.estoque <= 3).sort((x, y) => x.estoque - y.estoque);
  $("#repor").innerHTML = repor.map((p) => `<div class="linha"><span>${esc(p.nome)}</span><b>${p.estoque || "Esgotado"}</b></div>`).join("") || vazio("Nenhuma peça com 3 unidades ou menos.");
}
$("#busca").oninput = estoque;

function vendas() {
  const pend = pedidos.filter((p) => p.status === "pendente");
  const doMes = pedidos.filter((p) => p.status === "confirmado" && p.confirmadoEm && mesDe(p.confirmadoEm.toDate()) === $("#mes").value);
  const total = doMes.reduce((s, p) => s + p.total, 0);
  const pecas = doMes.flatMap((p) => p.itens);
  $("#resumo").innerHTML = [["Faturamento do mês, sem frete", brl(total)], ["Vendas", doMes.length], ["Ticket médio", brl(doMes.length ? total / doMes.length : 0)], ["Peças vendidas", pecas.reduce((s, i) => s + i.q, 0)]]
    .map(([n, v]) => `<div><b>${v}</b>${n}</div>`).join("");
  $("#bolha").textContent = pend.length || "";

  const [ano, mes] = $("#mes").value.split("-").map(Number);
  const dias = Array(new Date(ano, mes, 0).getDate() || 31).fill(0);
  doMes.forEach((p) => (dias[p.confirmadoEm.toDate().getDate() - 1] += p.total));
  const maior = Math.max(...dias, 1);
  $("#grafico").innerHTML = dias.map((v, i) => `<i style="height:${(v / maior) * 100}%" title="Dia ${i + 1}: ${brl(v)}"></i>`).join("");

  $("#pendentes").innerHTML = pend.map((p) => {
    let soma = 0;
    const itens = (p.itens || []).map((i) => {
      const pr = achar(i.id); soma += (pr ? precoNaData(pr, p.criadoEm?.toDate()) : 0) * (Number(i.q) || 0);
      return `<div class="linha"><span>${esc(pr?.nome || "Item desconhecido")}<br><small>Em estoque: ${pr?.estoque ?? 0}</small></span><input type="number" min="0" value="${esc(i.q)}" data-item="${esc(i.id)}" aria-label="Quantidade"></div>`;
    }).join("");
    return `<div class="card"><h2>${esc(p.cliente || "Sem nome")}</h2><small>Pedido #${p.id.slice(0, 5)}, ${p.criadoEm?.toDate().toLocaleString("pt-BR") || "agora"}</small>${itens}<p class="total">${brl(soma)}</p><button data-confirmar="${p.id}">Confirmar venda</button> <button class="sec" data-cancelar="${p.id}">Cancelar</button></div>`;
  }).join("") || vazio("Nenhum pedido pendente. Os novos pedidos da loja aparecem aqui.");

  const abertas = [...document.querySelectorAll("#vendas details[open]")].map((d) => d.dataset.venda);
  $("#vendas").innerHTML = doMes.map((p) => `<details class="venda" data-venda="${p.id}" ${abertas.includes(p.id) ? "open" : ""}>
    <summary><span>#${p.id.slice(0, 5)} · ${esc(p.cliente || "Sem nome")}</span><span>${p.confirmadoEm.toDate().toLocaleDateString("pt-BR")} · <b>${brl(p.total)}</b></span></summary>
    <p><b>Cliente:</b> ${esc(p.cliente || "Sem nome")}</p>
    <p><b>Data:</b> ${p.confirmadoEm.toDate().toLocaleString("pt-BR")}</p>
    <p><b>Forma de pagamento:</b> ${esc(p.pagamento || "Não informada")}</p>
    <table><tr><th>Produto</th><th>Qtd.</th><th>Preço un.</th><th>Subtotal</th></tr>${p.itens.map((i) => `<tr><td>${esc(i.nome)}</td><td>${i.q}</td><td>${brl(i.preco)}</td><td>${brl(i.preco * i.q)}</td></tr>`).join("")}</table>
    <p><b>Total:</b> ${brl(p.total)}</p>
    <button class="sec" data-estornar="${p.id}">Estornar</button>
  </details>`).join("") || vazio("Nenhuma venda neste mês.");

  const soma = {};
  pecas.forEach((i) => (soma[i.nome] = (soma[i.nome] || 0) + i.q));
  $("#top").innerHTML = Object.entries(soma).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([n, q]) => `<div class="linha"><span>${esc(n)}</span><b>${q} un.</b></div>`).join("") || vazio("Confirme uma venda para ver o ranking.");
}
$("#mes").onchange = vendas;

// Transação: baixa o estoque e confirma o pedido juntos, ou não faz nada.
function confirmar(id, linhas) {
  const qtd = {};
  for (const [pid, q] of linhas) {
    if (!/^[\w-]+$/.test(pid) || !Number.isInteger(q) || q < 0) throw new Error("Quantidade ou item inválido.");
    if (q) qtd[pid] = (qtd[pid] || 0) + q;
  }
  if (!Object.keys(qtd).length) throw new Error("Pedido sem itens. Use Cancelar.");
  return runTransaction(db, async (t) => {
    const ref = doc(db, "pedidos", id);
    const pedido = (await t.get(ref)).data();
    if (pedido?.status !== "pendente") throw new Error("Este pedido já foi tratado.");
    const itens = [], baixas = [];
    for (const [pid, q] of Object.entries(qtd)) {
      const r = doc(db, "produtos", pid), p = (await t.get(r)).data();
      if (!p || p.estoque < q) throw new Error(`Estoque insuficiente: ${p?.nome || pid} (há ${p?.estoque || 0}).`);
      itens.push({ id: pid, q, nome: p.nome, preco: precoNaData(p, pedido.criadoEm?.toDate()) });
      baixas.push([r, p.estoque - q]);
    }
    baixas.forEach(([r, e]) => t.update(r, { estoque: e }));
    t.update(ref, { status: "confirmado", itens, total: itens.reduce((s, i) => s + i.preco * i.q, 0), confirmadoEm: serverTimestamp() });
  });
}

// Devolve as peças ao estoque (troca ou desistência).
const estornar = (id) => runTransaction(db, async (t) => {
  const ref = doc(db, "pedidos", id), p = (await t.get(ref)).data();
  if (p?.status !== "confirmado") throw new Error("Esta venda já foi estornada.");
  const refs = p.itens.map((i) => doc(db, "produtos", i.id));
  const pecas = await Promise.all(refs.map((r) => t.get(r)));
  // Só devolve ao estoque as peças que ainda existem.
  pecas.forEach((s, n) => { if (s.exists()) t.update(refs[n], { estoque: increment(p.itens[n].q) }); });
  t.update(ref, { status: "cancelado" });
});

document.addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const d = b.dataset;
  if (d.tela) {
    document.querySelectorAll("main section").forEach((s) => (s.hidden = s.id !== d.tela));
    document.querySelectorAll("nav button").forEach((n) => n.classList.toggle("ativo", n === b));
    $("#titulo").textContent = b.firstChild.textContent.trim();
    return;
  }
  try {
    b.disabled = true;
    if (d.confirmar) await confirmar(d.confirmar, [...b.closest(".card").querySelectorAll("[data-item]")].map((i) => [i.dataset.item, Number(i.value)]));
    else if (d.cancelar && confirm("Cancelar este pedido?")) await updateDoc(doc(db, "pedidos", d.cancelar), { status: "cancelado" });
    else if (d.estornar && confirm("Estornar e devolver ao estoque?")) await estornar(d.estornar);
    else if (d.salvar) await updateDoc(doc(db, "produtos", d.salvar), {
      preco: Number($(`[data-preco="${d.salvar}"]`).value),
      estoque: increment(Math.trunc(Number($(`[data-entrada="${d.salvar}"]`).value)))
    });
    else if (b.id === "importar") {
      const lote = writeBatch(db);
      PRODUTOS.forEach(({ id, ...p }) => lote.set(doc(db, "produtos", id), p));
      await lote.commit();
    }
    if (d.confirmar) avisar("Venda confirmada e estoque atualizado.");
    if (d.salvar) avisar("Peça salva.");
  } catch (err) { erro(err); }
  b.disabled = false;
});

// ===== REFERÊNCIA AUTOMÁTICA =====
const CORES_REF = { Dourado: 1, Prata: 2, Azul: 3, Amarelo: 4, Branco: 5 };
const numeroDe = (ref) => Number(/^CN(\d+)/i.exec(ref || "")?.[1] || 0);
const codigo = (n) => "CN" + String(n).padStart(4, "0");
const proximoNumero = () => Math.max(0, ...produtos.map((p) => numeroDe(p.ref))) + 1;

function novaRef() {
  const numero = Number($("#modelo").value) || proximoNumero();
  const sufixo = CORES_REF[$("#cor").value];
  return codigo(numero) + (sufixo ? `-${sufixo}` : "");
}
function previa() {
  $("#previaRef").textContent = novaRef();
}
function referencias() {
  const escolhido = $("#modelo").value;
  const modelos = new Map(produtos.filter((p) => numeroDe(p.ref)).map((p) => [numeroDe(p.ref), p.nome]));
  $("#modelo").innerHTML = '<option value="">Peça nova</option>' + [...modelos].map(([n, nome]) => `<option value="${n}">Outra cor de ${codigo(n)} - ${esc(nome)}</option>`).join("");
  $("#modelo").value = escolhido;
  previa();
}
$("#nova").oninput = previa;

$("#nova").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  const p = Object.fromEntries(new FormData(f));
  p.ref = novaRef();
  delete p.modelo;

  if (produtos.some((x) => String(x.ref).toUpperCase() === p.ref)) {
    return avisar("Essa peça já está cadastrada nessa cor.", true);
  }

  p.foto = "";
  p.preco = Number(p.preco);
  p.estoque = parseInt(p.estoque, 10);
  p.novo = true;
  p.top = false;

  try {
    await addDoc(collection(db, "produtos"), p);
    f.reset();
    referencias();
    avisar(`Peça ${p.ref} cadastrada! Nome da foto: ${p.ref}.jpg`);
  } catch (err) { erro(err); }
};

// ===== PROMOÇÕES =====
const dia = (d) => d.toLocaleDateString("sv-SE"); // formato AAAA-MM-DD
function precoNaData(p, data = new Date()) {
  return p.precoPromo && p.promoFim >= dia(data) ? p.precoPromo : p.preco;
}
const precoNormal = (p) => p.precoAntigo || p.preco;

function promocoes() {
  const escolhida = $("#promoPeca").value;
  $("#promoPeca").innerHTML = '<option value="">Escolha…</option>' + produtos.map((p) => `<option value="${p.id}">${esc(p.ref)} - ${esc(p.nome)} (${brl(precoNormal(p))})</option>`).join("");
  $("#promoPeca").value = escolhida;
  $("#promoFim").min = dia(new Date());

  const lista = produtos.filter((p) => p.precoPromo || p.precoAntigo);
  $("#listaPromos").innerHTML = lista.length ? `<table><tr><th>Peça</th><th>De</th><th>Por</th><th>Validade</th><th></th></tr>${lista.map((p) => {
    const validade = !p.promoFim ? "Sem data" : p.promoFim.split("-").reverse().join("/") + (p.promoFim < dia(new Date()) ? " (vencida)" : "");
    return `<tr><td>${esc(p.nome)}</td><td>${brl(precoNormal(p))}</td><td>${brl(p.precoPromo || p.preco)}</td><td>${validade}</td><td><button class="sec" data-encerrar="${p.id}">Encerrar</button></td></tr>`;
  }).join("")}</table>` : vazio("Nenhuma promoção cadastrada.");
}

$("#formPromo").onsubmit = async (e) => {
  e.preventDefault();
  const p = achar($("#promoPeca").value), valor = Number($("#promoPreco").value), fim = $("#promoFim").value;
  if (!p) return avisar("Escolha uma peça.", true);
  if (valor >= precoNormal(p)) return avisar("O preço promocional precisa ser menor que o normal.", true);
  if (fim < dia(new Date())) return avisar("A validade não pode ser uma data passada.", true);
  try {
    await updateDoc(doc(db, "produtos", p.id), { preco: precoNormal(p), precoPromo: valor, promoFim: fim, precoAntigo: deleteField() });
    e.target.reset();
    avisar("Promoção aplicada.");
  } catch (err) { erro(err); }
};

$("#listaPromos").onclick = async (e) => {
  const p = achar(e.target.dataset.encerrar);
  if (!p || !confirm("Encerrar esta promoção?")) return;
  try {
    await updateDoc(doc(db, "produtos", p.id), { preco: precoNormal(p), precoPromo: deleteField(), promoFim: deleteField(), precoAntigo: deleteField() });
    avisar("Promoção encerrada.");
  } catch (err) { erro(err); }
};

// ===== EDITAR E EXCLUIR PEÇAS =====
function listaEditar() {
  const escolhida = $("#editarPeca").value;
  $("#editarPeca").innerHTML = '<option value="">Escolha…</option>' + produtos.map((p) => `<option value="${p.id}">${esc(p.ref)} - ${esc(p.nome)}</option>`).join("");
  $("#editarPeca").value = achar(escolhida) ? escolhida : "";
}

// Ao escolher a peça, preenche os campos com os dados atuais.
$("#editarPeca").onchange = () => {
  const p = achar($("#editarPeca").value), f = $("#formEditar").elements;
  f.nome.value = p?.nome || "";
  f.cat.value = p?.cat === "semijoia" ? "folheados" : p?.cat || "bijuteria";
  f.cor.value = p?.cor || "";
  f.desc.value = p?.desc || "";
};

$("#formEditar").onsubmit = async (e) => {
  e.preventDefault();
  const id = $("#editarPeca").value, f = e.target.elements;
  if (!achar(id)) return avisar("Escolha uma peça.", true);
  try {
    await updateDoc(doc(db, "produtos", id), { nome: f.nome.value.trim(), cat: f.cat.value, cor: f.cor.value, desc: f.desc.value.trim() });
    avisar("Alterações salvas.");
  } catch (err) { erro(err); }
};

$("#excluir").onclick = async () => {
  const p = achar($("#editarPeca").value);
  if (!p) return avisar("Escolha uma peça.", true);
  if (!confirm(`Excluir ${p.ref} - ${p.nome}? Não dá para desfazer.`)) return;
  try {
    await deleteDoc(doc(db, "produtos", p.id));
    $("#formEditar").reset();
    avisar("Peça excluída.");
  } catch (err) { erro(err); }
};

// Menu do celular: o ☰ abre/fecha; escolher uma tela fecha.
$("#abrirMenu").onclick = () => $("aside").classList.toggle("aberto");
$("aside nav").addEventListener("click", (e) => {
  if (e.target.closest("button")) $("aside").classList.remove("aberto");
});