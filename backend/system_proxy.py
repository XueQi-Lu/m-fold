"""Resolve the current Windows manual HTTPS proxy for embedded account traffic."""
from urllib.parse import urlsplit

# Both the browser and the launch check must go through the same proxy. We
# only support a fixed HTTP CONNECT endpoint, not PAC, WPAD, or auto fallback.
REQUIRED_HOSTS = ("muse.ai", "auth.meta.com")


def parse_system_proxy(value):
    try:
        value = value.strip()
        parsed = urlsplit(value if "://" in value else "http://" + value)
        if (parsed.scheme != "http" or not parsed.hostname or parsed.username is not None
                or parsed.path not in ("", "/") or parsed.query or parsed.fragment
                or any(c.isspace() for c in parsed.netloc) or parsed.port == 0):
            raise ValueError
        return {"scheme": "http", "host": parsed.hostname, "port": parsed.port or 80, "secret": None}
    except ValueError:
        raise ValueError("Windows 系统代理必须是固定的 HTTP 代理地址。") from None


def windows_system_proxy():
    try:
        import winreg
        from urllib.request import getproxies_registry, proxy_bypass_registry
    except ImportError:
        raise ValueError("跟随系统代理仅支持 Windows。") from None
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Internet Settings") as key:
            try:
                pac = winreg.QueryValueEx(key, "AutoConfigURL")[0]
            except FileNotFoundError:
                pac = None
    except OSError:
        raise ValueError("无法读取 Windows 系统代理设置。") from None
    if pac:
        raise ValueError("暂不支持 PAC 脚本，请使用 Windows 手动代理。")
    found = getproxies_registry()
    endpoint = found.get("https") or found.get("all")
    if not endpoint:
        raise ValueError("Windows 没有开启手动 HTTPS 系统代理，未改用直连。")
    if any(proxy_bypass_registry(host) for host in REQUIRED_HOSTS):
        raise ValueError("Windows 系统代理排除了 Muse 或 Meta 登录域名，请检查代理例外。")
    return parse_system_proxy(endpoint)
