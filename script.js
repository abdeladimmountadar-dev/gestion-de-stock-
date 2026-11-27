'use strict';
/* ===== REBELLE BY SAFAA — Gestion de boutique ===== */
const KEY = 'rebelle_db', AUTH = 'rebelle_auth', LOW = 5;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const defDB = () => ({ products: [], movements: [], clients: [], sales: [], returns: [],
  cats: ['Robes', 'Pantalons', 'Chemises', 'Vestes', 'Accessoires'],
  colors: ['Noir', 'Blanc', 'Rouge', 'Bleu', 'Vert', 'Beige', 'Rose'] });
let db = loadDB(), cart = [], chart = null, page = 'dashboard';

function loadDB() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); return d && Array.isArray(d.products) ? Object.assign(defDB(), d) : defDB(); }
  catch (e) { return defDB(); }
}
const save = () => localStorage.setItem(KEY, JSON.stringify(db));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const num = v => { const n = parseFloat(v); return isFinite(n) ? n : NaN; };
const fmt = n => (Number(n) || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' DH';
const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const today = () => iso(new Date());
const fdate = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }) : '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const prod = id => db.products.find(p => p.id === id);
const sortedSales = () => [...db.sales].sort((a, b) => (b.date + b.ts).localeCompare(a.date + a.ts));
const empty = (t, c = 6) => `<tr><td colspan="${c}" class="empty">${t}</td></tr>`;
const avail = i => i.qty - (i.ret || 0);
const recalc = s => {
  s.total = s.items.reduce((a, i) => a + avail(i) * i.price, 0);
  s.profit = s.items.reduce((a, i) => a + avail(i) * (i.price - i.cost), 0);
};

function toast(msg, type) {
  const t = document.createElement('div');
  t.className = 'toast ' + (type || ''); t.textContent = msg;
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), 3500);
}

/* ===== Modal ===== */
function modal(title, html, onOk, okText = 'Enregistrer', danger) {
  $('#mTitle').textContent = title;
  $('#mBody').innerHTML = `<form id="mForm">${html}<div class="actions"><button type="button" class="btn ghost" onclick="closeModal()">${onOk ? 'Annuler' : 'Fermer'}</button>${onOk ? `<button class="btn ${danger ? 'danger' : 'primary'}">${okText}</button>` : ''}</div></form>`;
  $('#modal').classList.add('open');
  const f = $('#mForm');
  f.onsubmit = e => { e.preventDefault(); if (onOk && onOk(Object.fromEntries(new FormData(f))) === false) return; closeModal(); };
  const first = f.querySelector('input,select'); if (first) first.focus();
}
const closeModal = () => $('#modal').classList.remove('open');
const confirmBox = (msg, fn, txt = 'Confirmer') => modal('Confirmation', `<p style="margin-top:10px">${msg}</p>`, () => { fn(); }, txt, true);

/* ===== Navigation & auth ===== */
const TITLES = { dashboard: 'Tableau de bord', products: 'Produits', stock: 'Gestion du stock', sales: 'Ventes & clients', history: 'Historique des ventes', returns: 'Retours d\'articles', reports: 'Rapports', settings: 'Paramètres & sauvegarde' };
function show(p) {
  page = p;
  $$('.page').forEach(s => s.classList.toggle('active', s.id === 'p-' + p));
  $$('#nav button').forEach(b => b.classList.toggle('active', b.dataset.page === p));
  $('#pageTitle').textContent = TITLES[p];
  $('#sidebar').classList.remove('open');
  render();
}
function enterApp() {
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
  $('#todayDate').textContent = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  show('dashboard');
}

