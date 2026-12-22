import { initLanguage } from "/assets/language.js?v=8";
import { createPicker } from "/assets/picker.js?v=1";
import { artworkTags } from "/assets/tags.js";

const copy = {
  "zh-CN": {
    title: "约稿画廊", intro: "每位画师笔下的空影，都有一点不一样",
    empty: "作品还在整理中，过几天再来看看吧", back: "回到首页",
    displayOnly: "图片仅供展示", permission: "禁止转载、再发布或将图片纳入 AI 训练集",
    credit: "谢谢每一位为我画画的老师！",
    loading: "正在加载作品…", failed: "作品加载失败，请刷新页面重试", reset: "清除筛选",
    reveal: "点击查看",
    all: "全部", illustration: "插画", portrait: "头像", chibi: "Q 版", design: "设定图", other: "其他",
    artist: "全部画师", year: "全部年份", sort: "排序方式", random: "随机", latest: "最新在前", oldest: "最早在前",
    count: n => n + " 幅作品", prev: "上一幅", next: "下一幅", close: "关闭", zoom: "放大", fit: "适应窗口",
  },
  ja: {
    title: "ギャラリー", intro: "描く人によって、空影の表情もちょっとずつ違うよ",
    empty: "ただいま準備中です！また遊びに来てね", back: "ホームに戻る",
    displayOnly: "画像は閲覧専用です", permission: "転載・再投稿・AI学習用データセットへの収録を禁止します",
    credit: "空影を描いてくださった皆さん、ありがとうございます！",
    loading: "読み込み中…", failed: "読み込みに失敗しました　ページを再読み込みしてください", reset: "絞り込みを解除",
    reveal: "作品を表示",
    all: "すべて", illustration: "イラスト", portrait: "アイコン", chibi: "ミニキャラ", design: "設定画", other: "その他",
    artist: "すべての絵師", year: "すべての年", sort: "並び順", random: "ランダム", latest: "新しい順", oldest: "古い順",
    count: n => "全" + n + "点", prev: "前の作品", next: "次の作品", close: "閉じる", zoom: "拡大", fit: "全体を表示",
  },
  en: {
    owner: "Sorakage", collection: "ART COLLECTION",
    title: "Art Gallery", intro: "Every artist brings out a different side of me",
    empty: "I’m still putting the gallery together, so check back soon!", back: "Back to homepage",
    displayOnly: "For display only", permission: "Do not repost, republish, or include these images in AI training datasets",
    credit: "Thanks to everyone who’s drawn me!",
    loading: "Loading artwork…", failed: "Couldn’t load the artwork — refresh the page to try again", reset: "Clear filters",
    reveal: "View artwork",
    all: "All", illustration: "Illustrations", portrait: "Profile pictures", chibi: "Chibi", design: "Character sheets", other: "Other",
    artist: "All artists", year: "All years", sort: "Sort order", random: "Random", latest: "Newest first", oldest: "Oldest first",
    count: n => n === 1 ? "1 piece" : n + " pieces", prev: "Previous artwork", next: "Next artwork", close: "Close", zoom: "Zoom in", fit: "Fit to window",
  },
  ko: {
    owner: "코인", collection: "작품 모음",
    title: "갤러리", intro: "작가님마다 조금씩 다르게 그려 주신 코인의 모습을 만나 보세요",
    empty: "작품을 정리하고 있어요! 다음에 또 놀러 와 주세요", back: "홈으로 돌아가기",
    displayOnly: "감상 전용 이미지", permission: "전재·재게시 및 AI 학습용 데이터셋 수록을 금지합니다",
    credit: "저를 그려 주신 모든 작가님께 감사드려요!",
    loading: "작품을 불러오는 중…", failed: "작품을 불러오지 못했어요! 페이지를 새로고침해 주세요", reset: "필터 초기화",
    reveal: "작품 보기",
    all: "전체", illustration: "일러스트", portrait: "프로필 사진", chibi: "SD 캐릭터", design: "설정화", other: "기타",
    artist: "전체 작가", year: "전체 연도", sort: "정렬 방식", random: "랜덤", latest: "최신순", oldest: "오래된순",
    count: n => `작품 ${n}점`, prev: "이전 작품", next: "다음 작품", close: "닫기", zoom: "확대", fit: "화면에 맞추기",
  },
};
const $ = selector => document.querySelector(selector);
const usageNote = $(".usage-note");
const viewer = $("#viewer"), stage = $("#stage"), large = $("#large");
const reveal = $("#reveal"), preview = $("#reveal img");
const artist = createPicker($("#artist"), {
  symbol: "M9 12 18.5 3a1.8 1.8 0 0 1 2.5 2.5L12 15M3 21c2-1 1-4 3-6a3.5 3.5 0 1 1 5 5c-2 2-5 2-8 1Z",
  align: "left",
  onChange: renderGrid,
});
const year = createPicker($("#year"), {
  symbol: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M8 3v4m8-4v4",
  align: "center",
  onChange: renderGrid,
});
const sort = createPicker($("#sort"), {
  symbol: "M7 20V4M3 8l4-4 4 4m6-4v16m-4-4 4 4 4-4",
  value: "random",
  onChange: mode => {
    ordered = orderWorks(works, mode);
    renderGrid();
  },
});
const randomFirstId = "a1c23070088ab89a"; // こめりな · 空影常服
let lang, text, works, ordered, filtered, active, category = "all", failed = false;
const title = item => item[lang] || item.title;
const tagTranslations = new Map([
  ["空影", { en: copy.en.owner, ko: copy.ko.owner }],
  ["Q版", { ja: "ミニキャラ", en: "Chibi", ko: "SD" }],
  ["泳装", { ja: "水着", en: "Swimwear", ko: "수영복" }],
  ["蛋糕", { ja: "ケーキ", en: "Cake", ko: "케이크" }],
  ["常服", { ja: "普段着", en: "Everyday wear", ko: "평상복" }],
]);
const descriptionFields = { "zh-CN": "description", ja: "descriptionJa", en: "descriptionEn", ko: "descriptionKo" };
function description(item) {
  const translated = item[descriptionFields[lang]];
  const value = translated?.trim() || item.description?.trim() || "";
  // Omit a single final period on each line, keeping ellipses and embedded dots.
  return value.replace(/(^|[^.。．])[.。．](?=[ \t]*$)/gm, "$1");
}
const imageURL = (item, folder) => folder + "/" + item.id + ".webp?v=3";

