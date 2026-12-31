# 开发、验证与打包

[返回 README](../README.md) · [使用与排障](user-guide.md)

## 命名约定

全部对外标识统一为 **M Fold**：仓库 `m-fold`，程序 `MFold.exe`，压缩包 `MFold-Windows.zip`，包目录 `MFold`，启动脚本 `启动 M Fold.cmd`，数据目录 `MFoldData/`，备份扩展名 `.mfold`，注册表位置 `%LOCALAPPDATA%\MFold`，互斥量 `Local\MFold-*`，图标 `assets/mfold.ico`（母图 `assets/mfold.png`），日志器 `mfold`。

旧名一个都不留：代码、资源、文档、模板里只有 M Fold。此前的命名属于未发布的源码预览，仓库从来没有对外发过版本，因此不保留迁移路径。

## 代码入口

| 位置 | 作用 |
| --- | --- |
| [app_main.py](../app_main.py) | Windows 入口、单实例、WebView2 桥接与退出收尾 |
| [backend/workspace.py](../backend/workspace.py) | 命令分派、窗口协调和服务编排 |
| [backend/store.py](../backend/store.py) · [backend/backup.py](../backend/backup.py) | 配置校验、同步原子写入、迁移及备份 |
| [backend/continuity.py](../backend/continuity.py) | 工作区选择、恢复检查点与副本完整性校验 |
| [backend/snapshot.py](../backend/snapshot.py) · [backend/runtime_files.py](../backend/runtime_files.py) | 配置快照、运行记录与状态增量 |
| [frontend/src/workspaceSync.ts](../frontend/src/workspaceSync.ts) | 首次启动、断档修复、增量合并与旧响应过滤 |
| [frontend/src/daylight-accounts.css](../frontend/src/daylight-accounts.css) · [frontend/src/midnight-accounts.css](../frontend/src/midnight-accounts.css) | 两套账号主页主题，各自加载本地资源 |

使用 React、TypeScript 和 Vite 渲染界面，使用 Python / pywebview 启动。前端开发服务器适合界面调试，不能替代 Windows 桌面入口。

## 日常验证

完成 [README 的依赖安装](../README.md#从源码运行) 后，在仓库根目录运行：

```powershell
pnpm --dir frontend test
pnpm --dir frontend build
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

首次加载用 `snapshot` 取得完整状态，平时用 `runtimeState` 取增量。可见的工作台按约 8 秒检查，内嵌页按约 30 秒检查；结束上一次查询后才计下一次，隐藏时暂停，恢复可见时补查。外部修改 Skill 文件会在约 60 秒重检周期到期后的下一次刷新出现。

请用临时工作区和合成账号做测试、量测和截图。不要用正式数据、连接真实账号或在指标里混记 Windows 桥接耗时。

## 最近一次底层验收

历史基线合并为 `b97f32a`：Linux 合成环境中相关后端 32 项通过、2 项 Windows 专属测试跳过，前端 21 项通过，生产构建通过；五项模拟退出测试独立重复 20 轮全部通过。

**当前套件规模（1.0.0 首发，2026-12-31 于 Windows 本机全量复跑）**：后端 164 项全部通过，1 项跳过（`Mihomo` 未安装）；前端 24 项全部通过；`tsc --noEmit` 与 `vite build` 通过。下表是 `b97f32a` 基线的性能量测，不是当前套件规模。

| 改动 | 结果与边界 |
| --- | --- |
| [减少运行状态检查开销](runtime-poll-review.md) | 1,000 个模拟账号的空闲查询复测约 3.27 → 0.81 ms。只代表 Python 端该命令，不是整机或 WebView2 提速。 |
| [保存与批量修改](save-review.md) | 1,000 个基础账号下，保存设置、置顶和批量分组约快 22%–24%；少量账号或历史较多时未测到稳定收益。不延迟落盘。 |
| [退出清理](exit-review.md) | 单个资源清理报错不再跳过后续资源，仍提示第一次错误；没有改写退出协议或加入等待。 |

**Windows 实机验收待补**：启动真实 WebView2；验证关窗与托盘退出、同用户备份恢复；复核关闭时仍有写入的边界。模拟测试没有证明强制关闭进程后的最后一次写入一定完成。启动时还会扫描同级 `v*.*.*` 目录里的工作区，也需要在实机确认选择对话框正确。

## 自行构建 Windows 便携版

先完全退出已运行的便携版。在 Windows 的虚拟环境内安装打包依赖，执行：

```powershell
.\.venv\Scripts\python.exe -m pip install 'pyinstaller>=6.20,<7'
.\build-windows.ps1 -PackageOnly
```

输出是 `release/MFold-Windows.zip`，不是安装器。去掉 `-PackageOnly` 还会同步更新 `release/current/MFold/`。ZIP 内只有 `MFold.exe`、`_internal`、`README.md`、`LICENSE` 与包目录 `MFold`；`backend/updates.py` 的解压白名单与发布元数据都按这组名字校验，改名时三处（打包脚本、解压白名单、文档）需同步对齐。

如需更换图标，把 256 × 256 的新图存为 `assets/mfold.png`，再在虚拟环境内运行 `python scripts/build_icons.py`，会生成页签 favicon、README 圆角标记与多尺寸 Windows 圆角图标 `assets/mfold.ico`。

## 发布与 CI

客户端自动更新尚未启用。版本号只在 [backend/branding.py](../backend/branding.py) 定义。桌面界面从后端快照读版本，打包脚本也读取同一个值。准备新版时，只需改这个值，并在 [更新日志](../CHANGELOG.md) 写同号条目。正式发布时把「未发布」换成实际日期，再按 [发布工作流](../.github/workflows/release.yml) 生成并核对草稿、ZIP、校验文件及许可证。推送版本标签会启动发布工作流，不用于日常预览。普通预览以本地自检为主，不启动远程 CI；不要把通过本地构建写成已经发布。
