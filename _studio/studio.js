import { artworkTags } from "/assets/tags.js";

const $ = selector => document.querySelector(selector);
const form = $("#editor"), preview = $("#preview"), photo = $("#photo");
const studio = $('meta[name="studio"]');
const token = studio.content;
let queue = [], editing = null, objectURL, items = [], busy = false;

// An older running server only writes a numeric ID, without attribution.
const needsRestart = studio.dataset.api !== "4";
const restartMessage = "当前启动窗口仍在运行旧版本。请关闭启动窗口，再双击「启动画廊.cmd」使用新版水印。";
if (needsRestart) status(restartMessage, true);

const { nsfw, tags } = form.elements;
function syncNsfwTag() {
  // Leave the full 160 characters available for custom tags.
  tags.maxLength = nsfw.checked ? 166 : 160;
  tags.value = artworkTags(tags.value, nsfw.checked).join(", ");
}
nsfw.addEventListener("change", syncNsfwTag);
tags.addEventListener("change", syncNsfwTag);

async function request(action, data, fields) {
  const headers = { "X-Studio": token };
  if (fields) headers["X-Fields"] = encodeURIComponent(JSON.stringify(fields));
  const response = await fetch("/api/" + action, { method: "POST", headers, body: data });
  if (!response.headers.get("Content-Type")?.includes("application/json")) {
    throw Error("连接已失效，请重新打开本机工具。");
  }
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}

function status(message = "", error = false) {
  const bar = $("#status");
  bar.hidden = !message;
  bar.classList.toggle("error", error);
  bar.textContent = message;
}

async function run(message, job) {
  if (needsRestart) return status(restartMessage, true);
  if (busy) return;
  busy = true;
  $("#workspace").inert = $("#inspector").inert = $("header").inert = $("nav").inert = true;
  status(message);
  try {
    await job();
  } catch (error) {
    status(error.message, true);
  } finally {
    busy = false;
    $("#workspace").inert = $("#inspector").inert = $("header").inert = $("nav").inert = false;
  }
}

function showSelection(item = null) {
  form.reset();
  editing = item;
  const file = queue[0];
  if (objectURL) URL.revokeObjectURL(objectURL);
  photo.removeAttribute("src");
  $("#mode").textContent = editing ? "编辑展示信息" : "导入作品";
  $("#drop").hidden = !!(file || item);
  preview.hidden = $("#save").disabled = !(file || item);
  $("#skip").hidden = !!item;
  $("#cancel").hidden = !item;
  $("#reexport").hidden = !item;
  $("#reexport").open = false;
  $("#replace").disabled = true;
  $("#save").textContent = item ? "保存修改到本地仓库" : "处理并保存到本地仓库";
  if (item) {
    for (const field of form.elements) {
      if (!field.name) continue;
      if (field.type === "checkbox") field.checked = item[field.name] === true;
      else field.value = item[field.name] ?? "";
    }
    photo.src = "/gallery/thumbs/" + item.id + ".webp";
    $("#queue").textContent = item.width + " × " + item.height + " px";
  } else if (file) {
    objectURL = URL.createObjectURL(file);
    photo.src = objectURL;
    $("#queue").textContent = "剩余 " + queue.length + " 张 · " + file.name;
  }
  syncNsfwTag();
  if (item || file) form.elements.title.focus();
}

async function refresh() {
  const response = await fetch("/gallery/gallery.json", { cache: "no-store" });
  if (!response.ok) throw Error("无法读取本地作品清单。");
  items = await response.json();
  $("#total").textContent = items.length + " 幅作品";
  $("#blank").hidden = items.length > 0;
  $("#list").replaceChildren(...items.map(item => {
    const button = document.createElement("button");
    const thumb = new Image();
    thumb.src = "/gallery/thumbs/" + item.id + ".webp";
    thumb.loading = "lazy";
    thumb.alt = "";
    const title = document.createElement("strong");
    title.textContent = item.title;
    const by = document.createElement("small");
    button.classList.toggle("sensitive", !!item.nsfw);
    by.textContent = (item.nsfw ? "NSFW · " : "") + (item.artist || "编辑信息");
    button.append(thumb, title, by);
    button.onclick = () => {
      if (queue.length) return status("请先处理队列中的原稿，或将它们移出队列。", true);
      status();
      showSelection(item);
    };
    return button;
  }));
}

function addFiles(files) {
  if (!files.length) return;
  if (files.some(file => file.size > 128 * 1024 ** 2 || !file.size || !/\.(png|jpe?g|webp)$/i.test(file.name))) {
    return status("请选择单张不超过 128 MB 的 PNG、JPEG 或 WebP。", true);
  }
  queue = files;
  status(queue.length > 1 ? "请逐张填写标题并保存，完成后会自动显示下一张。" : "");
  showSelection();
}

