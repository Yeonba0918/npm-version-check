(() => {
  "use strict";

  const { catalog, snapshot } = window.VERSION_DATA;
  const { scopes, compareNotices, lookup } = window.VersionCompare;
  const el = id => document.getElementById(id);
  const create = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const settings = { name: snapshot.name, from: snapshot.from, to: snapshot.to };
  let lastGood = { ...settings, source: "snapshot", at: snapshot.at, groups: compareNotices(snapshot.before, snapshot.after) };
  let shown = lastGood;
  let scope = "all";
  let mode = "";
  let exampleSwapped = false;
  let pending = null;
  const timeFormat = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });

  function fillSelect(select, values, selected) {
    const options = document.createDocumentFragment();
    for (const value of values) options.append(new Option(value, value));
    select.replaceChildren(options);
    select.value = selected;
  }

  function loadVersions() {
    const versions = catalog[settings.name].versions;
    fillSelect(el("from-version"), versions, settings.from);
    fillSelect(el("to-version"), versions, settings.to);
  }

  function samePair(left, right) {
    return left && right && left.name === right.name && left.from === right.from && left.to === right.to;
  }

  function feedback(message = "", tone = "", retry = false) {
    el("feedback").hidden = !message;
    el("feedback").dataset.tone = tone;
    el("feedback-text").textContent = message;
    el("retry").hidden = !retry;
  }

  function setBusy(busy) {
    el("compare-form").setAttribute("aria-busy", String(busy));
    el("compare-button").disabled = busy;
    el("compare-label").textContent = busy ? "조회 중" : "비교하기";
  }

  function stopPending() {
    if (pending) {
      const task = pending;
      pending = null;
      clearTimeout(task.timer);
      task.controller.abort();
    }
    setBusy(false);
  }

  function makeMetrics() {
    for (const item of scopes) {
      const button = create("button", "metric " + item.key);
      button.type = "button";
      button.id = "card-" + item.key;
      button.setAttribute("aria-controls", "notice-table-wrap");
      const label = create("span", "metric-info");
      const count = create("span", "metric-count");
      const number = create("b", "", "0");
      number.id = "count-" + item.key;
      count.append(number, document.createTextNode("건"));
      label.append(create("span", "metric-label", item.label), count);
      const icon = create("span", "venn");
      icon.setAttribute("aria-hidden", "true");
      icon.append(create("i"));
      button.append(label, icon);
      button.addEventListener("click", () => {
        scope = scope === item.key ? "all" : item.key;
        renderList();
        announceList();
      });
      el("metrics").append(button);
    }
  }

  function buildRow(item, record) {
    const tr = create("tr");
    const detail = create("td");
    detail.append(create("div", "notice-name", record.title), create("span", "notice-id", record.id));
    const group = create("td");
    group.append(create("span", "tag " + item.key, item.label));
    tr.append(detail, group);
    if (mode !== "example") {
      const linkCell = create("td");
      const link = create("a", "source-link", "원문 보기");
      link.href = "https://osv.dev/vulnerability/" + encodeURIComponent(record.id);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.setAttribute("aria-label", record.id + " OSV 원문 보기 (새 탭)");
      linkCell.append(link);
      tr.append(linkCell);
    }
    return tr;
  }

  function renderList() {
    const term = el("search").value.trim().toLowerCase();
    const rows = document.createDocumentFragment();
    let count = 0;
    for (const item of scopes) {
      const data = shown.groups[item.key];
      const active = scope === item.key;
      const button = el("card-" + item.key);
      button.setAttribute("aria-pressed", String(active));
      button.setAttribute("aria-label", item.full + " " + data.length + "건, 공지 필터");
      el("count-" + item.key).textContent = data.length;
      if (scope !== "all" && !active) continue;
      for (const record of data) {
        if (term && !(record.id + " " + record.title).toLowerCase().includes(term)) continue;
        rows.append(buildRow(item, record));
        count++;
      }
    }
    el("notices").replaceChildren(rows);
    el("list-count").textContent = count;
    el("reset-filter").hidden = scope === "all";
    el("notice-table-wrap").hidden = count === 0;
    el("empty").hidden = count > 0;
    el("clear-search").hidden = !term;
    document.querySelector("th.source-col").hidden = mode === "example";
    if (!count) {
      el("empty-title").textContent = term ? "검색 결과가 없어요." : (scope === "all" ? "조회된 공지 없음" : "이 그룹에서 조회된 공지 없음");
      el("empty-detail").textContent = term ? "다른 제목이나 공지 ID로 검색해 보세요." : (scope === "all" ? "선택한 두 버전에서 일치하는 활성 OSV 공지를 찾지 못했어요." : "다른 그룹을 누르거나 전체 공지를 확인하세요.");
    }
  }

  function announceList() {
    const item = scopes.find(entry => entry.key === scope);
    el("announcer").textContent = (item ? item.label : "전체") + " 공지 " + el("list-count").textContent + "건";
  }

  function showResult(result, reset = true) {
    shown = result;
    if (reset) {
      scope = "all";
      el("search").value = "";
    }
    el("results").hidden = false;
    el("context").textContent = result.name + "  " + result.from + " → " + result.to;
    const stamp = el("source-time");
    if (result.source === "example") {
      stamp.textContent = "수업용 가상 데이터";
    } else {
      const prefix = result.source === "live" ? "OSV 조회" : "저장된 OSV 조회";
      stamp.textContent = prefix + " · " + timeFormat.format(new Date(result.at)) + " KST";
    }
    renderList();
  }

  async function runComparison() {
    stopPending();
    const target = { ...settings };
    const task = { controller: new AbortController(), timer: 0, timedOut: false };
    pending = task;
    task.timer = setTimeout(() => {
      task.timedOut = true;
      task.controller.abort();
    }, 20000);
    setBusy(true);
    feedback("두 버전의 공개 보안 공지를 조회하고 있어요.");
    try {
      const result = await lookup(target, task.controller.signal);
      if (pending !== task || mode !== "compare") return;
      lastGood = result;
      showResult(result);
      feedback();
      el("announcer").textContent = "비교 완료. " + scopes.map(item => item.label + " " + result.groups[item.key].length + "건").join(", ");
    } catch (err) {
      if (pending !== task || mode !== "compare") return;
      task.controller.abort();
      const reuse = samePair(lastGood, target);
      if (reuse) showResult(lastGood, false);
      else el("results").hidden = true;
      const reason = task.timedOut ? "응답 시간이 초과됐어요." : (err instanceof TypeError ? "네트워크 연결을 확인하세요." : (err.message || "요청을 완료하지 못했어요."));
      feedback("비교 실패. " + reason + (reuse ? " 아래에는 이전 조회 결과를 표시했어요." : ""), "error", true);
    } finally {
      clearTimeout(task.timer);
      if (pending === task) {
        pending = null;
        setBusy(false);
      }
    }
  }

  function settingsChanged() {
    stopPending();
    const hadResult = !el("results").hidden;
    if (!hadResult) showResult(lastGood);
    if (!samePair(lastGood, settings)) feedback("선택이 바뀌었어요. ‘비교하기’를 누르면 새 결과를 볼 수 있어요.");
    else feedback();
  }

  function showExample() {
    const a = { id: "공지 A", title: "실습 파일 불러오기 관련 공지" };
    const b = { id: "공지 B", title: "설정값 처리 관련 공지" };
    const c = { id: "공지 C", title: "오류 메시지 표시 관련 공지" };
    const before = exampleSwapped ? [b, c] : [a, b];
    const after = exampleSwapped ? [a, b] : [b, c];
    const from = exampleSwapped ? "1.1.0" : "1.0.0";
    const to = exampleSwapped ? "1.0.0" : "1.1.0";
    el("example-from").textContent = from;
    el("example-to").textContent = to;
    el("example-before").textContent = before.map(item => item.id).join(" · ");
    el("example-after").textContent = after.map(item => item.id).join(" · ");
    showResult({ name: "수업 예시", from, to, source: "example", groups: compareNotices(before, after) });
    announceList();
  }

  function switchMode() {
    const hash = window.location.hash;
    if (mode && hash !== "#compare" && hash !== "#example" && hash !== "") return;
    const next = hash === "#example" ? "example" : "compare";
    if (next === mode) return;
    stopPending();
    mode = next;
    const example = mode === "example";
    for (const name of ["compare", "example"]) {
      const nav = el("nav-" + name);
      if (name === mode) nav.setAttribute("aria-current", "page");
      else nav.removeAttribute("aria-current");
    }
    feedback();
    el("page-title").textContent = example ? "수업 예시" : "패키지 버전 비교";
    el("page-subtitle").textContent = example ? "두 버전 모두 공지가 2건일 때, 어떤 공지가 달라지는지 살펴보세요." : "npm 패키지를 업데이트하기 전, 두 버전에 해당하는 공개 보안 공지를 확인하세요.";
    el("config-label").textContent = example ? "가상 공지 비교" : "비교 설정";
    el("compare-form").hidden = example;
    el("example-pair").hidden = !example;
    if (example) showExample();
    else {
      showResult(lastGood);
      if (!samePair(lastGood, settings)) settingsChanged();
    }
  }

  fillSelect(el("package"), Object.keys(catalog), settings.name);
  loadVersions();
  makeMetrics();
  el("package").addEventListener("change", event => {
    settings.name = event.target.value;
    [settings.from, settings.to] = catalog[settings.name].pair;
    loadVersions();
    settingsChanged();
  });
  for (const key of ["from", "to"]) {
    el(key + "-version").addEventListener("change", event => {
      settings[key] = event.target.value;
      settingsChanged();
    });
  }
  el("swap").addEventListener("click", () => {
    if (mode === "example") {
      exampleSwapped = !exampleSwapped;
      showExample();
      return;
    }
    [settings.from, settings.to] = [settings.to, settings.from];
    el("from-version").value = settings.from;
    el("to-version").value = settings.to;
    settingsChanged();
  });
  el("compare-form").addEventListener("submit", event => {
    event.preventDefault();
    runComparison();
  });
  el("retry").addEventListener("click", runComparison);
  el("search").addEventListener("input", () => { renderList(); announceList(); });
  el("reset-filter").addEventListener("click", () => {
    const previous = scope;
    scope = "all";
    renderList();
    announceList();
    if (previous !== "all") el("card-" + previous).focus();
  });
  el("clear-search").addEventListener("click", () => {
    el("search").value = "";
    renderList();
    announceList();
    el("search").focus();
  });
  const guide = el("guide");
  el("open-guide").addEventListener("click", () => guide.showModal());
  el("close-guide").addEventListener("click", () => guide.close());
  guide.addEventListener("click", event => {
    if (event.target !== guide) return;
    const rect = guide.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) guide.close();
  });
  window.addEventListener("hashchange", switchMode);
  switchMode();
  if (mode === "compare") runComparison();
})();
