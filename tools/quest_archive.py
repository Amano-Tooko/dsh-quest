# -*- coding: utf-8 -*-
"""quest_archive.py —— 可选的「产物流转 + 车道核对」参考实现（独立脚本，不改 quest 服务）

约定（详见 docs/ARCHIVE.md）：
  <workspace>/out/       待审区：子代理 / 子对话 / quest 节点的产出默认只落这里
  <workspace>/verified/  可信区：promote 后进入，并在 verified/INDEX.md 登记
  <workspace>/rejected/  隔离区：reject 后进入（不删，留证据）
  <workspace>/verified/final/  终版快照（可选，由主对话做快照，本脚本不代劳）

组配置：工作区根下 `quest-archive.json`（可选）。省略时只有一个默认组 `out` → `out/`。
  {
    "groups": {
      "bass":   { "name": "贝斯组", "dir": "out/bass" },
      "chord":  { "name": "和弦组", "dir": "out/chord" }
    }
  }

用法：
  python tools/quest_archive.py status [--group G]
  python tools/quest_archive.py review <group> <file> <pass|fail> [--note ...] [--reviewer ...]
  python tools/quest_archive.py promote <group> <file> --by <主对话 sessionId>
  python tools/quest_archive.py reject <group> <file> [--reason ...] --by <主对话 sessionId>
  python tools/quest_archive.py whoami [--by <sessionId>]
  python tools/quest_archive.py check [--ledger PATH]
  （公共参数 --ws <工作区路径>，默认当前目录）

注意：review 是审核员的动作（写 _review.json），promote / reject 是主对话（唯一归档人）的动作。
promote / reject 会用 --by 与工作区登记的主对话（converge-state.json 的 mainSessionId）比对——
这是防误操作的软校验，不是安全边界（本地文件可改；真要硬起来需要服务端验身份）。
"""
import argparse
import json
import os
import shutil
import sys
import time
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

CONFIG_NAME = "quest-archive.json"
PASS_ALIASES = {"pass", "passed", "ok", "通过", "✅"}
FAIL_ALIASES = {"fail", "failed", "不通过", "❌"}


def load_config(ws: Path):
    cfg_path = ws / CONFIG_NAME
    if cfg_path.exists():
        try:
            cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
        except Exception as e:
            raise SystemExit(f"[quest_archive] 读不了 {cfg_path}: {e}")
        groups = cfg.get("groups") or {}
        if groups:
            return groups
    return {"out": {"name": "待审区", "dir": "out"}}


def norm_verdict(v: str) -> str:
    s = v.strip().lower()
    if s in PASS_ALIASES:
        return "pass"
    if s in FAIL_ALIASES:
        return "fail"
    raise SystemExit(f"未知结论 {v!r}（用 pass / fail）")