function element(tag, value, className) {
  const el = document.createElement(tag);
  if (value) el.textContent = value;
  if (className) el.className = className;
  return el;
}

function metadata(item) {
  const line = element("div", "", "meta");
  if (item.artist) {
    const link = /^https:\/\/[^\s/]+/i.test(item.url);
    const by = element(link ? "a" : "span", item.artist);
    if (link) {
      by.href = item.url;
      by.target = "_blank";
      by.rel = "noopener noreferrer";
    }
    line.append(by);
  }
  if (item.date) line.append(element("time", item.date.replaceAll("-", ".")));
  return line;
}

// Reserve each image's original aspect ratio before lazy loading. The one-pixel
// rows let the next card start immediately below the shortest column.
const measure = new ResizeObserver(entries => {
  for (const { target, borderBoxSize } of entries) {
    const height = borderBoxSize?.[0]?.blockSize ?? target.offsetHeight;
    if (height) target.parentElement.style.gridRowEnd = "span " + Math.ceil(height);
  }
});

function card(item, index) {
  const slot = element("article");
  const content = element("div", "", "piece");
  const button = element("button");
  button.type = "button";
  const image = new Image(item.width, item.height);
  image.loading = index < 4 ? "eager" : "lazy";
  image.alt = title(item);
  image.src = imageURL(item, "thumbs");
  button.append(image);
  if (item.nsfw) {
    image.draggable = false;
    button.classList.add("sensitive");
    button.append(element("span", "NSFW", "nsfw-label"));
    button.setAttribute("aria-label", "NSFW · " + text.reveal + " · " + title(item));
  } else {
    button.setAttribute("aria-label", title(item));
  }
  button.onclick = () => open(index, true);
  content.append(button);
  slot.append(content);
  measure.observe(content, { box: "border-box" });
  return slot;
}