/* ===== Helpers de données ===== */
function opts(list, sel, ph) {
  return (ph !== undefined ? `<option value="">${ph}</option>` : '') + list.map(x => `<option value="${esc(x.v ?? x)}" ${(x.v ?? x) === sel ? 'selected' : ''}>${esc(x.t ?? x)}</option>`).join('');
}
const prodOpts = sel => opts(db.products.map(p => ({ v: p.id, t: `${p.name} (${p.color || '-'}) — stock ${p.qty}` })), sel);
function soldMap(from, to) {
  const m = {};
  db.sales.filter(s => (!from || s.date >= from) && (!to || s.date <= to)).forEach(s => s.items.forEach(i => {
    const q = avail(i); if (q <= 0) return;
    const k = i.pid; m[k] = m[k] || { name: i.name, qty: 0, rev: 0 }; m[k].qty += q; m[k].rev += q * i.price;
  }));
  return m;
}
const best = m => Object.values(m).sort((a, b) => b.qty - a.qty).slice(0, 5);
const slow = m => db.products.filter(p => p.qty > 0).map(p => ({ name: p.name, qty: (m[p.id] || {}).qty || 0, stock: p.qty })).sort((a, b) => a.qty - b.qty).slice(0, 5);
const bestHTML = m => { const b = best(m); return b.length ? b.map(x => `<div class="list-item"><span>${esc(x.name)}</span><b class="pos">${x.qty} vendus</b></div>`).join('') : '<div class="empty">Aucune vente enregistrée.</div>'; };
const slowHTML = m => { const s = slow(m); return s.length ? s.map(x => `<div class="list-item"><span>${esc(x.name)}</span><span><b>${x.qty}</b> vendus · stock ${x.stock}</span></div>`).join('') : '<div class="empty">Aucun produit en stock.</div>'; };
const lowHTML = () => { const l = db.products.filter(p => p.qty <= LOW); return l.length ? l.map(p => `<div class="list-item"><span>${esc(p.name)} <small>(${esc(p.color || '')})</small></span><span class="badge b-low">${p.qty} restant(s)</span></div>`).join('') : '<div class="empty">✅ Aucun produit en stock faible.</div>'; };

/* ===== Rendu ===== */
function render() {
  ({ dashboard: rDash, products: rProducts, stock: rStock, sales: rSales, history: rHistory, returns: rReturns, reports: rReports, settings: rSettings }[page])();
}

