/* 使い方ガイドの台本（kikeba）。初めて開いた人には自動で再生する。
 * 本物の画面で、見本 FAQ を入れ、質問して答えを出して見せる。
 * 利用者のデータを守るため:
 *  - 自分の FAQ がすでに入っているときは「見本を入れる」を本当には押さない（上書きしない）。
 *  - 「FAQ に足す候補」の記録が最初から空のときだけ、答えられない質問を本当に送り、最後に「記録を消す」で消す。
 *    記録がすでにあるときは消せないので、送らずに説明だけにする。 */
window.addEventListener("load", function () {
  var $ = function (id) { return document.getElementById(id); };
  var demo = { ownFaq: false, gapsBefore: 0, pending: false, watch: null };

  function gapCount() { return document.querySelectorAll("#gaps li").length; }
  function tourOpen() { return !!document.querySelector('div[role="dialog"][aria-live]'); }
  // お試しで増えた記録を消す（記録が最初から空だったときだけ）
  function cleanup() {
    if (demo.watch) { clearInterval(demo.watch); demo.watch = null; }
    if (demo.pending && demo.gapsBefore === 0 && gapCount() > 0) $("gapclear").click();
    demo.pending = false;
  }
  // 途中でガイドを閉じても記録が残らないよう、閉じたら消す
  function watchClose() {
    if (demo.watch) return;
    demo.watch = setInterval(function () { if (!tourOpen()) cleanup(); }, 400);
  }

  var steps = [
    { title: "社内の質問に、FAQ の原文で答えます", text: "社内 FAQ を入れておくと、質問に FAQ の文章そのままで答えます。\nFAQ にないことは言いません。データは送りません。",
      onEnter: function () {
        if (demo.pending) return; // 戻ってきたときは最初の状態を取り直さない
        var v = $("faq").value.trim();
        demo.ownFaq = !!v && v !== window.Kikeba.SAMPLE_FAQ.trim();
        demo.gapsBefore = gapCount();
      } },
    { sel: "#sample", title: "1. FAQ を入れる", text: "管理する人が社内 FAQ の表を貼ります。今回は「見本を入れる」で試します。", act: "click", real: true,
      onEnter: function () {
        $("faqbox").open = true;
        this.real = !demo.ownFaq;
        this.text = demo.ownFaq ? "管理する人が社内 FAQ の表を貼ります。（いま入っている FAQ はそのまま使います）"
          : "管理する人が社内 FAQ の表を貼ります。今回は「見本を入れる」で試します。";
      } },
    { sel: "#q", title: "2. ふだんの言い方で聞く", text: "「PW忘れた」のような短い言い方でも大丈夫です。", type: "PW忘れた", real: true },
    { sel: "#go", title: "「聞く」を押す", text: "Enter キーでも聞けます。", act: "click", real: true,
      onEnter: function () {
        // 自分の FAQ だと答えられず記録が増えることがある。記録を消せないとき（最初からある）は押さない
        this.real = !(demo.ownFaq && demo.gapsBefore > 0);
        if (this.real && demo.ownFaq) { demo.pending = true; watchClose(); }
      } },
    { sel: "#result .hit.first", title: "3. FAQ の原文が出ます", text: "合った FAQ の回答・窓口・更新日をそのまま見せます。", ms: 5200 },
    { sel: "#q", title: "FAQ にない質問だと", text: "たとえば「給料日はいつ」と聞いてみます。", type: "給料日はいつ", real: true, enter: true,
      onEnter: function () {
        this.enter = demo.gapsBefore === 0;
        if (this.enter) { demo.pending = true; watchClose(); }
      } },
    { sel: "#result", title: "4. 「該当なし」と窓口", text: "答えをでっち上げず、聞く先の窓口を案内します。", ms: 5000,
      onEnter: function () {
        var sent = demo.gapsBefore === 0;
        this.sel = sent ? "#result" : null;
        this.text = sent ? "答えをでっち上げず、聞く先の窓口を案内します。"
          : "FAQ にない質問には「該当なし」と出して、聞く先の窓口を案内します。（今回は送らずに説明だけにします）";
      } },
    { sel: "details:has(#gapclear)", title: "5. FAQ に足す候補", text: "答えられなかった質問はこの端末に記録され、CSV で書き出せます。FAQ を育てるのに使います。\n（いまのお試しの記録は消しておきます）", ms: 6500,
      onEnter: function () {
        $("gaps").closest("details").open = true;
        if (demo.pending) setTimeout(cleanup, 3800);
      } }
  ];
  Tour.init({ key: "kikeba-v2", steps: steps });
});
