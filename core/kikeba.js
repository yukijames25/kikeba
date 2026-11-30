// core/kikeba.js — 社内 FAQ から、質問に合う「原文」を探して返す。文章は作らない。純関数・通信なし。
// 検索: 文字 2-gram ＋ 社内用語の言い換え辞書 ＋ BM25。答えられないときは担当窓口を返す。
(function (root) {
  "use strict";

  function nfkc(s) { return String(s == null ? "" : s).normalize("NFKC"); }
  function blank(v) { return v == null || nfkc(v).trim() === ""; }

  // 言い換え（同じ意味の語を 1 つの記号にまとめる）。長い語から順に置き換える。
  var SYNONYMS = [
    ["pw", ["パスワード", "password", "パスワ-ド", "pw", "暗証番号"]],
    ["有給", ["年次有給休暇", "有給休暇", "有給", "有休", "年休"]],
    ["pc", ["パソコン", "ノートpc", "pc", "端末"]],
    ["経費", ["経費精算", "立替精算", "立て替え", "立替", "経費"]],
    ["vpn", ["リモート接続", "社外から接続", "社外からアクセス", "vpn"]],
    ["押印", ["押印", "印鑑", "はんこ", "ハンコ", "判子"]],
    ["転居", ["住所変更", "引っ越し", "引越し", "引越", "転居"]],
    ["通勤", ["通勤手当", "通勤費", "定期代", "定期券"]],
    ["wifi", ["wi-fi", "wifi", "無線lan", "無線"]],
    ["年調", ["年末調整", "年調"]],
    ["健診", ["健康診断", "健診"]],
    ["休職", ["休職", "長期休暇"]],
    ["ロック", ["ロックされ", "ロックアウト", "ロック"]],
    ["忘れ", ["忘れ", "わすれ", "分からなくなった", "わからなくなった"]],
    ["入館", ["入館証", "社員証", "セキュリティカード", "カードキー"]],
    ["つなが", ["繋が", "つなが", "接続でき", "接続し"]],
    ["残", ["残日数", "残高", "残り", "残って", "あと何日"]]
  ];
  var VARIANTS = [];
  SYNONYMS.forEach(function (g) { g[1].forEach(function (v) { VARIANTS.push([nfkc(v).toLowerCase(), "\u0001" + g[0] + "\u0002"]); }); });
  VARIANTS.sort(function (a, b) { return b[0].length - a[0].length; });

  var VAR_MAP = {};
  VARIANTS.forEach(function (v) { VAR_MAP[v[0]] = v[1]; });
  var VAR_RE = new RegExp(VARIANTS.map(function (v) { return v[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|"), "g");
  // 1 回の走査で置き換える（置き換えた結果をもう一度置き換えない）。
  function prep(s) {
    return nfkc(s).toLowerCase().replace(VAR_RE, function (m) { return VAR_MAP[m]; });
  }

  var HIRA_ONLY = /^[ぁ-ゟ]+$/;
  var KANJI = /[一-鿿]/;
  // 語（言い換え記号）と、残りの文字の 2-gram。ひらがなだけの 2-gram（助詞・活用）は捨てる。
  function tokenize(s) {
    var t = prep(s), out = [];
    t = t.replace(/\u0001([^\u0002]+)\u0002/g, function (_, w) { out.push("#" + w); return " "; });
    t.split(/[\s　、。，．,.!?！？「」『』()（）\[\]【】・:：;；\/\-~〜…"'`]+/).forEach(function (seg) {
      if (!seg) return;
      if (/^[a-z0-9]+$/.test(seg)) { out.push(seg); return; }
      if (seg.length === 1) { if (!HIRA_ONLY.test(seg)) out.push(seg); return; }
      // 漢字 1 字も語にする（「残って」と「残り」のような活用違いを拾う）。
      for (var k = 0; k < seg.length; k++) if (KANJI.test(seg.charAt(k))) out.push("@" + seg.charAt(k));
      for (var i = 0; i < seg.length - 1; i++) {
        var bg = seg.substr(i, 2);
        if (!HIRA_ONLY.test(bg)) out.push(bg);
      }
    });
    return out;
  }

  function parseDate(v) {
    var m = /^(\d{4})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})日?$/.exec(nfkc(v).trim());
    if (!m) return null;
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    return m[1] + "-" + p(+m[2]) + "-" + p(+m[3]);
  }

  // ---- FAQ の表 ----
  function splitLine(line, sep) {
    var out = [], cur = "", q = false;
    for (var i = 0; i < line.length; i++) {
      var c = line.charAt(i);
      if (q) {
        if (c === '"') { if (line.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false; }
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === sep) { out.push(cur); cur = ""; }
      else cur += c;
    }
    out.push(cur);
    return out;
  }
  // CSV の引用符の中の改行に対応して行に分ける。
  function splitRecords(text) {
    var recs = [], cur = "", q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      if (c === '"') q = !q;
      if (!q && (c === "\n" || c === "\r")) {
        if (c === "\r" && text.charAt(i + 1) === "\n") i++;
        if (cur.trim() !== "") recs.push(cur);
        cur = "";
      } else cur += c;
    }
    if (cur.trim() !== "") recs.push(cur);
    return recs;
  }
  var COLS = [
    ["question", /^(質問|q$|問い|よくある質問|faq)/i],
    ["answer", /^(回答|a$|答え|返答)/i],
    ["contact", /(窓口|担当|問い合わせ先|連絡先)/],
    ["updated", /(更新|改訂|日付)/],
    ["keywords", /(キーワード|別の言い方|言い換え|タグ)/],
    ["category", /(カテゴリ|分類|区分)/]
  ];
  function parseFaq(text) {
    var recs = splitRecords(String(text || "").replace(/^﻿/, ""));
    if (!recs.length) return { items: [], missing: ["question", "answer"] };
    var sep = recs[0].indexOf("\t") >= 0 ? "\t" : ",";
    var head = splitLine(recs[0], sep).map(function (c) { return nfkc(c).trim(); });
    var map = {};
    head.forEach(function (h, i) {
      for (var j = 0; j < COLS.length; j++) if (map[COLS[j][0]] == null && COLS[j][1].test(h)) { map[COLS[j][0]] = i; return; }
    });
    var missing = ["question", "answer"].filter(function (k) { return map[k] == null; });
    var items = [];
    recs.slice(1).forEach(function (l, n) {
      var c = splitLine(l, sep).map(function (x) { return x.trim(); });
      var it = { id: n + 1, line: n + 2 };
      COLS.forEach(function (col) { it[col[0]] = map[col[0]] == null ? "" : (c[map[col[0]]] || ""); });
      if (!blank(it.question) && !blank(it.answer)) items.push(it);
    });
    return { items: items, missing: missing };
  }

  // ---- 索引と検索（BM25）----
  function buildIndex(items) {
    var docs = items.map(function (it) {
      var head = tokenize(it.question).concat(tokenize(it.keywords), tokenize(it.category));
      var body = tokenize(it.answer);
      var tf = {};
      head.forEach(function (w) { tf[w] = (tf[w] || 0) + 2; });
      body.forEach(function (w) { tf[w] = (tf[w] || 0) + 1; });
      var headSet = {}; head.forEach(function (w) { headSet[w] = 1; });
      var bodySet = {}; body.forEach(function (w) { bodySet[w] = 1; });
      return { item: it, tf: tf, len: head.length * 2 + body.length, head: headSet, body: bodySet };
    });
    var df = {};
    docs.forEach(function (d) { Object.keys(d.tf).forEach(function (w) { df[w] = (df[w] || 0) + 1; }); });
    var avg = docs.reduce(function (s, d) { return s + d.len; }, 0) / (docs.length || 1);
    return { docs: docs, df: df, avg: avg, n: docs.length };
  }

  function idf(ix, w) { var d = ix.df[w] || 0; return Math.log(1 + (ix.n - d + 0.5) / (d + 0.5)); }

  // 質問に答える。status: "answer"（原文で答えられる）| "maybe"（候補はあるが自信がない）| "none"
  // opts: { today, staleDays(既定 365), topK(既定 3), defaultContact }
  function ask(query, ix, opts) {
    opts = opts || {};
    var q = tokenize(query);
    var uniq = q.filter(function (w, i) { return q.indexOf(w) === i; });
    var empty = { query: query, status: "none", hits: [], contact: opts.defaultContact || "", tokens: uniq };
    if (!uniq.length || !ix.n) return empty;
    var k1 = 1.2, b = 0.75;
    // FAQ のどこにも出てこない語は、どの FAQ が合うかの手がかりにならないので分母から外す。
    // ただし、知っている語の割合（knownFrac）が低い質問は自信を下げる。
    var known = uniq.filter(function (w) { return ix.df[w]; });
    // 知っている語の割合は、漢字 1 字（@）を除いた語・2-gram で数える（1 字はどこにでも合いやすい）。
    var multi = uniq.filter(function (w) { return w.charAt(0) !== "@"; });
    var base = multi.length ? multi : uniq;
    var knownFrac = base.filter(function (w) { return ix.df[w]; }).length / base.length;
    var totalIdf = known.reduce(function (s, w) { return s + idf(ix, w); }, 0);
    var scored = ix.docs.map(function (d) {
      var s = 0, got = 0;
      uniq.forEach(function (w) {
        var f = d.tf[w];
        if (!f) return;
        var wi = idf(ix, w);
        s += wi * (f * (k1 + 1)) / (f + k1 * (1 - b + b * d.len / ix.avg));
        got += d.head[w] ? wi : wi * 0.5;
      });
      return { item: d.item, score: s, coverage: totalIdf ? got / totalIdf : 0 };
    }).filter(function (x) { return x.score > 0; })
      .sort(function (a, b2) { return b2.score - a.score; });

    var today = parseDate(opts.today) || new Date().toISOString().slice(0, 10);
    var staleDays = opts.staleDays == null ? 365 : opts.staleDays;
    var hits = scored.slice(0, opts.topK || 3).map(function (x) {
      var up = parseDate(x.item.updated);
      var age = up ? Math.round((Date.parse(today) - Date.parse(up)) / 86400000) : null;
      return { item: x.item, score: Math.round(x.score * 100) / 100, coverage: Math.round(x.coverage * 100) / 100, stale: age != null && age > staleDays, ageDays: age };
    });
    if (!hits.length) return empty;
    var top = hits[0];
    var status = top.coverage >= 0.6 && knownFrac >= 0.6 ? "answer"
      : top.coverage >= 0.3 && knownFrac >= 0.3 ? "maybe" : "none";
    // 答えられないときも、手がかりが少しでも合った FAQ の窓口に回す。何も合わなければ既定の窓口。
    var contact = (status !== "none" || (top.coverage >= 0.2 && knownFrac > 0)) && top.item.contact ? top.item.contact : (opts.defaultContact || "");
    return { query: query, status: status, hits: status === "none" ? [] : hits, contact: contact, tokens: uniq, knownFrac: Math.round(knownFrac * 100) / 100, nearest: top.item.question };
  }

  // 答えられなかった質問の記録を CSV に（FAQ に足す候補）。
  function csvCell(v) {
    var s = String(v == null ? "" : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function gapsToCSV(log) {
    var lines = [["日時", "質問", "判定", "いちばん近かった FAQ", "回してほしい窓口"].map(csvCell).join(",")];
    log.forEach(function (r) { lines.push([r.at, r.query, r.status, r.nearest || "", r.contact || ""].map(csvCell).join(",")); });
    return lines.join("\r\n") + "\r\n";
  }

  var SAMPLE_FAQ = [
    "質問,回答,窓口,更新日,キーワード,カテゴリ",
    "パスワードを忘れました,社内ポータルのログイン画面にある「パスワードを忘れた方」から再設定してください。本人確認のため社用携帯に確認コードが届きます。,情報システム部（内線 1234）,2026-10-01,ログインできない,アカウント",
    "アカウントがロックされました,5 回続けて間違えると 30 分ロックされます。30 分待っても解除されない場合は情報システム部に連絡してください。,情報システム部（内線 1234）,2026-10-01,ログインできない,アカウント",
    "社外からVPNで接続するには,ポータルの「ソフトウェア」から VPN クライアントを入れ、社員番号とパスワードでログインします。初回は情報システム部への申請が必要です。,情報システム部（内線 1234）,2025-04-01,在宅勤務 テレワーク,ネットワーク",
    "会議室のWi-Fiにつながりません,来客用ではなく社員用のネットワークを選んでください。PC の再起動で直らない場合は情報システム部へ。,情報システム部（内線 1234）,2026-06-15,ネットにつながらない,ネットワーク",
    "PCが壊れた・動かない,電源が入らない・画面が映らない場合は、代替機を貸し出します。情報システム部の窓口に PC を持ってきてください。,情報システム部（内線 1234）,2026-03-01,故障 修理,機器",
    "有給休暇の残り日数を確認したい,勤怠システムのトップ画面の「休暇残高」に表示されます。,人事部（内線 2000）,2026-04-01,休み 残高,勤怠",
    "有給休暇の申請方法,勤怠システムで前日までに申請し、上長の承認を受けてください。当日の急な休みは、上長に連絡したうえで事後申請します。,人事部（内線 2000）,2026-04-01,休みたい 取りたい 取得,勤怠",
    "引っ越したときの手続き,住所変更届を人事システムから出してください。通勤経路が変わる場合は通勤手当の変更申請も必要です。,人事部（内線 2000）,2026-02-01,住所,手続き",
    "通勤手当の金額が変わった,定期代が変わった場合は、人事システムから通勤手当の変更申請をしてください。翌月の給与で調整します。,人事部（内線 2000）,2026-02-01,定期,給与",
    "年末調整の書類はいつまで,毎年 11 月末までに人事システムで入力してください。保険料控除証明書の原本は人事部へ提出します。,人事部（内線 2000）,2024-11-01,控除 保険,給与",
    "経費精算の締め日,毎月 5 日締めで、前月分の経費を精算システムから申請してください。領収書の原本は申請後 1 週間以内に経理部へ。,経理部（内線 3000）,2026-10-15,立替 領収書 締め切り,経費",
    "取引先との会食費は経費になりますか,接待交際費として精算できます。参加者の氏名・会社名と人数を記入してください。1 人 5000 円を超える場合は事前申請が必要です。,経理部（内線 3000）,2026-10-15,飲み会 接待 費用,経費",
    "契約書に押印してほしい,押印申請システムから契約書の PDF と稟議番号を添えて申請してください。法務部の確認後、総務部が押印します。,総務部（内線 4000）,2026-01-10,判子 契約,手続き",
    "社員証をなくしました,すぐに総務部へ連絡してください。悪用を防ぐため入館権限を止め、再発行します（再発行手数料 1000 円）。,総務部（内線 4000）,2026-05-01,紛失 カード,手続き",
    "健康診断の日程,毎年 6 月に社内で実施します。都合が悪い場合は提携クリニックで個別に受診できます。,人事部（内線 2000）,2026-04-01,健診 病院,健康"
  ].join("\n");

  var api = { SYNONYMS: SYNONYMS, tokenize: tokenize, parseFaq: parseFaq, buildIndex: buildIndex, ask: ask, gapsToCSV: gapsToCSV, SAMPLE_FAQ: SAMPLE_FAQ };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Kikeba = api;
})(this);