function rDash() {
  const rev = db.sales.reduce((a, s) => a + s.total, 0), pr = db.sales.reduce((a, s) => a + s.profit, 0);
  const qty = db.products.reduce((a, p) => a + p.qty, 0), low = db.products.filter(p => p.qty <= LOW).length;
  const ref = db.returns.reduce((a, r) => a + r.amount, 0);
  const st = [['Ventes totales (nettes)', fmt(rev), '#8b7cf6'], ['Bénéfice total', fmt(pr), '#2ec4b6'], ['Produits', db.products.length, '#4a90ff'], ['Quantité en stock', qty, '#4fd8a0'], ['Stock faible', low, '#ff6b6b'], ['Nombre de ventes', db.sales.length, '#ffc857'], ['Retours remboursés', fmt(ref), '#e879b9']];
  $('#dashStats').innerHTML = st.map(s => `<div class="stat" style="--c:${s[2]}"><span>${s[0]}</span><b>${s[1]}</b></div>`).join('');
  // Comparaison mensuelle (6 derniers mois)
  const months = []; const d = new Date(); d.setDate(1);
  for (let i = 5; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); months.push({ k: iso(x).slice(0, 7), l: x.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) }); }
  months.forEach(m => m.v = db.sales.filter(s => s.date.slice(0, 7) === m.k).reduce((a, s) => a + s.total, 0));
  const mx = Math.max(...months.map(m => m.v), 1);
  $('#monthly').innerHTML = months.map(m => `<div style="margin-bottom:12px"><div class="inline" style="justify-content:space-between"><span>${m.l}</span><b>${fmt(m.v)}</b></div><div class="bar"><i style="width:${m.v / mx * 100}%"></i></div></div>`).join('');
  $('#recentSales').innerHTML = sortedSales().slice(0, 5).map(s => `<div class="list-item"><span>${fdate(s.date)}<br><small>${esc(s.clientName || 'Client de passage')}</small></span><b>${fmt(s.total)}</b></div>`).join('') || '<div class="empty">Aucune vente pour le moment.</div>';
  $('#dashLow').innerHTML = lowHTML(); $('#bestSellers').innerHTML = bestHTML(soldMap()); $('#slowMovers').innerHTML = slowHTML(soldMap());
  drawDonut();
}
function drawDonut() {
  if (chart) { chart.destroy(); chart = null; }
  if (typeof Chart === 'undefined') return;
  const byCat = {}; db.sales.forEach(s => s.items.forEach(i => { const c = i.cat || 'Autre'; byCat[c] = (byCat[c] || 0) + avail(i) * i.price; }));
  let labels = Object.keys(byCat).filter(k => byCat[k] > 0), data = labels.map(k => byCat[k]);
  if (!labels.length) { labels = ['Aucune vente']; data = [1]; }
  const pal = ['#8b7cf6', '#2ec4b6', '#4a90ff', '#ff6b6b', '#4fd8a0', '#ffc857', '#e879b9', '#9aa6cf'];
  Chart.defaults.color = '#b9c1e0';
  chart = new Chart($('#donut'), { type: 'doughnut', data: { labels, datasets: [{ data, backgroundColor: labels[0] === 'Aucune vente' ? ['#26335f'] : pal, borderWidth: 3, borderColor: '#141e3c' }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '64%', plugins: { legend: { position: 'bottom', labels: { color: '#b9c1e0', padding: 16 } }, tooltip: { callbacks: { label: c => ' ' + c.label + ' : ' + (labels[0] === 'Aucune vente' ? '0 DH' : fmt(c.parsed)) } } } } });
}

function rProducts() {
  const q = $('#prodSearch').value.trim().toLowerCase(), cs = $('#prodCat').value;
  const cur = $('#prodCat').value;
  $('#prodCat').innerHTML = opts(db.cats, cur, 'Toutes les catégories');
  const list = db.products.filter(p => (!cs || p.cat === cs) && (!q || (p.name + p.cat + p.color).toLowerCase().includes(q)));
  $('#prodBody').innerHTML = list.map(p => {
    const mg = p.sell > 0 ? (p.sell - p.buy) / p.sell * 100 : 0;
    return `<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.cat)}</td><td>${esc(p.color)}</td><td>${fmt(p.buy)}</td><td>${fmt(p.sell)}</td>
    <td><span class="badge ${p.qty <= LOW ? 'b-low' : 'b-ok'}">${p.qty}</span></td><td>${fmt(p.qty * p.buy)}</td><td class="${mg >= 0 ? 'pos' : 'neg'}">${mg.toFixed(1)} %<br><small>${fmt(p.sell - p.buy)}/u</small></td>
    <td class="act"><button class="btn sm" onclick="productForm('${p.id}')">Modifier</button><button class="btn sm danger" onclick="delProduct('${p.id}')">Supprimer</button></td></tr>`;
  }).join('') || empty('Aucun produit. Cliquez sur « Ajouter un produit » pour commencer.', 9);
}
function productForm(id) {
  const p = id ? prod(id) : null;
  if (!db.cats.length || !db.colors.length) return toast('Ajoutez d\'abord des catégories et des couleurs dans les paramètres.', 'error');
  const cats = p && !db.cats.includes(p.cat) ? [...db.cats, p.cat] : db.cats, cols = p && !db.colors.includes(p.color) ? [...db.colors, p.color] : db.colors;
  modal(p ? 'Modifier le produit' : 'Ajouter un produit', `
    <label>Nom du produit</label><input name="name" required value="${esc(p ? p.name : '')}">
    <div class="row2"><div><label>Catégorie</label><select name="cat">${opts(cats, p && p.cat)}</select></div><div><label>Couleur</label><select name="color">${opts(cols, p && p.color)}</select></div></div>
    <div class="row2"><div><label>Prix d'achat (DH)</label><input name="buy" type="number" min="0" step="0.01" required value="${p ? p.buy : ''}"></div><div><label>Prix de vente (DH)</label><input name="sell" type="number" min="0" step="0.01" required value="${p ? p.sell : ''}"></div></div>
    <label>Quantité en stock</label><input name="qty" type="number" min="0" step="1" required value="${p ? p.qty : 0}">`, d => {
    const name = d.name.trim(), buy = num(d.buy), sell = num(d.sell), qty = num(d.qty);
    if (!name) { toast('Le nom est obligatoire.', 'error'); return false; }
    if (!(buy >= 0) || !(sell >= 0)) { toast('Prix invalides.', 'error'); return false; }
    if (!Number.isInteger(qty) || qty < 0) { toast('La quantité doit être un entier positif.', 'error'); return false; }
    if (sell < buy && !confirm('Le prix de vente est inférieur au prix d\'achat. Continuer ?')) return false;
    if (p) {
      const diff = qty - p.qty; Object.assign(p, { name, cat: d.cat, color: d.color, buy, sell });
      if (diff) { p.qty = qty; db.movements.push({ id: uid(), pid: p.id, pname: p.name, type: 'ajustement', delta: diff, after: qty, date: today(), note: 'Modification du produit' }); }
      toast('Produit modifié.');
    } else {
      const n = { id: uid(), name, cat: d.cat, color: d.color, buy, sell, qty };
      db.products.push(n);
      if (qty) db.movements.push({ id: uid(), pid: n.id, pname: name, type: 'entree', delta: qty, after: qty, date: today(), note: 'Stock initial' });
      toast('Produit ajouté.');
    }
    save(); render();
  });
}
function delProduct(id) {
  const p = prod(id);
  confirmBox(`Supprimer « ${esc(p.name)} » ? L'historique des ventes sera conservé.`, () => { db.products = db.products.filter(x => x.id !== id); cart = cart.filter(c => c.pid !== id); save(); render(); toast('Produit supprimé.'); }, 'Supprimer');
}

/* ===== Stock ===== */
const TYPES = { entree: ['Entrée', 'b-in'], sortie: ['Sortie', 'b-out'], ajustement: ['Ajustement', 'b-adj'], vente: ['Vente', 'b-sale'], retour: ['Retour', 'b-ret'] };
function rStock() {
  const cur = $('#sProd').value; $('#sProd').innerHTML = prodOpts(cur);
  if (!$('#sDate').value) $('#sDate').value = today();
  $('#stockLow').innerHTML = lowHTML();
  $('#moveBody').innerHTML = [...db.movements].sort((a, b) => b.date.localeCompare(a.date)).map(m => {
    const t = TYPES[m.type] || ['?', '']; const p = prod(m.pid);
    return `<tr><td>${fdate(m.date)}</td><td>${esc(p ? p.name : m.pname)}${p ? '' : ' <small>(supprimé)</small>'}</td><td><span class="badge ${t[1]}">${t[0]}</span></td><td class="${m.delta >= 0 ? 'pos' : 'neg'}">${m.delta > 0 ? '+' : ''}${m.delta}</td><td>${m.after}</td><td>${esc(m.note || '')}</td>
    <td class="act">${m.type === 'vente' || m.type === 'retour' ? '' : `<button class="btn sm danger" onclick="delMove('${m.id}')">Supprimer</button>`}</td></tr>`;
  }).join('') || empty('Aucun mouvement enregistré.', 7);
}
function stockSubmit(e) {
  e.preventDefault();
  const p = prod($('#sProd').value), type = $('#sType').value, q = num($('#sQty').value);
  if (!p) return toast('Choisissez un produit.', 'error');
  if (!Number.isInteger(q) || q < 0 || (type !== 'ajustement' && q === 0)) return toast('Quantité invalide.', 'error');
  let delta = type === 'entree' ? q : type === 'sortie' ? -q : q - p.qty;
  if (p.qty + delta < 0) return toast(`Stock insuffisant : ${p.qty} disponible(s).`, 'error');
  p.qty += delta;
  db.movements.push({ id: uid(), pid: p.id, pname: p.name, type, delta, after: p.qty, date: $('#sDate').value || today(), note: $('#sNote').value.trim() });
  save(); $('#sQty').value = ''; $('#sNote').value = ''; render(); toast('Mouvement enregistré.');
}
function delMove(id) {
  const m = db.movements.find(x => x.id === id), p = prod(m.pid);
  confirmBox('Supprimer ce mouvement ? Son effet sur le stock sera annulé.', () => {
    if (p) { if (p.qty - m.delta < 0) return toast('Impossible : le stock deviendrait négatif.', 'error'); p.qty -= m.delta; }
    db.movements = db.movements.filter(x => x.id !== id); save(); render(); toast('Mouvement supprimé.');
  }, 'Supprimer');
}

/* ===== Ventes & clients ===== */
function rSales() {
  const sp = $('#cProd').value, sc = $('#cClient').value;
  $('#cProd').innerHTML = prodOpts(sp);
  $('#cClient').innerHTML = opts(db.clients.map(c => ({ v: c.id, t: c.name })), sc, '— Client de passage —');
  if (!$('#cDate').value) $('#cDate').value = today();
  let tot = 0, pr = 0;
  $('#cartBody').innerHTML = cart.map((c, i) => {
    const p = prod(c.pid); tot += c.qty * c.price; pr += c.qty * (c.price - p.buy);
    return `<tr><td>${esc(p.name)}<br><small>stock : ${p.qty}</small></td><td><input type="number" min="1" step="1" value="${c.qty}" onchange="setCart(${i},'qty',this.value)"></td><td><input type="number" min="0" step="0.01" value="${c.price}" onchange="setCart(${i},'price',this.value)"></td><td>${fmt(c.qty * c.price)}</td><td><button class="btn sm danger" onclick="cart.splice(${i},1);rSales()">✕</button></td></tr>`;
  }).join('') || empty('Le panier est vide.', 5);
  $('#cartTotal').textContent = fmt(tot); $('#cartProfit').textContent = fmt(pr); $('#cartProfit').className = pr >= 0 ? 'pos' : 'neg';
  $('#clientList').innerHTML = db.clients.map(c => `<div class="list-item"><span><b>${esc(c.name)}</b><br><small>${esc(c.note || '')}</small></span><span class="inline"><button class="btn sm" onclick="clientForm('${c.id}')">Modifier</button><button class="btn sm danger" onclick="delClient('${c.id}')">✕</button></span></div>`).join('') || '<div class="empty">Aucun client enregistré.</div>';
}
function addCart() {
  const p = prod($('#cProd').value), q = num($('#cQty').value);
  if (!p) return toast('Choisissez un produit.', 'error');
  if (!Number.isInteger(q) || q < 1) return toast('Quantité invalide.', 'error');
  const ex = cart.find(c => c.pid === p.id), already = ex ? ex.qty : 0;
  if (already + q > p.qty) return toast(`Stock insuffisant : ${p.qty} disponible(s).`, 'error');
  if (ex) ex.qty += q; else cart.push({ pid: p.id, qty: q, price: p.sell });
  $('#cQty').value = 1; rSales();
}
function setCart(i, k, v) {
  const c = cart[i], n = num(v), p = prod(c.pid);
  if (k === 'qty') { if (!Number.isInteger(n) || n < 1) toast('Quantité invalide.', 'error'); else if (n > p.qty) toast(`Stock insuffisant : ${p.qty} disponible(s).`, 'error'); else c.qty = n; }
  else { if (!(n >= 0)) toast('Prix invalide.', 'error'); else c.price = n; }
  rSales();
}
function confirmSale() {
  if (!cart.length) return toast('Ajoutez au moins un produit au panier.', 'error');
  for (const c of cart) { const p = prod(c.pid); if (!p || c.qty > p.qty) return toast(`Stock insuffisant pour « ${p ? p.name : 'produit'} ».`, 'error'); }
  const cl = db.clients.find(c => c.id === $('#cClient').value), date = $('#cDate').value || today(), sid = uid();
  const items = cart.map(c => { const p = prod(c.pid); return { pid: p.id, name: p.name, cat: p.cat, color: p.color, qty: c.qty, price: c.price, cost: p.buy, ret: 0 }; });
  items.forEach(i => { const p = prod(i.pid); p.qty -= i.qty; db.movements.push({ id: uid(), pid: p.id, pname: p.name, type: 'vente', delta: -i.qty, after: p.qty, date, note: 'Vente', saleId: sid }); });
  const s = { id: sid, ts: Date.now(), date, clientId: cl ? cl.id : '', clientName: cl ? cl.name : '', items, total: 0, profit: 0 };
  recalc(s); db.sales.push(s);
  cart = []; save(); rSales(); toast('Vente enregistrée avec succès.');
}
function clientForm(id) {
  const c = id ? db.clients.find(x => x.id === id) : null;
  modal(c ? 'Modifier le client' : 'Ajouter un client', `<label>Nom du client</label><input name="name" required value="${esc(c ? c.name : '')}"><label>Ville / remarque</label><input name="note" value="${esc(c ? c.note : '')}">`, d => {
    const name = d.name.trim(); if (!name) { toast('Le nom est obligatoire.', 'error'); return false; }
    if (c) { c.name = name; c.note = d.note.trim(); } else db.clients.push({ id: uid(), name, note: d.note.trim() });
    save(); render(); toast(c ? 'Client modifié.' : 'Client ajouté.');
  });
}
function delClient(id) {
  confirmBox('Supprimer ce client ? Ses ventes passées restent dans l\'historique.', () => { db.clients = db.clients.filter(c => c.id !== id); save(); render(); toast('Client supprimé.'); }, 'Supprimer');
}

/* ===== Historique ===== */
function rHistory() {
  $('#histBody').innerHTML = sortedSales().map(s => {
    const hasRet = s.items.some(i => i.ret), canRet = s.items.some(i => avail(i) > 0);
    return `<tr><td>${fdate(s.date)}</td><td>${esc(s.clientName || 'Client de passage')}</td><td>${esc(s.items.map(i => i.name).join(', '))}${hasRet ? ' <span class="badge b-ret">Retour</span>' : ''}</td><td>${s.items.reduce((a, i) => a + avail(i), 0)}</td><td><b>${fmt(s.total)}</b></td><td class="pos">${fmt(s.profit)}</td>
    <td class="act"><button class="btn sm" onclick="viewSale('${s.id}')">Détails</button>${canRet ? `<button class="btn sm warn" onclick="returnSale('${s.id}')">Retour</button>` : ''}<button class="btn sm danger" onclick="delSale('${s.id}')">Supprimer</button></td></tr>`;
  }).join('') || empty('Aucune vente enregistrée.', 7);
}
function viewSale(id) {
  const s = db.sales.find(x => x.id === id);
  modal('Détails de la vente', `<p style="color:var(--muted);margin:6px 0 12px">${fdate(s.date)} · ${esc(s.clientName || 'Client de passage')}</p>
  <div class="tw"><table style="min-width:0"><thead><tr><th>Produit</th><th>Qté</th><th>Prix</th><th>Total net</th></tr></thead><tbody>${s.items.map(i => `<tr><td>${esc(i.name)}<br><small>${esc(i.cat || '')} ${esc(i.color || '')}</small></td><td>${i.qty}${i.ret ? `<br><small class="neg">${i.ret} retourné(s)</small>` : ''}</td><td>${fmt(i.price)}</td><td>${fmt(avail(i) * i.price)}</td></tr>`).join('')}</tbody></table></div>
  <div class="list-item"><span>Total net</span><b>${fmt(s.total)}</b></div><div class="list-item"><span>Bénéfice net</span><b class="pos">${fmt(s.profit)}</b></div>`, null);
}
function delSale(id) {
  confirmBox('Supprimer cette vente ? Les quantités seront remises en stock (ses retours seront aussi supprimés).', () => {
    const s = db.sales.find(x => x.id === id);
    s.items.forEach(i => { const p = prod(i.pid); if (p) p.qty += avail(i); });
    db.movements = db.movements.filter(m => m.saleId !== id); db.returns = db.returns.filter(r => r.saleId !== id); db.sales = db.sales.filter(x => x.id !== id);
    save(); render(); toast('Vente supprimée, stock restauré.');
  }, 'Supprimer');
}
function returnSale(id) { show('returns'); $('#retSale').value = id; rReturns(); }

/* ===== Retours ===== */
function rReturns() {
  const list = sortedSales().filter(s => s.items.some(i => avail(i) > 0));
  let cur = $('#retSale').value; if (!list.some(s => s.id === cur)) cur = list[0] ? list[0].id : '';
  $('#retSale').innerHTML = list.length ? opts(list.map(s => ({ v: s.id, t: `${fdate(s.date)} — ${s.clientName || 'Client de passage'} — ${fmt(s.total)}` })), cur) : '<option value="">Aucune vente à retourner</option>';
  if (!$('#retDate').value) $('#retDate').value = today();
  const s = db.sales.find(x => x.id === cur);
  $('#retItems').innerHTML = s ? `<div class="tw"><table style="min-width:0"><thead><tr><th>Produit</th><th>Prix</th><th>Retournable</th><th>Qté à retourner</th></tr></thead><tbody>${s.items.map((i, k) => avail(i) > 0 ? `<tr><td>${esc(i.name)}<br><small>${esc(i.color || '')}</small></td><td>${fmt(i.price)}</td><td>${avail(i)}</td><td><input class="retq" type="number" min="0" max="${avail(i)}" step="1" value="0" data-i="${k}"></td></tr>` : '').join('')}</tbody></table></div>` : '<div class="empty">Aucune vente avec des articles retournables.</div>';
  updRefund();
  const tot = db.returns.reduce((a, r) => a + r.amount, 0), units = db.returns.reduce((a, r) => a + r.items.reduce((b, i) => b + i.qty, 0), 0);
  $('#retSummary').innerHTML = `<div class="list-item"><span>Nombre de retours</span><b>${db.returns.length}</b></div><div class="list-item"><span>Articles retournés</span><b>${units}</b></div><div class="list-item"><span>Total remboursé</span><b class="neg">${fmt(tot)}</b></div>`;
  $('#retBody').innerHTML = [...db.returns].sort((a, b) => (b.date + b.ts).localeCompare(a.date + a.ts)).map(r => `<tr><td>${fdate(r.date)}</td><td>${esc(r.clientName || 'Client de passage')}</td><td>${esc(r.items.map(i => i.name + ' ×' + i.qty).join(', '))}</td><td class="neg">${fmt(r.amount)}</td><td>${esc(r.reason || '—')}</td><td class="act"><button class="btn sm danger" onclick="delReturn('${r.id}')">Annuler</button></td></tr>`).join('') || empty('Aucun retour enregistré.', 6);
}
function updRefund() {
  const s = db.sales.find(x => x.id === $('#retSale').value); let t = 0;
  if (s) $$('.retq').forEach(inp => { const q = num(inp.value); if (q > 0) t += q * s.items[+inp.dataset.i].price; });
  $('#retRefund').textContent = fmt(t);
}
function retSubmit(e) {
  e.preventDefault();
  const s = db.sales.find(x => x.id === $('#retSale').value);
  if (!s) return toast('Choisissez une vente.', 'error');
  const lines = [];
  for (const inp of $$('.retq')) {
    const q = num(inp.value), i = s.items[+inp.dataset.i];
    if (!(q >= 0) || !Number.isInteger(q)) return toast('Quantité invalide.', 'error');
    if (q > avail(i)) return toast(`« ${i.name} » : maximum ${avail(i)} retournable(s).`, 'error');
    if (q > 0) lines.push({ idx: +inp.dataset.i, pid: i.pid, name: i.name, qty: q, price: i.price, cost: i.cost });
  }
  if (!lines.length) return toast('Saisissez au moins une quantité à retourner.', 'error');
  const date = $('#retDate').value || today(), reason = $('#retReason').value.trim(), rid = uid();
  lines.forEach(l => {
    s.items[l.idx].ret = (s.items[l.idx].ret || 0) + l.qty;
    const p = prod(l.pid);
    if (p) { p.qty += l.qty; db.movements.push({ id: uid(), pid: p.id, pname: p.name, type: 'retour', delta: l.qty, after: p.qty, date, note: 'Retour' + (reason ? ' : ' + reason : ''), saleId: s.id, retId: rid }); }
  });
  recalc(s);
  db.returns.push({ id: rid, ts: Date.now(), saleId: s.id, date, clientName: s.clientName, items: lines, reason, amount: lines.reduce((a, l) => a + l.qty * l.price, 0), profit: lines.reduce((a, l) => a + l.qty * (l.price - l.cost), 0) });
  save(); $('#retReason').value = ''; rReturns(); toast('Retour enregistré, stock mis à jour.');
}
function delReturn(id) {
  const r = db.returns.find(x => x.id === id), s = db.sales.find(x => x.id === r.saleId);
  confirmBox('Annuler ce retour ? Les articles seront retirés du stock et la vente retrouvera son montant d\'origine.', () => {
    for (const l of r.items) { const p = prod(l.pid); if (p && p.qty < l.qty) return toast(`Stock insuffisant pour annuler le retour de « ${l.name} ».`, 'error'); }
    r.items.forEach(l => { const p = prod(l.pid); if (p) p.qty -= l.qty; if (s) s.items[l.idx].ret = Math.max(0, (s.items[l.idx].ret || 0) - l.qty); });
    if (s) recalc(s);
    db.movements = db.movements.filter(m => m.retId !== id); db.returns = db.returns.filter(x => x.id !== id);
    save(); render(); toast('Retour annulé.');
  }, 'Annuler le retour');
}

/* ===== Rapports ===== */
function rReports() {
  const p = $('#rPeriod').value, t = today(); let f = t, e = t;
  if (p === 'week') { const d = new Date(); d.setDate(d.getDate() - 6); f = iso(d); }
  else if (p === 'month') f = t.slice(0, 8) + '01';
  else if (p === 'custom') { f = $('#rFrom').value || t; e = $('#rTo').value || t; if (f > e) [f, e] = [e, f]; }
  $('#rFrom').disabled = $('#rTo').disabled = p !== 'custom';
  if (p !== 'custom') { $('#rFrom').value = f; $('#rTo').value = e; }
  $('#rTitle').textContent = `Période : du ${fdate(f)} au ${fdate(e)} — REBELLE BY SAFAA`;
  const sales = sortedSales().filter(s => s.date >= f && s.date <= e), m = soldMap(f, e);
  const rets = db.returns.filter(r => r.date >= f && r.date <= e);
  const rev = sales.reduce((a, s) => a + s.total, 0), pr = sales.reduce((a, s) => a + s.profit, 0), sv = db.products.reduce((a, x) => a + x.qty * x.buy, 0);
  $('#rStats').innerHTML = [['Chiffre d\'affaires net', fmt(rev), '#8b7cf6'], ['Bénéfice net', fmt(pr), '#2ec4b6'], ['Nombre de ventes', sales.length, '#4a90ff'], ['Retours (période)', `${rets.length} · ${fmt(rets.reduce((a, r) => a + r.amount, 0))}`, '#e879b9'], ['Valeur du stock', fmt(sv), '#ff6b6b']].map(s => `<div class="stat" style="--c:${s[2]}"><span>${s[0]}</span><b>${s[1]}</b></div>`).join('');
  $('#rBest').innerHTML = bestHTML(m); $('#rSlow').innerHTML = slowHTML(m);
  $('#rSales').innerHTML = sales.map(s => `<tr><td>${fdate(s.date)}</td><td>${esc(s.clientName || 'Client de passage')}</td><td>${fmt(s.total)}</td><td class="pos">${fmt(s.profit)}</td></tr>`).join('') || empty('Aucune vente sur cette période.', 4);
}

/* ===== Paramètres ===== */
function rSettings() {
  $('#catChips').innerHTML = db.cats.map((c, i) => `<span class="chip">${esc(c)}<button onclick="delItem('cats',${i})" aria-label="Supprimer">✕</button></span>`).join('') || '<span class="empty">Aucune catégorie.</span>';
  $('#colorChips').innerHTML = db.colors.map((c, i) => `<span class="chip">${esc(c)}<button onclick="delItem('colors',${i})" aria-label="Supprimer">✕</button></span>`).join('') || '<span class="empty">Aucune couleur.</span>';
}
function addItem(key, inputId) {
  const v = $(inputId).value.trim();
  if (!v) return toast('Saisissez un nom.', 'error');
  if (db[key].some(x => x.toLowerCase() === v.toLowerCase())) return toast('Cet élément existe déjà.', 'error');
  db[key].push(v); $(inputId).value = ''; save(); rSettings(); toast('Ajouté.');
}
function delItem(key, i) { db[key].splice(i, 1); save(); rSettings(); toast('Supprimé.'); }
function exportBackup() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' }));
  a.download = `rebelle-sauvegarde-${today()}.json`; a.click(); URL.revokeObjectURL(a.href); toast('Sauvegarde exportée.');
}
function importBackup(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      if (!d || !Array.isArray(d.products) || !Array.isArray(d.sales)) throw 0;
      confirmBox('Importer cette sauvegarde ? Les données actuelles seront remplacées.', () => { db = Object.assign(defDB(), d); cart = []; save(); render(); toast('Sauvegarde importée.'); }, 'Importer');
    } catch (e) { toast('Fichier de sauvegarde invalide.', 'error'); }
  };
  r.readAsText(file); $('#importFile').value = '';
}