function inspect(files) {
  if (!files.length) return;
  const result = $("#result");
  result.textContent = "";
  if (files.length !== 1 || !files[0].size || files[0].size > 128 * 1024 ** 2) {
    return status("每次请选择一张不超过 128 MB 的图片。", true);
  }
  run("正在本机检测水印，首次加载模型需要一点时间…", async () => {
    const { code, commissioner, item, exact, xmp } = await request("inspect", files[0]);
    status();
    const lines = [];
    if (!code) {
      lines.push("未读到有效的 TrustMark 水印。裁剪、截图或重新压缩可能影响识别。");
    } else {
      lines.push("TrustMark · " + (commissioner ? "委托人 " + commissioner : "旧版水印") + " · " + code);
      lines.push(item ? "《" + item.title + "》" + (item.artist ? " · " + item.artist : "") +
        (exact ? " · 与本机导出文件完全一致" : " · 编号匹配，文件内容与导出版本不同")
        : "本机没有对应作品。");
    }
    if (xmp) {
      lines.push("XMP · 委托人 " + xmp.commissioner + " · " + xmp.code +
        (xmp.artist ? " · 画师 " + xmp.artist : "") + " · " + xmp.source);
      if (!code) lines.push("仅检测到可编辑的文件署名，未验证像素水印。");
      if ((code && xmp.code !== code) || (commissioner && xmp.commissioner !== commissioner)) {
        lines.push("注意，XMP 与像素水印不一致。");
      }
    } else {
      lines.push("未读到本画廊的 XMP 署名。");
    }
    result.textContent = lines.join("\n");
  });
}

for (const [input, process] of [[$("#pick"), addFiles], [$("#verify"), inspect]]) {
  const drop = input.closest(".drop");
  input.onchange = () => {
    process(Array.from(input.files));
    input.value = "";
  };
  drop.ondragover = event => { event.preventDefault(); drop.classList.add("over"); };
  drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = event => {
    event.preventDefault();
    drop.classList.remove("over");
    if (!busy) process(Array.from(event.dataTransfer.files));
  };
}
window.ondragover = window.ondrop = event => event.preventDefault();
$("#skip").onclick = () => { queue.shift(); showSelection(); status(); };
$("#cancel").onclick = () => { showSelection(); status(); };
const original = $("#original");
original.onchange = () => { $("#replace").disabled = !original.files.length; };
$("#replace").onclick = () => {
  const file = original.files[0];
  if (!editing || !file) return;
  if (!file.size || file.size > 128 * 1024 ** 2) return status("请选择不超过 128 MB 的原稿。", true);
  run("正在核对原稿、重新导出并回读编号…", async () => {
    const { item, code, changed } = await request("reexport", file, { id: editing.id });
    original.value = "";
    $("#replace").disabled = true;
    if (changed) {
      photo.src = "/gallery/thumbs/" + item.id + ".webp?" + Date.now();
      await refresh();
    }
    status("《" + item.title + "》" + code + (changed
      ? " · 已替换本地图片，尚未发布。展示信息如有修改，请另行保存。"
      : " · 本地图片已是相同版本。"));
  });
};
form.onsubmit = event => {
  event.preventDefault();
  syncNsfwTag();
  const fields = Object.fromEntries(new FormData(form));
  fields.nsfw = nsfw.checked;
  if (!editing && !queue.length) return;
  run(editing ? "正在保存展示信息…" : "正在本机缩放、加水印并回读两个版本，首次加载模型可能需要一些时间…", async () => {
    const result = editing
      ? await request("edit", JSON.stringify({ ...fields, id: editing.id }))
      : await request("import", queue[0], fields);
    const detail = editing ? "展示信息已更新" : "两份 WebP 的水印和 XMP 均已验证 · " + result.code;
    status("《" + result.item.title + "》" + detail + " · 已保存到本机，尚未发布。");
    if (!editing) queue.shift();
    showSelection();
    await refresh();
  });
};

function tab(verify) {
  status();
  $("#workspace").hidden = verify;
  $("#inspector").hidden = !verify;
  $("#manage").setAttribute("aria-pressed", !verify);
  $("#check").setAttribute("aria-pressed", verify);
}

$("#manage").onclick = () => tab(false);
$("#check").onclick = () => tab(true);
$("#publish").onclick = () => {
  if (queue.length || editing) return status("请先完成或取消当前编辑，再发布。", true);
  const sensitive = items.filter(item => item.nsfw).length;
  $("#summary").textContent = "画廊共 " + items.length + " 幅。" +
    (sensitive ? "其中 " + sensitive + " 幅已标记 NSFW，图片文件仍可公开访问。" : "") +
    "将把已保存的图片和公开信息推送到 Sorakage033/sorakage033.github.io 的 main 分支。";
  $("#confirm").returnValue = "";
  $("#confirm").showModal();
};
$("#confirm").onclose = () => {
  if ($("#confirm").returnValue !== "publish") return;
  run("正在检查文件并推送到 GitHub…", async () => {
    const result = await request("publish");
    status(result.message);
  });
};
window.onbeforeunload = event => {
  if (busy || editing || queue.length) {
    event.preventDefault();
    event.returnValue = true;
  }
};
refresh().catch(error => status(error.message, true));