function orderWorks(items, mode) {
  if (mode === "random") {
    const first = items.find(item => item.id === randomFirstId);
    const rest = items.filter(item => item !== first);
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    if (first) rest.unshift(first);
    return rest;
  }
  const dir = mode === "asc" ? 1 : -1;
  return [...items].sort((a, b) => {
    if (!a.date || !b.date) return Number(!a.date) - Number(!b.date);
    return dir * a.date.localeCompare(b.date);
  });
}

function renderGrid() {
  // Filter the same order across language changes and viewer navigation.
  filtered = ordered.filter(item =>
    (category === "all" || category === item.category) &&
    (!artist.value || artist.value === item.artist) &&
    (!year.value || item.date.startsWith(year.value))
  );
  for (const button of $("#categories").children) {
    button.setAttribute("aria-pressed", button.value === category);
  }
  $("#results").textContent = text.count(filtered.length);
  $("#reset").hidden = !!filtered.length;
  measure.disconnect();
  $("#grid").replaceChildren(...filtered.map(card));
}

function render(language) {
  lang = language;
  text = copy[lang];
  document.title = text.title + " · " + (text.owner ?? "空影");
  const brand = lang === "ko" ? copy.ko : copy.en;
  $(".nav-logo-img").alt = brand.owner;
  $(".eyebrow").lang = lang === "ko" ? "ko" : "en";
  $("#collection-owner").textContent = brand.owner;
  $("#collection-label").textContent = brand.collection;
  $('meta[name="description"]').content = text.intro;
  $("#dismiss-usage").setAttribute("aria-label", text.close);
  for (const node of document.querySelectorAll("[data-copy]")) node.textContent = text[node.dataset.copy];
  for (const id of ["prev", "next", "close", "zoom"]) {
    $("#" + id).setAttribute("aria-label", text[id]);
    $("#" + id).title = text[id];
  }
  const empty = works?.length === 0;
  $("main").classList.toggle("empty", empty);
  $(".print").hidden = $(".back").hidden = !empty;
  $("#collection").hidden = !works?.length;
  $("#notice").textContent = failed ? text.failed : !works ? text.loading : empty ? text.empty : "";
  if (!works?.length) return;
  const types = ["all", ...new Set(works.map(item => item.category))];
  $("#categories").replaceChildren(...types.map(key => {
    const button = element("button", text[key]);
    button.type = "button";
    button.value = key;
    button.onclick = () => { category = key; renderGrid(); };
    return button;
  }));
  const values = field => [...new Set(works.map(field).filter(Boolean))].sort();
  const artists = values(i => i.artist);
  const years = values(i => i.date.slice(0, 4)).reverse();
  $("#artist").hidden = !artists.length;
  $("#year").hidden = !years.length;
  artist.update(text.artist, [
    { value: "", label: text.artist, divider: true },
    ...artists.map(name => ({
      value: name, label: name, badge: [...name.replace(/^米画师@/, "")][0],
    })),
  ]);
  year.update(text.year, [
    { value: "", label: text.year, divider: true },
    ...years.map(value => ({ value, label: value })),
  ]);
  sort.update(text.sort, [
    { value: "random", label: text.random, symbol: "M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2c2 0 3.4-1.3 5-3.5M14 9c1.2-2 2.6-3 4-3h3m-3-3 3 3-3 3" },
    { value: "desc", label: text.latest, symbol: "M3 5h10M3 11h7M3 17h4M17 5v14m-4-4 4 4 4-4" },
    { value: "asc", label: text.oldest, symbol: "M3 5h4M3 11h7M3 17h10M17 19V5m-4 4 4-4 4 4" },
  ]);
  renderGrid();
  if (viewer.open) open(active, reveal.hidden);
}

$("#reset").onclick = () => {
  category = "all";
  artist.value = year.value = "";
  renderGrid();
};

