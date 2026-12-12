const API = "https://en.wikipedia.org/w/api.php";
const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
const state = { saved: new Set(JSON.parse(localStorage.getItem("wikitrace-saved") || "[]")), activeTitle: "Earth", activeLanguage: null, speech: null, toastTimer: null };

function toast(message) {
  const el = $("#toast"); el.textContent = message; el.classList.add("visible");
  clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => el.classList.remove("visible"), 2700);
}
function escapeHTML(value = "") { return String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
async function wiki(params, language = "en") {
  const url = new URL(`https://${language}.wikipedia.org/w/api.php`);
  Object.entries({ ...params, format: "json", origin: "*" }).forEach(([key, value]) => url.searchParams.set(key, value));
  const response = await fetch(url); if (!response.ok) throw new Error("Wikipedia could not be reached. Check your connection and try again.");
  const data = await response.json(); if (data.error) throw new Error(data.error.info || "Wikipedia returned an error."); return data;
}
function setView(view) {
  $$(".view").forEach(el => el.classList.toggle("active", el.id === `view-${view}`));
  $$(".nav-link").forEach(el => el.classList.toggle("active", el.dataset.view === view));
  const labels = { discover: "Discover", analyse: "Analyse", contribute: "Contribute" };
  $("#breadcrumb-current").textContent = labels[view] || view;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function taskSuggestions(article) {
  const templates = (article.templates || []).map(t => t.title.toLowerCase());
  const categories = (article.categories || []).map(c => c.title.toLowerCase());
  const tasks = [];
  if (!templates.some(t => t.includes("infobox"))) tasks.push(["violet", "Check for an appropriate infobox"]);
  if ((article.extract || "").length < 650) tasks.push(["amber", "Explore opportunities to expand"]);
  if (categories.some(c => /citation|reference|unsourced/.test(c))) tasks.push(["amber", "Review sourcing and citations"]);
  if (!tasks.some(t => /sourc/.test(t[1]))) tasks.push(["teal", "Review citation depth"]);
  if (tasks.length < 2) tasks.push(["violet", "Explore language coverage"]);
  return tasks.slice(0, 2);
}
function renderArticle(article) {
  const title = article.title;
  const extract = (article.extract || "No article summary is available yet.").replace(/\s+/g, " ").trim();
  const tasks = taskSuggestions(article);
  const category = (article.categories || []).find(c => !/wikipedia|articles|pages/.test(c.title.toLowerCase()))?.title.replace(/^Category:/, "") || "WIKIPEDIA ARTICLE";
  const saved = state.saved.has(title);
  const card = document.createElement("article"); card.className = "article-card";
  card.innerHTML = `<div class="card-top"><span class="topic-tag green-tag">${escapeHTML(category.slice(0, 24).toUpperCase())}</span><button class="bookmark ${saved ? "saved" : ""}" aria-label="${saved ? "Remove saved article" : "Save article"}" data-save="${escapeHTML(title)}">${saved ? "◆" : "◇"}</button></div><h3>${escapeHTML(title)}</h3><p class="article-desc">${escapeHTML(extract.slice(0, 170))}${extract.length > 170 ? "…" : ""}</p><div class="task-list"><span class="task-label">POTENTIAL NEXT STEPS</span>${tasks.map(([tone, label]) => `<span class="task-chip"><i class="chip-dot ${tone}"></i>${escapeHTML(label)}</span>`).join("")}</div><div class="card-footer"><span class="wiki-wordmark">W <span>Wikipedia</span></span><button class="text-link open-article" data-title="${escapeHTML(title)}">Explore article <b>↗</b></button></div>`;
  return card;
}
async function discover(query) {
  if (!query.trim()) { toast("Enter a topic to explore."); return; }
  const grid = $("#results-grid"), empty = $("#results-empty");
  $("#results-title").textContent = `Looking for articles about “${query.trim()}”`;
  $("#result-meta").textContent = "Searching Wikipedia…"; empty.classList.add("hidden"); grid.innerHTML = `<div class="loading-state">Searching Wikipedia and checking article signals…</div>`;
  try {
    const search = await wiki({ action: "query", list: "search", srsearch: query.trim(), srlimit: 8, srinfo: "totalhits" });
    const hits = search.query.search || [];
    if (!hits.length) { grid.innerHTML = ""; empty.textContent = `No matching articles found for “${query.trim()}”. Try a broader topic.`; empty.classList.remove("hidden"); $("#result-meta").textContent = "No results"; return; }
    const titles = hits.map(x => x.title).join("|");
    const detail = await wiki({ action: "query", titles, prop: "extracts|templates|categories", exintro: 1, explaintext: 1, exchars: 1000, tllimit: 50, cllimit: 15, redirects: 1 });
    const pages = Object.values(detail.query.pages || {}).filter(p => !p.missing);
    const byTitle = new Map(pages.map(p => [p.title.toLowerCase(), p]));
    grid.innerHTML = "";
    hits.forEach(hit => { const match = byTitle.get(hit.title.toLowerCase()) || pages.find(p => p.title.toLowerCase() === hit.title.toLowerCase()); if (match) grid.append(renderArticle(match)); });
    if (!grid.children.length) throw new Error("Wikipedia returned search results without article details.");
    $("#results-title").textContent = `Articles to explore for “${query.trim()}”`;
    $("#result-meta").innerHTML = `${hits.length} results from Wikipedia <span>✳</span>`;
    bindDynamicCards();
  } catch (error) {
    grid.innerHTML = ""; empty.innerHTML = `<strong>Could not load live results.</strong><br>${escapeHTML(error.message)}<br><span>Try again in a moment, or open Wikipedia directly.</span>`; empty.classList.remove("hidden"); $("#result-meta").textContent = "Connection issue";
  }
}
function bindDynamicCards() {
  $$("[data-save]", $("#results-grid")).forEach(button => button.addEventListener("click", () => toggleSaved(button.dataset.save, button)));
  $$(".open-article", $("#results-grid")).forEach(button => button.addEventListener("click", () => { const title = button.dataset.title; $("#analyse-title").value = title; setView("analyse"); analyse(title); }));
}
function toggleSaved(title, button) {
  if (state.saved.has(title)) { state.saved.delete(title); toast("Removed from saved articles."); }
  else { state.saved.add(title); toast("Saved for later."); }
  localStorage.setItem("wikitrace-saved", JSON.stringify([...state.saved]));
  if (button) { const saved = state.saved.has(title); button.classList.toggle("saved", saved); button.textContent = saved ? "◆" : "◇"; button.setAttribute("aria-label", `${saved ? "Remove saved" : "Save"} ${title}`); }
  $("#saved-count").textContent = state.saved.size;
}

function renderHistory(title, revisions) {
  $("#history-title").innerHTML = `${escapeHTML(title)} <span class="wiki-inline">W</span>`;
  $("#history-summary").innerHTML = `<span class="history-count">${revisions.length} recent revisions</span> · latest activity first`;
  const timeline = $("#timeline");
  if (!revisions.length) { timeline.innerHTML = `<div class="loading-state">No public revision history found.</div>`; return; }
  timeline.innerHTML = revisions.map(revision => {
    const date = new Date(revision.timestamp); const dateLabel = date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    const comment = revision.comment || "Edit summary not provided";
    return `<div class="timeline-item"><span class="timeline-date">${escapeHTML(dateLabel)}<br>${escapeHTML(date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }))}</span><div class="timeline-detail">${escapeHTML(comment.slice(0, 105))}${comment.length > 105 ? "…" : ""}<span class="timeline-user">${escapeHTML(revision.user || "A Wikipedia contributor")}</span></div></div>`;
  }).join("");
}
function languageName(code) {
  try { return new Intl.DisplayNames(["en"], { type: "language" }).of(code) || code; } catch { return code; }
}
function renderLanguageData(title, links) {
  const count = links.length; $("#language-count").textContent = `${count} linked edition${count === 1 ? "" : "s"}`;
  $("#language-intro").textContent = count ? `This subject has linked pages in ${count} language editions. Select one to compare article summaries.` : "No connected language editions were listed for this page.";
  const feature = $("#language-feature");
  if (!count) { feature.innerHTML = `<strong>Coverage opportunity</strong><p>No language links were returned. Search Wikidata to investigate whether a corresponding page exists elsewhere.</p>`; $("#language-list").innerHTML = ""; return; }
  const preferred = links.find(link => link.lang === "yo") || links.find(link => link.lang === "ha") || links.find(link => link.lang === "fr") || links[0];
  state.activeLanguage = preferred;
  showLanguageComparison(title, preferred, links.length);
  const visible = links.slice(0, 10);
  $("#language-list").innerHTML = visible.map((link, i) => `<button class="language-item" data-lang="${escapeHTML(link.lang)}" data-lang-title="${escapeHTML(link.title)}"><span class="lang-code">${escapeHTML(link.lang.toUpperCase().slice(0, 2))}</span><span><strong>${escapeHTML(languageName(link.lang))}</strong><small>${escapeHTML(link.title)}</small></span></button>`).join("");
  $$(".language-item").forEach(button => button.addEventListener("click", () => { const link = links.find(x => x.lang === button.dataset.lang && x.title === button.dataset.langTitle); if (link) { state.activeLanguage = link; showLanguageComparison(title, link, links.length); } }));
}
async function showLanguageComparison(title, language, count) {
  const feature = $("#language-feature");
  feature.innerHTML = `<strong>Comparing English with ${escapeHTML(languageName(language.lang))}</strong><p>Loading the linked article summary…</p>`;
  try {
    const data = await wiki({ action: "query", titles: language.title, prop: "extracts", exintro: 1, explaintext: 1, exchars: 500 }, language.lang);
    const page = Object.values(data.query.pages || {})[0];
    const summary = (page?.extract || "The linked page has no introductory summary.").replace(/\s+/g, " ").trim().slice(0, 260);
    feature.innerHTML = `<strong>${escapeHTML(title)} <span style="color:#9aa49d;font-weight:400">↔</span> ${escapeHTML(language.title)} · ${escapeHTML(languageName(language.lang))}</strong><p>${escapeHTML(summary)}${summary.length >= 260 ? "…" : ""}</p>`;
    const url = `https://${language.lang}.wikipedia.org/wiki/${encodeURIComponent(language.title.replace(/ /g, "_"))}`;
    $("#languages-link").href = url; $("#languages-link").innerHTML = `Open ${escapeHTML(languageName(language.lang))} article <span>↗</span>`;
  } catch (error) {
    feature.innerHTML = `<strong>${escapeHTML(language.title)} · ${escapeHTML(languageName(language.lang))}</strong><p>Could not fetch this language summary: ${escapeHTML(error.message)}</p>`;
  }
}
async function analyse(title) {
  title = title.trim(); if (!title) { toast("Enter an article title to analyse."); return; }
  state.activeTitle = title;
  $("#history-title").textContent = title; $("#history-summary").innerHTML = `<span class="history-count">Loading revision trail…</span>`;
  $("#timeline").innerHTML = `<div class="loading-state">Fetching article history from Wikipedia…</div>`;
  $("#language-count").textContent = "…"; $("#language-feature").innerHTML = `<div class="loading-state">Finding connected language editions…</div>`; $("#language-list").innerHTML = "";
  try {
    const data = await wiki({ action: "query", titles: title, prop: "revisions|langlinks", rvprop: "timestamp|user|comment", rvlimit: 6, lllimit: 500, redirects: 1 });
    const page = Object.values(data.query.pages || {})[0];
    if (!page || page.missing) throw new Error(`No Wikipedia article found for “${title}”.`);
    const canonical = page.title; state.activeTitle = canonical;
    renderHistory(canonical, page.revisions || []);
    const articleUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(canonical.replace(/ /g, "_"))}`;
    $("#history-link").href = `${articleUrl}?action=history`; $("#languages-link").href = articleUrl;
    renderLanguageData(canonical, page.langlinks || []);
  } catch (error) {
    $("#history-summary").textContent = "Could not load article analysis";
    $("#timeline").innerHTML = `<div class="loading-state">${escapeHTML(error.message)}<br><br>Check the title or your internet connection.</div>`;
    $("#language-count").textContent = "—"; $("#language-feature").innerHTML = `<strong>Analysis unavailable</strong><p>${escapeHTML(error.message)}</p>`;
  }
}

function setWordCount() {
  const count = $("#draft-editor").value.trim().split(/\s+/).filter(Boolean).length;
  $("#word-count").textContent = `${count} ${count === 1 ? "word" : "words"}`;
}
function organiseDraft() {
  const editor = $("#draft-editor"), text = editor.value.trim();
  if (!text) { toast("Add a few notes first, then I can help organize them."); editor.focus(); return; }
  if (/^##? Draft summary/m.test(text)) { toast("This draft is already organized. Review the source details before using it."); return; }
  const lines = text.split(/\n+/).map(line => line.trim()).filter(Boolean);
  const sourceLines = lines.filter(line => /https?:\/\/|doi:|isbn:|\bsource:/i.test(line));
  const notes = lines.filter(line => !sourceLines.includes(line));
  const formatted = `## Draft summary\n\n${notes.map(line => `- ${line.replace(/^[-*•]\s*/, "")}`).join("\n")}\n\n## Sources to verify\n\n${sourceLines.length ? sourceLines.map(line => `- ${line}`).join("\n") : "- Add reliable published sources that support each factual claim."}\n`;
  editor.value = formatted; setWordCount(); toast("Organized into a reviewable outline. Verify each claim and source.");
}
function toggleFormat() {
  const editor = $("#draft-editor"), start = editor.selectionStart, end = editor.selectionEnd;
  if (start === end) { editor.setRangeText("## ", start, end, "end"); }
  else { const chosen = editor.value.slice(start, end); editor.setRangeText(chosen.split("\n").map(line => `- ${line.replace(/^[-*•]\s*/, "")}`).join("\n"), start, end, "select"); }
  setWordCount(); editor.focus();
}
function startVoice() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) { toast("Voice input is not available in this browser. You can type your notes instead."); return; }
  if (state.speech) { state.speech.stop(); return; }
  const recognition = new SpeechRecognition(); state.speech = recognition; recognition.lang = "en-US"; recognition.interimResults = true; recognition.continuous = true;
  const button = $("#voice-button"), label = $("#voice-label"), editor = $("#draft-editor");
  button.classList.add("listening"); label.textContent = "Listening… click to stop";
  recognition.onresult = event => {
    let finalText = "";
    for (let i = event.resultIndex; i < event.results.length; i++) if (event.results[i].isFinal) finalText += event.results[i][0].transcript;
    if (finalText) { editor.value += `${editor.value && !editor.value.endsWith("\n") ? " " : ""}${finalText.trim()} `; setWordCount(); }
  };
  recognition.onerror = event => { if (event.error !== "no-speech") toast(`Voice input stopped: ${event.error}.`); };
  recognition.onend = () => { state.speech = null; button.classList.remove("listening"); label.textContent = "Start speaking"; };
  try { recognition.start(); } catch { state.speech = null; button.classList.remove("listening"); label.textContent = "Start speaking"; toast("Could not start voice input. Check browser microphone permissions."); }
}

