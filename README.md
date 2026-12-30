<div align="center">

<img src="docs/m-fold-mark.png" width="88" height="88" alt="" />

# M Fold

在 Windows 上切换多个 Muse 账号、查看额度和管理线路。

[使用与排障](docs/user-guide.md) · [开发与打包](docs/development.md) · [更新日志](CHANGELOG.md) · [安全与隐私](SECURITY.md) · [MITNC-1.0 许可证](LICENSE)

</div>

> **当前版本 1.0.0。** Windows 便携包见 Releases，解压即可运行；客户端自动更新尚未启用。也可以从源码运行或自行构建。

名称统一为 **M Fold**：程序 `MFold.exe`，压缩包 `MFold-Windows.zip`，数据目录 `MFoldData/`，备份扩展名 `.mfold`。

## 现在能做什么

- **账号工作台**：在详情、卡片和列表间切换；保存常用筛选；用 `Ctrl + K` 找账号、Skill 或命令。
- **网络线路**：每个账号可选择直连、专用代理，或在内嵌窗口跟随 Windows 的手动代理设置。
- **窗口与额度**：切换内嵌或外部浏览器；排列窗口；查看额度和历史；从通知或额度页直接查看账号，只重试当前筛选出的异常账号。
- **明暗主题**：支持浅色、深色和跟随 Windows 系统。账号主页有独立的明暗配色与点阵侧影，窄窗口不显示侧影。
- **数据与备份**：工作区保存在本地；可导出加密备份。

| 浅色账号主页 | 深色账号主页 |
| --- | --- |
| ![浅色账号工作台，右侧为浅色点阵侧影](docs/screenshots/m-fold-light.webp) | ![深色账号工作台，详情由半透明底板承载](docs/screenshots/m-fold-dark.webp) |

截图来自当前界面的合成演示账号，不含真实账号或线路数据。

## 快速开始

在 Windows 10 / 11 上准备 Python 3.12、Node.js 20.19+ 或 22.12+、pnpm 和 Edge WebView2 Runtime，然后在仓库根目录运行：

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
pnpm --dir frontend install --frozen-lockfile
pnpm --dir frontend build
.\.venv\Scripts\python.exe app_main.py
```

构建后也可以双击 `启动 M Fold.cmd`。自行打包时，完整解压 ZIP、保留同目录的 `_internal`，再启动 `MFold.exe`。

打开后先在「账号工作台」添加账号，再点「打开 Muse」登录。需要代理时，可到「IP 与代理池」检测和绑定。[第一次设置、快捷键和备份说明](docs/user-guide.md)。

## 维护入口

- [开发、测试和 Windows 打包](docs/development.md)
- [界面设计记录](docs/upgrade-workbench.md)
- [运行状态轮询](docs/runtime-poll-review.md) · [保存和批量修改](docs/save-review.md) · [退出清理](docs/exit-review.md)

合并前在 Linux 上使用合成数据复跑了相关前后端回归；真实 Windows 的 WebView2、托盘退出、DPAPI 备份恢复与旧工作区改名升级还没有在本轮实机验证。
