const svgNS = "http://www.w3.org/2000/svg";
const maxMenuHeight = 335; // Seven full rows, one divider and padding.
const gap = 10;

function icon(path) {
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const shape = document.createElementNS(svgNS, "path");
  shape.setAttribute("d", path);
  svg.append(shape);
  return svg;
}

export function createPicker(root, { symbol, align = "right", value = "", showBadges = true, onChange }) {
  root.classList.add("picker");
  root.innerHTML = `
    <button class="picker-trigger" type="button" aria-haspopup="menu" aria-expanded="false">
      <span class="picker-label"></span>
      <span class="picker-short"></span>
    </button>
    <div class="picker-menu" role="menu" inert></div>
  `;
  const trigger = root.querySelector(".picker-trigger");
  const menu = root.querySelector(".picker-menu");
  const header = document.querySelector(".navbar");
  const label = trigger.querySelector(".picker-label");
  const short = trigger.querySelector(".picker-short");
  trigger.prepend(icon(symbol));
  menu.id = root.id + "-menu";
  menu.style.setProperty("--origin", align);
  trigger.setAttribute("aria-controls", menu.id);
  let items = [];

  // Keep the menu in the viewport, including when the filter row is near the bottom.
  function position() {
    const rect = trigger.getBoundingClientRect();
    const top = header.contains(root) ? 0 : header.getBoundingClientRect().bottom;
    const { clientWidth, clientHeight } = document.documentElement;
    if (rect.bottom <= top || rect.top >= clientHeight) return close();

    const above = rect.top - top - 2 * gap;
    const below = clientHeight - rect.bottom - 2 * gap;
    const up = above > below && below < Math.min(menu.scrollHeight + 2, maxMenuHeight);
    menu.classList.toggle("above", up);
    menu.style.maxHeight = Math.min(maxMenuHeight, Math.max(0, up ? above : below)) + "px";
    menu.style.top = up ? "auto" : rect.bottom + gap + "px";
    menu.style.bottom = up ? clientHeight - rect.top + gap + "px" : "auto";

    const width = menu.offsetWidth;
    const offset = align === "left" ? 0 : align === "center" ? .5 : 1;
    const left = rect.left + (rect.width - width) * offset;
    menu.style.left = Math.max(8, Math.min(left, clientWidth - width - 8)) + "px";
  }

  function isClosed() {
    return menu.hasAttribute("inert");
  }

  function open(item = menu.querySelector('[aria-checked="true"]')) {
    menu.removeAttribute("inert");
    trigger.setAttribute("aria-expanded", "true");
    position();
    if (isClosed()) return;
    menu.scrollTop = item.offsetTop - (menu.clientHeight - item.offsetHeight) / 2;
    item.focus({ preventScroll: true });
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, { passive: true });
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
  }

  function close(restoreFocus = false) {
    trigger.setAttribute("aria-expanded", "false");
    if (restoreFocus) trigger.focus({ preventScroll: true });
    // Disable interaction immediately. CSS can finish fading the menu out.
    menu.setAttribute("inert", "");
    window.removeEventListener("resize", position);
    window.removeEventListener("scroll", position);
    document.removeEventListener("pointerdown", dismissOutside);
    document.removeEventListener("focusin", dismissOutside);
  }

  function dismissOutside(event) {
    if (!root.contains(event.target)) close();
  }

  trigger.addEventListener("click", () => isClosed() ? open() : close());
  window.addEventListener("pagehide", () => close());
  menu.addEventListener("click", event => {
    const item = event.target.closest("button");
    if (!item || isClosed()) return;
    close(true);
    if (value !== item.value) {
      select(item.value);
      onChange(value);
    }
  });

  root.addEventListener("keydown", event => {
    const { key } = event;
    if (key === "ArrowDown" || key === "ArrowUp") {
      const index = items.indexOf(event.target);
      const step = key === "ArrowDown" ? 1 : -1;
      if (index === -1) open(step === 1 ? items[0] : items.at(-1));
      else items[(index + step + items.length) % items.length].focus();
    } else if (isClosed()) {
      return;
    } else if (key === "Home" || key === "End") {
      items.at(key === "Home" ? 0 : -1).focus();
    } else if (key === "Escape" || key === "Tab") {
      close(true);
      if (key === "Tab") return; // Continue tabbing from the trigger.
    } else {
      return;
    }
    event.preventDefault();
  });

  function select(next, display) {
    value = next;
    for (const item of items) item.setAttribute("aria-checked", item.value === value);
    const selected = items.find(item => item.value === value);
    label.textContent = display?.name ?? selected.lastElementChild.textContent;
    short.textContent = display?.shortName ?? "";
    const name = menu.getAttribute("aria-label");
    trigger.setAttribute("aria-label", name === label.textContent ? name : `${name} (${label.textContent})`);
  }

  function update(name, choices, next = value, display) {
    menu.setAttribute("aria-label", name);
    menu.replaceChildren();
    items = choices.map(choice => {
      const item = document.createElement("button");
      item.type = "button";
      item.tabIndex = -1;
      item.setAttribute("role", "menuitemradio");
      item.value = choice.value;
      if (choice.lang) item.lang = choice.lang;
      if (showBadges) {
        const badge = document.createElement("span");
        badge.className = "picker-badge";
        badge.setAttribute("aria-hidden", "true");
        badge.append(choice.badge ?? icon(choice.symbol ?? symbol));
        item.append(badge);
      }
      const text = document.createElement("span");
      text.textContent = choice.label;
      item.append(text);
      menu.append(item);
      if (choice.divider) {
        const divider = document.createElement("div");
        divider.className = "picker-divider";
        divider.setAttribute("role", "separator");
        menu.append(divider);
      }
      return item;
    });
    select(next, display);
    if (!isClosed()) open();
  }

  return {
    update,
    get value() { return value; },
    set value(next) { select(next); },
  };
}