function init() {
  $("#saved-count").textContent = state.saved.size;
  $$(".nav-link").forEach(button => button.addEventListener("click", () => setView(button.dataset.view)));
  $$(".suggestion").forEach(button => button.addEventListener("click", () => { $("#topic-search").value = button.dataset.query; discover(button.dataset.query); }));
  $("#search-button").addEventListener("click", () => discover($("#topic-search").value));
  $("#topic-search").addEventListener("keydown", event => { if (event.key === "Enter") discover(event.currentTarget.value); });
  $$("[data-save]", $("#results-grid")).forEach(button => button.addEventListener("click", () => toggleSaved(button.dataset.save, button)));
  $$(".open-article", $("#results-grid")).forEach(button => button.addEventListener("click", () => { const title = button.dataset.title; $("#analyse-title").value = title; setView("analyse"); analyse(title); }));
  $("#analyse-button").addEventListener("click", () => analyse($("#analyse-title").value));
  $("#analyse-title").addEventListener("keydown", event => { if (event.key === "Enter") analyse(event.currentTarget.value); });
  $("#refresh-history").addEventListener("click", () => analyse(state.activeTitle));
  $("#saved-nav").addEventListener("click", () => { if (!state.saved.size) { toast("Saved articles will appear here. Use the bookmark on an article."); return; } setView("discover"); $("#topic-search").value = [...state.saved][0]; discover([...state.saved][0]); });
  $("#draft-editor").addEventListener("input", setWordCount);
  $("#voice-button").addEventListener("click", startVoice);
  $("#organise-button").addEventListener("click", organiseDraft);
  $("#format-button").addEventListener("click", toggleFormat);
  $("#clear-draft").addEventListener("click", () => { $("#draft-editor").value = ""; setWordCount(); toast("Draft cleared."); });
  $$("[data-demo-card] [data-save]").forEach(button => { if (state.saved.has(button.dataset.save)) { button.classList.add("saved"); button.textContent = "◆"; } button.addEventListener("click", () => toggleSaved(button.dataset.save, button)); });
  $$("[data-demo-card] .open-article").forEach(button => button.addEventListener("click", () => { const title = button.dataset.title; $("#analyse-title").value = title; setView("analyse"); analyse(title); }));
  analyse("Earth");
}
document.addEventListener("DOMContentLoaded", init);