function zoom(enabled) {
  stage.classList.toggle("zoomed", enabled);
  const label = enabled ? text.fit : text.zoom;
  $("#zoom").setAttribute("aria-label", label);
  $("#zoom").title = label;
  $("#zoom").setAttribute("aria-pressed", enabled);
  stage.scrollTop = enabled ? (stage.scrollHeight - stage.clientHeight) / 2 : 0;
  stage.scrollLeft = enabled ? (stage.scrollWidth - stage.clientWidth) / 2 : 0;
}

function open(index, explicit = false) {
  active = (index + filtered.length) % filtered.length;
  const item = filtered[active];
  $("#position").textContent = (active + 1) + " / " + filtered.length;
  $("#prev").hidden = $("#next").hidden = filtered.length < 2;
  $("#name").textContent = large.alt = title(item);
  $("#info").replaceChildren(metadata(item));
  const tags = artworkTags(item.tags, item.nsfw).map(tag => tagTranslations.get(tag)?.[lang] ?? tag);
  $("#tags").textContent = [text[item.category], ...tags].join("  ·  ");
  const summary = description(item);
  $("#description").textContent = summary;
  $("#description").hidden = !summary;
  $(".caption").scrollTop = 0;
  $(".caption").tabIndex = summary ? 0 : -1;
  $("#broken").hidden = true;
  // Only a thumbnail click or the reveal button opts in to this particular work.
  const covered = item.nsfw && !explicit;
  large.hidden = true;
  reveal.hidden = !covered;
  $("#zoom").hidden = !!covered;
  if (covered) {
    large.removeAttribute("src");
    preview.src = imageURL(item, "thumbs");
  } else {
    preview.removeAttribute("src");
    large.src = imageURL(item, "images");
  }
  if (!viewer.open) viewer.showModal();
  zoom(false);
}

large.onload = () => { large.hidden = !reveal.hidden; };
large.onerror = () => {
  if (!reveal.hidden || !large.hasAttribute("src")) return;
  large.hidden = true;
  $("#broken").hidden = false;
};
reveal.onclick = () => {
  open(active, true);
  $("#zoom").focus({ preventScroll: true });
};
viewer.onclose = () => {
  large.removeAttribute("src");
  preview.removeAttribute("src");
};
$("#close").onclick = () => viewer.close();
$("#zoom").onclick = large.onclick = () => zoom(!stage.classList.contains("zoomed"));
$("#prev").onclick = () => open(active - 1);
$("#next").onclick = () => open(active + 1);
viewer.onkeydown = event => {
  if (filtered.length < 2 || stage.classList.contains("zoomed")) return;
  if (event.key === "ArrowLeft") open(active - 1);
  if (event.key === "ArrowRight") open(active + 1);
};
let start;
stage.ontouchstart = e => { start = e.touches.length === 1 ? e.touches[0] : null; };
stage.ontouchend = e => {
  if (!start || filtered.length < 2 || stage.classList.contains("zoomed")) return;
  const dx = e.changedTouches[0].clientX - start.clientX;
  const dy = e.changedTouches[0].clientY - start.clientY;
  if (Math.abs(dx) > Math.max(55, Math.abs(dy) * 1.5)) {
    if (e.cancelable) e.preventDefault();
    open(active + (dx < 0 ? 1 : -1));
  }
};

// Let the progress bar drive dismissal so re-rendering the gallery never restarts it.
function dismissUsage() {
  usageNote.classList.add("leaving");
}
$("#dismiss-usage").onclick = dismissUsage;
usageNote.addEventListener("animationend", ({ animationName }) => {
  if (animationName === "usage-fill") dismissUsage();
  if (animationName === "usage-out") usageNote.hidden = true;
});
usageNote.hidden = false;
initLanguage(render);
try {
  const response = await fetch("gallery.json", { cache: "no-cache" });
  if (!response.ok) throw Error(response.status);
  const items = await response.json();
  if (!Array.isArray(items) || items.some(item => !/^[a-f0-9]{16}$/.test(item.id))) throw Error("Invalid catalog");
  works = items;
  ordered = orderWorks(works, sort.value);
} catch {
  failed = true;
}
render(lang);
