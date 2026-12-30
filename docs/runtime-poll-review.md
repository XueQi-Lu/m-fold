# 运行状态轮询复核

私有 main dc1eb4884da35bc0ff0360ba4c72218fca008355 与本地镜像 1d64994e8dc04a435616fa833f18d42374b81d9a 的 124 个文件路径、模式、blob SHA 全部相同。本地树 2596feb588c02c48fe98d1f13861b341b0f39b01。镜像不含远端历史。

## 路径与决策

- app_main.py 暴露 Workspace.dispatch。workspaceSync 首次请求 snapshot，后续可见轮询 runtimeState，pending/queued 合并重叠请求。dispatch 在 gate 内检查锁定、互斥与计数，finally 撤销计数。_dispatch 分流到视图锁、技能锁、配置锁或由服务自行同步。
- saveUi 等在配置锁内 load 和校验，AccountRuntime.save 校验保留线路及格式，临时文件经 os.replace 替换，释放配置锁后再合成 SnapshotUpdate。改写缓存会影响外部编辑、校验与恢复，本轮保留原行为。
- SnapshotFeed 在自身锁内按文件签名、强制刷新或定期复检读取配置，每次重算运行状态并按版本返回差量。原有 8 个账号起的目录扫描对每个未命中文件构造 Path。空目录 1000 个普通文件名仅 Path(n).name 比较就约 2.05 ms（timeit 5 组每组 100 次最小均值）。本轮只为普通 .json 名跳过恒等比较。分隔符、盘符仍走原生路径规则，命中仍验证 PID 和启动时间。没有跨轮缓存。
- QuotaService 串行保留账号，Event 取消并在 finally 清理进度，ProxyService 批量检测提交给最多四个线程，退出执行器时等待。WebView 返回时仅在已加载且无 pending_changes 时结束会话，finally 注销热键、关闭视图定时器和线路、托盘与互斥体。此处未见统一排空所有桥接任务的机制，关闭竞态仍需 Windows 验证。

## Linux 合成测量

单位为每次 dispatch 的微秒。每场景预热一组，取后七组均值的中位数。空 runtime 目录，一个模拟内嵌会话。前两列每组 200 次，第三列每组 5 次，交替 compact。包含 Python 应答构造，不含 JS 序列化、WebView2 和真实进程。保存耗时有波动，不主张写入提速。

|账号|空闲 前→后|单账号未读切换 前→后|saveUi 前→后|
|---|---:|---:|---:|
|10|65.2→51.0|77.7→48.5|542.8→699.8|
|500|1538.7→410.3|1449.0→406.6|8324.0→6911.7|
|1000|2933.2→793.7|2852.4→765.7|14276.8→14474.9|

目录拥挤或大量账号实际运行时，原有进程探测可能占主导。新判断依赖固定 .json 后缀，改变命名需重新检查。撤回生产改动可还原 backend/runtime_files.py，整个提交可 git revert，无数据迁移。

## 复现

从仓库根目录运行。基线可将镜像 git archive 解至空目录，PYTHONPATH 指向该目录并使用本分支脚本的绝对路径。Linux 测试以模拟模块代替 Windows API，合成密文仅验证响应脱敏，不验证 DPAPI。

~~~sh
PYTHONPATH=. python -B scripts/bench_feed.py
PYTHONPATH=.:tests python -B -c 'import scripts.bench_feed,sys,unittest; scripts.bench_feed.prepare_offline(); sys.modules["win32crypt"].CryptProtectData.return_value=b"synthetic"; unittest.main(module=None)' test_runtime_files test_runtime_sync test_services test_account_views_state
(cd frontend && npm --offline test && node_modules/.bin/tsc --noEmit)
~~~

后端 21 通过，1 项 Windows 原生桥接跳过。前端 21 通过，类型检查通过。覆盖目录异常回退、特殊名称、并发读取与记录增删、取消时编辑、旧配置暂停、配置损坏及服务异常释放。
