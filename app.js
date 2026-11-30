// app.js — 画面の配線だけ。検索は core/kikeba.js。通信はしない。
// FAQ と「答えられなかった質問」の記録は、利用者が選んだときだけこのブラウザの localStorage に置く。
(function () {
  "use strict";
  var K = window.Kikeba;
  var $ = function (id) { return document.getElementById(id); };
  var FAQ_KEY = "kikeba.faq", GAP_KEY = "kikeba.gaps";
  var ix = null, gaps = [];

  function store(get, key, val) {
    try { if (get) return localStorage.getItem(key); if (val == null) localStorage.removeItem(key); else localStorage.setItem(key, val); }
    catch (e) { return null; }
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function showMsg(s) { $("msg").textContent = s; $("msg").hidden = !s; }
  function now() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") + " " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }

  function load() {
    var p = K.parseFaq($("faq").value);
    showMsg(p.missing.length ? "列が見つかりません: " + p.missing.map(function (k) { return k === "question" ? "質問" : "回答"; }).join("・") : (p.items.length ? "" : "FAQ がありません"));
    ix = p.items.length ? K.buildIndex(p.items) : null;
    $("count").textContent = ix ? "FAQ " + p.items.length + " 件から探します" : "FAQ を読み込んでください（下の「社内 FAQ」）";
    if ($("remember").checked) store(false, FAQ_KEY, $("faq").value); else store(false, FAQ_KEY, null);
    if (!ix) $("faqbox").open = true;
  }

  function ask() {
    var q = $("q").value.trim();
    var out = $("result");
    out.textContent = "";
    if (!q) return;
    if (!ix) { out.appendChild(el("p", "msg", "先に社内 FAQ を読み込んでください")); $("faqbox").open = true; return; }
    var r = K.ask(q, ix, { staleDays: Number($("stale").value) || 365, defaultContact: $("defc").value.trim() });
    var label = { answer: "回答", maybe: "候補（自信なし）", none: "該当なし" }[r.status];
    var head = el("div", "row");
    head.appendChild(el("span", "badge b-" + r.status, label));
    out.appendChild(head);

    if (r.status === "none") {
      out.appendChild(el("p", null, "FAQ に合う答えが見つかりませんでした。"));
    }
    r.hits.forEach(function (h, i) {
      var box = el("div", "hit" + (i === 0 ? " first" : ""));
      box.appendChild(el("div", "q", "Q. " + h.item.question));
      box.appendChild(el("div", "a", h.item.answer));
      var meta = el("div", "meta");
      if (h.item.contact) meta.appendChild(el("span", null, "窓口: " + h.item.contact));
      if (h.item.updated) meta.appendChild(el("span", null, "更新: " + h.item.updated));
      if (h.stale) meta.appendChild(el("span", "badge b-stale", "更新から " + h.ageDays + " 日。内容が古い可能性"));
      meta.appendChild(el("span", null, "一致度 " + Math.round(h.coverage * 100) + "%"));
      box.appendChild(meta);
      out.appendChild(box);
    });
    if (r.contact) {
      var c = el("div", "contact");
      c.appendChild(document.createTextNode(r.status === "answer" ? "解決しないときは " : "担当窓口に聞いてください： "));
      c.appendChild(el("b", null, r.contact));
      out.appendChild(c);
    }
    if (r.status === "none") addGap(r);
    else {
      var fb = el("div", "feedback");
      fb.appendChild(el("span", null, "解決しましたか？"));
      var yes = el("button", null, "解決した"), no = el("button", null, "解決しなかった");
      yes.addEventListener("click", function () { fb.textContent = "ありがとうございます。"; });
      no.addEventListener("click", function () { addGap(r); fb.textContent = "FAQ に足す候補として記録しました（この端末だけ）。"; });
      fb.appendChild(yes); fb.appendChild(no);
      out.appendChild(fb);
    }
  }

  function addGap(r) {
    gaps.push({ at: now(), query: r.query, status: r.status, nearest: r.hits[0] ? r.hits[0].item.question : (r.nearest || ""), contact: r.contact });
    store(false, GAP_KEY, JSON.stringify(gaps));
    renderGaps();
  }
  function renderGaps() {
    var ul = $("gaps");
    ul.textContent = "";
    gaps.slice(-50).reverse().forEach(function (g) { ul.appendChild(el("li", null, g.at + "　" + g.query + "（" + (g.status === "none" ? "該当なし" : "解決せず") + "）")); });
    $("gapn").textContent = gaps.length ? "：" + gaps.length + " 件" : "";
  }

  function download() {
    var blob = new Blob(["﻿" + K.gapsToCSV(gaps)], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "kikeba_FAQに足す候補.csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  // 起動時: 覚えていた FAQ と記録を読む
  var saved = store(true, FAQ_KEY);
  if (saved) { $("faq").value = saved; $("remember").checked = true; }
  try { gaps = JSON.parse(store(true, GAP_KEY) || "[]") || []; } catch (e) { gaps = []; }
  renderGaps();
  load();

  $("go").addEventListener("click", ask);
  $("q").addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.isComposing) ask(); });
  $("load").addEventListener("click", load);
  $("sample").addEventListener("click", function () { $("faq").value = K.SAMPLE_FAQ; load(); });
  $("remember").addEventListener("change", load);
  $("gapcsv").addEventListener("click", download);
  $("gapclear").addEventListener("click", function () { gaps = []; store(false, GAP_KEY, null); renderGaps(); });
})();
