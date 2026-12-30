# 退出时的异常清理

本地基线 5a8d29f0b7aa84c8f02dc6965a47428002ebb91f 与私有 b279f435af8f04d1bffe9771013c7245b78120ac 的 129 个文件路径、模式、blob SHA 一致。

## 复现及修复

假 WebView 运行 app_main.main，使用 window.expose 注册的真实 Workspace.dispatch。测试将 saveUi 停在 workspace.json 的 os.replace 前，模拟消息循环返回，第一个会话的线路释放抛出 ValueError。原实现直接离开 AccountViews.shutdown 和 main 的 finally，第二条线路释放调用为零，托盘和互斥锁清理也会被跳过。另一个用例让首个定时器和托盘分别抛错，复现后续清理无法执行。

现在 continuity.run_cleanup 按原顺序逐项尝试独立清理。视图层保存布局、释放定时器和会话线路、清空会话，桌面层注销热键、关闭视图、停止托盘、关闭互斥锁。保留首次异常向上传递，后续异常只记录类型。没有增加锁、轮询、重试或等待。清理调用本身若阻塞或失败，不能保证该资源成功释放。只处理 Exception。

## 边界

- gate 内登记 pending 和 pending_changes，dispatch 的 finally 负责撤销。退出时已有写操作未完成则保留 active 恢复标志。测试在 main 返回或抛错后放行原子替换，验证文件和计数。没有改动持久化、锁或鉴权。
- 额度检查停在模拟 inspect_quota 内，cancelQuotaRefresh 发出取消，消息循环返回后放行。验证停止提示、线路保留解除、进度清空、计数归零和恢复标志。
- 隐藏到托盘后可继续保存，托盘退出经 destroy，已加载且无变更在途时提交干净检查点。加载前关闭保留恢复标志。测试只模拟检查点导出，不触及真实加密或账号。
- 仍沿用原有退出判定。pending_changes 检查与新命令登记并非同一临界区。没有封锁迟到命令或等待全部工作线程，也没有改变已完成检查点后清理失败的标志语义。Linux 测试进程会保持工作线程存活，不能证明 Windows 进程强制退出时的最后一笔写入一定完成。真实 WebView2 消息循环、线程寿命、托盘与系统注销需另测。没有用可能依赖 UI 线程的无期限等待来处理这一点。

## 离线复现

在本地分支根目录运行。远端可把 5a8d29f 替换为 b279f43。测试临时目录只含源码和合成数据。

~~~sh
base=$(mktemp -d)
git archive 5a8d29f backend app_main.py scripts/bench_feed.py | tar -x -C "$base"
mkdir "$base/tests"
cp tests/test_shutdown.py "$base/tests/"
(cd "$base" && PYTHONPATH=.:tests python -B -c 'from scripts.bench_feed import prepare_offline; prepare_offline(); import unittest; unittest.main(module=None)' test_shutdown)
PYTHONPATH=.:tests python -B -c 'from scripts.bench_feed import prepare_offline; prepare_offline(); import unittest; unittest.main(module=None)' test_shutdown
PYTHONPATH=.:tests python -B -c 'import scripts.bench_feed,sys,unittest; scripts.bench_feed.prepare_offline(); sys.modules["win32crypt"].CryptProtectData.return_value=b"synthetic"; unittest.main(module=None)' test_runtime_files test_runtime_sync test_services test_account_views_state test_save_validation test_restore_roundtrip test_consistency.WorkspaceConsistency.test_invalid_save_preserves_existing_file test_consistency.WorkspaceConsistency.test_stale_success_and_error_are_discarded_after_endpoint_change test_shutdown
(cd frontend && npm --offline test && node_modules/.bin/tsc --noEmit)
~~~

基线五项中两项失败。修复后五项连续二十轮全部通过。相关后端 32 通过、2 项 Windows 专用跳过，前端 21 通过，类型检查通过。回退可 git revert 本轮提交，无数据迁移。
