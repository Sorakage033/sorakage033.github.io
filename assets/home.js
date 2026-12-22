import { initLanguage } from "./language.js?v=8";

initLanguage();

const hero = document.querySelector("#home");
// Match the layout in home.css that turns off both parallax transforms.
const singleLayer = matchMedia("(max-width: 768px), (max-aspect-ratio: 6/5)");

function updateOffset() {
  hero.style.setProperty("--parallax-offset", window.scrollY * 0.3 + "px");
}

function syncParallax() {
  if (singleLayer.matches) {
    window.removeEventListener("scroll", updateOffset);
    hero.style.removeProperty("--parallax-offset");
  } else {
    updateOffset();
    window.addEventListener("scroll", updateOffset, { passive: true });
  }
}

singleLayer.addEventListener("change", syncParallax);
syncParallax();