def read_marks(out_dir: Path) -> dict:
    rf = out_dir / "_review.json"
    if rf.exists():
        try:
            return json.loads(rf.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def write_marks(out_dir: Path, marks: dict):
    (out_dir / "_review.json").write_text(json.dumps(marks, ensure_ascii=False, indent=1), encoding="utf-8")


def get_group(cfg: dict, gid: str):
    # 允许用组名（gid）或输出目录名（dir 的最后一段）
    if gid in cfg:
        return gid, cfg[gid]
    for k, g in cfg.items():
        if Path(g.get("dir", "")).name == gid:
            return k, g
    raise SystemExit(f"组 {gid!r} 不在 {CONFIG_NAME} 里（有: {', '.join(cfg)}）")


def append_line(path: Path, line: str):
    path.parent.mkdir(parents=True, exist_ok=True)
    new = not path.exists()
    with open(path, "a", encoding="utf-8", newline="\n") as f:
        if new:
            f.write("# 文件名 | 关键数值/结论一句话 | 审核人 | 日期\n")
        f.write(line + "\n")


def cmd_status(ws: Path, cfg: dict, gid=None):
    rows = []
    for k, g in cfg.items():
        if gid and k != gid:
            continue
        out_dir = ws / g.get("dir", "out")
        if not out_dir.exists():
            continue
        files = [f for f in out_dir.iterdir() if f.is_file() and f.name != "_review.json"]
        marks = read_marks(out_dir)
        passed = sum(1 for f in files if marks.get(f.name, {}).get("verdict") == "pass")
        failed = sum(1 for f in files if marks.get(f.name, {}).get("verdict") == "fail")
        pending = len(files) - passed - failed
        print(f"\n📌 {g.get('name', k)} [{k}]  {out_dir.relative_to(ws)}  —  {len(files)} 文件 | ✅{passed} 通过 | ❌{failed} 不通过 | ⏳{pending} 待审")
        for f in sorted(files, key=lambda x: x.stat().st_mtime, reverse=True)[:15]:
            m = marks.get(f.name, {})
            v = m.get("verdict")
            icon = "✅" if v == "pass" else "❌" if v == "fail" else "⏳"
            note = m.get("note", "")
            print(f"  {icon} {f.name}  ({f.stat().st_size // 1024} KB)" + (f"  {note[:40]}" if note else ""))


def cmd_review(ws: Path, cfg: dict, gid: str, fname: str, verdict: str, note: str, reviewer: str):
    k, g = get_group(cfg, gid)
    out_dir = ws / g.get("dir", "out")
    if not (out_dir / fname).exists():
        raise SystemExit(f"文件不存在: {out_dir / fname}")
    marks = read_marks(out_dir)
    marks[fname] = {
        "verdict": norm_verdict(verdict),
        "note": note,
        "reviewer": reviewer,
        "time": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }
    write_marks(out_dir, marks)
    print(f"✅ {fname} → {verdict}" + (f"  （{note}）" if note else ""))


def cmd_promote(ws: Path, cfg: dict, gid: str, fname: str, by: str = ""):
    require_main(ws, by)
    k, g = get_group(cfg, gid)
    out_dir = ws / g.get("dir", "out")
    src = out_dir / fname
    if not src.exists():
        raise SystemExit(f"文件不存在: {src}")
    mark = read_marks(out_dir).get(fname, {})
    if mark.get("verdict") != "pass":
        raise SystemExit(f"⚠️ {fname} 还没有审核通过（当前 {mark.get('verdict') or '未审'}）——先让审核员 review")
    verified = ws / "verified"
    verified.mkdir(parents=True, exist_ok=True)
    dst = verified / fname
    if dst.exists():
        raise SystemExit(f"⚠️ verified/{fname} 已存在——先把它移到 rejected/ 或改名，再 promote")
    shutil.copy2(src, dst)
    append_line(verified / "INDEX.md", f"{fname} | {mark.get('note', '')} | {mark.get('reviewer', '—')} | {time.strftime('%Y-%m-%d')}")
    print(f"✅ {fname} → verified/ + INDEX 已登记")


def cmd_reject(ws: Path, cfg: dict, gid: str, fname: str, reason: str, by: str = ""):
    require_main(ws, by)
    k, g = get_group(cfg, gid)
    out_dir = ws / g.get("dir", "out")
    src = out_dir / fname
    if not src.exists():
        # 允许直接隔离 verified 里的旧版
        alt = ws / "verified" / fname
        if alt.exists():
            src = alt
        else:
            raise SystemExit(f"文件不存在: {src}")
    rejected = ws / "rejected"
    rejected.mkdir(parents=True, exist_ok=True)
    dst = rejected / fname
    if dst.exists():
        dst = rejected / f"{Path(fname).stem}.{time.strftime('%Y%m%d-%H%M%S')}{Path(fname).suffix}"
    shutil.move(str(src), str(dst))
    append_line(rejected / "INDEX.md", f"{dst.name} | {reason or '（未写原因）'} | archive | {time.strftime('%Y-%m-%d')}")
    print(f"✅ {fname} → rejected/{dst.name}  （{reason or '未写原因'}）")


# ── 车道核对 ──────────────────────────────────────────────────────────────

def ws_key(ws: Path) -> str:
    """与 quest 服务的工作区 key 对齐：C:\\a\\b → C-a-b；E:\\扒谱软件\\自动扒谱 → E-扒谱软件-自动扒谱。"""
    p = ws.resolve()
    drive = p.drive.rstrip(":")  # 'C:'
    rest = str(p)[len(p.drive):].strip("\\/")
    parts = [x for x in rest.replace("\\", "/").split("/") if x]
    return drive + ("-" + "-".join(parts) if parts else "")


def quest_home() -> Path:
    """quest 的数据目录：优先 $QUEST_HOME，默认 ~/.dsh/quests（与服务端一致）。"""
    return Path(os.environ.get("QUEST_HOME") or (Path.home() / ".dsh" / "quests"))


def find_ledger(ws: Path):
    qdir = quest_home()
    cand = qdir / ws_key(ws) / "ledger.jsonl"
    if cand.exists():
        return cand
    # 宽松回退：按工作区目录名匹配
    if qdir.exists():
        for d in qdir.iterdir():
            if d.is_dir() and d.name.endswith(ws.name) and (d / "ledger.jsonl").exists():
                return d / "ledger.jsonl"
    return None


def main_identity(ws: Path):
    """返回 (mainSessionId, 来源)。读 converge-state.json；退而读 ledger 的 converge.main 事件。"""
    key = ws_key(ws)
    csf = quest_home() / "converge-state.json"
    if csf.exists():
        try:
            st = json.loads(csf.read_text(encoding="utf-8"))
            sid = (st.get(key) or {}).get("mainSessionId")
            if sid:
                return str(sid), "converge-state.json"
        except Exception:
            pass
    lg = find_ledger(ws)
    if lg and lg.exists():
        try:
            sid = None
            for ln in lg.read_text(encoding="utf-8", errors="replace").splitlines():
                try:
                    ev = json.loads(ln)
                except Exception:
                    continue
                if ev.get("t") == "converge.main" and ev.get("sessionId"):
                    sid = str(ev["sessionId"])
            if sid:
                return sid, str(lg)
        except Exception:
            pass
    return None, ""


def require_main(ws: Path, by: str):
    """软校验：promote / reject 必须带 --by，且等于本工作区登记的主对话 sessionId。"""
    main, src = main_identity(ws)
    if not main:
        print("[warn] 本工作区还没登记主对话（quest_register_main），无法校验 --by——先放行；建议先登记主对话。")
        return
    if not by:
        raise SystemExit("⛔ promote / reject 需要 --by <主对话 sessionId>（本工作区登记的主对话：" + main + "）")
    if by != main:
        raise SystemExit(f"⛔ 不是本工作区登记的主对话：登记的是 {main}（{src}），你传的 --by 是 {by}")


SKIP_DIRS = {"__pycache__", "node_modules", ".git", ".venv", ".hg", ".svn"}


def cmd_check(ws: Path, cfg: dict, ledger_arg=None, max_list=20, since_days=7):
    ledger = Path(ledger_arg) if ledger_arg else find_ledger(ws)
    text = ""
    if ledger and ledger.exists():
        try:
            text = ledger.read_text(encoding="utf-8", errors="replace")
        except Exception as e:
            print(f"[warn] 读账本失败 {ledger}: {e}")
    if not text:
        print(f"[warn] 没找到 quest 账本（{ledger or '~/.dsh/quests/<key>/ledger.jsonl'}）——车道核对只做文件系统部分")

    cutoff = None
    if since_days and since_days > 0:
        cutoff = time.time() - since_days * 86400

    # 候选：各组的 out 目录里的文件（不含 _review.json；跳过缓存/依赖目录；默认只看最近 N 天）
    candidates = []
    for k, g in cfg.items():
        out_dir = ws / g.get("dir", "out")
        if not out_dir.exists():
            continue
        for dp, dns, fns in os.walk(out_dir):
            dns[:] = [d for d in dns if not d.startswith(".")
                      and d not in SKIP_DIRS and "venv" not in d.lower() and d.lower() != "site-packages"]
            for fn in fns:
                if fn == "_review.json" or "_review" in fn or fn.endswith((".pyc", ".pyo")):
                    continue
                f = Path(dp) / fn
                try:
                    if cutoff is not None and f.stat().st_mtime < cutoff:
                        continue
                except OSError:
                    continue
                candidates.append((k, f))

    hit_cache = {}
    orphans = []
    for k, f in candidates:
        rel = str(f.relative_to(ws)).replace("\\", "/")
        hit = hit_cache.get(f.name)
        if hit is None:
            hit = f.name in text
            hit_cache[f.name] = hit
        if not hit and rel not in text:
            orphans.append((k, f, rel))
    if cutoff is not None:
        print(f"（候选范围为最近 {since_days} 天修改过的待审文件；--since-days 0 看全部）")

    if not candidates:
        print("（没有待审文件可核对）")
    elif orphans:
        print(f"⚠️ {len(orphans)}/{len(candidates)} 个待审区文件在 quest 账本里找不到名字（候选：可能绕过车道，也可能只是日志没写文件名）")
        for k, f, rel in orphans[:max_list]:
            t = time.strftime("%Y-%m-%d %H:%M", time.localtime(f.stat().st_mtime))
            print(f"  - [{k}] {rel}   {t}")
        if len(orphans) > max_list:
            print(f"  … 还有 {len(orphans) - max_list} 个")
        print("\n这是启发式提示，不是定罪：账本事件不一定写文件名。请人工核实这些文件是谁、走的哪条路。")
    else:
        print(f"✅ 车道核对通过：{len(candidates)} 个待审文件的文件名/相对路径都能在 quest 账本里找到")

    # 各组健康度
    for k, g in cfg.items():
        out_dir = ws / g.get("dir", "out")
        if not out_dir.exists():
            continue
        files = [f for f in out_dir.iterdir() if f.is_file() and f.name != "_review.json"]
        marks = read_marks(out_dir)
        passed = sum(1 for f in files if marks.get(f.name, {}).get("verdict") == "pass")
        print(f"  {g.get('name', k)}: {len(files)} 文件 | {passed} 已通过 | {len(files) - passed} 未通过/待审")


def cmd_whoami(ws: Path, by: str = ""):
    main, src = main_identity(ws)
    if not main:
        print("本工作区还没有登记主对话（quest_register_main）。")
    else:
        print(f"主对话：{main}（来源：{src}）")
        if by:
            print("✅ --by 匹配主对话" if by == main else f"⛔ --by={by} 不是登记的主对话")


def main():
    ap = argparse.ArgumentParser(description="quest 产物流转 + 车道核对（参考实现）")
    ap.add_argument("--ws", default=".", help="工作区路径（默认当前目录）")
    sub = ap.add_subparsers(dest="cmd")

    p = sub.add_parser("status", help="各组待审文件概览")
    p.add_argument("--group", default=None)

    p = sub.add_parser("review", help="审核员标记一个文件")
    p.add_argument("group")
    p.add_argument("file")
    p.add_argument("verdict", help="pass / fail（或 通过 / 不通过）")
    p.add_argument("--note", default="")
    p.add_argument("--reviewer", default=os.environ.get("USERNAME") or os.environ.get("USER") or "reviewer")

    p = sub.add_parser("promote", help="主对话：通过审核的文件 → verified/ + INDEX（需 --by 主对话 sessionId）")
    p.add_argument("group")
    p.add_argument("file")
    p.add_argument("--by", default="", help="你的主对话 sessionId（与工作区登记的主对话校验）")

    p = sub.add_parser("reject", help="主对话：不通过/被替换的文件 → rejected/（需 --by 主对话 sessionId）")
    p.add_argument("group")
    p.add_argument("file")
    p.add_argument("--reason", default="")
    p.add_argument("--by", default="", help="你的主对话 sessionId（与工作区登记的主对话校验）")

    p = sub.add_parser("whoami", help="显示本工作区登记的主对话；带 --by 则校验是否匹配")
    p.add_argument("--by", default="")

    p = sub.add_parser("check", help="车道核对：待审区的文件在 quest 账本里能否找到")
    p.add_argument("--ledger", default=None, help="显式指定 ledger.jsonl 路径")
    p.add_argument("--max", type=int, default=20)
    p.add_argument("--since-days", type=int, default=7, help="只看最近 N 天修改的文件（0 = 全部）")

    args = ap.parse_args()
    ws = Path(args.ws).expanduser().resolve()
    if not ws.exists():
        raise SystemExit(f"工作区不存在: {ws}")
    cfg = load_config(ws)

    if args.cmd == "status":
        cmd_status(ws, cfg, args.group)
    elif args.cmd == "review":
        cmd_review(ws, cfg, args.group, args.file, args.verdict, args.note, args.reviewer)
    elif args.cmd == "promote":
        cmd_promote(ws, cfg, args.group, args.file, args.by)
    elif args.cmd == "reject":
        cmd_reject(ws, cfg, args.group, args.file, args.reason, args.by)
    elif args.cmd == "whoami":
        cmd_whoami(ws, args.by)
    elif args.cmd == "check":
        cmd_check(ws, cfg, args.ledger, args.max, args.since_days)
    else:
        ap.print_help()


if __name__ == "__main__":
    main()
