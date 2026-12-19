"""Publish only the validated catalog and gallery image pairs in this checkout."""
import os
import shutil
import subprocess

from watermark import digest

REPO = "https://github.com/Sorakage033/sorakage033.github.io"
IDENTITY = ["-c", "user.name=空影-SK", "-c", "user.email=63045601+Sorakage033@users.noreply.github.com"]


def publish(catalog):
    def git(*args, network=False):
        auth = []
        if network and shutil.which("gh"):
            auth = ["-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential"]
        try:
            result = subprocess.run(
                ["git", *auth, *args], capture_output=True, cwd=catalog.root, timeout=150,
                env={**os.environ, "GIT_TERMINAL_PROMPT": "0", "GH_PROMPT_DISABLED": "1"},
                text=True, encoding="utf-8", errors="replace")
        except (OSError, subprocess.TimeoutExpired) as error:
            raise ValueError("Git 无法启动或连接超时，请检查安装和网络后再试。") from error
        if result.returncode:
            print(result.stderr)
            raise ValueError(f"Git {args[0]} 失败，详情见启动窗口。请检查网络、登录和分支后重试。")
        return result.stdout.strip()

    if git("branch", "--show-current") != "main" or any(
            url not in {REPO, REPO + ".git"} for url in
            (git("remote", "get-url", "origin"), git("remote", "get-url", "--push", "--all", "origin"))):
        raise ValueError("仅允许从主页仓库的 main 分支发布。")
    if git("diff", "--cached", "--name-only"):
        raise ValueError("暂存区有其他修改，请先单独处理。")
    git("fetch", "--quiet", "origin", "main", network=True)
    pending = catalog.register.with_name("pending-commit")
    local = git("rev-parse", "HEAD")
    remote = git("rev-parse", "FETCH_HEAD")
    if local != remote and not (
        pending.exists() and pending.read_text("ascii") == local
        and git("rev-parse", "HEAD^") == remote
    ):
        raise ValueError("本机和 GitHub 提交不同步，请先在 Git 中检查分支。")

    records = {r["id"]: r for r in catalog.records().values()}
    paths = ["gallery/gallery.json"]
    for row in catalog.items():
        pair = catalog.files(row["id"])
        for path in pair:
            if not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(catalog.gallery.resolve()):
                raise ValueError("找不到已处理的图片，请检查画廊文件。")
        paths.extend(path.relative_to(catalog.root).as_posix() for path in pair)
    # Only allow changed/new WebPs that match bytes verified at export.
    changed = set(git("diff", "--name-only", remote, "--", "gallery").splitlines())
    changed.update(git("ls-files", "--others", "--exclude-standard", "--", "gallery").splitlines())
    changed.intersection_update(paths)
    for name in changed - {"gallery/gallery.json"}:
        path = catalog.root / name
        record = records.get(path.stem)
        index = 0 if path.parent.name == "images" else 1
        if record is None or digest(path.read_bytes()) != record["files"][index]:
            raise ValueError("检测到未通过本机水印验证的图片，已停止发布。")

    if local != remote:
        git("push", "origin", "HEAD:refs/heads/main", network=True)
        pending.unlink(missing_ok=True)
    if changed and git("status", "--porcelain", "--", *sorted(changed)):
        # --only keeps unrelated changes out, even if the user stages them later.
        names = sorted(changed)
        git("add", "--", *names)
        try:
            git(*IDENTITY, "commit", "--only", "-m", "Update commissioned artwork gallery", "--", *names)
        except ValueError:
            git("restore", "--staged", "--", *names)
            raise
        pending.write_text(git("rev-parse", "HEAD"), "ascii")
        git("push", "origin", "HEAD:refs/heads/main", network=True)
        pending.unlink(missing_ok=True)
    elif local == remote:
        return {"message": "没有等待发布的更改。"}
    return {"message": "已推送到 GitHub，Pages 构建完成后即可在网站查看。"}
