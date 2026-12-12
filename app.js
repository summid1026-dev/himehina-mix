const state = {
  cards: [], pool: "all", left: null, right: null, locked: { left: false, right: false },
  animating: false, transaction: null, transactionId: 0,
};
const imageCache = new Map();
const FLIP_HALF_MS = 300;
const $ = (selector) => document.querySelector(selector);
const els = {
  pool: $("#pool-select"), draw: $("#draw-button"), reset: $("#reset-button"), status: $("#status-message"),
  left: { frame: $("#left-card-frame"), image: $("#left-image"), series: $("#left-series"), number: $("#left-number"), lock: $("#left-lock"), redraw: $("#left-redraw"), hit: $("#left-card-hit") },
  right: { frame: $("#right-card-frame"), image: $("#right-image"), series: $("#right-series"), number: $("#right-number"), lock: $("#right-lock"), redraw: $("#right-redraw"), hit: $("#right-card-hit") },
};
async function loadCards() {
  try { const response = await fetch("data/cards.json"); if (!response.ok) throw new Error("cards.json"); state.cards = await response.json(); }
  catch (error) { setStatus("卡牌数据加载失败，请检查 data/cards.json。"); els.draw.disabled = true; }
}
function poolCards() { return state.cards.filter((card) => card.enabled && (state.pool === "all" || card.id.startsWith(state.pool + "-"))); }
function drawOne(cards) { return cards[Math.floor(Math.random() * cards.length)]; }
function chooseCards() {
  const available = poolCards(), lockedCards = [];
  if (state.locked.left && state.left) lockedCards.push(state.left.id);
  if (state.locked.right && state.right) lockedCards.push(state.right.id);
  const needs = [!state.locked.left, !state.locked.right].filter(Boolean).length;
  if (available.length - lockedCards.length < needs) return null;
  const candidates = available.filter((card) => !lockedCards.includes(card.id));
  const result = { left: state.left, right: state.right };
  if (!state.locked.left) { result.left = drawOne(candidates); candidates.splice(candidates.findIndex((card) => card.id === result.left.id), 1); }
  if (!state.locked.right) result.right = drawOne(candidates);
  return result;
}
function chooseSingle(side) {
  const other = side === "left" ? state.right : state.left;
  const candidates = poolCards().filter((card) => !other || card.id !== other.id);
  if (!candidates.length) return null;
  return { left: side === "left" ? drawOne(candidates) : state.left, right: side === "right" ? drawOne(candidates) : state.right };
}
function reducedMotion() { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
function flipHalfDuration() { return reducedMotion() ? 1 : FLIP_HALF_MS; }
function prepareImage(card) {
  if (!card) return Promise.resolve({ ok: true, image: null });
  if (imageCache.has(card.image)) return imageCache.get(card.image);
  const promise = new Promise((resolve) => {
    const image = new Image();
    let settled = false;
    const finish = (ok) => { if (!settled) { settled = true; resolve({ ok, image }); } };
    image.decoding = "async";
    image.onload = async () => {
      try {
        if (typeof image.decode === "function") await image.decode();
        finish(true);
      } catch (error) { finish(false); }
    };
    image.onerror = () => finish(false);
    image.src = card.image;
    if (image.complete && image.naturalWidth) image.onload();
  });
  imageCache.set(card.image, promise);
  return promise;
}
function updateCardMeta(side, card) {
  if (!card) return;
  const target = els[side];
  target.series.textContent = card.series.replace(/^第一弹：|^第二弹：/, "");
  target.number.textContent = `No.${card.number}`;
}
function setCardImage(side, card, loaded) {
  if (!card) return;
  const target = els[side];
  target.image.alt = `${card.series} No.${card.number}`;
  target.image.dataset.fallback = loaded ? "false" : "true";
  target.image.src = loaded ? card.image : "assets/placeholder-card.svg";
  updateCardMeta(side, card);
}
function resetFlipper(side) {
  const flipper = els[side].frame.querySelector(".card-flipper");
  flipper.classList.remove("is-to-back", "is-at-back", "is-to-front");
  flipper.style.transform = "rotateY(0deg)";
}
function setStatus(message) { els.status.textContent = message; }
function finishTransaction(transaction, message = "本次配对已抽取。") {
  if (state.transaction !== transaction) return;
  transaction.cancelled = true;
  for (const side of transaction.sides) {
    const prepared = transaction.prepared.get(side);
    resetFlipper(side);
    if (!transaction.frontCommitted) setCardImage(side, transaction.result[side], prepared?.ok ?? false);
  }
  state.left = transaction.result.left; state.right = transaction.result.right;
  state.transaction = null; state.animating = false; els.draw.disabled = false;
  setStatus(transaction.failed ? "图片加载失败，已显示占位图。" : message);
}
function revealFront(transaction) {
  if (state.transaction !== transaction || transaction.cancelled) return;
  for (const side of transaction.sides) {
    const prepared = transaction.prepared.get(side);
    setCardImage(side, transaction.result[side], prepared?.ok ?? false);
    const flipper = els[side].frame.querySelector(".card-flipper");
    flipper.classList.remove("is-at-back"); flipper.classList.add("is-to-front");
  }
  transaction.frontCommitted = true;
  transaction.phase = "to-front";
  transaction.frontTimer = window.setTimeout(() => finishTransaction(transaction), flipHalfDuration());
}
function tryReveal(transaction) {
  if (state.transaction !== transaction || transaction.cancelled || transaction.phase !== "at-back") return;
  if (transaction.prepared.size < transaction.sides.length) return;
  if (transaction.skipRequested) finishTransaction(transaction, "已展示本次抽取结果。", true);
  else revealFront(transaction);
}
function reachBack(transaction) {
  if (state.transaction !== transaction || transaction.cancelled) return;
  transaction.phase = "at-back";
  for (const side of transaction.sides) {
    const flipper = els[side].frame.querySelector(".card-flipper");
    flipper.classList.remove("is-to-back"); flipper.classList.add("is-at-back");
  }
  tryReveal(transaction);
}
function skipAnimation() {
  const transaction = state.transaction;
  if (!state.animating || !transaction) return;
  transaction.skipRequested = true;
  if (transaction.phase === "at-back" && transaction.prepared.size === transaction.sides.length) finishTransaction(transaction, "已展示本次抽取结果。", true);
}
function beginTransaction(result, sides) {
  const transaction = { id: ++state.transactionId, result, sides, prepared: new Map(), phase: "to-back", skipRequested: false, cancelled: false };
  state.transaction = transaction; state.animating = true; els.draw.disabled = true;
  for (const side of sides) {
    const flipper = els[side].frame.querySelector(".card-flipper");
    resetFlipper(side); void flipper.offsetWidth; flipper.classList.add("is-to-back");
    prepareImage(result[side]).then((prepared) => {
      if (state.transaction !== transaction || transaction.cancelled) return;
      transaction.prepared.set(side, prepared);
      if (!prepared.ok) { transaction.failed = true; setStatus("图片加载失败，已显示占位图。"); }
      tryReveal(transaction);
    });
  }
  transaction.backTimer = window.setTimeout(() => reachBack(transaction), flipHalfDuration());
  setStatus("抽取中……点击卡牌区域可立即展示结果。");
}
function cancelTransaction() {
  if (!state.transaction) return;
  const transaction = state.transaction;
  transaction.cancelled = true;
  window.clearTimeout(transaction.backTimer); window.clearTimeout(transaction.frontTimer);
  for (const side of transaction.sides) resetFlipper(side);
  state.transaction = null; state.animating = false; els.draw.disabled = false;
}
function draw({ side = "both" } = {}) {
  if (state.animating) { skipAnimation(); return; }
  if (!state.cards.length) return;
  if (side === "both" && state.locked.left && state.locked.right) { setStatus("两张卡牌均已锁定，请先解锁一张再抽卡。"); return; }
  const result = side === "both" ? chooseCards() : chooseSingle(side);
  if (!result) { setStatus("当前卡池中可用卡牌不足，无法组成不重复的配对。"); return; }
  beginTransaction(result, side === "both" ? ["left", "right"].filter((item) => !state.locked[item]) : [side]);
}
function toggleLock(side) {
  if (state.animating) { skipAnimation(); if (state.animating) return; }
  if (!state[side]) { setStatus("请先抽取卡牌，再进行锁定。"); return; }
  state.locked[side] = !state.locked[side]; const target = els[side];
  target.frame.closest(".card-column").classList.toggle("is-locked", state.locked[side]); target.lock.textContent = state.locked[side] ? "解锁" : "锁定";
  target.lock.classList.toggle("is-locked", state.locked[side]); setStatus(state.locked[side] ? `${side === "left" ? "左" : "右"}侧卡牌已锁定。` : "已解除锁定。");
}
function reset() {
  cancelTransaction(); state.left = null; state.right = null; state.locked = { left: false, right: false };
  for (const side of ["left", "right"]) { const target = els[side]; resetFlipper(side); target.frame.closest(".card-column").classList.remove("is-locked"); target.lock.textContent = "锁定"; target.lock.classList.remove("is-locked"); target.image.src = "assets/placeholder-card.svg"; target.image.alt = `${side === "left" ? "左侧" : "右侧"}卡牌占位图`; target.series.textContent = "等待抽取"; target.number.textContent = "—"; }
  els.draw.disabled = false; setStatus("");
}
els.draw.addEventListener("click", () => draw()); els.reset.addEventListener("click", reset);
els.pool.addEventListener("change", () => { state.pool = els.pool.value; reset(); setStatus("已切换卡池，当前结果已清空。"); });
for (const side of ["left", "right"]) { els[side].lock.addEventListener("click", () => toggleLock(side)); els[side].redraw.addEventListener("click", () => draw({ side })); els[side].hit.addEventListener("click", skipAnimation); }
loadCards();
for (const side of ["left", "right"]) els[side].image.addEventListener("error", () => {
  const image = els[side].image;
  if (image.src.endsWith("/assets/placeholder-card.svg")) return;
  image.dataset.fallback = "true"; image.src = "assets/placeholder-card.svg";
  setStatus("图片加载失败，已显示占位图。");
});