/* ===== Initialisation (écouteurs liés une seule fois) ===== */
document.addEventListener('DOMContentLoaded', () => {
  $('#loginForm').addEventListener('submit', e => {
    e.preventDefault();
    if ($('#lUser').value.trim() === 'safaa' && $('#lPass').value === '12345') { localStorage.setItem(AUTH, '1'); $('#lErr').textContent = ''; enterApp(); }
    else $('#lErr').textContent = 'Nom d\'utilisateur ou mot de passe incorrect.';
  });
  $('#togglePw').addEventListener('click', () => { const i = $('#lPass'), h = i.type === 'password'; i.type = h ? 'text' : 'password'; $('#togglePw').textContent = h ? 'Masquer' : 'Afficher'; });
  $('#logoutBtn').addEventListener('click', () => { localStorage.removeItem(AUTH); $('#app').classList.add('hidden'); $('#login').classList.remove('hidden'); $('#loginForm').reset(); });
  $('#nav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) show(b.dataset.page); });
  $('#burger').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
  $('#addProductBtn').addEventListener('click', () => productForm());
  $('#prodSearch').addEventListener('input', rProducts); $('#prodCat').addEventListener('change', rProducts);
  $('#stockForm').addEventListener('submit', stockSubmit);
  $('#addCartBtn').addEventListener('click', addCart); $('#confirmSaleBtn').addEventListener('click', confirmSale);
  $('#addClientBtn').addEventListener('click', () => clientForm());
  $('#retForm').addEventListener('submit', retSubmit);
  $('#retSale').addEventListener('change', rReturns);
  $('#retItems').addEventListener('input', updRefund);
  ['rPeriod', 'rFrom', 'rTo'].forEach(id => $('#' + id).addEventListener('change', rReports));
  $('#pdfBtn').addEventListener('click', () => { rReports(); window.print(); });
  $('#addCatBtn').addEventListener('click', () => addItem('cats', '#newCat'));
  $('#addColorBtn').addEventListener('click', () => addItem('colors', '#newColor'));
  $('#exportBtn').addEventListener('click', exportBackup);
  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', e => e.target.files[0] && importBackup(e.target.files[0]));
  $('#resetBtn').addEventListener('click', () => confirmBox('Supprimer TOUTES les données (produits, ventes, clients, stock, retours) ? Cette action est irréversible.', () => { db = defDB(); cart = []; save(); render(); toast('Données réinitialisées.'); }, 'Tout supprimer'));
  if (localStorage.getItem(AUTH) === '1') enterApp();
});