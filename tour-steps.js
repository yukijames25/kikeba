/* 使い方ガイドの手順（kikeba） */
window.addEventListener("load", function () {
  Tour.init({ key: "kikeba", steps: [
    { title: "kikeba へようこそ", text: "社内 FAQ の原文だけで質問に答えます。文章を作らないので、FAQ にないことは言いません。" },
    { sel: "#faqbox", title: "1. FAQ を入れる（管理する人）", text: "質問・回答・窓口・更新日の表を貼ります。「見本を入れる」で試せます。", onEnter: function () { document.getElementById("faqbox").open = true; } },
    { sel: "#q", title: "2. 質問する", text: "「PW忘れた」「有休あと何日？」のように、ふだんの言い方で聞けます。言い換えは自動でそろえます。" },
    { sel: "#gapcsv", title: "3. FAQ に足す候補", text: "答えられなかった質問は、この端末に記録されます。CSV で書き出して、FAQ を育てるのに使ってください。" }
  ]});
});
