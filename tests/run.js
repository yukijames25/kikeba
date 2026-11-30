// node tests/run.js — 依存なし。
// 検索の閾値はサンプル FAQ と「調整用の質問」で決めた。調整に使っていない質問 8 件の結果は README に別に記録している（7/8）。
"use strict";
var K = require("../core/kikeba.js");
var pass = 0, fail = 0;
function t(name, got, want) {
  var ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "\n     got  " + JSON.stringify(got) + "\n     want " + JSON.stringify(want)));
}
var p = K.parseFaq(K.SAMPLE_FAQ);
var ix = K.buildIndex(p.items);
var O = { today: "2026-11-30", defaultContact: "総務部（代表）" };
function top(q) { var r = K.ask(q, ix, O); return [r.status, r.hits.length ? r.hits[0].item.id : null]; }

// --- 読み取りと語の切り方 ---
t("01 サンプル FAQ を 15 件読める", [p.items.length, p.missing], [15, []]);
t("02 言い換え: PW と パスワード は同じ語", [K.tokenize("PW").join(), K.tokenize("パスワード").join()], ["#pw", "#pw"]);
t("03 置き換えた結果をもう一度置き換えない（pw の中の pw）", K.tokenize("pw忘れた").join(" "), "#pw #忘れ");
t("04 ひらがなだけの 2-gram（助詞）は捨てる", K.tokenize("ですか").length, 0);
t("05 全角英数も読める", K.tokenize("ＶＰＮ").join(), "#vpn");
var q = K.parseFaq('質問,回答\n"改行を含む, 質問","1 行目\n2 行目"');
t("06 引用符の中のカンマと改行", [q.items.length, q.items[0].question, q.items[0].answer], [1, "改行を含む, 質問", "1 行目\n2 行目"]);
t("07 必須の列がないと知らせる", K.parseFaq("メモ,担当\nx,y").missing, ["question", "answer"]);

// --- 答えられる質問 ---
t("08 PW忘れた → パスワード再設定", top("PW忘れた"), ["answer", 1]);
t("09 わからなくなった ＝ 忘れた", top("パスワードがわからなくなった"), ["answer", 1]);
t("10 有休あと何日 → 残日数", top("有休あと何日残ってる？"), ["answer", 6]);
t("11 有給を取りたい → 申請方法", top("有給を取りたい"), ["answer", 7]);
t("12 引越し → 住所変更", top("引越ししました"), ["answer", 8]);
t("13 Wi-Fi の表記ゆれ・繋がる／つながる", top("wifiが繋がらない"), ["answer", 4]);
t("14 ロックされた", top("ロックされた"), ["answer", 2]);
t("15 経費の締め切り", top("経費の締め切りは"), ["answer", 11]);
t("16 パソコン ＝ PC", top("パソコンが動かない"), ["answer", 5]);

// --- 自信がないときは「候補」 ---
t("17 はんこ → 押印（候補）", top("はんこを押してほしい"), ["maybe", 13]);
t("18 入館証 ＝ 社員証（候補）", top("入館証を落とした"), ["maybe", 14]);
t("19 会議室の予約は Wi-Fi の FAQ を断定しない", top("会議室を予約したい")[0], "maybe");

// --- 答えられない質問 ---
t("20 給料日（FAQ にない）→ 該当なし", top("給料日はいつ"), ["none", null]);
t("21 育休（FAQ にない）→ 有給の答えを断定しない", top("育休を取りたい")[0], "none");
t("22 出張の日当（FAQ にない）→ 該当なし", top("出張の日当はいくら")[0], "none");
var r = K.ask("社食のメニュー", ix, O);
t("23 該当なしでも窓口を返す", [r.status, r.contact !== ""], ["none", true]);
r = K.ask("宇宙旅行", ix, O);
t("24 何も合わなければ既定の窓口", [r.status, r.contact], ["none", "総務部（代表）"]);
t("25 空の質問", K.ask("   ", ix, O).status, "none");

// --- 古い回答 ---
r = K.ask("年末調整いつまで", ix, O);
t("26 2 年前に更新した FAQ は「古い可能性」", [r.status, r.hits[0].stale, r.hits[0].ageDays], ["answer", true, 759]);
r = K.ask("年末調整いつまで", ix, { today: "2026-11-30", staleDays: 1000 });
t("27 古いとみなす日数は設定できる", r.hits[0].stale, false);

// --- 記録の書き出し ---
var csv = K.gapsToCSV([{ at: "2026-11-30 10:00", query: "=1+1", status: "none", nearest: "", contact: "人事部" }]);
t("28 記録 CSV で数式を無効化", csv.indexOf("'=1+1") > 0, true);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
