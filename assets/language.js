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
    name: "简体中文",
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
    name: "日本語",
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
    name: "English",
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
    name: "한국어",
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

function addLanguagePicker(container, onSelect) {
  const picker = document.createElement("div");
  picker.className = "language-picker";
  picker.innerHTML = `
    <button class="language-trigger" type="button" aria-haspopup="menu" aria-controls="language-menu" aria-expanded="false">
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="9.5" />
        <ellipse cx="12" cy="12" rx="4.2" ry="9.5" />
        <path d="M2.5 12h19" />
      </svg>
      <span class="language-name"></span>
      <span class="language-short"></span>
    </button>
    <div class="language-menu" id="language-menu" role="menu" hidden>
      <button type="button" role="menuitemradio" tabindex="-1" value="auto">
        <span class="language-badge" aria-hidden="true">
          <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/></svg>
        </span>
        <span class="language-auto"></span>
      </button>
      <div class="language-divider" role="separator"></div>
      ${Object.entries(messages).map(([code, copy]) => `
        <button type="button" role="menuitemradio" tabindex="-1" value="${code}" lang="${code}">
          <span class="language-badge" aria-hidden="true">${copy.shortName}</span>
          ${copy.name}
        </button>`).join("")}
    </div>
  `;
  container.append(picker);
  const trigger = picker.querySelector(".language-trigger");
  const menu = picker.querySelector(".language-menu");
  const items = [...menu.querySelectorAll("button")];

  function open(item = menu.querySelector('[aria-checked="true"]')) {
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    item.focus();
  }

  function close(restoreFocus = false) {
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    if (restoreFocus) trigger.focus({ preventScroll: true });
  }

  trigger.addEventListener("click", () => menu.hidden ? open() : close());
  for (const item of items) {
    item.addEventListener("click", () => {
      onSelect(item.value);
      close(true);
    });
  }

  picker.addEventListener("keydown", event => {
    const { key } = event;
    if (key === "ArrowDown" || key === "ArrowUp") {
      const index = items.indexOf(event.target);
      const step = key === "ArrowDown" ? 1 : -1;
      if (index === -1) open(step === 1 ? items[0] : items.at(-1));
      else items[(index + step + items.length) % items.length].focus();
    } else if (menu.hidden) {
      return;
    } else if (key === "Home" || key === "End") {
      items.at(key === "Home" ? 0 : -1).focus();
    } else if (key === "Escape" || key === "Tab") {
      close(true);
      if (key === "Tab") return; // Let the browser continue past the trigger.
    } else {
      return;
    }
    event.preventDefault();
  });

  function dismissOutside(event) {
    if (!menu.hidden && !picker.contains(event.target)) close();
  }
  document.addEventListener("pointerdown", dismissOutside);
  document.addEventListener("focusin", dismissOutside);
  window.addEventListener("pagehide", () => close());

  return (preference, copy) => {
    picker.querySelector(".language-name").textContent = copy.name;
    picker.querySelector(".language-short").textContent = copy.shortName;
    picker.querySelector(".language-auto").textContent = copy.auto;
    trigger.setAttribute("aria-label", `${copy.language} (${copy.name})`);
    menu.setAttribute("aria-label", copy.language);
    for (const item of items) item.setAttribute("aria-checked", item.value === preference);
  };
}

export function initLanguage(renderGallery) {
  const nav = document.querySelector(".navbar");
  const home = nav.querySelector('[href$="#home"]');
  const social = nav.querySelector('[href$="#social"]');
  const gallery = nav.querySelector('[href="/gallery/"]');
  const updatePicker = addLanguagePicker(nav.querySelector(".nav-links"), choose);
  const year = new Date().getFullYear();
  let preference = readPreference();

  function render(value) {
    preference = value;
    const language = preference === "auto"
      ? browserLanguage(navigator.languages?.length ? navigator.languages : [navigator.language || "en"])
      : preference;
    const copy = messages[language];

    document.documentElement.lang = language;
    nav.setAttribute("aria-label", copy.navigation);
    home.textContent = copy.home;
    social.textContent = copy.links;
    gallery.textContent = copy.gallery;
    updatePicker(preference, copy);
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

  function choose(value) {
    render(value);
    try {
      if (value === "auto") localStorage.removeItem(preferenceKey);
      else localStorage.setItem(preferenceKey, value);
    } catch {
      // The manual choice still applies to the current page.
    }
  }

  window.addEventListener("languagechange", () => {
    if (preference === "auto") render("auto");
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) render(readPreference());
  });
  window.addEventListener("storage", (event) => {
    if (event.key === preferenceKey || event.key === null) render(readPreference());
  });
  render(preference);
}
