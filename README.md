<div align="center">

<img src="docs/m-fold-mark.png" width="88" height="88" alt="" />

# M Fold

在 Windows 上切换多个 Muse 账号、查看额度和管理线路。

[使用与排障](docs/user-guide.md) · [开发与打包](docs/development.md) · [更新日志](CHANGELOG.md) · [安全与隐私](SECURITY.md) · [MITNC-1.0 许可证](LICENSE)

</div>

Windows 10 / 11 便携版，解压后运行 `MFold.exe`。当前版本 **1.0.0**。

![M Fold 账号工作台](docs/screenshots/m-fold-light.webp)

## 能做什么

| 功能 | 说明 |
| --- | --- |
| 账号工作台 | 详情、卡片、列表三种视图，保存常用筛选；`Ctrl + K` 搜索账号、Skill 和命令 |
| 会话隔离 | 每个账号独立 WebView2 环境，切号不串 Cookie；后台闲置自动休眠与回收 |
| 额度 | 巡检周额度、套餐、额外额度和重置时间；异常只重试当前筛选出的账号 |
| 线路 | 直连、专用代理，或内嵌窗口跟随 Windows 手动代理；可导入 Clash Verge 订阅与本地 YAML |
| 窗口 | 内嵌或外部浏览器打开；独立窗口、分屏排列、置顶、托盘收起 |
| 数据 | 全部保存在本地 `MFoldData/`，可导出 DPAPI 加密备份 |

## 从源码运行

准备 Python 3.12、Node.js 20.19+ 或 22.12+、pnpm 和 Edge WebView2 Runtime，在仓库根目录执行：

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
pnpm --dir frontend install --frozen-lockfile
pnpm --dir frontend build
.\.venv\Scripts\python.exe app_main.py
```

构建后也可以双击 `启动 M Fold.cmd`。打开后先在「账号工作台」添加账号，再点「打开 Muse」登录。

## 文档

- [使用与排障](docs/user-guide.md)：第一次设置、快捷键、备份与常见问题
- [开发与打包](docs/development.md)：测试、Windows 打包与命名约定
- [界面设计记录](docs/upgrade-workbench.md)：迭代历史
