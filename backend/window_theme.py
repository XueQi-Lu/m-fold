from ctypes import byref, c_int, c_void_p, sizeof, windll
import winreg

DARK_BG = "#0d1017"
LIGHT_BG = "#f4f6fb"
_DWMWA_USE_IMMERSIVE_DARK_MODE = 20
_DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1 = 19
_DWMWA_WINDOW_CORNER_PREFERENCE = 33
_DWMWA_BORDER_COLOR = 34
_DWMWA_CAPTION_COLOR = 35
_DWMWA_TEXT_COLOR = 36
_DWMWCP_ROUND = 2
_SWP_FRAMECHANGED_FLAGS = 0x0001 | 0x0002 | 0x0004 | 0x0010 | 0x0020
# Caption, title text and frame border colours taken from the workbench palette.
CHROME = {False: ("#f9fbff", "#17263e", "#d4deeb"), True: ("#111725", "#f5efe7", "#35415a")}


def colorref(value: str) -> int:
    """Convert a #rrggbb colour into the COLORREF integer DWM expects."""
    digits = value.lstrip("#")
    red, green, blue = (int(digits[index:index + 2], 16) for index in (0, 2, 4))
    return red | (green << 8) | (blue << 16)


def system_prefers_dark() -> bool:
    """Read Windows app light/dark preference from the current user's Personalize registry key."""
    try:
        with winreg.OpenKey(
            winreg.HKEY_CURRENT_USER,
            r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize",
        ) as key:
            value, _ = winreg.QueryValueEx(key, "AppsUseLightTheme")
            return int(value) == 0
    except (OSError, ValueError, TypeError):
        return False


def resolve_dark_mode(theme: str | None) -> bool:
    """Resolve explicit or system theme preference into a dark-mode boolean."""
    if theme == "dark":
        return True
    if theme == "light":
        return False
    return system_prefers_dark()


def apply_native_dark_titlebar(hwnd: int, dark: bool) -> bool:
    """Enable or disable Windows immersive dark title bar for a native window handle."""
    if not hwnd:
        return False
    try:
        handle = c_void_p(int(hwnd))
        enabled = c_int(1 if dark else 0)
        dwm = windll.dwmapi
        for attr in (_DWMWA_USE_IMMERSIVE_DARK_MODE, _DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1):
            if dwm.DwmSetWindowAttribute(handle, attr, byref(enabled), sizeof(enabled)) == 0:
                windll.user32.SetWindowPos(handle, c_void_p(0), 0, 0, 0, 0, _SWP_FRAMECHANGED_FLAGS)
                _apply_caption_colors(handle, dwm, dark)
                return True
    except (OSError, ValueError, TypeError, AttributeError):
        return False
    return False


def _apply_caption_colors(handle, dwm, dark: bool) -> None:
    """Paint the native title bar with the workbench palette instead of the system chrome.

    Only Windows 11 honours the DWM colour attributes; older builds reject them,
    so every attribute is applied independently and failures are ignored.
    """
    caption, text, border = (colorref(value) for value in CHROME[dark])
    for attr, colour in ((_DWMWA_CAPTION_COLOR, caption), (_DWMWA_TEXT_COLOR, text),
                         (_DWMWA_BORDER_COLOR, border), (_DWMWA_WINDOW_CORNER_PREFERENCE, _DWMWCP_ROUND)):
        value = c_int(colour)
        try:
            dwm.DwmSetWindowAttribute(handle, attr, byref(value), sizeof(value))
        except (OSError, ValueError, TypeError, AttributeError):
            continue


def apply_form_theme(form, dark: bool) -> bool:
    """Apply dark or light background color and native title bar theme to a WinForms form."""
    if form is None or getattr(form, "IsDisposed", False):
        return False
    from System.Drawing import ColorTranslator

    form.BackColor = ColorTranslator.FromHtml(DARK_BG if dark else LIGHT_BG)
    handle = form.Handle
    hwnd = handle.ToInt64() if hasattr(handle, "ToInt64") else int(handle)
    return apply_native_dark_titlebar(hwnd, dark)
