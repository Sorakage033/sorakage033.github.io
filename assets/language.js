const preferenceKey = "sorakage.language";

const messages = {
  "zh-CN": {
    title: "空影的个人主页",
    description: "我是空影，一只生活在虚拟宇宙中的电子狐狸。在这里找到我的 VRChat 主页和社交链接。",
    navigation: "主导航",
    home: "首页",
    gallery: "画廊",
    links: "社交链接",
    language: "网站语言",
    auto: "跟随浏览器",
    shortName: "中",
    intro: "我是空影",
    tagline: "「虚拟宇宙中的电子狐狸」",
    welcome: "欢迎来到我的个人主页！",
    profile: "前往我的 VRChat 主页",
    social: "社交链接",
    rights: "版权所有",
  },
  ja: {
    title: "空影の個人サイト",
    description: "仮想宇宙に暮らす電子キツネ、空影です。VRChat のプロフィールや SNS へのリンクをまとめました。",
    navigation: "メインナビゲーション",
    home: "ホーム",
    gallery: "ギャラリー",
    links: "リンク",
    language: "表示言語",
    auto: "ブラウザの設定に合わせる",
    shortName: "日",
    intro: "空影です",
    tagline: "「仮想宇宙の電子キツネ」",
    welcome: "空影の個人サイトへようこそ！",
    profile: "VRChatのプロフィールへ",
    social: "リンク集",
    rights: "全著作権所有",
  },
  en: {
    title: "Sora Kage | Personal Website",
    description: "I'm Sora Kage, a digital fox in a virtual universe. Find my VRChat profile and social links here.",
    navigation: "Main navigation",
    home: "Home",
    gallery: "Gallery",
    links: "Links",
    language: "Language",
    auto: "Use browser language",
    shortName: "EN",
    intro: "I’m Sora Kage",
    tagline: "“A digital fox in a virtual universe”",
    welcome: "Welcome to my homepage!",
    profile: "View my VRChat profile",
    social: "Find me online",
    rights: "All rights reserved.",
  },
};

export function browserLanguage(languages) {
  for (const tag of languages) {
    const base = tag.toLowerCase().split(/[-_]/, 1)[0];
    if (base === "zh") return "zh-CN";
    if (base === "ja" || base === "en") return base;
  }
  return "en";
}

function readPreference() {
  try {
    const saved = localStorage.getItem(preferenceKey);
    if (Object.hasOwn(messages, saved)) return saved;
  } catch {
    // Storage can be disabled in private browsing.
  }
  return "auto";
}

// The published Vue bundle mounts the static page synchronously on import.
export function initLanguage(renderGallery) {
  const nav = document.querySelector(".navbar");
  const home = nav.querySelector('[href$="#home"]');
  const social = nav.querySelector('[href$="#social"]');
  const gallery = home.cloneNode(false);
  gallery.href = "/gallery/";
  (renderGallery ? gallery : home).setAttribute("aria-current", "page");
  social.before(gallery);
  const picker = document.createElement("template");
  picker.innerHTML = `
  <label class="language-picker">
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
      <circle cx="12" cy="12" r="9.5" />
      <ellipse cx="12" cy="12" rx="4.2" ry="9.5" />
      <path d="M2.5 12h19" />
    </svg>
    <span class="language-name" aria-hidden="true"></span>
    <span class="language-short" aria-hidden="true"></span>
    <select aria-label="网站语言">
      <option value="auto">跟随浏览器</option>
      <option value="zh-CN" lang="zh-CN">简体中文</option>
      <option value="ja" lang="ja">日本語</option>
      <option value="en" lang="en">English</option>
    </select>
  </label>
  `;
  const select = picker.content.querySelector("select");
  nav.querySelector(".nav-links").append(picker.content);
  const year = new Date().getFullYear();

  function render(preference) {
    const language = preference === "auto"
      ? browserLanguage(navigator.languages?.length ? navigator.languages : [navigator.language || "en"])
      : preference;
    const copy = messages[language];
    const name = select.querySelector(`[value="${language}"]`).textContent;

    document.documentElement.lang = language;
    document.title = copy.title;
    document.querySelector('meta[name="description"]').content = copy.description;
    nav.setAttribute("aria-label", copy.navigation);
    home.textContent = copy.home;
    social.textContent = copy.links;
    gallery.textContent = copy.gallery;
    nav.querySelector(".language-name").textContent = name;
    nav.querySelector(".language-short").textContent = copy.shortName;
    select.setAttribute("aria-label", `${copy.language} (${name})`);
    select.querySelector('[value="auto"]').textContent = copy.auto;
    select.value = preference;
    if (renderGallery) return renderGallery(language);

    document.querySelector(".hero-title").textContent = copy.intro;
    document.querySelector(".hero-subtitle").textContent = copy.tagline;
    document.querySelector(".hero-welcome").textContent = copy.welcome;
    document.querySelector(".cta-button").textContent = copy.profile;
    document.querySelector("#social .section-title").textContent = copy.social;
    document.querySelector(".footer-container p").textContent = `© ${year} Sora Kage. ${copy.rights}`;
  }

  select.addEventListener("change", () => {
    render(select.value);
    try {
      if (select.value === "auto") localStorage.removeItem(preferenceKey);
      else localStorage.setItem(preferenceKey, select.value);
    } catch {
      // The manual choice still applies to the current page.
    }
  });

  window.addEventListener("languagechange", () => {
    if (select.value === "auto") render("auto");
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) render(readPreference());
  });
  window.addEventListener("storage", (event) => {
    if (event.key === preferenceKey || event.key === null) render(readPreference());
  });
  render(readPreference());
}
