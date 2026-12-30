"""Persist bounded, named account filters in workspace UI preferences."""
from uuid import uuid4

LIMIT = 12
ACCOUNT_VIEW_MODES = ("detail", "grid", "list")


def preferred_account_view(value):
    return value if value in ACCOUNT_VIEW_MODES else "detail"


def _text(value, limit, *, required=False):
    if not isinstance(value, str):
        raise ValueError("常用视图的筛选或名称格式不正确。")
    value = value.strip()
    if len(value) > limit or (required and not value):
        raise ValueError(f"请填写有效内容，长度不能超过 {limit} 个字符。")
    return value


def _scope(value):
    if not isinstance(value, dict):
        raise ValueError("常用视图的筛选格式不正确。")
    status, sort, reason = (value.get(key) for key in ("status", "sort", "reason"))
    if (status not in ("all", "active", "stopped", "attention")
            or sort not in ("default", "active", "quota")
            or reason not in ("", "login", "network", "sync", "quota", "review")):
        raise ValueError("常用视图包含无效的筛选条件。")
    return {"status": status, "sort": sort, "reason": reason if status == "attention" else "",
            "search": _text(value.get("search"), 160), "group": _text(value.get("group"), 120)}


def read_account_views(raw):
    """Ignore malformed saved entries instead of blocking access to the workspace."""
    views, ids, names = [], set(), set()
    if not isinstance(raw, list):
        return views
    for item in raw[:LIMIT]:
        if not isinstance(item, dict):
            continue
        try:
            view = {"id": _text(item.get("id"), 64, required=True),
                    "name": _text(item.get("name"), 32, required=True),
                    "scope": _scope(item.get("scope"))}
        except ValueError:
            continue
        if view["id"] in ids or view["name"].casefold() in names:
            continue
        views.append(view)
        ids.add(view["id"])
        names.add(view["name"].casefold())
    return views


def change_account_views(raw, action):
    views = read_account_views(raw)
    if not isinstance(action, dict):
        raise ValueError("无效的常用视图操作。")
    name = action.get("type")
    if name not in ("create", "rename", "remove"):
        raise ValueError("无效的常用视图操作。")
    if name != "create":
        view = next((view for view in views if view["id"] == action.get("id")), None)
        if view is None:
            raise ValueError("找不到该常用视图，可能已被删除。")
        if name == "remove":
            return [item for item in views if item is not view]
    label = _text(action.get("name"), 32, required=True)
    changing_id = view["id"] if name == "rename" else None
    if any(item["name"].casefold() == label.casefold() and item["id"] != changing_id for item in views):
        raise ValueError("已有同名的常用视图。")
    if name == "rename":
        view["name"] = label
    else:
        if len(views) >= LIMIT:
            raise ValueError(f"最多保存 {LIMIT} 个常用视图，请先移除不常用的视图。")
        views.append({"id": uuid4().hex, "name": label, "scope": _scope(action.get("scope"))})
    return views
