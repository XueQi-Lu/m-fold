# 主动保存与账号修改

第一轮本地 3d72b4ade132b13a9e565b68c960763eace92307 与私有 e931dd8ef15e0f3c0632dc0e2c84507a4d1e007e 的 126 个文件路径、模式和 blob SHA 一致。

## 范围

三个命令均在配置锁内读取并校验、修改、检查保留线路、校验并原子替换，随后释放锁，SnapshotFeed 按签名刷新并返回快照。一般一次命令会校验三次。保留这些检查和现有加锁顺序，同值设置仍执行视图回调和落盘。仅调整 store.validate_workspace 的逐账号检查，预编译原 ID 表达式，合并断言，避免为缺失的可选字段构造空容器和生成器。明确区分字段缺失和显式 null。迁移、备份格式、认证及 UI 未变。

## 基准

Linux Python 3.12.16，临时目录，模拟 Windows 依赖，直接计时 Workspace.dispatch。每场景先预热 2 次，再取 30 次中位数。三轮各自中位数再取中位数，顺序为旧新、新旧、新旧。单位毫秒，包含 Python 应答构造，未含 WebView2 传输。基础账号只有 id、name、browser 和 proxyId。依次切换 compact、切换单账号置顶、交替给前 min(100, N) 个账号分组。

|账号|saveUi 前→后|pinAccount 前→后|editAccounts 前→后|
|---|---:|---:|---:|
|10|0.487→0.704|0.513→0.575|0.552→0.559|
|500|6.889→5.612|6.887→6.153|6.902→6.485|
|1000|12.980→10.847|13.518→10.405|16.205→11.079|

1000 账号分项如下。read 包含两次 JSON 读取解析，check 为所有校验之和，encode 只计 json.dumps，atomic 包含临时文件写入和替换，wait 为单线程配置锁获取开销。snapshot 与 read、check 和 wait 有重叠，不能相加。未测有竞争时的等待分布。

|命令|read|check|encode|atomic|wait|snapshot|
|---|---:|---:|---:|---:|---:|---:|
|saveUi|1.51→1.65|5.66→2.83|3.61→3.83|0.30→0.22|0.0017→0.0017|4.18→3.63|
|pinAccount|1.52→1.61|5.84→2.83|3.71→3.84|0.28→0.22|0.0017→0.0017|4.31→3.37|
|editAccounts|1.59→1.73|6.24→2.93|4.33→3.98|0.22→0.22|0.0019→0.0017|4.69→3.48|

10 账号总耗时上浮，saveUi 三轮新值为 0.367、0.745、0.704，不能排除小规模回退。另测一轮 1000 账号各带备注、语言、分组、头像、review 和七条额度历史，三种操作分别为 56.58→59.21、63.17→56.98、57.79→53.13。saveUi 校验 10.47→8.40，编码 32.18→35.08。大历史配置的整体收益不稳定。未改变 JSON 排版或推迟写盘。

## 离线复现

在本地分支根目录，前端使用已安装依赖。远端复核时可用 e931dd8 替代本地基线。

~~~sh
base=$(mktemp -d)
git archive 3d72b4a backend | tar -x -C "$base"
for root in "$base" . . "$base" . "$base"; do
  PYTHONPATH="$root" python -B scripts/bench_save.py
done
for root in "$base" .; do
  PYTHONPATH="$root" python -B scripts/bench_save.py --history 7 --size 1000
done
PYTHONPATH=.:tests python -B -c 'import scripts.bench_feed,sys,unittest; scripts.bench_feed.prepare_offline(); sys.modules["win32crypt"].CryptProtectData.return_value=b"synthetic"; unittest.main(module=None)' test_runtime_files test_runtime_sync test_services test_account_views_state test_save_validation test_restore_roundtrip test_consistency.WorkspaceConsistency.test_invalid_save_preserves_existing_file test_consistency.WorkspaceConsistency.test_stale_success_and_error_are_discarded_after_endpoint_change
(cd frontend && npm --offline test && node_modules/.bin/tsc --noEmit)
~~~

后端 27 通过，Windows 原生桥接和 DPAPI 恢复 2 项跳过。前端 21 通过，类型检查通过。新增用例覆盖替换失败后的旧文件、增量和重试，事件协调下的置顶与批量分组并发写入，外部编辑后同值主题和侧栏回调，旧字段迁移、非法 ID、错误字段类型和历史条目。另以固定种子 37 对比新旧校验器 10000 组合成输入，结果或异常和修改后数据一致。没有验证真实窗口、进程崩溃和外部编辑器恰好在读写间覆盖文件的情况。原有锁仅协调应用内写入。

回退可对第二轮提交执行 git revert。仅回退生产代码时还原 backend/store.py 即可，无需迁移。
