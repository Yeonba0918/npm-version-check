(() => {
  "use strict";

  const scopes = [
    { key: "before", label: "현재 버전만", full: "현재 버전에서만 조회" },
    { key: "common", label: "두 버전 공통", full: "두 버전에서 모두 조회" },
    { key: "after", label: "예정 버전만", full: "예정 버전에서만 조회" }
  ];

  function compareNotices(before, after) {
    const old = new Map(before.map(item => [item.id, item]));
    const next = new Map(after.map(item => [item.id, item]));
    const groups = { before: [], common: [], after: [] };
    for (const [id, item] of old) {
      if (next.has(id)) groups.common.push(next.get(id));
      else groups.before.push(item);
    }
    for (const [id, item] of next) {
      if (!old.has(id)) groups.after.push(item);
    }
    for (const { key } of scopes) {
      groups[key].sort((a, b) => a.id.localeCompare(b.id, "en"));
    }
    return groups;
  }

  async function queryVersion(name, version, signal) {
    const records = new Map();
    const seenTokens = new Set();
    const payload = { package: { name, ecosystem: "npm" }, version };
    do {
      const response = await fetch("https://api.osv.dev/v1/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal
      });
      if (!response.ok) {
        if (response.status === 429) throw new Error("OSV 요청 한도에 도달했어요. 잠시 후 다시 시도하세요.");
        throw new Error("OSV가 조회 요청을 완료하지 못했어요.");
      }
      const page = await response.json();
      if (!page || typeof page !== "object" || Array.isArray(page)
        || ("vulns" in page && !Array.isArray(page.vulns))
        || ("next_page_token" in page && typeof page.next_page_token !== "string")) {
        throw new Error("OSV 응답 형식을 확인할 수 없어요.");
      }
      for (const entry of page.vulns || []) {
        if (!entry || typeof entry.id !== "string" || !entry.id) {
          throw new Error("공지 식별자가 빠진 응답을 받았어요.");
        }
        if (entry.withdrawn) continue;
        const title = typeof entry.summary === "string" && entry.summary.trim()
          ? entry.summary.trim() : "제목이 제공되지 않은 보안 공지";
        records.set(entry.id, { id: entry.id, title });
      }
      const token = page.next_page_token;
      if (!token) break;
      if (seenTokens.has(token)) throw new Error("OSV 응답의 다음 페이지를 확인할 수 없어요.");
      seenTokens.add(token);
      payload.page_token = token;
    } while (true);
    return [...records.values()];
  }

  async function lookup(pair, signal) {
    const initial = queryVersion(pair.name, pair.from, signal);
    const [before, after] = await Promise.all([
      initial,
      pair.from === pair.to ? initial : queryVersion(pair.name, pair.to, signal)
    ]);
    return { ...pair, at: new Date().toISOString(), source: "live", groups: compareNotices(before, after) };
  }

  window.VersionCompare = { scopes, compareNotices, lookup };
})();
