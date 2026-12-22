const preferenceKey = "sorakage.language";

const messages = {
  "zh-CN": {
    title: "空影的个人主页",
    description: "我是空影，一只住在虚拟宇宙里的电子狐狸！这里有我的画廊、VRChat 主页和社交链接",
    navigation: "主导航",
    home: "首页",
    gallery: "画廊",
    links: "社交链接",
    language: "网站语言",
    auto: "跟随浏览器",
    shortName: "中",
    logoAlt: "SORA KAGE",
    introHtml: "我是空影",
    tagline: "「虚拟宇宙里的电子狐狸」",
    welcome: "欢迎来我的主页逛逛！",
    profile: "查看我的 VRChat 主页",
    social: "社交链接",
    rights: "版权所有",
  },
  ja: {
    title: "空影（こいん）のホームページ",
    description: "仮想世界に暮らす電子キツネの空影（こいん）です！ギャラリーやVRChatのプロフィール、SNSへのリンクはこちら",
    navigation: "メインナビゲーション",
    home: "ホーム",
    gallery: "ギャラリー",
    links: "リンク",
    language: "表示言語",
    auto: "ブラウザの言語に合わせる",
    shortName: "日",
    logoAlt: "空影（こいん）",
    introHtml: "<ruby>空影<rp>（</rp><rt>こいん</rt><rp>）</rp></ruby>です",
    tagline: "「仮想世界に暮らす電子キツネ」",
    welcome: "遊びに来てくれてありがとう！",
    profile: "VRChatでプロフィールを見る",
    social: "リンク集",
    rights: "All rights reserved",
  },
  en: {
    title: "Sorakage | Personal Website",
    description: "I’m Sorakage (pronounced Koin), a digital fox from a virtual universe! Explore my gallery and find me on VRChat and social media",
    navigation: "Main navigation",
    home: "Home",
    gallery: "Gallery",
    links: "Links",
    language: "Language",
    auto: "Use browser language",
    shortName: "EN",
    logoAlt: "Sorakage",
    introHtml: "I’m Sorakage <small>(pronounced Koin)</small>",
    tagline: "A digital fox from a virtual universe",
    welcome: "Thanks for stopping by!",
    profile: "View my VRChat profile",
    social: "Find me online",
    rights: "All rights reserved",
  },
  ko: {
    title: "空影(코인)의 홈페이지",
    description: "가상 세계에 사는 디지털 여우 空影(코인)이에요! 제 갤러리와 VRChat 프로필, SNS 링크를 한곳에 모아 뒀어요",
    navigation: "주 메뉴",
    home: "홈",
    gallery: "갤러리",
    links: "SNS",
    language: "언어 선택",
    auto: "브라우저 언어 사용",
    shortName: "한",
    logoAlt: "空影(코인)",
    introHtml: "<ruby>空影<rp>(</rp><rt>코인</rt><rp>)</rp></ruby>이에요",
    tagline: "가상 세계에 사는 디지털 여우",
    welcome: "놀러 와 줘서 고마워요!",
    profile: "VRChat 프로필 보기",
    social: "SNS 링크",
    rights: "모든 권리 보유",
  },
};

export function browserLanguage(languages) {
  for (const tag of languages) {
    const base = tag.toLowerCase().split(/[-_]/, 1)[0];
    if (base === "zh") return "zh-CN";
    if (Object.hasOwn(messages, base)) return base;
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

export function initLanguage(renderGallery) {
  const nav = document.querySelector(".navbar");
  const home = nav.querySelector('[href$="#home"]');
  const social = nav.querySelector('[href$="#social"]');
  const gallery = nav.querySelector('[href="/gallery/"]');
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
      <option value="ko" lang="ko">한국어</option>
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

    document.title = copy.title;
    document.querySelector('meta[name="description"]').content = copy.description;
    nav.querySelector(".nav-logo-img").alt = copy.logoAlt;
    document.querySelector(".hero-title").innerHTML = copy.introHtml;
    document.querySelector(".hero-subtitle").textContent = copy.tagline;
    document.querySelector(".hero-welcome").textContent = copy.welcome;
    document.querySelector(".cta-button").textContent = copy.profile;
    document.querySelector("#social .section-title").textContent = copy.social;
    const owner = language === "en" || language === "ko" ? copy.logoAlt : "Sora Kage";
    document.querySelector(".footer-container p").textContent = `© ${year} ${owner} · ${copy.rights}`;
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
